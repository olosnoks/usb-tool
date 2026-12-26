import React, { useState, useEffect, useRef, useMemo } from 'react';
import {
  Activity, AlertTriangle, ChevronLeft, ChevronRight, Crosshair, Download, FileUp, FlaskConical,
  Maximize2, Play, Save, Unplug, Upload, Usb, ZoomIn, ZoomOut
} from 'lucide-react';
import { SAMPLE_RATES, SumpAnalyzer, Fx2LogicAnalyzer } from '../../utils/logicAnalyzerDriver';
import {
  DECODERS, runStack, serializeLogicSession, parseLogicSession, estimateBaud, findTrigger,
  exportVcd, importVcdFile, exportSigrok, importSigrok
} from '../../utils/logicDecoders';
import {
  applySoftwareTrigger, describeTriggers, findSoftwareTrigger, isAnalyzerGone, logicLamp, nextTriggerKind,
  setChannelTrigger, sumpTriggerFrom
} from '../../utils/logicAnalyzerView';
import { buildLogicSample } from '../../data/samples/logic-analyzerSample';
import { SerialLink } from '../../utils/serialLink';
import { parseIntelHex } from '../../utils/firmwareParser';
import { useSessionError } from '../../utils/sessionLog';
import { DemoBanner } from '../common/DemoNotice';
import { ProductShell, EmptyState, SplitPane, Toolbar, ToolbarButton, ToolbarSeparator } from '../common/product';
import Timeline from './logicAnalyzer/Timeline';
import { DecoderSettings, ResultsPane, field } from './logicAnalyzer/views';
import { fmtHz, fmtTime } from './logicAnalyzer/format';

const makeChannels = (count, prev = []) => Array.from({ length: count }, (_, i) => ({ id: i, name: prev[i]?.name || `D${i}` }));
const DEPTHS = [1024, 4096, 10000, 25000, 50000, 100000, 250000, 1000000];
const SAMPLE_REASON = 'Sample capture: exit the sample to use hardware.';
const MAX_SOFT_TRIGGER = 4_000_000;

let decoderSeq = 0;
/** One decoder row: its protocol, channel mapping, options and stacked decoder. */
function makeDecoder(id, { channels, params, stackId = '' } = {}) {
  decoderSeq += 1;
  return {
    key: `dec${decoderSeq}`, id, stackId,
    channels: { ...DECODERS[id].channels, ...channels },
    params: { ...DECODERS[id].params, ...params }
  };
}

function runDecoder(dec, samples, rate) {
  const fail = (e) => [{ type: 'error', start: 0, end: 0, kind: 'error', label: e.message }];
  const def = DECODERS[dec.id];
  let items = [];
  if (samples.length) {
    try { items = def.run(samples, dec.channels, dec.params, rate); } catch (e) { items = fail(e); }
  }
  const stackDef = def.stack?.find((x) => x.id === dec.stackId) || null;
  let stacked = [];
  if (stackDef && items.length) {
    try { stacked = runStack(dec.id, stackDef.id, items, dec.params); } catch (e) { stacked = fail(e); }
  }
  return { ...dec, channelsMap: dec.channels, items, stackDef, stacked, errors: items.filter((d) => d.kind === 'error').length };
}

/** Everything the screen holds while the sample capture is open. */
function sampleState() {
  const s = buildLogicSample();
  return {
    samples: s.samples,
    rate: s.sampleRate,
    channels: s.names.map((name, id) => ({ id, name })),
    decoders: s.decoders.map((d) => makeDecoder(d.id, d)),
    origin: { kind: 'sample', label: 'Sample capture: I2C and UART' },
    zoom: s.samples.length / 6000, // the first 1.5 ms, so the decoded bytes are readable
    cursors: [240, 280] // one SCL period
  };
}

const downloadBlob = (data, name, type = 'application/octet-stream') => {
  const url = URL.createObjectURL(new Blob([data], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};

export default function LogicAnalyzerWorkbench({ initialSample = false }) {
  const [init] = useState(() => (initialSample ? sampleState() : null));
  const [sampleRate, setSampleRate] = useState(4000000); // 4 MHz
  const [sampleDepth, setSampleDepth] = useState(25000);
  const [isCapturing, setIsCapturing] = useState(false);
  // What Run talks to: null (nothing), 'sump' or 'fx2'.
  const [source, setSource] = useState(null);
  const [deviceLabel, setDeviceLabel] = useState('');
  // Where the capture on screen came from: { kind: 'device' | 'file' | 'sample', label }.
  const [origin, setOrigin] = useState(init?.origin ?? null);
  const [unplugged, setUnplugged] = useState(false);
  const [needsFirmware, setNeedsFirmware] = useState(false);
  const [error, setError] = useSessionError('Logic Analyzer');
  const [notice, setNotice] = useState('');
  const [progress, setProgress] = useState(0);
  const [triggers, setTriggers] = useState({});
  const [preTrigger, setPreTrigger] = useState(10); // percent of the capture before the trigger
  const [wideFx2, setWideFx2] = useState(false);
  const [triggerIndex, setTriggerIndex] = useState(null);
  const [maxSamples, setMaxSamples] = useState(null);
  const [captureRate, setCaptureRate] = useState(init?.rate ?? null); // rate of the capture on screen
  const sumpRef = useRef(null);
  const fx2Ref = useRef(null);
  const fwInputRef = useRef(null);
  const importRef = useRef(null);
  const sessionRef = useRef(null);

  // Digital sample buffer: Uint8Array for up to 8 channels, Uint16Array / Uint32Array for wider devices. Empty until a capture.
  const [samples, setSamples] = useState(() => init?.samples ?? new Uint8Array(0));
  const [channels, setChannels] = useState(() => init?.channels ?? makeChannels(8));
  const channelCount = channels.length;

  const [hideIdle, setHideIdle] = useState(!!init);
  const [decoders, setDecoders] = useState(() => init?.decoders ?? [makeDecoder('i2c')]);
  const [activeKey, setActiveKey] = useState(null);

  // View: `zoom` 1 shows the whole capture; `viewOffset` is the first visible sample.
  const [zoomLevel, setZoomLevel] = useState(init?.zoom ?? 1);
  const [viewOffset, setViewOffset] = useState(0);
  const [cursorA, setCursorA] = useState(init?.cursors[0] ?? 0);
  const [cursorB, setCursorB] = useState(init?.cursors[1] ?? 0);

  // Software search over the captured buffer.
  const [search, setSearch] = useState({ kind: 'rising', channel: 0, mask: '03', value: '01', maxWidth: 2 });

  const rate = captureRate || sampleRate;
  const visibleSamples = Math.max(50, Math.floor(samples.length / zoomLevel) || 1200);
  const sampleMode = origin?.kind === 'sample';

  const results = useMemo(() => decoders.map((d) => runDecoder(d, samples, rate)), [decoders, samples, rate]);
  const active = results.find((r) => r.key === activeKey) || results[0] || null;
  const lanes = useMemo(() => results.flatMap((r) => [
    { key: r.key, label: DECODERS[r.id].label, items: r.items },
    ...(r.stackDef ? [{ key: `${r.key}-stack`, label: r.stackDef.label, items: r.stacked }] : [])
  ]), [results]);

  // Bits that change anywhere in the capture: the rest are idle probes.
  const busyBits = useMemo(() => {
    let bits = 0;
    for (let i = 1; i < samples.length; i++) bits |= samples[i] ^ samples[i - 1];
    return bits >>> 0;
  }, [samples]);
  const shownChannels = useMemo(
    () => (hideIdle && busyBits ? channels.filter((c) => (busyBits >>> c.id) & 1) : channels),
    [channels, hideIdle, busyBits]
  );

  const patchActive = (patch) => {
    if (!active) return;
    setDecoders((prev) => prev.map((d) => (d.key === active.key ? { ...d, ...patch(d) } : d)));
  };
  const updateDecoder = (part, key, value) => patchActive((d) => ({ [part]: { ...d[part], [key]: value } }));

  const clampOffset = (o, vis = visibleSamples) => Math.max(0, Math.min(Math.max(0, samples.length - vis), Math.round(o)));
  const centerOn = (sample, vis = visibleSamples) => setViewOffset(clampOffset(sample - vis / 2, vis));
  const zoomBy = (factor) => {
    const maxZoom = Math.max(1, samples.length / 50);
    const next = Math.min(maxZoom, Math.max(1, zoomLevel * factor));
    const vis = Math.max(50, Math.floor(samples.length / next));
    const mid = viewOffset + visibleSamples / 2;
    setZoomLevel(next);
    setViewOffset(clampOffset(mid - vis / 2, vis));
  };
  const zoomToCursors = () => {
    const span = Math.max(50, Math.abs(cursorB - cursorA) * 1.2);
    const next = Math.max(1, samples.length / span);
    const vis = Math.max(50, Math.floor(samples.length / next));
    setZoomLevel(next);
    setViewOffset(clampOffset((cursorA + cursorB) / 2 - vis / 2, vis));
  };

  const jumpTo = (sample) => {
    setCursorA(sample);
    // Zoom in enough that the spot is readable, then center on it.
    if (visibleSamples > 4000 && samples.length > 4000) {
      setZoomLevel(samples.length / 4000);
      centerOn(sample, 4000);
    } else centerOn(sample);
  };

  const runSearch = (direction) => {
    const from = cursorA || (direction > 0 ? 0 : samples.length);
    const hit = findTrigger(samples, {
      kind: search.kind,
      channel: Number(search.channel),
      mask: parseInt(search.mask, 16) || 0,
      value: parseInt(search.value, 16) || 0,
      maxWidth: Number(search.maxWidth) || 1,
      from,
      direction
    });
    if (hit < 0) setNotice(`No ${search.kind} found ${direction > 0 ? 'after' : 'before'} cursor A.`);
    else { setNotice(''); jumpTo(hit); }
  };

  const findTriggerCondition = () => {
    const hit = findSoftwareTrigger(samples, triggers, 0);
    if (hit < 0) setNotice('The trigger condition does not occur in this capture.');
    else { setNotice(`Trigger condition first met at ${fmtTime(hit / rate)}; cursor A is there.`); jumpTo(hit); }
  };

  const loadSamples = (buf, rateHz, count, from, trigger = null) => {
    setChannels((prev) => makeChannels(count, prev));
    setOrigin(from);
    setTriggerIndex(trigger);
    setSamples(buf);
    setCaptureRate(rateHz);
    setZoomLevel(1);
    setViewOffset(0);
    setCursorA(0);
    setCursorB(Math.min(buf.length - 1, Math.round(buf.length / 10)));
  };
  const nameChannels = (names) => setChannels((prev) => prev.map((c, i) => ({ ...c, name: names?.[i] || `D${i}` })));
  const clearCapture = () => {
    setSamples(new Uint8Array(0));
    setCaptureRate(null);
    setTriggerIndex(null);
    setOrigin(null);
    setZoomLevel(1);
    setViewOffset(0);
  };

  const loadSample = () => {
    const s = sampleState();
    setError(''); setNotice(''); setUnplugged(false);
    loadSamples(s.samples, s.rate, s.channels.length, s.origin);
    setChannels(s.channels);
    setDecoders(s.decoders);
    setActiveKey(s.decoders[0].key);
    setTriggers({});
    setHideIdle(true);
    setZoomLevel(s.zoom);
    setCursorA(s.cursors[0]);
    setCursorB(s.cursors[1]);
  };
  const exitSample = () => {
    clearCapture();
    setNotice('');
    setChannels(makeChannels(8));
    setDecoders([makeDecoder('i2c')]);
    setTriggers({});
    setHideIdle(false);
  };

  const closeSources = async () => {
    setNeedsFirmware(false);
    if (sumpRef.current) {
      const { la, link } = sumpRef.current;
      sumpRef.current = null;
      await la.reset();
      await link.close();
    }
    if (fx2Ref.current) {
      const la = fx2Ref.current;
      fx2Ref.current = null;
      await la.close();
    }
  };

  const handleDisconnect = async () => {
    await closeSources();
    setSource(null);
    setDeviceLabel('');
    setMaxSamples(null);
    clearCapture();
  };

  // A pulled cable: keep what was captured, drop the link and say so.
  const lost = useRef(null);
  lost.current = (target) => {
    if (!isAnalyzerGone(target, { fx2: fx2Ref.current, sump: sumpRef.current })) return;
    closeSources().catch(() => {});
    setSource(null);
    setDeviceLabel('');
    setMaxSamples(null);
    setIsCapturing(false);
    setUnplugged(true);
    setError('The analyzer was unplugged. The last capture is still on screen; connect again to run.');
  };
  useEffect(() => {
    const onUsb = (e) => lost.current(e.device);
    const onSerial = (e) => lost.current(e.port || e.target);
    navigator.usb?.addEventListener?.('disconnect', onUsb);
    navigator.serial?.addEventListener?.('disconnect', onSerial);
    return () => {
      navigator.usb?.removeEventListener?.('disconnect', onUsb);
      navigator.serial?.removeEventListener?.('disconnect', onSerial);
    };
  }, []);

  const handleConnectSump = async () => {
    setError(''); setNotice(''); setUnplugged(false);
    try {
      await closeSources();
      const owner = { name: 'Logic Analyzer', release: () => handleDisconnect() };
      const link = await SerialLink.request(owner, { baudRate: 115200 });
      const la = new SumpAnalyzer(link);
      try {
        const id = await la.identify();
        sumpRef.current = { la, link };
        setSource('sump');
        setDeviceLabel(`SUMP: ${id.name || 'device'} · ${id.channels} ch${id.maxSamples ? ` · ${id.maxSamples.toLocaleString()} samples max` : ''}${id.maxSampleRate ? ` · max ${id.maxSampleRate / 1e6} MS/s` : ''}`);
        clearCapture();
        setChannels((prev) => makeChannels(id.channels, prev));
        setMaxSamples(id.maxSamples || null);
        if (id.maxSamples && sampleDepth > id.maxSamples) setSampleDepth(id.maxSamples);
      } catch (e) {
        await link.close();
        throw e;
      }
    } catch (err) {
      setError(err.message);
    }
  };

  const handleConnectFx2 = async () => {
    setError(''); setNotice(''); setUnplugged(false);
    try {
      await closeSources();
      const la = await Fx2LogicAnalyzer.request();
      await la.open();
      if (la.needsFirmware) {
        fx2Ref.current = la;
        setNeedsFirmware(true);
        setSource(null);
        setNotice('This board has no fx2lafw firmware loaded yet. Load the fx2lafw .fw file for it (sigrok-firmware-fx2lafw, e.g. fx2lafw-saleae-logic.fw).');
        return;
      }
      const fw = await la.start();
      fx2Ref.current = la;
      setSource('fx2');
      setDeviceLabel(`fx2lafw ${fw} · ${la.device.productName || 'FX2 analyzer'}`);
      clearCapture();
    } catch (err) {
      setError(`${err.message}${/Access denied|claim/i.test(err.message) ? ' On Windows the board needs the WinUSB driver (install it with Zadig).' : ''}`);
    }
  };

  const handleFirmwareFile = (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !fx2Ref.current) return;
    const reader = new FileReader();
    reader.onload = async (ev) => {
      try {
        const bytes = new Uint8Array(ev.target.result);
        const isHex = /\.(hex|ihx)$/i.test(file.name);
        const image = isHex ? parseIntelHex(new TextDecoder().decode(bytes)) : bytes;
        await fx2Ref.current.uploadFirmware(image);
        fx2Ref.current = null;
        setNeedsFirmware(false);
        setNotice('Firmware loaded. The board restarts as "fx2lafw": press Connect FX2 again and choose it.');
      } catch (err) {
        setError(`Firmware upload failed: ${err.message}`);
      }
    };
    reader.readAsArrayBuffer(file);
  };

  const handleCapture = async () => {
    setError(''); setNotice('');
    setIsCapturing(true);
    setProgress(0);
    const pre = Math.min(90, Math.max(0, Number(preTrigger) || 0)) / 100;
    try {
      if (source === 'sump') {
        const r = await sumpRef.current.la.capture({
          sampleRate, samples: sampleDepth, ...sumpTriggerFrom(triggers, channelCount), preTrigger: pre
        });
        loadSamples(r.samples, r.sampleRate, r.channels, { kind: 'device', label: deviceLabel }, r.triggerIndex);
        if (r.triggerIndex) setCursorA(r.triggerIndex);
      } else if (source === 'fx2') {
        // fx2lafw has no trigger: read a longer stretch and cut the window out of it here.
        const soft = Object.keys(triggers).length > 0;
        const total = soft ? Math.max(sampleDepth, Math.min(MAX_SOFT_TRIGGER, sampleDepth * 4)) : sampleDepth;
        const r = await fx2Ref.current.capture({ sampleRate, samples: total, wide: wideFx2, onProgress: (p) => setProgress(Math.round(p * 100)) });
        const cut = soft ? applySoftwareTrigger(r.samples, triggers, { length: sampleDepth, preTrigger: pre }) : { samples: r.samples, triggerIndex: null };
        loadSamples(cut.samples, r.sampleRate, r.channels, { kind: 'device', label: deviceLabel }, cut.triggerIndex);
        if (cut.triggerIndex !== null) setCursorA(cut.triggerIndex);
        if (soft && cut.triggerIndex === null) setNotice(`Trigger condition not found in ${total.toLocaleString()} samples; showing the first ${cut.samples.length.toLocaleString()}.`);
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setIsCapturing(false);
    }
  };

  const handleImport = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setError('');
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      const r = /\.vcd$/i.test(file.name)
        ? importVcdFile(new TextDecoder().decode(bytes))
        : await importSigrok(bytes);
      const count = r.channelCount || (r.samples instanceof Uint32Array ? 32 : r.samples instanceof Uint16Array ? 16 : 8);
      loadSamples(r.samples, r.sampleRate, count, { kind: 'file', label: `File: ${file.name}` });
      nameChannels(r.names);
      setNotice(`Loaded ${r.samples.length.toLocaleString()} samples at ${fmtHz(r.sampleRate).replace('Hz', 'S/s')} from ${file.name}.`);
    } catch (err) {
      setError(`Could not read ${file.name}: ${err.message}`);
    }
  };

  const names = channels.map((c) => c.name);
  const stamp = () => `${sampleMode ? 'sample-' : ''}${new Date().toISOString().replace(/[:.]/g, '-')}`;
  const exportVcdFile = () => downloadBlob(exportVcd(samples, rate, names, channelCount), `capture-${stamp()}.vcd`, 'text/plain');
  const exportSrFile = async () => downloadBlob(await exportSigrok(samples, rate, names, channelCount), `capture-${stamp()}.sr`);

  const saveSession = () => downloadBlob(serializeLogicSession({
    samples, sampleRate: rate, channelNames: names, channelCount, cursors: [cursorA, cursorB], triggerIndex, triggers, sample: sampleMode,
    decoders: decoders.map(({ id, channels: ch, params, stackId }) => ({ id, channels: ch, params, stackId })),
    // Also the selected decoder in the older single-decoder fields.
    decoderId: active?.id ?? null, stackId: active?.stackId ?? '',
    decoderConfig: active ? { [active.id]: { channels: active.channelsMap, params: active.params } } : null
  }), `session-${stamp()}.json`, 'application/json');

  const loadSession = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setError('');
    try {
      const sess = parseLogicSession(await file.text());
      loadSamples(sess.samples, sess.sampleRate, sess.channelCount,
        sess.sample ? { kind: 'sample', label: `Sample session: ${file.name}` } : { kind: 'file', label: `Session: ${file.name}` }, sess.triggerIndex);
      nameChannels(sess.channelNames);
      const saved = sess.decoders
        || (sess.decoderId ? [{ id: sess.decoderId, ...sess.decoderConfig?.[sess.decoderId], stackId: sess.stackId }] : null);
      if (saved) {
        const list = saved.filter((d) => DECODERS[d.id]).map((d) => makeDecoder(d.id, d));
        setDecoders(list);
        setActiveKey(list[0]?.key ?? null);
      }
      setTriggers(sess.triggers || {});
      if (sess.cursors) { setCursorA(sess.cursors[0] || 0); setCursorB(sess.cursors[1] || 0); }
      setNotice(`Loaded session ${file.name}: ${sess.samples.length.toLocaleString()} samples, ${sess.channelCount} channels.`);
    } catch (err) {
      setError(`Could not read ${file.name}: ${err.message}`);
    }
  };

  const exportDecodedCsv = (items, id) => {
    const rows = [['start_s', 'end_s', 'type', 'label']];
    for (const it of items) rows.push([(it.start / rate).toFixed(9), (it.end / rate).toFixed(9), it.type, `"${String(it.label).replace(/"/g, '""')}"`]);
    downloadBlob(rows.map((r) => r.join(',')).join('\n'), `${id}-decode-${stamp()}.csv`, 'text/csv');
  };

  const guessBaud = () => {
    const g = estimateBaud(samples, Number(active.channelsMap.rx), rate);
    if (!g) { setNotice('Not enough edges on that channel to guess a baud rate.'); return; }
    updateDecoder('params', 'baud', g.baud);
    setNotice(`Shortest pulses suggest ${g.raw} baud; using ${g.baud}.`);
  };

  useEffect(() => () => { closeSources(); }, []);

  const addDecoder = (id) => {
    const d = makeDecoder(id);
    setDecoders((prev) => [...prev, d]);
    setActiveKey(d.key);
  };

  const hasData = samples.length > 0;
  const deltaSeconds = Math.abs(cursorB - cursorA) / rate;
  const frequencyHz = deltaSeconds > 0 ? 1 / deltaSeconds : 0;
  const runReason = sampleMode ? SAMPLE_REASON : !source ? 'Connect an analyzer first.' : '';

  const status = logicLamp({
    capturing: isCapturing, unplugged, sample: sampleMode, source, needsFirmware, error: !!error, file: origin?.kind === 'file'
  });

  const label = 'flex items-center gap-1 font-bold uppercase tracking-wide text-slate-300';
  const toolbar = (
    <div className="flex flex-col gap-1">
      <Toolbar>
        <ToolbarButton
          icon={Play}
          label={isCapturing ? (progress ? `Capturing ${progress}%` : 'Capturing') : 'Run'}
          variant={source && !sampleMode ? 'primary' : 'ghost'}
          onClick={handleCapture}
          disabled={isCapturing || !!runReason}
          title={runReason || 'Capture one buffer'}
        />
        <ToolbarSeparator />
        {source ? (
          <>
            <span className="max-w-[22rem] truncate text-emerald-300" title={deviceLabel}>{deviceLabel}</span>
            <ToolbarButton icon={Unplug} label="Disconnect" variant="danger" onClick={handleDisconnect} />
          </>
        ) : (
          <>
            <ToolbarButton icon={Usb} label="Connect SUMP" onClick={handleConnectSump} disabled={sampleMode} title={sampleMode ? SAMPLE_REASON : 'SUMP / OLS device over serial'} />
            <ToolbarButton icon={Usb} label="Connect FX2" onClick={handleConnectFx2} disabled={sampleMode} title={sampleMode ? SAMPLE_REASON : 'fx2lafw 24MHz 8CH board over USB'} />
          </>
        )}
        <ToolbarSeparator />
        <label className={label}>Rate
          <select value={sampleRate} onChange={(e) => setSampleRate(Number(e.target.value))} className={field}>
            {SAMPLE_RATES.map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}
          </select>
        </label>
        <label className={label}>Samples
          <select value={sampleDepth} onChange={(e) => setSampleDepth(Number(e.target.value))} className={field}>
            {DEPTHS.filter((s) => !(source === 'sump' && maxSamples && s > maxSamples)).map((s) => (
              <option key={s} value={s}>{s < 10000 ? `${s}` : s < 1e6 ? `${(s / 1000).toFixed(0)}k` : `${s / 1e6}M`}</option>
            ))}
          </select>
        </label>
        <label className={label} title="Share of the capture kept from before the trigger">Pre-trigger
          <input type="number" min="0" max="90" value={preTrigger} onChange={(e) => setPreTrigger(e.target.value)} className={`w-14 ${field}`} />%
        </label>
        {source === 'fx2' && (
          <label className="flex items-center gap-1 text-slate-300" title="Ask the firmware for 16-bit samples. Only boards with 16 inputs and wide-capable fx2lafw give meaningful data on D8-D15.">
            <input type="checkbox" checked={wideFx2} onChange={(e) => setWideFx2(e.target.checked)} className="accent-teal-500" /> 16-bit wide mode
          </label>
        )}
      </Toolbar>
      <Toolbar>
        <ToolbarButton icon={FileUp} label="Open .VCD / .SR" variant={origin?.kind === 'file' && !source ? 'primary' : 'ghost'} onClick={() => importRef.current?.click()} />
        <ToolbarButton icon={FileUp} label="Open session" onClick={() => sessionRef.current?.click()} title="A saved .json session: capture plus settings" />
        <ToolbarButton icon={Save} label="Save session" onClick={saveSession} disabled={!hasData} />
        <ToolbarSeparator />
        <ToolbarButton icon={Download} label="VCD" onClick={exportVcdFile} disabled={!hasData} title="Export as Value Change Dump" />
        <ToolbarButton icon={Download} label="PulseView .sr" onClick={exportSrFile} disabled={!hasData} title="Export as a sigrok session" />
        <ToolbarSeparator />
        <span className="text-slate-300">Trigger: <b data-testid="la-trigger" className="text-teal-200">{describeTriggers(triggers)}</b></span>
        {Object.keys(triggers).length > 0 && (
          <>
            <ToolbarButton icon={Crosshair} label="Find in capture" onClick={findTriggerCondition} disabled={!hasData} />
            <ToolbarButton label="Clear" onClick={() => setTriggers({})} title="Clear the trigger" />
          </>
        )}
      </Toolbar>
    </div>
  );

  return (
    <ProductShell
      title="Logic Analyzer"
      subtitle="Digital capture, timing cursors and protocol decode"
      icon={Activity}
      accent="teal"
      surface="flat"
      brand="LA-8"
      status={status}
      actions={sampleMode
        ? <ToolbarButton variant="primary" icon={FlaskConical} label="Exit sample" onClick={exitSample} />
        : hasData && <ToolbarButton icon={FlaskConical} label="Load sample" onClick={loadSample} disabled={!!source} title={source ? 'Disconnect the analyzer first.' : 'Invented I2C and UART traffic'} />}
      toolbar={toolbar}
      footer={(
        <>
          <span>{origin?.label || deviceLabel || 'No capture'}</span>
          {hasData && <span>{samples.length.toLocaleString()} samples · {fmtHz(rate).replace('Hz', 'S/s')} · {fmtTime(samples.length / rate)} · {channelCount} channels</span>}
          {source === 'sump' && <span>Small SUMP sketches hold only a few KB of samples.</span>}
          {source === 'fx2' && sampleRate >= 12000000 && <span className="text-amber-300">At 12 MS/s and above USB may not keep up, which leaves gaps.</span>}
          {hasData && <span className="ml-auto hidden @md:inline">Click: cursor A · Shift-click: B · Drag or wheel: pan · Ctrl+wheel: zoom</span>}
        </>
      )}
    >
      <input ref={fwInputRef} type="file" accept=".fw,.bin,.hex,.ihx" aria-label="Firmware file" className="hidden" onChange={handleFirmwareFile} />
      <input ref={importRef} type="file" accept=".vcd,.sr" aria-label="Capture file" className="hidden" onChange={handleImport} />
      <input ref={sessionRef} type="file" accept=".json" aria-label="Session file" className="hidden" onChange={loadSession} />

      {sampleMode && <DemoBanner className="shrink-0 !py-1 [&_b]:inline [&_b]:mr-2 [&_span]:inline">Invented I2C and UART traffic. Run and Connect are off until you exit the sample.</DemoBanner>}
      {error && (
        <div role="alert" className="flex shrink-0 items-start gap-2 border-l-2 border-rose-400 bg-rose-500/10 px-3 py-1.5 text-rose-200">
          <AlertTriangle className="h-4 w-4 shrink-0" /> <span>{error}</span>
        </div>
      )}
      {(notice || needsFirmware) && (
        <div role="status" className="flex shrink-0 flex-wrap items-center gap-2 border-l-2 border-teal-400 bg-teal-500/10 px-3 py-1.5 text-teal-100">
          <span>{notice}</span>
          {needsFirmware && <ToolbarButton variant="primary" icon={Upload} label="Load firmware file" onClick={() => fwInputRef.current?.click()} />}
        </div>
      )}

      {!hasData ? (
        <EmptyState
          icon={Activity}
          title={source ? 'Ready to capture' : 'No signal yet'}
          body={source
            ? 'Clip the probes and the ground lead to your board, set the rate and depth, pick a trigger if you want one, then press Run.'
            : 'Plug in a "24MHz 8CH" fx2lafw board or a SUMP device and connect it above, or open a .vcd, .sr or session file. The sample capture needs no hardware.'}
          action={!source && (
            <>
              <ToolbarButton variant={needsFirmware ? 'ghost' : 'primary'} icon={FlaskConical} label="Load sample capture" onClick={loadSample} />
              <ToolbarButton icon={FileUp} label="Open a capture file" onClick={() => importRef.current?.click()} />
            </>
          )}
        />
      ) : (
        <>
          <div className="-mx-3 flex shrink-0 flex-col gap-1.5">
            <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5 px-3">
              <div className="flex flex-wrap items-center gap-1.5">
                <ToolbarButton icon={ZoomOut} title="Zoom out" onClick={() => zoomBy(1 / 2)} />
                <span className="w-12 text-center font-bold text-slate-100">{zoomLevel < 10 ? zoomLevel.toFixed(1) : Math.round(zoomLevel)}x</span>
                <ToolbarButton icon={ZoomIn} title="Zoom in" onClick={() => zoomBy(2)} />
                <ToolbarButton icon={Maximize2} title="Fit whole capture" onClick={() => { setZoomLevel(1); setViewOffset(0); }} />
                <ToolbarButton label="Zoom A-B" onClick={zoomToCursors} />
                <ToolbarButton label="Hide idle" active={hideIdle} onClick={() => setHideIdle((v) => !v)} title="Hide channels that never change in this capture" />
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="font-bold uppercase text-slate-300">Find</span>
                <select aria-label="Find what" value={search.kind} onChange={(e) => setSearch({ ...search, kind: e.target.value })} className={field}>
                  <option value="rising">rising edge</option>
                  <option value="falling">falling edge</option>
                  <option value="edge">any edge</option>
                  <option value="pulse">glitch (short pulse)</option>
                  <option value="pattern">pattern</option>
                </select>
                {search.kind === 'pattern' ? (
                  <>
                    <label className="text-slate-300">mask <input value={search.mask} onChange={(e) => setSearch({ ...search, mask: e.target.value })} className={`w-14 ${field}`} /></label>
                    <label className="text-slate-300">value <input value={search.value} onChange={(e) => setSearch({ ...search, value: e.target.value })} className={`w-14 ${field}`} /></label>
                  </>
                ) : (
                  <select aria-label="Find on channel" value={search.channel} onChange={(e) => setSearch({ ...search, channel: Number(e.target.value) })} className={field}>
                    {channels.map((c) => <option key={c.id} value={c.id}>D{c.id} {c.name !== `D${c.id}` ? c.name : ''}</option>)}
                  </select>
                )}
                {search.kind === 'pulse' && (
                  <label className="text-slate-300">≤ <input type="number" min="1" value={search.maxWidth} onChange={(e) => setSearch({ ...search, maxWidth: e.target.value })} className={`w-16 ${field}`} /> samples ({fmtTime((Number(search.maxWidth) || 1) / rate)})</label>
                )}
                <ToolbarButton icon={ChevronLeft} label="Prev" onClick={() => runSearch(-1)} />
                <ToolbarButton icon={ChevronRight} label="Next" onClick={() => runSearch(1)} />
              </div>
              <div data-testid="la-cursors" className="flex flex-wrap items-baseline gap-x-4 gap-y-1 tabular-nums text-slate-300">
                <span>A <b className="text-sm text-teal-200">{fmtTime(cursorA / rate)}</b></span>
                <span>B <b className="text-sm text-amber-200">{fmtTime(cursorB / rate)}</b></span>
                <span>ΔT <b className="text-lg text-slate-50">{fmtTime(deltaSeconds)}</b></span>
                <span>1/ΔT <b className="text-lg text-slate-50">{fmtHz(frequencyHz)}</b></span>
              </div>
            </div>
            <Timeline
              samples={samples} rate={rate} channels={shownChannels} lanes={lanes}
              offset={viewOffset} visible={visibleSamples}
              cursorA={cursorA} cursorB={cursorB} triggerIndex={triggerIndex ?? null} triggers={triggers}
              onRename={(id, name) => setChannels((prev) => prev.map((p) => (p.id === id ? { ...p, name } : p)))}
              onCycleTrigger={(id) => setTriggers((t) => setChannelTrigger(t, id, nextTriggerKind(t[id])))}
              onCursor={(which, s) => (which === 'B' ? setCursorB(s) : setCursorA(s))}
              onPan={(o) => setViewOffset(clampOffset(o))}
              onZoom={zoomBy}
            >
              <span className="ml-auto flex min-w-0 flex-1 basis-60 items-center gap-2">
                <input
                  type="range" aria-label="Timeline pan" min="0"
                  max={Math.max(0, samples.length - visibleSamples)}
                  step={Math.max(1, Math.floor(visibleSamples / 50))}
                  value={viewOffset}
                  onChange={(e) => setViewOffset(Number(e.target.value))}
                  className="min-w-0 flex-1 cursor-pointer accent-teal-500"
                />
                <span className="whitespace-nowrap">{fmtTime(viewOffset / rate)} to {fmtTime(Math.min(samples.length, viewOffset + visibleSamples) / rate)}</span>
              </span>
            </Timeline>
          </div>
          <div className="flex min-h-[240px] flex-1 shrink-0 flex-col">
            <SplitPane
              initial={0.28}
              min={230}
              left={(
                <DecoderSettings
                  results={results} activeKey={active?.key} channels={channels} hasData={hasData}
                  onSelect={setActiveKey} onAdd={addDecoder}
                  onRemove={(key) => setDecoders((prev) => prev.filter((d) => d.key !== key))}
                  onPart={updateDecoder}
                  onStack={(stackId) => patchActive(() => ({ stackId }))}
                  onGuessBaud={guessBaud}
                />
              )}
              right={(
                <ResultsPane
                  key={active?.key || 'none'}
                  result={active} rate={rate} samples={samples} channels={channels}
                  cursorA={cursorA} cursorB={cursorB} onJump={jumpTo} onCsv={exportDecodedCsv}
                />
              )}
            />
          </div>
        </>
      )}
    </ProductShell>
  );
}
