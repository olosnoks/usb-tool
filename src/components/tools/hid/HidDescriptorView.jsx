import React from 'react';
import { Copy, Download } from 'lucide-react';
import { reconstructItems } from '../../../utils/hidInspector';
import { DataTable, SplitPane, ToolbarButton } from '../../common/product';
import { PaneTitle, downloadText, fileStem } from './hidUi';

const cell = (v) => <span className="text-xs">{v}</span>;
const COLUMNS = [
  { key: 'collection', label: 'Collection', render: (r) => cell(r.collection) },
  { key: 'type', label: 'Type', render: (r) => cell(r.type) },
  { key: 'id', label: 'ID', align: 'right', render: (r) => cell(r.id) },
  { key: 'bytes', label: 'Bytes', align: 'right', render: (r) => cell(r.bytes) },
  { key: 'fields', label: 'Fields', render: (r) => cell(r.fields) }
];

/** "X, Y, Z, Rz (8b)", "Button 1..Button 16 (1b)", "Vendor-defined 0x21 x4 (8b)". */
export function fieldSummary(f) {
  const names = [...new Set(f.usages.map((u) => u.name))];
  let what = 'field';
  if (f.isConstant) what = 'pad';
  else if (f.isArray) what = `array of ${names.filter((n) => n !== 'Unassigned').join(', ')}`;
  else if (names.length > 4) what = `${names[0]}..${names[names.length - 1]}`;
  else if (names.length) what = names.join(', ');
  return `${what}${names.length < 2 && f.count > 1 ? ` x${f.count}` : ''} (${f.bitSize}b)`;
}

const listingText = (lines) => lines.map((l) => `${'  '.repeat(l.depth)}${l.item}${l.value === '' ? '' : ` (${l.value})`}`).join('\n');

/** The open device's descriptor: a report summary and an item-style listing. */
export default function HidDescriptorView({ collections, meta }) {
  const rows = collections.flatMap((col, ci) => [['inputReports', 'Input'], ['outputReports', 'Output'], ['featureReports', 'Feature']].flatMap(([kind, type]) => col[kind].map((r, ri) => ({
    key: `${ci}-${kind}-${ri}`,
    collection: col.name,
    type,
    id: r.reportId,
    bytes: r.byteLength,
    fields: r.fields.map(fieldSummary).join('; ')
  }))));
  const lines = reconstructItems(collections);
  return (
    <div className="flex min-h-[20rem] flex-1 flex-col rounded-lg border border-slate-800 bg-cyber-card">
      <SplitPane
        initial={0.58}
        left={(
          <div>
            <PaneTitle>Reports</PaneTitle>
            <DataTable columns={COLUMNS} rows={rows} rowKey="key" empty="No reports declared." />
          </div>
        )}
        right={(
          <div>
            <PaneTitle right={(
              <>
                <ToolbarButton icon={Copy} label="Copy" onClick={() => navigator.clipboard?.writeText(listingText(lines))} />
                <ToolbarButton icon={Download} label="Save" onClick={() => downloadText(`${fileStem(meta)}-descriptor.txt`, listingText(lines))} />
              </>
            )}
            >
              Items (reconstructed)
            </PaneTitle>
            <p className="px-3 py-1.5 text-amber-200">Rebuilt from the browser&apos;s parsed collections. These are not the raw descriptor bytes: order, nesting and repeated globals can differ.</p>
            <ol data-hid-items className="px-3 pb-3">
              {lines.map((l, i) => (
                <li key={i} style={{ paddingLeft: `${l.depth * 1.25}rem` }} className="whitespace-nowrap">
                  <span className="text-violet-300">{l.item}</span>{l.value !== '' && <span className="text-slate-100"> ({l.value})</span>}
                </li>
              ))}
            </ol>
          </div>
        )}
      />
    </div>
  );
}
