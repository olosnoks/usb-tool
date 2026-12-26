/** Summaries, filtering and the report builder for the Session Log tool. */
import { exportJson, redact, redactEntries, deviceLabel, LEVELS } from './sessionLog';

const str = (v, fallback = '') => (typeof v === 'string' ? v : fallback);

/** Make entries from an opened file safe to display (missing or wrong-typed fields). */
export function normalizeEntries(list) {
  return list.map((e, i) => {
    const out = {
      seq: i + 1,
      t: Number.isFinite(new Date(e.t).getTime()) ? e.t : 0,
      tool: str(e.tool) || 'unknown',
      level: LEVELS.includes(e.level) ? e.level : 'info',
      text: str(e.text),
    };
    if (e.data && typeof e.data === 'object') out.data = e.data;
    if (str(e.note)) out.note = e.note;
    if (e.pinned === true) out.pinned = true;
    if (Number.isInteger(e.count) && e.count > 1) out.count = e.count;
    return out;
  });
}

export function formatDuration(ms) {
  const s = Math.max(0, Math.round(ms / 1000));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const two = (n) => String(n).padStart(2, '0');
  return h ? `${h}h ${two(m)}m` : m ? `${m}m ${two(s % 60)}s` : `${s}s`;
}

/** Devices named by 'device' entries: first and last seen, and whether the last event was an unplug. */
export function devicesSeen(list) {
  const map = new Map();
  for (const e of list) {
    if (e.level !== 'device' || !e.data?.kind) continue;
    const key = deviceLabel({ ...e.data, kind: String(e.data.kind) });
    const d = map.get(key) || { key, label: key, info: e.data, first: e.t, events: 0, tools: [] };
    d.last = e.t;
    d.events += e.count || 1;
    d.unplugged = e.text.startsWith('Unplugged');
    if (!d.tools.includes(e.tool)) d.tools.push(e.tool);
    map.set(key, d);
  }
  return [...map.values()];
}

export function summarize(list) {
  const count = (lv) => list.filter((e) => e.level === lv).reduce((n, e) => n + (e.count || 1), 0);
  const times = list.map((e) => e.t);
  const start = list.length ? times.reduce((a, b) => Math.min(a, b)) : null;
  const end = list.length ? times.reduce((a, b) => Math.max(a, b)) : null;
  const toolMap = new Map();
  for (const e of list) toolMap.set(e.tool, (toolMap.get(e.tool) || 0) + 1);
  return {
    start,
    end,
    duration: list.length ? end - start : 0,
    entries: list.length,
    tools: [...toolMap].map(([name, n]) => ({ name, entries: n })),
    devices: devicesSeen(list).length,
    errors: count('error'),
    warnings: count('warn'),
    actions: count('action'),
    levels: Object.fromEntries(LEVELS.map((lv) => [lv, list.filter((e) => e.level === lv).length])),
  };
}

/**
 * The entries matching the filters. `lastMinutes` counts back from the newest
 * entry (so it also works on an opened file); `from` / `to` are inclusive times.
 */
export function filterEntries(list, { tool = '', levels, query = '', lastMinutes = 0, from = null, to = null, pinnedOnly = false } = {}) {
  const q = query.trim().toLowerCase();
  const newest = list.reduce((n, e) => Math.max(n, e.t), 0);
  const floor = lastMinutes ? newest - lastMinutes * 60000 : null;
  return list.filter((e) => (!tool || e.tool === tool)
    && (!levels || levels.has(e.level))
    && (!q || `${e.text}\n${e.note || ''}\n${e.tool}`.toLowerCase().includes(q))
    && (floor === null || e.t >= floor)
    && (from === null || e.t >= from)
    && (to === null || e.t <= to)
    && (!pinnedOnly || e.pinned || e.note));
}

export const REPORT_SECTIONS = [
  { id: 'summary', label: 'Summary' },
  { id: 'notes', label: 'Session notes' },
  { id: 'devices', label: 'Devices seen' },
  { id: 'problems', label: 'Actions and errors' },
  { id: 'marked', label: 'Pinned and annotated' },
  { id: 'timeline', label: 'Timeline' },
  { id: 'environment', label: 'Environment' },
];

export const REPORT_FORMATS = {
  md: { label: 'Markdown', ext: 'md', type: 'text/markdown' },
  html: { label: 'HTML', ext: 'html', type: 'text/html' },
  json: { label: 'JSON', ext: 'json', type: 'application/json' },
};

const pad = (n, w = 2) => String(n).padStart(w, '0');
export const clock = (t) => { const d = new Date(t); return `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}.${pad(d.getMilliseconds(), 3)}`; };
export const entryLine = (e) => `${clock(e.t)} [${e.tool}]${e.level === 'info' ? '' : ` ${e.level.toUpperCase()}`} ${e.text}${e.count > 1 ? ` (x${e.count})` : ''}`;

// The report as blocks, shared by the Markdown and HTML writers.
function blocks(list, { sections, sessionNote, environment, redacted }) {
  const has = (id) => sections.includes(id);
  const s = summarize(list);
  const out = [];
  if (has('summary')) {
    out.push({ title: 'Summary', items: list.length ? [
      `From: ${new Date(s.start).toLocaleString()}`,
      `To: ${new Date(s.end).toLocaleString()}`,
      `Duration: ${formatDuration(s.duration)}`,
      `Tools: ${s.tools.map((t) => t.name).join(', ')}`,
      `Entries: ${s.entries} (${s.errors} errors, ${s.warnings} warnings, ${s.actions} confirmations)`,
      `Redaction: ${redacted ? 'on (secret-shaped text masked)' : 'OFF (unredacted)'}`,
    ] : ['No entries.'] });
  }
  if (has('notes') && sessionNote.trim()) out.push({ title: 'Session notes', text: sessionNote.trim() });
  const devices = devicesSeen(list);
  if (has('devices') && devices.length) {
    out.push({ title: 'Devices seen', items: devices.map((d) => `${d.label}: ${d.tools.join(', ')}, first ${clock(d.first)}, last ${clock(d.last)}${d.unplugged ? ', unplugged' : ''}`) });
  }
  const problems = list.filter((e) => e.level === 'action' || e.level === 'error');
  if (has('problems') && problems.length) out.push({ title: 'Actions and errors', items: problems.map(entryLine) });
  const marked = list.filter((e) => e.pinned || e.note);
  if (has('marked') && marked.length) out.push({ title: 'Pinned and annotated', items: marked.map((e) => `${entryLine(e)}${e.note ? `\nNote: ${e.note}` : ''}`) });
  if (has('timeline') && list.length) out.push({ title: 'Timeline', code: list.map(entryLine) });
  if (has('environment') && environment) {
    const yn = (v) => (v ? 'yes' : 'no');
    out.push({ title: 'Environment', items: [
      ...(environment.appVersion ? [`App version: ${environment.appVersion}`] : []),
      ...(environment.userAgent ? [`Browser: ${environment.userAgent}`] : []),
      ...('webSerial' in environment ? [`Web Serial / WebUSB / WebHID: ${yn(environment.webSerial)} / ${yn(environment.webUsb)} / ${yn(environment.webHid)}`] : []),
    ] });
  }
  return out;
}

// Logged text can come from a device, so it must not turn into markup.
const mdText = (v) => v.replace(/</g, '&lt;');
const htmlText = (v) => v.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function toMarkdown(title, parts) {
  const lines = [`# ${mdText(title)}`];
  for (const p of parts) {
    lines.push('', `## ${p.title}`, '');
    if (p.text) lines.push(mdText(p.text));
    if (p.items) p.items.forEach((i) => lines.push(`- ${mdText(i).replace(/\n/g, '\n  ')}`));
    if (p.code) lines.push('```', ...p.code.map((l) => l.replace(/```/g, "'''")), '```');
  }
  return `${lines.join('\n')}\n`;
}

function toHtml(title, parts) {
  const body = parts.map((p) => {
    let inner = '';
    if (p.text) inner = `<p>${htmlText(p.text)}</p>`;
    if (p.items) inner = `<ul>${p.items.map((i) => `<li>${htmlText(i)}</li>`).join('')}</ul>`;
    if (p.code) inner = `<pre>${p.code.map(htmlText).join('\n')}</pre>`;
    return `<section><h2>${htmlText(p.title)}</h2>${inner}</section>`;
  }).join('\n');
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">
<title>${htmlText(title)}</title>
<style>body{font:14px/1.5 system-ui,sans-serif;max-width:60rem;margin:2rem auto;padding:0 1rem}h1{border-bottom:3px solid;padding-bottom:.4rem}h2{font-size:1.05rem;margin-top:1.6rem}li,p{white-space:pre-wrap}pre{font:12px/1.5 ui-monospace,monospace;white-space:pre-wrap;word-break:break-word;border:1px solid;padding:.8rem}</style>
</head><body>
<h1>${htmlText(title)}</h1>
${body}
</body></html>
`;
}

/**
 * Build the report text. `redactOptions`: false for raw output (explicit opt-in),
 * otherwise options for redact(). JSON output can be opened again in the tool.
 */
export function buildReport(list, {
  format = 'md', title = "Skon's USB Tool session", sections = REPORT_SECTIONS.map((s) => s.id),
  sessionNote = '', environment, redact: redactOptions = {},
} = {}) {
  const raw = redactOptions === false;
  const entries = raw ? list : redactEntries(list, redactOptions);
  const mask = (v) => (raw ? v : redact(v, redactOptions));
  const safeTitle = mask(title.trim() || "Skon's USB Tool session");
  const note = mask(sessionNote);
  if (format === 'json') {
    const has = (id) => sections.includes(id);
    const meta = { title: safeTitle };
    if (has('notes') && note) meta.sessionNote = note;
    if (has('summary')) meta.summary = summarize(entries);
    if (has('devices')) meta.devices = devicesSeen(entries);
    if (has('environment') && environment) meta.environment = environment;
    let kept = entries;
    if (!has('timeline')) kept = entries.filter((e) => (has('problems') && (e.level === 'error' || e.level === 'action')) || (has('marked') && (e.pinned || e.note)));
    return exportJson(kept, meta, redactOptions);
  }
  const parts = blocks(entries, { sections, sessionNote: note, environment: environment && !raw ? Object.fromEntries(Object.entries(environment).map(([k, v]) => [k, typeof v === 'string' ? mask(v) : v])) : environment, redacted: !raw });
  return format === 'html' ? toHtml(safeTitle, parts) : toMarkdown(safeTitle, parts);
}
