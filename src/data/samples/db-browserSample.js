// The "Load example database" content: a made-up inventory of bench lab parts,
// built at run time by the tool's own SQLite engine. No real suppliers or serials.

export const SAMPLE_DB_NAME = 'example-lab-parts.sqlite';

const PARTS = [
  ['R-0402-10K', 'Resistor 10 kΩ 1% 0402', 'Passives', 'Drawer A1', 4200, 500, 0.002],
  ['R-0603-330', 'Resistor 330 Ω 5% 0603', 'Passives', 'Drawer A2', 1850, 400, 0.003],
  ['C-0402-100N', 'Capacitor 100 nF X7R 0402', 'Passives', 'Drawer A3', 3600, 1000, 0.006],
  ['C-0805-10U', 'Capacitor 10 uF X5R 0805', 'Passives', 'Drawer A4', 210, 250, 0.041],
  ['L-0603-2U2', 'Inductor 2.2 uH 0603', 'Passives', 'Drawer A5', 95, 100, 0.09],
  ['U-LDO-3V3', 'LDO regulator 3.3 V 600 mA', 'ICs', 'Drawer B1', 64, 20, 0.28],
  ['U-MCU-32', 'Microcontroller 32-bit 64 KB', 'ICs', 'Drawer B2', 18, 10, 2.15],
  ['U-USB-UART', 'USB to UART bridge', 'ICs', 'Drawer B3', 7, 10, 1.05],
  ['U-OPAMP-2', 'Dual rail-to-rail op-amp', 'ICs', 'Drawer B4', 41, 15, 0.52],
  ['U-LEVEL-8', '8-bit level translator', 'ICs', 'Drawer B5', 3, 8, 0.74],
  ['J-USB-C', 'USB Type-C receptacle 16 pin', 'Connectors', 'Bin C1', 55, 25, 0.33],
  ['J-HDR-2X5', 'Header 2x5 1.27 mm', 'Connectors', 'Bin C2', 120, 40, 0.18],
  ['J-SCREW-3', 'Screw terminal 3 way 5.08 mm', 'Connectors', 'Bin C3', 34, 20, 0.29],
  ['D-LED-GRN', 'LED green 0603', 'Optos', 'Drawer D1', 780, 200, 0.012],
  ['D-ESD-USB', 'ESD array for USB data lines', 'Protection', 'Drawer D2', 12, 30, 0.11],
  ['Q-NFET-SOT', 'N-channel MOSFET SOT-23', 'Discretes', 'Drawer D3', 260, 50, 0.05],
  ['Y-XTAL-8M', 'Crystal 8 MHz 3225', 'Timing', 'Drawer E1', 22, 15, 0.21],
  ['S-TACT-6', 'Tactile switch 6 mm', 'Electromech', 'Bin E2', 140, 50, 0.04],
  ['M-STANDOFF', 'M3 standoff 10 mm', 'Hardware', 'Bin F1', 88, 40, 0.07],
  ['M-SCREW-M3', 'M3 x 6 pan-head screw', 'Hardware', 'Bin F2', 410, 100, 0.01],
];

const SUPPLIERS = [
  ['Example Components', 'sales@example.com', 5],
  ['Sample Supply Co', 'orders@example.net', 12],
  ['Placeholder Parts', 'desk@example.org', 3],
];

const q = (v) => (typeof v === 'number' ? String(v) : v === null ? 'NULL' : `'${String(v).replace(/'/g, "''")}'`);
const row = (values) => `(${values.map(q).join(', ')})`;

export function sampleSql() {
  const movements = [];
  for (let i = 0; i < 140; i++) {
    const part = ((i * 7) % PARTS.length) + 1;
    const delta = i % 4 === 0 ? 50 + (i % 9) * 10 : -(1 + (i % 12));
    const day = new Date(Date.UTC(2026, 8, 1) + i * 17 * 3600 * 1000).toISOString().slice(0, 16).replace('T', ' ');
    movements.push(row([i + 1, part, day, delta, delta > 0 ? 'restock' : ['prototype build', 'repair job', 'classroom kit'][i % 3]]));
  }
  return `
CREATE TABLE suppliers (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL UNIQUE,
  email TEXT,
  lead_days INTEGER NOT NULL DEFAULT 7 CHECK (lead_days >= 0)
);
CREATE TABLE parts (
  id INTEGER PRIMARY KEY,
  sku TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  category TEXT NOT NULL,
  location TEXT,
  quantity INTEGER NOT NULL DEFAULT 0 CHECK (quantity >= 0),
  reorder_at INTEGER NOT NULL DEFAULT 10,
  unit_price REAL,
  supplier_id INTEGER REFERENCES suppliers(id) ON DELETE SET NULL
);
CREATE TABLE stock_movements (
  id INTEGER PRIMARY KEY,
  part_id INTEGER NOT NULL REFERENCES parts(id) ON DELETE CASCADE,
  moved_at TEXT NOT NULL,
  delta INTEGER NOT NULL,
  note TEXT
);
CREATE TABLE audit_log (id INTEGER PRIMARY KEY, sku TEXT, old_qty INTEGER, new_qty INTEGER, at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE INDEX idx_parts_category ON parts(category, name);
CREATE INDEX idx_movements_part ON stock_movements(part_id);
CREATE VIEW low_stock AS
  SELECT p.sku, p.name, p.quantity, p.reorder_at, s.name AS supplier, s.lead_days
  FROM parts p LEFT JOIN suppliers s ON s.id = p.supplier_id
  WHERE p.quantity < p.reorder_at ORDER BY p.quantity * 1.0 / p.reorder_at;
CREATE TRIGGER trg_parts_quantity AFTER UPDATE OF quantity ON parts
BEGIN
  INSERT INTO audit_log (sku, old_qty, new_qty) VALUES (new.sku, old.quantity, new.quantity);
END;
INSERT INTO suppliers (id, name, email, lead_days) VALUES ${SUPPLIERS.map((s, i) => row([i + 1, ...s])).join(', ')};
INSERT INTO parts VALUES ${PARTS.map((p, i) => row([i + 1, ...p, (i % SUPPLIERS.length) + 1])).join(',\n  ')};
INSERT INTO stock_movements VALUES ${movements.join(',\n  ')};
INSERT INTO stock_movements VALUES (141, 8, '2026-12-10 09:15', -2, 'scrapped board'), (142, 10, '2026-12-11 14:40', -5, 'entered twice'), (143, 15, '2026-12-12 08:05', -6, 'wrong part picked');
DELETE FROM stock_movements WHERE id = 143;
DELETE FROM stock_movements WHERE id = 142;
DELETE FROM stock_movements WHERE id = 141;
`;
}

/** Build the example file with a sql.js module; returns its bytes. */
export function buildSampleDbBytes(SQL) {
  const db = new SQL.Database();
  try {
    db.run('PRAGMA foreign_keys = ON');
    db.run('PRAGMA page_size = 4096');
    db.exec(sampleSql());
    return db.export();
  } finally {
    db.close();
  }
}

/** A made-up HTTP database reply for the Endpoint tab's "Load example". */
export const SAMPLE_ENDPOINT = {
  method: 'GET',
  url: 'https://db.example.com/rest/parts?limit=100',
  headers: 'Accept: application/json',
  status: 200,
  statusText: 'OK',
  timeMs: 42,
  body: JSON.stringify({ rows: PARTS.slice(0, 12).map((p, i) => ({ id: i + 1, sku: p[0], category: p[2], location: p[3], quantity: p[4], unit_price: p[6] })) }, null, 2),
};
