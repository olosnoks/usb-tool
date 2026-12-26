import React, { useState } from 'react';
import { ChevronDown, ChevronRight, Search, Star, Trash2 } from 'lucide-react';

const tabClass = (on) =>
  `flex-1 border-b-2 px-2 py-1.5 text-xs font-bold uppercase tracking-wide ${
    on ? 'border-amber-400 text-amber-300' : 'border-transparent text-slate-300 hover:text-slate-50'
  }`;

function OpRow({ op, favourite, onAdd, onToggleFavourite }) {
  return (
    <li className="group flex items-center gap-1 pr-1 hover:bg-amber-500/10">
      <button
        type="button"
        onClick={() => onAdd(op.name)}
        title={op.description}
        className="min-w-0 flex-1 truncate py-1 pl-6 text-left text-xs text-slate-200 group-hover:text-amber-200"
      >
        {op.name}
      </button>
      <button
        type="button"
        onClick={() => onToggleFavourite(op.name)}
        aria-pressed={favourite}
        aria-label={`${favourite ? 'Remove from' : 'Add to'} favourites: ${op.name}`}
        title={favourite ? 'Remove from favourites' : 'Add to favourites'}
        className={`shrink-0 p-1 ${favourite ? 'text-amber-300' : 'text-slate-400 opacity-60 hover:opacity-100'}`}
      >
        <Star className={`h-3 w-3 ${favourite ? 'fill-current' : ''}`} />
      </button>
    </li>
  );
}

function Group({ label, ops, open, onToggle, favourites, onAdd, onToggleFavourite }) {
  return (
    <div className="border-b border-slate-800">
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        className="flex w-full items-center gap-1.5 px-2 py-1.5 text-left text-xs font-bold text-slate-100 hover:bg-slate-800"
      >
        {open ? <ChevronDown className="h-3.5 w-3.5 text-amber-300" /> : <ChevronRight className="h-3.5 w-3.5 text-slate-400" />}
        <span className="min-w-0 flex-1 truncate">{label}</span>
        <span className="tabular-nums text-slate-300">{ops.length}</span>
      </button>
      {open && (
        <ul className="pb-1">
          {ops.map((op) => (
            <OpRow
              key={op.id}
              op={op}
              favourite={favourites.includes(op.name)}
              onAdd={onAdd}
              onToggleFavourite={onToggleFavourite}
            />
          ))}
        </ul>
      )}
    </div>
  );
}

/** Operations rail: search, favourites and collapsible categories, or the bake history. */
export default function CyberChefOps({
  ops, categories, search, onSearch, favourites, onToggleFavourite, onAdd,
  history, onRestore, onClearHistory
}) {
  const [view, setView] = useState('operations');
  const [open, setOpen] = useState(() => new Set(['Favourites']));
  const toggle = (name) =>
    setOpen((prev) => {
      const next = new Set(prev);
      if (next.has(name)) next.delete(name);
      else next.add(name);
      return next;
    });

  const q = search.trim().toLowerCase();
  const matches = q
    ? ops
        .filter((op) =>
          [op.name, op.id, op.description, op.module, ...(op.keywords || [])].some((t) => t && t.toLowerCase().includes(q)))
        // Name matches first, so typing "sha" lists the SHA operations at the top.
        .sort((a, b) => Number(b.name.toLowerCase().includes(q)) - Number(a.name.toLowerCase().includes(q)))
    : null;
  const byName = new Map(ops.map((op) => [op.name, op]));
  const favouriteOps = favourites.map((name) => byName.get(name)).filter(Boolean);
  const rowProps = { favourites, onAdd, onToggleFavourite };

  return (
    <section aria-label="Operations" className="flex max-h-72 min-h-0 min-w-0 shrink-0 flex-col @md:max-h-none @md:w-56">
      <div className="flex shrink-0 border-b border-slate-800 bg-slate-900/70">
        <button type="button" className={tabClass(view === 'operations')} onClick={() => setView('operations')}>
          Operations
        </button>
        <button type="button" className={tabClass(view === 'history')} onClick={() => setView('history')}>
          History ({history.length})
        </button>
      </div>

      {view === 'operations' ? (
        <>
          <div className="relative shrink-0 border-b border-slate-800 p-2">
            <Search className="absolute left-4 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={search}
              onChange={(e) => onSearch(e.target.value)}
              placeholder={`Search ${ops.length} ops...`}
              aria-label="Search operations"
              className="w-full rounded-md border border-slate-700 bg-slate-950 py-1 pl-7 pr-2 text-xs text-slate-100 placeholder:text-slate-400 focus:border-amber-400 focus:outline-none"
            />
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto">
            {matches ? (
              matches.length === 0 ? (
                <p className="p-4 text-center text-xs text-slate-300">No matching operations.</p>
              ) : (
                <ul className="py-1">
                  {matches.map((op) => (
                    <OpRow key={op.id} op={op} favourite={favourites.includes(op.name)} onAdd={onAdd} onToggleFavourite={onToggleFavourite} />
                  ))}
                </ul>
              )
            ) : (
              <>
                <Group label="Favourites" ops={favouriteOps} open={open.has('Favourites')} onToggle={() => toggle('Favourites')} {...rowProps} />
                {categories.map((cat) => (
                  <Group
                    key={cat}
                    label={cat}
                    ops={ops.filter((op) => op.module === cat)}
                    open={open.has(cat)}
                    onToggle={() => toggle(cat)}
                    {...rowProps}
                  />
                ))}
              </>
            )}
          </div>
        </>
      ) : (
        <div className="min-h-0 flex-1 overflow-y-auto">
          {history.length === 0 ? (
            <p className="p-4 text-center text-xs leading-relaxed text-slate-300">
              No bakes recorded yet. Each bake is listed here (the last 20); click one to restore it.
            </p>
          ) : (
            <>
              <button type="button" onClick={onClearHistory} className="flex w-full items-center justify-end gap-1 px-2 py-1 text-xs text-rose-300 hover:bg-rose-500/10">
                <Trash2 className="h-3 w-3" /> Clear history
              </button>
              <ul>
                {history.map((snap) => (
                  <li key={snap.id} className="border-t border-slate-800">
                    <button type="button" onClick={() => onRestore(snap)} title="Restore this snapshot" className="block w-full px-2 py-1.5 text-left hover:bg-amber-500/10">
                      <span className="flex justify-between text-xs text-slate-300">
                        <span>{new Date(snap.timestamp).toLocaleTimeString()}</span>
                        <span>{snap.durationMs} ms</span>
                      </span>
                      <span className="block truncate text-xs font-bold text-slate-100">{snap.recipeSummary}</span>
                      <span className="block truncate text-xs text-slate-300">{snap.inputPreview || '(empty input)'}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
      )}
    </section>
  );
}
