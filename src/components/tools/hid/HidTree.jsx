import React from 'react';
import { ChevronRight, Gamepad2, ShieldAlert } from 'lucide-react';
import { usagePageName } from '../../../utils/hidInspector';
import { PaneTitle, hex4 } from './hidUi';

const KINDS = [['inputReports', 'IN'], ['outputReports', 'OUT'], ['featureReports', 'FEAT']];

/** Rows for one report's fields, with each input row's index into the decoded field list. */
function fieldRows(report) {
  const rows = [];
  let index = 0;
  for (const f of report.fields) {
    const name = f.usages[0]?.name || usagePageName(f.usagePage);
    if (f.isConstant) rows.push({ name: `padding (${f.totalBits} bit)`, indices: [] });
    else if (f.isArray) rows.push({ name: `${usagePageName(f.usagePage)} array x${f.count}`, indices: [index++], size: f.bitSize });
    else if (f.usagePage === 0x09 && f.count > 4) {
      const last = f.usages[f.usages.length - 1]?.name.replace('Button ', '');
      rows.push({ name: `${name}-${last}`, indices: Array.from({ length: f.count }, () => index++), size: f.bitSize, group: true });
    } else {
      // Repeats of one usage (vendor byte blocks) collapse into a single row.
      for (let i = 0; i < f.count; i++) {
        const label = f.usages[Math.min(i, f.usages.length - 1)]?.name || name;
        const last = rows[rows.length - 1];
        if (last?.name === label && last.repeat) { last.repeat += 1; last.indices.push(index++); }
        else rows.push({ name: label, indices: [index++], size: f.bitSize, repeat: 1 });
      }
    }
  }
  return rows;
}

function rowValue(row, decoded) {
  const hits = row.indices.map((i) => decoded[i]).filter(Boolean);
  if (!hits.length) return '';
  if (row.group) return hits.filter((f) => f.value).map((f) => f.label.replace('Button ', '')).join(' ') || '-';
  if (hits.length > 1) return hits.map((f) => f.value).join(' ');
  const [f] = hits;
  return f.type === 'array' ? f.active.join(', ') || '-' : f.value;
}

export default function HidTree({ state, latest, onOpen, onSelectReport }) {
  const { collections, granted, device, meta, reportId, phase } = state;
  return (
    <div data-hid-tree className="flex min-h-0 flex-col">
      <PaneTitle>Devices</PaneTitle>
      <ul className="py-1">
        {meta && (
          <li className="flex items-center gap-2 bg-violet-500/10 px-3 py-1">
            <Gamepad2 className="h-4 w-4 shrink-0 text-violet-300" aria-hidden="true" />
            <span className="min-w-0 flex-1 truncate font-bold text-slate-100">{meta.productName || '(no name)'}</span>
            <span className="text-slate-300">{hex4(meta.vendorId)}:{hex4(meta.productId)}</span>
          </li>
        )}
        {granted.filter((d) => d !== device).map((d, i) => (
          <li key={i} className="flex items-center gap-2 px-3 py-1">
            <span className="min-w-0 flex-1 truncate text-slate-300">{d.productName || '(no name)'} <span className="text-slate-400">{hex4(d.vendorId)}:{hex4(d.productId)}</span></span>
            <button type="button" disabled={phase === 'sample'} title={phase === 'sample' ? 'Exit the sample device first' : 'Open this allowed device'} onClick={() => onOpen(d)} className="rounded border border-slate-700 px-2 py-0.5 font-bold text-slate-200 hover:bg-slate-800 disabled:opacity-40">Open</button>
          </li>
        ))}
        {!meta && !granted.length && <li className="px-3 py-1 text-slate-400">No allowed devices yet.</li>}
      </ul>

      {collections.length > 0 && <PaneTitle>Collections and usages</PaneTitle>}
      {collections.map((col, ci) => (
        <details key={ci} open className="group border-b border-slate-800">
          <summary className="flex cursor-pointer list-none items-center gap-1 px-2 py-1 font-bold text-slate-100 hover:bg-slate-800/60">
            <ChevronRight className="h-3.5 w-3.5 text-violet-300 group-open:rotate-90" aria-hidden="true" />
            <span className="min-w-0 flex-1 truncate">{col.name}</span>
            <span className="font-normal text-slate-400">{hex4(col.usagePage)}:{hex4(col.usage)}</span>
          </summary>
          {KINDS.flatMap(([kind, short]) => col[kind].map((r, ri) => {
            const decoded = kind === 'inputReports' ? latest[r.reportId]?.fields ?? [] : [];
            const selected = kind === 'inputReports' && r.reportId === reportId;
            return (
              <div key={`${kind}${ri}`} className="ml-4 border-l border-slate-700">
                <button type="button" disabled={kind !== 'inputReports'} onClick={() => onSelectReport(r.reportId)} className={`flex w-full items-center gap-2 py-0.5 pl-2 pr-3 text-left ${selected ? 'bg-violet-500/15 text-violet-200' : 'text-slate-200 enabled:hover:bg-slate-800/60'}`}>
                  <span className="w-9 font-bold text-violet-300">{short}</span>
                  <span className="flex-1">report {r.reportId}</span>
                  <span className="text-slate-400">{r.byteLength} B</span>
                </button>
                <ul>
                  {fieldRows(r).map((row, i) => (
                    <li key={i} className="flex items-baseline gap-2 py-px pl-6 pr-3">
                      <span className="min-w-0 flex-1 truncate text-slate-300">{row.name}{row.repeat > 1 ? ` x${row.repeat}` : ''}</span>
                      <span className="max-w-[9rem] truncate font-bold tabular-nums text-slate-100">{rowValue(row, decoded)}</span>
                    </li>
                  ))}
                </ul>
              </div>
            );
          }))}
        </details>
      ))}
      <p className="mt-auto flex gap-2 px-3 py-2 text-slate-400">
        <ShieldAlert className="h-4 w-4 shrink-0" aria-hidden="true" />
        Chrome hides keyboard, mouse and security-key collections from web pages, so they never appear here.
      </p>
    </div>
  );
}
