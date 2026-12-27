import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Download, FlaskConical, Maximize2, Minimize2, Pause, Play, Plug, Radio, Save, Settings2, Trash2, Unplug } from 'lucide-react';
import { ProductShell, SplitPane, EmptyState, ToolbarButton } from '../common/product';
import { DemoBanner } from '../common/DemoNotice';
import {
  MqttClient, brokerUrlError, mixedContentWarning, topicFilterError, topicNameError,
  loadProfiles, saveProfiles, toBytes, parseHex,
} from '../../utils/mqttClient.js';
import { branchPaths, buildLogExport, buildTopicRows, foldTopics, scrubSecret } from '../../utils/mqttClientView.js';
import { SAMPLE_CONNECTION, SAMPLE_LOG, SAMPLE_SELECTED_TOPIC, SAMPLE_SUBSCRIPTIONS, sampleMessages } from '../../data/samples/mqtt-clientSample.js';
import { confirmAction } from '../../utils/sessionLog';
import {
  FIELD, LABEL, TopicTree, Subscriptions, TopicDetail, PublishPanel, MessageLog, SessionLog, Guide,
} from './MqttClientViews';

/**
 * MQTT 3.1.1 client over WebSocket. Browsers cannot open raw TCP, so the broker must expose
 * MQTT on a WebSocket listener (ws:// or wss://). Everything shown comes from the broker
 * connection, except the clearly labelled example session.
 */

const MAX_MESSAGES = 1000;
const MAX_TOPICS = 5000;
const MAX_QUEUE = 5000;
const FLUSH_MS = 250;
const PUBLIC_BROKER_HOSTS = ['broker.hivemq.com', 'test.mosquitto.org'];
const SAMPLE_REASON = 'Example session: exit it to use a broker.';

const PRESETS = [
  { name: 'HiveMQ public (wss)', url: 'wss://broker.hivemq.com:8884/mqtt' },
  { name: 'Mosquitto test (wss)', url: 'wss://test.mosquitto.org:8081' },
  { name: 'Local Mosquitto (ws)', url: 'ws://localhost:9001' },
];
const TABS = [['publish', 'Publish'], ['log', 'Message log'], ['session', 'Session log'], ['guide', 'Guide']];

const newClientId = () => `usbtool-${Math.random().toString(16).slice(2, 10)}`;
const defaultForm = () => ({
  url: PRESETS[0].url, clientId: newClientId(), username: '', password: '',
  keepAlive: '60', cleanSession: true,
  willOn: false, willTopic: '', willMessage: '', willQos: 0, willRetain: false,
});
const EMPTY_PUBLISH = { topic: '', payload: '', format: 'text', qos: 0, retain: false };
const storage = () => (typeof window !== 'undefined' ? window.localStorage : undefined);

/** The status lamp for the current state. SAMPLE wins over everything. */
export function mqttLamp({ sample, state, failed }) {
  if (sample) return { state: 'idle', label: 'SAMPLE' };
  if (state === 'connected') return { state: 'ready', label: 'CONNECTED' };
  if (state === 'connecting') return { state: 'busy', label: 'CONNECTING' };
  return { state: failed ? 'error' : 'offline', label: 'DISCONNECTED' };
}

const sampleSession = () => {
  const messages = sampleMessages();
  return { messages, topics: foldTopics(new Map(), messages), subs: SAMPLE_SUBSCRIPTIONS, log: SAMPLE_LOG };
};

/** initialSample / initialTab exist for tests. */
export default function MqttClientWorkbench({ onLogMessage, initialSample = false, initialTab = 'publish' } = {}) {
  const [form, setForm] = useState(defaultForm);
  const [profiles, setProfiles] = useState([]);
  const [profileName, setProfileName] = useState('');
  const [saveName, setSaveName] = useState('');
  const [status, setStatus] = useState({ state: 'disconnected', detail: '' });
  const [error, setError] = useState('');
  const [subs, setSubs] = useState([]);
  const subsRef = useRef(subs);
  subsRef.current = subs;
  const [subFilter, setSubFilter] = useState('');
  const [subQos, setSubQos] = useState(0);
  const [messages, setMessages] = useState([]);
  const [topics, setTopics] = useState(() => new Map());
  const [queued, setQueued] = useState(0);
  const [dropped, setDropped] = useState(0);
  const [paused, setPaused] = useState(false);
  const pausedRef = useRef(false);
  const queueRef = useRef([]);
  const droppedRef = useRef(0);
  const seqRef = useRef(0);
  const [sample, setSample] = useState(() => (initialSample ? sampleSession() : null));
  const [selection, setSelection] = useState(() => (initialSample ? { topic: SAMPLE_SELECTED_TOPIC, seq: null } : null));
  const [collapsed, setCollapsed] = useState(() => new Set());
  const [search, setSearch] = useState('');
  const [payloadMode, setPayloadMode] = useState('auto');
  const [pub, setPub] = useState(EMPTY_PUBLISH);
  const [pubResult, setPubResult] = useState(null);
  const [sessionLog, setSessionLog] = useState([]);
  const [tab, setTab] = useState(initialTab);
  const [tallDock, setTallDock] = useState(false);
  const [settings, setSettings] = useState(false);
  const clientRef = useRef(null);
  const passwordRef = useRef('');
  const connectedUrlRef = useRef('');
  const keptPub = useRef(EMPTY_PUBLISH);

  // Profiles are read from localStorage after mount only (no storage access during render).
  // Writing them straight back erases any password an older version stored.
  useEffect(() => {
    const list = loadProfiles(storage());
    if (list.length) {
      try { saveProfiles(storage(), list); } catch { /* storage blocked or full */ }
    }
    setProfiles(list);
  }, []);

  // Incoming and outgoing messages are queued and applied in batches, so a busy broker does not re-render per packet.
  useEffect(() => {
    const id = setInterval(() => {
      setDropped(droppedRef.current);
      if (pausedRef.current) {
        setQueued(queueRef.current.length);
        return;
      }
      if (queueRef.current.length === 0) return;
      const batch = queueRef.current;
      queueRef.current = [];
      setQueued(0);
      setMessages((prev) => {
        const all = prev.concat(batch);
        return all.length > MAX_MESSAGES ? all.slice(all.length - MAX_MESSAGES) : all;
      });
      setTopics((prev) => foldTopics(prev, batch, MAX_TOPICS));
    }, FLUSH_MS);
    return () => {
      clearInterval(id);
      clientRef.current?.disconnect();
    };
  }, []);

  const enqueue = (m) => {
    if (queueRef.current.length >= MAX_QUEUE) {
      droppedRef.current += 1;
      return;
    }
    seqRef.current += 1;
    queueRef.current.push({ ...m, seq: seqRef.current });
  };

  const clean = (text) => scrubSecret(text, passwordRef.current);

  const logLine = (text, level = 'info') => {
    const line = clean(text);
    setSessionLog((prev) => [...prev.slice(-199), { t: Date.now(), text: line, level }]);
    try {
      onLogMessage?.(`MQTT: ${line}`, level);
    } catch {
      /* the host log is optional */
    }
  };

  const setField = (k) => (e) => {
    const value = e.target.type === 'checkbox' ? e.target.checked : e.target.value;
    setForm((f) => ({ ...f, [k]: value }));
  };

  const applySubscription = async (client, filter, qos) => {
    setSubs((prev) => prev.map((s) => (s.filter === filter ? { ...s, status: 'pending' } : s)));
    try {
      const r = await client.subscribe(filter, qos);
      if (clientRef.current !== client) return;
      setSubs((prev) => prev.map((s) => (s.filter === filter ? { ...s, status: r.failed ? 'refused' : 'active', granted: r.granted } : s)));
      logLine(r.failed ? `Broker refused subscription to ${filter}` : `Subscribed to ${filter} (granted QoS ${r.granted})`, r.failed ? 'warn' : 'info');
    } catch (e) {
      if (clientRef.current !== client) return;
      setSubs((prev) => prev.map((s) => (s.filter === filter ? { ...s, status: 'failed' } : s)));
      logLine(`Subscribe to ${filter} failed: ${e.message}`, 'error');
    }
  };

  const connect = async () => {
    if (sample) return;
    setError('');
    const url = form.url.trim();
    const urlErr = brokerUrlError(url);
    if (urlErr) {
      setError(urlErr);
      return;
    }
    const keepAlive = Number(form.keepAlive);
    if (String(form.keepAlive).trim() === '' || !Number.isInteger(keepAlive) || keepAlive < 0 || keepAlive > 65535) {
      setError('Keep-alive must be a whole number of seconds from 0 to 65535');
      setSettings(true);
      return;
    }
    let will = null;
    if (form.willOn) {
      const topic = form.willTopic.trim();
      const willError = topicNameError(topic);
      if (willError) {
        setError(`Last will: ${willError}. Enter a will topic or untick Last will.`);
        setSettings(true);
        return;
      }
      will = { topic, payload: form.willMessage, qos: Number(form.willQos), retain: form.willRetain };
    }
    if (form.password && !form.username) {
      setError('MQTT 3.1.1 does not allow a password without a user name');
      return;
    }
    clientRef.current?.disconnect();
    passwordRef.current = form.password;
    connectedUrlRef.current = url;
    const client = new MqttClient({
      url,
      clientId: form.clientId.trim(),
      username: form.username || undefined,
      password: form.password || undefined,
      keepAlive,
      cleanSession: form.cleanSession,
      will,
      onStatus: (state, detail) => {
        if (clientRef.current !== client) return;
        setStatus({ state, detail: clean(detail) });
        if (state === 'connected') {
          for (const s of subsRef.current) applySubscription(client, s.filter, s.qos);
        }
        if (state === 'disconnected') {
          setSubs((prev) => prev.map((s) => ({ ...s, status: 'inactive', granted: null })));
        }
      },
      onMessage: enqueue,
      onLog: logLine,
    });
    clientRef.current = client;
    try {
      await client.connect();
    } catch (e) {
      // "Disconnected" means the user cancelled.
      if (e.message !== 'Disconnected') setError(clean(e.message));
    }
  };

  const disconnect = () => {
    clientRef.current?.disconnect();
  };

  const connected = status.state === 'connected';
  const busy = status.state !== 'disconnected';

  const addSubscription = () => {
    if (sample) return;
    const filter = subFilter.trim();
    const err = topicFilterError(filter);
    if (err) {
      setError(err);
      return;
    }
    if (subsRef.current.some((s) => s.filter === filter)) {
      setError(`Already subscribed to ${filter}`);
      return;
    }
    setError('');
    setSubs((prev) => [...prev, { filter, qos: subQos, granted: null, status: 'inactive' }]);
    setSubFilter('');
    const client = clientRef.current;
    if (client && client.state === 'connected') applySubscription(client, filter, subQos);
  };

  const removeSubscription = (filter) => {
    if (sample) return;
    setSubs((prev) => prev.filter((s) => s.filter !== filter));
    const client = clientRef.current;
    if (client && client.state === 'connected') {
      client.unsubscribe(filter).catch((e) => logLine(`Unsubscribe ${filter} failed: ${e.message}`, 'error'));
    }
  };

  const send = async (topic, bytes, qos, retain) => {
    const client = clientRef.current;
    const r = await client.publish(topic, bytes, { qos, retain });
    enqueue({ direction: 'out', topic, payload: bytes, qos, retain, dup: false, time: Date.now() });
    return r;
  };

  const publish = async () => {
    const client = clientRef.current;
    setPubResult(null);
    if (sample || !client || client.state !== 'connected') {
      setPubResult({ ok: false, text: 'Not connected' });
      return;
    }
    const topic = pub.topic.trim();
    const topicErr = topicNameError(topic);
    if (topicErr) {
      setPubResult({ ok: false, text: topicErr });
      return;
    }
    let bytes;
    try {
      bytes = pub.format === 'hex' ? parseHex(pub.payload) : toBytes(pub.payload);
    } catch (e) {
      setPubResult({ ok: false, text: e.message });
      return;
    }
    try {
      const r = await send(topic, bytes, pub.qos, pub.retain);
      setPubResult({
        ok: true,
        text: `Published to ${topic} (QoS ${pub.qos}${pub.retain ? ', retained' : ''}${pub.qos ? `, packet ${r.packetId}` : ''})`,
      });
    } catch (e) {
      setPubResult({ ok: false, text: clean(e.message) });
    }
  };

  const clearRetained = async (topic) => {
    if (sample || clientRef.current?.state !== 'connected' || topicNameError(topic)) return;
    if (!confirmAction(`Clear the retained message on ${topic}?\nThis publishes an empty retained payload to the broker.`, 'MQTT')) return;
    try {
      await send(topic, new Uint8Array(0), 1, true);
      logLine(`Cleared the retained message on ${topic}`);
    } catch (e) {
      logLine(`Clearing ${topic} failed: ${e.message}`, 'error');
      setError(clean(e.message));
    }
  };

  const clearAll = () => {
    queueRef.current = [];
    droppedRef.current = 0;
    setQueued(0);
    setDropped(0);
    setMessages([]);
    setTopics(new Map());
    setSelection(null);
  };

  const togglePause = () => {
    const next = !pausedRef.current;
    pausedRef.current = next;
    setPaused(next);
  };

  const toggleSample = () => {
    setSelection(null);
    setCollapsed(new Set());
    setSearch('');
    setError('');
    setPubResult(null);
    setSettings(false);
    if (sample) {
      setSample(null);
      setPub(keptPub.current);
      return;
    }
    if (busy) return;
    keptPub.current = pub;
    setPub({ ...EMPTY_PUBLISH, topic: 'home/kitchen/light/set', payload: '{"state":"OFF"}', qos: 1 });
    setSample(sampleSession());
    setSelection({ topic: SAMPLE_SELECTED_TOPIC, seq: null });
  };

  // What is on screen: the example session, or the real one (which stays untouched meanwhile).
  const shownMessages = sample ? sample.messages : messages;
  const shownTopics = sample ? sample.topics : topics;
  const shownSubs = sample ? sample.subs : subs;
  const shownForm = sample ? SAMPLE_CONNECTION : form;

  const exportJson = () => {
    const data = buildLogExport({ broker: sample ? SAMPLE_CONNECTION.url : connectedUrlRef.current || form.url, messages: shownMessages, sample: !!sample });
    const href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = href;
    a.download = `mqtt-log-${sample ? 'example-' : ''}${Date.now()}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(href), 1000);
  };

  // -- profiles ----------------------------------------------------------

  const storeProfiles = (next) => {
    try {
      saveProfiles(storage(), next);
      setError('');
    } catch (e) {
      setError(`Could not save profiles: ${e.message}`);
    }
    setProfiles(loadProfiles(storage()));
  };

  const saveProfile = () => {
    const name = saveName.trim();
    if (!name) {
      setError('Give the profile a name first');
      return;
    }
    const profile = { ...form, name, subscriptions: subs.map(({ filter, qos }) => ({ filter, qos })) };
    storeProfiles([...profiles.filter((p) => p.name !== name), profile].sort((a, b) => a.name.localeCompare(b.name)));
    setProfileName(name);
    setSaveName('');
    logLine(`Profile "${name}" saved (${profile.subscriptions.length} subscriptions; the password is never saved)`);
  };

  const loadProfile = (name) => {
    const p = profiles.find((x) => x.name === name);
    setProfileName(name);
    if (!p) return;
    const { subscriptions, ...fields } = p;
    setForm({ ...defaultForm(), ...fields, clientId: fields.clientId || newClientId(), password: '' });
    if (Array.isArray(subscriptions) && !busy) {
      setSubs(subscriptions
        .filter((s) => !topicFilterError(s?.filter))
        .map((s) => ({ filter: s.filter, qos: [0, 1, 2].includes(s.qos) ? s.qos : 0, granted: null, status: 'inactive' })));
    }
  };

  const deleteProfile = () => {
    if (!profileName || !confirmAction(`Delete the saved profile "${profileName}"?`, 'MQTT')) return;
    storeProfiles(profiles.filter((p) => p.name !== profileName));
    setProfileName('');
  };

  // -- derived view data ---------------------------------------------------

  const q = search.trim().toLowerCase();
  const decoder = useMemo(() => new TextDecoder(), []);
  const matches = (topic, payload) => topic.toLowerCase().includes(q) || decoder.decode(payload).toLowerCase().includes(q);

  const visibleMessages = useMemo(() => {
    const list = q ? shownMessages.filter((m) => matches(m.topic, m.payload)) : shownMessages;
    return list.slice(-500).reverse();
  }, [shownMessages, q]);

  const rows = useMemo(() => {
    const entries = [...shownTopics.values()].filter((e) => !q || matches(e.topic, e.last.payload));
    return buildTopicRows(entries, collapsed);
  }, [shownTopics, q, collapsed]);

  const selectedTopic = selection?.topic ?? null;
  const history = useMemo(
    () => (selectedTopic === null ? [] : shownMessages.filter((m) => m.topic === selectedTopic && m.direction === 'in')),
    [shownMessages, selectedTopic],
  );
  const entry = selectedTopic === null ? undefined : shownTopics.get(selectedTopic);
  const picked = selection?.seq ? shownMessages.find((m) => m.seq === selection.seq) : undefined;
  const message = picked ?? entry?.last ?? null;
  const branch = selectedTopic !== null && !message ? buildTopicRows([...shownTopics.values()]).find((r) => r.path === selectedTopic) : null;

  const lamp = mqttLamp({ sample: !!sample, state: status.state, failed: !!error });
  const mixed = !sample && typeof window !== 'undefined' ? mixedContentWarning(window.location.protocol, form.url) : null;
  const publicBroker = !sample && PUBLIC_BROKER_HOSTS.some((h) => form.url.includes(h));
  const offReason = sample ? SAMPLE_REASON : '';
  const pubReason = sample ? SAMPLE_REASON : connected ? '' : 'Connect first.';

  const selectTopic = (r) => {
    setSelection({ topic: r.path, seq: null });
    if (r.entry) setPub((p) => ({ ...p, topic: r.path }));
  };

  const actions = (
    <>
      {!sample && !busy && <ToolbarButton variant="primary" icon={Plug} label="Connect" onClick={connect} />}
      {!sample && busy && <ToolbarButton icon={Unplug} label={connected ? 'Disconnect' : 'Cancel'} onClick={disconnect} />}
      {sample && <ToolbarButton icon={Plug} label="Connect" disabled title={SAMPLE_REASON} />}
      <ToolbarButton
        variant={sample ? 'primary' : 'ghost'}
        icon={FlaskConical}
        label={sample ? 'Exit example' : 'Load example'}
        onClick={toggleSample}
        disabled={!sample && busy}
        title={!sample && busy ? 'Disconnect first' : undefined}
      />
    </>
  );

  const barField = (label, key, props) => (
    <label className={`flex min-w-0 items-center gap-1.5 ${props.wrap || ''}`}>
      <span className={LABEL}>{label}</span>
      <input aria-label={props.aria} type={props.type} value={shownForm[key]} onChange={setField(key)} disabled={!!sample} autoComplete={props.autoComplete || 'off'} spellCheck={false} placeholder={props.placeholder} className={`${FIELD} ${props.width}`} />
    </label>
  );

  const toolbar = (
    <div role="group" aria-label="Connection profile" className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
      <select aria-label="Saved profile" value={sample ? '' : profileName} disabled={!!sample} onChange={(e) => loadProfile(e.target.value)} className={`${FIELD} max-w-[11rem]`}>
        <option value="">{sample ? 'Example profile' : profiles.length ? 'Choose a profile...' : 'No saved profiles'}</option>
        {profiles.map((p) => <option key={p.name} value={p.name}>{p.name}</option>)}
      </select>
      {barField('Broker', 'url', { aria: 'Broker URL', wrap: 'flex-1 basis-72', width: 'w-full' })}
      {barField('User', 'username', { aria: 'User name', width: 'w-28' })}
      {barField('Password', 'password', { aria: 'Password', type: 'password', autoComplete: 'new-password', width: 'w-28', placeholder: 'not saved' })}
      <ToolbarButton icon={Settings2} label="Settings" active={settings} onClick={() => setSettings((v) => !v)} disabled={!!sample} title={offReason || 'Client id, keep-alive, last will, profiles'} />
    </div>
  );

  const footer = (
    <>
      <span>{shownMessages.length} messages (keeps {MAX_MESSAGES})</span>
      <span>{shownTopics.size} topics{shownTopics.size >= MAX_TOPICS ? ' (limit reached; new topics are not added)' : ''}</span>
      {!sample && (paused || dropped > 0) && <span className="text-amber-300">{paused ? `Paused: ${queued} queued` : 'Running'}{dropped ? `, ${dropped} dropped` : ''}</span>}
      {!sample && !busy && status.detail && <span className="min-w-0 break-all">Last: {status.detail}</span>}
      <span className="ml-auto text-slate-400">{sample ? 'Example data' : connected ? connectedUrlRef.current : 'No broker connection'}</span>
    </>
  );

  return (
    <ProductShell
      title="MQTT Client"
      subtitle="Topic explorer and publisher for MQTT 3.1.1 over WebSocket"
      icon={Radio}
      accent="sky"
      surface="flat"
      brand="MQTT-DESK"
      status={lamp}
      actions={actions}
      toolbar={toolbar}
      footer={footer}
    >
      {sample && (
        <DemoBanner className="shrink-0">Made-up example session under home/ and lab/ on broker.example.com. No broker is connected and nothing can be sent.</DemoBanner>
      )}
      {error && <div role="alert" className="shrink-0 rounded-md border border-rose-500/50 bg-rose-500/10 px-2.5 py-1.5 text-xs text-rose-200">{error}</div>}
      {mixed && <div className="shrink-0 rounded-md border border-amber-500/40 bg-amber-500/10 px-2.5 py-1.5 text-xs text-amber-200">{mixed}</div>}
      {publicBroker && (
        <div className="shrink-0 text-xs text-amber-200">Public test broker: anyone can subscribe to # and read what you publish. Never send secrets.</div>
      )}

      {settings && !sample && (
        <section aria-label="Connection settings" className="grid shrink-0 grid-cols-1 gap-3 border border-slate-800 bg-slate-950/60 p-2.5 text-xs text-slate-300 @md:grid-cols-3">
          <div className="space-y-1.5">
            <span className={LABEL}>Broker presets</span>
            <div className="flex flex-wrap gap-1">
              {PRESETS.map((p) => (
                <button key={p.url} type="button" onClick={() => setForm((f) => ({ ...f, url: p.url }))} className="rounded border border-slate-700 px-1.5 py-0.5 text-slate-200 hover:border-sky-500/60">{p.name}</button>
              ))}
            </div>
            <label className="flex items-center justify-between gap-2">Client id <input aria-label="Client id" value={form.clientId} onChange={setField('clientId')} className={`${FIELD} w-44`} /></label>
            <label className="flex items-center justify-between gap-2">Keep-alive (s) <input aria-label="Keep-alive" value={form.keepAlive} onChange={setField('keepAlive')} className={`${FIELD} w-44`} /></label>
            <label className="flex items-center gap-2"><input type="checkbox" checked={form.cleanSession} onChange={setField('cleanSession')} /> Clean session</label>
          </div>
          <div className="space-y-1.5">
            <label className="flex items-center gap-2"><input type="checkbox" checked={form.willOn} onChange={setField('willOn')} /> <span className={LABEL}>Last will</span></label>
            <p>The broker publishes it if this client drops.</p>
            {form.willOn && (
              <>
                <input aria-label="Will topic" placeholder="will topic" value={form.willTopic} onChange={setField('willTopic')} className={`${FIELD} w-full`} />
                <input aria-label="Will message" placeholder="will message" value={form.willMessage} onChange={setField('willMessage')} className={`${FIELD} w-full`} />
                <div className="flex items-center gap-3">
                  <label>QoS <select aria-label="Will QoS" value={form.willQos} onChange={setField('willQos')} className={FIELD}><option value={0}>0</option><option value={1}>1</option><option value={2}>2</option></select></label>
                  <label className="flex items-center gap-1"><input type="checkbox" checked={form.willRetain} onChange={setField('willRetain')} /> retain</label>
                </div>
              </>
            )}
          </div>
          <div className="space-y-1.5">
            <span className={LABEL}>Profiles</span>
            <div className="flex gap-1">
              <input aria-label="Profile name" placeholder="profile name" value={saveName} onChange={(e) => setSaveName(e.target.value)} className={`${FIELD} flex-1`} />
              <ToolbarButton icon={Save} label="Save" onClick={saveProfile} />
            </div>
            <ToolbarButton icon={Trash2} label="Delete selected" onClick={deleteProfile} disabled={!profileName} />
            <p>A profile keeps the broker, client id, user name, last will and subscriptions. The password is never saved.</p>
          </div>
        </section>
      )}

      <div className="flex min-h-0 flex-col @md:min-h-[32rem] @md:flex-1">
        <SplitPane
          initial={0.37}
          min={240}
          left={(
            <>
              <TopicTree
                rows={rows}
                total={shownTopics.size}
                selected={selectedTopic}
                collapsed={collapsed}
                search={search}
                onSearch={setSearch}
                onSelect={selectTopic}
                onExpandAll={() => setCollapsed(new Set())}
                onCollapseAll={() => setCollapsed(branchPaths(shownTopics.keys()))}
                onToggle={(path) => setCollapsed((prev) => {
                  const next = new Set(prev);
                  if (next.has(path)) next.delete(path); else next.add(path);
                  return next;
                })}
              />
              <Subscriptions subs={shownSubs} filter={subFilter} qos={subQos} onFilter={setSubFilter} onQos={setSubQos} onAdd={addSubscription} onRemove={removeSubscription} disabledReason={offReason} />
            </>
          )}
          right={(
            <>
              <section aria-label="Selected topic" className={`flex shrink-0 flex-col overflow-auto border border-slate-800 bg-slate-950/60 @md:min-h-0 @md:flex-1 @md:shrink ${message ? 'h-[28rem] @md:h-auto' : ''}`}>
                {message ? (
                  <TopicDetail
                    topic={message.topic}
                    message={message}
                    latest={!picked}
                    history={history}
                    count={entry?.count ?? history.length}
                    mode={payloadMode}
                    onMode={setPayloadMode}
                    onPick={(seq) => setSelection({ topic: message.topic, seq })}
                    onCopy={(text) => navigator.clipboard?.writeText(text).catch(() => setError('The browser blocked the clipboard.'))}
                    onUse={() => { setPub((p) => ({ ...p, topic: message.topic })); setTab('publish'); }}
                    onClearRetained={() => clearRetained(message.topic)}
                    clearReason={pubReason}
                  />
                ) : (
                  <EmptyState
                    icon={Radio}
                    title={branch ? branch.path || '(empty level)' : shownMessages.length ? 'Pick a topic' : 'No messages yet'}
                    body={branch
                      ? `${branch.topics} topics and ${branch.messages} messages below this level. Open it in the tree and pick a topic.`
                      : shownMessages.length
                        ? 'Select a topic in the tree, or a row in the message log, to see its value and history.'
                        : 'Enter your broker URL above, press Connect, then subscribe to a topic filter. No broker to hand? Load the example session.'}
                    action={!shownMessages.length && !busy ? <ToolbarButton icon={FlaskConical} label="Load example" onClick={toggleSample} /> : null}
                  />
                )}
              </section>

              <section aria-label="Dock" className={`flex shrink-0 flex-col border border-slate-800 bg-slate-950/60 ${tallDock ? 'h-[26rem]' : 'h-52'}`}>
                <div className="flex shrink-0 flex-wrap items-center gap-1 border-b border-slate-800 bg-slate-900/70 px-1.5 py-1">
                  {TABS.map(([key, label]) => (
                    <ToolbarButton key={key} label={label} active={tab === key} onClick={() => setTab(key)} />
                  ))}
                  <span className="ml-auto flex flex-wrap items-center gap-1">
                    <ToolbarButton icon={paused ? Play : Pause} label={paused ? 'Resume' : 'Pause'} onClick={togglePause} disabled={!!sample} title={offReason || 'Hold incoming messages'} />
                    <ToolbarButton icon={Download} label="Export JSON" onClick={exportJson} disabled={shownMessages.length === 0} />
                    <ToolbarButton icon={Trash2} title="Clear messages and topics" onClick={clearAll} disabled={!!sample} />
                    <ToolbarButton icon={tallDock ? Minimize2 : Maximize2} title={tallDock ? 'Shorter panel' : 'Taller panel'} onClick={() => setTallDock((v) => !v)} />
                  </span>
                </div>
                <div className="min-h-0 flex-1 overflow-auto">
                  {tab === 'publish' && <PublishPanel value={pub} onChange={setPub} onPublish={publish} primary={connected && !sample} disabledReason={pubReason} result={pubResult} />}
                  {tab === 'log' && (
                    <MessageLog
                      messages={visibleMessages}
                      selectedSeq={message?.seq}
                      onPick={(m) => setSelection({ topic: m.topic, seq: m.seq })}
                      empty={shownMessages.length ? 'No messages match the filter.' : 'No messages yet.'}
                    />
                  )}
                  {tab === 'session' && <SessionLog lines={sample ? sample.log : sessionLog} />}
                  {tab === 'guide' && <Guide onPick={setSubFilter} disabledReason={offReason} />}
                </div>
              </section>
            </>
          )}
        />
      </div>
    </ProductShell>
  );
}
