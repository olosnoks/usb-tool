import React, { useEffect, useRef, useState } from 'react';
import {
  Activity, AlertTriangle, BookOpen, ChevronRight, ChevronsDownUp, ChevronsUpDown, Cpu, Keyboard, Radio, ShieldAlert, Terminal, Wrench,
} from 'lucide-react';
import { NAV_GROUPS, categoryOf, shortTitle } from './wikiCatalog';
import { articleHref } from './wikiRouting';

const ICONS = { BookOpen, Terminal, Activity, Radio, Keyboard, Cpu, Wrench, AlertTriangle, ShieldAlert };

/** Category tree. The open article's category is expanded; the rest on demand. */
export default function WikiNav({ activeArticle, onSelect }) {
  const activeCategory = activeArticle ? categoryOf(activeArticle) : null;
  const [open, setOpen] = useState(() => new Set([activeCategory]));
  const box = useRef(null);

  useEffect(() => {
    setOpen((prev) => (prev.has(activeCategory) ? prev : new Set([...prev, activeCategory])));
  }, [activeCategory, activeArticle?.id]);

  // keep the current page in view without moving the document
  useEffect(() => {
    const list = box.current;
    const link = list?.querySelector('[aria-current="page"]');
    if (!link) return;
    const top = link.offsetTop - list.offsetTop;
    if (top < list.scrollTop || top > list.scrollTop + list.clientHeight - 40) list.scrollTop = top - list.clientHeight / 3;
  }, [activeArticle?.id]);

  const toggle = (id) => setOpen((prev) => {
    const next = new Set(prev);
    if (!next.delete(id)) next.add(id);
    return next;
  });
  const allOpen = NAV_GROUPS.every((g) => open.has(g.id));
  const total = NAV_GROUPS.reduce((n, g) => n + g.articles.length, 0);

  return (
    <nav aria-label="Documentation" className="flex min-h-0 flex-1 flex-col">
      <div className="flex items-center justify-between border-b border-slate-800 py-1.5 pl-4 pr-2">
        <span className="text-xs font-bold uppercase tracking-wider text-slate-300">{total} articles</span>
        <button
          type="button"
          onClick={() => setOpen(new Set(allOpen ? [activeCategory] : NAV_GROUPS.map((g) => g.id)))}
          className="flex items-center gap-1 rounded px-1.5 py-1 text-xs text-slate-300 hover:bg-slate-800 hover:text-amber-200"
        >
          {allOpen ? <ChevronsDownUp className="h-3.5 w-3.5" /> : <ChevronsUpDown className="h-3.5 w-3.5" />}
          {allOpen ? 'Collapse all' : 'Expand all'}
        </button>
      </div>
      <div ref={box} className="relative min-h-0 flex-1 overflow-y-auto overscroll-contain py-1">
        {NAV_GROUPS.map((group) => {
          const Icon = ICONS[group.icon] || BookOpen;
          const expanded = open.has(group.id);
          return (
            <div key={group.id}>
              <button
                type="button"
                onClick={() => toggle(group.id)}
                aria-expanded={expanded}
                title={group.desc}
                className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-[13px] font-bold text-slate-100 hover:bg-slate-900"
              >
                <ChevronRight className={`h-3.5 w-3.5 shrink-0 text-slate-400 transition-transform ${expanded ? 'rotate-90' : ''}`} />
                <Icon className="h-3.5 w-3.5 shrink-0 text-amber-400" />
                <span className="min-w-0 flex-1 truncate">{group.name}</span>
                <span className="rounded bg-slate-800 px-1.5 font-mono text-xs font-normal text-slate-300">{group.articles.length}</span>
              </button>
              {expanded && (
                <ul className="mb-1 ml-[1.15rem] border-l border-slate-800">
                  {group.articles.map((a) => {
                    const current = a.id === activeArticle?.id;
                    return (
                      <li key={a.id}>
                        <a
                          href={articleHref(a.id)}
                          onClick={(e) => onSelect(e, a.id)}
                          aria-current={current ? 'page' : undefined}
                          title={a.title}
                          className={`-ml-px block border-l-2 py-1 pl-3.5 pr-2 text-[13px] leading-5 ${current
                            ? 'border-amber-400 bg-amber-500/15 font-semibold text-amber-200'
                            : 'border-transparent text-slate-300 hover:border-slate-600 hover:bg-slate-900 hover:text-slate-50'}`}
                        >
                          {shortTitle(a)}
                        </a>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          );
        })}
      </div>
    </nav>
  );
}
