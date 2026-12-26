/**
 * Crash monitor engine for Crash & Panic Alerts: signature rules, the rolling matcher
 * and the incident builder (context before / after). No React, no browser APIs.
 */
import { createLineAssembler } from './rxLineAssembler.js';

export const TAIL_LIMIT = 4096;
/** How much earlier text the live matcher keeps: signatures are single lines. */
const MATCH_WINDOW = 512;

/** Annunciator tiles, in display order. */
export const SIGNATURES = [
  { id: 'panic', label: 'Kernel panic', hint: 'Linux / Zephyr fatal', patterns: ['Kernel panic', '/Internal error: Oops/', 'Unable to handle kernel', 'ZEPHYR FATAL ERROR'] },
  { id: 'guru', label: 'Guru Meditation', hint: 'ESP32 CPU exception', patterns: ['Guru Meditation Error'] },
  { id: 'hardfault', label: 'HardFault', hint: 'Cortex-M fault', patterns: ['HardFault', '/\\b(hard|bus|usage) fault\\b/i', 'MemManage'] },
  { id: 'watchdog', label: 'Watchdog reset', hint: 'WDT expired', patterns: ['wdt reset', 'Watchdog Reset', 'watchdog got triggered', '/rst:0x[0-9a-f]+ \\([A-Z0-9_]*WDT[A-Z0-9_]*\\)/i'] },
  { id: 'brownout', label: 'Brownout', hint: 'Supply voltage dip', patterns: ['Brownout detector was triggered', 'BROWN_OUT_RESET', 'BROWNOUT_RST'] },
  { id: 'stack', label: 'Stack overflow', hint: 'Stack or canary', patterns: ['stack overflow', 'Stack smashing', 'Stack canary watchpoint'] },
  { id: 'assert', label: 'Assert / abort', hint: 'assert() or abort()', patterns: ['assert failed', '/assertion .{0,120}failed/i', 'ASSERTION FAIL', 'abort() was called'] },
  { id: 'heap', label: 'Heap corrupt', hint: 'Allocator check', patterns: ['CORRUPT HEAP', 'Heap corruption'] }
];
export const CUSTOM_ID = 'custom';

// When one line matches several signatures the most specific one wins.
const MATCH_ORDER = ['brownout', 'stack', 'heap', 'guru', 'hardfault', 'panic', 'watchdog', 'assert'];

const BOOT_RE = /\brst:0x[0-9a-f]+|\brst cause:\s*\d|Booting Zephyr OS|Booting Linux on physical/i;
const ANSI_RE = /\x1b\[[0-9;?]*[A-Za-z]/g;
export const LOOP_WINDOW_MS = 60000;
export const LOOP_COUNT = 3;

/**
 * Patterns written as /body/flags are regular expressions; anything else is a
 * case-insensitive substring. An invalid regex falls back to text (invalid: true).
 */
export function compilePattern(pattern) {
  const m = /^\/(.+)\/([a-z]*)$/.exec(pattern);
  if (m) {
    try {
      const flags = m[2].replace(/[gy]/g, '');
      return { pattern, kind: 'regex', re: new RegExp(m[1], flags), invalid: false };
    } catch {
      return { pattern, kind: 'text', text: pattern.toLowerCase(), invalid: true };
    }
  }
  return { pattern, kind: 'text', text: pattern.toLowerCase(), invalid: false };
}

/**
 * Scan `chunk` appended to the rolling `tail`. A match only counts if it ends inside
 * the new chunk (matches wholly inside the old tail were already reported), so one
 * panic fires once even though it stays in the buffer, and dumps split across chunks
 * are still found. Returns { tail, hit: { pattern, snippet } | null }.
 */
export function scanChunk(tail, chunk, compiled) {
  const oldLen = tail.length;
  const combined = (tail + chunk).slice(-TAIL_LIMIT * 2);
  const offset = (tail + chunk).length - combined.length; // chars dropped from the front
  const newFrom = Math.max(0, oldLen - offset);
  let hit = null;
  for (const c of compiled) {
    let start = -1; let end = -1;
    if (c.kind === 'regex') {
      const re = new RegExp(c.re.source, c.re.flags + 'g');
      let m;
      while ((m = re.exec(combined))) {
        if (m[0].length === 0) { re.lastIndex++; continue; }
        if (m.index + m[0].length > newFrom) { start = m.index; end = m.index + m[0].length; break; }
      }
    } else {
      const lower = combined.toLowerCase();
      const from = Math.max(0, newFrom - c.text.length + 1);
      const idx = c.text ? lower.indexOf(c.text, from) : -1;
      if (idx >= 0 && idx + c.text.length > newFrom) { start = idx; end = idx + c.text.length; }
    }
    if (start >= 0 && end > newFrom) {
      hit = { pattern: c.pattern, snippet: combined.slice(Math.max(0, start - 200)).trim() };
      break;
    }
  }
  return { tail: combined.slice(-TAIL_LIMIT), hit };
}

export function defaultRules() {
  return {
    signatures: Object.fromEntries(SIGNATURES.map((s) => [s.id, { armed: true, sound: true, pause: true }])),
    custom: []
  };
}

/** The signatures of the old single pattern list, to carry a user's removals over. */
const LEGACY = {
  'Guru Meditation Error': 'guru', 'Kernel panic': 'panic', 'wdt reset': 'watchdog', 'Watchdog Reset': 'watchdog',
  'assert failed': 'assert', HardFault: 'hardfault', 'abort() was called': 'assert', 'CORRUPT HEAP': 'heap'
};

/** Build a rule set from stored JSON (current shape) or the legacy string array. */
export function restoreRules(stored, legacy) {
  const rules = defaultRules();
  if (stored && typeof stored === 'object' && stored.signatures) {
    for (const id of Object.keys(rules.signatures)) Object.assign(rules.signatures[id], stored.signatures[id]);
    rules.custom = (Array.isArray(stored.custom) ? stored.custom : [])
      .filter((c) => c && typeof c.pattern === 'string')
      .map((c) => ({ pattern: c.pattern, sound: c.sound !== false, pause: c.pause !== false }));
    return rules;
  }
  if (Array.isArray(legacy) && legacy.every((p) => typeof p === 'string')) {
    for (const id of new Set(Object.values(LEGACY))) {
      rules.signatures[id].armed = legacy.some((p) => LEGACY[p] === id);
    }
    rules.custom = legacy.filter((p) => !LEGACY[p]).map((pattern) => ({ pattern, sound: true, pause: true }));
  }
  return rules;
}

export function compileRules(rules) {
  const builtin = [];
  for (const id of MATCH_ORDER) {
    if (!rules.signatures[id]?.armed) continue;
    const sig = SIGNATURES.find((s) => s.id === id);
    for (const p of sig.patterns) builtin.push({ ...compilePattern(p), sigId: id });
  }
  const custom = rules.custom.map((c) => ({ ...compilePattern(c.pattern), sigId: CUSTOM_ID }));
  return { builtin, custom };
}

export const incidentText = (inc) => [...inc.before, inc.trigger, ...inc.after].join('\n');

/** True when at least LOOP_COUNT boots fall inside the last LOOP_WINDOW_MS. */
export function isRebootLoop(boots, now) {
  return boots.filter((t) => now - t <= LOOP_WINDOW_MS).length >= LOOP_COUNT;
}

let sequence = 0;

/**
 * Stateful monitor over one text stream.
 * feed(text, { t, compiled, before, after }) -> events:
 *   { type: 'hit', incident }      a new incident
 *   { type: 'update', incident }   more context for an earlier one
 *   { type: 'boot', t, line }      a boot banner line
 * `lineMode` matches each line on its own (saved log files; much faster).
 */
export function createCrashMonitor({ source = 'live', lineMode = false } = {}) {
  const lines = createLineAssembler();
  let tail = '';
  let history = [];
  let open = []; // incidents still collecting lines
  let lineNo = 0;

  const snapshot = (e) => ({ ...e.incident, before: [...e.incident.before], after: [...e.incident.after] });

  function takeLine(raw, opts, events, changed) {
    const line = raw.replace(ANSI_RE, '');
    lineNo += 1;
    const booted = BOOT_RE.test(line);
    if (booted) events.push({ type: 'boot', t: opts.t, line });
    for (const e of open) {
      if (e.awaiting) {
        e.incident.trigger = line;
        e.incident.line = lineNo;
        e.awaiting = false;
      } else {
        e.incident.after.push(line);
        e.remaining -= 1;
      }
      changed.add(e);
      // A failure after a reboot is a new one, never part of this incident.
      if (booted) e.sealed = true;
    }
    open = open.filter((e) => e.awaiting || e.remaining > 0);
    history.push(line);
    if (history.length > 50) history.shift();
  }

  function match(segment, compiled) {
    const found = [];
    let next = tail;
    for (const list of [compiled.builtin, compiled.custom]) {
      if (!list.length) continue;
      const r = scanChunk(lineMode ? '' : tail, segment, list);
      next = r.tail;
      if (r.hit) found.push({ ...r.hit, sigId: list.find((c) => c.pattern === r.hit.pattern).sigId });
    }
    tail = lineMode ? '' : (next === tail ? (tail + segment) : next).slice(-MATCH_WINDOW);
    return found;
  }

  function feed(text, { t = Date.now(), compiled, before = 4, after = 20 } = {}) {
    const events = [];
    const changed = new Set();
    const created = new Set();
    for (const segment of String(text).split(/(?<=\n)/)) {
      if (!segment) continue;
      for (const hit of match(segment, compiled)) {
        // "assert failed" followed by "abort() was called" is one failure, not two.
        if (hit.sigId !== CUSTOM_ID && open.some((e) => !e.sealed && e.incident.sigId === hit.sigId && e.incident.signature !== hit.pattern)) continue;
        sequence += 1;
        const partial = hit.snippet.split(/[\r\n]+/).pop().replace(ANSI_RE, '');
        const e = {
          awaiting: true,
          remaining: after,
          incident: {
            id: `inc-${sequence}`, sigId: hit.sigId, signature: hit.pattern, source, t, line: lineNo + 1,
            before: before > 0 ? history.slice(-before) : [], trigger: partial, after: [], acked: false
          }
        };
        open.push(e);
        created.add(e);
      }
      for (const line of lines.push(segment)) takeLine(line, { t }, events, changed);
    }
    for (const e of created) events.push({ type: 'hit', incident: snapshot(e) });
    for (const e of changed) if (!created.has(e)) events.push({ type: 'update', incident: snapshot(e) });
    return events;
  }

  /** End of input (saved file): deliver an unterminated last line. */
  function end({ t = Date.now() } = {}) {
    const events = [];
    const changed = new Set();
    for (const line of lines.flush()) takeLine(line, { t }, events, changed);
    for (const e of changed) events.push({ type: 'update', incident: snapshot(e) });
    return events;
  }

  return { feed, end };
}

/** Run a whole saved text through a fresh monitor. */
export function scanText(text, { compiled, before, after, source = 'file' } = {}) {
  const monitor = createCrashMonitor({ source, lineMode: true });
  const incidents = new Map();
  let boots = 0;
  const apply = (events) => {
    for (const ev of events) {
      if (ev.type === 'boot') boots += 1;
      else incidents.set(ev.incident.id, ev.incident);
    }
  };
  apply(monitor.feed(text, { t: null, compiled, before, after }));
  apply(monitor.end({ t: null }));
  return { incidents: [...incidents.values()], boots };
}
