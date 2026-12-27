import React, { useMemo, useState } from 'react';
import { CreditCard, Download, Eye, EyeOff, FlaskConical, FolderOpen, Send, Trash2, ListPlus, CornerDownRight } from 'lucide-react';
import { ProductShell, SplitPane, EmptyState, ToolbarButton } from '../common/product';
import { DemoBanner } from '../common/DemoNotice';
import { confirmAction } from '../../utils/sessionLog';
import {
  parseHex, toHex, parseAtr, decodeCommandApdu, decodeResponseApdu, parseTrace, parseTlv, swInfo,
  KNOWN_AIDS, buildApdu, buildSelectByAid, buildGetResponse, buildReadRecord, buildGetData, VERIFY_NOTE, EXAMPLES,
} from '../../utils/smartcardTools.js';
import {
  accountMask, annotateAtr, applicationList, exchangesFromTrace, exportScript, followUp, historyMasks, chainMasks,
  isSecretCommandText, makeExchange, maskCommand, maskedHex, pinGate, pinTries, protocolSummary,
  redactText, spendsPinTry, triesQuery,
} from '../../utils/smartcardSession.js';
import { SAMPLE_ATR, SAMPLE_SCRIPT, sampleReply } from '../../data/samples/smartcardSample.js';
import {
  FIELD, LABEL, HEADING, ErrorLine, CopyButton, Field, GuardedArea, KV, TlvTree, swTone,
} from './smartcard/SmartCardViews.jsx';

/**
 * Smart card shell and inspector. A web page cannot open a CCID reader, so data
 * comes from the user's own reader tool (pasted or opened) or the sample card.
 */

const TABS = [['console', 'APDU console'], ['atr', 'ATR'], ['trace', 'Trace'], ['tlv', 'TLV']];
const BUILDERS = [['select', 'SELECT by AID'], ['getresponse', 'GET RESPONSE'], ['readrecord', 'READ RECORD'], ['getdata', 'GET DATA'], ['verify', 'VERIFY note'], ['custom', 'Custom APDU']];
const EMPTY_BUILD = { aidId: 'piv', customAid: '', leResp: '22', record: '1', sfi: '0', leRec: '0', tag: '9F7F', leData: '0', ref: '80', cla: '00', ins: 'A4', p1: '04', p2: '00', data: '', le: '', extended: false };
const CELL = {
  ts: 'border-amber-500/60 bg-amber-500/15', t0: 'border-amber-500/60 bg-amber-500/15', if: 'border-sky-500/50 bg-sky-500/10',
  td: 'border-violet-500/50 bg-violet-500/10', hist: 'border-emerald-500/50 bg-emerald-500/10', tck: 'border-rose-500/50 bg-rose-500/10', extra: 'border-slate-700 bg-slate-900',
};

function parseIntField(s, min, max) {
  const t = String(s).trim();
  const n = /^0x[0-9a-f]+$/i.test(t) ? parseInt(t, 16) : /^\d+$/.test(t) ? Number(t) : NaN;
  if (!Number.isInteger(n) || n < min || n > max) throw new Error(`Expected a number from ${min} to ${max}, got "${s}".`);
  return n;
}

/** The command the builder form describes: { res } or { error }. */
function buildFrom(mode, f) {
  const byteOf = (h, name) => {
    const b = parseHex(h.trim() === '' ? '00' : h);
    if (b.length !== 1) throw new Error(`${name} must be exactly one byte (2 hex digits).`);
    return b[0];
  };
  try {
    if (mode === 'select') {
      const aid = f.aidId === 'custom' ? f.customAid : KNOWN_AIDS.find((a) => a.id === f.aidId).aid;
      if (!aid.trim()) return { error: 'Enter an AID.' };
      return { res: buildSelectByAid(aid) };
    }
    if (mode === 'getresponse') return { res: buildGetResponse(parseIntField(f.leResp, 0, 256)) };
    if (mode === 'readrecord') return { res: buildReadRecord({ record: parseIntField(f.record, 1, 255), sfi: parseIntField(f.sfi, 0, 30), le: parseIntField(f.leRec, 0, 256) }) };
    if (mode === 'getdata') return { res: buildGetData({ tag: f.tag, le: parseIntField(f.leData, 0, 256) }) };
    if (mode === 'verify') return { res: null };
    const data = f.data.trim() ? parseHex(f.data) : new Uint8Array(0);
    const le = f.le.trim() === '' ? null : parseIntField(f.le, 0, 65536);
    return { res: buildApdu({ cla: byteOf(f.cla, 'CLA'), ins: byteOf(f.ins, 'INS'), p1: byteOf(f.p1, 'P1'), p2: byteOf(f.p2, 'P2'), data, le, extended: f.extended }) };
  } catch (e) {
    return { error: e.message };
  }
}

const sampleHistory = () => SAMPLE_SCRIPT.map((c, i) => makeExchange(i + 1, c, sampleReply(c), 'sample'));
// `since` is where the history of the card now in the slot starts: PIN counters from before it do not count.
const EMPTY_SESSION = { atr: '', history: [], since: 0 };

/** initialSample / initialTab exist for tests and deep links. */
export default function SmartCardWorkbench({ onLogMessage, initialSample = false, initialTab = 'atr' } = {}) {
  const [sample, setSample] = useState(initialSample);
  const [session, setSession] = useState(() => (initialSample ? { atr: SAMPLE_ATR, history: sampleHistory(), since: 0 } : EMPTY_SESSION));
  const [kept, setKept] = useState(EMPTY_SESSION); // the user's own session while the sample is shown
  const [tab, setTab] = useState(initialTab);
  const [cmd, setCmd] = useState('');
  const [rsp, setRsp] = useState('');
  const [mode, setMode] = useState('select');
  const [form, setForm] = useState(EMPTY_BUILD);
  const [ack, setAck] = useState(false);
  const [awaiting, setAwaiting] = useState(null); // PIN reference copied but with no reply recorded yet
  const [reveal, setReveal] = useState(false);
  const [picked, setPicked] = useState(null); // history id shown in the console
  const [byte, setByte] = useState(0);
  const [traceText, setTraceText] = useState('');
  const [tlvText, setTlvText] = useState('');
  const [swText, setSwText] = useState('');
  const [notice, setNotice] = useState('');

  const { history, since } = session;
  const cardHistory = useMemo(() => history.slice(since), [history, since]);
  const log = (t, level = 'info') => { try { onLogMessage?.(t, level); } catch { /* ignore */ } };
  const set = (k) => (v) => setForm((f) => ({ ...f, [k]: v }));

  const atr = useMemo(() => {
    if (!session.atr.trim()) return { info: null, error: '' };
    try { return { info: annotateAtr(parseHex(session.atr)), error: '' }; } catch (e) { return { info: null, error: e.message }; }
  }, [session.atr]);
  const parsedAtr = atr.info?.atr;
  const masks = useMemo(() => historyMasks(history), [history]);
  const apps = useMemo(() => applicationList(history), [history]);
  const selectedApp = apps.rows.find((r) => r.id === apps.selected);

  // ---- the command being composed
  const command = useMemo(() => {
    if (!cmd.trim()) return { bytes: null, decoded: null, error: '' };
    try {
      const bytes = parseHex(cmd);
      const decoded = decodeCommandApdu(bytes);
      return decoded.ok ? { bytes, decoded, error: '' } : { bytes: null, decoded: null, error: decoded.error };
    } catch (e) { return { bytes: null, decoded: null, error: e.message }; }
  }, [cmd]);
  const secret = isSecretCommandText(cmd);
  const spends = !!command.bytes && spendsPinTry(command.bytes);
  const pinRef = command.bytes && [0x20, 0x21, 0x24, 0x2c].includes(command.bytes[1]) ? command.bytes[3] : null;
  const tries = pinRef === null ? null : pinTries(cardHistory, pinRef);
  let gate = null;
  if (spends) {
    gate = awaiting === pinRef
      ? { allowed: false, needsAck: false, text: 'A PIN command was copied. Record its reply (or send the status query again) before another attempt.' }
      : pinGate(tries, ack);
  }

  const response = useMemo(() => {
    if (!rsp.trim()) return { decoded: null, bytes: null, error: '' };
    try {
      const bytes = parseHex(rsp);
      const decoded = decodeResponseApdu(bytes);
      return decoded.ok ? { decoded, bytes, error: '' } : { decoded: null, bytes: null, error: decoded.error };
    } catch (e) { return { decoded: null, bytes: null, error: e.message }; }
  }, [rsp]);

  const changeCmd = (v) => { setCmd(v); setAck(false); setPicked(null); setNotice(''); };

  const push = (exchange) => {
    setSession((s) => ({ ...s, history: [...s.history, exchange] }));
    if (awaiting !== null && exchange.p2 === awaiting && [0x20, 0x21, 0x24, 0x2c].includes(exchange.ins)) setAwaiting(null);
    setPicked(exchange.id);
    log(`Smart Card: ${exchange.name}${exchange.sw ? ` -> ${exchange.sw.sw}` : ' (no reply recorded)'}${sample ? ' (sample card)' : ''}`);
  };
  const nextId = () => history.reduce((m, e) => Math.max(m, e.id), 0) + 1;

  /** Sample card: reply at once. Otherwise: record what the user's own tool returned. */
  const submit = () => {
    if (!command.bytes || (rsp.trim() && !response.bytes && !sample)) return;
    if (sample && gate && !gate.allowed) return;
    const reply = sample ? sampleReply(command.bytes) : response.bytes;
    push(makeExchange(nextId(), command.bytes, reply, sample ? 'sample' : 'pasted'));
    setAck(false);
    if (secret) { setCmd(''); setRsp(''); if (mode === 'custom') set('data')(''); } else setRsp(sample ? reply : rsp);
  };

  const show = (e) => {
    setPicked(e.id);
    setTab('console');
    setAck(false);
    setNotice('');
    setCmd(e.secret ? '' : toHex(e.bytes));
    setRsp(e.rsp ? toHex(e.rsp) : '');
  };

  const load = (hex, note = '') => { changeCmd(hex); setRsp(''); setTab('console'); setNotice(note); };

  const toggleSample = () => {
    if (sample) {
      setSession(kept);
    } else {
      setKept(session);
      setSession({ atr: SAMPLE_ATR, history: sampleHistory(), since: 0 });
      log('Smart Card: sample card loaded');
    }
    setSample(!sample);
    setCmd(''); setRsp(''); setPicked(null); setAck(false); setAwaiting(null); setByte(0); setNotice(''); setForm(EMPTY_BUILD);
  };

  // A changed ATR is another card: the history stays, its PIN counters no longer apply.
  const setAtr = (text) => {
    setSession((s) => ({ ...s, atr: text, since: s.atr ? s.history.length : s.since }));
    setByte(0);
    setAck(false);
  };

  const importTrace = (text) => {
    const found = exchangesFromTrace(text, 1);
    if (!found.exchanges.length && !found.atr) { setNotice('No commands or ATR found in that text.'); return; }
    setSession((s) => {
      const first = s.history.reduce((m, e) => Math.max(m, e.id), 0);
      return {
        atr: found.atr || s.atr,
        history: [...s.history, ...found.exchanges.map((e) => ({ ...e, id: e.id + first }))],
        since: found.atr && found.atr !== s.atr ? s.history.length : s.since,
      };
    });
    setAwaiting(null);
    setNotice(`Loaded ${found.exchanges.length} exchange(s)${found.atr ? ' and the ATR' : ''} into the history.`);
    log(`Smart Card: trace loaded (${found.exchanges.length} exchanges)`);
  };

  const openFile = async (ev) => {
    const file = ev.target.files?.[0];
    ev.target.value = '';
    if (!file) return;
    if (file.size > 1024 * 1024) { setNotice('That file is over 1 MB; a trace log is expected.'); return; }
    const text = await file.text();
    setTraceText(text);
    setTab('trace');
    importTrace(text);
  };

  const exportHistory = () => {
    const url = URL.createObjectURL(new Blob([exportScript(history, session.atr ? parsedAtr?.rawHex : '')], { type: 'text/plain' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = `card-session${sample ? '-sample' : ''}.log`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const clearSession = () => {
    if (!confirmAction('Clear the ATR and the command history of this session?', 'smartcard')) return;
    setSession(EMPTY_SESSION);
    setCmd(''); setRsp(''); setPicked(null); setAwaiting(null); setNotice(''); setTraceText(''); setTlvText(''); setForm(EMPTY_BUILD);
  };

  const empty = !session.atr && !history.length;
  const lamp = sample ? { state: 'idle', label: 'SAMPLE' }
    : atr.error || parsedAtr?.ok === false ? { state: 'error', label: 'Bad ATR' }
      : session.atr ? { state: 'ready', label: 'ATR loaded' }
        : history.length ? { state: 'ready', label: 'Log loaded' }
          : { state: 'offline', label: 'No card' };

  // ---------------------------------------------------------------- reader strip
  const present = !!session.atr;
  const triesText = (() => {
    const refs = [...new Set(cardHistory.filter((e) => [0x20, 0x21, 0x24, 0x2c].includes(e.ins)).map((e) => e.p2))];
    const parts = refs.map((p2) => [p2, pinTries(cardHistory, p2)]).filter(([, t]) => t.kind === 'left' || t.kind === 'verified');
    return parts.map(([p2, t]) => `ref ${p2.toString(16).toUpperCase().padStart(2, '0')}: ${t.kind === 'left' ? `${t.left} left` : 'verified'}`).join(', ');
  })();
  const slot = (
    <div className="flex shrink-0 flex-wrap items-stretch gap-x-5 gap-y-2 rounded-lg border border-slate-700 bg-slate-950 px-3 py-2">
      <div className="flex items-center gap-3">
        <div aria-hidden="true" className={`relative h-11 w-16 rounded-md border-2 ${present ? 'border-amber-400 bg-amber-500/15' : 'border-dashed border-slate-600'}`}>
          <span className={`absolute left-2 top-2.5 h-4 w-5 rounded-sm border ${present ? 'border-amber-200 bg-amber-400' : 'border-slate-600'}`} />
        </div>
        <div>
          <div className={LABEL}>{sample ? 'Sample slot 0' : 'Card slot'}</div>
          <div data-testid="sc-present" className="flex items-center gap-1.5 text-xs text-slate-100">
            <span aria-hidden="true" className={`h-2 w-2 rounded-full ${present ? 'bg-amber-400 shadow-[0_0_8px_2px] shadow-amber-400/60' : 'border border-slate-500'}`} />
            {present ? (sample ? 'Sample card present' : 'Card data present') : 'No card data'}
          </div>
        </div>
      </div>
      <div className="min-w-0 flex-1 basis-64">
        <div className={LABEL}>ATR</div>
        <div className="break-words text-sm font-bold text-amber-300">{parsedAtr?.rawHex || '--'}</div>
      </div>
      <div><div className={LABEL}>Protocol</div><div className="text-sm text-slate-100">{parsedAtr ? [...new Set(parsedAtr.protocols.length ? parsedAtr.protocols : [0])].map((p) => `T=${p}`).join(' / ') : '--'}</div></div>
      <div><div className={LABEL}>Application</div><div className="text-sm text-slate-100">{selectedApp ? selectedApp.name.replace(/ \(.*\)/, '') : '--'}</div></div>
      <div><div className={LABEL}>PIN tries</div><div className="text-sm text-slate-100">{triesText || '--'}</div></div>
    </div>
  );

  // ---------------------------------------------------------------- console tab
  const built = buildFrom(mode, form);
  const builder = (
    <section className="shrink-0 rounded-lg border border-slate-800">
      <div className={`${HEADING} justify-start`}>
        <span className={LABEL}>Command builder</span>
        <select aria-label="Command type" className={FIELD} value={mode} onChange={(e) => setMode(e.target.value)}>
          {BUILDERS.map(([id, label]) => <option key={id} value={id}>{label}</option>)}
        </select>
      </div>
      <div className="flex flex-wrap items-end gap-2 p-2">
        {mode === 'select' && (
          <label className="flex min-w-0 flex-col gap-0.5">
            <span className={LABEL}>Known AID</span>
            <select className={`${FIELD} max-w-xs`} value={form.aidId} onChange={(e) => set('aidId')(e.target.value)}>
              {KNOWN_AIDS.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
              <option value="custom">Custom AID (enter)</option>
            </select>
          </label>
        )}
        {mode === 'select' && form.aidId === 'custom' && <Field label="AID (hex, 5-16 bytes)" value={form.customAid} onChange={set('customAid')} width="w-64" />}
        {mode === 'getresponse' && <Field label="Le (from 61 xx)" value={form.leResp} onChange={set('leResp')} />}
        {mode === 'readrecord' && <><Field label="Record" value={form.record} onChange={set('record')} /><Field label="SFI (0 = current)" value={form.sfi} onChange={set('sfi')} width="w-32" /><Field label="Le" value={form.leRec} onChange={set('leRec')} /></>}
        {mode === 'getdata' && <><Field label="Tag (1-2 bytes)" value={form.tag} onChange={set('tag')} width="w-32" /><Field label="Le" value={form.leData} onChange={set('leData')} /></>}
        {mode === 'custom' && (
          <>
            {['cla', 'ins', 'p1', 'p2'].map((k) => <Field key={k} label={k.toUpperCase()} value={form[k]} onChange={set(k)} width="w-14" />)}
            <Field label="Data (hex)" value={form.data} onChange={set('data')} width="w-52" type={isSecretCommandText(`00 ${form.ins} ${form.p1} ${form.p2} 01 00`) ? 'password' : 'text'} />
            <Field label="Le (empty = none)" value={form.le} onChange={set('le')} width="w-32" />
            <label className="flex items-center gap-1.5 pb-1.5 text-xs text-slate-300"><input type="checkbox" checked={form.extended} onChange={(e) => set('extended')(e.target.checked)} /> extended</label>
          </>
        )}
        {mode === 'verify' && (
          <>
            <p className="w-full text-xs leading-relaxed text-slate-300">{VERIFY_NOTE} You can type the command yourself in the command field: it is hidden, never logged, and the retry counter is shown before it can be sent.</p>
            <Field label="PIN reference (P2)" value={form.ref} onChange={set('ref')} />
          </>
        )}
        {mode === 'verify' ? (
          <ToolbarButton icon={CornerDownRight} label="Use tries query" onClick={() => {
            if (!/^[0-9a-f]{1,2}$/i.test(form.ref.trim())) { setNotice('The PIN reference is one byte in hex, for example 80.'); return; }
            load(triesQuery(parseInt(form.ref, 16)), 'Status query: no PIN is sent and no try is used.');
          }} />
        ) : (
          <ToolbarButton icon={CornerDownRight} label="Use command" disabled={!built.res} onClick={() => load(toHex(built.res.bytes))} />
        )}
        {built.error && <ErrorLine>{built.error}</ErrorLine>}
        {built.res && <span className="w-full break-all text-xs text-slate-400">{maskCommand(built.res.bytes)} ({built.res.bytes.length} bytes, case {built.res.case}, {built.res.encoding})</span>}
      </div>
    </section>
  );

  const d = command.decoded;
  const rd = response.decoded;
  const pickedIndex = history.findIndex((e) => e.id === picked);
  // A reply that continues a 61 xx chain is masked together with what came before it.
  const previous = pickedIndex >= 0 ? history[pickedIndex - 1] : history[history.length - 1];
  let dataMask = new Set();
  if (rd) {
    const before = previous?.rsp && previous.rsp[previous.rsp.length - 2] === 0x61 ? previous.rsp.slice(0, -2) : new Uint8Array(0);
    dataMask = chainMasks([before, rd.data])[1];
  }
  const dataText = rd ? (reveal ? rd.dataHex : maskedHex(rd.data, dataMask)) : '';
  let tree = null;
  if (rd?.data.length) {
    const r = parseTlv(rd.data);
    if (r.nodes.length && !r.errors.length) tree = r;
  }
  const next = command.bytes && rd ? followUp(command.bytes, rd.sw) : null;
  // A later part of a 61 xx chain cannot be masked on its own, so it is not handed to the TLV tab.
  const ownMask = rd ? accountMask(rd.data) : new Set();
  const canOpenTlv = rd?.data.length > 0 && (reveal || [...dataMask].every((i) => ownMask.has(i)));
  const canSubmit = !!command.bytes && (sample ? !gate || gate.allowed : !rsp.trim() || !!response.bytes);

  const consoleTab = (
    <>
      {builder}
      <section className="shrink-0 rounded-lg border border-slate-800">
        <div className={HEADING}>
          <span className={LABEL}>Command APDU</span>
          <div className="flex flex-wrap items-center gap-1">
            <ToolbarButton label="Load example" onClick={() => { changeCmd(EXAMPLES.apdu); setRsp('6F 02 90 00'); }} />
            <CopyButton
              label="Copy hex"
              text={command.bytes ? toHex(command.bytes, '') : ''}
              disabled={!command.bytes || (gate && !gate.allowed)}
              onCopied={() => { if (spends) { setAwaiting(pinRef); setAck(false); } }}
            />
            <ToolbarButton
              icon={sample ? Send : ListPlus}
              label={sample ? 'Send' : 'Record'}
              variant={canSubmit ? 'primary' : 'ghost'}
              disabled={!canSubmit}
              title={sample ? 'Send to the sample card' : 'Add this command and its reply to the history'}
              onClick={submit}
            />
          </div>
        </div>
        <div className="flex flex-col gap-2 p-2">
          <input
            aria-label="Command APDU hex"
            type={secret ? 'password' : 'text'}
            autoComplete="off"
            spellCheck={false}
            className={`${FIELD} w-full text-sm`}
            placeholder="00 A4 04 00 0B A0 00 00 03 08 00 00 10 00 01 00 00"
            value={cmd}
            onChange={(e) => changeCmd(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter' && canSubmit) submit(); }}
          />
          {notice && <div className="text-xs text-amber-200">{notice}</div>}
          {command.error && <ErrorLine>{command.error}</ErrorLine>}
          {secret && <div className="text-xs text-amber-200">PIN or key data: hidden here, stored only as ** and never logged.</div>}
          {pinRef !== null && (
            <div data-testid="sc-pin-guard" className={`rounded-md border px-2 py-1.5 ${gate && !gate.allowed ? 'border-rose-500/60 bg-rose-500/10' : 'border-amber-500/50 bg-amber-500/10'}`}>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <span className={LABEL}>Tries left (ref {d.p2})</span>
                <span className="text-2xl font-bold text-amber-300">{tries.kind === 'left' ? tries.left : '?'}</span>
                <span className="min-w-0 flex-1 basis-48 text-xs text-slate-100">{gate ? gate.text : 'Status query: no PIN is sent and no try is used.'}</span>
                {spends && tries.kind === 'unknown' && awaiting !== pinRef && <ToolbarButton label="Query tries" onClick={() => load(triesQuery(pinRef), 'Status query: no PIN is sent and no try is used.')} />}
              </div>
              {gate?.needsAck && (
                <label className="mt-1 flex items-center gap-2 text-xs text-slate-100"><input type="checkbox" checked={ack} onChange={(e) => setAck(e.target.checked)} /> I understand the risk of blocking this PIN.</label>
              )}
            </div>
          )}
          {d && (
            <div className="grid gap-x-4 @md:grid-cols-2">
              <div>
                <KV k="CLA">{d.cla} ({d.classInfo.kind})</KV>
                <KV k="INS">{d.ins} <b>{d.insInfo.name}</b></KV>
                <KV k="P1 P2">{d.p1} {d.p2}</KV>
                <KV k="Case / encoding">case {d.case}, {d.encoding} length</KV>
              </div>
              <div>
                <KV k="Lc">{d.lc}</KV>
                <KV k="Data">{d.data.length ? (secret ? `hidden (${d.data.length} bytes)` : redactText(toHex(d.data)).text) : '-'}</KV>
                <KV k="Le">{d.leMeaning || 'none'}</KV>
                {d.classInfo.secureMessaging && <KV k="CLA bits">{d.classInfo.secureMessaging}; channel {d.classInfo.logicalChannel}; {d.classInfo.chain}</KV>}
                {d.classInfo.note && <KV k="Note">{d.classInfo.note}</KV>}
              </div>
            </div>
          )}
        </div>
      </section>
      <section className="shrink-0 rounded-lg border border-slate-800">
        <div className={HEADING}>
          <span className={LABEL}>Response APDU</span>
          <div className="flex flex-wrap items-center gap-1">
            {next && <ToolbarButton icon={CornerDownRight} label={next.label} onClick={() => load(next.hex, 'Built from the status word. It is not sent until you send or record it.')} />}
            {rd?.data.length > 0 && <CopyButton label="Copy data" text={dataText} />}
            {canOpenTlv && <ToolbarButton label="Open in TLV" onClick={() => { setTlvText(rd.dataHex); setTab('tlv'); }} />}
          </div>
        </div>
        <div className="flex flex-col gap-2 p-2">
          <GuardedArea label="Response APDU hex" rows={2} reveal={reveal} value={rsp} onChange={setRsp} placeholder={sample ? 'The sample card fills this when you press Send.' : 'Paste the reply from your reader tool, ending in SW1 SW2, then press Record.'} />
          {response.error && <ErrorLine>{response.error}</ErrorLine>}
          {rd && (
            <div className="flex flex-wrap items-baseline gap-x-3">
              <span data-testid="sc-sw" className={`text-2xl font-bold ${swTone(rd.sw.kind)}`}>{rd.sw.sw}</span>
              <span className="min-w-0 flex-1 basis-60 text-xs text-slate-100">
                {pinRef !== null && !spends && /^63 C/.test(rd.sw.sw) ? `Status query: ${parseInt(rd.sw.sw.slice(4), 16)} tries left. No PIN was sent and nothing was verified.` : rd.sw.meaning}
              </span>
            </div>
          )}
          {rd?.data.length > 0 && <KV k={`Data (${rd.data.length} bytes)`}><span className="break-all">{dataText}</span></KV>}
          {tree && <TlvTree result={tree} reveal={reveal} />}
        </div>
      </section>
      <div className="flex shrink-0 flex-wrap items-end gap-2">
        <Field label="Status word lookup" value={swText} onChange={setSwText} width="w-28" placeholder="6A 82" />
        {(() => {
          const s = swText.replace(/[\s:]/g, '');
          if (!s) return null;
          if (!/^[0-9a-f]{4}$/i.test(s)) return <span className="pb-1.5 text-xs text-slate-400">Enter four hex digits.</span>;
          const info = swInfo(parseInt(s.slice(0, 2), 16), parseInt(s.slice(2), 16));
          return <span className={`min-w-0 flex-1 basis-48 pb-1.5 text-xs ${swTone(info.kind)}`}>{info.meaning}</span>;
        })()}
      </div>
    </>
  );

  // ---------------------------------------------------------------- ATR tab
  const picked_ = atr.info?.bytes[Math.min(byte, atr.info.bytes.length - 1)];
  const atrTab = (
    <>
      <div className="shrink-0">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className={LABEL}>ATR (hex, from pcsc_scan, a reader log or a card dump)</span>
          <span className="flex flex-wrap gap-1">
            {!sample && <ToolbarButton label="Example T=0" onClick={() => setAtr(EXAMPLES.atr)} />}
            {!sample && <ToolbarButton label="Example T=1" onClick={() => setAtr(EXAMPLES.atrT1)} />}
            {!sample && <ToolbarButton label="Clear ATR" disabled={!session.atr} onClick={() => setAtr('')} />}
          </span>
        </div>
        <input aria-label="ATR hex" spellCheck={false} readOnly={sample} className={`${FIELD} w-full text-sm`} placeholder="3B 8F 80 01 ..." value={session.atr} onChange={(e) => setSession((s) => ({ ...s, atr: e.target.value }))} />
      </div>
      {atr.error && <ErrorLine>{atr.error}</ErrorLine>}
      {!session.atr && (
        <EmptyState
          icon={CreditCard}
          title="No card data"
          body="This page cannot drive a smart-card reader: Chrome's WebUSB blocks the smart-card class (0x0B). Read your card with pcsc_scan or your reader software and paste the ATR above, open a trace log, or explore with the sample card."
          action={<ToolbarButton icon={FlaskConical} label="Load sample card" variant="primary" onClick={toggleSample} />}
        />
      )}
      {atr.info && picked_ && (
        <>
          <div className="flex shrink-0 flex-wrap gap-1" role="group" aria-label="ATR bytes">
            {atr.info.bytes.map((b) => (
              <button key={b.index} type="button" aria-pressed={b.index === picked_.index} onClick={() => setByte(b.index)} className={`w-11 rounded-md border py-1 text-center ${CELL[b.kind]} ${b.index === picked_.index ? 'ring-2 ring-amber-300' : ''}`}>
                <span className="block text-sm font-bold text-slate-50">{b.hex}</span>
                <span className="block text-[10px] text-slate-300">{b.name}</span>
              </button>
            ))}
          </div>
          <div className="shrink-0 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2">
            <span className="mr-2 font-bold text-amber-300">{picked_.name} = {picked_.hex}</span>
            <span className="text-slate-100">{picked_.meaning}</span>
          </div>
          {[...parsedAtr.errors].map((e) => <ErrorLine key={e}>{e}</ErrorLine>)}
          {parsedAtr.warnings.map((w) => <div key={w} className="text-xs text-amber-200">{w}</div>)}
          <div className="grid shrink-0 gap-x-4 @md:grid-cols-2">
            <div>
              <KV k="Convention (TS)">{parsedAtr.convention}</KV>
              <KV k="Protocols">{protocolSummary(parsedAtr)}</KV>
              <KV k="FI / DI">{parsedAtr.fiDi ? (parsedAtr.fiDi.baud === null ? 'not tabulated here' : `F=${parsedAtr.fiDi.F} D=${parsedAtr.fiDi.D}, ${parsedAtr.fiDi.baud.toLocaleString('en-US')} bit/s${parsedAtr.fiDi.defaulted ? ' (ISO default, TA1 absent)' : ''}`) : '-'}</KV>
              <KV k="Length">{parsedAtr.length} bytes{parsedAtr.expectedLength !== undefined ? ` (expected ${parsedAtr.expectedLength})` : ''}</KV>
              <KV k="TCK">{!parsedAtr.tck.required ? 'not required (T=0 only)' : parsedAtr.tck.present ? (parsedAtr.tck.ok ? 'XOR check passed' : 'XOR check FAILED') : 'missing'}</KV>
            </div>
            <div>
              <KV k="Historical bytes">{parsedAtr.historical.hex || '(none)'}</KV>
              <KV k="ASCII">{parsedAtr.historical.ascii}</KV>
              <KV k="Category">{parsedAtr.historical.categoryName}</KV>
              {parsedAtr.patterns.map((p) => <KV key={p.id} k="Hint">{p.label}. {p.note}</KV>)}
            </div>
          </div>
          <table className="w-full shrink-0 text-left text-xs">
            <thead className="text-[11px] uppercase tracking-wider text-slate-300"><tr><th className="border-b border-slate-700 py-1 pr-2">Byte</th><th className="border-b border-slate-700 pr-2">Name</th><th className="border-b border-slate-700">Meaning</th></tr></thead>
            <tbody>
              {atr.info.bytes.map((b) => (
                <tr key={b.index} onClick={() => setByte(b.index)} className={`cursor-pointer border-b border-slate-800/60 ${b.index === picked_.index ? 'bg-amber-500/10' : ''}`}>
                  <td className="py-0.5 pr-2 font-bold text-slate-100">{b.hex}</td><td className="pr-2 text-amber-300">{b.name}</td><td className="text-slate-200">{b.meaning}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
    </>
  );

  // ---------------------------------------------------------------- trace and TLV tabs
  const trace = useMemo(() => parseTrace(traceText), [traceText]);
  const traceMasks = useMemo(() => chainMasks(trace.steps.map((s) => (s.dir === 'rsp' ? parseHex(s.hex).slice(0, -2) : new Uint8Array(0)))), [trace]);
  const traceTab = (
    <>
      <div className="shrink-0">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className={LABEL}>Trace log: &gt;&gt; command, &lt;&lt; response or ATR</span>
          <span className="flex flex-wrap gap-1">
            <ToolbarButton label="Example trace" onClick={() => setTraceText(EXAMPLES.trace)} />
            <ToolbarButton label="Clear" onClick={() => setTraceText('')} />
            <ToolbarButton icon={ListPlus} label="Load into history" variant={traceText.trim() && !sample ? 'primary' : 'ghost'} disabled={sample || !trace.steps.length} title={sample ? 'Exit the sample card first' : undefined} onClick={() => importTrace(traceText)} />
          </span>
        </div>
        <GuardedArea label="Trace log" rows={7} reveal={reveal} value={traceText} onChange={setTraceText} placeholder={'<< 3B ...\n>> 00 A4 04 00 ...\n<< 90 00'} />
      </div>
      {notice && <div className="text-xs text-amber-200">{notice}</div>}
      {!!traceText.trim() && <div className="text-xs text-slate-400">{trace.commands} command(s), {trace.steps.length} step(s){trace.ignored ? `, ${trace.ignored} line(s) ignored` : ''}</div>}
      <ol className="shrink-0">
        {trace.steps.map((s, i) => {
          const bytes = parseHex(s.hex);
          const hidden = reveal ? new Set() : traceMasks[i];
          const shown = s.dir === 'cmd' ? maskCommand(bytes) : maskedHex(bytes, hidden);
          return (
            <li key={s.n} className="grid grid-cols-[2.5rem_2.5rem_minmax(0,1fr)] gap-2 border-b border-slate-800/60 py-1 text-xs">
              <span className="text-slate-400">L{s.line}</span>
              <span className={s.dir === 'rsp' ? 'font-bold text-emerald-300' : 'font-bold text-amber-300'}>{s.dir === 'atr' ? 'ATR' : s.dir === 'cmd' ? 'CMD' : 'RSP'}</span>
              <div className="min-w-0">
                <div className="break-all text-slate-100">{shown}</div>
                {s.dir === 'cmd' && <div className="text-slate-400">{s.apdu.ok ? `${s.apdu.insInfo.name}, case ${s.apdu.case}` : s.apdu.error}{s.noResponse ? ' (no response line followed)' : ''}</div>}
                {s.dir === 'rsp' && s.rapdu.ok && <div className={swTone(s.rapdu.sw.kind)}>{s.rapdu.sw.sw} {s.rapdu.sw.meaning}{s.orphan ? ' (response without a preceding command)' : ''}</div>}
                {s.dir === 'atr' && <div className="text-slate-400">{s.atr.ok ? protocolSummary(s.atr) : s.atr.errors.join(' ')}</div>}
              </div>
            </li>
          );
        })}
      </ol>
    </>
  );

  const tlv = useMemo(() => {
    if (!tlvText.trim()) return { result: null, error: '' };
    try { return { result: parseTlv(parseHex(tlvText)), error: '' }; } catch (e) { return { result: null, error: e.message }; }
  }, [tlvText]);
  const tlvTab = (
    <>
      <div className="shrink-0">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className={LABEL}>BER-TLV data (hex)</span>
          <span className="flex flex-wrap gap-1">
            <ToolbarButton label="Example record" onClick={() => setTlvText(EXAMPLES.tlv)} />
            <ToolbarButton label="Example nested 77" onClick={() => setTlvText(EXAMPLES.tlvNested)} />
            <ToolbarButton label="Clear" onClick={() => setTlvText('')} />
          </span>
        </div>
        <GuardedArea label="TLV hex" reveal={reveal} value={tlvText} onChange={setTlvText} placeholder="6F 1A 84 06 ..." />
        <div className="text-xs text-slate-400">Names come from an EMV dictionary, then a PIV dictionary; shared tags show the EMV meaning.</div>
      </div>
      {tlv.error && <ErrorLine>{tlv.error}</ErrorLine>}
      {tlv.result && (
        <div className="shrink-0">
          <div className="text-xs text-slate-400">{tlv.result.bytesUsed} byte(s), {tlv.result.nodes.length} top-level object(s)</div>
          <TlvTree result={tlv.result} reveal={reveal} />
        </div>
      )}
    </>
  );

  // ---------------------------------------------------------------- side rail
  const appState = { present: ['Selected OK', 'text-emerald-300'], absent: ['Not on card', 'text-slate-400'], refused: ['Refused', 'text-rose-300'], untried: ['Not tried', 'text-slate-400'] };
  const rail = (
    <>
      <section className="shrink-0 rounded-lg border border-slate-800">
        <div className={HEADING}>
          <span className={LABEL}>Command history ({history.length})</span>
          <span className="flex gap-1">
            <label className="inline-flex cursor-pointer items-center gap-1 rounded-md px-2 py-1 text-xs font-bold uppercase text-slate-300 focus-within:ring-1 focus-within:ring-amber-400 hover:bg-slate-800">
              <FolderOpen className="h-3.5 w-3.5" aria-hidden="true" /> Open log
              <input type="file" accept=".log,.txt,.apdu" aria-label="Open trace log file" className="sr-only" disabled={sample} onChange={openFile} />
            </label>
            <ToolbarButton icon={Download} label="Export" disabled={!history.length} onClick={exportHistory} title="Save as a trace log; PINs, keys and account numbers are masked" />
          </span>
        </div>
        {!history.length && <p className="px-3 py-3 text-xs text-slate-400">No exchanges yet. Record a command and its reply in the console, or open a trace log.</p>}
        <ol className="max-h-72 overflow-auto">
          {history.map((e, i) => (
            <li key={e.id}>
              <button type="button" aria-current={picked === e.id || undefined} onClick={() => show(e)} className={`grid w-full grid-cols-[1.5rem_minmax(0,1fr)_auto] gap-2 border-b border-slate-800/60 px-2 py-1 text-left text-xs ${picked === e.id ? 'bg-amber-500/15' : 'hover:bg-slate-800/60'}`}>
                <span className="text-slate-400">{i + 1}</span>
                <span className="min-w-0">
                  <span className="block truncate font-bold text-slate-100">{e.name}</span>
                  <span className="block truncate text-slate-400">{redactText(e.text).text}</span>
                </span>
                <span className={`font-bold ${e.sw ? swTone(e.sw.kind) : 'text-slate-400'}`} title={e.sw?.meaning}>{e.sw ? e.sw.sw : 'no reply'}</span>
              </button>
            </li>
          ))}
        </ol>
        {history.some((e, i) => e.rsp && masks[i]?.size) && <p className="px-3 py-1 text-xs text-amber-200">Replies with account data are masked.</p>}
      </section>
      <section className="shrink-0 rounded-lg border border-slate-800">
        <div className={HEADING}><span className={LABEL}>Applications (select by AID)</span></div>
        <ul>
          {apps.rows.map((r) => (
            <li key={r.id}>
              <button type="button" title={`${r.name}: ${r.aid}. Click to build the SELECT command.`} onClick={() => load(toHex(buildSelectByAid(r.aid).bytes), `SELECT for ${r.name}.`)} className="flex w-full items-center gap-2 border-b border-slate-800/60 px-2 py-1 text-left text-xs hover:bg-slate-800/60">
                <span aria-hidden="true" className={`h-2 w-2 shrink-0 rounded-full ${r.state === 'present' ? 'bg-emerald-400' : r.state === 'refused' ? 'bg-rose-400' : 'border border-slate-500'}`} />
                <span className={`min-w-0 flex-1 truncate ${apps.selected === r.id ? 'font-bold text-amber-300' : 'text-slate-100'}`}>{r.name.replace(/ \(RID.*\)| \(NIST.*\)/, '')}</span>
                <span className={`shrink-0 ${appState[r.state][1]}`}>{apps.selected === r.id ? 'Current' : appState[r.state][0]}</span>
              </button>
            </li>
          ))}
        </ul>
      </section>
    </>
  );

  const hasAccounts = redactText([rsp, tlvText, traceText].join('\n')).accounts || history.some((e, i) => masks[i]?.size);
  const main = (
    <>
      <div role="tablist" className="flex shrink-0 flex-wrap items-center gap-1 border-b border-slate-700">
        {TABS.map(([id, label]) => (
          <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => { setTab(id); setNotice(''); }} className={`-mb-px border-b-2 px-3 py-1.5 text-xs font-bold uppercase tracking-wider ${tab === id ? 'border-amber-400 text-amber-300' : 'border-transparent text-slate-300 hover:text-slate-50'}`}>{label}</button>
        ))}
        {(hasAccounts || reveal) && (
          <span className="ml-auto"><ToolbarButton icon={reveal ? EyeOff : Eye} label={reveal ? 'Hide account numbers' : 'Show account numbers'} active={reveal} onClick={() => setReveal(!reveal)} /></span>
        )}
      </div>
      {tab === 'console' && consoleTab}
      {tab === 'atr' && atrTab}
      {tab === 'trace' && traceTab}
      {tab === 'tlv' && tlvTab}
    </>
  );

  return (
    <ProductShell
      title="Smart Card toolkit"
      subtitle="ATR, APDU console, trace and TLV inspector for your own cards"
      icon={CreditCard}
      accent="amber"
      surface="brushed"
      brand="CARD-APDU"
      status={lamp}
      actions={(
        <>
          <ToolbarButton icon={FlaskConical} label={sample ? 'Exit sample' : 'Sample card'} active={sample} onClick={toggleSample} />
          <ToolbarButton icon={Trash2} label="Clear session" disabled={sample || empty} title={sample ? 'Exit the sample card first' : undefined} onClick={clearSession} />
        </>
      )}
      footer={(
        <>
          <span>Offline: this page cannot drive a smart-card reader (WebUSB blocks class 0x0B).</span>
          <span className="ml-auto">{sample ? 'Sample card: replies are invented' : 'Data comes from your own reader tool'}</span>
        </>
      )}
    >
      {sample && <DemoBanner className="shrink-0">Sample card with invented replies. No reader is used and no PIN is checked.</DemoBanner>}
      {slot}
      <SplitPane initial={0.66} min={240} left={main} right={rail} />
    </ProductShell>
  );
}
