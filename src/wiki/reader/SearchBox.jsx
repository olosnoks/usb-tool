import React, { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { CornerDownLeft, Search, X } from 'lucide-react';
import { tokenize } from '../../utils/toolSearch';
import { WIKI_ARTICLES } from '../wikiArticles';
import { highlightParts, searchWiki } from './wikiSearch';
import { NAV_GROUPS, categoryOf, shortTitle } from './wikiCatalog';
import { articleHref } from './wikiRouting';

export function Highlight({ text, tokens }) {
  return highlightParts(text, tokens).map((p, i) => (p.mark
    ? <mark key={i} className="rounded-sm bg-amber-400/30 text-amber-100">{p.text}</mark>
    : <React.Fragment key={i}>{p.text}</React.Fragment>));
}

/** Header search: results appear as you type, down to the section. `/` or Ctrl+K focuses it. */
export default function SearchBox({ query, onQuery, onOpen }) {
  const [open, setOpen] = useState(false);
  const [category, setCategory] = useState(null);
  const [cursor, setCursor] = useState(0);
  const input = useRef(null);
  const wrap = useRef(null);
  const deferred = useDeferredValue(query);
  const tokens = useMemo(() => tokenize(deferred), [deferred]);

  const all = useMemo(() => searchWiki(WIKI_ARTICLES, deferred, { categoryOf, limit: Infinity, perArticle: 3 }), [deferred]);
  const counts = useMemo(() => all.reduce((m, r) => m.set(categoryOf(r.article), (m.get(categoryOf(r.article)) || 0) + 1), new Map()), [all]);
  const results = (category && counts.has(category) ? all.filter((r) => categoryOf(r.article) === category) : all).slice(0, 25);
  // one flat list for the arrow keys: each article, then its sections
  const rows = results.flatMap(({ article, hits }) => [
    { key: article.id, article, slug: null, snippet: hits.find((h) => !h.slug)?.snippet || article.summary },
    ...hits.filter((h) => h.slug).map((h) => ({ key: `${article.id}#${h.slug}`, article, slug: h.slug, heading: h.heading, snippet: h.snippet })),
  ]);
  const showing = open && tokens.length > 0;

  useEffect(() => { setCursor(0); }, [deferred, category]);

  useEffect(() => {
    const onKey = (e) => {
      const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(e.target?.tagName) || e.target?.isContentEditable;
      if ((e.key === 'k' && (e.ctrlKey || e.metaKey)) || (e.key === '/' && !typing && !e.ctrlKey && !e.metaKey)) {
        e.preventDefault();
        input.current?.focus();
        input.current?.select();
        setOpen(true);
      }
    };
    const onDown = (e) => { if (wrap.current && !wrap.current.contains(e.target)) setOpen(false); };
    window.addEventListener('keydown', onKey);
    window.addEventListener('mousedown', onDown);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('mousedown', onDown);
    };
  }, []);

  useEffect(() => {
    if (showing) document.getElementById(`wiki-hit-${cursor}`)?.scrollIntoView({ block: 'nearest' });
  }, [cursor, showing]);

  const pick = (row, e) => {
    if (e && (e.ctrlKey || e.metaKey || e.shiftKey)) return;
    e?.preventDefault();
    setOpen(false);
    input.current?.blur();
    onOpen(row.article.id, row.slug);
  };

  const onKeyDown = (e) => {
    if (e.key === 'ArrowDown') { setOpen(true); setCursor((c) => Math.min(rows.length - 1, c + 1)); }
    else if (e.key === 'ArrowUp') setCursor((c) => Math.max(0, c - 1));
    else if (e.key === 'Enter' && showing && rows[cursor]) pick(rows[cursor]);
    else if (e.key === 'Escape') { if (query) onQuery(''); else input.current?.blur(); setOpen(false); }
    else return;
    e.preventDefault();
  };

  const chip = (id, label, n) => (
    <button
      key={id || 'all'}
      type="button"
      onClick={() => { setCategory(id); input.current?.focus(); }}
      aria-pressed={category === id}
      className={`rounded border px-1.5 py-0.5 text-xs ${category === id ? 'border-amber-500/60 bg-amber-500/20 text-amber-200' : 'border-slate-700 text-slate-300 hover:border-slate-500'}`}
    >
      {label} <span className="font-mono">{n}</span>
    </button>
  );

  return (
    <div ref={wrap} className="min-w-0 flex-1 @md:relative @md:max-w-xl">
      <Search className="pointer-events-none absolute ml-2.5 mt-2.5 h-4 w-4 text-slate-400" />
      <input
        ref={input}
        type="text"
        role="combobox"
        aria-expanded={showing}
        aria-controls="wiki-search-results"
        aria-activedescendant={showing && rows.length ? `wiki-hit-${cursor}` : undefined}
        aria-label="Search the documentation"
        placeholder="Search headings and text…   /"
        value={query}
        onChange={(e) => { onQuery(e.target.value); setOpen(true); }}
        onFocus={() => setOpen(true)}
        onKeyDown={onKeyDown}
        className="h-9 w-full rounded-md border border-slate-700 bg-slate-900 pl-8 pr-8 text-[13px] text-slate-100 placeholder:text-slate-400 focus:border-amber-400 focus:outline-none"
      />
      {query && (
        <button type="button" onClick={() => { onQuery(''); input.current?.focus(); }} aria-label="Clear search" className="-ml-7 rounded p-1 align-middle text-slate-400 hover:text-slate-100">
          <X className="h-3.5 w-3.5" />
        </button>
      )}
      {showing && (
        <div className="absolute inset-x-2 top-full z-50 flex max-h-[75vh] flex-col overflow-hidden rounded-md border border-slate-700 bg-slate-900 shadow-2xl @md:inset-x-0 @md:mt-1 @lg:-right-48">
          <div className="flex flex-wrap items-center gap-1 border-b border-slate-800 px-2.5 py-1.5">
            {chip(null, 'All', all.length)}
            {NAV_GROUPS.filter((g) => counts.has(g.id)).map((g) => chip(g.id, g.name, counts.get(g.id)))}
          </div>
          <ul id="wiki-search-results" role="listbox" aria-label="Search results" className="min-h-0 flex-1 overflow-y-auto overscroll-contain py-1">
            {rows.map((row, i) => (
              <li key={row.key} id={`wiki-hit-${i}`} role="option" aria-selected={i === cursor}>
                <a
                  href={articleHref(row.article.id, row.slug)}
                  onClick={(e) => pick(row, e)}
                  onMouseMove={() => setCursor(i)}
                  className={`block border-l-2 py-1 pr-3 ${row.slug ? 'pl-7' : 'mt-1 pl-3'} ${i === cursor ? 'border-amber-400 bg-slate-800' : 'border-transparent'}`}
                >
                  <span className={`block truncate text-[13px] ${row.slug ? 'text-amber-200' : 'font-bold text-slate-50'}`}>
                    {row.slug ? <>§ <Highlight text={row.heading} tokens={tokens} /></> : <Highlight text={shortTitle(row.article)} tokens={tokens} />}
                  </span>
                  <span className="block truncate text-xs text-slate-300"><Highlight text={row.snippet} tokens={tokens} /></span>
                </a>
              </li>
            ))}
            {!rows.length && <li className="px-3 py-6 text-center text-[13px] text-slate-300">Nothing matches “{deferred}”. Try fewer words, or a tool name, chip or protocol.</li>}
          </ul>
          <div className="flex items-center gap-3 border-t border-slate-800 px-3 py-1 text-xs text-slate-400">
            <span>↑↓ select</span><span className="flex items-center gap-1"><CornerDownLeft className="h-3 w-3" /> open</span><span>Esc clear</span>
          </div>
        </div>
      )}
    </div>
  );
}
