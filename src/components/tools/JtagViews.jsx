import React, { useEffect, useRef } from 'react';
import { ArrowRight, Cable } from 'lucide-react';
import { DataTable, EmptyState } from '../common/product';
import { tapLabel } from '../../utils/jtagDriver';
import { pinStates, idcodeMatches } from '../../utils/bsdl';

export const hex32 = (v) => `0x${(v >>> 0).toString(16).padStart(8, '0').toUpperCase()}`;
export const mhz = (hz) => (hz >= 1e6 ? `${hz / 1e6} MHz` : `${hz / 1e3} kHz`);

export const FIELD = 'min-w-0 rounded border border-slate-700 bg-slate-950 px-2 py-1 text-xs text-slate-100 outline-none focus:border-indigo-400 disabled:opacity-50';
export const BTN = 'inline-flex min-h-[28px] items-center gap-1.5 whitespace-nowrap rounded-md border border-slate-700 bg-slate-900 px-2.5 py-1 text-xs font-bold text-slate-200 hover:border-slate-500 disabled:pointer-events-none disabled:opacity-40';
export const PRIMARY = 'inline-flex min-h-[28px] items-center gap-1.5 whitespace-nowrap rounded-md border border-transparent bg-indigo-400 px-3 py-1 text-xs font-bold text-slate-950 hover:bg-indigo-300 disabled:pointer-events-none disabled:opacity-40';
/** Status lamp for the workbench, from its real state. */
export function lampFor({ sample, busy, lost, error, mismatch, connected, count }) {
  if (sample) return { state: 'idle', label: 'SAMPLE' };
  if (busy) return { state: 'busy', label: busy };
  if (lost) return { state: 'offline', label: 'Offline' };
  if (mismatch) return { state: 'error', label: 'TDO mismatch' };
  if (error) return { state: 'error', label: 'Error' };
  if (!connected) return { state: 'offline', label: 'No probe' };
  return { state: 'ready', label: count ? `${count} in chain` : 'Probe ready' };
}

/** Call `onGone` when the given USB or HID device is unplugged. Returns a stop function. */
export function watchUnplug(apis, device, onGone) {
  const list = apis.filter((a) => a?.addEventListener);
  const gone = (e) => { if (device && e.device === device) onGone(); };
  list.forEach((a) => a.addEventListener('disconnect', gone));
  return () => list.forEach((a) => a.removeEventListener('disconnect', gone));
}

const HEAD = 'text-[11px] font-bold uppercase tracking-wider text-slate-300';

/** The probe, drawn as the adapter card at the head of the cable. */
export function AdapterCard({ probe, tck, pins }) {
  const rows = [
    ['Firmware', probe?.firmware || '--'],
    ['Link', probe ? (probe.transport === 'hid' ? 'WebHID' : 'WebUSB') : '--'],
    ['Packet', probe?.packetSize ? `${probe.packetSize} B` : '--'],
    ['TCK', mhz(tck)]
  ];
  return (
    <section aria-label="Adapter" data-testid="jtag-adapter" className="shrink-0 space-y-1.5 border-b border-slate-800 pb-2 @3xl:w-52 @3xl:border-b-0 @3xl:border-r @3xl:pb-0 @3xl:pr-3">
      <div className={`flex items-center gap-1.5 ${HEAD}`}><Cable aria-hidden="true" className="h-3.5 w-3.5 text-indigo-300" /> Adapter</div>
      <div className="truncate text-sm font-bold text-slate-100" title={probe?.product}>{probe?.product || 'No probe'}</div>
      <dl className="grid grid-cols-[auto_1fr] gap-x-3 text-xs">
        {rows.map(([k, v]) => (
          <React.Fragment key={k}><dt className="text-slate-400">{k}</dt><dd className="truncate text-slate-100">{v}</dd></React.Fragment>
        ))}
      </dl>
      <div className="grid max-w-xs grid-cols-3 gap-x-2" aria-label="Probe pin levels">
        {['TCK', 'TMS', 'TDI', 'TDO', 'nTRST', 'nRESET'].map((p) => (
          <span key={p} className="flex items-center gap-1 text-xs text-slate-300" title={pins ? `${p} reads ${pins[p] ? 'high' : 'low'}` : `${p}: not read`}>
            <span aria-hidden="true" className={`h-2 w-2 rounded-full ${!pins ? 'border border-slate-500' : pins[p] ? 'bg-emerald-400' : 'bg-slate-600'}`} />
            {p}{pins && <span className="sr-only">{pins[p] ? ' high' : ' low'}</span>}
          </span>
        ))}
      </div>
    </section>
  );
}

const Wire = () => <ArrowRight aria-hidden="true" className="h-4 w-4 shrink-0 rotate-90 self-center text-indigo-300 @3xl:rotate-0" />;
const End = ({ children }) => (
  <span className="shrink-0 self-center rounded border border-indigo-500/40 bg-indigo-500/10 px-2 py-1 text-xs font-bold text-indigo-300">{children}</span>
);

/** TDI → device boxes → TDO. `devices` is in scan order (index 0 = TDO end). */
export function ChainDiagram({ devices, selected, onSelect }) {
  return (
    <div data-testid="jtag-chain" className="flex min-w-0 flex-1 flex-col items-stretch gap-1.5 @3xl:flex-row @3xl:overflow-x-auto">
      <End>TDI</End>
      {[...devices].reverse().map((d) => (
        <React.Fragment key={d.index}>
          <Wire />
          <button
            type="button"
            onClick={() => onSelect(d.index)}
            aria-pressed={d.index === selected}
            title="Select for boundary scan"
            className={`min-w-0 rounded-md border-2 bg-slate-950 px-2.5 py-1.5 text-left @3xl:min-w-[13rem] @3xl:flex-1 ${d.index === selected ? 'border-indigo-400' : 'border-slate-700 hover:border-slate-500'}`}
          >
            <span className="flex items-baseline justify-between gap-2">
              <span className="truncate text-sm font-bold text-slate-50">{d.part}</span>
              <span className="shrink-0 text-xs text-slate-400">#{d.index}</span>
            </span>
            <span className="block truncate text-xs text-slate-300">{d.mfr} · {d.family}</span>
            <span className="block text-base font-bold tabular-nums text-indigo-300">{d.idcode == null ? 'NO IDCODE' : hex32(d.idcode)}</span>
            <span className="grid grid-cols-4 gap-1 border-t border-slate-800 pt-1 text-xs">
              {[
                ['ver', d.idcode == null ? '--' : d.version],
                ['part', d.idcode == null ? '--' : d.partNumber.toString(16).toUpperCase().padStart(4, '0')],
                ['mfr', d.idcode == null ? '--' : d.mfrCode.toString(16).toUpperCase().padStart(3, '0')],
                ['IR', d.irlen ?? '?']
              ].map(([k, v]) => (
                <span key={k}><span className="block text-[10px] uppercase text-slate-400">{k}</span><span className="text-slate-100">{v}</span></span>
              ))}
            </span>
          </button>
        </React.Fragment>
      ))}
      <Wire />
      <End>TDO</End>
    </div>
  );
}

const COLUMNS = ['SELECT', 'CAPTURE', 'SHIFT', 'EXIT1', 'PAUSE', 'EXIT2', 'UPDATE'];
const STABLE = ['RESET', 'IDLE', 'DRPAUSE', 'IRPAUSE'];

/** The 16 TAP states; the current one is lit and the stable ones can be clicked. */
export function TapStrip({ state, onGoto }) {
  const cell = (key, text) => {
    const current = state === key;
    const look = `truncate rounded border px-1 py-0.5 text-center text-xs ${current ? 'border-indigo-300 bg-indigo-400 font-bold text-slate-950' : 'border-slate-800 bg-slate-950 text-slate-300'}`;
    const props = { 'data-tap': key, 'aria-current': current ? 'true' : undefined, title: tapLabel(key) };
    return STABLE.includes(key) && onGoto
      ? <button key={key} type="button" {...props} onClick={() => onGoto(key)} className={`${look} underline decoration-dotted underline-offset-2`}>{text}</button>
      : <span key={key} {...props} className={look}>{text}</span>;
  };
  return (
    <div aria-label="TAP state" data-testid="jtag-tap" className="grid gap-x-3 gap-y-1 @3xl:grid-cols-[10rem_1fr]">
      <div className="grid grid-cols-2 gap-1 @3xl:grid-cols-1">
        {cell('RESET', 'Test-Logic-Reset')}
        {cell('IDLE', 'Run-Test/Idle')}
      </div>
      <div className="min-w-0 space-y-1">
        {['DR', 'IR'].map((r) => (
          <div key={r} className="flex gap-1">
            <span className="w-5 shrink-0 self-center text-xs font-bold text-slate-400">{r}</span>
            <div className="grid min-w-0 flex-1 grid-cols-4 gap-1 @lg:grid-cols-7">
              {COLUMNS.map((c) => cell(`${r}${c}`, c[0] + c.slice(1).toLowerCase()))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

const WINDOW = 400;

/** The script as a numbered statement list with the current and failed lines marked. */
export function SvfListing({ statements, currentLine, played, failedLines }) {
  const box = useRef(null);
  const focus = failedLines[0] ?? currentLine ?? null;
  const at = focus == null ? 0 : Math.max(0, statements.findIndex((s) => s.line === focus));
  const start = Math.max(0, Math.min(at - WINDOW / 2, statements.length - WINDOW));
  useEffect(() => {
    const row = box.current?.querySelector('[data-focus]');
    if (row) box.current.scrollTop = Math.max(0, row.offsetTop - box.current.clientHeight / 2);
  }, [focus]);
  return (
    <div ref={box} data-testid="jtag-listing" className="relative max-h-64 min-h-[8rem] overflow-auto rounded border border-slate-800 bg-slate-950">
      <table className="w-full table-fixed border-collapse text-xs">
        <thead className="sticky top-0 bg-slate-900 text-left text-[11px] uppercase text-slate-300">
          <tr><th className="w-12 px-2 py-0.5 text-right">Line</th><th className="w-24 px-2">Command</th><th className="px-2">Arguments</th><th className="w-14 px-2">State</th></tr>
        </thead>
        <tbody>
          {statements.slice(start, start + WINDOW).map((s, k) => {
            const i = start + k;
            const failed = failedLines.includes(s.line);
            const current = !failed && s.line === currentLine;
            return (
              <tr key={i} data-focus={s.line === focus || undefined} className={`border-t border-slate-900 ${failed ? 'bg-rose-500/15' : current ? 'bg-indigo-500/15' : ''}`}>
                <td className="px-2 text-right tabular-nums text-slate-400">{s.line}</td>
                <td className="px-2 font-bold text-indigo-300">{s.cmd}</td>
                <td className="truncate px-2 text-slate-200" title={s.text.slice(0, 300)}>{s.text.slice(s.cmd.length, 200).replace(/\s+/g, ' ').trim()}</td>
                <td className={`px-2 font-bold ${failed ? 'text-rose-300' : 'text-emerald-300'}`}>{failed ? 'FAIL' : i < played ? 'done' : ''}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {statements.length > WINDOW && <p className="px-2 py-1 text-xs text-slate-400">Showing statements {start + 1} to {Math.min(start + WINDOW, statements.length)} of {statements.length}.</p>}
    </div>
  );
}

export function MismatchTable({ mismatches }) {
  return (
    <div data-testid="jtag-mismatches">
      <DataTable
        dense
        accent="rose"
        maxHeight={140}
        rows={mismatches}
        rowKey={(r, i) => i}
        columns={[
          { key: 'line', label: 'Line', align: 'right' },
          { key: 'cmd', label: 'Scan' },
          { key: 'bit', label: 'First bad bit', align: 'right' },
          { key: 'expected', label: 'Expected', render: (r) => <span className="break-all text-emerald-300">{r.expected}</span> },
          { key: 'got', label: 'Got', render: (r) => <span className="break-all text-rose-300">{r.got}</span> },
          { key: 'mask', label: 'Mask', render: (r) => <span className="break-all">{r.mask}</span> }
        ]}
      />
    </div>
  );
}

/** Boundary cells, by pin name when a BSDL file is loaded. */
export function BoundaryResult({ bsdl, cells, drive, onDrive, driveDisabled, driveReason }) {
  if (!cells) {
    return <EmptyState title="Nothing captured yet" body="Scan the chain, load the device's BSDL file and press Sample boundary. Each boundary cell is listed here." />;
  }
  if (!bsdl) {
    return (
      <div className="grid grid-cols-8 gap-1 @lg:grid-cols-12" data-testid="jtag-cells">
        {cells.map((v, i) => (
          <div key={i} className={`rounded border text-center text-xs ${v ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300' : 'border-slate-800 bg-slate-950 text-slate-300'}`}>
            <span className="block text-[10px] text-slate-400">{i}</span>{v}
          </div>
        ))}
      </div>
    );
  }
  return (
    <DataTable
      dense
      maxHeight={260}
      rows={pinStates(bsdl, cells)}
      rowKey="port"
      columns={[
        { key: 'port', label: 'Port' },
        { key: 'pins', label: 'Pin', render: (r) => r.pins.join(', ') },
        { key: 'input', label: 'In', render: (r) => <span className={r.input === 1 ? 'font-bold text-emerald-300' : ''}>{r.input ?? ''}</span> },
        { key: 'output', label: 'Out', render: (r) => (r.outputCell !== undefined ? `${r.output}${r.driving ? '' : ' (off)'}` : '') },
        {
          key: 'drive',
          label: 'Drive (EXTEST)',
          render: (r) => r.outputCell !== undefined && (
            <span className="flex gap-1">
              {[0, 1].map((lv) => (
                <button key={lv} type="button" aria-label={`Drive ${r.port} ${lv ? 'high' : 'low'}`} onClick={() => onDrive(r.port, lv)} disabled={driveDisabled} title={driveReason} className={`rounded border px-2 text-xs disabled:opacity-40 ${drive[r.port] === lv ? 'border-amber-400 text-amber-300' : 'border-slate-700 text-slate-300'}`}>{lv}</button>
              ))}
              {r.port in drive && <button type="button" onClick={() => onDrive(r.port, null)} disabled={driveDisabled} className="rounded border border-slate-700 px-2 text-xs text-slate-300">off</button>}
            </span>
          )
        }
      ]}
    />
  );
}

export function IdcodeCheck({ bsdl, device }) {
  if (!bsdl || device?.idcode == null) return null;
  const ok = idcodeMatches(bsdl, device.idcode);
  if (ok === null) return null;
  return <span className={`text-xs font-bold ${ok ? 'text-emerald-300' : 'text-rose-300'}`}>{ok ? 'IDCODE matches the BSDL' : 'IDCODE does NOT match this BSDL'}</span>;
}
