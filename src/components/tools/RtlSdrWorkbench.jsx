import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Radio, Play, Square, Volume2, VolumeX, Download, Plane, Usb, Circle, Unplug, FlaskConical, Activity, Crosshair } from 'lucide-react';
import { DspCore } from '../../utils/hackrfDsp.js';
import { channelBandwidthHz, MODE_BANDWIDTH_CHOICES } from '../../utils/hackrfDemod.js';
import {
  RtlSdrReceiver, RtlSdrWebUsb, isWebUsbAvailable, isValidSampleRate,
  u8ToInt8, IqRecorder, cu8FileName,
} from '../../utils/rtlSdr.js';
import {
  planTune, parseMHz, fracToHz, clampHz, passbandPeakDb, loadBookmarks, storeBookmarks, addBookmark, USABLE_HALF_SPAN,
} from '../../utils/rtlSdr/tuning.js';
import {
  sampleSpectrum, SAMPLE_CENTER_HZ, SAMPLE_OFFSET_HZ, SAMPLE_RATE_HZ, SAMPLE_FLOOR_DB,
} from '../../data/samples/rtl-sdrSample.js';
import { ProductShell, ToolbarButton, ToolbarSeparator, EmptyState } from '../common/product';
import { DemoBanner } from '../common/DemoNotice';
import {
  FIELD, FrequencyReadout, SignalMeter, SpectrumDisplay, BookmarkList, drawSpectrum, drawWaterfallRow, clearCanvas,
} from './RtlSdrViews';

const SAMPLE_RATES = [1024000, 1200000, 2048000, 2400000, 2560000, 3200000];
const ADSB_FREQ_HZ = 1090000000;
const ADSB_RATE_HZ = 2000000;
const MODES = [
  { id: 'WFM', label: 'WFM', hint: 'Broadcast FM, 75 us de-emphasis' },
  { id: 'NFM', label: 'NFM', hint: 'Narrow FM (voice radio)' },
  { id: 'AM', label: 'AM', hint: 'Amplitude modulation' },
  { id: 'ADSB', label: 'ADS-B 1090', hint: 'Mode-S 1090 MHz, decodes aircraft (2 MS/s)' },
];
const LOG_TAG = 'rtl-sdr';
const SAMPLE_REASON = 'Sample data: exit the sample to use the dongle.';
const LABEL = 'text-[11px] font-bold uppercase tracking-wider text-slate-300';

function formatMHz(hz) {
  return `${(hz / 1e6).toFixed(3)} MHz`;
}

export function explainUsbError(err) {
  const msg = String(err?.message || err);
  if (/claim|access|NotAllowed|NetworkError|in use|open/i.test(msg) || err?.name === 'NetworkError') {
    return `${msg}. On Windows the dongle needs the WinUSB driver: run Zadig, pick the RTL2832U device and install WinUSB, then reconnect.`;
  }
  return msg;
}

/** The status lamp for the current state. SAMPLE wins over everything. */
export function rtlLamp({ sample, status, streaming, recording, deviceName }) {
  if (sample) return { state: 'idle', label: 'SAMPLE' };
  if (status === 'lost') return { state: 'offline', label: 'DONGLE LOST' };
  if (status === 'error') return { state: 'error', label: 'ERROR' };
  if (status === 'connecting') return { state: 'busy', label: 'CONNECTING' };
  if (status !== 'ready') return { state: 'offline', label: 'NOT CONNECTED' };
  if (recording) return { state: 'busy', label: 'RECORDING' };
  if (streaming) return { state: 'busy', label: 'STREAMING' };
  return { state: 'ready', label: `CONNECTED: ${deviceName}` };
}

/** initialSample / initialTab exist for tests and deep links. */
export default function RtlSdrWorkbench({ onLogMessage, initialSample = false, initialTab = 'radio' }) {
  const log = useCallback((text, level = 'info') => {
    if (typeof onLogMessage === 'function') onLogMessage(`[${LOG_TAG}] ${text}`, level);
  }, [onLogMessage]);

  const [status, setStatus] = useState('idle');        // idle | connecting | ready | error | lost
  const [sample, setSample] = useState(initialSample);
  const [error, setError] = useState('');
  const [deviceName, setDeviceName] = useState('');
  const [tunerProbe, setTunerProbe] = useState(null);
  const [tuning, setTuning] = useState({ centerHz: SAMPLE_CENTER_HZ, offsetHz: initialSample ? SAMPLE_OFFSET_HZ : 0 });
  const [freqText, setFreqText] = useState('');
  const [sampleRate, setSampleRate] = useState(SAMPLE_RATE_HZ);
  const [gainDb, setGainDb] = useState(30);
  const [tunerAuto, setTunerAuto] = useState(true);
  const [rtlAgc, setRtlAgc] = useState(false);
  const [ppm, setPpm] = useState('0');
  const [mode, setMode] = useState('WFM');
  const [bandwidth, setBandwidth] = useState(null);
  const [volume, setVolume] = useState(0.6);
  const [squelchDb, setSquelchDb] = useState(-120);
  const [audioOn, setAudioOn] = useState(false);
  const [streaming, setStreaming] = useState(false);
  const [recording, setRecording] = useState(false);
  const [recordInfo, setRecordInfo] = useState(null);
  const [peakHold, setPeakHold] = useState(false);
  const [stats, setStats] = useState({ mbps: 0, peakDb: null, floorDb: null, squelchOpen: null, signalDb: null, recBytes: 0 });
  const [aircraft, setAircraft] = useState([]);
  const [adsbFrames, setAdsbFrames] = useState(0);
  const [tab, setTab] = useState(initialTab);
  const [bookmarks, setBookmarks] = useState(() => loadBookmarks());

  const { centerHz, offsetHz } = tuning;
  const tunedHz = centerHz + offsetHz;
  const isAdsb = mode === 'ADSB';
  const filterHz = isAdsb ? 0 : channelBandwidthHz(mode, bandwidth);
  const ready = status === 'ready' && !sample;
  const hasDisplay = sample || ready;

  const receiverRef = useRef(null);
  const dspRef = useRef(null);
  const adsbRef = useRef(null);
  const recorderRef = useRef(null);
  const recordMetaRef = useRef(null);
  const specCanvasRef = useRef(null);
  const wfCanvasRef = useRef(null);
  const audioCtxRef = useRef(null);
  const gainNodeRef = useRef(null);
  const nextAudioTimeRef = useRef(0);
  const peaksRef = useRef(null);
  const beforeAdsbRef = useRef(null);
  const wantedCenterRef = useRef(null);
  const tuningBusyRef = useRef(false);
  const liveRef = useRef({ bytes: 0, t0: 0, peakDb: null, floorDb: null, squelchOpen: null, frames: 0, spec: null, channelDb: null });
  // The stream callback outlives the render that started it.
  const cfgRef = useRef({});
  cfgRef.current = { mode, audioOn, sampleRate, centerHz, offsetHz, filterHz, peakHold, volume, squelchDb };

  // ---- audio ----

  const playAudio = useCallback((samples, rate) => {
    const ctx = audioCtxRef.current;
    if (!ctx || ctx.state !== 'running') return;
    const buf = ctx.createBuffer(1, samples.length, rate);
    buf.copyToChannel(samples, 0);
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.connect(gainNodeRef.current);
    const now = ctx.currentTime;
    if (nextAudioTimeRef.current < now + 0.05 || nextAudioTimeRef.current > now + 0.5) {
      nextAudioTimeRef.current = now + 0.1;   // underrun or runaway queue: resync
    }
    src.start(nextAudioTimeRef.current);
    nextAudioTimeRef.current += buf.duration;
  }, []);

  // ---- per-chunk processing ----

  const handleChunk = useCallback((u8) => {
    const live = liveRef.current;
    live.bytes += u8.length;
    if (recorderRef.current) recorderRef.current.push(u8);
    const i8 = u8ToInt8(u8);
    const dsp = dspRef.current;
    if (dsp) {
      const out = dsp.process(i8);
      if (out.spectrum) {
        const { spec, peakDb, floorDb } = out.spectrum;
        live.peakDb = peakDb;
        live.floorDb = floorDb;
        live.spec = spec;
        let peaks = null;
        if (cfgRef.current.peakHold) {
          peaks = peaksRef.current;
          if (!peaks || peaks.length !== spec.length) peaks = peaksRef.current = Float32Array.from(spec);
          else for (let i = 0; i < spec.length; i++) if (spec[i] > peaks[i]) peaks[i] = spec[i];
        }
        drawSpectrum(specCanvasRef.current, spec, floorDb, peaks);
        drawWaterfallRow(wfCanvasRef.current, spec, floorDb);
      }
      if (out.audio) {
        live.squelchOpen = out.audio.open;
        live.channelDb = out.audio.channelDb;
        if (out.audio.open && cfgRef.current.audioOn) playAudio(out.audio.samples, out.audio.rate);
      }
    }
    if (adsbRef.current && cfgRef.current.mode === 'ADSB') {
      adsbRef.current.processRawIq(i8.buffer);
      live.frames = adsbRef.current.totalFramesDecoded;
    }
  }, [playAudio]);

  // ---- live stats (throttled to 2 Hz) ----

  useEffect(() => {
    if (!streaming) return undefined;
    liveRef.current = { ...liveRef.current, bytes: 0, t0: performance.now(), channelDb: null };
    const timer = setInterval(() => {
      const live = liveRef.current;
      const c = cfgRef.current;
      const dt = (performance.now() - live.t0) / 1000;
      setStats({
        mbps: dt > 0 ? live.bytes / dt / 1e6 : 0,
        peakDb: live.peakDb,
        floorDb: live.floorDb,
        squelchOpen: live.squelchOpen,
        signalDb: c.audioOn && c.mode !== 'ADSB' && live.channelDb != null
          ? live.channelDb
          : passbandPeakDb(live.spec, c.sampleRate, c.offsetHz, c.filterHz || c.sampleRate),
        recBytes: recorderRef.current?.bytes || 0,
      });
      setAdsbFrames(live.frames);
      setAircraft(adsbRef.current && c.mode === 'ADSB' ? adsbRef.current.getAircraftList().slice(0, 40) : []);
      live.bytes = 0;
      live.t0 = performance.now();
    }, 500);
    return () => clearInterval(timer);
  }, [streaming]);

  // A new centre or rate makes the old history and peaks sit at the wrong frequencies.
  // In sample mode the display is redrawn from the synthetic generator, once.
  useEffect(() => {
    peaksRef.current = null;
    clearCanvas(specCanvasRef.current);
    clearCanvas(wfCanvasRef.current);
    if (!sample) return;
    const rows = wfCanvasRef.current?.height || 0;
    const peaks = new Float32Array(1024).fill(-200);
    let spec = null;
    for (let f = rows - 1; f >= 0; f--) {
      spec = sampleSpectrum({ centerHz, sampleRate, frame: f });
      if (f < 40) for (let i = 0; i < spec.length; i++) if (spec[i] > peaks[i]) peaks[i] = spec[i];
      drawWaterfallRow(wfCanvasRef.current, spec, SAMPLE_FLOOR_DB);
    }
    if (spec) drawSpectrum(specCanvasRef.current, spec, SAMPLE_FLOOR_DB, peakHold ? peaks : null);
  }, [sample, centerHz, sampleRate, peakHold]);

  // ---- recording ----

  const finishRecording = useCallback(() => {
    const rec = recorderRef.current;
    if (!rec) return;
    recorderRef.current = null;
    setRecording(false);
    if (!rec.bytes) return;
    const { hz, rate } = recordMetaRef.current;
    const url = URL.createObjectURL(rec.toBlob());
    const a = document.createElement('a');
    a.href = url;
    a.download = cu8FileName(hz, rate);
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
    setRecordInfo({ bytes: rec.bytes, truncated: rec.truncated, name: a.download });
    log(`Saved ${rec.bytes} bytes of cu8${rec.truncated ? ' (capped)' : ''}.`);
  }, [log]);

  const toggleRecord = () => {
    if (recording) { finishRecording(); return; }
    recordMetaRef.current = { hz: centerHz, rate: sampleRate };
    recorderRef.current = new IqRecorder();
    setRecordInfo(null);
    setRecording(true);
  };

  // ---- device lifecycle ----

  const connect = useCallback(async () => {
    setError('');
    if (!isWebUsbAvailable()) {
      setError('WebUSB is not available here. Use Chrome, Edge or Opera on https or localhost.');
      setStatus('error');
      return;
    }
    setStatus('connecting');
    let rx = null;
    try {
      const usb = await RtlSdrWebUsb.requestDevice();
      rx = new RtlSdrReceiver(usb);
      rx.ppm = Number(ppm) || 0;
      await rx.open();
      await rx.setSampleRate(sampleRate);
      await rx.tune(centerHz);
      await rx.setGain(tunerAuto ? null : Math.round(gainDb * 10));
      await rx.setRtlAgc(rtlAgc);
      receiverRef.current = rx;
      setDeviceName(usb.productName);
      setTunerProbe(rx.tunerProbe);
      setStatus('ready');
      log(`Connected to ${usb.productName}; tuned ${formatMHz(rx.centerHz)} at ${sampleRate} S/s.`);
    } catch (e) {
      // Release the claimed interface, or the next attempt fails too.
      if (rx) await rx.close().catch(() => {});
      if (e?.name === 'NotFoundError' && !rx) { setStatus('idle'); return; } // chooser cancelled
      const msg = explainUsbError(e);
      setError(msg);
      setStatus('error');
      log(`Connect failed: ${msg}`, 'error');
    }
  }, [ppm, centerHz, sampleRate, tunerAuto, gainDb, rtlAgc, log]);

  const release = useCallback(async (next) => {
    const rx = receiverRef.current;
    receiverRef.current = null;
    finishRecording();
    dspRef.current = null;
    setStreaming(false);
    setStatus(next);
    setDeviceName('');
    setTunerProbe(null);
    if (rx) await rx.close().catch(() => {});
  }, [finishRecording]);

  const disconnect = useCallback(async () => {
    await release('idle');
    log('Disconnected.');
  }, [release, log]);

  useEffect(() => {
    if (!isWebUsbAvailable() || !navigator.usb.addEventListener) return undefined;
    const onUnplug = (e) => {
      if (!receiverRef.current || e.device !== receiverRef.current.transport.device) return;
      setError('The dongle was unplugged. Plug it in again and reconnect.');
      log('Dongle unplugged.', 'error');
      release('lost');
    };
    navigator.usb.addEventListener('disconnect', onUnplug);
    return () => navigator.usb.removeEventListener('disconnect', onUnplug);
  }, [release, log]);

  useEffect(() => () => {
    const rx = receiverRef.current;
    receiverRef.current = null;
    if (rx) rx.close().catch(() => {});
    if (audioCtxRef.current) audioCtxRef.current.close().catch(() => {});
  }, []);

  const toggleSample = async () => {
    setError('');
    if (sample) {
      setSample(false);
      setStats({ mbps: 0, peakDb: null, floorDb: null, squelchOpen: null, signalDb: null, recBytes: 0 });
      setTuning({ centerHz: SAMPLE_CENTER_HZ, offsetHz: 0 });
      return;
    }
    if (receiverRef.current) await disconnect();
    else setStatus('idle');
    setAudioOn(false);
    setRecordInfo(null);
    setMode('WFM');
    setBandwidth(null);
    setSampleRate(SAMPLE_RATE_HZ);
    setTuning({ centerHz: SAMPLE_CENTER_HZ, offsetHz: SAMPLE_OFFSET_HZ });
    setSample(true);
  };

  // ---- tuning ----

  // Fast digit tuning asks for many centres; only the newest one is sent next.
  const sendCenter = useCallback(async (hz) => {
    wantedCenterRef.current = hz;
    if (tuningBusyRef.current) return;
    tuningBusyRef.current = true;
    while (wantedCenterRef.current != null && receiverRef.current) {
      const next = wantedCenterRef.current;
      wantedCenterRef.current = null;
      try {
        await receiverRef.current.tune(next);
        log(`Tuned to ${formatMHz(next)}.`);
      } catch (e) {
        setError(explainUsbError(e));
        log(`Tune failed: ${e.message}`, 'error');
      }
    }
    wantedCenterRef.current = null;
    tuningBusyRef.current = false;
  }, [log]);

  const applyTuning = useCallback((next) => {
    setError('');
    setTuning(next);
    if (next.centerHz !== cfgRef.current.centerHz && receiverRef.current) sendCenter(next.centerHz);
  }, [sendCenter]);

  /** Digit, wheel and bookmark tuning: keep the centre while the channel stays in view. */
  const tuneTo = (hz) => applyTuning(isAdsb ? { centerHz: clampHz(hz), offsetHz: 0 } : planTune(hz, centerHz, sampleRate));

  const pickAt = (frac) => {
    const hz = fracToHz(frac, centerHz, sampleRate);
    applyTuning(isAdsb ? { centerHz: hz, offsetHz: 0 } : { centerHz, offsetHz: hz - centerHz });
  };

  const onTuneSubmit = (e) => {
    e.preventDefault();
    const hz = parseMHz(freqText);
    if (hz == null) { setError('Enter a frequency between 24 and 1766 MHz.'); return; }
    applyTuning({ centerHz: hz, offsetHz: 0 });
    setFreqText('');
  };

  // ---- settings ----

  const changeRate = async (rate) => {
    setSampleRate(rate);
    if (Math.abs(offsetHz) > rate * USABLE_HALF_SPAN) applyTuning({ centerHz: tunedHz, offsetHz: 0 });
    const rx = receiverRef.current;
    if (rx) {
      try { await rx.setSampleRate(rate); } catch (e) { setError(e.message); }
    }
  };

  const applyGain = async (auto, db) => {
    const rx = receiverRef.current;
    if (!rx) return;
    try { await rx.setGain(auto ? null : Math.round(db * 10)); } catch (e) { setError(e.message); }
  };

  const applyPpm = async () => {
    const v = Number(ppm);
    if (!Number.isFinite(v) || Math.abs(v) > 200) { setError('PPM must be between -200 and 200.'); return; }
    const rx = receiverRef.current;
    if (!rx) return;
    try {
      await rx.applyCorrection(v);
      log(`Frequency correction set to ${v} ppm.`);
    } catch (e) { setError(e.message); }
  };

  const selectMode = async (next) => {
    if (next === mode) return;
    setMode(next);
    setBandwidth(null);
    if (next === 'ADSB') {
      beforeAdsbRef.current = { tuning, sampleRate };
      if (!adsbRef.current) {
        // Imported lazily: the module creates a global decoder that asks for geolocation on load.
        const { AdsbDecoder } = await import('../../utils/adsbDecoder.js');
        adsbRef.current = new AdsbDecoder();
      }
      await changeRate(ADSB_RATE_HZ);
      applyTuning({ centerHz: ADSB_FREQ_HZ, offsetHz: 0 });
    } else if (mode === 'ADSB') {
      const back = beforeAdsbRef.current;
      await changeRate(back?.sampleRate || SAMPLE_RATE_HZ);
      if (back) applyTuning(back.tuning);
    }
  };

  const startAudio = async () => {
    try {
      if (!audioCtxRef.current) {
        audioCtxRef.current = new (window.AudioContext || window.webkitAudioContext)();
        gainNodeRef.current = audioCtxRef.current.createGain();
        gainNodeRef.current.connect(audioCtxRef.current.destination);
      }
      await audioCtxRef.current.resume();
      gainNodeRef.current.gain.value = cfgRef.current.volume;
      nextAudioTimeRef.current = 0;
      setAudioOn(true);
    } catch (e) {
      setError(`Audio unavailable: ${e.message}`);
    }
  };

  const stopAudio = () => {
    setAudioOn(false);
    if (audioCtxRef.current) audioCtxRef.current.suspend().catch(() => {});
  };

  useEffect(() => {
    if (gainNodeRef.current) gainNodeRef.current.gain.value = volume;
  }, [volume]);

  const dspConfig = () => {
    const c = cfgRef.current;
    const adsb = c.mode === 'ADSB';
    return {
      sampleRate: c.sampleRate,
      mode: adsb ? 'WFM' : c.mode,
      audioOn: c.audioOn && !adsb,
      squelchDb: c.squelchDb,
      offsetHz: adsb ? 0 : c.offsetHz,
      bandwidthHz: bandwidth,
      fftN: 4096,
      bins: 1024,
    };
  };

  useEffect(() => {
    if (dspRef.current) dspRef.current.configure(dspConfig());
  }, [mode, sampleRate, audioOn, squelchDb, offsetHz, bandwidth]); // eslint-disable-line react-hooks/exhaustive-deps

  // ---- streaming ----

  const startStreaming = () => {
    const rx = receiverRef.current;
    if (!rx || streaming) return;
    setError('');
    dspRef.current = new DspCore(dspConfig());
    setStreaming(true);
    log('Streaming started.');
    const run = rx.startStreaming(handleChunk);
    const runNo = rx.streamRun;
    // A stopped run settles late; it must not touch a newer run or a released device.
    const current = () => receiverRef.current === rx && rx.streamRun === runNo;
    run
      .catch((e) => { if (current()) { setError(explainUsbError(e)); log(`Stream stopped: ${e.message}`, 'error'); } })
      .finally(() => {
        if (!current()) return;
        finishRecording();
        setStreaming(false);
      });
  };

  const stopStreaming = () => {
    receiverRef.current?.stopStreaming();
    finishRecording();
    setStreaming(false);
    log('Streaming stopped.');
  };

  const changeBookmarks = (next) => {
    setBookmarks(next);
    if (!storeBookmarks(next)) setError('Bookmarks could not be stored in this browser.');
  };
  const openBookmark = (b) => {
    if (isAdsb) { setError('Leave ADS-B mode before tuning a bookmark.'); return; }
    setMode(b.mode);
    setBandwidth(null);
    applyTuning(planTune(b.hz, centerHz, sampleRate));
  };

  // ---- derived display values ----

  const sampleOk = isValidSampleRate(sampleRate);
  const floorDb = sample ? SAMPLE_FLOOR_DB : stats.floorDb;
  const sampleSpec = sample ? sampleSpectrum({ centerHz, sampleRate }) : null;
  const signalDb = sample ? passbandPeakDb(sampleSpec, sampleRate, offsetHz, filterHz || sampleRate) : streaming ? stats.signalDb : null;
  const peakDb = sample ? Math.max(...sampleSpec) : stats.peakDb;
  const hw = sample;                       // controls that would talk to the dongle
  const why = sample ? SAMPLE_REASON : undefined;
  const connecting = status === 'connecting';

  const actions = (
    <>
      {ready ? (
        <ToolbarButton icon={Unplug} label="DISCONNECT" onClick={disconnect} />
      ) : (
        <ToolbarButton icon={Usb} label="CONNECT RTL-SDR (WEBUSB)" variant={sample ? 'ghost' : 'primary'}
          onClick={connect} disabled={sample || connecting} title={why} />
      )}
      <ToolbarButton icon={FlaskConical} label={sample ? 'Exit sample' : 'Load sample'} variant={sample ? 'primary' : 'ghost'}
        onClick={toggleSample} disabled={connecting} />
    </>
  );

  const toolbar = (
    <div role="toolbar" className="flex min-w-0 flex-wrap items-center gap-1.5">
      {!streaming ? (
        <ToolbarButton icon={Play} label="START" variant={ready ? 'primary' : 'ghost'} onClick={startStreaming} disabled={!ready} title={why} />
      ) : (
        <ToolbarButton icon={Square} label="STOP" variant="primary" onClick={stopStreaming} />
      )}
      <ToolbarButton icon={recording ? Download : Circle} label={recording ? 'STOP & SAVE .CU8' : 'RECORD IQ (.CU8)'}
        variant={recording ? 'danger' : 'ghost'} onClick={toggleRecord} disabled={(!streaming && !recording) || hw} title={why} />
      <ToolbarButton icon={audioOn ? VolumeX : Volume2} label={audioOn ? 'AUDIO OFF' : 'AUDIO ON'} active={audioOn}
        onClick={audioOn ? stopAudio : startAudio} disabled={isAdsb || hw} title={why} />
      <ToolbarSeparator />
      <ToolbarButton icon={Activity} label="Peak hold" active={peakHold} onClick={() => setPeakHold((v) => !v)} />
      <ToolbarButton icon={Crosshair} label="Centre on marker" onClick={() => applyTuning({ centerHz: tunedHz, offsetHz: 0 })} disabled={!offsetHz} />
      {recording && <span className="text-xs tabular-nums text-rose-300">{(stats.recBytes / 1e6).toFixed(1)} MB</span>}
      {recordInfo && (
        <span className="text-xs text-slate-300">
          saved {recordInfo.name} ({(recordInfo.bytes / 1e6).toFixed(1)} MB{recordInfo.truncated ? ', capped' : ''})
        </span>
      )}
    </div>
  );

  const footer = (
    <>
      <span>Centre <b className="text-slate-100">{formatMHz(centerHz)}</b></span>
      <span>Span <b className="text-slate-100">{(sampleRate / 1e6).toFixed(3)} MHz</b></span>
      <span>Throughput <b className="text-slate-100">{streaming ? `${stats.mbps.toFixed(2)} MB/s` : '-'}</b></span>
      <span>Peak / floor <b className="text-slate-100">{hasDisplay && peakDb != null && floorDb != null ? `${peakDb.toFixed(0)} / ${floorDb.toFixed(0)} dB` : '-'}</b></span>
      <span>Channel <b className="text-slate-100">{isAdsb ? `${adsbFrames} frames` : audioOn ? (stats.squelchOpen ? 'open' : 'squelched') : '-'}</b></span>
      {tunerProbe && (
        <span>
          Tuner chip-ID 0x{tunerProbe.chipId.toString(16).padStart(2, '0')}
          {tunerProbe.looksLikeRafael ? ' (matches the R82xx family, 0x69)' : ' (not 0x69; may not be an R820T/R828D)'}
        </span>
      )}
      <span className="text-slate-400">Driver not yet verified on hardware.</span>
    </>
  );

  const tabButton = (id, label) => (
    <button type="button" role="tab" aria-selected={tab === id} onClick={() => setTab(id)}
      className={`flex-1 border-b-2 px-2 py-1 text-xs font-bold uppercase tracking-wider ${tab === id ? 'border-indigo-400 text-indigo-200' : 'border-transparent text-slate-300'}`}>
      {label}
    </button>
  );

  const slider = 'min-w-0 flex-1 accent-indigo-400 disabled:opacity-40';
  const rail = (
    <aside className="order-2 flex min-w-0 flex-col gap-2 @3xl:order-1 @3xl:border-r @3xl:border-slate-800 @3xl:pr-3">
      <div role="tablist" className="flex border-b border-slate-800">{tabButton('radio', 'Receiver')}{tabButton('marks', 'Bookmarks')}</div>
      {tab === 'marks' ? (
        <BookmarkList bookmarks={bookmarks} tunedHz={tunedHz} mode={mode} onTune={openBookmark}
          onRemove={(b) => changeBookmarks(bookmarks.filter((x) => x !== b))}
          onSave={(name) => changeBookmarks(addBookmark(bookmarks, { name, hz: tunedHz, mode }))}
          saveDisabled={isAdsb} />
      ) : (
        <>
          <form onSubmit={onTuneSubmit} className="flex min-w-0 items-center gap-1.5">
            <input value={freqText} onChange={(e) => setFreqText(e.target.value)} placeholder={(tunedHz / 1e6).toFixed(3)}
              className={`${FIELD} w-0 flex-1`} aria-label="Frequency in MHz" />
            <span className="text-slate-300">MHz</span>
            <button type="submit" className="rounded border border-slate-700 px-2 py-1 text-xs font-bold text-slate-100 hover:border-indigo-400">TUNE</button>
          </form>
          <div>
            <div className={LABEL}>Demodulator</div>
            <div className="mt-1 grid grid-cols-4 gap-1">
              {MODES.map((m) => (
                <button key={m.id} type="button" title={hw && m.id === 'ADSB' ? why : m.hint} aria-pressed={mode === m.id}
                  disabled={(hw && m.id === 'ADSB') || (recording && (m.id === 'ADSB' || isAdsb))}
                  onClick={() => selectMode(m.id)}
                  className={`rounded border px-1 py-1.5 text-xs font-bold leading-tight disabled:opacity-40 ${mode === m.id ? 'border-indigo-400 bg-indigo-500/20 text-indigo-100' : 'border-slate-700 bg-slate-900 text-slate-300'}`}>
                  {m.label}
                </button>
              ))}
            </div>
            <div className="mt-1 text-xs text-slate-400">{MODES.find((m) => m.id === mode)?.hint}</div>
          </div>
          <label className="flex items-center gap-2">
            <span className={`${LABEL} w-16`}>Filter</span>
            <select value={bandwidth ?? ''} disabled={isAdsb} aria-label="Channel filter width"
              onChange={(e) => setBandwidth(e.target.value ? Number(e.target.value) : null)} className={`${FIELD} flex-1`}>
              {(MODE_BANDWIDTH_CHOICES[mode] || [null]).map((w) => (
                <option key={w ?? 'd'} value={w ?? ''}>{w ? `${w / 1000} kHz` : `Default (${channelBandwidthHz(mode, null) / 1000} kHz)`}</option>
              ))}
            </select>
          </label>
          <label className="flex items-center gap-2">
            <span className={`${LABEL} w-16`}>Squelch</span>
            <input type="range" min={-120} max={0} step={1} value={squelchDb} onChange={(e) => setSquelchDb(Number(e.target.value))}
              className={slider} aria-label="Squelch threshold dBFS" />
            <span className="w-14 text-right tabular-nums text-slate-100">{squelchDb <= -120 ? 'off' : squelchDb}</span>
          </label>
          <label className="flex items-center gap-2">
            <span className={`${LABEL} w-16`}>Volume</span>
            <input type="range" min={0} max={1} step={0.05} value={volume} onChange={(e) => setVolume(Number(e.target.value))}
              className={slider} aria-label="Volume" />
            <span className="w-14 text-right tabular-nums text-slate-100">{Math.round(volume * 100)}%</span>
          </label>
          <div className="border-t border-slate-800 pt-2">
            <label className="flex items-center gap-2">
              <span className={`${LABEL} w-16`}>Gain</span>
              <input type="range" min={0} max={49} step={1} value={gainDb} disabled={hw || tunerAuto} title={why}
                onChange={(e) => setGainDb(Number(e.target.value))}
                onPointerUp={(e) => applyGain(false, Number(e.currentTarget.value))}
                onKeyUp={(e) => applyGain(false, Number(e.currentTarget.value))}
                className={slider} aria-label="Manual gain in dB" />
              <span className="w-14 text-right tabular-nums text-slate-100">{tunerAuto ? 'auto' : `${gainDb} dB`}</span>
            </label>
            <label className="mt-1.5 flex items-center gap-2 text-slate-200" title={why}>
              <input type="checkbox" checked={tunerAuto} disabled={hw} className="accent-indigo-400"
                onChange={(e) => { setTunerAuto(e.target.checked); applyGain(e.target.checked, gainDb); }} />
              Tuner AGC (auto gain)
            </label>
            <label className="mt-1 flex items-center gap-2 text-slate-200" title={why}>
              <input type="checkbox" checked={rtlAgc} disabled={hw} className="accent-indigo-400"
                onChange={(e) => { setRtlAgc(e.target.checked); receiverRef.current?.setRtlAgc(e.target.checked).catch((err) => setError(err.message)); }} />
              RTL2832U digital AGC
            </label>
          </div>
          <label className="flex items-center gap-2" title={recording ? 'Stop recording to change the sample rate' : undefined}>
            <span className={`${LABEL} w-16`}>Rate</span>
            <select value={sampleRate} disabled={isAdsb || recording} aria-label="Sample rate" onChange={(e) => changeRate(Number(e.target.value))} className={`${FIELD} flex-1`}>
              {isAdsb && <option value={ADSB_RATE_HZ}>2.000 MS/s</option>}
              {SAMPLE_RATES.map((r) => <option key={r} value={r}>{(r / 1e6).toFixed(3)} MS/s</option>)}
            </select>
            {!sampleOk && <span className="text-rose-300">unsupported</span>}
          </label>
          <div className="flex items-center gap-2" title={why}>
            <span className={`${LABEL} w-16`}>PPM</span>
            <input value={ppm} onChange={(e) => setPpm(e.target.value)} disabled={hw} className={`${FIELD} w-0 flex-1`} aria-label="Frequency correction ppm" />
            <button type="button" onClick={applyPpm} disabled={hw} className="rounded border border-slate-700 px-2 py-1 text-xs font-bold text-slate-100 disabled:opacity-40">APPLY</button>
          </div>
        </>
      )}
    </aside>
  );

  return (
    <ProductShell title="RTL-SDR Receiver" subtitle="RTL2832U + R820T/R828D software radio, receive only" icon={Radio}
      accent="indigo" surface="scanline" brand="SDR-TUNE" status={rtlLamp({ sample, status, streaming, recording, deviceName })}
      actions={actions} toolbar={toolbar} footer={footer}>
      {sample && (
        <DemoBanner>Sample data: a synthetic spectrum with made-up carriers. No dongle, audio or recording is involved.</DemoBanner>
      )}
      {error && <div role="alert" className="break-words rounded border border-rose-500/50 bg-rose-500/10 p-2 text-rose-200">{error}</div>}
      {!isWebUsbAvailable() && !sample && (
        <div className="rounded border border-amber-500/40 bg-amber-500/10 p-2 text-amber-200">
          WebUSB is not available in this browser. Use Chrome, Edge or Opera.
        </div>
      )}

      <div className="flex min-w-0 flex-wrap items-center justify-between gap-3 rounded-md border border-slate-800 bg-slate-950 px-3 py-2">
        <div className="min-w-0">
          <FrequencyReadout hz={tunedHz} onTune={tuneTo} />
          <div className="mt-1 text-xs text-slate-300">
            {mode === 'ADSB' ? 'ADS-B 1090' : `${mode}, ${filterHz / 1000} kHz filter`}
            {offsetHz ? `, ${offsetHz > 0 ? '+' : ''}${(offsetHz / 1000).toFixed(0)} kHz from centre` : ', on centre'}
          </div>
        </div>
        <div className="w-full @md:w-64">
          <SignalMeter db={signalDb} squelchDb={squelchDb} source={audioOn && !sample ? 'channel power' : 'peak in filter'} />
        </div>
      </div>

      <div className="grid min-w-0 shrink-0 grid-cols-1 gap-3 @3xl:grid-cols-[17rem_minmax(0,1fr)]">
        {rail}
        <div className="order-1 flex min-w-0 flex-col gap-3 @3xl:order-2">
          {hasDisplay ? (
            <SpectrumDisplay specRef={specCanvasRef} waterfallRef={wfCanvasRef} centerHz={centerHz} sampleRate={sampleRate}
              offsetHz={offsetHz} bandwidthHz={filterHz} floorDb={floorDb} onPick={pickAt} />
          ) : (
            <EmptyState icon={Radio} title={status === 'lost' ? 'Dongle unplugged' : 'No receiver connected'}
              body="Plug in an RTL-SDR dongle (RTL2832U with an R820T, R820T2 or R828D tuner), then press CONNECT RTL-SDR (WEBUSB). On Windows, install the WinUSB driver for it with Zadig first. Frequency, mode and gain can be set now and are applied on connect."
              action={<ToolbarButton icon={FlaskConical} label="Explore with sample data" onClick={toggleSample} />} />
          )}
          {mode === 'ADSB' && (
            <div className="min-w-0 overflow-auto rounded-md border border-slate-800 bg-slate-950 p-3">
              <div className="flex items-center gap-2 text-slate-200 uppercase tracking-wide mb-2">
                <Plane className="w-3.5 h-3.5" /> Aircraft (Mode-S DF17/18 frames; the shared decoder does not check CRC)
              </div>
              {aircraft.length === 0 ? (
                <div className="text-slate-300">No aircraft yet. Start streaming on 1090 MHz; frames are only decoded from whole bulk chunks.</div>
              ) : (
                <table className="w-full text-left">
                  <thead className="text-slate-300">
                    <tr><th>ICAO</th><th>Callsign</th><th>Alt (ft)</th><th>Lat / Lon</th><th>Speed (kt)</th></tr>
                  </thead>
                  <tbody>
                    {aircraft.map((a) => {
                      // The decoder falls back to the receiver location until a real position frame arrives,
                      // so only positions decoded from the aircraft's own frames (the trail) are shown.
                      const last = a.trail && a.trail.length ? a.trail[a.trail.length - 1] : null;
                      return (
                        <tr key={a.id} className="border-t border-slate-800">
                          <td>{a.icaoHex}</td>
                          <td>{a.callsign || '-'}</td>
                          <td>{a.altFt || '-'}</td>
                          <td>{last ? `${last[1].toFixed(3)}, ${last[0].toFixed(3)}` : '-'}</td>
                          <td>{a.spdKts || '-'}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              )}
            </div>
          )}
        </div>
      </div>
    </ProductShell>
  );
}
