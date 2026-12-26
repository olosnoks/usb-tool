import React, { useMemo, useState } from 'react';
import {
  AlertTriangle, CheckCircle2, CreditCard, Download, FileText, FolderOpen, ShieldAlert, Trash2, Upload, Zap
} from 'lucide-react';
import { DataTable, EmptyState, ToolbarButton } from '../../common/product';
import { BUILTIN_FLASH_MANIFESTS } from '../../../flasher';
import {
  accessGroupOf, accessSentence, asciiOf, blockAt, classicSectors, decodeAccessBits, decodeNdef, describeCard,
  diffDumps, hex2, hexSpaced, ndefFromDump, parseHex, word32
} from './proxmarkData';

export const SECTION = 'text-xs font-bold uppercase tracking-wider text-slate-300';

/** A labelled button that opens a file picker. */
export function FileButton({ label, accept, onFile, testId, icon: Icon = FolderOpen }) {
  return (
    <label className="inline-flex min-h-[28px] cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-md border border-slate-700 bg-slate-900 px-2.5 py-1 text-xs font-bold uppercase tracking-wide text-slate-200 hover:bg-slate-800 focus-within:ring-1 focus-within:ring-teal-400">
      <Icon className="h-3.5 w-3.5" aria-hidden="true" />
      {label}
      <input
        type="file"
        accept={accept}
        data-testid={testId}
        className="sr-only"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (file) onFile(file);
        }}
      />
    </label>
  );
}

/** Half-circle antenna voltage gauge. No value draws an empty dial, never a guess. */
export function Gauge({ label, sub, value, max = 60 }) {
  const has = typeof value === 'number' && Number.isFinite(value);
  const share = has ? Math.min(1, Math.max(0, value / max)) : 0;
  return (
    <figure className="min-w-0 text-center">
      <svg viewBox="0 0 100 58" className="mx-auto w-full max-w-[9rem]" role="img" aria-label={`${label} antenna ${has ? `${value} volts` : 'not measured'}`}>
        <path d="M8 52 A42 42 0 0 1 92 52" fill="none" stroke="currentColor" strokeWidth="8" className="text-slate-800" />
        {has && <path d="M8 52 A42 42 0 0 1 92 52" fill="none" stroke="currentColor" strokeWidth="8" pathLength="100" strokeDasharray={`${share * 100} 100`} className="text-teal-400" />}
        {[0, 0.25, 0.5, 0.75, 1].map((t) => (
          <line key={t} x1={50 - 34 * Math.cos(Math.PI * t)} y1={52 - 34 * Math.sin(Math.PI * t)} x2={50 - 30 * Math.cos(Math.PI * t)} y2={52 - 30 * Math.sin(Math.PI * t)} stroke="currentColor" className="text-slate-500" />
        ))}
        <text x="50" y="50" textAnchor="middle" fill="currentColor" className={`text-[15px] font-bold ${has ? 'text-slate-50' : 'text-slate-500'}`}>
          {has ? value.toFixed(1) : '--'}<tspan className="text-[9px]"> V</tspan>
        </text>
      </svg>
      <figcaption className="text-xs font-bold text-slate-200">{label}<span className="block font-normal text-slate-400">{sub}</span></figcaption>
    </figure>
  );
}

function Row({ label, children, note }) {
  return (
    <div className="grid grid-cols-[5.5rem_1fr] gap-x-2 border-b border-slate-800/70 py-1">
      <dt className="text-slate-400">{label}</dt>
      <dd className="min-w-0 break-words text-slate-100">
        {children}
        {note && <span className="block font-sans text-slate-400">{note}</span>}
      </dd>
    </div>
  );
}

/** Reader strip: firmware identity beside the two antenna gauges. */
export function DeviceCard({ identity, level, tuning, sample, action }) {
  const banner = identity?.rawVersionString?.replace(/[^\x20-\x7e\n]/g, ' ').trim();
  const field = (label, value) => (
    <div className="min-w-0">
      <dt className="text-slate-400">{label}</dt>
      <dd className="break-words text-slate-100">{value}</dd>
    </div>
  );
  return (
    <section aria-label="Device" className="flex shrink-0 flex-wrap items-center gap-x-5 gap-y-2 border-b border-slate-800 pb-2">
      <div className="min-w-0 flex-1 basis-64">
        <h3 className={SECTION}>Reader{sample ? ' (sample)' : ''}</h3>
        {identity ? (
          <>
            <dl className="flex flex-wrap gap-x-5 gap-y-1">
              {field('Target', identity.hardwareTarget)}
              {field('Commit', identity.gitHash.substring(0, 10))}
              {field('Build', identity.buildDate || 'N/A')}
              {field('Cleanliness', identity.isClean ? 'Clean Release' : 'Suspect / Dirty')}
              {!sample && field('Match', level)}
            </dl>
            {banner && (
              <details>
                <summary className="cursor-pointer text-slate-300">Firmware banner</summary>
                <pre className="max-h-24 overflow-auto whitespace-pre-wrap text-xs text-slate-200">{banner}</pre>
              </details>
            )}
          </>
        ) : (
          <p className="text-slate-400">No Proxmark connected. Firmware details appear after the handshake.</p>
        )}
        <p className="mt-1 text-slate-400">
          {tuning?.source ? `Antenna voltages from ${tuning.source}.` : 'Antenna voltages come from hw tune text: load a client log.'}
        </p>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div className="w-24"><Gauge label="LF" sub="125 kHz" value={tuning?.lf} /></div>
        <div className="w-24"><Gauge label="HF" sub="13.56 MHz" value={tuning?.hf} /></div>
      </div>
      {action}
    </section>
  );
}

export function IdentityPanel({ entry }) {
  if (!entry) {
    return (
      <div data-empty-state className="rounded-lg border border-dashed border-slate-700 p-3 text-center">
        <CreditCard className="mx-auto mb-1 h-6 w-6 text-teal-300" aria-hidden="true" />
        <p className="text-sm font-bold text-slate-100">No card identified</p>
        <p className="mt-1 text-slate-400">Connect a Proxmark3, lay your own card on the HF antenna and press Identify card. You can also load a client log or a JSON dump.</p>
      </div>
    );
  }
  const d = describeCard(entry);
  return (
    <section aria-label="Card identity">
      <p className="text-base font-bold leading-snug text-teal-300">{d.type}</p>
      <p className="font-sans text-slate-300">{d.about}</p>
      <dl className="mt-1">
        <Row label="UID" note={d.uidNote}><span className="text-base font-bold tracking-wider">{d.uid}</span></Row>
        <Row label="ATQA" note={d.atqaNote}>{d.atqa || '--'}</Row>
        <Row label="SAK" note={d.sakNote}>{d.sak || '--'}</Row>
        <Row label="Technology">{d.technology} (13.56 MHz)</Row>
        {entry.ats?.length > 0 && <Row label="ATS" note="Extra details an ISO 14443-4 card sends about itself.">{hexSpaced(entry.ats)}</Row>}
        <Row label="Source">{entry.source}</Row>
      </dl>
      <p className="mt-1 text-slate-400">The type is a guess from SAK. Clones and emulators can answer the same way.</p>
    </section>
  );
}

// Colours the fields of a MIFARE Classic block so a trailer reads at a glance.
function byteTone(layout, block, offset, isTrailer, i, changed) {
  if (changed?.has(block * (layout === 'pages' ? 4 : 16) + i)) return 'rounded-sm bg-amber-500/30 text-amber-100';
  if (isTrailer) return i < 6 ? 'text-violet-300' : i < 10 ? 'text-teal-300' : 'text-sky-300';
  if (layout === 'classic' && block === 0 && i < 4) return 'text-emerald-300';
  if (layout === 'pages' && block < 3) return 'text-emerald-300';
  return 'text-slate-100';
}

function HexBytes({ bytes, tone }) {
  return (
    <span className="whitespace-pre">
      {Array.from(bytes, (b, i) => <span key={i} className={tone(i)}>{hex2(b)}{i < bytes.length - 1 ? ' ' : ''}</span>)}
    </span>
  );
}

function AccessDetail({ dump, sector }) {
  const access = decodeAccessBits(blockAt(dump, sector.first + sector.count - 1));
  const label = (g) => {
    if (g.trailer) return `Block ${sector.first + sector.count - 1} (trailer)`;
    if (sector.count === 4) return `Block ${sector.first + g.group}`;
    return `Blocks ${sector.first + g.group * 5}-${sector.first + g.group * 5 + 4}`;
  };
  return (
    <section aria-label="Access conditions" className="border-b border-slate-800 pb-2">
      <h3 className={`${SECTION} flex flex-wrap items-center gap-2`}>
        Sector {sector.index} access bits <span className="text-teal-300">{access.bytes}</span>
        {access.valid
          ? <span className="inline-flex items-center gap-1 normal-case text-emerald-300"><CheckCircle2 className="h-3.5 w-3.5" /> consistent</span>
          : <span className="inline-flex items-center gap-1 normal-case text-rose-300"><AlertTriangle className="h-3.5 w-3.5" /> invalid: the inverted copies disagree</span>}
      </h3>
      {access.valid ? (
        <ul className="mt-1">
          {access.groups.map((g) => (
            <li key={g.group} className="grid grid-cols-[7.5rem_1fr] gap-x-2 py-0.5">
              <span className="text-slate-400">{label(g)} <span className="text-slate-300">{g.code}</span></span>
              <span className="font-sans text-slate-100">{accessSentence(g)}</span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-1 font-sans text-slate-300">A real MIFARE Classic locks a sector with bits like these, so the file is probably damaged or not a Classic dump.</p>
      )}
    </section>
  );
}

export function MemoryView({ dump, other }) {
  const [picked, setPicked] = useState(0);
  const classic = dump.layout === 'classic';
  const sectors = classic ? classicSectors(dump) : [{ index: 0, first: 0, count: Math.ceil(dump.bytes.length / dump.blockSize) }];
  const sector = sectors[Math.min(picked, sectors.length - 1)];
  const changed = useMemo(() => {
    if (!other) return null;
    const set = new Set();
    diffDumps(dump, other).rows.forEach((r) => r.offsets.forEach((o) => set.add(r.block * r.left.length + o)));
    return set;
  }, [dump, other]);
  return (
    <div className="space-y-2">
      {other && (
        <p className="text-slate-300"><span className="rounded-sm bg-amber-500/30 px-1 text-amber-100">Amber</span> marks bytes that differ from {other.name}.</p>
      )}
      {classic && <AccessDetail dump={dump} sector={sector} />}
      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-xs" aria-label="Memory">
          <thead>
            <tr className="text-left text-slate-300">
              <th className="w-8 border-b border-slate-700 py-1 pr-1 @md:pr-2 text-right font-bold">{classic || dump.layout === 'blocks' ? 'BLK' : 'PG'}</th>
              <th className="border-b border-slate-700 px-1 font-bold @md:px-2">HEX</th>
              <th className="border-b border-slate-700 px-2 font-bold">ASCII</th>
              {classic && <th className="hidden border-b border-slate-700 px-2 font-bold @3xl:table-cell">READ / WRITE</th>}
            </tr>
          </thead>
          {sectors.map((s) => {
            const access = classic ? decodeAccessBits(blockAt(dump, s.first + s.count - 1)) : null;
            return (
              <tbody key={s.index}>
                {classic && (
                  <tr>
                    <th colSpan={4} className="pt-1 text-left">
                      <button
                        type="button"
                        onClick={() => setPicked(s.index)}
                        aria-pressed={s.index === sector.index}
                        className={`w-full rounded-sm px-2 text-left text-xs font-bold uppercase tracking-wider ${s.index === sector.index ? 'bg-teal-500/15 text-teal-300' : 'bg-slate-900 text-slate-300 hover:bg-slate-800'}`}
                      >
                        Sector {s.index}{access.valid ? '' : ' · invalid access bits'}
                      </button>
                    </th>
                  </tr>
                )}
                {Array.from({ length: s.count }, (_, o) => {
                  const block = s.first + o;
                  const bytes = blockAt(dump, block);
                  const trailer = classic && o === s.count - 1;
                  const g = access?.valid ? access.groups[accessGroupOf(o, s.count)] : null;
                  return (
                    <tr key={block} className="hover:bg-slate-800/50">
                      <td className="py-px pr-1 text-right @md:pr-2 tabular-nums text-slate-400">{block}</td>
                      <td className="px-1 @md:px-2"><HexBytes bytes={bytes} tone={(i) => byteTone(dump.layout, block, o, trailer, i, changed)} /></td>
                      <td className="whitespace-pre px-2 text-slate-300">{asciiOf(bytes)}</td>
                      {classic && (
                        <td className="hidden whitespace-nowrap px-2 text-slate-300 @3xl:table-cell">
                          {!g ? '?' : g.trailer ? 'trailer' : `${g.read} / ${g.write}`}
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            );
          })}
        </table>
      </div>
      {classic && (
        <p className="text-slate-400">
          Trailer colours: <span className="text-violet-300">key A</span>, <span className="text-teal-300">access bits + user byte</span>, <span className="text-sky-300">key B</span>. <span className="text-emerald-300">UID</span> in block 0. A card never returns key A when read, so zeros there mean &quot;not shown&quot;.
        </p>
      )}
    </div>
  );
}

export function DiffView({ a, b }) {
  if (!a || !b) {
    return <EmptyState icon={FileText} title="Load two dumps" body="Load dump A on the Memory tab, then dump B here, to see which bytes changed between two readings of the same card." />;
  }
  const diff = diffDumps(a, b);
  const line = (bytes, offsets, tone) => <HexBytes bytes={bytes} tone={(i) => (offsets.includes(i) ? tone : 'text-slate-400')} />;
  return (
    <div className="space-y-2">
      <p className="text-slate-100" data-testid="pm3-diff-summary">
        <b className="text-teal-300">{diff.changedBytes}</b> byte(s) differ in <b className="text-teal-300">{diff.rows.length}</b> {a.layout === 'pages' ? 'page(s)' : 'block(s)'}.
        {!diff.sameLength && <span className="text-amber-300"> The files have different sizes.</span>}
      </p>
      <DataTable
        dense
        rowKey="block"
        rows={diff.rows}
        empty="The two dumps are identical."
        columns={[
          { key: 'block', label: a.layout === 'pages' ? 'Page' : 'Block', align: 'right', width: '4rem' },
          {
            key: 'bytes',
            label: 'A above, B below',
            render: (r) => (
              <div className="overflow-x-auto">
                <div>{line(r.left, r.offsets, 'rounded-sm bg-rose-500/30 text-rose-100')}</div>
                <div>{line(r.right, r.offsets, 'rounded-sm bg-emerald-500/30 text-emerald-100')}</div>
              </div>
            )
          }
        ]}
      />
    </div>
  );
}

export function NdefView({ dump }) {
  const [text, setText] = useState('');
  let records = [];
  let error = '';
  let source = '';
  try {
    if (text.trim()) {
      source = 'pasted bytes';
      records = decodeNdef(parseHex(text));
    } else if (dump) {
      source = dump.name;
      const message = ndefFromDump(dump);
      if (message) records = decodeNdef(message);
    }
  } catch (err) {
    error = err.message;
  }
  return (
    <div className="space-y-2">
      <label className="block">
        <span className={SECTION}>Paste an NDEF message as hex (leave empty to read dump A)</span>
        <textarea
          data-testid="pm3-ndef-input"
          value={text}
          onChange={(e) => setText(e.target.value)}
          rows={3}
          spellCheck={false}
          placeholder="D1 01 0C 55 04 65 78 61 6D 70 6C 65 2E 63 6F 6D"
          className="mt-1 w-full rounded border border-slate-700 bg-slate-950 p-2 font-mono text-xs text-slate-100 placeholder:text-slate-500 focus:border-teal-500 focus:outline-none"
        />
      </label>
      {error && <p role="alert" className="text-rose-300">{error}</p>}
      {!error && records.length > 0 && (
        <>
          <p className="text-slate-300">{records.length} record(s) from {source}</p>
          <DataTable
            dense
            rowKey={(r, i) => i}
            rows={records}
            columns={[
              { key: 'kind', label: 'Kind', width: '7rem' },
              { key: 'type', label: 'Type', render: (r) => `${r.tnf}: ${r.type || '-'}` },
              { key: 'value', label: 'Content', render: (r) => <span className="break-all text-slate-50">{r.value}</span> },
              { key: 'length', label: 'Bytes', align: 'right' }
            ]}
          />
        </>
      )}
      {!error && records.length === 0 && (
        <p data-empty-state className="text-slate-400">
          {source ? `No NDEF message found in ${source}.` : 'Load a tag dump on the Memory tab, or paste bytes above.'}
        </p>
      )}
    </div>
  );
}

const LOG_TONE = { tx: 'text-sky-300', rx: 'text-emerald-300', debug: 'text-slate-200', error: 'text-rose-300' };

export function ConsoleView({ logs, response, history, onClear, onSaveLog, onSaveResponse, onSaveIdentity }) {
  const [filter, setFilter] = useState('all');
  const shown = logs.filter((l) => filter === 'all' || (filter === 'frames' ? l.type === 'tx' || l.type === 'rx' : l.type === filter));
  return (
    <div className="space-y-3">
      <section aria-label="Live Traffic & Isolated Debug Messages">
        <div className="flex flex-wrap items-center gap-1.5 border-b border-slate-800 pb-1">
          <h3 className={`${SECTION} mr-auto`}>Device console ({logs.length})</h3>
          {[['all', 'All'], ['debug', 'Device text'], ['frames', 'Frames'], ['error', 'Errors']].map(([id, label]) => (
            <ToolbarButton key={id} label={label} active={filter === id} onClick={() => setFilter(id)} />
          ))}
          <ToolbarButton icon={Download} label="Save .txt" onClick={onSaveLog} disabled={!logs.length} />
          <ToolbarButton icon={Trash2} label="Clear" onClick={onClear} disabled={!logs.length} />
        </div>
        <div className="max-h-72 overflow-auto rounded bg-slate-950 p-2">
          {shown.length === 0 ? (
            <p className="text-slate-400">No frames exchanged yet. Connect a device, or load a client log.</p>
          ) : (
            shown.map((l, i) => (
              <div key={i} className={`flex gap-2 ${LOG_TONE[l.type]}`}>
                <span className="shrink-0 tabular-nums text-slate-400">{l.time ? new Date(l.time).toLocaleTimeString() : '--:--:--'}</span>
                <span className="min-w-0 whitespace-pre-wrap break-words">{l.text}</span>
              </div>
            ))
          )}
        </div>
      </section>
      <ResponseView response={response} onSave={onSaveResponse} />
      <section aria-label="Read history">
        <div className="flex flex-wrap items-center gap-1.5 border-b border-slate-800 pb-1">
          <h3 className={`${SECTION} mr-auto`}>Cards identified this session ({history.length})</h3>
          <ToolbarButton icon={Download} label="Export JSON" onClick={onSaveIdentity} disabled={!history.length} />
        </div>
        <DataTable
          dense
          rowKey={(r, i) => i}
          rows={history}
          empty="Nothing identified yet."
          columns={[
            { key: 'uid', label: 'UID', render: (r) => hexSpaced(r.uid) },
            { key: 'sak', label: 'SAK', render: (r) => describeCard(r).sak || '--' },
            { key: 'type', label: 'Type guess', render: (r) => describeCard(r).type },
            { key: 'source', label: 'Source' }
          ]}
        />
      </section>
    </div>
  );
}

export function ResponseView({ response, onSave }) {
  const rows = [];
  if (response) {
    for (let at = 0; at < response.payload.length; at += 16) rows.push(response.payload.subarray(at, at + 16));
  }
  return (
    <section aria-label="Last response">
      <div className="flex flex-wrap items-center gap-1.5 border-b border-slate-800 pb-1">
        <h3 className={`${SECTION} mr-auto`}>Last response</h3>
        <ToolbarButton icon={Download} label="Save bytes .bin" onClick={onSave} disabled={!response?.payload.length} />
      </div>
      {!response ? (
        <p className="py-1 text-slate-400">Replies from the Proxmark are shown here byte for byte.</p>
      ) : (
        <div className="py-1">
          <p className="text-slate-100">
            {response.name} · command 0x{response.cmd.toString(16).padStart(4, '0')} · status {response.status} · {response.payload.length} data byte(s)
          </p>
          <p className="text-slate-300">
            {response.args ? response.args.map((a, i) => `arg${i} ${word32(a)}`).join('  ') : 'NG reply: no argument words'}
          </p>
          <div className="max-h-48 overflow-auto rounded bg-slate-950 p-2">
            {rows.length === 0 ? <p className="text-slate-400">No data bytes.</p> : rows.map((r, i) => (
              <div key={i} className="whitespace-pre">
                <span className="text-slate-400">{(i * 16).toString(16).padStart(4, '0')}  </span>
                <span className="text-slate-100">{hexSpaced(r).padEnd(47)}</span>
                <span className="text-teal-300">  {asciiOf(r)}</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}

export function FirmwarePane({ target, onTarget, artifacts, onFile, status, error, onFlash, disabledReason }) {
  const manifest = BUILTIN_FLASH_MANIFESTS[target];
  return (
    <div className="space-y-2">
      <p className="font-sans text-slate-300">
        <b className="text-slate-100">Safe WebFlash Scaffold.</b> Target detection, in-browser SHA-256 verification and fail-closed bootloader flashing.
      </p>
      <label className="flex flex-wrap items-center gap-2">
        <span className={SECTION}>Flash Hardware Target</span>
        <select value={target} onChange={(e) => onTarget(e.target.value)} className="rounded border border-slate-700 bg-slate-950 px-2 py-1 text-xs text-slate-100">
          <option value="PM3RDV4">Proxmark3 RDV4</option>
          <option value="PM3GENERIC">Proxmark3 Generic (AT91SAM7S512)</option>
          <option value="PM3ICOPYX">Proxmark3 iCopy-X</option>
          <option value="PM5">Proxmark5 (Cortex-M7 DFU)</option>
        </select>
      </label>
      <p className="text-slate-300">
        {manifest?.notes || 'No notes available'} <span className="text-teal-300">Version: {manifest?.version} · Transport: {manifest?.requiredTransport}</span>
      </p>
      <h3 className={SECTION}>Required Firmware Blobs</h3>
      {manifest?.artifacts.map((art) => {
        const uploaded = artifacts[art.name];
        return (
          <div key={art.name} className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 py-1">
            <div className="min-w-0">
              <p className="text-slate-100">
                <b>{art.name}</b> <span className="text-slate-400">({(art.byteSize / 1024).toFixed(1)} KB){art.targetAddress != null && ` @ 0x${art.targetAddress.toString(16)}`}</span>
              </p>
              <p className="break-all text-slate-400">Expected SHA-256: {art.expectedSha256 || 'none published yet (flashing disabled)'}</p>
            </div>
            <div className="flex items-center gap-2">
              {uploaded?.valid === true && <span className="inline-flex items-center gap-1 text-emerald-300"><CheckCircle2 className="h-4 w-4" /> Hash Verified</span>}
              {uploaded?.valid === false && <span className="inline-flex items-center gap-1 text-rose-300"><AlertTriangle className="h-4 w-4" /> Hash Mismatch</span>}
              <FileButton label={uploaded?.file ? 'Replace File' : 'Select Binary'} icon={Upload} onFile={(f) => onFile(art.name, f)} />
            </div>
          </div>
        );
      })}
      {status && <p role="status" className="text-teal-300">{status}</p>}
      {error && <p role="alert" className="flex items-start gap-2 text-rose-300"><ShieldAlert className="h-4 w-4 shrink-0" /><span>{error}</span></p>}
      <div className="flex flex-wrap items-center justify-end gap-2">
        {disabledReason && <span className="mr-auto text-slate-300">{disabledReason}</span>}
        <ToolbarButton icon={Zap} label="Verify & Flash Firmware" onClick={onFlash} disabled={!!disabledReason} title={disabledReason || undefined} />
      </div>
    </div>
  );
}
