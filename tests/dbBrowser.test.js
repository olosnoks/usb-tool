import { describe, it, expect, beforeAll } from 'vitest';
import { readFileSync } from 'node:fs';
import initSqlJs from 'sql.js';
import { applyWal, isWalMode } from '../src/utils/dbBrowserWal.js';
import { recoverDeleted } from '../src/utils/dbBrowserRecover.js';
import { destructiveStatements, pendingStatements, queryPlan, errorOffset, addHistory, loadHistory, clearHistory, capabilities } from '../src/utils/dbBrowserSql.js';
import { buildSampleDbBytes, SAMPLE_ENDPOINT } from '../src/data/samples/db-browserSample.js';
import { recoveryTables } from '../src/components/tools/dbbrowser/RecoverTab.jsx';
import { tabulate, buildHeaders } from '../src/components/tools/dbbrowser/Endpoint.jsx';

let SQL;
beforeAll(async () => { SQL = await initSqlJs(); });
const fixture = (n) => new Uint8Array(readFileSync(new URL(`./fixtures/db-browser/${n}`, import.meta.url)));
const all = (db, sql) => db.exec(sql)[0]?.values ?? [];

describe('WAL replay', () => {
  it('adds the rows that exist only in a real -wal file', () => {
    const main = fixture('bench-log.db');
    const before = new SQL.Database(main);
    expect(all(before, 'SELECT count(*) FROM readings')).toEqual([[8]]);
    expect(isWalMode(main)).toBe(true);
    const r = applyWal(main, fixture('bench-log.db-wal'));
    expect(r.applied).toBeGreaterThan(0);
    const after = new SQL.Database(r.bytes);
    expect(all(after, 'SELECT count(*) FROM readings')).toEqual([[12]]);
    expect(all(after, 'SELECT note FROM readings WHERE id = 1')).toEqual([['updated in the wal']]);
    expect(all(after, 'PRAGMA integrity_check')).toEqual([['ok']]);
    expect(isWalMode(r.bytes)).toBe(false);
    expect(isWalMode(main)).toBe(true); // input untouched
  });
  it('stops at a damaged frame and reports bad input clearly', () => {
    const main = fixture('bench-log.db');
    const wal = fixture('bench-log.db-wal');
    const cut = wal.slice(0, wal.length - 100);
    expect(applyWal(main, cut).frames).toBeLessThan(applyWal(main, wal).frames);
    const bad = wal.slice(); bad[32 + 24 + 10] ^= 0xff;
    expect(() => applyWal(main, bad)).toThrow(/no committed transaction/);
    expect(() => applyWal(main, new Uint8Array(10))).toThrow(/truncated/);
    expect(() => applyWal(main, new Uint8Array(64))).toThrow(/magic number at offset 0/);
    expect(() => applyWal(new Uint8Array(200), wal)).toThrow(/not a SQLite database/);
  });
});

describe('example database', () => {
  it('is built by the bundled engine with tables, view, indexes and a trigger', () => {
    const db = new SQL.Database(buildSampleDbBytes(SQL));
    expect(all(db, "SELECT type, count(*) FROM sqlite_master WHERE name NOT LIKE 'sqlite_%' GROUP BY type ORDER BY type"))
      .toEqual([['index', 2], ['table', 4], ['trigger', 1], ['view', 1]]);
    expect(all(db, 'SELECT count(*) FROM parts')).toEqual([[20]]);
    expect(all(db, 'SELECT count(*) FROM stock_movements')).toEqual([[140]]);
    expect(all(db, 'SELECT count(*) FROM low_stock')[0][0]).toBeGreaterThan(2);
    expect(all(db, 'PRAGMA foreign_key_check')).toEqual([]);
    expect(SAMPLE_ENDPOINT.url).toContain('example.com');
  });
});

describe('deleted record recovery', () => {
  const recover = (db) => { const tables = recoveryTables(db); return recoverDeleted(db.export(), tables); };

  it('finds the rows the example database deleted, and no live ones', () => {
    const r = recover(new SQL.Database(buildSampleDbBytes(SQL)));
    const notes = r.records.filter((x) => x.table === 'stock_movements').map((x) => x.values[4]);
    expect(notes).toEqual(expect.arrayContaining(['scrapped board', 'entered twice', 'wrong part picked']));
    expect(r.records.every((x) => x.table !== 'stock_movements' || x.rowid > 140)).toBe(true);
  });
  it('reads whole leaf pages from the freelist after a large delete', () => {
    const db = new SQL.Database();
    db.run('CREATE TABLE log(id INTEGER PRIMARY KEY, msg TEXT, v REAL, b BLOB)');
    for (let i = 1; i <= 600; i++) db.run('INSERT INTO log VALUES (?, ?, ?, ?)', [i, `message number ${i}`, i + 0.5, new Uint8Array([1, 2])]);
    db.run('DELETE FROM log WHERE id > 100');
    const r = recover(db);
    expect(r.freelistPages).toBeGreaterThan(0);
    const hit = r.records.find((x) => x.rowid === 400);
    expect(hit.values.slice(0, 3)).toEqual([400, 'message number 400', 400.5]);
    expect(r.records.some((x) => x.rowid <= 100)).toBe(false);
  });
  it('rejects something that is not a database', () => {
    expect(() => recoverDeleted(new Uint8Array(1024), [])).toThrow(/Not a SQLite/);
  });
});

describe('SQL helpers', () => {
  it('flags statements that destroy data', () => {
    const kinds = (s) => destructiveStatements(s).map((x) => x.kind);
    expect(kinds('DROP TABLE a; DELETE FROM b; DELETE FROM b WHERE id=1; UPDATE c SET x=1;')).toEqual(['DROP TABLE', 'DELETE every row', 'DELETE', 'UPDATE every row']);
    expect(kinds('ALTER TABLE a DROP COLUMN x')).toEqual(['DROP COLUMN']);
    expect(kinds('WITH t AS (SELECT 1 WHERE 1) DELETE FROM a')).toEqual(['DELETE every row']);
    expect(kinds("SELECT 'drop table x'; -- DELETE FROM y\nUPDATE c SET x=(SELECT 1 WHERE 1) WHERE id=2;")).toEqual([]);
  });
  it('lists only unwritten changing statements', () => {
    const log = [{ n: 1, sql: 'UPDATE a SET x=1' }, { n: 2, sql: 'SELECT 1' }, { n: 3, sql: 'PRAGMA integrity_check' }, { n: 4, sql: 'DELETE FROM a' }, { n: 5, sql: '-- error: no' }, { n: 6, sql: 'PRAGMA user_version = 3' }];
    expect(pendingStatements(log, 1).map((e) => e.n)).toEqual([4, 6]);
  });
  it('explains a query plan as an indented tree', () => {
    const db = new SQL.Database(buildSampleDbBytes(SQL));
    expect(queryPlan(db, 'SELECT * FROM stock_movements WHERE part_id = 3;')[0].detail).toMatch(/idx_movements_part/);
    const deep = queryPlan(db, 'EXPLAIN SELECT * FROM parts WHERE id IN (SELECT part_id FROM stock_movements)');
    expect(deep.some((s) => s.depth > 0)).toBe(true);
    expect(() => queryPlan(db, '  ')).toThrow(/Nothing to explain/);
  });
  it('points an error at the name SQLite quotes', () => {
    const sql = "SELECT 'quantty', sku FROM parts WHERE quantty < 1";
    expect(errorOffset(sql, 'no such column: quantty')).toBe(sql.lastIndexOf('quantty'));
    expect(errorOffset('SELEC 1', 'near "SELEC": syntax error')).toBe(0);
    expect(errorOffset('SELECT * FROM a, nope', 'no such table: main.nope')).toBe(17);
    expect(errorOffset('SELECT 1', 'database is locked')).toBe(0);
  });
  it('keeps a de-duplicated query history', () => {
    const store = new Map();
    globalThis.localStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v), removeItem: (k) => store.delete(k) };
    addHistory({ t: 1, sql: 'SELECT 1' }); addHistory({ t: 2, sql: 'SELECT 2' }); addHistory({ t: 3, sql: 'SELECT 1' });
    expect(loadHistory().map((h) => h.t)).toEqual([3, 2]);
    expect(clearHistory()).toEqual([]);
    delete globalThis.localStorage;
  });
  it('reports the engine features honestly', () => {
    const c = Object.fromEntries(capabilities(new SQL.Database()).map((x) => [x.name, x.ok]));
    expect(c).toEqual({ JSON1: true, 'FTS3/4': true, FTS5: false, 'R-Tree': false });
  });
});

describe('endpoint helpers', () => {
  it('adds auth presets to the headers', () => {
    expect(buildHeaders('Accept: a/b', { type: 'bearer', token: ' abc ' })).toEqual({ Accept: 'a/b', Authorization: 'Bearer abc' });
    expect(buildHeaders('', { type: 'basic', user: 'u', pass: 'p' }).Authorization).toBe('Basic dTpw');
  });
  it('flattens common reply envelopes', () => {
    expect(tabulate({ rows: [{ doc: { a: 1 } }] })).toEqual({ columns: ['a'], rows: [['1']] });
    expect(tabulate(JSON.parse(SAMPLE_ENDPOINT.body)).rows).toHaveLength(12);
  });
});
