// Editor-side logic for the ESP Partition & NVS Editor: text rows, image opening, flash
// sizes, overlaps and free space, and redacted NVS exports. Pure logic, no React.
import { parsePartitionTable } from '../espPartitions.js';
import { valueToJson, csvCell, NVS_PAGE_SIZE, NVS_ENTRY_SIZE, NVS_ENTRY_COUNT } from '../espNvs.js';
import {
  parseSizeText, formatHex, formatSize, resolveOffsets, validateRows, rowsFromPartitions, readDumpTable,
  detectImage, TYPE_DATA, DATA_ALIGN, FIRST_FREE_OFFSET
} from './partitionTable.js';

export const FLASH_SIZES = [1, 2, 4, 8, 16, 32].map((m) => m * 0x100000);
export const REDACTED = '[redacted]';

/** Flash size implied by a dump: only a whole chip size counts, a partial read implies nothing. */
export const autoFlashSize = (file) => (file && file.kind === 'dump' && FLASH_SIZES.includes(file.size) ? file.size : undefined);

let rowSeq = 0;
export const newRowId = () => `r${++rowSeq}`;

/** Editor row (text fields) from a numeric partition row. */
export function toEditRow(r) {
  return {
    id: newRowId(),
    name: r.name,
    type: r.type,
    subtype: r.subtype,
    offText: r.offset === null || r.offset === undefined ? '' : formatHex(r.offset),
    sizeText: r.size === null || r.size === undefined ? '' : formatSize(r.size),
    encrypted: !!r.encrypted,
    readonly: !!r.readonly
  };
}

/** Parse the text fields of editor rows. Returns numeric rows plus per-row parse errors. */
export function numericRows(rows) {
  const errs = {};
  const out = rows.map((r, i) => {
    let offset = null;
    let size = null;
    try { offset = r.offText.trim() === '' ? null : parseSizeText(r.offText); } catch (e) { errs[i] = `offset: ${e.message}`; }
    try { size = r.sizeText.trim() === '' ? null : parseSizeText(r.sizeText); } catch (e) { errs[i] = `size: ${e.message}`; }
    if (size === null && !errs[i]) errs[i] = 'size is empty';
    return { name: r.name.trim(), type: r.type, subtype: r.subtype, offset, size, encrypted: r.encrypted, readonly: r.readonly };
  });
  return { rows: out, errs };
}

/** Numeric rows, resolved offsets and every issue (parse errors first), indexed by table row. */
export function checkTable(rows, flashSize) {
  const { rows: numeric, errs } = numericRows(rows);
  const resolved = resolveOffsets(numeric);
  const parse = Object.entries(errs).map(([i, m]) => ({ severity: 'error', row: Number(i), message: `${rows[i]?.name || `row ${Number(i) + 1}`}: ${m}` }));
  const issues = rows.length === 0 ? [] : [...parse, ...validateRows(resolved, { flashSize }).filter((x) => x.row === null || errs[x.row] === undefined)];
  return { numeric, resolved, errs, issues, errorCount: issues.filter((i) => i.severity === 'error').length };
}

/**
 * Read an image before anything on screen changes, so a damaged file cannot leave the
 * previous table paired with the new bytes. Throws a readable error.
 */
export function openImage(bytes, name) {
  const kind = detectImage(bytes);
  const file = { name, size: bytes.length, kind, bytes, modified: false };
  if (kind === 'nvs') return { file, rows: null, dumpTable: null, warnings: [] };
  if (kind !== 'dump' && kind !== 'table') {
    throw new Error(`${name} is not a full dump (no table at 0x8000), a partition table or an NVS image.`);
  }
  const parsed = kind === 'dump' ? readDumpTable(bytes) : parsePartitionTable(bytes);
  const parts = rowsFromPartitions(parsed.partitions);
  return { file, rows: parts.map(toEditRow), dumpTable: kind === 'dump' ? parts : null, warnings: parsed.warnings || [] };
}

const placed = (rows) => rows.filter((r) => Number.isInteger(r.offset) && Number.isInteger(r.size) && r.size > 0)
  .sort((a, b) => a.offset - b.offset);

/** Address ranges claimed by more than one region (partitions, bootloader, table). */
export function overlapRanges(rows) {
  const out = [];
  let end = FIRST_FREE_OFFSET; // bootloader and table occupy everything below this
  for (const r of placed(rows)) {
    const to = Math.min(end, r.offset + r.size);
    if (r.offset < to) out.push({ start: r.offset, end: to });
    end = Math.max(end, r.offset + r.size);
  }
  return out;
}

/** Unallocated ranges between 0x9000 and `total`. */
export function freeRanges(rows, total) {
  const out = [];
  let cursor = FIRST_FREE_OFFSET;
  for (const r of placed(rows)) {
    if (r.offset > cursor) out.push({ start: cursor, end: Math.min(r.offset, total) });
    cursor = Math.max(cursor, r.offset + r.size);
  }
  if (cursor < total) out.push({ start: cursor, end: total });
  return out.filter((g) => g.end - g.start >= DATA_ALIGN);
}

/** A data partition that exactly fills a free range (sector aligned). */
export function rowForGap(gap, rows) {
  const offset = Math.ceil(gap.start / DATA_ALIGN) * DATA_ALIGN;
  const size = Math.floor((gap.end - offset) / DATA_ALIGN) * DATA_ALIGN;
  let n = 1;
  while (rows.some((r) => r.name === `data_${n}`)) n++;
  return toEditRow({ name: `data_${n}`, type: TYPE_DATA, subtype: 0x06, offset, size });
}

/** JSON export document. Credential values are never written out. */
export function nvsJsonDoc(nvs, { source, partition } = {}) {
  return {
    source,
    partition: partition ? { name: partition.name, offset: partition.offset, size: partition.size } : null,
    counts: nvs.counts,
    namespaces: nvs.namespaces,
    values: nvs.values.map((v) => {
      const out = valueToJson(v);
      if (!v.sensitive) return out;
      delete out.hex;
      return { ...out, value: REDACTED, redacted: true };
    }),
    warnings: nvs.warnings
  };
}

const hexJoin = (bytes, sep = '') => Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join(sep);

/** CSV export. Credential values are never written out. */
export function nvsCsvText(nvs) {
  const head = 'namespace,key,type,value,size,valid,sensitive,editable';
  const lines = nvs.values.map((v) => [v.namespace, v.key, v.type,
    v.sensitive ? REDACTED : v.kind === 'blob' || v.kind === 'unknown' ? hexJoin(v.raw) : v.value,
    v.size, v.valid, v.sensitive || '', v.editable].map(csvCell).join(','));
  return [head, ...lines].join('\n') + '\n';
}

/**
 * Rows of an entry inspector: the 32-byte header and any payload entries of a value.
 * With `hide`, the bytes that carry the value (header data field and payload) are blanked.
 */
export function entryHexRows(view, value, hide) {
  const rows = [];
  for (let e = 0; e < value.location.span; e++) {
    const at = value.location.absOffset + e * NVS_ENTRY_SIZE;
    const bytes = view.subarray(at, at + NVS_ENTRY_SIZE);
    const cells = Array.from(bytes, (b, i) => (hide && (e > 0 || i >= 24) ? '**' : b.toString(16).padStart(2, '0')));
    for (let o = 0; o < NVS_ENTRY_SIZE; o += 16) rows.push({ offset: at + o, hex: cells.slice(o, o + 16).join(' ') });
  }
  return rows;
}

/** 126 cells per page: 'written' | 'erased' | 'empty', with the key that owns each used cell. */
export function pageCells(nvs, pageIndex) {
  const cells = Array.from({ length: NVS_ENTRY_COUNT }, () => ({ state: 'empty', key: '' }));
  for (const it of nvs.items) {
    if (it.pageIndex !== pageIndex) continue;
    for (let k = 0; k < it.span && it.entryIndex + k < NVS_ENTRY_COUNT; k++) {
      cells[it.entryIndex + k] = { state: it.stateName, key: it.key };
    }
  }
  return cells;
}

export const pageOfOffset = (absOffset) => Math.floor(absOffset / NVS_PAGE_SIZE);
