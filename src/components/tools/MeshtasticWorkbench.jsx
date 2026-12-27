import React, { useEffect, useRef, useState } from 'react';
import {
  Activity, FlaskConical, Layers, List, Map as MapIcon, MessageSquare, Plug, Radio, RefreshCw, Settings2, Terminal, Unplug, Users,
} from 'lucide-react';
import { ProductShell, ToolbarButton } from '../common/product';
import { DemoBanner } from '../common/DemoNotice';
import { useOptionalSerial } from '../../context/SerialContext';
import {
  BROADCAST_NUM, HEARTBEAT_INTERVAL_MS, MESHTASTIC_BAUD, FrameParser, appendConsoleText, applyFromRadio, beginSync,
  buildHeartbeatFrame, buildTextFrame, createSession, decodeFromRadioPayload,
  nodeIdFromNum, recordOutgoingText, summarizeChannels, summarizeNodes,
} from '../../utils/meshtastic.js';
import { listConversations, conversationKey, loraSummary, packetsToCsv, rangeBearing } from '../../utils/meshtastic/view.js';
import { buildSampleSession } from '../../data/samples/meshtasticSample.js';
import {
  ChannelsView, ConfigView, LogView, MapView, MessagesView, NodeGlyph, NodesView, PacketsView, TelemetryView,
  downloadFile, formatBattery,
} from './MeshtasticViews';

const TABS = [
  ['nodes', 'Nodes', Users],
  ['messages', 'Messages', MessageSquare],
  ['map', 'Map', MapIcon],
  ['channels', 'Channels', Layers],
  ['telemetry', 'Telemetry', Activity],
  ['config', 'Config', Settings2],
  ['packets', 'Packets', List],
  ['log', 'Device log', Terminal],
];

const SAMPLE_REASON = 'Sample device: nothing is transmitted. Exit the sample to use a radio.';
const SYNC_WAIT_MS = 15000;

/** initialSample / initialTab exist for tests and deep links. */
export default function MeshtasticWorkbench({ onLogMessage, initialSample = false, initialTab = 'nodes' }) {
  const serial = useOptionalSerial();
  const serialRef = useRef(serial);
  serialRef.current = serial;
  const logRef = useRef(onLogMessage);
  logRef.current = onLogMessage;

  const sessionRef = useRef(null);
  if (sessionRef.current === null) sessionRef.current = createSession();
  const parserRef = useRef(null);
  if (parserRef.current === null) parserRef.current = new FrameParser();
  const pendingSyncRef = useRef(false);
  const renderScheduled = useRef(false);
  const linkedBoardRef = useRef(null);
  const [version, setVersion] = useState(0);
  const sampleRef = useRef(null);
  const [sample, setSample] = useState(initialSample);
  if (initialSample && sampleRef.current === null) sampleRef.current = buildSampleSession();
  const [tab, setTab] = useState(initialTab);
  const [drafts, setDrafts] = useState({});
  const [target, setTarget] = useState('broadcast');
  const [channelIndex, setChannelIndex] = useState(0);
  const [notice, setNotice] = useState(null);
  const [selected, setSelected] = useState(null);
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState('heard');

  const log = (text, level = 'info') => {
    if (typeof logRef.current === 'function') logRef.current(text, level);
  };

  // Radio traffic arrives in many small chunks; coalesce re-renders.
  const refresh = () => {
    if (renderScheduled.current) return;
    renderScheduled.current = true;
    setTimeout(() => {
      renderScheduled.current = false;
      setVersion((v) => v + 1);
    }, 80);
  };

  const live = sessionRef.current;
  const session = sample && sampleRef.current ? sampleRef.current : live;
  const phase = live.phase;
  const isConnected = !!serial?.isConnected;
  const sessionLabel = !isConnected ? 'NOT CONNECTED' : phase === 'ready' ? 'READY' : phase === 'syncing' ? 'SYNCING' : 'CONNECTED';
  const lamp = sample
    ? { state: 'idle', label: 'SAMPLE' }
    : { state: !isConnected ? 'offline' : phase === 'ready' ? 'ready' : phase === 'syncing' ? 'busy' : 'idle', label: sessionLabel };

  // Receive path: every chunk from the shared port goes through the frame parser.
  const subscribeRx = serial?.subscribeRx;
  useEffect(() => {
    if (typeof subscribeRx !== 'function') return undefined;
    const onBytes = (bytes, boardId) => {
      const boundId = linkedBoardRef.current || serialRef.current?.activeBoardId;
      if (boardId && boundId && boardId !== boundId) return;
      const state = sessionRef.current;
      const before = state.phase;
      for (const ev of parserRef.current.push(bytes)) {
        if (ev.type === 'log') {
          appendConsoleText(state, ev.text);
          continue;
        }
        const res = decodeFromRadioPayload(ev.payload);
        if (!res.ok) {
          state.counters.decodeErrors++;
          state.logs.push({ time: Date.now(), kind: 'sys', text: `Undecodable frame (${ev.payload.length} bytes): ${res.error}` });
          continue;
        }
        applyFromRadio(state, res.message);
      }
      if (before !== 'ready' && state.phase === 'ready') {
        log(`Meshtastic: config sync complete (${state.nodes.size} nodes, ${state.channels.size} channels).`, 'success');
      }
      refresh();
    };
    return subscribeRx(onBytes);
    // subscribeRx is stable in SerialContext; the handler reads only refs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [subscribeRx]);

  const sendFrame = async (frame) => {
    const s = serialRef.current;
    if (!s?.isConnected) return false;
    await s.sendRawBytes(frame);
    return true;
  };

  const startSync = async () => {
    // Messages, packets and console history survive a re-sync of the same device.
    const { state, frame } = beginSync(Math.random, sessionRef.current);
    sessionRef.current = state;
    linkedBoardRef.current = serialRef.current?.activeBoardId || null;
    parserRef.current.reset();
    setNotice(null);
    const ok = await sendFrame(frame);
    if (!ok) {
      state.phase = 'idle';
      setNotice('The port is not connected, so the config request was not sent.');
    } else {
      log('Meshtastic: config requested (want_config_id sent).', 'sys');
    }
    refresh();
  };

  // Connect first when needed; the sync starts from the effect below, once the
  // port reports connected and the context value is fresh.
  const connectAndSync = async () => {
    const s = serialRef.current;
    if (!s) return;
    if (s.isConnected) {
      await startSync();
      return;
    }
    pendingSyncRef.current = true;
    try {
      await s.connect();
      // A cancelled port chooser must not leave a sync armed for some later connect.
      setTimeout(() => {
        if (!serialRef.current?.isConnected) pendingSyncRef.current = false;
      }, 500);
    } catch (err) {
      pendingSyncRef.current = false;
      setNotice(`Connect failed: ${err?.message || err}`);
    }
  };

  useEffect(() => {
    if (isConnected && pendingSyncRef.current) {
      pendingSyncRef.current = false;
      startSync();
    }
    if (!isConnected && sessionRef.current.phase !== 'idle') {
      const state = sessionRef.current;
      state.phase = 'idle';
      state.logs.push({ time: Date.now(), kind: 'sys', text: 'Port disconnected. Data shown is from the last session.' });
      refresh();
    }
    // startSync only reads refs; re-running on isConnected changes is the intent.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isConnected]);

  // Keep the link warm while a session is ready.
  useEffect(() => {
    if (!isConnected || phase !== 'ready') return undefined;
    const id = setInterval(() => {
      sendFrame(buildHeartbeatFrame()).catch(() => {});
    }, HEARTBEAT_INTERVAL_MS);
    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isConnected, phase]);

  // Another board became active: this session belongs to the old one, so stop before
  // a message could leave through the wrong radio.
  const activeBoardId = serial?.activeBoardId;
  useEffect(() => {
    const linked = linkedBoardRef.current;
    if (!linked || !activeBoardId || activeBoardId === linked) return;
    linkedBoardRef.current = null;
    sessionRef.current.phase = 'idle';
    setNotice('Another board became active. Sync again before sending; the data shown is from the previous board.');
    refresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeBoardId]);

  useEffect(() => {
    if (phase !== 'syncing') return undefined;
    const id = setTimeout(() => setNotice('No reply to the config request yet. Check the Device log, that the port is at 115200 baud, and that no other app is using the radio.'), SYNC_WAIT_MS);
    return () => { clearTimeout(id); setNotice((n) => (n && n.startsWith('No reply') ? null : n)); };
  }, [phase, live]);

  // Keep "last heard" ages moving while nothing arrives.
  useEffect(() => {
    const id = setInterval(() => setVersion((v) => v + 1), 15000);
    return () => clearInterval(id);
  }, []);

  const disconnect = async () => {
    const s = serialRef.current;
    if (s?.disconnect) await s.disconnect();
  };

  const draftKey = target === 'broadcast' ? `c${channelIndex}` : `n${target}`;
  const draft = drafts[draftKey] || '';
  const setDraft = (value) => setDrafts((d) => ({ ...d, [draftKey]: value }));

  // Reading a thread clears its unread badge.
  useEffect(() => {
    if (tab !== 'messages') return;
    let changed = false;
    for (const m of session.messages) {
      if (m.unread && conversationKey(m) === draftKey) { m.unread = false; changed = true; }
    }
    if (changed) setVersion((v) => v + 1);
  }, [tab, draftKey, session, version]);

  const sendText = async () => {
    if (sample) return;
    const text = draft.trim();
    const state = sessionRef.current;
    if (!text) return;
    if (!isConnected) {
      setNotice('Connect to a device before sending.');
      return;
    }
    if (state.phase !== 'ready') {
      setNotice('Wait for the config sync to finish before sending.');
      return;
    }
    const to = target === 'broadcast' ? BROADCAST_NUM : Number(target);
    let built;
    try {
      built = buildTextFrame({ text, to, channel: channelIndex });
    } catch (err) {
      setNotice(`Message not sent: ${err.message}`);
      return;
    }
    try {
      await sendFrame(built.frame);
    } catch (err) {
      setNotice(`Write failed: ${err?.message || err}`);
      return;
    }
    recordOutgoingText(state, { id: built.packetId, to, channel: channelIndex, text });
    setDraft('');
    setNotice(null);
    refresh();
  };

  const clearLog = () => {
    session.logs = [];
    session.logTail = '';
    setVersion((v) => v + 1);
  };
  const clearPackets = () => {
    session.packets = [];
    setVersion((v) => v + 1);
  };

  const toggleSample = () => {
    sampleRef.current = sample ? null : buildSampleSession();
    setSample(!sample);
    setSelected(null);
    setQuery('');
    setTarget('broadcast');
    setChannelIndex(0);
    setDrafts({});
    setNotice(null);
  };

  const rows = summarizeNodes(session);
  const myNode = rows.find((n) => n.isMe);
  const nodes = rows.map((n) => {
    const r = n.isMe ? null : rangeBearing(myNode?.position, n.position);
    return { ...n, distance: r ? r.metres : null, bearing: r ? r.bearing : null };
  });
  const channels = summarizeChannels(session);
  const peers = nodes.filter((n) => !n.isMe);
  const myFirmware = session.metadata?.firmware_version || '';
  const lora = loraSummary(session.config.lora);
  const conversations = listConversations(session.messages, channels, target === 'broadcast' ? null : Number(target));
  const unread = session.messages.filter((m) => m.unread).length;
  const selectedNum = selected ?? myNode?.num ?? null;
  const prefix = sample ? 'sample-' : '';

  const openThread = (c) => {
    if (c.direct) setTarget(String(c.ref));
    else { setTarget('broadcast'); setChannelIndex(c.ref); }
  };
  const messageNode = (num) => { setTarget(String(num)); setTab('messages'); };
  const showOnMap = (num) => { setSelected(num); setTab('map'); };

  if (!serial) {
    return (
      <div className="p-3 text-xs text-slate-300">
        The Meshtastic client uses the app's shared serial port. Open it from the app shell.
      </div>
    );
  }

  const sampleButton = (
    <ToolbarButton icon={FlaskConical} label={sample ? 'Exit sample' : 'Sample device'} onClick={toggleSample} />
  );
  const actions = (
    <>
      {(sample || !isConnected) && (
        <ToolbarButton variant={sample ? 'ghost' : 'primary'} icon={Plug} label="CONNECT & SYNC" onClick={connectAndSync} disabled={sample} title={sample ? SAMPLE_REASON : 'Open the serial port and read the radio'} />
      )}
      {!sample && isConnected && (
        <>
          <ToolbarButton variant={phase === 'idle' ? 'primary' : 'ghost'} icon={RefreshCw} label="Re-sync config" onClick={startSync} />
          <ToolbarButton icon={Unplug} label="Disconnect" onClick={disconnect} />
        </>
      )}
      {sampleButton}
    </>
  );

  const chip = (label, value) => (
    <span className="whitespace-nowrap"><span className="text-slate-400">{label} </span><b className="text-slate-100">{value}</b></span>
  );
  const toolbar = (
    <div role="group" aria-label="This radio" className="flex flex-wrap items-center gap-x-4 gap-y-1">
      {myNode ? (
        <>
          <span className="flex min-w-0 items-center gap-2">
            <NodeGlyph node={myNode} size={26} />
            <b className="truncate text-sm text-slate-50">{myNode.longName || myNode.id}</b>
          </span>
          {chip('ID', myNode.id)}
          {myFirmware && chip('FW', myFirmware)}
          {lora.region && chip('Region', lora.region)}
          {lora.preset && chip('Preset', lora.preset)}
          {myNode.battery !== null && chip('Power', formatBattery(myNode.battery))}
          {chip('Nodes', nodes.length)}
        </>
      ) : (
        <span className="text-slate-300">{live.myNum !== null ? `My node ${nodeIdFromNum(live.myNum)}` : 'No radio read yet. Serial API, 115200 baud, over the shared port. Config is read-only.'}</span>
      )}
    </div>
  );

  return (
    <ProductShell
      title="Meshtastic Client"
      subtitle="LoRa mesh nodes, messages, map and radio config over USB serial"
      icon={Radio}
      accent="teal"
      surface="grid"
      brand="MESH-NODE"
      status={lamp}
      actions={actions}
      toolbar={toolbar}
      footer={(
        <>
          <span>frames <b className="text-slate-100">{session.counters.frames}</b></span>
          <span>packets <b className="text-slate-100">{session.counters.packets}</b> ({session.counters.encrypted} encrypted, not decoded)</span>
          <span>decode errors <b className={session.counters.decodeErrors ? 'text-amber-300' : 'text-slate-100'}>{session.counters.decodeErrors}</b></span>
          <span>undecoded config fields <b className="text-slate-100">{session.configUnknown.length}</b></span>
          {session.rebooted && <span className="text-amber-300">device rebooted during this session</span>}
        </>
      )}
    >
      {sample && (
        <DemoBanner className="shrink-0 !py-1.5">Sample mesh: invented nodes and messages at an open-ocean position. No radio is used and nothing can be sent.</DemoBanner>
      )}
      {notice && <div role="alert" className="shrink-0 rounded-lg border border-amber-500/50 bg-amber-500/10 p-2 font-bold text-amber-200">{notice}</div>}
      {!sample && isConnected && serial.baudRate && Number(serial.baudRate) !== MESHTASTIC_BAUD && (
        <div role="alert" className="shrink-0 rounded-lg border border-amber-500/50 bg-amber-500/10 p-2 text-amber-200">The shared port is set to {serial.baudRate} baud. Meshtastic uses {MESHTASTIC_BAUD}: change it in the serial controls and reconnect.</div>
      )}

      <div className="flex min-h-0 flex-1 flex-col gap-2 @3xl:flex-row">
        <div role="tablist" aria-label="Views" className="flex shrink-0 flex-wrap gap-1 @3xl:w-32 @3xl:flex-col @3xl:flex-nowrap">
          {TABS.map(([id, label, Icon]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              onClick={() => setTab(id)}
              className={`flex items-center gap-2 rounded-md border px-2 py-1.5 text-xs font-bold ${tab === id ? 'border-teal-500/40 bg-teal-500/15 text-teal-300' : 'border-slate-800 bg-slate-950 text-slate-300 hover:text-slate-50'}`}
            >
              <Icon aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
              <span>{label}</span>
              {id === 'messages' && unread > 0 && <span aria-label={`${unread} unread`} className="ml-auto rounded-full bg-teal-400 px-1.5 text-slate-950">{unread}</span>}
            </button>
          ))}
        </div>
        <div role="tabpanel" className="flex min-h-[22rem] min-w-0 flex-1 flex-col @3xl:min-h-0">
          {tab === 'nodes' && (
            <NodesView
              nodes={nodes} selected={selectedNum} onSelect={setSelected} query={query} onQuery={setQuery} sort={sort} onSort={setSort}
              onExport={() => downloadFile(`${prefix}meshtastic-nodes.json`, JSON.stringify(rows, null, 2), 'application/json')}
              onMessage={messageNode} onShowMap={showOnMap} empty={sampleButton}
            />
          )}
          {tab === 'messages' && (
            <MessagesView
              session={session} conversations={conversations} activeKey={draftKey} onOpen={openThread} peers={peers} channels={channels}
              target={target} setTarget={setTarget} channelIndex={channelIndex} setChannelIndex={setChannelIndex}
              draft={draft} setDraft={setDraft} onSend={sendText}
              canSend={!sample && phase === 'ready' && isConnected}
              sendReason={sample ? SAMPLE_REASON : !isConnected ? 'Connect to a radio to send.' : phase !== 'ready' ? 'Sync the config to send.' : ''}
            />
          )}
          {tab === 'map' && <MapView nodes={nodes} selected={selectedNum} onSelect={setSelected} sample={sample} />}
          {tab === 'channels' && <ChannelsView channels={channels} lora={session.config.lora} />}
          {tab === 'telemetry' && <TelemetryView session={session} nodes={nodes} />}
          {tab === 'config' && <ConfigView session={session} />}
          {tab === 'packets' && (
            <PacketsView session={session} onClear={clearPackets} onExport={(list) => downloadFile(`${prefix}meshtastic-packets.csv`, packetsToCsv(list), 'text/csv')} />
          )}
          {tab === 'log' && <LogView session={session} onClear={clearLog} />}
        </div>
      </div>
    </ProductShell>
  );
}
