import React, { useRef, useState } from 'react';
import { FileSearch, ShieldAlert, Upload } from 'lucide-react';
import { hexDump, parseDescriptorHex } from '../../../utils/hidInspector';
import { parse, dump } from '../../../utils/usbrea/hid';
import { HID_SAMPLE_DESCRIPTOR } from '../../../data/samples/hidSample';
import { DataTable, EmptyState, SplitPane, ToolbarButton } from '../../common/product';
import { PaneTitle, field } from './hidUi';

/**
 * Decode a HID report descriptor pasted as hex (space, comma, 0x, C-array or `usbhid-dump` / `lsusb -v` style
 * lines). Pure client-side: nothing is sent to a device.
 */
export function decodeDescriptorText(text) {
  const bytes = parseDescriptorHex(text);
  const desc = parse(bytes);
  return { bytes, desc, listing: dump(desc) };
}

/** A .bin descriptor (for example from /sys/.../report_descriptor) becomes hex; text stays text. */
export function descriptorFileText(buffer) {
  const bytes = new Uint8Array(buffer);
  const printable = bytes.every((b) => b === 9 || b === 10 || b === 13 || (b >= 32 && b < 127));
  return printable ? new TextDecoder().decode(bytes) : hexDump(bytes);
}

const cell = (v) => <span className="text-xs">{v}</span>;
const COLUMNS = [
  { key: 'report', label: 'Report', render: (r) => cell(r.report) },
  { key: 'bits', label: 'Bits', align: 'right', render: (r) => cell(r.bits) },
  { key: 'layout', label: 'Count x size', align: 'right', render: (r) => cell(r.layout) },
  { key: 'usage', label: 'Usage', render: (r) => cell(r.usage) },
  { key: 'range', label: 'Logical', align: 'right', render: (r) => cell(r.range) },
  { key: 'flags', label: 'Flags', render: (r) => cell(r.flags) }
];

function fieldRows(desc) {
  return desc.reports.flatMap((r, ri) => r.fields.map((f, fi) => ({
    key: `${ri}-${fi}`,
    report: `${r.report_type}${r.report_id ? ` ${r.report_id}` : ''}`,
    bits: `${f.bit_offset}..${f.bit_offset + f.size * f.count - 1}`,
    layout: `${f.count} x ${f.size}`,
    usage: f.label(),
    range: `${f.logical_min}..${f.logical_max}`,
    flags: [f.constant ? 'Const' : 'Data', f.variable ? 'Var' : 'Array', f.relative ? 'Rel' : 'Abs'].join(',')
  })));
}

function attempt(text) {
  if (!text.trim()) return { result: null, error: '' };
  try { return { result: decodeDescriptorText(text), error: '' }; } catch (e) { return { result: null, error: e.message }; }
}

export default function HidDescriptorDecoder({ initialText = '' }) {
  const [text, setText] = useState(initialText);
  const [{ result, error }, setOutcome] = useState(() => attempt(initialText));
  const file = useRef(null);
  const run = (value) => setOutcome(attempt(value));

  const open = async (e) => {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    if (f.size > 65536) { setOutcome({ result: null, error: `${f.name} is ${f.size} bytes; a report descriptor is at most 65535.` }); return; }
    const value = descriptorFileText(await f.arrayBuffer());
    setText(value);
    run(value);
  };

  const input = (
    <div className="flex flex-col">
      <PaneTitle right={(
        <>
          <ToolbarButton label="Load example" title="Boot mouse descriptor from the HID specification" onClick={() => { setText(HID_SAMPLE_DESCRIPTOR); run(HID_SAMPLE_DESCRIPTOR); }} />
          <ToolbarButton icon={Upload} label="File" title="Open a .txt, .hex or binary descriptor file" onClick={() => file.current?.click()} />
          <ToolbarButton variant="primary" icon={FileSearch} label="Decode" disabled={!text.trim()} onClick={() => run(text)} />
        </>
      )}
      >
        Descriptor hex
      </PaneTitle>
      <input ref={file} data-hid-descriptor-input type="file" className="hidden" onChange={open} />
      <div className="space-y-2 p-3">
        <textarea value={text} onChange={(e) => setText(e.target.value)} rows={10} spellCheck={false} aria-label="HID report descriptor hex" placeholder="05 01 09 06 A1 01 05 07 19 E0 29 E7 15 00 25 01 75 01 95 08 81 02 ... C0" className={`${field} w-full`} />
        <p className="text-slate-300">Accepts spaced, comma or 0x bytes, C arrays with comments, and <code>usbhid-dump</code> / <code>lsusb -v</code> lines. Nothing is sent to any device.</p>
        {error && (
          <div role="alert" className="flex items-start gap-2 rounded border border-rose-500/50 bg-rose-500/10 p-2 font-bold text-rose-300">
            <ShieldAlert className="h-4 w-4 shrink-0" aria-hidden="true" /> {error}
          </div>
        )}
        {result && (
          <p className="text-slate-300">
            <b className="text-slate-100">{result.bytes.length} bytes</b>. Top-level: <b className="text-violet-300">{result.desc.top_usages.join(', ') || 'none'}</b>
            {result.desc.uses_report_ids ? ' (uses report IDs)' : ''}
          </p>
        )}
      </div>
    </div>
  );

  const output = result ? (
    <div>
      <PaneTitle>Report layout</PaneTitle>
      <ul className="px-3 py-1 text-slate-100">{result.desc.reports.map((r, i) => <li key={i}>{r.title()}</li>)}</ul>
      <DataTable columns={COLUMNS} rows={fieldRows(result.desc)} rowKey="key" empty="No report fields." />
      <PaneTitle>Item listing (offset, bytes, item)</PaneTitle>
      <pre className="overflow-auto p-3 text-xs text-slate-100">{result.listing}</pre>
    </div>
  ) : (
    <EmptyState icon={FileSearch} title="No descriptor decoded" body="Paste a report descriptor, open a file or load the example to see its reports, fields and items." />
  );

  return (
    <div className="flex min-h-[20rem] flex-1 flex-col rounded-lg border border-slate-800 bg-cyber-card">
      <SplitPane initial={0.36} left={input} right={output} />
    </div>
  );
}
