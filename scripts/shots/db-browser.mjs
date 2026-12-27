const win = '[data-window="db-browser"]';
const wait = (ms = 300) => ({ wait: ms });
const click = (text) => [{ clickText: text }, wait()];
const example = [{ clickText: 'Load example database' }, { wait: 900 }];
const table = (name) => [{ eval: `[...document.querySelectorAll('${win} [data-testid="db-schema-tree"] button[title^="${name} ("]')][0].click()` }, wait()];
const shot = (name, ...steps) => ({ name, height: 800, steps: steps.flat() });
const sql = (text) => [{ type: { selector: `${win} .cm-content`, text } }, wait()];
const dblclickCell = { eval: `(() => { const td = [...document.querySelectorAll('${win} tbody td')].find((c) => c.textContent === 'Drawer A1'); td.dispatchEvent(new MouseEvent('dblclick', { bubbles: true })); })()` };

const query = 'SELECT category, COUNT(*) AS parts, SUM(quantity) AS in_stock\nFROM parts GROUP BY category ORDER BY in_stock DESC;';
const selectRow = { eval: `[...document.querySelectorAll('${win} tbody tr td:first-child.cursor-pointer')][1].click()` };

export default {
  tool: 'db-browser',
  shots: [
    shot('start'),
    shot('example', example),
    shot('structure', example, table('parts')),
    shot('diagram', example, click('Diagram')),
    shot('browse', example, table('parts'), click('Browse Data')),
    shot('filter', example, table('parts'), click('Browse Data'), { type: { selector: `${win} input[placeholder="Filter in any column"]`, text: 'Drawer B' } }, wait(700)),
    shot('edit', example, table('parts'), click('Browse Data'), dblclickCell, wait(), { type: { selector: `${win} tbody td input`, text: 'Drawer A9' } }, { eval: `document.querySelector('${win} tbody td input').blur()` }, wait(), click('Review')),
    shot('sql', example, click('Execute SQL'), sql(query), click('Execute all')),
    shot('plan', example, click('Execute SQL'), sql(query), click('Explain plan')),
    shot('sql-error', example, click('Execute SQL'), sql('SELECT sku, quantity\nFROM parts\nWHERE quantty < 10;'), click('Execute all'), click('History')),
    shot('open-menu', example, click('Open')),
    shot('new-table', example, click('Create Table'), { type: { selector: `${win} input[placeholder="table name"]`, text: 'calibrations' } }, wait()),
    shot('delete', example, table('parts'), click('Browse Data'), selectRow, wait(), { eval: `[...document.querySelectorAll('${win} button')].find((b) => b.textContent.includes('Delete Record')).click()` }, wait(), click('Review')),
    shot('combine', example, click('Combine')),
    shot('csv', example, click('Import'), click('Table from CSV file…'), { upload: { selector: `${win} [role="dialog"] input[type="file"]`, file: 'tests/fixtures/db-browser/new-parts.csv' } }, wait(700)),
    shot('export', example, click('Export'), click('Database to SQL dump…')),
    shot('wal', { upload: { selector: `${win} [data-testid="db-open-input"]`, file: 'tests/fixtures/db-browser/bench-log.db' } }, wait(900)),
    shot('wal-applied', { upload: { selector: `${win} [data-testid="db-open-input"]`, file: 'tests/fixtures/db-browser/bench-log.db' } }, wait(900), { upload: { selector: `${win} [data-testid="db-wal-input"]`, file: 'tests/fixtures/db-browser/bench-log.db-wal' } }, wait(900), table('readings'), click('Browse Data')),
    shot('recover', example, click('Recover'), click('Scan for deleted rows')),
    shot('pragmas', example, click('Pragmas')),
    shot('endpoint', click('Endpoint'), click('Load example')),
    { name: 'narrow', width: 420, height: 900, steps: [...example] },
    { name: 'narrow-data', width: 420, height: 900, steps: [...example, ...table('parts'), ...click('Browse Data'), { eval: `document.querySelector('${win} [role="tablist"][aria-label="Views"]').scrollIntoView({ block: 'start' })` }, wait()] },
  ],
};
