import React, { useMemo, useRef, useState } from 'react';
import { ClipboardPaste, Download, FileDown, FileUp, FlaskConical, FolderOpen, Globe, RefreshCw, Search, ShieldAlert, ShieldCheck, Trash2 } from 'lucide-react';
import { ProductShell, SplitPane, EmptyState, Toolbar, ToolbarButton, ToolbarSeparator } from '../common/product';
import { DemoBanner } from '../common/DemoNotice';
import ProxyConfig from './common/ProxyConfig';
import { parseCertificate, parseCsr, isCsrDer, toDER, loadCertificateBundle, buildChain, spkiPin, fingerprintHex, pemFromDer, verifyCertSignature } from '../../utils/x509';
import { buildCertTree, certFindings, textReport, validityInfo, roleOf, shortName } from '../../utils/certInspectModel';
import { md5Hex } from '../../utils/md5';
import { downloadBlob } from '../../utils/httpSend';
import { proxiedFetch, describeNetworkError, isProxyEnabled } from '../../utils/netClient';
import { isBackendConfigured, tlsCert } from '../../utils/backendClient';
import { SAMPLE_CHAIN_PEM, SAMPLE_WEAK_PEM, SAMPLE_HOSTNAME } from '../../data/samples/cert-inspectSample';
import { ChainStrip, Summary, FieldTree, Findings, TextView, FIELD } from './CertInspectViews';

/**
 * X.509 certificate viewer. Input: pasted PEM / Base64 / hex, a file (PEM, DER,
 * PKCS#7, PKCS#10 request), or a host looked up in Certificate Transparency logs
 * (crt.sh, via the proxy) or on the optional TLS backend. Parsing, fingerprints
 * and signature checks run in the browser. CT logs show what was *issued*,
 * which may differ from what a server serves.
 */

const MAX_FILE = 5 * 1024 * 1024;
const CSR_PEM = /-----BEGIN (?:NEW )?CERTIFICATE REQUEST-----[\s\S]*?-----END (?:NEW )?CERTIFICATE REQUEST-----/;
const SOURCES = [['paste', 'Paste PEM', ClipboardPaste], ['file', 'From file', FileUp], ['url', 'From URL', Globe]];
const TABS = [['details', 'Details'], ['findings', 'Findings'], ['report', 'Report'], ['pem', 'PEM']];

const colonHex = (hex) => hex.toUpperCase().match(/../g).join(':');

/** Input (string or bytes) -> { csr, ders }. */
function splitInput(input) {
  const asText = typeof input === 'string'
    ? input
    : new TextDecoder('latin1').decode(input.subarray(0, 64)).includes('-----BEGIN') ? new TextDecoder().decode(input) : null;
  if (asText && !asText.includes('-----BEGIN CERTIFICATE-----')) {
    const block = CSR_PEM.exec(asText);
    if (block) return { csr: true, ders: [toDER(block[0])] };
  }
  const ders = loadCertificateBundle(input);
  return { csr: ders.length === 1 && isCsrDer(ders[0]), ders };
}

async function buildItem(der, csr) {
  const parsed = csr ? parseCsr(der) : parseCertificate(der);
  // A request is signed with its own key, which proves the sender holds it.
  if (csr) parsed.selfSignature = await verifyCertSignature(parsed, parsed);
  return {
    parsed,
    der,
    fps: {
      sha256: await fingerprintHex(der, 'SHA-256'),
      sha1: await fingerprintHex(der, 'SHA-1'),
      sha512: await fingerprintHex(der, 'SHA-512'),
      md5: colonHex(md5Hex(der)),
      pin: await spkiPin(parsed),
    },
  };
}

/**
 * Parse and check an input (string or bytes):
 * { items, chainInfo (null for a request), first, source, sample, notice }.
 */
export async function loadCertificates(input, { source, sample = false }) {
  const { csr, ders } = splitInput(input);
  if (!ders.length) throw new Error('No certificates found in the input.');
  const items = [];
  for (const [n, der] of ders.entries()) {
    try { items.push(await buildItem(der, csr)); }
    catch (e) { throw new Error(ders.length > 1 ? `Certificate ${n + 1} of ${ders.length}: ${e.message}` : e.message); }
  }
  const chainInfo = csr ? null : await buildChain(ders);
  const notice = typeof input === 'string' && /PRIVATE KEY-----/.test(input)
    ? 'A private key block was found in the input. It is not read or stored; clear the box and keep that key to yourself.'
    : '';
  return { items, chainInfo, first: chainInfo?.chain[0]?.index ?? 0, source, sample, notice };
}

/** The status lamp for the current state. SAMPLE wins over everything but work and errors. */
export function certLamp({ busy, error, loaded }) {
  if (busy) return { state: 'busy', label: busy };
  if (error) return { state: 'error', label: 'Error' };
  if (!loaded) return { state: 'idle', label: 'No certificate' };
  if (loaded.sample) return { state: 'idle', label: 'SAMPLE' };
  const leaf = loaded.items[loaded.first].parsed;
  if (leaf.isCsr) return { state: 'ready', label: 'Request' };
  const v = validityInfo(leaf);
  if (v.state === 'expired' || v.state === 'notyet') return { state: 'error', label: v.label };
  if (v.state === 'soon') return { state: 'busy', label: `Expires in ${v.daysLeft} d` };
  return { state: 'ready', label: 'In date' };
}

/** initialLoaded (from loadCertificates), initialTab and initialHost exist for tests. */
export default function CertInspectWorkbench({ onLogMessage, initialLoaded = null, initialTab = 'details', initialHost = '' }) {
  const [mode, setMode] = useState('paste');
  const [inputOpen, setInputOpen] = useState(!initialLoaded);
  const [pasteText, setPasteText] = useState('');
  const [loaded, setLoaded] = useState(initialLoaded); // see loadCertificates
  const [selected, setSelected] = useState(initialLoaded?.first ?? 0);
  const [tab, setTab] = useState(initialTab);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');
  const [host, setHost] = useState('');
  const [certList, setCertList] = useState(null);
  const [expectHost, setExpectHost] = useState(initialHost);
  const fileRef = useRef(null);
  const seq = useRef(0); // drops the result of a load that a newer one replaced
  const log = (m) => onLogMessage?.(m);

  const fail = (message) => {
    setError(message); setLoaded(null); setCertList(null); setBusy(''); setInputOpen(true);
  };

  const load = async (input, { source, note, sample = false, keepList = false }) => {
    const mine = ++seq.current;
    try {
      const next = await loadCertificates(input, { source, sample });
      if (mine !== seq.current) return;
      const { items, chainInfo, first } = next;
      setLoaded(next);
      setSelected(first); setError(''); setBusy(''); setInputOpen(false);
      if (!keepList) setCertList(null);
      log(!chainInfo
        ? `${note} (certificate request)`
        : `${note} (${items.length} certificate${items.length === 1 ? '' : 's'}; chain ${chainInfo.valid ? 'valid' : 'has problems'})`);
    } catch (e) {
      if (mine !== seq.current) return;
      fail(e.message);
      log(`Cert parse error: ${e.message}`);
    }
  };

  const clear = () => {
    seq.current++;
    setLoaded(null); setError(''); setBusy(''); setCertList(null); setPasteText(''); setExpectHost(''); setInputOpen(true);
  };

  const loadExample = (pem, hostname, label) => {
    setMode('paste'); setPasteText(pem); setExpectHost(hostname); setTab('details');
    load(pem, { source: 'Example (made up for this tool)', note: `Loaded ${label}`, sample: true });
  };

  const parsePaste = () => {
    if (!pasteText.trim()) return;
    const sample = pasteText === SAMPLE_CHAIN_PEM || pasteText === SAMPLE_WEAK_PEM;
    load(pasteText, { source: sample ? 'Example (made up for this tool)' : 'Pasted text', note: 'Parsed pasted certificate(s)', sample });
  };

  const openFile = (file) => {
    if (!file) return;
    if (file.size > MAX_FILE) { seq.current++; fail(`${file.name} is ${(file.size / 1048576).toFixed(1)} MB; certificate files are read up to 5 MB.`); return; }
    const reader = new FileReader();
    reader.onerror = () => fail('Could not read the file.');
    reader.onload = (ev) => load(new Uint8Array(ev.target.result), { source: `File ${file.name}`, note: `Parsed ${file.name}` });
    reader.readAsArrayBuffer(file);
  };

  // --- URL source ---
  const cleanHost = () => host.trim().replace(/^https?:\/\//, '').replace(/[/:].*$/, '');

  const loadById = async (id, h) => {
    setBusy('Fetching');
    try {
      const resp = await proxiedFetch(`https://crt.sh/?d=${id}`, { headers: { accept: 'application/x-pem-file' } });
      const pem = await resp.text();
      await load(pem, { source: `Certificate Transparency log (crt.sh #${id}): an issued certificate, not necessarily what ${h} serves now`, note: `Loaded crt.sh certificate #${id}`, keepList: true });
      setInputOpen(true);
    } catch (e) { setError(describeNetworkError(e)); setBusy(''); }
  };

  const lookup = async () => {
    const h = cleanHost();
    if (!h) return;
    seq.current++;
    setBusy('Fetching'); setError(''); setCertList(null); setLoaded(null);
    log(`crt.sh certificates for ${h}${isProxyEnabled() ? ' (via proxy)' : ''}…`);
    try {
      const resp = await proxiedFetch(`https://crt.sh/?q=${encodeURIComponent(h)}&output=json`, { headers: { accept: 'application/json' } });
      const text = await resp.text();
      let rows;
      try { rows = JSON.parse(text); } catch { throw new Error('crt.sh did not return JSON (rate-limited or proxy issue). Retry shortly.'); }
      const seen = new Set();
      const list = rows
        .filter((r) => { if (seen.has(r.id)) return false; seen.add(r.id); return true; })
        .sort((a, b) => new Date(b.not_before) - new Date(a.not_before))
        .slice(0, 25);
      setCertList({ host: h, list });
      setExpectHost(h);
      log(`crt.sh: ${list.length} recent certificate(s)`);
      if (list[0]) await loadById(list[0].id, h);
      else setBusy('');
    } catch (e) { setError(describeNetworkError(e)); setBusy(''); }
  };

  // What the server serves right now, via the optional TLS backend.
  const liveLookup = async () => {
    const h = cleanHost();
    if (!h) return;
    seq.current++;
    setBusy('Fetching'); setError(''); setCertList(null); setLoaded(null);
    log(`Live TLS certificate for ${h} (TLS backend)…`);
    try {
      const data = await tlsCert({ host: h, port: 443 });
      if (!data.pem) throw new Error('Backend returned no PEM (update the tls-inspector image).');
      setExpectHost(h);
      await load(data.pem, { source: `Live from ${h}:443 through the TLS backend`, note: `Live certificate for ${h} (${data.protocol || 'TLS'})` });
    } catch (e) { setError(e.message); setBusy(''); }
  };

  // --- Derived views of the selected certificate ---
  const item = loaded?.items[selected] || loaded?.items[0];
  const entry = loaded?.chainInfo?.chain.find((e) => e.index === selected) || null;
  const role = item?.parsed.isCsr ? 'request' : loaded && roleOf(loaded.chainInfo, selected);
  const tree = useMemo(() => (item ? buildCertTree(item.der, item.parsed) : []), [item]);
  const findings = item
    ? certFindings(item.parsed, {
      hostname: role === 'leaf' || role === 'request' ? expectHost : '',
      entry,
      isLeaf: role === 'leaf' && !item.parsed.isCA,
    })
    : [];
  const issues = findings.filter((f) => f.level === 'bad' || f.level === 'warn').length;
  const report = () => textReport({ items: loaded.items, chainInfo: loaded.chainInfo, hostname: expectHost, source: loaded.source });
  const pemLabel = item?.parsed.isCsr ? 'CERTIFICATE REQUEST' : 'CERTIFICATE';
  const baseName = item ? shortName(item.parsed.subject).replace(/[^A-Za-z0-9.-]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 60) || 'certificate' : '';
  const chainOrder = loaded?.chainInfo ? [...loaded.chainInfo.chain.map((e) => e.index), ...loaded.chainInfo.unused] : [];

  const exportPem = () => downloadBlob(pemFromDer(item.der, pemLabel), `${baseName}.pem`, 'application/x-pem-file');
  const exportDer = () => downloadBlob(item.der, `${baseName}.${item.parsed.isCsr ? 'csr' : 'der'}`, 'application/pkix-cert');
  const exportChain = () => downloadBlob(chainOrder.map((i) => pemFromDer(loaded.items[i].der)).join(''), `${baseName}-chain.pem`, 'application/x-pem-file');
  const exportReport = () => downloadBlob(report(), `${baseName}-report.txt`, 'text/plain');

  const showInput = inputOpen || !loaded;

  const toolbar = (
    <Toolbar>
      {SOURCES.map(([id, label, Icon]) => (
        <ToolbarButton key={id} icon={Icon} label={label} active={showInput && mode === id} onClick={() => { setMode(id); setInputOpen(true); setError(''); }} />
      ))}
      <ToolbarSeparator />
      <ToolbarButton icon={FlaskConical} label="Load example" onClick={() => loadExample(SAMPLE_CHAIN_PEM, SAMPLE_HOSTNAME, 'the example chain')} />
      <ToolbarButton icon={ShieldAlert} label="Weak example" onClick={() => loadExample(SAMPLE_WEAK_PEM, SAMPLE_HOSTNAME, 'the weak example')} />
      {loaded && (
        <>
          <ToolbarSeparator />
          <ToolbarButton icon={Download} label="PEM" title="Download the selected certificate as PEM" onClick={exportPem} />
          <ToolbarButton icon={Download} label="DER" title="Download the selected certificate as DER" onClick={exportDer} />
          {loaded.items.length > 1 && <ToolbarButton icon={Download} label="Chain PEM" title="Download every certificate, leaf first" onClick={exportChain} />}
          <ToolbarButton icon={FileDown} label="Export report" title="Download a text report of every certificate" variant={showInput ? 'ghost' : 'primary'} onClick={exportReport} />
          <ToolbarButton icon={Trash2} label="Clear" onClick={clear} />
        </>
      )}
    </Toolbar>
  );

  const footer = (
    <>
      <span data-testid="cert-source" className="min-w-0 break-words">Source: {loaded ? loaded.source : 'none'}</span>
      {loaded && <span>{loaded.items.length} {item.parsed.isCsr ? 'request' : `certificate${loaded.items.length === 1 ? '' : 's'}`}</span>}
      <span className="text-slate-400">Parsed in this browser. No trust store or revocation check.</span>
    </>
  );

  return (
    <div className="h-full min-h-0" onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); openFile(e.dataTransfer?.files?.[0]); }}>
      <ProductShell
        title="Certificate Inspector"
        subtitle="X.509 viewer: chain, fields, findings and export"
        brand="X509-VIEW"
        icon={ShieldCheck}
        accent="sky"
        surface="paper"
        status={certLamp({ busy, error, loaded })}
        toolbar={toolbar}
        footer={footer}
      >
        {loaded?.sample && <DemoBanner className="shrink-0">Example certificates, made up for this tool under example.com. Nothing here came from a real server.</DemoBanner>}
        {loaded?.notice && <p role="note" className="shrink-0 rounded-md border border-amber-500/40 bg-amber-500/10 px-2.5 py-1.5 text-amber-200">{loaded.notice}</p>}
        {error && <p role="alert" className="shrink-0 rounded-md border border-rose-500/50 bg-rose-500/10 px-2.5 py-1.5 text-rose-200">Error: {error}</p>}

        {showInput && (
          <section aria-label="Certificate input" className="shrink-0 rounded-md border border-slate-800 bg-slate-900/60 p-2">
            {mode === 'paste' && (
              <div className="flex flex-col gap-2 @md:flex-row">
                <textarea value={pasteText} onChange={(e) => setPasteText(e.target.value)} rows={loaded ? 3 : 6} spellCheck={false} aria-label="Certificate text" placeholder={'-----BEGIN CERTIFICATE-----\n…\n-----END CERTIFICATE-----\n\nPaste one certificate or a whole chain. Bare Base64 or hex DER also works.'} className={`${FIELD} resize-y`} />
                <ToolbarButton icon={Search} label="Parse" variant="primary" disabled={!pasteText.trim()} onClick={parsePaste} />
              </div>
            )}
            {mode === 'file' && (
              <div className="flex flex-wrap items-center gap-3 rounded-md border border-dashed border-slate-700 p-3">
                <ToolbarButton icon={FolderOpen} label="Open file" variant="primary" onClick={() => fileRef.current?.click()} />
                <span className="text-slate-300">or drop it anywhere on this tool. PEM bundle, DER, PKCS#7 (.p7b) or certificate request (.csr), up to 5 MB.</span>
                <input ref={fileRef} type="file" accept=".pem,.crt,.cer,.der,.p7b,.p7c,.pb7,.csr,.req" aria-label="Certificate file" className="sr-only" onChange={(e) => { openFile(e.target.files?.[0]); e.target.value = ''; }} />
              </div>
            )}
            {mode === 'url' && (
              <div>
                <ProxyConfig onLogMessage={log} backend="tls-inspector" />
                <div className="flex flex-wrap gap-2">
                  <input value={host} onChange={(e) => setHost(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && !busy && lookup()} aria-label="Host name" placeholder="example.com" className={`${FIELD} flex-1 basis-48`} />
                  <ToolbarButton icon={busy ? RefreshCw : Search} label="Fetch certs" variant="primary" disabled={!!busy || !host.trim()} onClick={lookup} />
                  {isBackendConfigured('tls-inspector') && <ToolbarButton icon={ShieldCheck} label="Live cert" title="Fetch the certificate the server serves right now, via the TLS backend" disabled={!!busy || !host.trim()} onClick={liveLookup} />}
                </div>
                <p className="mt-1 text-slate-300">Certificates come from Certificate Transparency logs (crt.sh) and are the most recent <em>issued</em> for the host, which may differ from what the server serves now. Needs the proxy: crt.sh sends no CORS headers.</p>
                {certList && (certList.list.length ? (
                  <div className="mt-2 max-h-36 overflow-auto rounded-md border border-slate-800 bg-slate-950">
                    {certList.list.map((c) => (
                      <button key={c.id} type="button" onClick={() => loadById(c.id, certList.host)} className="flex w-full flex-wrap gap-x-3 border-b border-slate-800/70 px-2 py-1 text-left hover:bg-slate-800/60">
                        <span className="text-sky-300">#{c.id}</span>
                        <span className="min-w-0 break-all text-slate-100">{(c.name_value || '').split('\n')[0]}</span>
                        <span className="text-slate-300">{String(c.not_before).slice(0, 10)} to {String(c.not_after).slice(0, 10)}</span>
                      </button>
                    ))}
                  </div>
                ) : <p className="mt-2 text-slate-300">No certificates found for that host in CT logs.</p>)}
              </div>
            )}
          </section>
        )}

        {!loaded && (
          <EmptyState
            icon={ShieldCheck}
            title="No certificate loaded"
            body="Paste PEM text, open a .pem, .der, .p7b or .csr file, or look a host up in the Certificate Transparency logs. Load a whole chain to have each signature checked."
            action={<ToolbarButton icon={FlaskConical} label="Load example" onClick={() => loadExample(SAMPLE_CHAIN_PEM, SAMPLE_HOSTNAME, 'the example chain')} />}
          />
        )}

        {loaded?.chainInfo && <ChainStrip items={loaded.items} chainInfo={loaded.chainInfo} selected={selected} onSelect={setSelected} />}

        {loaded && (
          <div className="flex shrink-0 flex-col @md:min-h-[26rem] @md:flex-1">
            <SplitPane
              initial={0.4}
              min={260}
              left={<Summary item={item} hostname={expectHost} onHostname={setExpectHost} checkName={role === 'leaf' || role === 'request'} />}
              right={(
                <div className="flex min-h-[22rem] flex-1 flex-col overflow-hidden rounded-md border border-slate-800 bg-slate-950/70 @md:min-h-0">
                  <div role="tablist" aria-label="Certificate views" className="flex shrink-0 flex-wrap border-b border-slate-800 bg-slate-900">
                    {TABS.map(([id, label]) => (
                      <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => setTab(id)} className={`border-b-2 px-3 py-1.5 font-bold uppercase tracking-wide ${tab === id ? 'border-sky-400 text-sky-300' : 'border-transparent text-slate-300 hover:text-slate-50'}`}>
                        {label}
                        {id === 'findings' && <span className={`ml-1.5 rounded-full border px-1.5 text-[11px] ${issues ? 'border-rose-500/50 text-rose-300' : 'border-emerald-500/50 text-emerald-300'}`}>{issues}</span>}
                      </button>
                    ))}
                  </div>
                  {tab === 'details' && <FieldTree key={item.fps.sha256} tree={tree} der={item.der} />}
                  {tab === 'findings' && <Findings findings={findings} />}
                  {tab === 'report' && <TextView text={report()} label="report" />}
                  {tab === 'pem' && <TextView text={pemFromDer(item.der, pemLabel)} label="PEM" />}
                </div>
              )}
            />
          </div>
        )}
      </ProductShell>
    </div>
  );
}
