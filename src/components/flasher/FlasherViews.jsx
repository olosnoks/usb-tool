import React, { useEffect, useRef } from 'react';
import { AlertTriangle, CircleAlert, FileUp, Trash2, X } from 'lucide-react';
import { useAccent } from '../common/product';
import { FLASH_FREQS, FLASH_MODES, FLASH_SIZES, formatAddr, formatSize } from '../../utils/flasherPlan';

export const FIELD = 'rounded border border-slate-700 bg-slate-950 px-2 py-1 text-xs font-bold text-slate-100 outline-none focus:border-orange-400 disabled:opacity-50';
export const SMALL_BUTTON = 'inline-flex items-center gap-1.5 rounded border border-slate-700 bg-slate-900 px-2.5 py-1 text-xs font-bold uppercase tracking-wide text-slate-200 hover:border-orange-500/60 hover:text-slate-50 disabled:cursor-not-allowed disabled:opacity-40';

export function Heading({ children, right }) {
  const a = useAccent();
  return (
    <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-slate-700 pb-1">
      <h3 className={`text-xs font-bold uppercase tracking-[0.18em] ${a.text}`}>{children}</h3>
      {right && <div className="flex flex-wrap items-center gap-2 text-xs text-slate-300">{right}</div>}
    </div>
  );
}

const STATE_LOOK = {
  IDLE: 'border-slate-600 bg-slate-900 text-slate-200',
  SYNC: 'border-amber-500/60 bg-amber-500/15 text-amber-200',
  ERASE: 'border-amber-500/60 bg-amber-500/15 text-amber-200',
  DOWNLOAD: 'border-sky-500/60 bg-sky-500/15 text-sky-200',
  FINISH: 'border-emerald-500/60 bg-emerald-500/15 text-emerald-200',
  SENT: 'border-amber-500/60 bg-amber-500/15 text-amber-200',
  STOPPED: 'border-amber-500/60 bg-amber-500/15 text-amber-200',
  FAIL: 'border-rose-500/60 bg-rose-500/15 text-rose-200'
};

/** The chip / port header of a download tool, with its big state box. */
export function ChipHeader({ facts, state, children }) {
  return (
    <div className="flex shrink-0 flex-wrap items-stretch gap-px overflow-hidden rounded-md border border-slate-700 bg-slate-700">
      {facts.map(([label, value, hint]) => (
        <dl key={label} className="min-w-[8rem] flex-1 bg-slate-950 px-3 py-1.5">
          <dt className="text-xs font-bold uppercase tracking-wider text-slate-400">{label}</dt>
          <dd className="truncate text-sm font-bold text-slate-100" title={hint || value}>{value}</dd>
        </dl>
      ))}
      <div className="flex min-w-[8rem] flex-1 items-center justify-center bg-slate-950 px-2 py-1.5">{children}</div>
      <div data-testid="flash-state" className={`flex min-w-[9rem] flex-1 items-center justify-center border-l-4 px-3 py-1.5 font-display text-2xl font-bold tracking-[0.2em] ${STATE_LOOK[state] || STATE_LOOK.IDLE}`}>
        {state}
      </div>
    </div>
  );
}

function rowStatus(row, item, result) {
  if (result) {
    if (result.state === 'writing') return ['text-sky-300', `${result.percent}%`, result.percent];
    if (result.state === 'ok') return ['text-emerald-300', 'MD5 OK', 100];
    if (result.state === 'written') return ['text-amber-300', 'Not verified', 100];
    if (result.state === 'sent') return ['text-amber-300', 'Sent, unverified', 100];
    if (result.state === 'failed') return ['text-rose-300', 'FAILED', result.percent];
    if (result.state === 'stopped') return ['text-amber-300', 'Stopped', result.percent];
  }
  if (!row.enabled) return ['text-slate-400', 'Skipped'];
  if (item.errors.length) return ['text-rose-300', 'Error'];
  if (!row.fileInfo) return ['text-slate-400', 'No file'];
  if (item.warnings.length) return ['text-amber-300', 'Warning'];
  return ['text-slate-200', 'Ready'];
}

const TH = 'border-b border-slate-700 bg-slate-900 px-2 py-1 text-left text-xs font-bold uppercase tracking-wider text-slate-300';
const WIDE = 'hidden @md:table-cell';

/** One row per image: enable box, file, offset, size, end, checksum, progress and verify result. */
export function ImageTable({ rows, items, results, busy, onChange, onRemove, onClear, onFile }) {
  const inputs = useRef({});
  return (
    <div
      className="shrink-0 overflow-x-auto rounded-md border border-slate-700 bg-slate-950/80"
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => { e.preventDefault(); if (!busy && e.dataTransfer.files?.length) onFile(null, [...e.dataTransfer.files]); }}
    >
      <table className="w-full border-collapse text-xs text-slate-100" data-testid="image-table">
        <thead>
          <tr>
            <th scope="col" className={`${TH} w-8`}><span className="sr-only">Enable</span></th>
            <th scope="col" className={TH}>Image / file</th>
            <th scope="col" className={TH}>Offset</th>
            <th scope="col" className={`${TH} ${WIDE}`}>Size</th>
            <th scope="col" className={`${TH} ${WIDE}`}>End</th>
            <th scope="col" className={`${TH} ${WIDE}`}>MD5</th>
            <th scope="col" className={TH}>Status</th>
            <th scope="col" className={`${TH} w-8`}><span className="sr-only">Remove</span></th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row, i) => {
            const item = items[i];
            const [tone, text, percent] = rowStatus(row, item, results[row.id]);
            const badOffset = item.offset === null;
            return (
              <tr
                key={row.id}
                className={`border-b border-slate-800 ${item.errors.length ? 'bg-rose-500/10' : 'even:bg-slate-900/50'}`}
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => { e.preventDefault(); e.stopPropagation(); if (!busy && e.dataTransfer.files?.[0]) onFile(row.id, [e.dataTransfer.files[0]]); }}
              >
                <td className="px-2 py-1 align-middle">
                  <input type="checkbox" aria-label={`Enable ${row.label}`} checked={row.enabled} disabled={busy} onChange={(e) => onChange(row.id, { enabled: e.target.checked })} className="h-4 w-4 accent-orange-400" />
                </td>
                <td className="w-full max-w-0 px-2 py-1">
                  <input type="text" aria-label="Image name" value={row.label} disabled={busy} onChange={(e) => onChange(row.id, { label: e.target.value })} className="w-full min-w-[6rem] border-b border-transparent bg-transparent text-xs font-bold text-slate-100 outline-none hover:border-slate-600 focus:border-orange-400" />
                  <input ref={(el) => { inputs.current[row.id] = el; }} type="file" accept=".bin,.hex,.uf2" className="hidden" onChange={(e) => { if (e.target.files?.[0]) onFile(row.id, [e.target.files[0]]); e.target.value = ''; }} />
                  <div className="flex min-w-0 items-center gap-1.5">
                    <button type="button" disabled={busy} onClick={() => inputs.current[row.id]?.click()} className="flex min-w-0 items-center gap-1 text-left text-slate-300 hover:text-orange-300 disabled:opacity-60" title="Choose .bin, .hex or .uf2 (or drop a file on the row)">
                      <FileUp className="h-3.5 w-3.5 shrink-0" />
                      <span className="truncate">{row.fileInfo ? row.fileInfo.name : 'Choose file...'}</span>
                    </button>
                    {row.fileInfo && !busy && (
                      <button type="button" onClick={() => onClear(row.id)} title={`Clear file from ${row.label}`} aria-label={`Clear file from ${row.label}`} className="shrink-0 text-slate-400 hover:text-rose-300"><X className="h-3.5 w-3.5" /></button>
                    )}
                  </div>
                  {item.header && <div className="truncate text-slate-400">{item.header.chip || 'ESP'} image, {item.header.mode.toUpperCase()}{item.header.flashSize ? `, ${formatSize(item.header.flashSize)}` : ''}</div>}
                </td>
                <td className="px-2 py-1">
                  <input type="text" aria-label={`Offset of ${row.label}`} value={row.offset} disabled={busy} onChange={(e) => onChange(row.id, { offset: e.target.value })} className={`${FIELD} w-20 @md:w-24 ${badOffset ? 'border-rose-500 text-rose-200' : 'text-orange-200'}`} />
                </td>
                <td className={`whitespace-nowrap px-2 py-1 tabular-nums ${WIDE}`}>{row.fileInfo ? formatSize(item.size) : '-'}</td>
                <td className={`whitespace-nowrap px-2 py-1 tabular-nums text-slate-300 ${WIDE}`}>{item.end !== null && item.size ? formatAddr(item.end) : '-'}</td>
                <td className={`px-2 py-1 text-slate-300 ${WIDE}`} title={item.md5 || ''}>{item.md5 ? `${item.md5.slice(0, 8)}...` : '-'}</td>
                <td className="px-2 py-1 @md:min-w-[8rem]">
                  <div className={`font-bold @md:whitespace-nowrap ${tone}`}>{text}</div>
                  <div className="h-1.5 w-full overflow-hidden rounded-sm bg-slate-800">
                    <div className="h-full bg-orange-400" style={{ width: `${percent || 0}%` }} />
                  </div>
                </td>
                <td className="px-1 py-1">
                  <button type="button" disabled={busy || rows.length <= 1} onClick={() => onRemove(row.id)} title={rows.length <= 1 ? 'At least one row must remain' : `Remove ${row.label}`} aria-label={`Remove ${row.label}`} className="p-1 text-slate-400 hover:text-rose-300 disabled:opacity-30"><Trash2 className="h-3.5 w-3.5" /></button>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

/** Every error and warning, once each, under the table. */
export function Messages({ items }) {
  const seen = new Map();
  for (const it of items) {
    for (const m of it.errors) seen.set(m, { bad: true, text: m.startsWith('Overlaps') ? m : `${it.label}: ${m}` });
    for (const m of it.warnings) seen.set(`${it.id}${m}`, { bad: false, text: `${it.label}: ${m}` });
  }
  if (!seen.size) return null;
  return (
    <ul className="shrink-0 space-y-0.5 text-xs" data-testid="flash-messages">
      {[...seen.values()].map((m) => (
        <li key={m.text} className={`flex items-start gap-1.5 rounded px-2 py-1 ${m.bad ? 'bg-rose-500/15 text-rose-200' : 'bg-amber-500/15 text-amber-200'}`}>
          {m.bad ? <CircleAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" /> : <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />}
          <span>{m.text}</span>
        </li>
      ))}
    </ul>
  );
}

const BAR = ['bg-orange-400', 'bg-sky-400', 'bg-emerald-400', 'bg-violet-400', 'bg-amber-300', 'bg-teal-400', 'bg-pink-400', 'bg-indigo-400'];

/** Where each image lands: one lane per image on a shared address scale, overlaps in red. */
export function FlashMap({ items, overlaps, table, scale }) {
  const active = items.filter((i) => i.active && i.offset !== null);
  const pct = (v) => `${Math.min(100, (v / scale) * 100)}%`;
  const width = (from, to) => `${Math.max(0.6, (Math.max(0, Math.min(to, scale) - Math.min(from, scale)) / scale) * 100)}%`;
  return (
    <div className="shrink-0 rounded-md border border-slate-700 bg-slate-950 px-2 py-1.5 text-xs" data-testid="flash-map">
      {active.map((it) => (
        <div key={it.id} className="flex items-center gap-2 py-px">
          <span className="w-28 shrink-0 truncate font-bold text-slate-200">{it.label}</span>
          <div className="relative h-4 min-w-0 flex-1 rounded-sm bg-slate-900">
            {overlaps.map((o) => <div key={`${o.a}-${o.b}`} className="absolute inset-y-0 bg-rose-500/40" style={{ left: pct(o.start), width: width(o.start, o.end) }} />)}
            <div
              title={`${it.label}: ${formatAddr(it.offset)} - ${formatAddr(it.end)} (${formatSize(it.size)})`}
              className={`absolute inset-y-0.5 rounded-sm ${it.errors.length ? 'bg-rose-400' : BAR[items.indexOf(it) % BAR.length]}`}
              style={{ left: pct(it.offset), width: width(it.offset, it.end) }}
            />
          </div>
          <span className="hidden w-32 shrink-0 text-right tabular-nums text-slate-300 @md:block">{formatAddr(it.offset)}-{formatAddr(it.end)}</span>
        </div>
      ))}
      {table && (
        <div className="flex items-center gap-2 py-px">
          <span className="w-28 shrink-0 truncate text-slate-400">Partitions</span>
          <div className="relative h-5 min-w-0 flex-1 rounded-sm bg-slate-900">
            {table.filter((p) => p.offset < scale).map((p) => (
              <div key={p.name} title={`${p.name} (${p.typeName}/${p.subtypeName}): ${formatAddr(p.offset)}, ${formatSize(p.size)}`} className="absolute inset-y-0 overflow-hidden border-l border-slate-500 bg-slate-800 px-1 text-xs leading-5 text-slate-300" style={{ left: pct(p.offset), width: width(p.offset, p.offset + p.size) }}>
                <span className="truncate">{p.name}</span>
              </div>
            ))}
          </div>
          <span className="hidden w-32 shrink-0 @md:block" />
        </div>
      )}
      <div className="flex items-center gap-2 text-slate-400">
        <span className="w-28 shrink-0" />
        <div className="flex min-w-0 flex-1 justify-between border-t border-slate-700 tabular-nums">
          <span>0x0</span><span>{formatAddr(scale / 2)}</span><span>{formatAddr(scale)}</span>
        </div>
        <span className="hidden w-32 shrink-0 @md:block" />
      </div>
    </div>
  );
}

function Option({ label, value, onChange, options, disabled, title }) {
  return (
    <label className="flex items-center justify-between gap-2" title={title}>
      <span className="text-xs font-bold uppercase text-slate-300">{label}</span>
      <select value={value} disabled={disabled} onChange={(e) => onChange(e.target.value)} className={`${FIELD} w-40 min-w-0`}>
        {options.map(([v, text]) => <option key={v} value={v}>{text}</option>)}
      </select>
    </label>
  );
}

function Slider({ label, value, min, max, step, onChange, disabled }) {
  return (
    <label className="block">
      <span className="flex justify-between text-xs font-bold uppercase text-slate-300"><span>{label}</span><span className="text-orange-300">{value} ms</span></span>
      <input type="range" min={min} max={max} step={step} value={value} disabled={disabled} onChange={(e) => onChange(Number(e.target.value))} className="w-full accent-orange-400" />
    </label>
  );
}

export function FlashOptions({ options, set, busy }) {
  const rom = options.protocol === 'esp-rom';
  return (
    <div className="grid shrink-0 grid-cols-1 gap-x-4 gap-y-1.5 @sm:grid-cols-2">
      <Option label="SPI mode" value={options.mode} disabled={busy || !rom} onChange={(v) => set({ mode: v })} options={[['keep', 'Keep'], ...Object.keys(FLASH_MODES).map((m) => [m, m.toUpperCase()])]} title="Written into the bootloader header. Keep leaves your file unchanged." />
      <Option label="SPI speed" value={options.freq} disabled={busy || !rom} onChange={(v) => set({ freq: v })} options={[['keep', 'Keep'], ...FLASH_FREQS.map((f) => [f, `${f.slice(0, -1)} MHz`])]} />
      <Option label="Flash size" value={options.size} disabled={busy || !rom} onChange={(v) => set({ size: v })} options={[['keep', 'Keep'], ['detect', 'Detect'], ...FLASH_SIZES.map((s) => [String(s), formatSize(s)])]} />
      <Option label="Baud" value={String(options.baud)} disabled={busy || !rom} onChange={(v) => set({ baud: Number(v) })} options={[115200, 230400, 460800, 921600].map((b) => [String(b), String(b)])} title="Falls back to 115200 if the chip stops answering. ESP8266 stays at 115200." />
      <Option label="Protocol" value={options.protocol} disabled={busy} onChange={(v) => set({ protocol: v })} options={[['esp-rom', 'ESP ROM loader'], ['raw-stream', 'Raw UART stream (no protocol, unverified)']]} />
      <Option label="Block size" value={String(options.blockSize)} disabled={busy} onChange={(v) => set({ blockSize: Number(v) })} options={[256, 512, 1024, 2048, 4096].map((b) => [String(b), `${b} B`])} title="The ROM protocol writes at most 1024 bytes per block." />
      <label className="flex items-center gap-2 text-xs font-bold uppercase text-slate-200">
        <input type="checkbox" checked={options.eraseAll} disabled={busy || !rom} onChange={(e) => set({ eraseAll: e.target.checked })} className="h-4 w-4 accent-orange-400" />
        Erase all flash first
      </label>
      <label className="flex items-center gap-2 text-xs font-bold uppercase text-slate-200" title="zlib-compressed writes (ESP32 family)">
        <input type="checkbox" checked={options.compress} disabled={busy || !rom} onChange={(e) => set({ compress: e.target.checked })} className="h-4 w-4 accent-orange-400" />
        Compress
      </label>
      {rom ? (
        <>
          <Slider label="Reset pulse" value={options.resetMs} min={50} max={500} step={10} disabled={busy} onChange={(v) => set({ resetMs: v })} />
          <Slider label="Boot (IO0) hold" value={options.bootMs} min={20} max={250} step={5} disabled={busy} onChange={(v) => set({ bootMs: v })} />
        </>
      ) : (
        <Slider label="Delay per block" value={options.delayMs} min={0} max={50} step={5} disabled={busy} onChange={(v) => set({ delayMs: v })} />
      )}
    </div>
  );
}

export function Console({ lines }) {
  const box = useRef(null);
  useEffect(() => { if (box.current) box.current.scrollTop = box.current.scrollHeight; }, [lines]);
  return (
    <div ref={box} role="log" data-testid="flash-console" className="h-52 min-h-0 shrink-0 overflow-auto rounded-md border border-slate-700 bg-slate-950 p-2 font-mono text-xs leading-relaxed">
      {lines.length === 0 && <p className="text-slate-400">Nothing yet. Reading the chip and flashing are logged here and in the Terminal log.</p>}
      {lines.map((l) => (
        <div key={l.id} className={/ERROR|failed/i.test(l.text) ? 'text-rose-300' : /Verified|Done:/.test(l.text) ? 'text-emerald-300' : 'text-slate-200'}>
          <span className="mr-2 text-slate-400">{l.time}</span>{l.text}
        </div>
      ))}
    </div>
  );
}
