// Small SQL helpers for the DB Browser studio: which statements destroy data,
// which log entries are still unwritten, query plans, query history and what the
// bundled SQLite engine can do.
import { splitStatements, tokenize, queryAll } from './sqliteStudio.js';

const words = (sql) => tokenize(sql).filter((t) => t.t === 'word' || t.t === 'punct' || t.t === 'sym' || t.v === '(' || t.v === ')');

/** Words outside any parentheses, upper-cased. */
function topLevelWords(sql) {
  const out = [];
  let depth = 0;
  for (const t of words(sql)) {
    if (t.v === '(') depth++;
    else if (t.v === ')') depth--;
    else if (depth === 0 && t.t === 'word') out.push(t.v.toUpperCase());
  }
  return out;
}

/**
 * Statements of a script that remove or overwrite data wholesale:
 * DROP, DELETE, UPDATE without WHERE and ALTER TABLE … DROP.
 * Returns [{ kind, sql }].
 */
export function destructiveStatements(script) {
  const found = [];
  for (const { sql } of splitStatements(String(script || ''))) {
    const w = topLevelWords(sql);
    let verb = w[0];
    if (verb === 'WITH') verb = w.find((x) => ['SELECT', 'INSERT', 'UPDATE', 'DELETE', 'REPLACE'].includes(x));
    let kind = null;
    if (verb === 'DROP') kind = `DROP ${w[1] || ''}`.trim();
    else if (verb === 'DELETE') kind = w.includes('WHERE') ? 'DELETE' : 'DELETE every row';
    else if (verb === 'UPDATE' && !w.includes('WHERE')) kind = 'UPDATE every row';
    else if (verb === 'ALTER' && w.includes('DROP')) kind = 'DROP COLUMN';
    if (kind) found.push({ kind, sql: sql.trim() });
  }
  return found;
}

const READ_ONLY = /^\s*(SELECT|EXPLAIN|VALUES|PRAGMA\s+[\w."]+(\s*\([^)]*\))?\s*;?\s*$)/i;

/** Log entries newer than the last write that may have changed the database. */
export function pendingStatements(log, sinceSeq = 0) {
  return log.filter((e) => e.n > sinceSeq
    && !READ_ONLY.test(e.sql)
    && !/^\s*-- (error|changes written|reverted)/.test(e.sql));
}

/** EXPLAIN QUERY PLAN for one statement, as [{ id, depth, detail }]. */
export function queryPlan(db, sql) {
  const first = splitStatements(sql)[0];
  if (!first) throw new Error('Nothing to explain');
  const text = first.sql.trim().replace(/^EXPLAIN(\s+QUERY\s+PLAN)?\s+/i, '');
  const { rows } = queryAll(db, `EXPLAIN QUERY PLAN ${text}`);
  const depth = new Map([[0, -1]]);
  return rows.map(([id, parent, , detail]) => {
    const d = (depth.get(parent) ?? -1) + 1;
    depth.set(id, d);
    return { id, depth: d, detail };
  });
}

/**
 * Where in a statement an SQLite error points: the offset of the name the message
 * quotes (`no such column: x`, `near "x": syntax error`), else 0.
 */
export function errorOffset(sql, message) {
  const m = String(message).match(/near "([^"]+)"/) || String(message).match(/(?:no such (?:column|table|function)|ambiguous column name|has no column named):? ([\w.$]+)/);
  if (!m) return 0;
  const name = m[1].split('.').pop().toLowerCase();
  let at = 0;
  for (const t of tokenize(sql)) {
    if (t.t !== 'str' && t.t !== 'comment' && t.v.replace(/^["`\[]|["`\]]$/g, '').toLowerCase() === name) return at;
    at += t.v.length;
  }
  return 0;
}

// ---- query history ----
export const HISTORY_KEY = 'dbbrowser.history.v1';
const HISTORY_MAX = 100;

export function loadHistory() {
  try {
    const h = JSON.parse(localStorage.getItem(HISTORY_KEY));
    return Array.isArray(h) ? h.filter((e) => e && typeof e.sql === 'string') : [];
  } catch { return []; }
}

/** Put a run at the top of the history; an identical earlier script is replaced. */
export function addHistory(entry) {
  const next = [entry, ...loadHistory().filter((e) => e.sql !== entry.sql)].slice(0, HISTORY_MAX);
  try { localStorage.setItem(HISTORY_KEY, JSON.stringify(next)); } catch { /* quota */ }
  return next;
}

export function clearHistory() {
  try { localStorage.removeItem(HISTORY_KEY); } catch { /* ignore */ }
  return [];
}

/** Optional SQLite features this build has. */
export function capabilities(db) {
  const has = (sql) => { try { db.exec(sql); return true; } catch { return false; } };
  let modules = [];
  try { modules = queryAll(db, 'PRAGMA module_list').rows.map((r) => String(r[0]).toLowerCase()); } catch { /* old build */ }
  return [
    { name: 'JSON1', ok: has("SELECT json('{}')") },
    { name: 'FTS3/4', ok: modules.includes('fts4') || modules.includes('fts3') },
    { name: 'FTS5', ok: modules.includes('fts5') },
    { name: 'R-Tree', ok: modules.includes('rtree') },
  ];
}

/** Files at or above this size are loaded only after a warning. */
export const LARGE_FILE_BYTES = 250 * 1024 * 1024;
