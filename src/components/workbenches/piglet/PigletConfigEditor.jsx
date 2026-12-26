import React, { useEffect, useRef, useState } from 'react';
import { Download, Eye, EyeOff, RefreshCw, Save, Upload } from 'lucide-react';
import { CFG_FIELDS, cfgReadKey, cfgSetKey, looksLikeConfig } from '../../../utils/pigletToolkit';
import { checkConfig, isSecretKey, maskSecrets } from '../../../utils/pigletConfigCheck';
import { confirmAction } from '../../../utils/sessionLog';

const GROUPS = [
  ['Device', ['deviceName', 'board', 'speedUnits', 'rotateScreen180']],
  ['Radio', ['scanMode', 'scan24', 'scan5', 'bluetoothScan']],
  ['Wi-Fi', ['homeSsid', 'homePsk', 'wardriverSsid', 'wardriverPsk']],
  ['Uploads', ['wigleBasicToken', 'wdgwarsApiKey', 'wardriftApiKey', 'uploadOnNetworkSeen', 'autoStartAfterUpload']],
  ['Mesh and phone', ['meshModeOnBoot', 'blePersonality', 'blePhoneSolo']]
];
const FIELD = Object.fromEntries(CFG_FIELDS.map((f) => [f.k, f]));

// Form-only wardriver.cfg editor, same rules as the web flasher's Toolkit:
//  - the file text on the card is the source of truth; each form field patches
//    its own key=value line in place, so comments and unknown keys are kept;
//  - a missing file is created on save;
//  - a file that isn't readable text is never overwritten.
// A file can also be imported from the computer (or started from a board
// preset) and edited with no board attached.
export default function PigletConfigEditor({
  client, connected, busy, setBusy, setStatus, log, onConfigText, readOnlyReason = '',
  knownKeys = [], templates = [], makeTemplate
}) {
  const [raw, setRaw] = useState('');
  const [source, setSource] = useState('');          // '' | 'card' | 'file' | 'preset'
  const [cardUnreadable, setCardUnreadable] = useState(false);
  const [note, setNote] = useState({ text: '', bad: false });
  const [dirty, setDirty] = useState(false);
  const [showSecrets, setShowSecrets] = useState(false);
  const fileRef = useRef(null);
  const sourceRef = useRef(source);
  sourceRef.current = source;
  const loaded = source !== '';

  // A config read from one card must not survive into the next session.
  useEffect(() => {
    if (connected) return;
    setCardUnreadable(false);
    if (sourceRef.current === 'card') { setRaw(''); setSource(''); setNote({ text: '', bad: false }); setDirty(false); }
  }, [connected]);

  const open = (text, from, message = '') => {
    setRaw(text);
    setSource(from);
    setDirty(from !== 'card');
    setNote({ text: message, bad: false });
    onConfigText?.(text);
  };

  const update = (text) => {
    setRaw(text);
    setDirty(true);
    onConfigText?.(text);
  };

  const loadCfg = async () => {
    if (dirty && !confirmAction('Discard the unsaved changes and read the card again?', 'Warhog')) return;
    setBusy(true);
    setStatus('loading wardriver.cfg…');
    try {
      let bytes;
      let missing = false;
      try { bytes = await client.cfgGet(); }
      catch (e) {
        if (!/open/i.test(e.message)) throw e;
        bytes = new Uint8Array(0);           // no file on the card yet: saving creates it
        missing = true;
      }
      if (!looksLikeConfig(bytes)) {
        setCardUnreadable(true);
        setRaw(''); setSource(''); setDirty(false);
        setNote({
          bad: true,
          text: 'The wardriver.cfg on the card is not readable text (' + bytes.length +
            ' B of binary data), so it can’t be edited here. Saving is disabled to avoid overwriting it.'
        });
        log('CFG GET: file is not text (' + bytes.length + ' B) — editing disabled');
        setStatus('wardriver.cfg is not readable text');
        return;
      }
      setCardUnreadable(false);
      open(new TextDecoder().decode(bytes), 'card', missing ? 'No wardriver.cfg on the card yet — Save will create one.' : '');
      setStatus('wardriver.cfg loaded (' + bytes.length + ' B)');
    } catch (e) {
      log('CFG GET failed: ' + e.message);
      setStatus('config load failed: ' + e.message);
      setNote({ bad: true, text: 'Could not read the config: ' + e.message });
    } finally {
      setBusy(false);
    }
  };

  const importCfg = async (file) => {
    if (!file) return;
    const bytes = new Uint8Array(await file.arrayBuffer());
    if (bytes.length > 64 * 1024 || !bytes.length || !looksLikeConfig(bytes)) {
      setNote({ bad: true, text: `${file.name} is not a readable key=value config, so nothing was changed.` });
      return;
    }
    open(new TextDecoder().decode(bytes), 'file', `Imported ${file.name}. Nothing is on the card until you press Save & reload.`);
  };

  const applyTemplate = (key) => {
    if (!key) return;
    open(makeTemplate(key), 'preset', 'New config from a board preset. Fill in your Wi-Fi details before saving.');
  };

  const saveCfg = async () => {
    const bytes = new TextEncoder().encode(raw);
    const errors = checkConfig(raw, knownKeys).filter((i) => i.level === 'error').length;
    const question = 'Write wardriver.cfg to the SD card and reload it on the device?' +
      (source !== 'card' ? '\nThis replaces the whole file on the card.' : '') +
      (errors ? `\nThe check found ${errors} error${errors === 1 ? '' : 's'}.` : '');
    if (!confirmAction(question, 'Warhog')) return;
    setBusy(true);
    setStatus('saving wardriver.cfg…');
    try {
      await client.cfgPut(bytes);
      setStatus('wardriver.cfg saved + reloaded (' + bytes.length + ' B)');
      log('Saved wardriver.cfg (' + bytes.length + ' B)');
      setSource('card');
      setDirty(false);
      setNote({ bad: false, text: '' });
    } catch (e) {
      log('CFG PUT failed: ' + e.message);
      setNote({ bad: true, text: 'Save failed: ' + e.message });
    } finally {
      setBusy(false);
    }
  };

  const downloadCfg = () => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([raw], { type: 'text/plain;charset=utf-8' }));
    a.download = 'wardriver.cfg';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };

  const issues = loaded ? checkConfig(raw, knownKeys) : [];
  const errorCount = issues.filter((i) => i.level === 'error').length;
  const saveReason = readOnlyReason || (!connected ? 'Connect the board over USB to save to its card.' : '') ||
    (cardUnreadable ? 'The file on the card is not readable text.' : '') || (!loaded ? 'Load or import a config first.' : '');

  const btn = 'inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded border text-xs font-bold transition disabled:opacity-40 disabled:cursor-not-allowed';
  const ghost = `${btn} border-slate-700 text-slate-200 hover:bg-slate-800`;
  const primary = `${btn} border-transparent bg-orange-400 text-slate-950 hover:bg-orange-300`;
  const input = 'w-full min-w-0 bg-slate-950 border border-slate-800 rounded px-2 py-1 text-xs text-slate-100 outline-none focus:border-orange-500/50 disabled:opacity-50';

  const field = (f) => {
    const cur = cfgReadKey(raw, f.k);
    const bad = issues.find((i) => i.key === f.k);
    return (
      <label key={f.k} className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)] items-center gap-2 py-0.5 text-xs">
        <span className={`truncate ${bad?.level === 'error' ? 'text-rose-300' : bad ? 'text-amber-200' : 'text-slate-300'}`} title={`${f.k}${bad ? ': ' + bad.msg : ''}`}>{f.label}</span>
        {f.type === 'bool' ? (
          <input type="checkbox" className="accent-orange-500 justify-self-start" disabled={busy}
            checked={cur === 'true' || cur === '1'}
            onChange={(e) => update(cfgSetKey(raw, f.k, e.target.checked ? 'true' : 'false'))} />
        ) : f.type === 'select' ? (
          <select className={input} disabled={busy} value={cur != null ? cur : ''}
            onChange={(e) => update(cfgSetKey(raw, f.k, e.target.value))}>
            {cur == null && <option value="">(not set)</option>}
            {cur != null && !f.opts.includes(cur) && <option value={cur}>{cur}</option>}
            {f.opts.map((o) => <option key={o} value={o}>{o}</option>)}
          </select>
        ) : (
          <input type={isSecretKey(f.k) && !showSecrets ? 'password' : 'text'} autoComplete="off" spellCheck="false" className={input} disabled={busy}
            data-cfg-key={f.k} value={cur != null ? cur : ''} placeholder={cur == null ? '(not set)' : ''}
            onChange={(e) => update(cfgSetKey(raw, f.k, e.target.value))} />
        )}
      </label>
    );
  };

  return (
    <div className="space-y-3 min-w-0">
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-800 pb-2">
        <h3 className="text-xs font-bold uppercase tracking-wider text-slate-100">wardriver.cfg</h3>
        {loaded && <span className="text-xs text-slate-400">{source === 'card' ? 'from the card' : source === 'file' ? 'imported file' : 'from a preset'}</span>}
        {dirty && <span className="px-1.5 py-0.5 rounded text-xs font-bold bg-amber-500/20 text-amber-200">unsaved</span>}
        <div className="ml-auto flex flex-wrap items-center gap-1.5">
          <button type="button" className={loaded ? ghost : primary} disabled={!connected || busy} onClick={loadCfg} title={connected ? 'Read /wardriver.cfg from the card' : 'Connect the board over USB first'}>
            <RefreshCw className="w-3.5 h-3.5" />{loaded ? 'Reload config' : 'Load config'}
          </button>
          <button type="button" className={ghost} disabled={busy} onClick={() => fileRef.current?.click()}>
            <Upload className="w-3.5 h-3.5" />Import .cfg
          </button>
          {makeTemplate && (
            <select aria-label="Start from a board preset" value="" disabled={busy} onChange={(e) => applyTemplate(e.target.value)}
              className="max-w-[11rem] rounded border border-slate-700 bg-slate-950 px-2 py-1.5 text-xs font-bold text-slate-200">
              <option value="">New from preset…</option>
              {templates.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
            </select>
          )}
          <button type="button" className={ghost} disabled={!loaded} onClick={downloadCfg} title="Save a copy of this config to your computer">
            <Download className="w-3.5 h-3.5" />Download .cfg
          </button>
          <button type="button" className={loaded ? primary : ghost} disabled={busy || !!saveReason} onClick={saveCfg} title={saveReason || undefined}>
            <Save className="w-3.5 h-3.5" />Save &amp; reload
          </button>
        </div>
      </div>

      {note.text && (
        <p role={note.bad ? 'alert' : 'status'} className={`text-xs px-3 py-1.5 rounded border ${note.bad ? 'text-rose-200 border-rose-500/40 bg-rose-500/10' : 'text-amber-200 border-amber-500/30 bg-amber-500/10'}`}>
          {note.text}
        </p>
      )}
      <input ref={fileRef} type="file" accept=".cfg,.txt,.conf,.ini,text/plain" className="hidden" data-testid="piglet-cfg-file"
        onChange={(e) => { importCfg(e.target.files[0]); e.target.value = ''; }} />

      {!loaded ? (
        <div className="rounded-lg border border-dashed border-slate-700 px-4 py-10 text-center text-xs text-slate-300 space-y-1">
          <p className="text-sm font-bold text-slate-100">No config open</p>
          <p>Connect the Piglet over USB to load its config, import a .cfg file, or start from a board preset.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 @lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)] gap-4">
          <div className="grid grid-cols-1 @md:grid-cols-2 gap-x-6 gap-y-3 content-start">
            {GROUPS.map(([title, keys]) => (
              <fieldset key={title} className="min-w-0">
                <legend className="w-full border-b border-slate-800 pb-0.5 mb-1 text-xs font-bold uppercase tracking-wider text-orange-300">{title}</legend>
                {keys.filter((k) => FIELD[k]).map((k) => field(FIELD[k]))}
              </fieldset>
            ))}
          </div>
          <div className="min-w-0 space-y-2">
            <div data-testid="piglet-cfg-check">
              <h4 className="text-xs font-bold uppercase tracking-wider text-slate-100 mb-1">
                Check: {issues.length ? `${errorCount} error${errorCount === 1 ? '' : 's'}, ${issues.length - errorCount} warning${issues.length - errorCount === 1 ? '' : 's'}` : 'no problems found'}
              </h4>
              {issues.length > 0 && (
                <ul className="max-h-36 overflow-auto rounded border border-slate-800 bg-slate-950 divide-y divide-slate-800/70">
                  {issues.map((i, n) => (
                    <li key={n} className="px-2 py-1 text-xs text-slate-200">
                      <b className={i.level === 'error' ? 'text-rose-300' : 'text-amber-200'}>{i.level}</b> line {i.line}{i.key ? ` · ${i.key}` : ''}: {i.msg}
                    </li>
                  ))}
                </ul>
              )}
            </div>
            <div className="flex items-center gap-2">
              <h4 className="text-xs font-bold uppercase tracking-wider text-slate-100 mr-auto">File as it will be written</h4>
              <button type="button" className={ghost} onClick={() => setShowSecrets((v) => !v)} aria-pressed={showSecrets}>
                {showSecrets ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}{showSecrets ? 'Hide secrets' : 'Show secrets'}
              </button>
            </div>
            <pre className="max-h-80 overflow-auto rounded border border-slate-800 bg-slate-950 p-2 text-xs leading-5 text-slate-200">{showSecrets ? raw : maskSecrets(raw)}</pre>
          </div>
        </div>
      )}
    </div>
  );
}
