import React, { useState } from 'react';
import { AlertTriangle, Check, ChevronRight, Copy, Info, Link2, ZoomIn } from 'lucide-react';

const TOKEN = /(``[^`]+(?:`[^`]+)*``|`[^`]+`|\*\*(?:`[^`]*`|[^*`]|\*(?!\*))+?\*\*|!?\[(?:`[^`]*`|[^\]`])+\]\((?:[^()\s]|\([^()\s]*\))+\)|<kbd>.*?<\/kbd>|<br\s*\/?>|(?<![\w*\\])\*(?![\s*])(?:`[^`]*`|[^*`])+?(?<!\s)\*(?![\w*]))/;

// The articles write a few values as TeX; show the symbols, not the markup.
const tex = (s) => s.replace(/\$([^$\n]*\\[a-z%]+[^$\n]*)\$/g, (_, m) => m.replace(/\\approx/g, '≈').replace(/\\times/g, '×').replace(/\\le/g, '≤').replace(/\\ge/g, '≥').replace(/\\/g, ''));

const INTERNAL = /^(\?(article|tool)=|#)/;

/** Inline markup of one line. A plain string comes back unchanged. */
export function renderInline(text, onNavigate) {
  if (!text) return text;
  const parts = String(text).split(TOKEN);
  if (parts.length === 1) return tex(parts[0]);
  return parts.map((part, i) => {
    if (i % 2 === 0) return part ? tex(part) : null;
    if (part.startsWith('`')) {
      const ticks = part.startsWith('``') ? 2 : 1;
      return <code key={i} className="wiki-code rounded border border-slate-700/70 bg-slate-800/70 px-1 py-px font-mono text-[0.86em] text-amber-200 break-words">{part.slice(ticks, -ticks)}</code>;
    }
    if (part.startsWith('**')) return <strong key={i} className="font-semibold text-slate-50">{renderInline(part.slice(2, -2), onNavigate)}</strong>;
    if (part.startsWith('*')) return <em key={i} className="italic text-slate-100">{renderInline(part.slice(1, -1), onNavigate)}</em>;
    if (part.startsWith('<br')) return <br key={i} />;
    if (part.startsWith('<kbd>')) return <kbd key={i} className="rounded border border-b-2 border-slate-600 bg-slate-800 px-1.5 font-mono text-xs text-slate-100">{part.slice(5, -6)}</kbd>;
    const m = part.match(/^(!?)\[(.*)\]\(([^\s]+)\)$/);
    if (!m) return part;
    const [, bang, label, href] = m;
    if (bang) return <img key={i} src={href} alt={label} loading="lazy" className="inline-block max-h-6 align-text-bottom" />;
    const internal = INTERNAL.test(href);
    const sameTab = internal || href.startsWith('../') || href.startsWith('./');
    return (
      <a
        key={i}
        href={href}
        {...(sameTab ? {} : { target: '_blank', rel: 'noopener noreferrer' })}
        onClick={internal && onNavigate ? (e) => onNavigate(e, href) : undefined}
        className="text-amber-300 underline decoration-amber-500/40 underline-offset-2 hover:text-amber-200 hover:decoration-amber-300"
      >
        {renderInline(label, onNavigate)}
      </a>
    );
  });
}

function CodeBlock({ lang, text }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch { /* clipboard blocked: the text stays selectable */ }
  };
  return (
    <div className="my-3 overflow-hidden rounded-md border border-slate-800 bg-slate-950">
      <div className="flex items-center justify-between border-b border-slate-800 bg-slate-900 py-1 pl-3 pr-1 text-xs text-slate-400">
        <span className="font-mono uppercase tracking-wider">{lang || 'text'}</span>
        <button type="button" onClick={copy} className="wiki-noprint flex items-center gap-1 rounded px-2 py-0.5 text-slate-300 hover:bg-slate-800 hover:text-amber-200">
          {copied ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
          {copied ? 'Copied' : 'Copy'}
        </button>
      </div>
      <pre className="overflow-x-auto px-3 py-2.5 font-mono text-xs leading-relaxed text-slate-100"><code>{text}</code></pre>
    </div>
  );
}

function Figure({ block, onZoom }) {
  const narrow = /narrow/.test(block.src);
  return (
    <figure className={`my-4 break-inside-avoid ${block.inStep ? '@md:ml-9' : ''}`}>
      <button
        type="button"
        onClick={onZoom ? () => onZoom(block.index) : undefined}
        aria-label={`Zoom: ${block.caption || 'figure'}`}
        className={`group relative mx-auto block max-w-full cursor-zoom-in overflow-hidden rounded-md border border-slate-700 bg-slate-900 hover:border-amber-500/70 ${narrow ? 'w-fit' : 'w-full'}`}
      >
        {/* width and height reserve the space, so a heading link lands where it should */}
        <img src={block.src} alt={block.caption} loading="lazy" decoding="async" width={narrow ? 420 : 1280} height={narrow ? 900 : 800} className={`block h-auto max-w-full ${narrow ? '' : 'w-full'}`} />
        <span className="wiki-noprint absolute right-2 top-2 rounded bg-slate-950/90 p-1.5 text-amber-300 opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100">
          <ZoomIn className="h-4 w-4" />
        </span>
      </button>
      {block.caption && <figcaption className="mt-1.5 text-center text-xs text-slate-400">{block.caption}</figcaption>}
    </figure>
  );
}

const CALLOUTS = {
  note: { label: 'Note', Icon: Info, box: 'border-sky-500 bg-sky-500/10', head: 'text-sky-300' },
  warning: { label: 'Warning', Icon: AlertTriangle, box: 'border-rose-500 bg-rose-500/10', head: 'text-rose-300' },
};

const HEADINGS = {
  1: 'text-2xl font-bold text-slate-50 mt-8 mb-3',
  2: 'text-xl font-bold text-slate-50',
  3: 'text-base font-semibold text-amber-200',
  4: 'text-sm font-semibold uppercase tracking-wide text-slate-200',
};
const HEADING_WRAP = {
  1: '',
  2: 'mt-9 mb-3 border-b border-slate-800 pb-1.5',
  3: 'mt-6 mb-2',
  4: 'mt-4 mb-1.5',
};

/** Block tree from `parseMarkdown` → elements. `onNavigate(event, href)` takes in-wiki links. */
export default function MarkdownView({ blocks, onZoom, onNavigate, onAnchor, anchorHref }) {
  const inline = (t) => renderInline(t, onNavigate);
  const view = (list) => list.map((b, i) => <React.Fragment key={i}>{block(b)}</React.Fragment>);

  const block = (b) => {
    switch (b.type) {
      case 'heading': {
        const Tag = `h${b.level}`;
        return (
          <div className={`group flex items-baseline gap-2 ${HEADING_WRAP[b.level]}`}>
            <Tag id={b.slug} className={`scroll-mt-20 ${HEADINGS[b.level]}`}>{inline(b.raw)}</Tag>
            <a
              href={anchorHref ? anchorHref(b.slug) : `#${b.slug}`}
              onClick={onAnchor ? (e) => onAnchor(e, b.slug) : undefined}
              aria-label={`Link to section: ${b.text}`}
              title="Copy link to this section"
              className="wiki-noprint self-center rounded p-0.5 text-slate-400 opacity-0 hover:text-amber-300 focus-visible:opacity-100 group-hover:opacity-100"
            >
              <Link2 className="h-4 w-4" />
            </a>
          </div>
        );
      }
      case 'p':
        return <p className="my-2.5 leading-7 text-slate-200">{inline(b.text)}</p>;
      case 'figure':
        return <Figure block={b} onZoom={onZoom} />;
      case 'code':
        return <CodeBlock lang={b.lang} text={b.text} />;
      case 'ul':
        return (
          <ul className="my-2.5 list-disc space-y-1 pl-5 marker:text-amber-500">
            {b.items.map((it, i) => <li key={i} className="pl-0.5 leading-7 text-slate-200">{inline(it.text)}{view(it.blocks)}</li>)}
          </ul>
        );
      case 'ol':
        return (
          <ol className="my-3 space-y-2.5">
            {b.items.map((it, i) => (
              <li key={i} value={it.n} className="flex gap-3 leading-7 text-slate-200">
                <span aria-hidden="true" className="wiki-step mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-amber-500/50 bg-amber-500/15 font-mono text-xs font-bold text-amber-200">{it.n}</span>
                <div className="min-w-0 flex-1"><span className="sr-only">Step {it.n}. </span>{inline(it.text)}{view(it.blocks)}</div>
              </li>
            ))}
          </ol>
        );
      case 'table':
        return (
          <div className="my-3 overflow-x-auto rounded-md border border-slate-800">
            <table className="w-full border-collapse text-left text-[13px]">
              <thead className="bg-slate-900">
                <tr>{b.header.map((c, i) => <th key={i} scope="col" className="border-b border-slate-700 px-3 py-1.5 text-xs font-semibold uppercase tracking-wide text-amber-300">{inline(c)}</th>)}</tr>
              </thead>
              <tbody className="divide-y divide-slate-800/80">
                {b.rows.map((row, r) => (
                  <tr key={r} className="even:bg-slate-900/40 hover:bg-slate-800/50">
                    {row.map((c, i) => <td key={i} className="px-3 py-1.5 align-top leading-6 text-slate-200">{inline(c)}</td>)}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        );
      case 'callout': {
        const { label, Icon, box, head } = CALLOUTS[b.kind];
        return (
          <aside data-callout={b.kind} className={`my-3 break-inside-avoid rounded-r-md border-l-[3px] px-3.5 py-2 ${box}`}>
            <div className={`flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider ${head}`}><Icon className="h-3.5 w-3.5" />{label}</div>
            {view(b.blocks)}
          </aside>
        );
      }
      case 'details':
        return (
          <details className="group/d my-3 rounded-md border border-slate-800 bg-slate-900/40">
            <summary className="flex cursor-pointer select-none items-center gap-2 px-3 py-2 text-sm font-semibold text-amber-200 hover:bg-slate-800/50">
              <ChevronRight className="h-4 w-4 shrink-0 transition-transform group-open/d:rotate-90" />
              <span>{inline(b.summary)}</span>
            </summary>
            <div className="border-t border-slate-800 px-3.5 py-1">{view(b.blocks)}</div>
          </details>
        );
      case 'hr':
        return <hr className="my-6 border-slate-800" />;
      default:
        return null;
    }
  };

  return <>{view(blocks)}</>;
}
