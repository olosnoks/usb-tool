import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, Clock, ExternalLink, Github, Image as ImageIcon, List, Menu, Printer, X } from 'lucide-react';
import { WIKI_ARTICLES } from './wikiArticles';
import skonLogo from '../assets/skon-logo.svg';
import MarkdownView, { renderInline } from './reader/MarkdownView';
import Lightbox from './reader/Lightbox';
import SearchBox from './reader/SearchBox';
import Toc, { useScrollSpy } from './reader/Toc';
import WikiNav from './reader/WikiNav';
import { NAV_GROUPS, ORDERED_ARTICLES, categoryOf, relatedArticles, shortTitle } from './reader/wikiCatalog';
import { parseMarkdown } from './reader/wikiMarkdown';
import { articleHref, readWikiLocation, resolveArticleForTool } from './reader/wikiRouting';
import './reader/wiki.css';

export { TOOL_TO_ARTICLE_MAP, resolveArticleForTool } from './reader/wikiRouting';

const plainClick = (e) => !(e.ctrlKey || e.metaKey || e.shiftKey || e.altKey || e.button > 0);

const HEADER_BUTTON = 'flex h-9 shrink-0 items-center gap-1.5 rounded-md px-2 text-[13px] text-slate-200 hover:bg-slate-800 hover:text-amber-200';

/** Put a heading on screen, opening any disclosure around it. */
function revealHeading(slug) {
  const el = slug && document.getElementById(slug);
  if (!el) return false;
  for (let p = el.parentElement; p; p = p.parentElement) if (p.tagName === 'DETAILS') p.open = true;
  el.scrollIntoView();
  return true;
}

function PageLink({ article, dir, onSelect }) {
  if (!article) return <span />;
  const next = dir === 'Next';
  return (
    <a
      href={articleHref(article.id)}
      onClick={(e) => onSelect(e, article.id)}
      className={`group flex min-w-0 flex-col rounded-md border border-slate-800 px-3 py-2 hover:border-amber-500/60 hover:bg-slate-900 ${next ? 'items-end text-right' : ''}`}
    >
      <span className="flex items-center gap-1 text-xs uppercase tracking-wider text-slate-400">
        {!next && <ArrowLeft className="h-3 w-3" />}{dir}{next && <ArrowRight className="h-3 w-3" />}
      </span>
      <span className="max-w-full truncate text-[13px] font-semibold text-slate-100 group-hover:text-amber-200">{shortTitle(article)}</span>
    </a>
  );
}

export default function WikiApp() {
  const [route, setRoute] = useState(() => {
    const { target, slug } = readWikiLocation();
    // `jump` counts navigations, so the same link scrolls again
    return { id: resolveArticleForTool(target).id, slug, jump: 0 };
  });
  const [query, setQuery] = useState('');
  const [figure, setFigure] = useState(null);
  const [drawer, setDrawer] = useState(false);
  const firstRender = useRef(true);

  const article = WIKI_ARTICLES.find((a) => a.id === route.id) || WIKI_ARTICLES[0];
  const doc = parseMarkdown(article.content);
  const group = NAV_GROUPS.find((g) => g.id === categoryOf(article));
  const at = ORDERED_ARTICLES.findIndex((a) => a.id === article.id);
  const previous = ORDERED_ARTICLES[at - 1];
  const next = ORDERED_ARTICLES[at + 1];
  const related = relatedArticles(article, [previous?.id, next?.id].filter(Boolean));
  const activeSlug = useScrollSpy(doc.toc.map((h) => h.slug), article.id);
  const toolHref = article.toolId ? `../?tool=${article.toolId}` : '../';

  const go = useCallback((id, slug = null) => {
    try {
      window.history.pushState(null, '', new URL(articleHref(id, slug), window.location.href));
    } catch { /* file:// or a sandboxed frame: the page still changes */ }
    setFigure(null);
    setDrawer(false);
    setRoute((r) => ({ id, slug, jump: r.jump + 1 }));
  }, []);

  const select = useCallback((e, id, slug) => {
    if (!plainClick(e)) return;
    e.preventDefault();
    go(id, slug);
  }, [go]);

  // links written inside articles: ?article=, ?tool=, #heading
  const navigate = useCallback((e, href) => {
    if (href.startsWith('#')) return select(e, article.id, href.slice(1));
    const url = new URL(href, 'http://wiki.invalid/');
    const target = url.searchParams.get('article') || url.searchParams.get('tool');
    return select(e, resolveArticleForTool(target).id, url.hash.slice(1) || null);
  }, [article.id, select]);

  const pickHeading = useCallback((e, slug) => select(e, article.id, slug), [article.id, select]);
  const copyHeading = useCallback((e, slug) => {
    if (!plainClick(e)) return;
    select(e, article.id, slug);
    try {
      navigator.clipboard?.writeText(new URL(articleHref(article.id, slug), window.location.href).href)?.catch(() => {});
    } catch { /* clipboard blocked: the address bar has the link */ }
  }, [article.id, select]);
  const hrefFor = useCallback((slug) => articleHref(article.id, slug), [article.id]);

  useEffect(() => {
    const sync = () => {
      const { target, slug } = readWikiLocation();
      setFigure(null);
      setRoute((r) => ({ id: resolveArticleForTool(target).id, slug, jump: r.jump + 1 }));
    };
    window.addEventListener('popstate', sync);
    window.addEventListener('hashchange', sync);
    return () => {
      window.removeEventListener('popstate', sync);
      window.removeEventListener('hashchange', sync);
    };
  }, []);

  useEffect(() => {
    document.title = `${shortTitle(article)} · Skon's USB Tool Docs`;
    const first = firstRender.current;
    firstRender.current = false;
    if (!revealHeading(route.slug)) {
      if (!first) window.scrollTo(0, 0);
      return undefined;
    }
    // web fonts and late images can still move the heading: settle once more
    const again = setTimeout(() => revealHeading(route.slug), 400);
    return () => clearTimeout(again);
  }, [route.jump, article]); // eslint-disable-line react-hooks/exhaustive-deps

  // Paper has no scrolling: load every figure and open every disclosure first.
  useEffect(() => {
    let opened = [];
    const before = () => {
      document.querySelectorAll('[data-wiki-article] img').forEach((img) => { img.loading = 'eager'; });
      opened = [...document.querySelectorAll('[data-wiki-article] details:not([open])')];
      opened.forEach((d) => { d.open = true; });
    };
    const after = () => { opened.forEach((d) => { d.open = false; }); opened = []; };
    window.addEventListener('beforeprint', before);
    window.addEventListener('afterprint', after);
    return () => {
      window.removeEventListener('beforeprint', before);
      window.removeEventListener('afterprint', after);
    };
  }, []);

  const print = async () => {
    const images = [...document.querySelectorAll('[data-wiki-article] img')];
    images.forEach((img) => { img.loading = 'eager'; });
    await Promise.all(images.map((img) => img.decode?.().catch(() => {})));
    window.print();
  };

  useEffect(() => {
    if (!drawer) return undefined;
    const onKey = (e) => { if (e.key === 'Escape') setDrawer(false); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [drawer]);

  return (
    <div data-wiki className="min-h-screen bg-slate-950 font-sans text-slate-200 antialiased selection:bg-amber-400/30">
      <div className="@container">
        <header className="wiki-noprint sticky top-0 z-40 flex h-14 items-center gap-2 border-b border-slate-800 bg-slate-950/95 px-2 backdrop-blur @md:gap-3 @md:px-4">
          <button type="button" onClick={() => setDrawer(true)} className={`${HEADER_BUTTON} @lg:hidden`} aria-label="Open navigation" aria-expanded={drawer}>
            <Menu className="h-5 w-5" />
          </button>
          <a href={articleHref('workspace')} onClick={(e) => select(e, 'workspace')} className="flex shrink-0 items-center gap-2 @lg:w-64" title="Wiki home">
            <img src={skonLogo} alt="Skon" className="h-6 w-auto select-none" draggable="false" />
            <span className="hidden text-[15px] font-bold tracking-tight text-slate-50 @sm:inline">USB Tool</span>
            <span className="hidden rounded border border-amber-500/40 bg-amber-500/15 px-1.5 text-xs font-bold uppercase tracking-wider text-amber-300 @md:inline">Docs</span>
          </a>
          <SearchBox query={query} onQuery={setQuery} onOpen={go} />
          <div className="ml-auto flex shrink-0 items-center gap-1">
            <button type="button" onClick={print} className={`${HEADER_BUTTON} hidden @md:flex`} title="Print this article or save it as PDF">
              <Printer className="h-4 w-4" /><span className="hidden @xl:inline">Print</span>
            </button>
            <a href="https://github.com/olosnoks/usb-tool" target="_blank" rel="noopener noreferrer" className={`${HEADER_BUTTON} hidden @md:flex`} aria-label="GitHub">
              <Github className="h-4 w-4" />
            </a>
            <a href={toolHref} className={HEADER_BUTTON} title="Return to Skon's USB Tool">
              <ArrowLeft className="h-4 w-4" /><span className="hidden @lg:inline">Back to Web Tool</span>
            </a>
          </div>
        </header>

        <div className="flex items-start">
          <aside className="wiki-noprint sticky top-14 hidden h-[calc(100vh-3.5rem)] w-72 shrink-0 flex-col border-r border-slate-800 @lg:flex">
            <WikiNav activeArticle={article} onSelect={select} />
          </aside>

          <main className="min-w-0 flex-1 px-4 pb-16 pt-4 @md:px-8">
            <article data-wiki-article key={article.id} className="mx-auto max-w-[47rem] break-words text-[15px]">
              <nav aria-label="Breadcrumb" className="wiki-noprint flex min-w-0 items-center gap-1.5 text-xs text-slate-400">
                <span>Docs</span><span>/</span><span className="shrink-0">{group?.name}</span><span>/</span>
                <span className="truncate text-slate-200">{shortTitle(article)}</span>
              </nav>

              <h1 id={doc.title?.slug} className="mt-2 scroll-mt-20 text-[1.75rem] font-bold leading-tight tracking-tight text-slate-50">
                {doc.title ? renderInline(doc.title.raw) : article.title}
              </h1>
              {article.summary && <p className="mt-2 text-base leading-7 text-slate-300">{article.summary}</p>}

              <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-slate-800 pb-3 text-xs text-slate-300">
                {article.toolId && (
                  <a
                    href={toolHref}
                    title={`Launch ${article.title} directly in Skon's USB Tool`}
                    className="wiki-noprint flex items-center gap-1.5 rounded-md bg-amber-400 px-3 py-1.5 text-[13px] font-bold text-slate-950 hover:bg-amber-300"
                  >
                    Launch in USB Tool <ExternalLink className="h-3.5 w-3.5" />
                  </a>
                )}
                <span className="flex items-center gap-1"><Clock className="h-3.5 w-3.5 text-slate-400" />{article.readTime}</span>
                {doc.figures.length > 0 && <span className="flex items-center gap-1"><ImageIcon className="h-3.5 w-3.5 text-slate-400" />{doc.figures.length} figures</span>}
                <span className="wiki-noprint flex flex-wrap gap-1">
                  {(article.tags || []).map((tag) => (
                    <button
                      key={tag}
                      type="button"
                      onClick={(e) => { setQuery(tag); e.currentTarget.ownerDocument.querySelector('[role="combobox"]')?.focus(); }}
                      className="rounded border border-slate-800 px-1.5 py-px text-xs text-slate-300 hover:border-amber-500/60 hover:text-amber-200"
                    >
                      #{tag}
                    </button>
                  ))}
                </span>
              </div>

              {doc.toc.length > 1 && (
                <details className="wiki-noprint mt-3 rounded-md border border-slate-800 bg-slate-900/50 @[1200px]:hidden">
                  <summary className="flex cursor-pointer select-none items-center gap-2 px-3 py-2 text-[13px] font-semibold text-slate-100">
                    <List className="h-4 w-4 text-amber-400" /> On this page ({doc.toc.length})
                  </summary>
                  <Toc toc={doc.toc} active={activeSlug} hrefFor={hrefFor} onPick={pickHeading} className="mx-3 mb-2" />
                </details>
              )}

              <MarkdownView blocks={doc.blocks} onZoom={setFigure} onNavigate={navigate} onAnchor={copyHeading} anchorHref={hrefFor} />

              <div className="wiki-noprint">
                {related.length > 0 && (
                  <section className="mt-10 border-t border-slate-800 pt-3">
                    <h2 className="text-xs font-bold uppercase tracking-wider text-slate-300">Related</h2>
                    <ul className="mt-1">
                      {related.map((a) => (
                        <li key={a.id} className="truncate text-[13px] leading-6">
                          <a href={articleHref(a.id)} onClick={(e) => select(e, a.id)} className="font-semibold text-amber-300 hover:underline">{shortTitle(a)}</a>
                          <span className="ml-2 text-slate-400">{a.summary}</span>
                        </li>
                      ))}
                    </ul>
                  </section>
                )}
                <nav aria-label="Previous and next article" className="mt-6 grid grid-cols-2 gap-3">
                  <PageLink article={previous} dir="Previous" onSelect={select} />
                  <PageLink article={next} dir="Next" onSelect={select} />
                </nav>
              </div>
            </article>
            <footer className="wiki-noprint mx-auto mt-8 max-w-[47rem] border-t border-slate-800 pt-3 text-xs text-slate-400">
              Skon&apos;s USB Tool documentation · {WIKI_ARTICLES.length} articles
            </footer>
          </main>

          <aside className="wiki-noprint sticky top-14 hidden max-h-[calc(100vh-3.5rem)] w-64 shrink-0 flex-col py-4 pr-3 @[1200px]:flex">
            {doc.toc.length > 0 && (
              <>
                <div className="mb-1.5 text-xs font-bold uppercase tracking-wider text-slate-300">On this page</div>
                <Toc toc={doc.toc} active={activeSlug} hrefFor={hrefFor} onPick={pickHeading} className="min-h-0 overflow-y-auto overscroll-contain" />
              </>
            )}
          </aside>
        </div>
      </div>

      {drawer && (
        <div className="wiki-noprint fixed inset-0 z-50 flex">
          <div className="flex w-[min(20rem,85vw)] flex-col border-r border-slate-700 bg-slate-950">
            <div className="flex h-14 shrink-0 items-center justify-between border-b border-slate-800 px-4">
              <span className="text-sm font-bold text-slate-50">Documentation</span>
              <button type="button" autoFocus onClick={() => setDrawer(false)} className={HEADER_BUTTON} aria-label="Close navigation"><X className="h-5 w-5" /></button>
            </div>
            <WikiNav activeArticle={article} onSelect={select} />
          </div>
          <button type="button" tabIndex={-1} aria-label="Close navigation" onClick={() => setDrawer(false)} className="flex-1 bg-slate-950/70" />
        </div>
      )}

      {figure !== null && <Lightbox figures={doc.figures} index={figure} onIndex={setFigure} onClose={() => setFigure(null)} />}
    </div>
  );
}
