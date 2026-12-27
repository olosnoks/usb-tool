/** Pure logic behind the PD Trigger faceplate: what to show, and when to refuse. */

export const PD_PRESETS = [5, 9, 12, 15, 20];

/**
 * The contract voltage that can be known without a meter. Source PDO #1 is
 * always 5 V. Above that the board took one of its own non-5 V sink PDOs: the
 * answer is certain only when there is exactly one of them.
 */
export function contractVoltage(status) {
  if (!status?.attached || !status.rdo) return null;
  if (status.rdo.position === 1 || status.rdo.capabilityMismatch || status.sink.count === 1) return { voltageV: 5 };
  if (status.sink.count === 2) return { voltageV: status.sink.pdos[1].voltageV };
  return { voltageV: null, reason: `PDO2 (${status.sink.pdos[1].voltageV} V) or PDO3 (${status.sink.pdos[2].voltageV} V): add a meter to see which` };
}

/** Why a voltage request is refused by the output limit, or '' when allowed. */
export function limitReason(voltageV, limitV) {
  return voltageV > limitV ? `${voltageV} V is above the ${limitV} V output limit.` : '';
}

/** Status lamp for the shell. Sample mode is never "connected". */
export function lampStatus({ sample, connecting, connected, lost, busy, readError, attached }) {
  if (sample) return { state: 'idle', label: 'SAMPLE' };
  if (connecting) return { state: 'busy', label: 'Connecting' };
  if (lost) return { state: 'offline', label: 'Adapter unplugged' };
  if (!connected) return { state: 'idle', label: 'No adapter' };
  if (busy) return { state: 'busy', label: busy };
  if (readError) return { state: 'error', label: 'Read failed' };
  return { state: 'ready', label: attached ? 'Source attached' : 'Connected, no source' };
}

export const LOG_LIMIT = 600;

/** Append a meter reading to the log, integrating charge and energy since the previous one. */
export function addSample(log, reading, t) {
  const last = log[log.length - 1];
  const hours = last ? Math.max(0, t - last.t) / 3600000 : 0;
  const mAh = (last?.mAh || 0) + (last ? ((last.currentA + reading.currentA) / 2) * hours * 1000 : 0);
  const mWh = (last?.mWh || 0) + (last ? ((last.powerW + reading.powerW) / 2) * hours * 1000 : 0);
  return [...log.slice(-(LOG_LIMIT - 1)), { t, ...reading, mAh, mWh }];
}

export function logStats(log) {
  if (!log.length) return null;
  const range = (key) => {
    const values = log.map((s) => s[key]);
    return { min: Math.min(...values), max: Math.max(...values), avg: values.reduce((a, b) => a + b, 0) / values.length };
  };
  const last = log[log.length - 1];
  return {
    count: log.length, seconds: (last.t - log[0].t) / 1000, mAh: last.mAh, mWh: last.mWh,
    voltageV: range('voltageV'), currentA: range('currentA'), powerW: range('powerW')
  };
}

export function logToCsv(log) {
  const t0 = log[0]?.t || 0;
  const rows = log.map((s) => [((s.t - t0) / 1000).toFixed(1), s.voltageV.toFixed(3), s.currentA.toFixed(3), s.powerW.toFixed(3), s.mAh.toFixed(3), s.mWh.toFixed(3)].join(','));
  return ['seconds,volts,amps,watts,mAh,mWh', ...rows].join('\n') + '\n';
}

/** Byte positions that differ between two NVM images, as "sector:byte" keys. */
export function nvmDiff(a, b) {
  const out = [];
  for (let s = 0; s < 5; s++) for (let i = 0; i < 8; i++) if (a[s][i] !== b[s][i]) out.push(`${s}:${i}`);
  return out;
}
