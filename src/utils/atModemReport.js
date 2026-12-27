/** Exports for the AT Modem workbench: signal log CSV and a diagnostic report. */

/** Keep the last four digits of an identifier. */
export function maskId(id) {
  const s = String(id ?? '');
  return s.length > 4 ? `${'*'.repeat(s.length - 4)}${s.slice(-4)}` : s;
}

const CSV_COLUMNS = [
  ['time', 'time'], ['rssi', 'rssi_dbm'], ['rsrp', 'rsrp_dbm'], ['rsrq', 'rsrq_db'],
  ['sinr', 'sinr_reported'], ['band', 'band'], ['cellId', 'cell_id'],
];

const csvCell = (v) => {
  const s = v === null || v === undefined ? '' : String(v);
  // A leading = + @ would run as a formula in a spreadsheet; these fields come from the modem.
  const safe = /^[=+@\t\r]/.test(s) ? `'${s}` : s;
  return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
};

export function signalCsv(points) {
  return `${[
    CSV_COLUMNS.map(([, h]) => h).join(','),
    ...points.map((p) => CSV_COLUMNS.map(([k]) => csvCell(p[k])).join(',')),
  ].join('\n')}\n`;
}

/** { last, min, max, avg, n } of one numeric series, or null when it has no values. */
export function signalStats(points, key) {
  const v = points.map((p) => p[key]).filter((x) => typeof x === 'number' && Number.isFinite(x));
  if (!v.length) return null;
  return {
    n: v.length, last: v[v.length - 1], min: Math.min(...v), max: Math.max(...v),
    avg: Math.round((v.reduce((a, b) => a + b, 0) / v.length) * 10) / 10,
  };
}

/**
 * Plain-text report of what was read. Identifiers are masked unless includeIds. SMS and phone
 * numbers are never part of it.
 */
export function diagnosticReport({ identity, signal, reg, operator, contexts, history = [] }, { includeIds = false, sample = false, when = '' } = {}) {
  const out = ['AT Modem diagnostic report'];
  if (sample) out.push('SAMPLE DATA - not read from a modem.');
  if (when) out.push(`Created: ${when}`);
  const section = (title, rows) => {
    const kept = rows.filter(([, v]) => v !== null && v !== undefined && v !== '');
    if (kept.length) out.push('', `[${title}]`, ...kept.map(([k, v]) => `${k}: ${v}`));
  };
  const id = (v) => (v && !includeIds ? maskId(v) : v);
  if (identity) {
    section('Module', [
      ['Manufacturer', identity.manufacturer], ['Model', identity.model], ['Revision', identity.revision],
      ['IMEI', id(identity.imei)], ['IMSI', id(identity.imsi)], ['ICCID', id(identity.iccid)],
      ['SIM state', identity.sim || identity.simError],
    ]);
  }
  if (operator && !operator.error) {
    section('Operator', [['Name', operator.operator || 'none registered'], ['Access technology', operator.actText], ['Selection', operator.modeText]]);
  }
  section('Registration', ['CREG', 'CGREG', 'CEREG'].map((k) => [k, reg?.[k] ? reg[k].error || reg[k].statusText : null]));
  if (signal) {
    const c = signal.cell;
    section('Signal', [
      ['Read at', signal.at],
      ['RSSI (dBm)', signal.csq?.dbm], ['RSRP (dBm)', signal.cesq?.rsrpDbm ?? c?.rsrp], ['RSRQ (dB)', signal.cesq?.rsrqDb ?? c?.rsrq],
      ['SINR (as reported)', c?.sinr], ['System', c?.rat || c?.system], ['MCC-MNC', c?.mcc && c?.mnc ? `${c.mcc}-${c.mnc}` : null],
      ['Band', c?.band], ['EARFCN', c?.earfcn], ['PCI', c?.pci], ['Cell ID', c?.cellId], ['TAC', c?.tac],
    ]);
  }
  const rsrp = signalStats(history, 'rsrp');
  const rssi = signalStats(history, 'rssi');
  section('Signal log', [
    ['Readings', history.length || null],
    ['RSSI min / avg / max (dBm)', rssi && `${rssi.min} / ${rssi.avg} / ${rssi.max}`],
    ['RSRP min / avg / max (dBm)', rsrp && `${rsrp.min} / ${rsrp.avg} / ${rsrp.max}`],
  ]);
  if (Array.isArray(contexts) && contexts.length) {
    section('PDP contexts', contexts.map((c) => [`cid ${c.cid}`, `${c.type} ${c.apn || '(empty APN)'}${c.active === undefined ? '' : c.active ? ', active' : ', inactive'}`]));
  }
  return `${out.join('\n')}\n`;
}
