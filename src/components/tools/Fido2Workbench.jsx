import React, { useEffect, useState } from 'react';
import { KeyRound, Usb, Power, Activity, Lightbulb, Fingerprint, Download, FlaskConical, ShieldAlert } from 'lucide-react';
import { Fido2Device, requestFido2Device, loadAaguidNames, aaguidName, watchUnplug } from '../../utils/fido2Driver';
import { ProductShell, Toolbar, ToolbarButton, ToolbarSeparator, SplitPane, EmptyState } from '../common/product';
import { DemoBanner } from '../common/DemoNotice';
import { SAMPLE_CTAP, SAMPLE_INFO, SAMPLE_RETRIES } from '../../data/samples/fido2Sample';
import WebAuthnLab from './fido2/WebAuthnLab';
import { KeyCard, KeyTables } from './fido2/KeyPane';
import { buildKeyReport, downloadJson } from './fido2/fido2Report';

import { useSessionError } from '../../utils/sessionLog';

const SAMPLE_REASON = 'Disabled while the sample device is shown';

export default function Fido2Workbench({ initialSample = false }) {
  const [tab, setTab] = useState('key');
  const [sample, setSample] = useState(initialSample);
  const [live, setLive] = useState(null); // { dev, device, ctap, info, retries }
  const [unplugged, setUnplugged] = useState(false);
  const [ping, setPing] = useState(null);
  const [busy, setBusy] = useState('');
  const [note, setNote] = useState('');
  const [error, setError] = useSessionError('FIDO2');
  const webHidAvailable = typeof navigator !== 'undefined' && 'hid' in navigator;

  const reset = () => { setLive(null); setPing(null); setNote(''); setError(''); };

  useEffect(() => {
    if (!live) return undefined;
    return watchUnplug(navigator.hid, live.device, () => {
      live.dev.close().catch(() => {});
      setLive(null); setPing(null); setNote(''); setUnplugged(true);
      setError('The security key was unplugged.');
    });
  }, [live, setError]);

  const connect = async () => {
    setBusy('connect'); reset(); setUnplugged(false); setSample(false);
    let dev = null;
    try {
      const transport = await requestFido2Device();
      dev = new Fido2Device(transport);
      await dev.open();
      const ctap = await dev.init();
      // U2F-only keys have no CBOR / getInfo.
      const info = ctap.capCbor ? await dev.getInfo() : null;
      // Only an AAGUID the bundled table does not know is looked up in the community list.
      if (info?.aaguid && !info.aaguidName) { await loadAaguidNames(); info.aaguidName = aaguidName(info.aaguid); }
      let retries = null;
      if (info) {
        try { retries = await dev.getRetries(info); } catch (err) { setNote(`PIN counters not available: ${err.message}`); }
      }
      setLive({ dev, device: transport.device, ctap, info, retries });
      setTab('key');
    } catch (err) { setError(err.message); await dev?.close().catch(() => {}); }
    finally { setBusy(''); }
  };

  const disconnect = async () => {
    try { await live?.dev.close(); } catch (e) { /* ignore */ }
    reset(); setUnplugged(false);
  };

  const run = async (name, fn) => {
    setBusy(name); setError(''); setNote('');
    try { await fn(); }
    catch (err) { setError(err.message); }
    finally { setBusy(''); }
  };
  const doPing = () => run('ping', async () => setPing(await live.dev.ping(32)));
  const doWink = () => run('wink', async () => { await live.dev.wink(); setNote('winked ✓'); });
  const doIdentify = () => run('identify', async () => { await live.dev.select(); setNote('touch received ✓: this is the key you touched'); });

  const toggleSample = async () => {
    if (live) await disconnect();
    reset(); setUnplugged(false);
    setSample((v) => !v);
  };

  const shown = sample ? { ctap: SAMPLE_CTAP, info: SAMPLE_INFO, retries: SAMPLE_RETRIES } : live;
  const exportReport = () => downloadJson(
    sample ? 'fido2-SAMPLE-report.json' : 'fido2-key-report.json',
    buildKeyReport({ ...shown, sample })
  );

  const status = sample ? { state: 'idle', label: 'SAMPLE' }
    : busy ? { state: 'busy', label: busy === 'identify' ? 'Touch your key' : busy === 'connect' ? 'Reading key' : 'Busy' }
      : unplugged ? { state: 'offline', label: 'Unplugged' }
        : error ? { state: 'error', label: 'Error' }
          : live ? { state: 'ready', label: 'Key connected' }
            : { state: 'offline', label: 'No key' };

  const headerPrimary = tab === 'key' ? 'primary' : 'ghost';
  const actions = shown ? (
    <ToolbarButton variant={headerPrimary} icon={Download} label="Export report" onClick={exportReport} />
  ) : (
    <ToolbarButton variant={headerPrimary} icon={Usb} label="Read security key (WebHID)" onClick={connect} disabled={!webHidAvailable || !!busy}
      title={webHidAvailable ? 'Pick a key in the browser chooser' : 'This browser has no WebHID'} />
  );

  const why = sample ? SAMPLE_REASON : !live ? 'Read a key first' : undefined;
  const canIdentify = !!live?.info?.versions.includes('FIDO_2_1');
  const toolbar = (
    <Toolbar>
      <ToolbarButton label="Key info" icon={KeyRound} active={tab === 'key'} onClick={() => setTab('key')} />
      <ToolbarButton label="WebAuthn lab" icon={Fingerprint} active={tab === 'lab'} onClick={() => setTab('lab')} />
      <ToolbarSeparator />
      <ToolbarButton icon={Activity} label={busy === 'ping' ? 'Pinging...' : 'Ping'} onClick={doPing} disabled={!live || !!busy} title={why || 'Echo 32 random bytes'} />
      <ToolbarButton icon={Lightbulb} label={busy === 'wink' ? 'Winking...' : 'Wink'} onClick={doWink} disabled={!live?.ctap.capWink || !!busy} title={why || (live?.ctap.capWink ? 'Blink the key' : 'This key cannot wink')} />
      <ToolbarButton icon={Fingerprint} label={busy === 'identify' ? 'Touch the key...' : 'Identify'} onClick={doIdentify} disabled={!canIdentify || !!busy} title={why || (canIdentify ? 'Wait for a touch (CTAP 2.1)' : 'Needs a CTAP 2.1 key')} />
      <ToolbarSeparator />
      <ToolbarButton icon={FlaskConical} label={sample ? 'Exit sample' : 'Sample device'} active={sample} onClick={toggleSample} disabled={!!busy} />
      {live && <ToolbarButton icon={Power} label="Disconnect" variant="danger" onClick={disconnect} />}
      {ping != null && <span className={`text-xs font-bold ${ping ? 'text-emerald-300' : 'text-rose-300'}`}>{ping ? 'echo matched ✓' : 'echo mismatch ✗'}</span>}
      {note && <span className="text-xs text-emerald-300">{note}</span>}
    </Toolbar>
  );

  const footer = (
    <>
      <span>Read-only on the key: no credential listing or deletion, no PIN change, no reset.</span>
      <span>The WebAuthn lab creates a test credential for this page only.</span>
    </>
  );

  return (
    <ProductShell title="FIDO2 Security Key" subtitle="Key manager and WebAuthn bench" icon={KeyRound} accent="rose" surface="paper" brand="KEY-MGR"
      status={status} actions={actions} toolbar={toolbar} footer={footer}>
      {sample && <DemoBanner className="shrink-0">Sample device: a made-up key. Nothing shown comes from hardware; hardware actions are disabled.</DemoBanner>}
      {error && <div role="alert" className="shrink-0 rounded border border-rose-500/50 bg-rose-500/10 p-2 text-xs font-bold text-rose-200">{error}</div>}

      <div className={tab === 'key' ? 'contents' : 'hidden'}>
        {shown ? (
          <SplitPane initial={0.38} min={300}
            left={<KeyCard ctap={shown.ctap} info={shown.info} retries={shown.retries} />}
            right={<KeyTables ctap={shown.ctap} info={shown.info} />} />
        ) : (
          <EmptyState icon={KeyRound} title="No security key read"
            body={(
              <div className="space-y-2 text-left text-slate-300">
                <p>Plug in a FIDO2 or U2F key to see its model, versions, options, limits and PIN attempts.</p>
                <p className="flex gap-2 rounded border border-amber-500/40 bg-amber-500/10 p-2 text-amber-100">
                  <ShieldAlert className="h-4 w-4 shrink-0" />
                  <span>Chrome and Edge hide security keys (HID usage page F1D0) from web pages, so the chooser is normally empty. To read a key you own, start the browser with <code className="font-bold">--disable-hid-blocklist</code> for that session only, then close it: the flag lets every site ask for blocked HID devices.</span>
                </p>
                <p>No flag is needed for the WebAuthn lab.</p>
                {!webHidAvailable && <p className="text-amber-200">WebHID needs a Chromium browser (Chrome/Edge) over HTTPS or localhost.</p>}
              </div>
            )}
            action={(
              <>
                <ToolbarButton icon={FlaskConical} label="Load sample device" onClick={toggleSample} />
                <ToolbarButton icon={Fingerprint} label="Open the WebAuthn lab" onClick={() => setTab('lab')} />
              </>
            )} />
        )}
      </div>
      <div className={tab === 'lab' ? 'contents' : 'hidden'}>
        <WebAuthnLab sample={sample} />
      </div>
    </ProductShell>
  );
}
