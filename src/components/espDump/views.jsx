// Presentation parts of the Silicon Memory Dump tool: chip card, flash map,
// eFuse table, hex viewer and decoded-contents view.
import React, { useEffect, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Download, Eye, EyeOff, Lock, LockOpen, HelpCircle } from 'lucide-react';
import { formatBytes } from '../../utils/espFlashDump';
import { parseEspImage } from '../../utils/espImage';
import { parseNvs } from '../../utils/espDumpNvs';
import { parsePartitionTable } from '../../utils/espPartitions';

export const BUTTON = 'inline-flex items-center gap-1.5 whitespace-nowrap rounded-md border border-slate-600 px-2.5 py-1 text-xs font-bold text-slate-100 hover:border-rose-400 hover:text-rose-200 disabled:opacity-40 disabled:hover:border-slate-600 disabled:hover:text-slate-100';
export const PRIMARY = 'inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-md border border-transparent bg-rose-400 px-3.5 py-1.5 text-xs font-bold uppercase tracking-wide text-slate-950 hover:bg-rose-300 disabled:opacity-40';
export const FIELD = 'rounded-md border border-slate-600 bg-slate-950 px-2 py-1 text-xs text-slate-100 focus:border-rose-400 focus:outline-none';
const TH = 'sticky top-0 z-10 whitespace-nowrap border-b border-slate-700 bg-slate-900 px-2 py-1 text-left text-xs font-bold uppercase tracking-wider text-slate-300';

export const hex = (n, pad = 0) => `0x${n.toString(16).toUpperCase().padStart(pad, '0')}`;

export function SectionTitle({ children, aside }) {
  return (
    <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-slate-700 bg-slate-900 px-2.5 py-1.5">
      <h3 className="text-xs font-bold uppercase tracking-widest text-rose-200">{children}</h3>
      {aside}
    </div>
  );
}

/** The chip drawn as a package with its marking printed on top. */
function Package({ info }) {
  const pins = (cls) => (
    <div className={`flex justify-around ${cls}`} aria-hidden="true">
      {Array.from({ length: 9 }, (_, i) => <span key={i} className="h-2 w-1.5 bg-slate-400" />)}
    </div>
  );
  return (
    <div className="w-40 shrink-0 px-1" data-testid="chip-package">
      {pins('px-2')}
      <div className="relative rounded-md border border-slate-600 bg-slate-950 px-2 py-3 text-center shadow-lg shadow-black/60">
        <span aria-hidden="true" className="absolute left-1.5 top-1.5 h-2 w-2 rounded-full border border-slate-400" />
        <div className="font-display text-base font-bold leading-tight text-slate-100">{info.family || info.chip}</div>
        <div className="text-xs text-rose-300">{info.revision ? `rev ${info.revision}` : 'rev unknown'}</div>
        <div className="truncate text-xs text-slate-400" title={info.chip}>{info.chip}</div>
      </div>
      {pins('px-2')}
    </div>
  );
}

const LAMPS = [
  ['secureBoot', 'Secure boot'],
  ['flashEncryption', 'Flash encryption'],
  ['jtagLock', 'JTAG lock'],
  ['downloadLock', 'Download lock']
];
const LAMP_LOOK = {
  on: { box: 'border-emerald-500/60 bg-emerald-500/10', text: 'text-emerald-300', icon: Lock, word: 'ON' },
  off: { box: 'border-amber-500/50 bg-amber-500/10', text: 'text-amber-300', icon: LockOpen, word: 'OFF' },
  unknown: { box: 'border-slate-700 bg-slate-950', text: 'text-slate-300', icon: HelpCircle, word: 'UNKNOWN' }
};

export function ChipCard({ info, security }) {
  const flash = info.flash;
  const rows = [
    ['MAC address', info.mac || 'not readable'],
    ['Flash', flash ? `${flash.manufacturerName} · ${flash.sizeBytes ? formatBytes(flash.sizeBytes) : 'size unknown'}` : 'not detected'],
    ['Flash ID', flash ? `${hex(flash.manufacturer, 2)} ${flash.device}` : '--'],
    ['Crystal', info.crystalMHz ? `${info.crystalMHz} MHz` : '--'],
    ['Features', info.features?.length ? info.features.map((f) => f.trim()).join(', ') : '--']
  ];
  return (
    <section aria-label="Chip identity" className="flex shrink-0 flex-wrap items-center gap-x-5 gap-y-3 rounded-lg border border-rose-500/30 bg-slate-950/80 p-3">
      <Package info={info} />
      <dl className="grid min-w-0 flex-1 basis-72 grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 text-xs">
        {rows.map(([k, v]) => (
          <React.Fragment key={k}>
            <dt className="text-slate-400">{k}</dt>
            <dd className="break-words font-bold text-slate-100">{v}</dd>
          </React.Fragment>
        ))}
      </dl>
      <ul className="grid min-w-0 flex-1 basis-72 grid-cols-2 gap-1.5" aria-label="Security state">
        {LAMPS.map(([key, label]) => {
          const s = security[key];
          const look = LAMP_LOOK[s.state];
          const Icon = look.icon;
          return (
            <li key={key} data-testid={`lamp-${key}`} data-state={s.state} className={`flex items-start gap-2 rounded-md border px-2 py-1.5 ${look.box}`}>
              <Icon className={`mt-0.5 h-4 w-4 shrink-0 ${look.text}`} aria-hidden="true" />
              <div className="min-w-0 text-xs leading-tight">
                <div className="font-bold text-slate-100">{label} <span className={look.text}>{look.word}</span></div>
                <div className="text-slate-300">{s.detail}</div>
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

const SEGMENT = {
  app: 'bg-rose-400', nvs: 'bg-amber-400', spiffs: 'bg-sky-400', littlefs: 'bg-sky-400', fat: 'bg-sky-400',
  ota: 'bg-violet-400', phy: 'bg-teal-400', coredump: 'bg-indigo-400', system: 'bg-slate-400'
};
const colorOf = (p) => SEGMENT[p.typeName === 'app' ? 'app' : p.subtypeName] || SEGMENT[p.typeName === 'system' ? 'system' : 'phy'];

/** Bootloader and partition table (fixed places) followed by the table's partitions. */
export function flashRegions(table, bootloaderOffset) {
  const boot = bootloaderOffset ?? 0x1000;
  return [
    { name: 'bootloader', typeName: 'system', subtypeName: 'boot', offset: boot, size: 0x8000 - boot },
    { name: 'partition table', typeName: 'system', subtypeName: 'table', offset: 0x8000, size: 0x1000 },
    ...table.partitions
  ];
}

export function FlashMap({ regions, flashSize, action, actionDisabled, disabledReason, onAction, selectedOffset }) {
  const total = Math.max(flashSize || 0, ...regions.map((r) => r.offset + r.size));
  const largest = Math.max(...regions.map((r) => r.size));
  return (
    <div>
      <div className="px-2.5 pt-2">
        <div className="relative h-6 overflow-hidden rounded border border-slate-700 bg-slate-950" role="img" aria-label="Flash layout to scale">
          {regions.map((r) => (
            <span key={`${r.name}-${r.offset}`} title={`${r.name} ${hex(r.offset)} ${formatBytes(r.size)}`}
              className={`absolute inset-y-0 border-r border-slate-950 ${colorOf(r)}`}
              style={{ left: `${(r.offset / total) * 100}%`, width: `${Math.max((r.size / total) * 100, 0.4)}%` }} />
          ))}
        </div>
        <div className="flex justify-between text-xs text-slate-400">
          <span>0x0</span><span>{flashSize ? formatBytes(flashSize) : `${hex(total)} (end of table)`}</span>
        </div>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-xs">
          <thead>
            <tr><th className={TH}>Partition</th><th className={TH}>Type</th><th className={TH}>Offset</th><th className={TH}>Size</th><th className={TH}><span className="sr-only">Action</span></th></tr>
          </thead>
          <tbody>
            {regions.map((r) => (
              <tr key={`${r.name}-${r.offset}`} className={`border-b border-slate-800 ${selectedOffset === r.offset ? 'bg-rose-500/15' : 'even:bg-slate-900/40'}`}>
                <td className="px-2 py-1">
                  <div className="font-bold text-slate-100">{r.name || '(unnamed)'}
                    {r.encrypted && <span className="ml-1 text-emerald-300">encrypted</span>}
                    {r.readonly && <span className="ml-1 text-slate-300">readonly</span>}
                  </div>
                  <div className={`h-1 rounded ${colorOf(r)}`} style={{ width: `${Math.max((r.size / largest) * 100, 3)}%` }} />
                </td>
                <td className="whitespace-nowrap px-2 py-1 text-slate-300">{r.typeName} / {r.subtypeName}</td>
                <td className="px-2 py-1 text-slate-100">{hex(r.offset)}</td>
                <td className="whitespace-nowrap px-2 py-1 text-right text-slate-100">{formatBytes(r.size)}</td>
                <td className="px-2 py-1 text-right">
                  <button type="button" className={BUTTON} disabled={actionDisabled} title={disabledReason || `${action} ${r.name}`}
                    aria-label={`${action} ${r.name}`} onClick={() => onAction(r)}>{action}</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

const TONE = { ok: 'text-emerald-300', warn: 'text-amber-300', info: 'text-slate-200' };

export function EfuseTable({ rows }) {
  const blocks = [...new Set(rows.map((r) => r.block))];
  return (
    <table className="w-full border-collapse text-xs">
      <thead>
        <tr><th className={TH}>Field</th><th className={TH}>Bits</th><th className={TH}>Value</th><th className={TH}>Meaning</th></tr>
      </thead>
      {blocks.map((block) => (
        <tbody key={block}>
          <tr><th colSpan={4} className="border-y border-slate-700 bg-rose-500/10 px-2 py-1 text-left text-xs font-bold text-rose-200">{block}</th></tr>
          {rows.filter((r) => r.block === block).map((r) => (
            <tr key={r.name} className="border-b border-slate-800 even:bg-slate-900/40">
              <td className="break-all px-2 py-0.5 font-bold text-slate-100">{r.name}</td>
              <td className="whitespace-nowrap px-2 py-0.5 text-slate-400">{r.at}</td>
              <td className="px-2 py-0.5 text-slate-100">{r.value}</td>
              <td className={`px-2 py-0.5 ${TONE[r.tone]}`}>{r.meaning}</td>
            </tr>
          ))}
        </tbody>
      ))}
    </table>
  );
}

const PAGE = 4096;

export function HexViewer({ bytes, base }) {
  const [page, setPage] = useState(0);
  const [goto, setGoto] = useState('');
  const [note, setNote] = useState('');
  const pages = Math.max(1, Math.ceil(bytes.length / PAGE));
  useEffect(() => { setPage(0); setNote(''); }, [bytes]);
  const current = Math.min(page, pages - 1);
  const rows = [];
  for (let at = current * PAGE; at < Math.min(bytes.length, (current + 1) * PAGE); at += 16) {
    const slice = bytes.subarray(at, at + 16);
    rows.push({
      at,
      hex: Array.from(slice, (b, i) => `${i === 8 ? ' ' : ''}${b.toString(16).padStart(2, '0')}`).join(' '),
      ascii: Array.from(slice, (b) => (b >= 32 && b < 127 ? String.fromCharCode(b) : '.')).join('')
    });
  }
  const jump = (e) => {
    e.preventDefault();
    const address = /^\s*(0x)?[0-9a-f]+\s*$/i.test(goto) ? parseInt(goto, 16) : NaN;
    if (!(address >= base && address < base + bytes.length)) {
      setNote(`Enter a hex address from ${hex(base)} to ${hex(base + bytes.length - 1)}.`);
      return;
    }
    setNote('');
    setPage(Math.floor((address - base) / PAGE));
  };
  return (
    <div className="flex min-h-0 flex-1 flex-col" data-testid="hex-viewer">
      <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-slate-800 px-2 py-1">
        <button type="button" className={BUTTON} disabled={current === 0} onClick={() => setPage(current - 1)} aria-label="Previous page"><ChevronLeft className="h-3.5 w-3.5" /></button>
        <span className="text-xs text-slate-300">Page {current + 1} of {pages}</span>
        <button type="button" className={BUTTON} disabled={current >= pages - 1} onClick={() => setPage(current + 1)} aria-label="Next page"><ChevronRight className="h-3.5 w-3.5" /></button>
        <form onSubmit={jump} className="ml-auto flex items-center gap-1.5">
          <input className={`${FIELD} w-28`} aria-label="Go to address" placeholder="0x..." value={goto} onChange={(e) => setGoto(e.target.value)} />
          <button type="submit" className={BUTTON}>Go</button>
        </form>
        {note && <p className="basis-full text-xs text-amber-300">{note}</p>}
      </div>
      <div className="min-h-0 flex-1 overflow-auto px-2 py-1">
        <pre className="text-xs leading-5 text-slate-100">
          {rows.map((r) => (
            <div key={r.at}>
              <span className="text-rose-300">{(base + r.at).toString(16).padStart(8, '0')}</span>{'  '}
              {r.hex.padEnd(48)}{'  '}
              <span className="text-slate-300">{r.ascii}</span>
            </div>
          ))}
        </pre>
      </div>
    </div>
  );
}

/** What the loaded bytes are: an app image, NVS pages, a partition table, or nothing known. */
export function decodeContents(bytes) {
  const image = parseEspImage(bytes);
  if (image) return { kind: 'image', image };
  if (bytes[0] === 0xaa && bytes[1] === 0x50) {
    try { return { kind: 'table', table: parsePartitionTable(bytes) }; } catch (_) { /* not a table */ }
  }
  const nvs = parseNvs(bytes);
  if (nvs.pages && nvs.entries.length) return { kind: 'nvs', nvs };
  return { kind: 'unknown' };
}

export function Decoded({ bytes }) {
  const found = useMemo(() => decodeContents(bytes), [bytes]);
  const [reveal, setReveal] = useState(false);
  if (found.kind === 'image') {
    const { image } = found;
    const app = image.app;
    const rows = [
      ...(app ? [['Project', app.project], ['Version', app.version], ['Built', `${app.date} ${app.time}`], ['ESP-IDF', app.idf], ['Secure version', app.secureVersion]] : []),
      ['Built for', image.chip], ['Entry point', hex(image.entry, 8)], ['Flash mode', image.flashMode],
      ['Flash size in header', image.flashSize], ['SHA-256 appended', image.hashAppended ? 'yes' : 'no']
    ];
    return (
      <div className="p-2" data-testid="decoded-image">
        <h4 className="mb-1 text-xs font-bold uppercase tracking-wider text-rose-200">{app ? 'Application image' : 'Firmware image'}</h4>
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-0.5 text-xs">
          {rows.map(([k, v]) => (
            <React.Fragment key={k}><dt className="text-slate-400">{k}</dt><dd className="font-bold text-slate-100">{v}</dd></React.Fragment>
          ))}
        </dl>
        <table className="mt-3 w-full border-collapse text-xs">
          <thead><tr><th className={TH}>Segment</th><th className={TH}>Load address</th><th className={TH}>Length</th></tr></thead>
          <tbody>
            {image.segments.map((s) => (
              <tr key={s.index} className="border-b border-slate-800 text-slate-100">
                <td className="px-2 py-0.5">{s.index}</td><td className="px-2 py-0.5">{hex(s.address, 8)}</td><td className="px-2 py-0.5">{s.length.toLocaleString()} bytes</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  }
  if (found.kind === 'nvs') {
    const { entries, pages, warnings } = found.nvs;
    return (
      <div data-testid="decoded-nvs">
        <div className="flex flex-wrap items-center justify-between gap-2 px-2 py-1">
          <span className="text-xs text-slate-300">{entries.length} entries in {pages} NVS page(s)</span>
          <button type="button" className={BUTTON} onClick={() => setReveal(!reveal)} aria-pressed={reveal}>
            {reveal ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}{reveal ? 'Hide values' : 'Show values'}
          </button>
        </div>
        {warnings.map((w) => <p key={w} className="px-2 text-xs text-amber-300">{w}</p>)}
        <table className="w-full border-collapse text-xs">
          <thead><tr><th className={TH}>Namespace</th><th className={TH}>Key</th><th className={TH}>Type</th><th className={TH}>Value</th></tr></thead>
          <tbody>
            {entries.map((e, i) => (
              <tr key={`${e.namespace}-${e.key}-${i}`} className="border-b border-slate-800 even:bg-slate-900/40">
                <td className="px-2 py-0.5 text-slate-300">{e.namespace}</td>
                <td className="px-2 py-0.5 font-bold text-slate-100">{e.key}</td>
                <td className="px-2 py-0.5 text-slate-300">{e.type}</td>
                <td className="break-all px-2 py-0.5 text-slate-100">{reveal ? e.value : <span className="text-slate-300">hidden ({e.size} B)</span>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  }
  if (found.kind === 'table') {
    return (
      <div className="p-2 text-xs" data-testid="decoded-table">
        <h4 className="mb-1 font-bold uppercase tracking-wider text-rose-200">Partition table</h4>
        {found.table.partitions.map((p) => (
          <div key={p.offset} className="text-slate-100">{p.name} <span className="text-slate-300">{p.typeName}/{p.subtypeName} {hex(p.offset)} {formatBytes(p.size)}</span></div>
        ))}
      </div>
    );
  }
  return <p className="p-3 text-xs text-slate-300">No app image, NVS page or partition table at the start of these bytes. Encrypted or erased regions look like this too.</p>;
}

export function SaveButton({ disabled, title, onClick }) {
  return <button type="button" className={BUTTON} disabled={disabled} title={title} onClick={onClick}><Download className="h-3.5 w-3.5" />Save .bin</button>;
}
