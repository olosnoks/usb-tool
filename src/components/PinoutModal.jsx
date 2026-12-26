import React, { useEffect, useMemo, useRef, useState } from 'react';
import { BookOpen, Cable, CircuitBoard, Copy, Download, ImageDown, Printer, Search, X, ZoomIn, ZoomOut } from 'lucide-react';
import {
  PINOUT_BOARDS, PINOUT_CATEGORIES, PIN_FUNCTIONS, getBoard, pinHasFunction, pinsToText, searchPins,
} from '../data/pinouts';
import { PINOUT_RECIPES, dividerOutput, getRecipe } from '../data/pinoutRecipes';
import { orderTags } from '../utils/pinoutDiagram';
import { printDiagram, savePng, saveSvg } from '../utils/pinoutExport';
import { DataTable, ProductShell, SplitPane, Toolbar, ToolbarButton, ToolbarSeparator } from './common/product';
import PinDiagram from './pinouts/PinDiagram';
import RecipeDiagram from './pinouts/RecipeDiagram';
import { PIN_COLORS, levelClass } from './pinouts/pinColors';

const FOCUSABLE = 'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])';

const RAIL = PINOUT_CATEGORIES.map((c) => ({
  ...c,
  items: [
    // The divider recipe is listed once, as the 'shifter' entry.
    ...(c.id === 'recipes' ? PINOUT_RECIPES.filter((r) => r.id !== 'r-divider').map((r) => ({ id: r.id, label: r.label, level: r.level })) : []),
    ...PINOUT_BOARDS.filter((b) => b.category === c.id).map((b) => ({ id: b.id, label: b.label, level: b.level })),
  ],
}));
RAIL.find((c) => c.id === 'recipes').label = 'Wiring recipes';

const wide = (text) => <span className="hidden @md:inline">{text}</span>;
const chipLabel = (id) => PIN_FUNCTIONS.find((f) => f.id === id)?.label || id;

function FnChip({ tag }) {
  return <span className={`inline-block whitespace-nowrap rounded border px-1 text-[10px] font-bold uppercase ${PIN_COLORS[tag].html}`}>{chipLabel(tag)}</span>;
}

function Level({ level }) {
  return <span data-testid="level-badge" className={`whitespace-nowrap rounded-md border px-2 py-0.5 text-sm font-bold ${levelClass(level)}`}>{level}</span>;
}

function Warnings({ items }) {
  return items.map((w) => (
    <p key={w} className="shrink-0 border-l-2 border-rose-400 bg-rose-500/10 px-2 py-1 text-xs text-rose-200">{w}</p>
  ));
}

function ToolLinks({ tools }) {
  if (!tools.length) return null;
  return (
    <div className="flex shrink-0 flex-wrap items-center gap-1.5 text-xs text-slate-300">
      <span>Related tools:</span>
      {tools.map((t) => (
        <a key={t.id} href={`?tool=${t.id}`} target="_blank" rel="noopener noreferrer" title="Opens in a new tab" className="rounded border border-slate-700 bg-slate-950 px-1.5 py-0.5 text-cyan-200 hover:border-cyan-500/60">{t.label}</a>
      ))}
    </div>
  );
}

function PinSheet({ pin, board }) {
  if (!pin) {
    return <p className="shrink-0 border-t-2 border-cyan-400 pt-2 text-xs text-slate-300">Hover a pin to inspect it, or click one (in the drawing or the table) to keep it here.</p>;
  }
  const group = board.groups.find((g) => g.id === pin.group);
  return (
    <div data-testid="pin-sheet" className="shrink-0 border-t-2 border-cyan-400 pt-2">
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <span className="text-2xl font-bold text-cyan-300">{pin.pin}</span>
        <span className="text-sm font-bold text-slate-100">{pin.name}</span>
        {pin.pos && <span className="text-xs text-slate-300">position {pin.pos}</span>}
        {pin.volt && <span className="rounded border border-amber-500/60 bg-amber-500/15 px-1 text-xs font-bold text-amber-200">{pin.volt}</span>}
        <span className="flex flex-wrap gap-1">{orderTags(pin.tags).map((t) => <FnChip key={t} tag={t} />)}</span>
      </div>
      <p className={`text-sm ${pin.warn ? 'text-rose-200' : 'text-slate-100'}`}>{pin.fn}</p>
      {group && <p className="text-xs text-slate-400">{group.title}</p>}
    </div>
  );
}

function Divider() {
  const [values, setValues] = useState({ vin: '5', r1: '1000', r2: '2000' });
  const out = dividerOutput(values.vin, values.r1, values.r2);
  const field = (key, label) => (
    <label className="flex flex-col gap-0.5 text-xs text-slate-300">
      {label}
      <input
        data-testid={`divider-${key}`}
        inputMode="decimal"
        value={values[key]}
        onChange={(e) => setValues({ ...values, [key]: e.target.value })}
        className="w-24 rounded border border-slate-700 bg-slate-950 px-2 py-1 text-sm text-slate-100 outline-none focus:border-cyan-300"
      />
    </label>
  );
  const verdict = out === null ? 'Enter positive numbers.' : out > 3.6 ? 'Too high for a 3.3 V input.' : out < 2.5 ? 'May be too low to read as high on a 3.3 V input.' : 'Within the usual range for a 3.3 V input.';
  return (
    <div className="shrink-0 border-t-2 border-cyan-400 pt-2">
      <h4 className="text-xs font-bold uppercase tracking-wider text-slate-100">Divider calculator</h4>
      <div className="mt-1 flex flex-wrap items-end gap-2">
        {field('vin', 'Vin (V)')}
        {field('r1', 'R1 series (ohm)')}
        {field('r2', 'R2 to GND (ohm)')}
        <div className="text-2xl font-bold text-cyan-300" data-testid="divider-out">{out === null ? '--' : `${out.toFixed(2)} V`}</div>
      </div>
      <p className={`text-xs ${out !== null && out <= 3.6 && out >= 2.5 ? 'text-emerald-300' : 'text-rose-300'}`}>{verdict}</p>
      <p className="text-xs text-slate-400">Formula: Vout = Vin x R2 / (R1 + R2). Resistor tolerance shifts the result by a few percent.</p>
    </div>
  );
}

export default function PinoutModal({ isOpen, onClose, initialBoard }) {
  const [selected, setSelected] = useState(initialBoard || PINOUT_BOARDS[0].id);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('');
  const [pinId, setPinId] = useState(null);
  const [hoverId, setHoverId] = useState(null);
  const [message, setMessage] = useState(null); // { text, error }
  const [enlarged, setEnlarged] = useState(false);
  const dialogRef = useRef(null);
  const openerRef = useRef(null);
  const svgRef = useRef(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  // Focus management: move focus into the dialog on open, return it to the opener on close.
  useEffect(() => {
    if (!isOpen) return undefined;
    openerRef.current = document.activeElement;
    const t = setTimeout(() => dialogRef.current?.focus(), 0);
    const onEsc = (e) => { if (e.key === 'Escape') onCloseRef.current?.(); };
    document.addEventListener('keydown', onEsc);
    return () => {
      clearTimeout(t);
      document.removeEventListener('keydown', onEsc);
      const opener = openerRef.current;
      if (opener && typeof opener.focus === 'function') opener.focus();
    };
  }, [isOpen]);

  const results = useMemo(() => searchPins(query).filter((r) => pinHasFunction(r.pin, filter)), [query, filter]);

  if (!isOpen) return null;

  const recipeOnly = getRecipe(selected);
  const board = recipeOnly ? null : getBoard(selected) || PINOUT_BOARDS[0];
  const recipe = recipeOnly || (board?.recipeId ? getRecipe(board.recipeId) : null);
  const searching = !!query.trim();
  const pins = board ? board.pins.filter((p) => pinHasFunction(p, filter)) : [];
  const activePin = board?.pins.find((p) => p.pin === (hoverId || pinId));
  const fileName = `pinout-${board ? board.id : recipe.id.slice(2)}`;
  const drawingBox = enlarged ? 'min-w-[46rem]' : 'w-full @md:min-w-[30rem]';

  const choose = (id, pin = null) => {
    setSelected(id);
    setPinId(pin);
    setHoverId(null);
    setQuery('');
    setMessage(null);
  };

  const run = async (action, done) => {
    try {
      await action();
      setMessage({ text: done });
    } catch (e) {
      setMessage({ text: e?.message || 'That did not work in this browser.', error: true });
    }
  };

  const onKeyDown = (e) => {
    if (e.key === 'Tab' && dialogRef.current) {
      const items = [...dialogRef.current.querySelectorAll(FOCUSABLE)].filter((el) => !el.disabled && el.getClientRects().length);
      if (!items.length) return;
      const first = items[0];
      const last = items[items.length - 1];
      if (e.shiftKey && (document.activeElement === first || document.activeElement === dialogRef.current)) {
        e.preventDefault(); last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault(); first.focus();
      }
    }
  };

  const status = searching
    ? { state: results.length ? 'ready' : 'idle', label: `${results.length} pin${results.length === 1 ? '' : 's'} found` }
    : filter && board ? { state: pins.length ? 'ready' : 'idle', label: `${pins.length} ${chipLabel(filter)} pin${pins.length === 1 ? '' : 's'}` }
      : { state: 'ready', label: board?.pins.length ? `${board.pins.length} pins` : 'Wiring recipe' };

  const svgTitle = board && !recipe ? board.title : recipe.title;
  const actions = (
    <>
      <ToolbarButton icon={ImageDown} label={wide('Save PNG')} title="Save the drawing as a PNG" variant="primary" disabled={searching} onClick={() => run(() => savePng(svgRef.current, fileName), `Saved ${fileName}.png`)} />
      <ToolbarButton icon={Download} label={wide('SVG')} title="Save the drawing as SVG" disabled={searching} onClick={() => run(() => saveSvg(svgRef.current, fileName), `Saved ${fileName}.svg`)} />
      <ToolbarButton icon={Printer} label={wide('Print')} title="Print the drawing and pin table" disabled={searching} onClick={() => run(() => printDiagram(svgRef.current, { title: svgTitle, rows: recipe ? [] : pins, warnings: (recipe || board).warnings }), 'Sent to the print dialog')} />
      <ToolbarButton icon={X} title="Close pinout reference" onClick={onClose} />
    </>
  );

  const toolbar = (
    <Toolbar>
      <label className="flex min-w-0 flex-1 basis-56 items-center gap-2 rounded-md border border-cyan-500/50 bg-slate-950 px-2 py-1 focus-within:border-cyan-300">
        <Search className="h-3.5 w-3.5 shrink-0 text-cyan-300" aria-hidden="true" />
        <input
          data-testid="pin-search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search every board: 21, SDA, MOSI, boot"
          aria-label="Search pins"
          className="min-w-0 flex-1 bg-transparent text-xs text-slate-100 outline-none placeholder:text-slate-400"
        />
        {query && <button type="button" aria-label="Clear search" onClick={() => setQuery('')} className="text-slate-300 hover:text-slate-50"><X className="h-3.5 w-3.5" /></button>}
      </label>
      <a href="./wiki/index.html?tool=pinouts-modal" target="_blank" rel="noopener noreferrer" className="flex items-center gap-1.5 px-2 text-xs font-bold text-slate-300 hover:text-cyan-300">
        <BookOpen className="h-3.5 w-3.5" aria-hidden="true" /> How-to
      </a>
      <div role="group" aria-label="Show pins by function" className="flex w-full flex-wrap items-center gap-1">
        <span className="text-xs text-slate-300">Show</span>
        <ToolbarSeparator />
        <ToolbarButton label="All" active={!filter} onClick={() => setFilter('')} />
        {PIN_FUNCTIONS.filter((f) => f.id !== 'nc').map((f) => (
          <ToolbarButton key={f.id} label={f.label} active={filter === f.id} onClick={() => setFilter(filter === f.id ? '' : f.id)} />
        ))}
      </div>
    </Toolbar>
  );

  const rail = (
    <nav className="hidden w-48 shrink-0 overflow-y-auto border-r border-slate-800 pr-2 @md:block">
      <div role="tablist" aria-label="Boards" aria-orientation="vertical">
        {RAIL.map((c) => (
          <div key={c.id} role="presentation" className="mb-2">
            <div role="presentation" className="px-1 pb-0.5 text-[11px] font-bold uppercase tracking-wider text-cyan-300">{c.label}</div>
            {c.items.map((item) => (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={selected === item.id}
                data-board={item.id}
                onClick={() => choose(item.id)}
                className={`flex w-full items-center justify-between gap-1 border-l-2 px-1.5 py-0.5 text-left text-xs ${selected === item.id ? 'border-cyan-300 bg-cyan-500/15 text-slate-50' : 'border-transparent text-slate-300 hover:bg-slate-800 hover:text-slate-50'}`}
              >
                <span className="min-w-0">{item.label}</span>
                <span className={`shrink-0 text-[10px] font-bold ${item.level === '5 V' || item.level === 'RS-232' ? 'text-rose-300' : item.level === '3.3 V' ? 'text-emerald-300' : 'text-amber-300'}`}>{item.level}</span>
              </button>
            ))}
          </div>
        ))}
      </div>
    </nav>
  );

  const picker = (
    <select
      aria-label="Choose board"
      value={selected}
      onChange={(e) => choose(e.target.value)}
      className="shrink-0 rounded-md border border-cyan-500/50 bg-slate-950 px-2 py-1.5 text-xs text-slate-100 @md:hidden"
    >
      {RAIL.map((c) => (
        <optgroup key={c.id} label={c.label}>
          {c.items.map((item) => <option key={item.id} value={item.id}>{`${item.label} (${item.level})`}</option>)}
        </optgroup>
      ))}
    </select>
  );

  const heading = (title, level, sub) => (
    <div className="flex shrink-0 flex-wrap items-center justify-between gap-2">
      <div className="min-w-0">
        <h3 className="text-sm font-bold text-slate-50">{title}</h3>
        <p className="text-xs text-slate-300">{sub}</p>
      </div>
      <div className="flex items-center gap-1.5">
        <ToolbarButton icon={enlarged ? ZoomOut : ZoomIn} label={enlarged ? 'Fit' : 'Enlarge'} active={enlarged} onClick={() => setEnlarged(!enlarged)} />
        <Level level={level} />
      </div>
    </div>
  );

  let main;
  if (searching) {
    main = (
      <div data-testid="pin-results" className="min-h-0 flex-1 overflow-auto">
        <DataTable
          dense
          rows={results}
          rowKey={(r) => `${r.board.id}:${r.pin.pin}`}
          onRowClick={(r) => choose(r.board.id, r.pin.pin)}
          empty={`No pin matches "${query}"${filter ? ` with the ${chipLabel(filter)} filter on` : ''}.`}
          columns={[
            { key: 'board', label: 'Board', render: (r) => r.board.label },
            { key: 'pin', label: 'Pin', render: (r) => <span className="font-bold text-cyan-300">{r.pin.pin}</span> },
            { key: 'name', label: 'Name', render: (r) => <span className="text-slate-100">{r.pin.name}</span> },
            { key: 'fn', label: 'Description', render: (r) => r.pin.fn },
          ]}
        />
      </div>
    );
  } else if (recipe) {
    main = (
      <SplitPane
        key={selected}
        initial={0.6}
        min={260}
        left={(
          <>
            {heading(board?.title || recipe.title, recipe.level, 'Dashed wires are optional.')}
            <div className="shrink-0 overflow-x-auto"><div className={drawingBox}><RecipeDiagram ref={svgRef} recipe={recipe} /></div></div>
          </>
        )}
        right={(
          <>
            <Warnings items={recipe.warnings} />
            <ol className="shrink-0 list-decimal space-y-1 pl-7 text-sm text-slate-100">
              {recipe.steps.map((s) => <li key={s}>{s}</li>)}
            </ol>
            {recipe.id === 'r-divider' && <Divider />}
            {board?.notes.map((n) => <p key={n} className="shrink-0 text-xs text-slate-300">{n}</p>)}
            <ToolLinks tools={recipe.tools} />
          </>
        )}
      />
    );
  } else {
    main = (
      <SplitPane
        key={selected}
        initial={0.57}
        min={300}
        left={(
          <>
            {heading(board.title, board.level, board.voltage)}
            <div className="shrink-0 overflow-x-auto">
              <div className={drawingBox}>
                <PinDiagram ref={svgRef} board={board} filter={filter} activeId={hoverId || pinId} onSelect={setPinId} onHover={setHoverId} />
              </div>
            </div>
          </>
        )}
        right={(
          <>
            <Warnings items={board.warnings} />
            <PinSheet pin={activePin} board={board} />
            <div className="flex shrink-0 items-center justify-between gap-2">
              <span className="text-xs text-slate-300">{filter ? `${pins.length} of ${board.pins.length} pins` : `${board.pins.length} pins`}</span>
              <ToolbarButton icon={Copy} label="Copy table" onClick={() => run(() => navigator.clipboard.writeText(pinsToText(board, pins)), `Copied ${pins.length} rows`)} />
            </div>
            <DataTable
              dense
              rows={pins}
              rowKey="pin"
              selectedKey={pinId}
              onRowClick={(p) => setPinId(p.pin)}
              empty={`This part has no ${chipLabel(filter)} pins.`}
              columns={[
                { key: 'pin', label: 'Pin', render: (p) => <span className={`font-bold ${p.warn ? 'text-rose-300' : 'text-cyan-300'}`}>{p.pin}</span> },
                { key: 'name', label: 'Name', render: (p) => <span className="text-slate-100">{p.name}</span> },
                { key: 'tags', label: 'Function', render: (p) => <span className="flex flex-wrap gap-0.5">{orderTags(p.tags).map((t) => <FnChip key={t} tag={t} />)}</span> },
                { key: 'fn', label: 'Description', render: (p) => <span>{p.volt ? `${p.volt}. ` : ''}{p.fn}</span> },
              ]}
            />
            {board.notes.map((n) => <p key={n} className="shrink-0 text-xs text-slate-300">{n}</p>)}
            <ToolLinks tools={board.tools} />
          </>
        )}
      />
    );
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-2 font-mono backdrop-blur-sm" onKeyDown={onKeyDown}>
      <div ref={dialogRef} role="dialog" aria-modal="true" aria-label="Pinouts Reference" tabIndex={-1} className="h-[92vh] w-full max-w-7xl rounded-xl bg-cyber-dark outline-none">
        <ProductShell
          title="Pinouts Reference"
          subtitle="Boards, connectors, debug headers and wiring recipes"
          icon={recipe ? Cable : CircuitBoard}
          accent="cyan"
          surface="grid"
          brand="PIN-MAP"
          status={status}
          actions={actions}
          toolbar={toolbar}
          footer={(
            <>
              <span>Check the silkscreen and datasheet before wiring. Never put 5 V on a 3.3 V pin.</span>
              {message && <span role="status" className={message.error ? 'text-rose-300' : 'text-emerald-300'}>{message.text}</span>}
            </>
          )}
        >
          {picker}
          <div className="flex min-h-0 flex-1 flex-col gap-2 @md:flex-row">
            {rail}
            <div className="flex min-h-0 min-w-0 flex-1 flex-col gap-2">{main}</div>
          </div>
        </ProductShell>
      </div>
    </div>
  );
}
