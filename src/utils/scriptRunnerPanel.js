// Pure view helpers for the Test Runner window.

export const TRANSCRIPT_LIMIT = 2000;

/**
 * Append a { t, dir, step, bytes | text } record. Received chunks are joined
 * until the line ends, so a reply split over several reads shows as one row.
 */
export function appendTranscript(list, entry, limit = TRANSCRIPT_LIMIT) {
  const last = list[list.length - 1];
  if (entry.dir === 'rx' && last?.dir === 'rx' && last.step === entry.step
      && last.bytes[last.bytes.length - 1] !== 10 && last.bytes.length < 512) {
    return [...list.slice(0, -1), { ...last, bytes: [...last.bytes, ...entry.bytes] }];
  }
  return [...list.slice(-(limit - 1)), entry];
}

export function summarize(steps, results) {
  const count = (status) => steps.filter((s) => results[s.id]?.status === status).length;
  const passed = count('pass');
  const failed = count('fail');
  return { passed, failed, pending: steps.length - passed - failed - count('running') };
}

/** The status lamp. Sample mode always reads SAMPLE. */
export function lampFor({ sample, isConnected, run, outcome, total }) {
  if (sample) return { state: run ? 'busy' : 'idle', label: 'SAMPLE' };
  if (!isConnected) return { state: 'offline', label: 'NO PORT' };
  if (run?.stopping) return { state: 'busy', label: 'STOPPING' };
  if (run) return { state: 'busy', label: `RUNNING ${run.index + 1}/${total}` };
  if (outcome === 'passed') return { state: 'ready', label: 'PASSED' };
  if (outcome === 'failed') return { state: 'error', label: 'FAILED' };
  if (outcome === 'stopped') return { state: 'idle', label: 'STOPPED' };
  if (outcome === 'paused') return { state: 'idle', label: 'STEP PAUSED' };
  return { state: 'ready', label: 'READY' };
}
