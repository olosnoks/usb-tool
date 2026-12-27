import React, { useState, useRef } from 'react';
import { Waypoints, Play, Square, Download } from 'lucide-react';
import { proxiedFetch, describeNetworkError, isProxyEnabled } from '../../../utils/netClient';
import { extractLinks } from '../../../utils/urlinspect.js';
import { DataTable, EmptyState, ToolbarButton } from '../../common/product';

/**
 * Bounded same-origin crawler → sitemap. Breadth-first from a seed URL, fetching
 * pages via the proxy, following only same-origin links, up to a depth and page
 * cap. Read-only GETs. Stoppable.
 */
function toMarkdown(seed, pages) {
  if (!pages || pages.length === 0) return 'No pages crawled.';
  const out = [`${pages.length} page(s) discovered:`, ''];
  pages.forEach((p) => out.push(`- \`${p.status}\` (d${p.depth}) ${p.url}`));
  return out.join('\n');
}

export default function CrawlerTab({ onLogMessage, onReport, onBusy, fixedTarget = '', sample = null }) {
  const [maxDepth, setMaxDepth] = useState(2);
  const [maxPages, setMaxPages] = useState(40);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [live, setPages] = useState([]);
  const cancelRef = useRef(false);
  const pages = sample || live;

  const run = async () => {
    let start = (fixedTarget || '').trim();
    if (!start) return;
    if (!/^https?:\/\//i.test(start)) start = 'https://' + start;
    let origin;
    try { origin = new URL(start).origin; } catch { setError('Invalid URL'); return; }
    setBusy(true); onBusy?.(true); setError(''); setPages([]); cancelRef.current = false;
    onLogMessage?.(`Crawl ${start} (depth ${maxDepth}, ≤${maxPages} pages)${isProxyEnabled() ? ' (via proxy)' : ''}`);

    const seen = new Set([start]);
    const found = [];
    let queue = [{ url: start, depth: 0 }];
    const cap = Math.max(1, Math.min(200, Number(maxPages) || 40));
    const depthCap = Math.max(0, Math.min(5, Number(maxDepth) || 2));

    while (queue.length && found.length < cap && !cancelRef.current) {
      const { url, depth } = queue.shift();
      let status = 'err'; let links = [];
      try {
        const resp = await proxiedFetch(url, { redirect: 'follow' });
        status = resp.status;
        const ct = resp.headers.get('content-type') || '';
        const html = ct.includes('html') ? await resp.text() : '';
        if (html && depth < depthCap) links = extractLinks(html, url).filter((l) => { try { return new URL(l).origin === origin; } catch { return false; } });
      } catch (e) { status = describeNetworkError(e); }
      found.push({ url, depth, status, links: links.length });
      setPages([...found]);
      if (depth < depthCap) {
        for (const l of links) {
          const norm = l.split('#')[0];
          if (!seen.has(norm) && seen.size < cap * 4) { seen.add(norm); queue.push({ url: norm, depth: depth + 1 }); }
        }
      }
    }
    onLogMessage?.(cancelRef.current ? `Crawl stopped at ${found.length} pages` : `Crawl complete: ${found.length} pages`);
    onReport?.({ url: start, results: found, markdown: toMarkdown(start, found) });
    setBusy(false); onBusy?.(false);
  };

  const exportTxt = () => {
    const blob = new Blob([pages.map((p) => p.url).join('\n')], { type: 'text/plain' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'sitemap.txt'; a.click();
    URL.revokeObjectURL(a.href);
  };

  const num = 'ml-1 w-16 rounded border border-slate-700 bg-slate-950 px-1 py-1 text-slate-100';

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-700 pb-2">
        {!busy
          ? <ToolbarButton variant="primary" icon={Play} label="Crawl" onClick={run} disabled={!!sample || !fixedTarget?.trim()} />
          : <ToolbarButton variant="danger" icon={Square} label="Stop" onClick={() => { cancelRef.current = true; }} />}
        <label className="text-slate-300">depth<input type="number" min={0} max={5} value={maxDepth} onChange={(e) => setMaxDepth(e.target.value)} className={num} /></label>
        <label className="text-slate-300">max pages<input type="number" min={1} max={200} value={maxPages} onChange={(e) => setMaxPages(e.target.value)} className={num} /></label>
        <span className="text-amber-300">Only crawl sites you own or are authorised to assess.</span>
        {pages.length > 0 && <div className="ml-auto"><ToolbarButton icon={Download} label="sitemap.txt" onClick={exportTxt} /></div>}
        {sample && <span className="w-full text-slate-300">Disabled while the example is loaded: enter a real URL above to crawl.</span>}
        {!sample && !fixedTarget?.trim() && <span className="w-full text-slate-300">Enter a start URL in the bar above first.</span>}
      </div>
      {error && <div role="alert" className="rounded border border-rose-500/50 bg-rose-500/10 p-2 text-rose-300">{error}</div>}
      {pages.length > 0 ? (
        <>
          <div className="text-slate-200">{pages.length} page(s){busy ? ' · crawling…' : ''}</div>
          <DataTable
            dense maxHeight="28rem" rows={pages} rowKey="url"
            columns={[
              { key: 'status', label: 'Status', width: '5rem', render: (p) => <span className={`font-bold ${typeof p.status === 'number' && p.status < 300 ? 'text-emerald-300' : typeof p.status === 'number' && p.status < 400 ? 'text-amber-300' : 'text-rose-300'}`}>{p.status}</span> },
              { key: 'depth', label: 'Depth', width: '4rem', align: 'right' },
              { key: 'url', label: 'URL', render: (p) => <span className="break-all text-slate-100" style={{ paddingLeft: `${p.depth * 12}px`, display: 'block' }}>{p.url}</span> },
              { key: 'links', label: 'Links', width: '4rem', align: 'right' },
            ]}
          />
        </>
      ) : !error && (
        <EmptyState icon={Waypoints} title="Sitemap crawler" body="Follows same-origin links breadth-first from the URL above, up to the depth and page limits. Read-only GETs. It starts only when you press Crawl." />
      )}
    </div>
  );
}
