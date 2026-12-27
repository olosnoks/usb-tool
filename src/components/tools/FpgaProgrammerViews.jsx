import React, { useState } from 'react';
import { DataTable, EmptyState } from '../common/product';
import { FileCode2 } from 'lucide-react';
import { planErase, planPages } from '../../utils/fpgaProgrammer';

export const hex = (n, pad = 0) => `0x${n.toString(16).toUpperCase().padStart(pad, '0')}`;
export const hex6 = (n) => hex(n, 6);
export const kb = (n) => (n % 1024 === 0 ? `${n / 1024} KB` : `${(n / 1024).toFixed(1)} KB`);

export const FIELD = 'min-w-0 rounded border border-slate-700 bg-slate-950 px-2 py-1 text-xs text-slate-100 outline-none focus:border-violet-400 disabled:opacity-50';
export const BTN = 'inline-flex min-h-[28px] cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-md border border-slate-700 bg-slate-900 px-2.5 py-1 text-xs font-bold text-slate-200 hover:border-slate-500 disabled:pointer-events-none disabled:opacity-40';
export const HEAD = 'text-[11px] font-bold uppercase tracking-wider text-slate-300';

export const OPERATIONS = [
  { id: 'program', label: 'Program flash', hint: 'Erase, write, verify. Stays after power-off.', phases: ['erase', 'program', 'verify'] },
  { id: 'sram', label: 'Program SRAM', hint: 'Load the FPGA only. Lost at power-off.', phases: ['reset', 'clock'] },
  { id: 'verify', label: 'Verify flash', hint: 'Compare the flash with the file. No changes.', phases: ['verify'] },
  { id: 'read', label: 'Read flash', hint: 'Copy a flash range to a .bin file. No changes.', phases: ['read'] },
  { id: 'erase', label: 'Erase flash', hint: 'Erase a range and blank-check it.', phases: ['erase', 'blank'] }
];

export const PHASE_LABELS = {
  erase: 'Erase', program: 'Program', verify: 'Verify', reset: 'Reset FPGA', clock: 'Clock bitstream', read: 'Read', blank: 'Blank check'
};

/** One bar per phase of the chosen operation. */
export function PhaseBars({ ids, phases, current, failed }) {
  return (
    <div data-testid="fpga-phases" className="space-y-1">
      {ids.map((id) => {
        const p = phases[id];
        const pct = Math.round((p?.fraction || 0) * 100);
        const bad = failed && current === id;
        const state = bad ? 'stopped' : !p ? 'waiting' : pct >= 100 ? 'done' : 'running';
        return (
          <div key={id} className="grid grid-cols-[7.5rem_1fr_6.5rem] items-center gap-2 text-xs">
            <span className="truncate text-slate-200">{PHASE_LABELS[id]}</span>
            <span
              role="progressbar"
              aria-label={PHASE_LABELS[id]}
              aria-valuenow={pct}
              aria-valuemin={0}
              aria-valuemax={100}
              className="h-3 overflow-hidden rounded-sm border border-slate-700 bg-slate-950"
            >
              <span className={`block h-full ${bad ? 'bg-rose-400' : pct >= 100 ? 'bg-emerald-400' : 'bg-violet-400'}`} style={{ width: `${pct}%` }} />
            </span>
            <span className={`text-right tabular-nums ${bad ? 'text-rose-300' : 'text-slate-300'}`}>
              {state === 'waiting' ? 'waiting' : `${pct}%${p?.ms ? ` ${(p.ms / 1000).toFixed(1)} s` : ''}`}
            </span>
          </div>
        );
      })}
    </div>
  );
}

/** Consecutive erase commands of one size become one row. */
export function eraseRows(offset, length) {
  const rows = [];
  for (const op of planErase(offset, length)) {
    const last = rows[rows.length - 1];
    if (last && last.size === op.size) {
      last.count += 1;
      last.end = op.addr + op.size - 1;
    } else rows.push({ start: op.addr, end: op.addr + op.size - 1, size: op.size, count: 1 });
  }
  return rows;
}

const WRITES = { program: 'Erased then written', erase: 'Erased', verify: 'Read and compared', read: 'Read' };

/** Where the chosen operation lands in the flash. */
export function FlashMap({ op, offset, length, capacityBytes, payload }) {
  if (op === 'sram') {
    return <p className="p-2 text-slate-300">Program SRAM clocks the file straight into the FPGA. The SPI flash is not touched.</p>;
  }
  if (!Number.isInteger(offset) || !length) {
    return <p className="p-2 text-slate-300">Open a bitstream or type a length to see which part of the flash is affected.</p>;
  }
  const changes = op === 'program' || op === 'erase';
  const rows = changes ? eraseRows(offset, length) : [];
  const start = changes ? rows[0].start : offset;
  const end = changes ? rows[rows.length - 1].end + 1 : offset + length;
  const total = Math.max(capacityBytes || 1024 * 1024, end);
  const at = (n) => `${(n / total) * 100}%`;
  return (
    <div data-testid="fpga-map" className="space-y-2 p-2">
      <div className="flex justify-between text-slate-300">
        <span>{hex6(0)}</span>
        <span>{capacityBytes ? `${kb(capacityBytes)} flash` : 'capacity not read (1 MB assumed)'}</span>
        <span>{hex6(total - 1)}</span>
      </div>
      <div className="relative h-7 overflow-hidden rounded-sm border border-slate-700 bg-slate-950" aria-label={`Affected range ${hex6(start)} to ${hex6(end - 1)}`} role="img">
        <span className={`absolute inset-y-0 ${changes ? 'bg-amber-400/60' : 'bg-violet-400/50'}`} style={{ left: at(start), width: at(end - start), minWidth: 3 }} />
        {op === 'program' && <span className="absolute inset-y-1.5 bg-violet-400" style={{ left: at(offset), width: at(length), minWidth: 2 }} />}
      </div>
      <p className={changes ? 'text-amber-300' : 'text-slate-200'}>
        {WRITES[op]}: {hex6(start)} to {hex6(end - 1)} ({kb(end - start)}).
        {payload && op === 'program' ? ` File: ${length.toLocaleString()} bytes in ${planPages(offset, payload).length} pages.` : ''}
      </p>
      {changes && (
        <DataTable
          dense
          rowKey="start"
          columns={[
            { key: 'start', label: 'From', render: (r) => hex6(r.start) },
            { key: 'end', label: 'To', render: (r) => hex6(r.end) },
            { key: 'size', label: 'Erase unit', render: (r) => `${r.size / 1024} KB` },
            { key: 'count', label: 'Count', align: 'right' }
          ]}
          rows={rows}
        />
      )}
    </div>
  );
}

/** What the file says about itself. */
export function HeaderView({ file }) {
  if (!file) return <EmptyState icon={FileCode2} title="No bitstream" body="Open an icepack .bin to read its header: target die, comment, oscillator and boot settings." />;
  const { info } = file;
  const h = info.header;
  const rows = [
    ['Size', `${info.size.toLocaleString()} bytes`],
    ['Sync word', info.ok ? `7E AA 99 7E at ${hex(info.syncOffset)}` : 'not found'],
    ['Leader', info.hasLeader ? 'FF 00 present' : 'missing']
  ];
  if (h) {
    rows.push(
      ['Target die', h.device ? `iCE40 ${h.device}` : 'not identified'],
      ['Config RAM', h.cramWidth ? `${h.cramWidth} x ${h.cramHeight} per bank` : '--'],
      ['Block RAM data', h.bramBytes ? `${h.bramBytes.toLocaleString()} bytes` : 'none'],
      ['Comment', h.comment.join(' / ') || 'none'],
      ['Oscillator', h.oscillator || '--'],
      ['Warm boot', h.warmboot === null ? '--' : h.warmboot ? 'enabled' : 'disabled'],
      ['CRC check', h.crc ? 'present' : 'none']
    );
    if (h.bootAddresses.length) rows.push(['Multi-boot images', h.bootAddresses.map((a) => hex6(a)).join(', ')]);
  }
  return (
    <dl data-testid="fpga-header" className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-0.5 p-2">
      {rows.map(([k, v]) => (
        <React.Fragment key={k}>
          <dt className="text-slate-400">{k}</dt>
          <dd className="break-words text-slate-100">{v}</dd>
        </React.Fragment>
      ))}
    </dl>
  );
}

const HEX_BYTES = 1024;

/** First kilobyte of the file or of the last flash read. */
export function HexView({ file, dump }) {
  const [source, setSource] = useState('file');
  const useDump = dump && (source === 'dump' || !file);
  const bytes = useDump ? dump.bytes : file?.bytes;
  const base = useDump ? dump.offset : 0;
  if (!bytes) return <p className="p-2 text-slate-300">Nothing to show. Open a bitstream or read the flash.</p>;
  const lines = [];
  for (let o = 0; o < Math.min(bytes.length, HEX_BYTES); o += 16) {
    const part = Array.from(bytes.subarray(o, o + 16));
    lines.push(
      `${(base + o).toString(16).toUpperCase().padStart(6, '0')}  ${part.map((b) => b.toString(16).toUpperCase().padStart(2, '0')).join(' ').padEnd(47)}  ${part.map((b) => (b >= 0x20 && b < 0x7f ? String.fromCharCode(b) : '.')).join('')}`
    );
  }
  return (
    <div className="space-y-1 p-2">
      <div className="flex flex-wrap items-center gap-2 text-slate-300">
        <span>{useDump ? 'Flash read' : 'File'}: first {Math.min(bytes.length, HEX_BYTES)} of {bytes.length.toLocaleString()} bytes</span>
        {dump && file && (
          <button type="button" className={BTN} onClick={() => setSource(useDump ? 'file' : 'dump')}>
            Show {useDump ? 'file' : 'flash read'}
          </button>
        )}
      </div>
      <pre data-testid="fpga-hex" className="overflow-x-auto text-xs leading-5 text-slate-100">{lines.join('\n')}</pre>
    </div>
  );
}
