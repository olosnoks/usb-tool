import React, { useMemo, useState } from 'react';
import { ArrowLeftRight, Check, Copy, Cpu, FlaskConical, Grid3x3, Layers, List, Minus, Plus, Trash2 } from 'lucide-react';
import { DataTable, ProductShell, Readout, SplitPane, Toolbar, ToolbarButton, ToolbarSeparator } from '../common/product';
import { DemoBanner } from '../common/DemoNotice';
import {
  I2C_CATEGORIES,
  I2C_DEVICES,
  analyzeScan,
  checkConflicts,
  formatAddress,
  formatAddressList,
  fromEightBitByte,
  parseAddressInput,
  parseScanText,
  reservedMeaning,
  scanTable,
  searchDevices,
  toReadByte,
  toWriteByte,
} from '../../utils/i2cAddressDb.js';
import { I2C_SAMPLE_SCAN } from '../../data/samples/i2c-address-refSample.js';
import { AddressChart, AddressInspector, BitStrip, BOX, FIELD, HEAD, PartsTable, TITLE } from './I2cAddressRefViews.jsx';

/**
 * Offline I2C address reference. Nothing here touches hardware: the chart, the parts
 * database, the scan parser, the converter and the bus planner all work from the curated
 * list in src/utils/i2cAddressDb.js and from text you paste.
 */

const TABS = [
  ['map', 'Bus chart', Grid3x3],
  ['parts', 'Parts', List],
  ['convert', '7-bit / 8-bit', ArrowLeftRight],
  ['plan', 'Conflict checker', Layers],
];

const FORMATS = {
  i2cdetect: 'i2cdetect grid',
  arduino: 'Arduino scanner log',
  'python-list': 'i2c.scan() list (decimal)',
  'hex-list': 'hex list',
};

const SCAN_PLACEHOLDER = `Paste a scan to mark the chart:
  i2cdetect grid
  I2C device found at address 0x3C
  [60, 104, 118]        (i2c.scan(), decimal)
  0x3C, 0x68, 0x76      (hex list)`;

// Hex byte 0x00 to 0xFF (optionally 0x-prefixed or $-prefixed), or null.
function parseByteInput(text) {
  const s = String(text || '').trim().replace(/^\$/, '').replace(/^0x/i, '');
  if (!/^[0-9a-f]{1,2}$/i.test(s)) return null;
  return parseInt(s, 16);
}

export function scanSummary(text) {
  const parsed = parseScanText(text);
  return {
    format: parsed.format,
    invalid: parsed.invalid || [],
    errors: parsed.errors || [],
    analysis: analyzeScan(parsed.found),
    found: new Map(parsed.found.map((f) => [f.address, f])),
  };
}

function CategorySelect({ value, onChange }) {
  return (
    <label className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-slate-300">
      Part type
      <select value={value} onChange={(e) => onChange(e.target.value)} aria-label="Filter by part type" className={FIELD}>
        <option value="">All types</option>
        {I2C_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
      </select>
    </label>
  );
}

/** The initial* props exist for tests. */
export default function I2cAddressRefWorkbench({ initialTab = 'map', initialText = '', initialSelected = null, initialPicked = [] } = {}) {
  const [tab, setTab] = useState(initialTab);
  const [text, setText] = useState(initialText);
  const [selected, setSelected] = useState(initialSelected);
  const [category, setCategory] = useState('');
  const [reads, setReads] = useState({});
  const [query, setQuery] = useState('');
  const [picked, setPicked] = useState(initialPicked);
  const [pickFilter, setPickFilter] = useState('');
  const [addrText, setAddrText] = useState('0x3C');
  const [byteText, setByteText] = useState('0x78');
  const [copied, setCopied] = useState(false);

  const scan = useMemo(() => scanSummary(text), [text]);
  const results = useMemo(() => searchDevices(query).filter((d) => !category || d.category === category), [query, category]);
  const pickList = useMemo(() => searchDevices(pickFilter), [pickFilter]);
  const report = useMemo(() => checkConflicts(picked), [picked]);

  const hasText = text.trim() !== '';
  const sample = text === I2C_SAMPLE_SCAN;
  const count = scan.analysis.length;
  const addr = parseAddressInput(addrText);
  const byteVal = parseByteInput(byteText);
  const fromByte = byteVal === null ? null : fromEightBitByte(byteVal);

  const select = (a) => { setSelected(a); setReads({}); setCopied(false); };
  const changeText = (next) => { setText(next); setReads({}); setCopied(false); };
  const loadExample = () => { changeText(I2C_SAMPLE_SCAN); setSelected(0x68); setCategory(''); setTab('map'); };
  const copyTable = () => {
    navigator.clipboard?.writeText(scanTable(scan.analysis)).then(() => setCopied(true), () => setCopied(false));
  };
  const add = (id) => setPicked((prev) => [...prev, id]);
  const removeOne = (id) => setPicked((prev) => {
    const i = prev.lastIndexOf(id);
    return i < 0 ? prev : prev.filter((_, j) => j !== i);
  });
  const toggle = (id) => setPicked((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));

  let status;
  if (tab === 'plan') {
    status = picked.length === 0 ? { state: 'idle', label: 'No parts picked' }
      : report.resolvable ? { state: 'ready', label: report.clean ? 'No clashes' : 'Solvable' }
        : { state: 'error', label: 'Address clash' };
  } else if (tab === 'convert') {
    status = addr === null || !fromByte ? { state: 'error', label: 'Bad input' } : { state: 'idle', label: 'Converter' };
  } else if (sample) status = { state: 'idle', label: 'SAMPLE' };
  else if (!hasText) status = { state: 'idle', label: 'Reference' };
  else status = count ? { state: 'ready', label: `${count} found` } : { state: 'error', label: 'No addresses' };

  // One primary action: load something first, then take the result away.
  const actions = tab !== 'map' ? null : count > 0
    ? <ToolbarButton variant="primary" icon={copied ? Check : Copy} label={copied ? 'Copied' : 'Copy table'} onClick={copyTable} />
    : <ToolbarButton variant="primary" icon={FlaskConical} label="Load example scan" onClick={loadExample} />;

  const toolbar = (
    <Toolbar>
      {TABS.map(([id, label, icon]) => <ToolbarButton key={id} icon={icon} label={label} active={tab === id} onClick={() => setTab(id)} />)}
      {(tab === 'map' || tab === 'parts') && (
        <>
          <ToolbarSeparator />
          <CategorySelect value={category} onChange={setCategory} />
        </>
      )}
      {tab === 'map' && count > 0 && !sample && (
        <ToolbarButton icon={FlaskConical} label="Load example scan" onClick={loadExample} />
      )}
      {tab === 'map' && (
        <ToolbarButton icon={Trash2} label="Clear" disabled={!hasText && selected === null} onClick={() => { changeText(''); setSelected(null); }} />
      )}
    </Toolbar>
  );

  const chartPane = (
    <>
      <div className={BOX}>
        <AddressChart selected={selected} onSelect={select} found={scan.found} category={category} />
      </div>
      <div className={BOX}>
        <div className={HEAD}>
          <label htmlFor="i2c-scan-input" className={TITLE}>Paste scan result</label>
          {hasText && <span className="text-xs text-slate-300">read as <b className="text-slate-50">{FORMATS[scan.format] || scan.format}</b> · {count} address{count === 1 ? '' : 'es'} found</span>}
        </div>
        <div className="space-y-1 p-2">
          <textarea
            id="i2c-scan-input"
            value={text}
            onChange={(e) => changeText(e.target.value)}
            placeholder={SCAN_PLACEHOLDER}
            spellCheck={false}
            rows={hasText ? 5 : 6}
            className={`w-full resize-y whitespace-pre leading-snug ${FIELD}`}
          />
          {scan.invalid.length > 0 && <p className="break-all text-xs text-amber-300">Ignored tokens (not 7-bit hex addresses): {scan.invalid.slice(0, 20).join(', ')}{scan.invalid.length > 20 ? ` and ${scan.invalid.length - 20} more` : ''}</p>}
          {scan.errors.length > 0 && <p className="text-xs text-amber-300">Scanner reported errors at: {scan.errors.map(formatAddress).join(', ')}</p>}
          {hasText && count === 0 && <p role="alert" className="text-xs text-rose-300">No addresses found in the pasted text.</p>}
        </div>
      </div>
    </>
  );

  const sidePane = (
    <>
      {count > 0 && (
        <div className={BOX} data-testid="i2c-found">
          <div className={HEAD}><span className={TITLE}>Found on bus ({count})</span></div>
          <DataTable
            dense
            maxHeight="13.5rem"
            rowKey="address"
            rows={scan.analysis}
            selectedKey={selected}
            onRowClick={(r) => select(r.address)}
            columns={[
              { key: 'hex', label: 'Addr', width: '4rem', render: (r) => <b className="text-indigo-300">{r.hex}</b> },
              {
                key: 'who',
                label: 'Candidates',
                render: (r) => (
                  <span title={r.suggestion}>
                    {r.candidates.slice(0, 3).map((c) => c.part).join(' / ') || (r.reserved ? 'reserved address' : 'not in database')}
                    {r.candidates.length > 3 && <span className="text-slate-400"> +{r.candidates.length - 3}</span>}
                    {r.inUse && <span className="text-amber-300"> (in use by a driver)</span>}
                  </span>
                ),
              },
              { key: 'ids', label: 'ID checks', align: 'right', width: '5.5rem', render: (r) => r.idChecks.length || '-' },
            ]}
          />
        </div>
      )}
      <AddressInspector
        address={selected}
        hit={scan.found.get(selected)}
        category={category}
        reads={reads}
        onRead={(reg, value) => setReads((prev) => ({ ...prev, [reg]: value }))}
      />
      {selected !== null && scan.found.has(selected) && (
        <p className="shrink-0 text-xs text-slate-300">
          {scan.analysis.find((a) => a.address === selected)?.suggestion} Read registers on a real bus with the I2C &amp; SPI Bus Explorer.
        </p>
      )}
    </>
  );

  return (
    <ProductShell
      title="I2C Address Reference"
      subtitle="Bus chart, parts lookup and scan identifier"
      icon={Cpu}
      accent="indigo"
      surface="paper"
      brand="I2C-MAP"
      status={status}
      actions={actions}
      toolbar={toolbar}
      footer={<span>Offline reference of {I2C_DEVICES.length} parts (Adafruit I2C address list and datasheets). This tool does not talk to any bus.</span>}
    >
      {tab === 'map' && (
        <>
          {sample && <DemoBanner className="shrink-0">Example scan of a made-up breadboard. It was not read from any bus.</DemoBanner>}
          <SplitPane initial={0.56} min={320} left={chartPane} right={sidePane} />
        </>
      )}

      {tab === 'parts' && (
        <div className={`flex min-h-[20rem] flex-1 flex-col ${BOX}`}>
          <div className={HEAD}>
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              aria-label="Search parts"
              placeholder="Search: BME280, OLED, 0x68, Bosch ..."
              className={`min-w-0 flex-1 basis-56 ${FIELD}`}
            />
            <span className="text-xs text-slate-300">{results.length} of {I2C_DEVICES.length} parts · click a row to open its address</span>
          </div>
          <div className="min-h-0 flex-1">
            <PartsTable parts={results} onPick={(a) => { select(a); setTab('map'); }} />
          </div>
        </div>
      )}

      {tab === 'convert' && (
        <div className="grid shrink-0 gap-3 @3xl:grid-cols-2">
          <div className={BOX}>
            <div className={HEAD}><span className={TITLE}>7-bit address to bus bytes</span></div>
            <div className="space-y-3 p-3">
              <input value={addrText} onChange={(e) => setAddrText(e.target.value)} aria-label="7-bit address" className={`w-40 text-lg ${FIELD}`} />
              {addr === null ? (
                <p role="alert" className="text-xs text-rose-300">Enter a 7-bit address from 0x00 to 0x7F (hex).</p>
              ) : (
                <>
                  <div className="grid grid-cols-3 gap-2">
                    <Readout label="7-bit" value={formatAddress(addr)} hint={`decimal ${addr}`} />
                    <Readout label="Write byte" value={formatAddress(toWriteByte(addr))} hint="addr << 1" />
                    <Readout label="Read byte" value={formatAddress(toReadByte(addr))} hint="addr << 1 | 1" />
                  </div>
                  <BitStrip address={addr} />
                  <BitStrip address={addr} rw />
                  {reservedMeaning(addr) && <p className="text-xs text-amber-300">{reservedMeaning(addr)}</p>}
                </>
              )}
            </div>
          </div>
          <div className={BOX}>
            <div className={HEAD}><span className={TITLE}>8-bit bus byte to 7-bit address</span></div>
            <div className="space-y-3 p-3">
              <input value={byteText} onChange={(e) => setByteText(e.target.value)} aria-label="8-bit byte" className={`w-40 text-lg ${FIELD}`} />
              {!fromByte ? (
                <p role="alert" className="text-xs text-rose-300">Enter one byte from 0x00 to 0xFF (hex).</p>
              ) : (
                <div className="grid grid-cols-2 gap-2">
                  <Readout label="7-bit" value={formatAddress(fromByte.address7)} hint={`decimal ${fromByte.address7}`} />
                  <Readout label="Operation" value={fromByte.rw} hint={`lowest bit ${fromByte.rw === 'read' ? 1 : 0}`} />
                </div>
              )}
              <p className="text-xs text-slate-300">
                Datasheets often list the 8-bit write address (for example 0x78 for an SSD1306). The 7-bit address used in code and in i2cdetect is that value shifted right by one.
              </p>
              {fromByte && <ToolbarButton icon={Grid3x3} label="Show on chart" onClick={() => { select(fromByte.address7); setTab('map'); }} />}
            </div>
          </div>
        </div>
      )}

      {tab === 'plan' && (
        <SplitPane
          initial={0.4}
          min={260}
          left={(
            <div className={`flex min-h-[18rem] flex-1 flex-col ${BOX}`}>
              <div className={HEAD}>
                <input value={pickFilter} onChange={(e) => setPickFilter(e.target.value)} placeholder="filter parts" aria-label="filter parts" className={`min-w-0 flex-1 ${FIELD}`} />
                {picked.length > 0 && <ToolbarButton icon={Trash2} label={`Clear (${picked.length})`} onClick={() => setPicked([])} />}
              </div>
              <ul className="max-h-[60vh] min-h-0 flex-1 overflow-auto @md:max-h-none">
                {pickList.map((d) => {
                  const n = picked.filter((x) => x === d.id).length;
                  return (
                    <li key={d.id} className={`flex items-center gap-2 border-b border-slate-800/70 px-3 py-1 ${n ? 'bg-indigo-500/10' : ''}`}>
                      <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-2">
                        <input type="checkbox" checked={n > 0} onChange={() => toggle(d.id)} className="accent-indigo-400" />
                        <span className="min-w-0">
                          <span className="block text-xs text-slate-100">{d.part}</span>
                          <span className="block text-xs text-indigo-300">{formatAddressList(d.addr)}</span>
                        </span>
                      </label>
                      {n > 0 && (
                        <span className="flex items-center gap-1">
                          <ToolbarButton icon={Minus} title={`One fewer ${d.part}`} onClick={() => removeOne(d.id)} />
                          <b className="w-6 text-center text-slate-50">x{n}</b>
                          <ToolbarButton icon={Plus} title={`One more ${d.part}`} onClick={() => add(d.id)} />
                        </span>
                      )}
                    </li>
                  );
                })}
                {pickList.length === 0 && <li className="px-3 py-3 text-xs text-slate-300">No match.</li>}
              </ul>
            </div>
          )}
          right={picked.length === 0 ? (
            <div className={`${BOX} px-4 py-10 text-center`}>
              <div className="font-display text-lg font-bold tracking-wide text-slate-100">Plan a bus</div>
              <p className="mt-1 text-xs text-slate-300">Pick the parts you will put on one bus. You get an address for each one, or the clash that stops it.</p>
            </div>
          ) : (
            <>
              <div className={`shrink-0 rounded-lg border px-3 py-2 ${report.resolvable ? 'border-emerald-500/50 bg-emerald-500/10' : 'border-rose-500/50 bg-rose-500/10'}`} data-testid="i2c-verdict">
                <div className={`font-display text-lg font-bold tracking-wide ${report.resolvable ? 'text-emerald-300' : 'text-rose-300'}`}>
                  {report.resolvable ? (report.clean ? 'No shared addresses' : 'Fits on one bus, with the addresses below') : 'These parts do not fit on one bus'}
                </div>
                <div className="text-xs text-slate-200">
                  {report.plan.length} part{report.plan.length === 1 ? '' : 's'} · {report.conflicts.length} address{report.conflicts.length === 1 ? '' : 'es'} claimed by more than one
                </div>
              </div>
              <div className={BOX}>
                <div className={HEAD}><span className={TITLE}>Address plan</span></div>
                <DataTable
                  dense
                  rowKey={(row, i) => `${row.id}-${i}`}
                  rows={report.plan}
                  columns={[
                    { key: 'part', label: 'Part', render: (p) => <b className="text-slate-50">{p.part}</b> },
                    { key: 'addr', label: 'Set to', render: (p) => (p.placed ? <b className="text-indigo-300">{p.addresses.map(formatAddress).join(' + ')}</b> : <b className="text-rose-300">no free address</b>) },
                    { key: 'how', label: 'How', render: (p) => <span className="text-slate-300">{p.selectable ? p.alt || 'selectable' : 'fixed address'}</span> },
                  ]}
                />
              </div>
              {report.conflicts.length > 0 && (
                <div className={BOX}>
                  <div className={HEAD}><span className={TITLE}>Shared addresses</span></div>
                  <ul>
                    {report.conflicts.map((c) => (
                      <li key={c.address} className="flex gap-3 border-t border-slate-800 px-3 py-1 text-xs">
                        <b className="text-amber-300">{c.hex}</b>
                        <span className="text-slate-200">{c.devices.map((d) => `${d.part}${d.adjustable ? '' : ' (fixed)'}`).join(', ')}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              <p className="shrink-0 text-xs text-slate-300">
                Based only on the addresses in this database. Check the actual part (solder jumpers, address pins, order code) before you wire it.
              </p>
            </>
          )}
        />
      )}
    </ProductShell>
  );
}
