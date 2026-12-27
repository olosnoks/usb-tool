/** Views of the MIDI Monitor: event table, piano strips, inspector, controller bars. */
import React from 'react';
import { noteName, ccName, explainBytes, toHex, NOTE_NAMES } from '../../utils/midiTools.js';

export const FIELD = 'rounded-md border border-slate-700 bg-slate-950 px-2 py-1 font-mono text-xs text-slate-100 disabled:opacity-40';
export const LABEL = 'text-[11px] font-bold uppercase tracking-wider text-slate-300';
export const HEAD = 'flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 bg-slate-900/70 px-3 py-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-100';

/** One colour per filter category: chip for the table and filter buttons. */
export const TYPE_STYLE = {
  note: 'border-emerald-500/50 bg-emerald-500/15 text-emerald-300',
  cc: 'border-sky-500/50 bg-sky-500/15 text-sky-300',
  program: 'border-amber-500/50 bg-amber-500/15 text-amber-300',
  pitch: 'border-pink-500/50 bg-pink-500/15 text-pink-300',
  aftertouch: 'border-orange-500/50 bg-orange-500/15 text-orange-300',
  clock: 'border-slate-600 bg-slate-800 text-slate-300',
  sensing: 'border-slate-600 bg-slate-800 text-slate-300',
  mtc: 'border-teal-500/50 bg-teal-500/15 text-teal-300',
  system: 'border-indigo-500/50 bg-indigo-500/15 text-indigo-300',
  sysex: 'border-violet-500/50 bg-violet-500/15 text-violet-300',
  other: 'border-rose-500/50 bg-rose-500/15 text-rose-300',
};

const SHORT_TYPE = {
  'note-on': 'Note On', 'note-off': 'Note Off', 'control-change': 'CC', rpn: 'RPN', nrpn: 'NRPN', 'program-change': 'Program',
  'pitch-bend': 'Bend', 'channel-pressure': 'Pressure', 'poly-pressure': 'Poly AT', clock: 'Clock', start: 'Start',
  continue: 'Continue', stop: 'Stop', 'active-sensing': 'Sensing', 'mtc-quarter-frame': 'MTC QF', 'mtc-timecode': 'MTC',
  'song-position': 'Song pos', 'song-select': 'Song sel', 'tune-request': 'Tune', 'system-reset': 'Reset', sysex: 'SysEx',
  panic: 'Panic', unknown: 'Unknown',
};

export const fmtTime = (t) => (t === null || t === undefined ? '-' : (t / 1000).toFixed(3));

/** Note or controller column text. */
function subject(e, convention) {
  if (e.note !== undefined) return noteName(e.note, convention);
  if (e.type === 'control-change') return `${e.controller} ${e.controllerName}`;
  if (e.type === 'rpn' || e.type === 'nrpn') return e.parameterName || `0x${e.number.toString(16).toUpperCase().padStart(4, '0')}`;
  return '';
}

/** Note names follow the current convention even for events decoded under another one. */
export const eventText = (e, convention) => (e.noteName ? e.text.replace(e.noteName, noteName(e.note, convention)) : e.text);

const TH = 'sticky top-0 z-10 whitespace-nowrap border-b border-slate-700 bg-slate-900 px-2 py-1 text-left text-[11px] font-bold uppercase tracking-wider text-slate-300';

export function EventTable({ rows, convention, selectedId, onSelect }) {
  return (
    <table className="w-full border-collapse text-xs">
      <thead>
        <tr>
          <th scope="col" className={TH}>Time s</th>
          <th scope="col" className={`${TH} hidden @3xl:table-cell`}>Port</th>
          <th scope="col" className={TH}>Ch</th>
          <th scope="col" className={TH}>Type</th>
          <th scope="col" className={`${TH} hidden @md:table-cell`}>Note / control</th>
          <th scope="col" className={TH}>Data bytes</th>
          <th scope="col" className={`${TH} hidden @5xl:table-cell`}>Decoded</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((e) => {
          const out = e.dir === 'out';
          const text = eventText(e, convention);
          return (
            <tr
              key={e.id}
              tabIndex={onSelect ? 0 : undefined}
              aria-selected={onSelect ? e.id === selectedId : undefined}
              onClick={onSelect ? () => onSelect(e.id) : undefined}
              onKeyDown={onSelect ? (k) => { if (k.key === 'Enter' || k.key === ' ') { k.preventDefault(); onSelect(e.id); } } : undefined}
              title={text}
              className={`border-b border-slate-800/60 ${onSelect ? 'cursor-pointer' : ''} ${e.id === selectedId ? 'bg-violet-500/20' : 'even:bg-slate-900/40 hover:bg-slate-800/60'}`}
            >
              <td className="whitespace-nowrap px-2 py-0.5 tabular-nums text-slate-300">{fmtTime(e.t)}</td>
              <td className="hidden max-w-[11rem] truncate px-2 py-0.5 text-slate-300 @3xl:table-cell">
                <span className={`mr-1 font-bold ${out ? 'text-amber-300' : 'text-violet-300'}`} title={out ? 'sent' : 'received'}>{out ? 'OUT' : 'IN'}</span>
                {out ? e.to : e.from}
              </td>
              <td className="px-2 py-0.5 text-right tabular-nums text-slate-100">{e.channel ?? '-'}</td>
              <td className="px-2 py-0.5">
                <span className={`inline-block whitespace-nowrap rounded border px-1.5 text-[11px] font-bold ${TYPE_STYLE[e.category] || TYPE_STYLE.other}`}>{SHORT_TYPE[e.type] || e.type}</span>
              </td>
              <td className="hidden max-w-[10rem] truncate px-2 py-0.5 font-bold text-slate-100 @md:table-cell">{subject(e, convention)}</td>
              <td className="max-w-[9rem] truncate whitespace-nowrap px-2 py-0.5 text-slate-200 @5xl:max-w-[11rem]">{e.raw}</td>
              <td className="hidden max-w-0 truncate px-2 py-0.5 text-slate-300 @5xl:table-cell @5xl:w-full">{text}</td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

const isBlack = (n) => NOTE_NAMES[n % 12].includes('#');

/** 88-key strip (A0 to C8) lighting held notes: violet for received, amber for sent. */
export function PianoStrip({ notes, convention }) {
  const held = new Map();
  for (const n of notes) held.set(n.note, n.dir === 'out' && held.get(n.note) !== 'in' ? 'out' : 'in');
  const whites = [];
  const blacks = [];
  for (let n = 21; n <= 108; n++) {
    if (isBlack(n)) blacks.push({ n, after: whites.length });
    else whites.push(n);
  }
  const w = 100 / whites.length;
  const lit = (n) => (held.get(n) === 'in' ? 'bg-violet-400' : held.get(n) === 'out' ? 'bg-amber-400' : null);
  const names = [...held.keys()].sort((a, b) => a - b).map((n) => noteName(n, convention));
  return (
    <div className="shrink-0 rounded-md border border-slate-800 bg-slate-950 p-1.5">
      <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
        <span className={LABEL}>Held notes</span>
        <span data-testid="midi-held" className="min-w-0 truncate text-xs font-bold text-violet-300">{names.length ? names.join('  ') : <span className="text-slate-400">none</span>}</span>
      </div>
      <div className="relative h-12 select-none" aria-hidden="true">
        {whites.map((n, i) => (
          <div key={n} data-held={held.has(n) || undefined} className={`absolute bottom-0 top-0 flex items-end justify-center rounded-b-sm border-r border-slate-700 text-[9px] font-bold leading-none ${lit(n) ? `${lit(n)} text-slate-950` : 'bg-slate-200 text-slate-700'}`} style={{ left: `${i * w}%`, width: `${w}%` }}>
            {n % 12 === 0 && <span className="mb-0.5 hidden @3xl:inline">{noteName(n, convention)}</span>}
          </div>
        ))}
        {blacks.map(({ n, after }) => (
          <div key={n} data-held={held.has(n) || undefined} className={`absolute top-0 z-10 h-7 rounded-b-sm ${lit(n) || 'bg-slate-950'}`} style={{ left: `${after * w - w * 0.3}%`, width: `${w * 0.6}%` }} />
        ))}
      </div>
    </div>
  );
}

/** Playable 25-key keyboard of the Send tab. */
export function PlayKeyboard({ base, convention, disabled, onPress, onRelease }) {
  const keys = [];
  let white = 0;
  for (let n = base; n < base + 25 && n <= 127; n++) {
    const black = isBlack(n);
    keys.push({ n, black, at: white });
    if (!black) white++;
  }
  const w = 100 / Math.max(1, white);
  const handlers = (n) => ({
    disabled,
    'aria-label': `Note ${noteName(n, convention)}`,
    onPointerDown: (e) => { e.preventDefault(); onPress(n); },
    onPointerUp: () => onRelease(n),
    onPointerLeave: () => onRelease(n),
    onPointerCancel: () => onRelease(n),
  });
  return (
    <div className="relative h-32 w-full select-none disabled:opacity-40">
      {keys.filter((k) => !k.black).map((k) => (
        <button type="button" key={k.n} {...handlers(k.n)} className="absolute bottom-0 top-0 flex items-end justify-center rounded-b border border-slate-500 bg-slate-100 pb-1 text-[10px] font-bold text-slate-700 hover:bg-violet-200 active:bg-violet-400 disabled:bg-slate-400" style={{ left: `${k.at * w}%`, width: `${w}%` }}>
          {noteName(k.n, convention)}
        </button>
      ))}
      {keys.filter((k) => k.black).map((k) => (
        <button type="button" key={k.n} {...handlers(k.n)} className="absolute top-0 z-10 h-20 rounded-b border border-slate-700 bg-slate-950 hover:bg-violet-900 active:bg-violet-600" style={{ left: `${k.at * w - w * 0.3}%`, width: `${w * 0.6}%` }} />
      ))}
    </div>
  );
}

const Bar = ({ label, value, fraction, centred }) => (
  <div className="flex items-center gap-2 text-xs">
    <span className="w-36 shrink-0 truncate text-slate-300" title={label}>{label}</span>
    <span className="relative h-2.5 flex-1 overflow-hidden rounded-sm bg-slate-800">
      <span className="absolute inset-y-0 bg-violet-400" style={centred
        ? { left: `${Math.min(fraction, 0.5) * 100}%`, width: `${Math.abs(fraction - 0.5) * 100}%` }
        : { left: 0, width: `${fraction * 100}%` }} />
      {centred && <span className="absolute inset-y-0 left-1/2 w-px bg-slate-300" />}
    </span>
    <span className="w-12 shrink-0 text-right font-bold tabular-nums text-slate-100">{value}</span>
  </div>
);

/** Last value of every controller seen, plus pitch bend, pressure and program per channel. */
export function ControllerBars({ live, channelFilter }) {
  const want = (ch) => channelFilter === 'all' || ch === channelFilter;
  const ccs = [...live.cc.values()].filter((c) => want(c.channel)).sort((a, b) => a.channel - b.channel || a.controller - b.controller);
  const bends = [...live.bend].filter(([ch]) => want(ch));
  const pressures = [...live.pressure].filter(([ch]) => want(ch));
  const programs = [...live.program].filter(([ch]) => want(ch));
  if (!ccs.length && !bends.length && !pressures.length && !programs.length) {
    return <p className="px-3 py-2 text-xs text-slate-400">Move a knob, fader or wheel to see its value here.</p>;
  }
  return (
    <div className="space-y-1 px-3 py-2">
      {programs.length > 0 && (
        <div className="flex flex-wrap gap-1 pb-1">
          {programs.map(([ch, p]) => <span key={ch} className={`rounded border px-1.5 text-[11px] font-bold ${TYPE_STYLE.program}`}>Ch {ch} program {p}</span>)}
        </div>
      )}
      {bends.map(([ch, v]) => <Bar key={`b${ch}`} label={`${ch}: Pitch bend`} value={v > 0 ? `+${v}` : v} fraction={(v + 8192) / 16383} centred />)}
      {pressures.map(([ch, v]) => <Bar key={`p${ch}`} label={`${ch}: Pressure`} value={v} fraction={v / 127} />)}
      {ccs.map((c) => <Bar key={`${c.channel}|${c.controller}`} label={`${c.channel}: CC${c.controller} ${ccName(c.controller)}`} value={c.value} fraction={c.value / 127} />)}
    </div>
  );
}

/** Classic offset / hex / ASCII dump. */
export function HexDump({ bytes }) {
  const lines = [];
  for (let i = 0; i < bytes.length && i < 4096; i += 8) {
    const part = Array.from(bytes.slice(i, i + 8));
    lines.push(`${i.toString(16).toUpperCase().padStart(4, '0')}  ${toHex(part).padEnd(23)}  ${part.map((b) => (b >= 32 && b < 127 ? String.fromCharCode(b) : '.')).join('')}`);
  }
  if (bytes.length > 4096) lines.push(`... ${bytes.length - 4096} more bytes`);
  return <pre className="overflow-x-auto px-3 py-2 text-xs leading-relaxed text-slate-200">{lines.join('\n')}</pre>;
}

/** Byte-by-byte breakdown of one selected message. */
export function Inspector({ event, convention, children }) {
  if (!event) return <p className="px-3 py-2 text-xs text-slate-400">Select a row to see what each byte means.</p>;
  const bytes = event.raw ? event.raw.split(' ').map((h) => parseInt(h, 16)) : [];
  return (
    <div>
      <p data-testid="midi-inspector-text" className="break-words px-3 pt-2 text-xs font-bold text-slate-100">{eventText(event, convention)}</p>
      <table className="mt-1 w-full text-xs">
        <tbody>
          {explainBytes(bytes).map((r) => (
            <tr key={r.offset} className="border-b border-slate-800/60 align-top">
              <td className="w-10 px-3 py-0.5 tabular-nums text-slate-400">+{r.offset}</td>
              <td className="max-w-[8rem] break-words py-0.5 pr-2 font-bold text-violet-300">{r.hex.length > 29 ? `${r.hex.slice(0, 29)}...` : r.hex}</td>
              <td className="py-0.5 pr-3 text-slate-200">{r.meaning}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {event.type === 'sysex' && <HexDump bytes={bytes} />}
      {children && <div className="flex flex-wrap gap-1.5 px-3 py-2">{children}</div>}
    </div>
  );
}
