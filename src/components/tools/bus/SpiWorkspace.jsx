import React, { useRef, useState } from 'react';
import { Send } from 'lucide-react';
import { Chip, Readout, SplitPane, ToolbarButton } from '../../common/product';
import { SpiFlash, decodeStatus, identifyChip } from '../../../utils/ch341aDriver';
import { parseHexBytes, spiOpcode } from '../../../utils/busExplorerScript';
import { confirmAction } from '../../../utils/sessionLog';
import { SAMPLE_FLASH, SAMPLE_JEDEC, SAMPLE_SPI, SAMPLE_STATUS } from '../../../data/samples/bus-explorerSample';
import { FIELD, HexDump, LABEL, PaneHead, Progress, SpiLanes, download, hx } from './BusViews';

const PRESETS = [
  ['JEDEC ID', '9F', 3], ['Status 1', '05', 1], ['Read 16 @ 0', '03 00 00 00', 16], ['SFDP header', '5A 00 00 00 00', 8]
];

/** SPI transaction builder on the left, 25-series flash station on the right. */
export default function SpiWorkspace({ client, sample, sampleReason, guard, busy }) {
  const [mosi, setMosi] = useState('9F');
  const [readN, setReadN] = useState('3');
  const [xfer, setXfer] = useState(sample ? SAMPLE_SPI : { tx: [], rx: [] });
  const [chip, setChip] = useState(() => (sample ? identifyChip(SAMPLE_JEDEC) : null));
  const [status, setStatus] = useState(() => (sample ? { ...SAMPLE_STATUS, ...decodeStatus(SAMPLE_STATUS.sr1, SAMPLE_STATUS.sr2, SAMPLE_STATUS.sr3) } : null));
  const [length, setLength] = useState(sample ? String(SAMPLE_FLASH.length) : '65536');
  const [dump, setDump] = useState(sample ? { data: SAMPLE_FLASH, seconds: null } : null);
  const [offset, setOffset] = useState(0);
  const [progress, setProgress] = useState(null);
  const [result, setResult] = useState('');
  const cancel = useRef(false);
  const off = !!busy || sample;
  const why = sample ? sampleReason : undefined;

  const flash = () => {
    const f = new SpiFlash(client.spiBus());
    f.chip = chip;
    return f;
  };

  const transfer = () => guard('SPI transfer', async () => {
    const head = parseHexBytes(mosi);
    const extra = Number(readN || 0);
    if (!Number.isInteger(extra) || extra < 0 || extra > 4096) throw new Error('Read count must be 0 to 4096.');
    const tx = [...head, ...new Array(extra).fill(0xff)];
    const risk = spiOpcode(head[0]);
    if (risk?.destructive && !confirmAction(`${risk.name} (opcode 0x${hx(head[0])}) changes the chip. Send it?`, 'Bus Explorer')) return;
    setXfer({ tx, rx: [] });
    setXfer({ tx, rx: await client.spiTransfer(tx) });
  });

  const identify = () => guard('Reading JEDEC ID', async () => {
    const found = await flash().identify();
    setChip(found);
    setStatus(null);
    if (found.sizeBytes) setLength(String(found.sizeBytes));
  });

  const readStatus = () => guard('Reading status', async () => setStatus(await flash().status()));

  const dumpFlash = () => guard('Dumping flash', async () => {
    const len = Number(length);
    if (!Number.isInteger(len) || len < 1 || len > 64 * 1024 * 1024) throw new Error('Enter how many bytes to read (1 to 67108864).');
    cancel.current = false;
    setProgress(0);
    setResult('');
    const t0 = performance.now();
    try {
      const data = await client.spiFlashRead(0, len, (p) => {
        if (cancel.current) throw new Error('Flash dump cancelled.');
        setProgress(p);
      });
      setDump({ data, seconds: (performance.now() - t0) / 1000 });
      setOffset(0);
    } finally {
      setProgress(null);
    }
  });

  const writeFile = (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    guard('Writing flash', async () => {
      if (!chip) throw new Error('Read the JEDEC ID first so the size and address width are known.');
      const data = new Uint8Array(await file.arrayBuffer());
      if (chip.sizeBytes && data.length > chip.sizeBytes) throw new Error(`${file.name} (${data.length} bytes) is larger than the ${chip.model}.`);
      if (!confirmAction(`Write ${data.length.toLocaleString('en-US')} bytes of ${file.name} to the ${chip.model} from address 0? Changed 4 KB sectors are erased.`, 'Bus Explorer')) return;
      setProgress(0);
      setResult('');
      try {
        const r = await client.quietly(() => flash().write(0, data, setProgress));
        setResult(`Written and verified: ${r.erased} sectors erased, ${r.programmed} pages programmed, ${r.skipped} sectors already matched.`);
        client.emit({ bus: 'SPI', op: 'PROGRAM', target: '@000000', note: `${data.length} bytes written and verified` });
      } finally {
        setProgress(null);
      }
    });
  };

  const erase = () => guard('Erasing chip', async () => {
    if (!confirmAction(`ERASE the whole ${chip.model}? Everything on it is lost.`, 'Bus Explorer')) return;
    setResult('');
    await client.quietly(() => flash().chipErase());
    setResult('Chip erased.');
    client.emit({ bus: 'SPI', op: 'ERASE', target: 'chip', note: 'chip erase finished' });
  });

  const unprotect = () => guard('Clearing protection', async () => {
    if (!confirmAction(`Clear the block-protect bits of the ${chip.model}?`, 'Bus Explorer')) return;
    setStatus(await flash().unprotect());
  });

  const left = (
    <>
      <PaneHead title="Transaction builder">
        <ToolbarButton variant="primary" icon={Send} label="Transfer" onClick={transfer} disabled={off} title={why || 'CS stays low for the whole exchange'} />
      </PaneHead>
      <div className="flex flex-wrap items-center gap-2">
        <label className="flex min-w-0 flex-1 basis-48 items-center gap-1.5"><span className={LABEL}>MOSI</span>
          <input aria-label="MOSI bytes" value={mosi} onChange={(e) => setMosi(e.target.value)} className={`${FIELD} min-w-0 flex-1`} />
        </label>
        <label className="flex items-center gap-1.5" title="Extra FF bytes clocked out to read the answer"><span className={LABEL}>+ read</span>
          <input aria-label="Bytes to read" value={readN} onChange={(e) => setReadN(e.target.value)} className={`${FIELD} w-14`} />
        </label>
      </div>
      <div className="flex flex-wrap items-center gap-1">
        <span className={`${LABEL} mr-1`}>Presets</span>
        {PRESETS.map(([name, bytes, n]) => <ToolbarButton key={name} label={name} onClick={() => { setMosi(bytes); setReadN(String(n)); }} />)}
      </div>
      <SpiLanes tx={xfer.tx} rx={xfer.rx} />
      {sample && <p className="text-xs text-slate-300">The exchange shown is part of the sample. {sampleReason}</p>}
      <PaneHead title="Status register">
        <ToolbarButton label="Read status" onClick={readStatus} disabled={off} title={why} />
        <ToolbarButton label="Unprotect" onClick={unprotect} disabled={off || !chip || !status?.protected} title={why || 'Clear the block-protect bits'} />
      </PaneHead>
      {status ? (
        <div className="flex flex-col gap-1.5" data-testid="bus-status">
          <div className="text-xs tabular-nums text-slate-200">SR1 <b>{hx(status.sr1)}</b> · SR2 <b>{hx(status.sr2)}</b> · SR3 <b>{hx(status.sr3)}</b></div>
          <div className="flex flex-wrap gap-1">
            <Chip accent={status.busy ? 'amber' : 'emerald'}>{status.busy ? 'Busy' : 'Idle'}</Chip>
            <Chip accent={status.wel ? 'amber' : 'sky'}>WEL {status.wel ? 1 : 0}</Chip>
            <Chip accent={status.protected ? 'rose' : 'emerald'}>{status.protected ? `Protected BP=${status.bp}` : 'Not protected'}</Chip>
            <Chip>QE {status.qe ? 1 : 0}</Chip>
          </div>
        </div>
      ) : <p className="text-xs text-slate-300">Read the status to see busy, write-enable and block-protect bits.</p>}
    </>
  );

  const right = (
    <>
      <PaneHead title="SPI flash">
        <ToolbarButton label="Read JEDEC ID" onClick={identify} disabled={off} title={why} />
      </PaneHead>
      <div className="grid grid-cols-2 gap-2 @[64rem]:grid-cols-3" data-testid="bus-chip">
        <Readout size="sm" label="Chip" value={chip ? `${chip.manufacturer} ${chip.model}` : ''} />
        <Readout size="sm" label="JEDEC ID" value={chip ? hx(chip.jedecId, 6) : ''} />
        <Readout size="sm" label="Capacity" value={chip?.sizeBytes ? (chip.sizeBytes >= 1048576 ? chip.sizeBytes / 1048576 : chip.sizeBytes / 1024) : ''} unit={chip?.sizeBytes >= 1048576 ? 'MiB' : chip?.sizeBytes ? 'KiB' : ''} />
      </div>
      <div className="flex flex-wrap items-center gap-1.5">
        <label className="flex items-center gap-1"><span className={LABEL}>Bytes</span><input aria-label="Bytes to dump" value={length} onChange={(e) => setLength(e.target.value)} className={`${FIELD} w-24`} /></label>
        <ToolbarButton label="Dump" onClick={dumpFlash} disabled={off} title={why} />
        <ToolbarButton label="Save .bin" disabled={!dump || sample} title={why} onClick={() => download(`spi-flash-${chip?.model?.replace(/\W+/g, '_') || 'dump'}.bin`, dump.data)} />
        <label title={why || 'Erase what differs, program and verify, from address 0'} className={`rounded-md border border-rose-500/50 bg-rose-500/10 px-2.5 py-1 text-xs font-bold uppercase text-rose-300 ${off || !chip ? 'opacity-40' : 'cursor-pointer'}`}>
          Write file
          <input type="file" className="sr-only" disabled={off || !chip} onChange={writeFile} data-testid="bus-flash-file" />
        </label>
        <ToolbarButton variant="danger" label="Erase chip" onClick={erase} disabled={off || !chip} title={why} />
      </div>
      <p className="text-xs text-slate-400">Expect roughly 10 to 20 KB/s over the serial link; a CH341A is much faster for big chips.</p>
      {progress !== null && <Progress value={progress} label={busy || 'Working'} onCancel={busy === 'Dumping flash' ? () => { cancel.current = true; } : undefined} />}
      {result && <p role="status" className="text-xs font-bold text-emerald-300">{result}</p>}
      {dump ? (
        <>
          <p className="text-xs text-slate-200">{dump.seconds === null ? 'Sample image (first 4 KB of an invented firmware).' : `Read ${dump.data.length.toLocaleString('en-US')} bytes in ${dump.seconds.toFixed(1)} s.`}</p>
          <HexDump data={dump.data} offset={offset} onOffset={setOffset} />
        </>
      ) : <p className="rounded border border-dashed border-slate-700 px-3 py-6 text-center text-slate-300">No dump yet. Read the JEDEC ID, then Dump.</p>}
    </>
  );

  return <SplitPane initial={0.46} min={300} left={left} right={right} />;
}
