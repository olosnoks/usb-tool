import React from 'react';
import { describe, it, expect, beforeAll } from 'vitest';
import { renderToString } from 'react-dom/server';
import initSqlJs from 'sql.js';
import DbBrowserWorkbench from '../src/components/tools/DbBrowserWorkbench';
import { dbLamp, formatSize } from '../src/components/tools/dbbrowser/SqliteStudio';
import SchemaTree from '../src/components/tools/dbbrowser/SchemaTree';
import StructureTab from '../src/components/tools/dbbrowser/StructureTab';
import { layoutSchema } from '../src/components/tools/dbbrowser/SchemaDiagram';
import { buildSampleDbBytes } from '../src/data/samples/db-browserSample';

const render = (el) => renderToString(el).replace(/<!-- -->/g, '');
let session;
beforeAll(async () => {
  const SQL = await initSqlJs();
  session = { db: new SQL.Database(buildSampleDbBytes(SQL)), version: 1, attachments: [], readOnly: false, dirty: false };
});

describe('DB Browser workbench', () => {
  it('opens with an empty state that says what to load', () => {
    const html = render(<DbBrowserWorkbench />);
    expect(html).toContain('data-product-shell');
    expect(html).toContain('SQLITE-STUDIO');
    expect(html).toContain('data-empty-state');
    expect(html).toContain('No database open');
    expect(html).toContain('Load example database');
    expect(html).not.toContain('Simulated data');
  });
  it('drives the lamp from the real state, SAMPLE first', () => {
    const db = {};
    expect(dbLamp({}).label).toBe('No database');
    expect(dbLamp({ db, sample: true, dirty: true }).label).toBe('SAMPLE');
    expect(dbLamp({ db, dirty: true })).toEqual({ state: 'busy', label: 'Unsaved changes' });
    expect(dbLamp({ db }).state).toBe('ready');
    expect(dbLamp({ db, error: 'x' }).state).toBe('error');
    expect(formatSize(20480)).toBe('20 KB');
  });
  it('shows tables, views, indexes and triggers with row counts in the tree', () => {
    const html = render(<SchemaTree session={session} sel={null} onSelect={() => {}} onBrowse={() => {}} />);
    for (const t of ['parts', 'suppliers', 'stock_movements', 'low_stock', 'idx_parts_category', 'trg_parts_quantity', 'Indexes', 'Triggers']) expect(html).toContain(t);
    expect(html).toContain('>140<');
  });
  it('describes a table with constraints, references and DDL', () => {
    const html = render(<StructureTab session={session} sel={{ type: 'table', name: 'parts' }} onSelect={() => {}} onBrowse={() => {}} />);
    expect(html).toContain('NOT NULL');
    expect(html).toContain('suppliers(id)');
    expect(html).toContain('CHECK(quantity &gt;= 0)');
    expect(html).toContain('CREATE TABLE parts');
    expect(html).toContain('trg_parts_quantity');
  });
  it('lays out the diagram with parents left of children', () => {
    const d = layoutSchema(session.db);
    const x = Object.fromEntries(d.boxes.map((b) => [b.name, b.x]));
    expect(x.suppliers).toBeLessThan(x.parts);
    expect(x.parts).toBeLessThan(x.stock_movements);
    expect(d.links).toHaveLength(2);
  });
});
