import React, { useState, useRef } from 'react';
import { Play, Square, FolderSearch } from 'lucide-react';
import { proxiedFetch, isProxyEnabled, describeNetworkError, getRedirectChain } from '../../utils/netClient';
import WordlistPicker from './common/WordlistPicker';
import { DataTable, EmptyState, ToolbarButton } from '../common/product';

/**
 * Web path prober / content discovery (a tab of the Web Analyzer). Requests a
 * list of paths and reports the HTTP status of each, plus the Server response
 * header. Paths come from a small built-in list or a SecLists wordlist (via the
 * wordlist loader).
 *
 * Honest limitation: a browser can only read cross-origin responses when the
 * target sends permissive CORS headers. Without a proxy, most responses are
 * unreadable (the request may still reach the server, but the status is hidden).
 * Configure a proxy to get real status codes against arbitrary hosts.
 */
const BUILTIN_PATHS = [
  '/.git/HEAD', '/.env', '/.htaccess', '/admin', '/administrator', '/login',
  '/wp-login.php', '/phpinfo.php', '/server-status', '/.well-known/security.txt',
  '/robots.txt', '/config.php.bak', '/backup.zip', '/.DS_Store', '/api', '/swagger.json',
];

// A response is worth showing: any 2xx/3xx, or auth-gated (401/403).
function isInteresting(status) {
  return (status >= 200 && status < 400) || status === 401 || status === 403;
}
const norm = (p) => (p.startsWith('/') || /^https?:\/\//.test(p) ? p : `/${p}`);

function reportMarkdown(base, server, found, probed) {
  const out = [`- **Server:** ${server || 'unknown'}`, `- **Probed:** ${probed} path(s) · ${found.length} interesting`, ''];
  if (found.length === 0) out.push('No interesting paths found.');
  else found.forEach((r) => out.push(`- \`${r.status}\` ${base}${r.path}${r.final ? ` → ${r.final}` : ''}`));
  return out.join('\n');
}

const MEANING = (s) => (s === '3xx' || (s >= 300 && s < 400) ? 'Redirects' : s === 401 ? 'Asks for a login' : s === 403 ? 'Exists, access refused' : 'Served');
const TONE = (s) => (s >= 200 && s < 300 ? 'text-emerald-300' : s === 401 || s === 403 ? 'text-amber-300' : 'text-slate-200');

export default function NiktoScannerWorkbench({ onLogMessage, onReport, onBusy, fixedTarget = '', sample = null }) {
  const [paths, setPaths] = useState(null); // loaded wordlist, or null => builtin
  const [live, setResults] = useState([]); // interesting only
  const [liveServer, setServer] = useState(null);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState({ done: 0, total: 0, blocked: 0 });
  const cancelRef = useRef(false);

  const results = sample ? sample.results : live;
  const server = sample ? sample.server : liveServer;
  const shown = sample ? { done: sample.probed, total: sample.probed, blocked: 0 } : progress;
  const count = paths?.length || BUILTIN_PATHS.length;

  const log = (msg) => onLogMessage?.(msg);

  const runScan = async () => {
    const base = (fixedTarget || '').trim().replace(/\/+$/, '');
    if (!base) return;
    const list = (paths && paths.length ? paths : BUILTIN_PATHS).map(norm);
    setBusy(true); onBusy?.(true);
    setResults([]);
    setServer(null);
    setProgress({ done: 0, total: list.length, blocked: 0 });
    cancelRef.current = false;
    log(`Probing ${list.length} path(s) on ${base}${isProxyEnabled() ? ' (via proxy)' : ' (direct, CORS-limited)'}…`);

    let serverVal;
    try {
      const resp = await proxiedFetch(base, { method: 'HEAD' });
      serverVal = resp.headers.get('server') || 'not disclosed';
    } catch (e) {
      serverVal = `unreadable (${describeNetworkError(e)})`;
    }
    setServer(serverVal);

    let done = 0;
    let blocked = 0;
    const found = [];
    const sorted = () => [...found].sort((a, b) => a.path.localeCompare(b.path));
    const queue = [...list];
    const worker = async () => {
      while (queue.length) {
        if (cancelRef.current) return;
        const p = queue.shift();
        const url = /^https?:\/\//.test(p) ? p : `${base}${p}`;
        try {
          const resp = await proxiedFetch(url, { method: 'GET', redirect: 'manual' });
          // The bundled proxy follows redirects itself: report the first answer, not the last.
          const chain = getRedirectChain(resp);
          const status = resp.type === 'opaqueredirect' ? '3xx' : chain?.length ? chain[0].status : resp.status;
          if (status === '3xx' || isInteresting(status)) {
            const final = chain?.length > 1 ? chain[chain.length - 1].url : undefined;
            found.push({ path: p, status, final });
            setResults(sorted());
          }
        } catch {
          blocked += 1;
        }
        done += 1;
        if (done % 10 === 0 || !queue.length) setProgress({ done, total: list.length, blocked });
      }
    };
    await Promise.all(Array.from({ length: Math.min(12, list.length) }, worker));
    setProgress({ done, total: list.length, blocked });
    if (!isProxyEnabled() && blocked === list.length) log('All responses blocked by CORS. Configure a proxy to read real statuses.');
    log(cancelRef.current ? 'Scan cancelled' : `Scan complete — ${found.length} interesting of ${list.length}`);
    onReport?.({ url: base, results: sorted(), markdown: reportMarkdown(base, serverVal, sorted(), done) });
    setBusy(false); onBusy?.(false);
  };

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-700 pb-2">
        <ToolbarButton variant="primary" icon={Play} label={busy ? `Scanning ${progress.done}/${progress.total}` : 'Scan'} onClick={runScan} disabled={busy || !!sample || !fixedTarget?.trim()} />
        {busy && <ToolbarButton variant="danger" icon={Square} label="Stop" onClick={() => { cancelRef.current = true; }} />}
        <span className="text-slate-200">Sends 1 HEAD and {count.toLocaleString()} GET request(s), 12 at a time.</span>
        <span className="text-amber-300">Only probe sites you own or are authorised to test.</span>
        {sample && <span className="w-full text-slate-300">Disabled while the example is loaded: enter a real URL above to scan.</span>}
        {!sample && !fixedTarget?.trim() && <span className="w-full text-slate-300">Enter a target URL in the bar above first.</span>}
      </div>
      <div className="[&>div]:mb-0 [&_span]:text-slate-200">
        <WordlistPicker category="paths" max={5000} label="Path list" onLoad={(lines, meta) => { setPaths(lines); log(`Path list: ${lines.length} entries (${meta.name})`); }} />
      </div>
      <div className="text-slate-300">{paths ? `${paths.length.toLocaleString()} paths loaded` : `Using built-in list (${BUILTIN_PATHS.length} paths)`}</div>
      {server && <div className="text-slate-300">Server: <span className="text-slate-100">{server}</span></div>}
      {shown.total > 0 && <div className="text-slate-200">{shown.done}/{shown.total} probed · {results.length} interesting · {shown.blocked} blocked/unreachable</div>}
      {results.length > 0 ? (
        <DataTable
          dense maxHeight="26rem" rows={results} rowKey="path"
          columns={[
            { key: 'status', label: 'Status', width: '5rem', render: (r) => <span className={`font-bold ${TONE(r.status)}`}>{r.status}</span> },
            { key: 'path', label: 'Path', render: (r) => <span className="break-all text-slate-100">{r.path}</span> },
            { key: 'meaning', label: 'Meaning', render: (r) => <span className="text-slate-300">{MEANING(r.status)}{r.final ? ` → ${r.final}` : ''}</span> },
          ]}
        />
      ) : (
        <EmptyState icon={FolderSearch} title={shown.done ? 'Nothing interesting answered' : 'Path probe'} body="Asks for each path on the target and lists the ones that answer with 2xx, 3xx, 401 or 403. It starts only when you press Scan." />
      )}
    </div>
  );
}
