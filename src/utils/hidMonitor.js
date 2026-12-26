/**
 * hidMonitor.js - the HID Inspector's session state, outside React: the open
 * device, the input-report log, observed axis ranges, recording, playback and
 * output/feature traffic. `useSyncExternalStore` reads it; tests drive it with
 * a fake WebHID object.
 */
import {
  describeCollections, decodeReport, hexDump, requestHidDevice, listGrantedHidDevices
} from './hidInspector';
import { confirmAction } from './sessionLog';
import { HID_SAMPLE_DEVICE, HID_SAMPLE_REPORTS } from '../data/samples/hidSample';

export const LOG_LIMIT = 500;
export const RECORD_LIMIT = 200000;
const FRAME_MS = 33; // a 1000 Hz mouse must not re-render 1000 times a second

const browserHid = () => (typeof navigator !== 'undefined' && navigator.hid) || null;
const clock = () => performance.now();

const emptySession = () => ({
  meta: null, collections: [], log: [], latest: {}, ranges: {}, total: 0,
  reportId: null, paused: null, recording: false, record: [], recordName: '', playing: null, traffic: []
});

export function createHidMonitor({ hid = browserHid(), now = clock } = {}) {
  let state = { phase: 'idle', available: !!hid, device: null, granted: [], error: '', ...emptySession() };
  const listeners = new Set();
  let timer = null;
  let reportMap = {};
  let listener = null;
  let seq = 0;
  let playToken = 0;
  let recordStart = 0;

  const publish = () => {
    if (timer) { clearTimeout(timer); timer = null; }
    state = { ...state };
    listeners.forEach((fn) => fn());
  };
  const set = (patch) => { Object.assign(state, patch); publish(); };
  const schedule = () => { if (!timer) timer = setTimeout(publish, FRAME_MS); };

  const note = (text, kind = 'info') => {
    set({ traffic: [...state.traffic.slice(-59), { seq: ++seq, text, kind, ts: new Date().toLocaleTimeString() }] });
  };

  /** Take one input report: decode, log, track ranges, record. Mutates, then publishes at frame rate. */
  const ingest = (reportId, raw, t = now(), { replay = false } = {}) => {
    const bytes = Uint8Array.from(raw);
    // No silent fallback to report 0: an id the descriptor does not declare is shown raw, not mis-decoded.
    const described = reportMap[reportId];
    let fields = [];
    try { if (described) fields = decodeReport(described, new DataView(bytes.buffer)); } catch (e) { /* shorter than declared */ }
    const previous = state.latest[reportId];
    const changed = previous ? Array.from(bytes, (b, i) => b !== previous.bytes[i]) : [];
    const entry = { seq: ++seq, t, reportId, bytes, fields, changed, unknownId: !described, gap: previous ? t - previous.t : null };
    state.latest = { ...state.latest, [reportId]: entry };
    state.log.push(entry);
    if (state.log.length > LOG_LIMIT) state.log.splice(0, state.log.length - LOG_LIMIT);
    state.total += 1;
    fields.forEach((f, i) => {
      if (f.type !== 'value' || (f.page === 0x09) || f.value < f.min || (f.max > f.min && f.value > f.max)) return;
      const key = `${reportId}:${i}`;
      const r = state.ranges[key];
      state.ranges[key] = r ? [Math.min(r[0], f.value), Math.max(r[1], f.value)] : [f.value, f.value];
    });
    if (state.reportId === null) state.reportId = reportId;
    if (state.recording && !replay && state.record.length < RECORD_LIMIT) {
      if (!state.record.length) recordStart = t;
      state.record.push({ t: t - recordStart, reportId, bytes });
    }
    schedule();
  };

  const detach = () => {
    playToken += 1;
    if (state.device && listener) { try { state.device.removeEventListener('inputreport', listener); } catch (e) { /* gone */ } }
    listener = null;
    reportMap = {};
  };

  const load = (collections) => {
    reportMap = {};
    for (const col of collections) for (const r of col.inputReports) reportMap[r.reportId] = r;
  };

  const refreshGranted = async () => set({ granted: hid ? await listGrantedHidDevices() : [] });

  const open = async (dev) => {
    set({ error: '' });
    try {
      if (!dev.opened) await dev.open();
      if (state.device && state.device !== dev) await close();
      detach();
      const collections = describeCollections(dev.collections);
      Object.assign(state, emptySession());
      load(collections);
      listener = (e) => ingest(e.reportId, new Uint8Array(e.data.buffer, e.data.byteOffset, e.data.byteLength));
      dev.addEventListener('inputreport', listener);
      set({ phase: 'open', device: dev, collections, meta: { vendorId: dev.vendorId, productId: dev.productId, productName: dev.productName } });
      await refreshGranted();
    } catch (e) {
      set({ error: e.message });
    }
  };

  const connect = async () => {
    set({ error: '' });
    try {
      const dev = await requestHidDevice();
      if (dev) await open(dev);
    } catch (e) {
      set({ error: e.message });
    }
  };

  const close = async () => {
    const dev = state.device;
    detach();
    Object.assign(state, emptySession());
    set({ phase: 'idle', device: null, error: '' });
    try { await dev?.close(); } catch (e) { /* already gone */ }
  };

  const onPlugChange = (event) => {
    if (event.type === 'disconnect' && state.device && event.device === state.device) {
      detach();
      // Keep the log and any recording so they can still be saved.
      set({ phase: 'unplugged', device: null, recording: false, playing: null, error: 'The device was unplugged.' });
    }
    refreshGranted();
  };

  const start = () => {
    refreshGranted();
    hid?.addEventListener?.('connect', onPlugChange);
    hid?.addEventListener?.('disconnect', onPlugChange);
    return () => {
      hid?.removeEventListener?.('connect', onPlugChange);
      hid?.removeEventListener?.('disconnect', onPlugChange);
    };
  };

  const dispose = () => {
    const dev = state.device;
    detach();
    if (timer) clearTimeout(timer);
    timer = null;
    dev?.close?.()?.catch?.(() => {});
  };

  /** Fill every panel from the static sample capture. No hardware is touched. */
  const loadSample = () => {
    if (state.device) return;
    detach();
    Object.assign(state, emptySession());
    const collections = describeCollections(HID_SAMPLE_DEVICE.collections);
    load(collections);
    const { vendorId, productId, productName } = HID_SAMPLE_DEVICE;
    Object.assign(state, { phase: 'sample', collections, meta: { vendorId, productId, productName }, error: '' });
    for (const r of HID_SAMPLE_REPORTS) ingest(r.reportId, r.bytes, r.t, { replay: true });
    set({ record: HID_SAMPLE_REPORTS.slice(), recordName: 'sample capture', reportId: 1 });
  };

  const exitSample = () => {
    detach();
    Object.assign(state, emptySession());
    set({ phase: 'idle' });
  };

  const startRecording = () => set({ recording: true, record: [], recordName: 'this session' });
  const stopRecording = () => set({ recording: false });
  const setRecord = (record, recordName) => set({ record, recordName });

  const stopPlayback = () => { playToken += 1; set({ playing: null }); };

  const play = async () => {
    const list = state.record;
    if (!list.length || state.playing || state.recording) return;
    const token = ++playToken;
    // Start from a clean display so the rate, deltas and ranges describe the recording.
    set({ playing: { done: 0, total: list.length }, log: [], latest: {}, ranges: {}, total: 0, paused: null });
    const t0 = now();
    for (let i = 0; i < list.length; i++) {
      const wait = list[i].t - list[0].t - (now() - t0);
      if (wait > 0) await new Promise((r) => setTimeout(r, wait));
      if (token !== playToken) return;
      state.playing = { done: i + 1, total: list.length };
      ingest(list[i].reportId, list[i].bytes, now(), { replay: true });
    }
    set({ playing: null });
  };

  const writable = () => {
    if (state.phase === 'sample') throw new Error('Sample device: there is no hardware to talk to.');
    if (!state.device) throw new Error('No device is open.');
    return state.device;
  };

  const send = async (kind, reportId, bytes) => {
    try {
      const dev = writable();
      if (kind === 'feature' && !confirmAction(`Send feature report ${reportId}? Vendor feature reports can change device settings or firmware state.`, 'HID')) return;
      if (kind === 'output') await dev.sendReport(Number(reportId), bytes);
      else await dev.sendFeatureReport(Number(reportId), bytes);
      note(`Sent ${kind} report ${reportId}: ${hexDump(bytes)}`, 'ok');
    } catch (e) {
      note(`${kind} report ${reportId}: ${e.message}`, 'err');
    }
  };

  const getFeature = async (reportId) => {
    try {
      const dv = await writable().receiveFeatureReport(Number(reportId));
      const bytes = new Uint8Array(dv.buffer, dv.byteOffset, dv.byteLength);
      note(`Feature report ${reportId}: ${hexDump(bytes)}`, 'ok');
      return bytes;
    } catch (e) {
      note(`Feature report ${reportId}: ${e.message}`, 'err');
      return null;
    }
  };

  return {
    subscribe: (fn) => { listeners.add(fn); return () => listeners.delete(fn); },
    getState: () => state,
    start, dispose, connect, open, close, ingest, loadSample, exitSample,
    startRecording, stopRecording, setRecord, play, stopPlayback,
    send, getFeature, note,
    selectReport: (reportId) => set({ reportId }),
    togglePause: () => set({ paused: state.paused ? null : { log: state.log.slice(), latest: state.latest } }),
    resetRanges: () => set({ ranges: {} }),
    clearLog: () => set({ log: [], latest: {}, total: 0, paused: null }),
    setError: (error) => set({ error })
  };
}
