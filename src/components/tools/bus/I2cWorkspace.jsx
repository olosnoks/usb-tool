import React, { useEffect, useRef, useState } from 'react';
import { Play, RefreshCw, Search, Square } from 'lucide-react';
import { DataTable, Readout, SplitPane, ToolbarButton } from '../../common/product';
import { I2C_CHIP_DATABASE } from '../../../utils/busExplorerDriver';
import { SENSOR_DRIVERS, detectSensor, ssd1306Fill } from '../../../utils/sensorDrivers';
import { EEPROM_DATABASE, I2cEeprom } from '../../../utils/ch341aDriver';
import { confirmAction } from '../../../utils/sessionLog';
import { SAMPLE_EEPROM, createSampleBus, sampleImage } from '../../../data/samples/bus-explorerSample';
import { AddressGrid, FIELD, HexDump, LABEL, PaneHead, Progress, RegisterMap, TabStrip, download, hx } from './BusViews';

const LENGTHS = [16, 32, 64, 128, 256];
const blank = () => new Array(256).fill(null);
const byte = (text, what) => {
  const s = String(text).trim().replace(/^0x/i, '');
  if (!/^[0-9a-f]{1,2}$/i.test(s)) throw new Error(`${what} must be a hex byte (00 to FF), not "${text}".`);
  return parseInt(s, 16);
};

/** Registers that differ between two reads (only where both have a value). */
export function changedRegisters(before, after) {
  const out = new Set();
  after.forEach((v, i) => { if (v !== null && before[i] !== null && before[i] !== v) out.add(i); });
  return out;
}

export const deviceName = (addr, ident) => ident?.name || I2C_CHIP_DATABASE[addr]?.name || 'Unknown device';

function initialMap(sample, addr) {
  if (!sample) return { values: blank(), changed: new Set(), snapshot: 0 };
  const values = sampleImage(addr, 1);
  return { values, changed: changedRegisters(sampleImage(addr, 0), values), snapshot: 1 };
}

/** Register map, live readout and EEPROM tools for the selected address. */
function DevicePane({ addr, ident, client, sample, sampleReason, guard, busy, initialTab, active }) {
  const [tab, setTab] = useState(initialTab);
  const [map, setMap] = useState(() => initialMap(sample, addr));
  const [start, setStart] = useState('00');
  const [length, setLength] = useState(sample ? 256 : 128);
  const [reg, setReg] = useState(null);
  const [regText, setRegText] = useState('00');
  const [valText, setValText] = useState('00');
  const [watch, setWatch] = useState(false);

  const [driverId, setDriverId] = useState(null);
  const [readings, setReadings] = useState(null);
  const [live, setLive] = useState(false);

  const [eeType, setEeType] = useState('24C02');
  const [eeData, setEeData] = useState(sample && addr === 0x50 ? SAMPLE_EEPROM : null);
  const [eeOffset, setEeOffset] = useState(0);
  const [eeProgress, setEeProgress] = useState(null);
  const cancel = useRef(false);

  const [sampleBus] = useState(createSampleBus);
  const bus = () => (sample ? sampleBus : client.sensorBus());
  const busyRef = useRef(busy);
  busyRef.current = busy;
  const hasEeprom = addr >= 0x50 && addr <= 0x57;

  const readRegs = () => guard('Reading registers', async () => {
    const from = byte(start, 'Start register');
    const count = Math.min(length, 256 - from);
    let got;
    if (sample) got = sampleImage(addr, map.snapshot + 1).slice(from, from + count);
    else {
      client.activeAddress = addr;
      got = await client.readRegisters(from, count);
    }
    setMap((m) => {
      const values = blank();
      got.forEach((v, i) => { values[from + i] = v; });
      return { values, changed: changedRegisters(m.values, values), snapshot: m.snapshot + 1 };
    });
  });

  const readRef = useRef(readRegs);
  readRef.current = readRegs;

  // Watch: re-read once a second, never on top of another bus job.
  useEffect(() => {
    if (!watch) return undefined;
    const timer = setInterval(() => {
      if (!busyRef.current) readRef.current().then((ok) => { if (ok === false) setWatch(false); });
    }, 1000);
    return () => clearInterval(timer);
  }, [watch]);

  // Watch and Live belong to the I2C view: stop them when SPI takes the bus.
  useEffect(() => {
    if (!active) { setWatch(false); setLive(false); }
  }, [active]);

  const pickReg = (r) => {
    setReg(r);
    setRegText(hx(r));
    setValText(hx(map.values[r] ?? 0));
  };

  const writeReg = () => guard('Writing', async () => {
    const r = byte(regText, 'Register');
    const v = byte(valText, 'Value');
    if (!confirmAction(`Write 0x${hx(v)} to register 0x${hx(r)} of the device at 0x${hx(addr)}?`, 'Bus Explorer')) return;
    client.activeAddress = addr;
    await client.writeRegister(r, v);
    const [back] = await client.readRegisters(r, 1);
    setMap((m) => {
      const values = [...m.values];
      values[r] = back;
      return { ...m, values, changed: changedRegisters(m.values, values) };
    });
    setReg(r);
  });

  const readDriver = async (id) => {
    const d = SENSOR_DRIVERS[id];
    if (!d?.read) return;
    setReadings(await d.read(bus(), addr));
  };

  const identify = () => guard('Identifying', async () => {
    const id = await detectSensor(bus(), addr);
    setDriverId(id);
    setReadings(null);
    if (!id) throw new Error(`No built-in driver recognises 0x${hx(addr)}. Use the register map instead.`);
    if (sample) await readDriver(id);
  });

  // The sample has nothing to disturb, so its readout fills in on its own.
  useEffect(() => {
    if (!sample) return;
    detectSensor(sampleBus, addr).then(async (id) => { setDriverId(id); if (id) await readDriver(id); });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!live) return undefined;
    let stopped = false;
    let timer = null;
    const tick = async () => {
      if (stopped) return;
      if (!busyRef.current) {
        const ok = await guard('Live readout', () => (sample ? readDriver(driverId) : client.quietly(() => readDriver(driverId))));
        if (ok === false) { setLive(false); return; }
      }
      timer = setTimeout(tick, 1000);
    };
    tick();
    return () => { stopped = true; clearTimeout(timer); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [live, driverId]);

  const readEeprom = () => guard('Reading EEPROM', async () => {
    cancel.current = false;
    setEeProgress(0);
    try {
      const ee = new I2cEeprom(client.eepromBus(), eeType, addr);
      const data = await client.quietly(() => ee.read((p) => {
        if (cancel.current) throw new Error('EEPROM read cancelled.');
        setEeProgress(p);
      }));
      setEeData(data);
      setEeOffset(0);
      client.emit({ bus: 'I2C', op: 'DUMP', target: `0x${hx(addr)} ${eeType}`, note: `${data.length} bytes read` });
    } finally {
      setEeProgress(null);
    }
  });

  const writeEeprom = (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    guard('Writing EEPROM', async () => {
      const data = new Uint8Array(await file.arrayBuffer());
      const ee = new I2cEeprom(client.eepromBus(), eeType, addr);
      if (data.length > ee.size) throw new Error(`${file.name} is ${data.length} bytes; a ${eeType} holds ${ee.size}.`);
      if (!confirmAction(`Overwrite ${data.length} bytes of the ${eeType} at 0x${hx(addr)} with ${file.name}?`, 'Bus Explorer')) return;
      setEeProgress(0);
      try {
        await client.quietly(() => ee.write(data, setEeProgress));
        client.emit({ bus: 'I2C', op: 'PROGRAM', target: `0x${hx(addr)} ${eeType}`, note: `${data.length} bytes written and verified` });
        setEeData(await client.quietly(() => ee.read()));
      } finally {
        setEeProgress(null);
      }
    });
  };

  const info = I2C_CHIP_DATABASE[addr];
  const driver = driverId ? SENSOR_DRIVERS[driverId] : null;
  const v = reg === null ? null : map.values[reg];
  const off = !!busy;

  return (
    <div className="flex min-w-0 flex-col gap-2">
      <div className="flex flex-wrap items-center gap-3 border-l-4 border-sky-400 bg-slate-900/80 px-3 py-1.5" data-testid="bus-device">
        <span className="font-display text-3xl font-bold leading-none text-sky-300">0x{hx(addr)}</span>
        <div className="min-w-0 flex-1 basis-40">
          <div className="text-sm font-bold text-slate-50">{deviceName(addr, ident)}</div>
          <div className="text-xs text-slate-300">{info ? `${info.type} · ${info.mfr} · ${info.desc}` : 'Not in the device table. The register map still works.'}</div>
          <div className="text-xs text-slate-300">
            {ident ? <>ID register <b className="text-emerald-300">0x{hx(ident.reg)} = 0x{hx(ident.value, ident.n * 2)}</b> confirms the part.</> : 'Name from the address only; several parts can share it.'}
          </div>
        </div>
      </div>

      <TabStrip
        label="Device views" value={tab} onChange={setTab}
        tabs={[['registers', 'Register map'], ['readout', 'Readout'], ...(hasEeprom ? [['eeprom', 'EEPROM']] : [])]}
      />

      {tab === 'registers' && (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <label className="flex items-center gap-1"><span className={LABEL}>Start</span><input aria-label="Start register" value={start} onChange={(e) => setStart(e.target.value)} className={`${FIELD} w-12`} /></label>
            <label className="flex items-center gap-1"><span className={LABEL}>Length</span>
              <select aria-label="Register count" value={length} onChange={(e) => setLength(Number(e.target.value))} className={FIELD}>{LENGTHS.map((n) => <option key={n} value={n}>{n}</option>)}</select>
            </label>
            <ToolbarButton icon={RefreshCw} label="Read registers" onClick={readRegs} disabled={off} />
            <ToolbarButton icon={watch ? Square : Play} label={watch ? 'Stop watch' : 'Watch'} active={watch} onClick={() => setWatch((w) => !w)} title="Re-read every second and highlight what changed" />
            <ToolbarButton
              label="Save .bin" disabled={sample || !map.values.some((x) => x !== null)} title={sample ? sampleReason : 'Save the bytes that were read'}
              onClick={() => download(`i2c-0x${hx(addr)}-registers.bin`, Uint8Array.from(map.values.filter((x) => x !== null)))}
            />
            <span className="text-xs text-slate-300" data-testid="bus-changed">
              <span aria-hidden="true" className="mr-1 inline-block h-2.5 w-2.5 rounded-sm bg-amber-400" />{map.changed.size} changed since the last read
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2 rounded bg-slate-900/70 px-2 py-1" data-testid="bus-editor">
            <label className="flex items-center gap-1"><span className={LABEL}>Register</span><input aria-label="Register to write" value={regText} onChange={(e) => setRegText(e.target.value)} className={`${FIELD} w-12`} /></label>
            <label className="flex items-center gap-1"><span className={LABEL}>Value</span><input aria-label="Value to write" value={valText} onChange={(e) => setValText(e.target.value)} className={`${FIELD} w-12`} /></label>
            <ToolbarButton variant="danger" label="Write register" onClick={writeReg} disabled={off || sample} title={sample ? sampleReason : 'Asks before writing, then reads the register back'} />
            {v !== null && v !== undefined && (
              <span className="text-xs tabular-nums text-slate-200">0x{hx(reg)} = <b className="text-sky-300">0x{hx(v)}</b> · {v} · 0b{v.toString(2).padStart(8, '0')}{v >= 0x20 && v < 0x7f ? ` · '${String.fromCharCode(v)}'` : ''}</span>
            )}
          </div>
          <RegisterMap values={map.values} changed={map.changed} selected={reg} onSelect={pickReg} />
        </>
      )}

      {tab === 'readout' && (
        <div className="flex flex-col gap-2" data-testid="bus-readout">
          <div className="flex flex-wrap items-center gap-1.5">
            <ToolbarButton icon={Search} label="Identify driver" onClick={identify} disabled={off} />
            {driver?.read && <ToolbarButton icon={RefreshCw} label="Read" onClick={() => guard('Reading sensor', () => readDriver(driverId))} disabled={off} />}
            {driver?.read && <ToolbarButton icon={live ? Square : Play} label={live ? 'Stop' : 'Live (1 s)'} active={live} onClick={() => setLive((x) => !x)} />}
            {driverId === 'ssd1306' && ['checker', 'full', 'clear'].map((p) => (
              <ToolbarButton
                key={p} label={p} disabled={off || sample} title={sample ? sampleReason : 'Write a test pattern to the display'}
                onClick={() => guard('Writing display', () => client.quietly(() => ssd1306Fill(client.sensorBus(), addr, p)))}
              />
            ))}
            {driver && <span className="text-xs font-bold text-emerald-300">{driver.label}</span>}
          </div>
          {readings ? (
            <div className="grid grid-cols-2 gap-2 @[64rem]:grid-cols-3">
              {readings.map((r) => <Readout key={r.name} size="sm" label={r.name} value={typeof r.value === 'number' ? r.value.toFixed(r.digits) : r.value} unit={r.unit} />)}
            </div>
          ) : (
            <p className="rounded border border-dashed border-slate-700 px-3 py-6 text-center text-slate-300">
              {driver && !driver.read ? 'This display has nothing to read. Use the test patterns above.' : 'Built-in drivers: BME280/BMP280, MPU-6050 family, DS3231, ADS1115, INA219 and SSD1306.'}
            </p>
          )}
          <p className="text-xs text-slate-400">Reading wakes or configures some sensors (it writes their mode registers).</p>
        </div>
      )}

      {tab === 'eeprom' && hasEeprom && (
        <div className="flex flex-col gap-2" data-testid="bus-eeprom">
          <div className="flex flex-wrap items-center gap-1.5">
            <label className="flex items-center gap-1"><span className={LABEL}>Type</span>
              <select aria-label="EEPROM type" value={eeType} onChange={(e) => setEeType(e.target.value)} className={FIELD}>{Object.keys(EEPROM_DATABASE).map((k) => <option key={k} value={k}>{k} ({EEPROM_DATABASE[k].size.toLocaleString('en-US')} B)</option>)}</select>
            </label>
            <ToolbarButton label="Read EEPROM" onClick={readEeprom} disabled={off || sample} title={sample ? sampleReason : undefined} />
            <ToolbarButton label="Save .bin" disabled={!eeData || sample} title={sample ? sampleReason : undefined} onClick={() => download(`${eeType}.bin`, eeData)} />
            <label title={sample ? sampleReason : 'Writes the file from address 0 and verifies it'} className={`rounded-md border border-rose-500/50 bg-rose-500/10 px-2.5 py-1 text-xs font-bold uppercase text-rose-300 ${off || sample ? 'opacity-40' : 'cursor-pointer'}`}>
              Write file
              <input type="file" className="sr-only" disabled={off || sample} onChange={writeEeprom} data-testid="bus-eeprom-file" />
            </label>
          </div>
          {eeProgress !== null && <Progress value={eeProgress} label="EEPROM" onCancel={busy === 'Reading EEPROM' ? () => { cancel.current = true; } : undefined} />}
          {eeData ? <HexDump data={eeData} offset={eeOffset} onOffset={setEeOffset} /> : <p className="rounded border border-dashed border-slate-700 px-3 py-6 text-center text-slate-300">Pick the exact part number, then read it. The wrong size or address width gives repeated or shifted data.</p>}
        </div>
      )}
    </div>
  );
}

/** Address grid and found devices on the left, the selected device on the right. */
export default function I2cWorkspace({ active, client, sample, sampleReason, found, idents, selected, onSelect, onScan, probing, scanned, probeIds, onProbeIds, guard, busy, initialTab }) {
  const left = (
    <>
      <PaneHead title="Address grid · 7-bit">
        <label className="flex items-center gap-1 text-xs text-slate-300" title="After the scan, read the ID register of parts that have one">
          <input type="checkbox" checked={probeIds} onChange={(e) => onProbeIds(e.target.checked)} /> Probe ID registers
        </label>
        <ToolbarButton variant="primary" icon={Search} label="Scan bus" onClick={onScan} disabled={!!busy} />
      </PaneHead>
      <AddressGrid found={found} selected={selected} onSelect={onSelect} probing={probing} nameOf={(a) => deviceName(a, idents[a])} />
      <PaneHead title={`Found · ${found.length}`} />
      <DataTable
        dense rowKey="addr" selectedKey={selected} onRowClick={(r) => onSelect(r.addr)}
        empty={scanned ? 'No device ACKed. Check SDA, SCL and ground, and turn pull-ups on if the board has none.' : 'Not scanned yet. Press Scan bus.'}
        rows={found.map((addr) => ({ addr }))}
        columns={[
          { key: 'addr', label: 'Addr', width: 48, render: (r) => <b className="text-sky-300">0x{hx(r.addr)}</b> },
          { key: 'name', label: 'Device', render: (r) => <span className="text-slate-100">{deviceName(r.addr, idents[r.addr])}</span> },
          { key: 'how', label: 'Matched by', render: (r) => (idents[r.addr] ? <span className="text-emerald-300">ID reg {hx(idents[r.addr].reg)}</span> : I2C_CHIP_DATABASE[r.addr] ? 'address' : 'none') }
        ]}
      />
    </>
  );
  const right = selected !== null && found.includes(selected)
    ? (
      <DevicePane
        key={`${selected}-${sample}`} addr={selected} ident={idents[selected]} client={client} sample={sample}
        sampleReason={sampleReason} guard={guard} busy={busy} initialTab={initialTab} active={active}
      />
    )
    : <p className="m-auto max-w-sm px-4 py-8 text-center text-slate-300">Scan the bus, then pick a lit address to open its register map, sensor readout or EEPROM.</p>;
  return <SplitPane initial={0.4} min={300} left={left} right={right} />;
}
