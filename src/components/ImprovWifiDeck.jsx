import React, { useEffect, useReducer, useRef, useState } from 'react';
import { AlertTriangle, Cable, ExternalLink, Eye, EyeOff, FlaskConical, RefreshCw, Wifi } from 'lucide-react';
import { useSerial } from '../context/SerialContext';
import { EmptyState, Panel, ProductShell, ToolbarButton, ToolbarSeparator } from './common/product';
import { DemoBanner } from './common/DemoNotice';
import {
  ImprovParser, IMPROV_CMD, MASK, PY_SCAN, atJoinCommand, credentialProblem, decodeNetworkState, describeFrame,
  improvRpc, improvWifiSettings, parseMicropythonScan, pyJoinScript
} from '../utils/improvSerial';
import { TIMEOUTS, initialSession, isDone, lampFor, sessionReducer, wizardView } from '../utils/improvSession';
import { runInRawRepl } from '../utils/micropythonRawRepl';
import {
  SAMPLE_INFO, SAMPLE_NAMES, SAMPLE_NETWORKS, SAMPLE_URL, sampleDetectFrames, sampleProvisionFrames, sampleScanFrames
} from '../data/samples/improvSample';
import { FIELD, IdentityCard, NetworkTable, ProtocolLog, ResultCard, Stepper, openLink } from './improv/ImprovViews';

const MODES = [['improv', 'Improv'], ['micropython', 'MicroPython'], ['at', 'ESP-AT']];
const LOG_LIMIT = 300;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const enc = new TextEncoder();

let logId = 0;
const logEntry = (dir, label, detail, hex = '', check = 'none') => {
  const d = new Date();
  const time = `${d.toTimeString().slice(0, 8)}.${String(d.getMilliseconds()).padStart(3, '0')}`;
  return { id: ++logId, time, dir, label, detail, hex, check };
};
const frameEntry = (dir, frame, ok = true) => {
  const { label, detail, hex } = describeFrame(frame, ok);
  return logEntry(dir, label, detail, hex, ok ? 'ok' : 'bad');
};
const sampleEntries = (frames) => frames.map((f) => frameEntry(f.dir.toUpperCase(), f.frame));

const sampleDetected = () => ({ ...initialSession, heard: true, deviceState: 0x02, info: SAMPLE_INFO });

/** initialSample exists for tests and deep links. */
export default function ImprovWifiDeck({
  isConnected = false,
  onSendRawBytes,
  onSendString,
  onLogMessage,
  activeBoardId = 'board-1',
  initialSample = false
}) {
  const { subscribeRx, port, connect } = useSerial();
  const [mode, setMode] = useState('improv');
  const [sample, setSample] = useState(initialSample);
  const [session, dispatch] = useReducer(sessionReducer, initialSample, (on) => (on ? sampleDetected() : initialSession));
  const [log, setLog] = useState(() => (initialSample ? sampleEntries(sampleDetectFrames()) : []));
  const [ssid, setSsid] = useState('');
  const [password, setPassword] = useState('');
  const [show, setShow] = useState(false);
  const [names, setNames] = useState(null); // hostname / device name / network state, once asked

  const addLog = (...entries) => setLog((l) => [...l, ...entries].slice(-LOG_LIMIT));
  const live = useRef({});
  live.current = { mode, sample, activeBoardId, onSendRawBytes, onSendString, onLogMessage, port, busy: session.busy };
  const askRef = useRef(null);      // the optional RPC waiting for its reply
  const echoOffRef = useRef(false); // ESP-AT echo switched off for a join

  /** Received bytes of the active board only. */
  const subscribe = useRef(null);
  subscribe.current = (fn) => (subscribeRx ? subscribeRx((bytes, board) => {
    if (board && board !== live.current.activeBoardId) return;
    fn(bytes);
  }) : () => {});

  useEffect(() => {
    const parser = new ImprovParser((frame, ok) => {
      const { mode: m, sample: s } = live.current;
      if (!s && m === 'improv') addLog(frameEntry('RX', frame, ok));
    });
    const dec = new TextDecoder();
    let text = '';
    return subscribe.current((bytes) => {
      const { mode: m, sample: s, busy } = live.current;
      if (s) return;
      if (m === 'improv') {
        for (const packet of parser.push(bytes)) {
          const ask = askRef.current;
          if (ask && ((packet.kind === 'result' && packet.command === ask.command) || (packet.kind === 'error' && packet.code !== 0))) {
            askRef.current = null;
            ask.resolve(packet);
            continue;
          }
          dispatch({ type: 'packet', packet });
        }
        return;
      }
      if (m !== 'at') return; // MicroPython replies are read by the raw REPL session
      text += dec.decode(bytes, { stream: true });
      const lines = text.split(/\r?\n/);
      text = lines.pop().slice(-4096);
      for (const line of lines.map((l) => l.trim()).filter(Boolean)) {
        if (/^(\+CWLAP|\+CIFSR|\+CWJAP|WIFI |OK$|FAIL|ERROR)/.test(line)) addLog(logEntry('RX', 'AT', line));
        dispatch({ type: 'at-line', line });
        // ESP-AT does not say the address unasked.
        if (busy === 'provision' && /^WIFI GOT IP/.test(line)) sendText('AT+CIFSR\r\n');
      }
    });
  }, [subscribeRx]);

  const failSend = (e) => dispatch({ type: 'failed', error: `Sending failed: ${e.message}` });

  const send = async (bytes) => {
    try { await live.current.onSendRawBytes?.(bytes); } catch (e) { failSend(e); }
  };

  // Anything holding the password is written straight to the port's writer, so
  // the app's TX history (console and hex views) never gets a copy.
  const sendSecret = async (bytes) => {
    const writable = live.current.port?.writable;
    if (!writable) throw new Error('no serial port to write to');
    const writer = writable.getWriter();
    try { await writer.write(bytes); } finally { writer.releaseLock(); }
  };

  const sendText = (text) => {
    addLog(logEntry('TX', 'AT', text.trim()));
    return send(enc.encode(text));
  };

  const sendRpc = (command, payload) => {
    const frame = improvRpc(command, payload);
    addLog(frameEntry('TX', frame));
    return send(frame);
  };

  const detect = async () => {
    dispatch({ type: 'start', job: 'detect', message: 'Waiting for the device to answer.' });
    await sendRpc(IMPROV_CMD.GET_STATE);
    await sleep(120);
    await sendRpc(IMPROV_CMD.GET_INFO);
  };

  // A new port, board or mode starts a new session. A real port also takes over
  // from the sample device.
  useEffect(() => {
    if (live.current.sample) {
      if (!isConnected) return;
      live.current.sample = false;
      setSample(false);
      setLog([]);
    }
    dispatch({ type: 'reset' });
    setNames(null);
    setPassword('');
    setSsid('');
    askRef.current = null;
    echoOffRef.current = false;
    if (isConnected && mode === 'improv') detect();
  }, [isConnected, mode, activeBoardId]);

  useEffect(() => {
    if (!session.busy) return undefined;
    const timer = setTimeout(() => dispatch({ type: 'timeout' }), TIMEOUTS[session.busy]);
    return () => clearTimeout(timer);
  }, [session.busy]);

  // Once the device is on the network the password is no longer needed.
  useEffect(() => { if (session.joined) setPassword(''); }, [session.joined]);

  useEffect(() => {
    if (session.busy !== 'provision' && echoOffRef.current) {
      echoOffRef.current = false;
      sendText('ATE1\r\n');
    }
  }, [session.busy]);

  const leaveSession = () => {
    setNames(null);
    setPassword('');
    setSsid('');
    setLog([]);
  };
  function exitSample() {
    setSample(false);
    leaveSession();
    dispatch({ type: 'reset' });
  }
  const enterSample = () => {
    leaveSession();
    setSample(true);
    setMode('improv');
    dispatch({ type: 'reset' });
    dispatch({ type: 'packet', packet: { kind: 'state', state: 0x02 } });
    dispatch({ type: 'packet', packet: { kind: 'result', command: IMPROV_CMD.GET_INFO, strings: SAMPLE_INFO } });
    addLog(...sampleEntries(sampleDetectFrames()));
  };

  const scan = async () => {
    if (sample) {
      addLog(...sampleEntries(sampleScanFrames()));
      dispatch({ type: 'networks', list: SAMPLE_NETWORKS });
      return;
    }
    dispatch({ type: 'start', job: 'scan', message: 'Scanning for networks.' });
    if (mode === 'improv') await sendRpc(IMPROV_CMD.SCAN);
    else if (mode === 'at') await sendText('AT+CWLAP\r\n');
    else await runPython('wlan.scan()', PY_SCAN, (out) => {
      const list = out.split(/\r?\n/).map(parseMicropythonScan).find(Boolean);
      if (!list) throw new Error('the board returned no scan result');
      dispatch({ type: 'networks', list });
    });
  };

  const runPython = async (what, script, onOutput, secret) => {
    addLog(logEntry('TX', 'REPL', what));
    try {
      const out = await runInRawRepl(secret ? sendSecret : (b) => live.current.onSendRawBytes?.(b), (fn) => subscribe.current(fn), script, 30000);
      onOutput(out);
    } catch (e) {
      const why = secret ? e.message.split(secret).join(MASK) : e.message;
      addLog(logEntry('RX', 'REPL', why));
      dispatch({ type: 'failed', error: `MicroPython: ${why}` });
    }
  };

  const provision = async () => {
    if (credentialProblem(ssid, password)) return;
    if (sample) {
      addLog(...sampleEntries(sampleProvisionFrames(ssid)));
      dispatch({ type: 'joined', url: SAMPLE_URL });
      setPassword('');
      return;
    }
    setShow(false);
    dispatch({ type: 'start', job: 'provision', message: `Joining "${ssid}".` });
    live.current.onLogMessage?.(`[WI-FI] Provisioning "${ssid}" (${mode}); password not logged`, 'tx');
    try {
      if (mode === 'improv') {
        const frame = improvWifiSettings(ssid, password);
        addLog(frameEntry('TX', frame));
        await sendSecret(frame);
      } else if (mode === 'at') {
        echoOffRef.current = true;
        await sendText('ATE0\r\n'); // no echo, so the password does not come back
        await sleep(200);
        await sendText('AT+CWMODE=1\r\n');
        await sleep(300);
        addLog(logEntry('TX', 'AT', `AT+CWJAP="${ssid}","${MASK}"`));
        await sendSecret(enc.encode(atJoinCommand(ssid, password)));
      } else {
        await runPython(`w.connect('${ssid}', '${MASK}')`, pyJoinScript(ssid, password), (out) => {
          const ip = out.match(/IP:\s*((?:\d{1,3}\.){3}\d{1,3})/)?.[1];
          addLog(logEntry('RX', 'REPL', ip ? `IP: ${ip}` : 'no IP line in the reply'));
          if (ip && ip !== '0.0.0.0') dispatch({ type: 'joined', url: ip });
          else dispatch({ type: 'failed', error: 'The device could not join: wrong password or network out of range.' });
        }, password);
      }
    } catch (e) {
      failSend(e);
    }
  };

  /** Send an optional RPC and wait for its reply: the packet, or null when none comes. */
  const ask = (command, payload) => new Promise((resolve) => {
    const timer = setTimeout(() => { askRef.current = null; resolve(null); }, 2000);
    askRef.current = { command, resolve: (p) => { clearTimeout(timer); resolve(p); } };
    sendRpc(command, payload);
  });
  const answer = (p) => (p?.kind === 'result' ? p.strings : null);

  const readNames = async () => {
    const deviceName = answer(await ask(IMPROV_CMD.DEVICE_NAME));
    const hostname = answer(await ask(IMPROV_CMD.HOSTNAME));
    const network = answer(await ask(IMPROV_CMD.NETWORK_STATE));
    setNames({
      deviceName: deviceName ? deviceName[0] || '' : null,
      hostname: hostname ? hostname[0] || '' : null,
      network: network ? decodeNetworkState(network) : null
    });
  };

  const rename = async (key, value) => {
    const bytes = enc.encode(value);
    if (bytes.length > 200) { dispatch({ type: 'failed', error: 'That name is too long.' }); return; }
    const reply = await ask(key === 'hostname' ? IMPROV_CMD.HOSTNAME : IMPROV_CMD.DEVICE_NAME, bytes);
    if (reply?.kind === 'result') setNames((n) => ({ ...n, [key]: reply.strings[0] ?? value }));
    else dispatch({ type: 'failed', error: reply ? `The device refused the new name: ${reply.message}.` : 'The device did not confirm the new name.' });
  };

  const saveLog = () => {
    const text = log.map((e) => [e.time, e.dir, e.label, e.detail, e.check === 'none' ? '' : `checksum ${e.check}`, e.hex].join('\t')).join('\n');
    const url = URL.createObjectURL(new Blob([`${text}\n`], { type: 'text/plain' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = 'improv-protocol-log.txt';
    a.click();
    URL.revokeObjectURL(url);
  };

  const connected = isConnected && !sample;
  const problem = credentialProblem(ssid, password);
  const view = wizardView(session, { connected, sample, mode, ssid, problem });
  const done = isDone(session);
  const run = { connect: () => connect?.(), detect, scan, provision }[view.action];
  const primaryLabel = sample && view.action === 'scan' ? 'Show sample scan'
    : sample && view.action === 'provision' ? 'Simulate provisioning' : view.label;
  const sampleReason = sample ? 'Sample device: nothing is sent to hardware.' : '';
  const idleReason = sampleReason || (!connected ? 'Connect a port first.' : session.busy ? 'The device is busy.' : '');
  const open = session.networks.find((n) => n.ssid === ssid && !n.secure);

  return (
    <ProductShell
      title="Wi-Fi Setup"
      subtitle="Improv serial provisioning, with MicroPython and ESP-AT fallbacks"
      icon={Wifi}
      accent="cyan"
      surface="flat"
      brand="PROVISION"
      status={lampFor(session, { connected, sample })}
      actions={!isConnected && (
        <ToolbarButton icon={FlaskConical} label={sample ? 'Exit sample' : 'Sample device'} onClick={sample ? exitSample : enterSample} />
      )}
      toolbar={(
        <div role="toolbar" className="flex min-w-0 flex-wrap items-center gap-1.5">
          <span className="font-bold uppercase tracking-wide text-slate-300">Firmware speaks</span>
          {MODES.map(([id, label]) => (
            <ToolbarButton key={id} label={label} active={mode === id} disabled={sample || !!session.busy} title={sample ? 'The sample device speaks Improv.' : undefined} onClick={() => setMode(id)} />
          ))}
          <ToolbarSeparator />
          <ToolbarButton icon={RefreshCw} label="Detect again" disabled={!!idleReason || mode !== 'improv'} title={idleReason || 'Ask for state and identity'} onClick={detect} />
          <ToolbarButton icon={Wifi} label="Rescan" disabled={!!idleReason || !session.scanned} title={idleReason || 'Scan again'} onClick={scan} />
        </div>
      )}
      footer={(
        <>
          <span>2.4 GHz networks only on most ESP chips</span>
          <span>The password is not stored or logged</span>
          <span>WPA-Enterprise and static IP are not part of Improv</span>
        </>
      )}
    >
      {sample && (
        <DemoBanner className="shrink-0">Sample device: an invented board and invented networks. Nothing is sent or received.</DemoBanner>
      )}

      <Stepper step={view.step} failed={!!session.error} />

      <div data-testid="improv-next" className="flex shrink-0 flex-wrap items-center justify-between gap-3 rounded-lg border border-cyan-500/40 bg-cyan-500/10 px-3 py-2">
        <div className="min-w-0 flex-1 basis-60">
          <div className="text-sm font-bold text-slate-50">{view.hint}</div>
          <div aria-live="polite" className="text-slate-300">{session.message}</div>
        </div>
        {view.action === 'open' && session.url && !view.disabled && !sample ? openLink(session.url) : (
          <ToolbarButton
            variant="primary"
            label={primaryLabel}
            icon={view.action === 'connect' ? Cable : view.action === 'open' ? ExternalLink : Wifi}
            onClick={run}
            disabled={!!view.disabled || !run || (view.action === 'open')}
            title={view.action === 'open' && sample ? 'Sample address: it opens nothing.' : view.disabled || undefined}
          />
        )}
      </div>

      {session.error && (
        <div role="alert" className="flex shrink-0 items-start gap-2 rounded-lg border border-rose-500/50 bg-rose-500/10 p-2 font-bold text-rose-200">
          <AlertTriangle className="h-4 w-4 shrink-0" /> <span>{session.error}</span>
        </div>
      )}

      {!connected && !sample ? (
        <div className="flex shrink-0">
          <EmptyState
            icon={Cable}
            title="No serial port connected"
            body="Plug in a board whose firmware speaks Improv serial (ESPHome, ESP Web Tools builds, WLED), or one at a MicroPython or ESP-AT prompt. Then connect its port. The sample device walks the whole wizard with no hardware."
          />
        </div>
      ) : (
        <div className="grid shrink-0 grid-cols-1 gap-3 @md:grid-cols-[minmax(0,18rem)_minmax(0,1fr)]">
          <div className="flex min-w-0 flex-col gap-3">
            {done && <ResultCard url={session.url} sample={sample} onCopy={(u) => navigator.clipboard?.writeText(u)} onRedo={() => dispatch({ type: 'redo' })} />}
            <IdentityCard
              info={session.info}
              deviceState={session.deviceState}
              mode={mode}
              names={sample ? SAMPLE_NAMES : names}
              onReadNames={readNames}
              onRename={rename}
              disabled={idleReason}
            />
          </div>
          <div className="flex min-w-0 flex-col gap-3">
            <Panel title={`Networks (${session.networks.length})`} icon={Wifi} padded={false}>
              <NetworkTable networks={session.networks} scanned={session.scanned} selected={ssid} onSelect={(n) => { setSsid(n.ssid); if (!n.secure) setPassword(''); }} />
            </Panel>
            <form
              onSubmit={(e) => { e.preventDefault(); if (view.action === 'provision' && !view.disabled) provision(); }}
              className="grid grid-cols-1 gap-2 rounded-xl border border-slate-700 bg-slate-900 p-3 @lg:grid-cols-2"
            >
              <label className="flex min-w-0 flex-col gap-1">
                <span className="font-bold uppercase tracking-wider text-slate-300">Network name (SSID)</span>
                <input data-testid="improv-ssid" value={ssid} onChange={(e) => setSsid(e.target.value)} placeholder="Pick above or type a hidden one" autoComplete="off" className={`${FIELD} py-1.5 text-sm`} />
              </label>
              <label className="flex min-w-0 flex-col gap-1">
                <span className="font-bold uppercase tracking-wider text-slate-300">Password</span>
                <span className="flex min-w-0 gap-1">
                  <input data-testid="improv-password" type={show ? 'text' : 'password'} value={password} onChange={(e) => setPassword(e.target.value)} placeholder={open ? 'Open network: none needed' : 'Wi-Fi password'} autoComplete="off" className={`${FIELD} flex-1 py-1.5 text-sm`} />
                  <button type="button" onClick={() => setShow((v) => !v)} aria-label={show ? 'Hide password' : 'Show password'} className="rounded-md border border-slate-700 px-2 text-slate-200 hover:bg-slate-800">
                    {show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </span>
              </label>
              <button type="submit" className="hidden" aria-hidden="true" tabIndex={-1} />
            </form>
          </div>
        </div>
      )}

      <ProtocolLog entries={log} onClear={() => setLog([])} onSave={saveLog} />
    </ProductShell>
  );
}
