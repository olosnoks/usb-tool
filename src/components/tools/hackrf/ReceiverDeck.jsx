// ReceiverDeck — the HackRF receiver, laid out like a desktop SDR program: the
// VFO digits and signal meter on top, radio controls in a side column, and a
// spectrum over a waterfall. `mode` picks the live receiver or the wideband
// sweep ("Scanner" page), which adds the peaks table.
//
// Mouse on the display: wheel = zoom at the cursor, drag = pan, click = pick the
// channel to listen to (live) or tune there (sweep), double-click = move the LO
// to that frequency. What is drawn comes from the HackRF IQ stream, or from the
// labelled sample receiver (driver.connectionType === 'sample').
import { useState, useEffect, useRef, useCallback } from 'react';
import {
  Headphones, Volume2, Activity, Play, Square, ZoomIn, ZoomOut, Maximize2,
  Crosshair, ArrowUpRight, BookmarkPlus, Download, Radio
} from 'lucide-react';
import { MODE_BANDWIDTH_CHOICES, channelBandwidthHz } from '../../../utils/hackrfDemod';
import { HACKRF_SAMPLE_RATES, HACKRF_FREQ_MIN, HACKRF_FREQ_MAX } from '../../../utils/mayhemDriver';
import { SPEC_RANGE_DB, SPEC_FLOOR_PAD_DB } from '../../../utils/hackrfDsp';
import { createHackRfAudioPlayer } from '../../../utils/hackrfAudioPlayer';
import { WATERFALL_THEMES, buildLut, getTheme, themeGradient, loadThemeId, saveThemeId } from '../../../utils/waterfallThemes';
import { SAMPLE_REASON, SAMPLE_FLOOR_DB, sampleSpectrum } from '../../../data/samples/mayhemSample';
import { DataTable } from '../../common/product';
import { RecordControls, CaptureResultStrip } from '../portapack/IqRecorder';
import { FrequencyDial, SignalMeter } from '../portapack/FrequencyDial';

// CSV of the sweep peak list exactly as shown in the table (start_hz,end_hz of the
// swept band, the peak frequency and level, and when the pass finished).
export function peaksToCsv(peaks, band, timestampIso) {
  const rows = ['start_hz,end_hz,peak_hz,dbfs,timestamp'];
  for (const p of peaks) rows.push([band.startHz, band.endHz, p.freqHz, p.powerDb, timestampIso || ''].join(','));
  return rows.join('\n') + '\n';
}

export const SWEEP_PRESETS = [
  { name: 'HF (1-30 MHz)', startHz: 1000000, endHz: 30000000 },
  { name: 'FM Broadcast (88-108)', startHz: 88000000, endHz: 108000000 },
  { name: 'VHF Air & Marine (108-162)', startHz: 108000000, endHz: 162000000 },
  { name: 'UHF Ham & LMR (400-470)', startHz: 400000000, endHz: 470000000 },
  { name: 'ISM & LoRa (860-930)', startHz: 860000000, endHz: 930000000 },
  { name: 'ADS-B & GPS (1080-1600)', startHz: 1080000000, endHz: 1600000000 },
  { name: '2.4 GHz ISM / Wi-Fi (2400-2500)', startHz: 2400000000, endHz: 2500000000 }
];

const QUICK_FREQS = [
  { label: '100.1 FM', hz: 100100000, mode: 'WFM' },
  { label: '121.5 Air', hz: 121500000, mode: 'AM' },
  { label: '162.4 NOAA', hz: 162400000, mode: 'NFM' },
  { label: '315', hz: 315000000, mode: 'NFM' },
  { label: '433.92', hz: 433920000, mode: 'NFM' },
  { label: '868.3', hz: 868300000, mode: 'NFM' },
  { label: '915', hz: 915000000, mode: 'NFM' },
  { label: '1090 ADS-B', hz: 1090000000, mode: null }
];
const TUNE_STEPS = [{ l: '5 kHz', v: 5000 }, { l: '12.5 kHz', v: 12500 }, { l: '25 kHz', v: 25000 }, { l: '100 kHz', v: 100000 }, { l: '1 MHz', v: 1000000 }];

// The canvas is drawn 1:1 with its box (so its labels stay readable); these are
// the sizes before the first measurement.
const W_DEFAULT = 900, H_DEFAULT = 400;
const MAX_ROWS = 1024;
const SWEEP_CELLS = 2048;
const specHeight = (h) => Math.max(110, Math.min(240, Math.round(h * 0.4)));

/**
 * One entry per signal: the strongest cell of each run above the threshold
 * (dips of up to two cells do not split a run). Strongest first, 24 at most.
 */
export function findPeaks(cells, startHz, endHz, thresholdDb) {
  const found = [];
  let best = -1, gap = 0;
  const close = () => {
    if (best >= 0) found.push({ id: best, freqHz: Math.round(startHz + ((best + 0.5) / cells.length) * (endHz - startHz)), powerDb: Math.round(cells[best]) });
    best = -1;
  };
  for (let i = 0; i < cells.length; i++) {
    if (cells[i] > thresholdDb) {
      gap = 0;
      if (best < 0 || cells[i] > cells[best]) best = i;
    } else if (++gap > 2) close();
  }
  close();
  found.sort((a, b) => b.powerDb - a.powerDb);
  return found.slice(0, 24);
}

/** The bookmark within `withinHz` of a frequency, closest first. */
export function bookmarkNear(list, hz, withinHz) {
  let best = null;
  for (const b of list || []) {
    const d = Math.abs(b.freq - hz);
    if (d <= withinHz && (!best || d < Math.abs(best.freq - hz))) best = b;
  }
  return best;
}

/** A themed hue as a canvas colour, falling back when no theme sets it. */
function themeRgb(el, name, fallback, alpha = 1) {
  const v = typeof getComputedStyle === 'function' && el ? getComputedStyle(el).getPropertyValue(name).trim() : '';
  const [r, g, b] = (v || fallback).split(/\s+/);
  return `rgba(${r},${g},${b},${alpha})`;
}


const clampHz = (hz) => Math.max(HACKRF_FREQ_MIN, Math.min(HACKRF_FREQ_MAX, Math.round(hz)));
const fmtMHz = (hz, span = 2e6) => {
  const dec = span < 50e3 ? 5 : span < 500e3 ? 4 : span < 5e6 ? 3 : span < 100e6 ? 2 : 1;
  return `${(hz / 1e6).toFixed(dec)} MHz`;
};
const fmtSpan = (hz) => (hz >= 1e6 ? `${(hz / 1e6).toFixed(hz >= 10e6 ? 0 : 2)} MHz` : `${(hz / 1e3).toFixed(hz >= 100e3 ? 0 : 1)} kHz`);
const niceStep = (span, ticks = 7) => {
  const raw = span / ticks;
  const p = Math.pow(10, Math.floor(Math.log10(raw)));
  const m = raw / p;
  return (m < 1.5 ? 1 : m < 3.5 ? 2 : m < 7.5 ? 5 : 10) * p;
};

// Max dB over the bins of `row` covering [f0, f1); interpolated inside a bin.
function sampleRow(row, f0, f1) {
  const { lo, hi, data } = row;
  if (f1 <= lo || f0 >= hi) return NaN;
  const N = data.length;
  const k = N / (hi - lo);
  let b0 = Math.floor((f0 - lo) * k), b1 = Math.ceil((f1 - lo) * k);
  if (b0 < 0) b0 = 0; if (b1 > N) b1 = N;
  if (b1 - b0 <= 1) {
    const pos = Math.max(0, Math.min(N - 1.001, (((f0 + f1) / 2) - lo) * k - 0.5));
    const i = Math.floor(pos), t = pos - i;
    const a = data[i], b = data[Math.min(N - 1, i + 1)];
    return a + (b - a) * t;
  }
  let m = -Infinity;
  for (let b = b0; b < b1; b++) if (data[b] > m) m = data[b];
  return m;
}

export default function ReceiverDeck({ driver, state, mode, onModeChange, bookmarks = [], onBookmark, tuneRef, onSweepingChange }) {
  const isLiveRf = state.connectionType === 'webusb';
  const isSample = state.connectionType === 'sample';
  const hasSignal = isLiveRf || isSample;
  const [ownMode, setOwnMode] = useState('live');        // 'live' | 'sweep'
  const rxMode = mode || ownMode;
  const setRxMode = useCallback((m) => { setOwnMode(m); if (onModeChange) onModeChange(m); }, [onModeChange]);
  const bookmarksRef = useRef(bookmarks);
  bookmarksRef.current = bookmarks;
  // Waterfall colour theme (remembered across sessions).
  const [themeId, setThemeId] = useState(() => loadThemeId());
  const lutRef = useRef(buildLut(themeId));
  const themeIdRef = useRef(themeId);
  const traceColorRef = useRef(getTheme(themeId).trace);
  useEffect(() => { lutRef.current = buildLut(themeId); themeIdRef.current = themeId; traceColorRef.current = getTheme(themeId).trace; saveThemeId(themeId); }, [themeId]);
  const rxModeRef = useRef('live');

  // Tuner
  const [freqInput, setFreqInput] = useState((state.frequency / 1e6).toFixed(4));
  const [bandwidthHz, setBandwidthHz] = useState(null);
  const [level, setLevel] = useState(null);
  const [stepHz, setStepHz] = useState(25000);
  useEffect(() => { if (rxMode !== 'sweep') setFreqInput((state.frequency / 1e6).toFixed(4)); }, [state.frequency, rxMode]);

  // Audio
  const [audioOn, setAudioOn] = useState(false);
  const [audioMode, setAudioMode] = useState('WFM');
  const [squelchDb, setSquelchDb] = useState(-200);
  const [volume, setVolume] = useState(75);
  const [channelDb, setChannelDb] = useState(null);
  const [squelchOpen, setSquelchOpen] = useState(true);
  const playerRef = useRef(null);
  const chanTsRef = useRef(0);

  // Sweep
  const [preset, setPreset] = useState(SWEEP_PRESETS[1]);
  const [customStart, setCustomStart] = useState('');
  const [customEnd, setCustomEnd] = useState('');
  const [sweepRunning, setSweepRunning] = useState(true);
  const [thresholdDb, setThresholdDb] = useState(-55);
  const [peaks, setPeaks] = useState([]);
  const [sweepPass, setSweepPass] = useState(0);
  const [peaksMeta, setPeaksMeta] = useState(null);   // { band, ts } of the pass the peak list came from
  const thresholdRef = useRef(thresholdDb);
  useEffect(() => { thresholdRef.current = thresholdDb; }, [thresholdDb]);
  const band = (() => {
    const s = parseFloat(customStart), e = parseFloat(customEnd);
    if (!isNaN(s) && !isNaN(e) && e > s) return { name: 'Custom', startHz: clampHz(s * 1e6), endHz: clampHz(e * 1e6) };
    return preset;
  })();
  const bandRef = useRef(band);
  useEffect(() => { bandRef.current = band; }, [band]);
  const sweepRef = useRef(null);   // { startHz, endHz, cells, cursorHz, floorDb }

  // Display
  const canvasRef = useRef(null);
  const viewRef = useRef(null);          // { lo, hi } or null = fit
  const baseRef = useRef(null);
  const rowsRef = useRef([]);            // newest first: { lo, hi, data }
  const liveFrameRef = useRef(null);
  const rowsVerRef = useRef(0);
  const pushRow = (row) => { rowsRef.current.unshift(row); if (rowsRef.current.length > MAX_ROWS) rowsRef.current.pop(); rowsVerRef.current++; };
  const [viewInfo, setViewInfo] = useState({ lo: 0, hi: 0, zoomed: false });
  const wfCacheRef = useRef({ img: null, key: '' });
  const displayRef = useRef(null);
  const dimsRef = useRef({ w: W_DEFAULT, h: H_DEFAULT });

  // Size the canvas to the display box, one canvas pixel per CSS pixel. A hidden
  // box measures 0 and keeps the last size.
  useEffect(() => {
    const el = displayRef.current, cvs = canvasRef.current;
    if (!el || !cvs) return undefined;
    const apply = () => {
      const w = el.clientWidth, h = el.clientHeight;
      if (!w || !h) return;
      if (cvs.width !== w) cvs.width = w;
      if (cvs.height !== h) cvs.height = h;
      dimsRef.current = { w, h };
      wfCacheRef.current = { img: null, key: '' };
    };
    apply();
    if (typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver(apply);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const dragRef = useRef(null);
  const peaksRef = useRef([]);
  const audioOnRef = useRef(false);
  const squelchRef = useRef(-200);
  useEffect(() => { peaksRef.current = peaks; }, [peaks]);
  useEffect(() => { audioOnRef.current = audioOn; }, [audioOn]);
  useEffect(() => { squelchRef.current = squelchDb; }, [squelchDb]);
  useEffect(() => { rxModeRef.current = rxMode; rowsRef.current = []; rowsVerRef.current++; viewRef.current = null; }, [rxMode]);

  // ---- sample receiver: a static synthetic waterfall for the current tuning ----
  useEffect(() => {
    if (!isSample || rxMode !== 'live') return;
    const lo = state.frequency - state.sampleRate / 2, hi = lo + state.sampleRate;
    rowsRef.current = [];
    for (let r = 300; r > 0; r--) pushRow({ lo, hi, data: sampleSpectrum(lo, hi, 1024, r) });
    liveFrameRef.current = { spec: sampleSpectrum(lo, hi, 1024, 0), centerHz: state.frequency, sampleRate: state.sampleRate, floorDb: SAMPLE_FLOOR_DB, seq: (liveFrameRef.current?.seq || 0) + 1 };
  }, [isSample, rxMode, state.frequency, state.sampleRate]);

  useEffect(() => {
    if (!isSample || rxMode !== 'sweep') return;
    const { startHz, endHz } = band;
    rowsRef.current = [];
    for (let r = 200; r >= 0; r--) pushRow({ lo: startHz, hi: endHz, data: sampleSpectrum(startHz, endHz, SWEEP_CELLS, r) });
    const cells = sampleSpectrum(startHz, endHz, SWEEP_CELLS, 0);
    sweepRef.current = { startHz, endHz, cells, cursorHz: endHz, floorDb: SAMPLE_FLOOR_DB };
    setPeaks(findPeaks(cells, startHz, endHz, thresholdDb));
    setPeaksMeta({ band: { startHz, endHz }, ts: new Date(0).toISOString() });
    setSweepPass(1);
  }, [isSample, rxMode, band.startHz, band.endHz, thresholdDb]);

  // ---- signal meter ------------------------------------------------------------
  useEffect(() => {
    if (!hasSignal) { setLevel(null); return undefined; }
    const read = () => {
      if (isSample) {
        const f = liveFrameRef.current;
        if (!f) return;
        const bin = Math.round(((driver.listeningHz - (f.centerHz - f.sampleRate / 2)) / f.sampleRate) * f.spec.length);
        let max = -120;
        for (let i = Math.max(0, bin - 4); i <= Math.min(f.spec.length - 1, bin + 4); i++) max = Math.max(max, f.spec[i]);
        setLevel(max);
      } else setLevel(driver.rssi);
    };
    read();
    const iv = setInterval(read, 250);
    return () => clearInterval(iv);
  }, [hasSignal, isSample, driver, state.frequency, state.channelOffsetHz, state.sampleRate]);

  // ---- live spectrum frames from the driver -------------------------------
  useEffect(() => {
    let seq = 0;
    driver.onSpectrumCallback = (spec, peakDb, centerHz, sampleRate, floorDb) => {
      liveFrameRef.current = { spec, peakDb, centerHz, sampleRate, floorDb, seq: ++seq };
    };
    return () => { driver.onSpectrumCallback = null; };
  }, [driver]);

  // ---- audio -----------------------------------------------------------------
  useEffect(() => { driver.setSquelch(squelchDb); }, [squelchDb, driver]);
  // Also with audio off: the channel marker and its label follow the mode.
  useEffect(() => { driver.setAudioMode(audioMode); }, [audioMode, driver]);
  useEffect(() => { if (playerRef.current) playerRef.current.setVolume(volume / 100); }, [volume]);
  useEffect(() => {
    if (!audioOn || !isLiveRf) return undefined;
    let cancelled = false;
    let player = null;
    (async () => {
      try { player = await createHackRfAudioPlayer({ volume: volume / 100 }); }
      catch (e) { driver.log(e.message, 'warning'); setAudioOn(false); return; }
      if (cancelled) { player.close(); return; }
      playerRef.current = player;
      driver.log(`[Audio] Playback through ${player.kind === 'worklet' ? 'an AudioWorklet' : 'scheduled buffers'} at ${player.context.sampleRate} Hz.`, 'info');
      driver.enableAudio(audioMode);
      driver.onAudioCallback = (samples, rate, meta) => {
        const now = performance.now();
        if (now - chanTsRef.current > 150) { chanTsRef.current = now; setChannelDb(meta.channelDb); setSquelchOpen(meta.open); }
        if (!meta.open) return;
        player.push(samples, rate);
      };
    })();
    return () => {
      cancelled = true;
      driver.onAudioCallback = null;
      driver.disableAudio();
      if (playerRef.current) { playerRef.current.close(); playerRef.current = null; }
      setChannelDb(null);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [audioOn, isLiveRf, driver]);
  useEffect(() => { if (!isLiveRf && audioOn) setAudioOn(false); }, [isLiveRf, audioOn]);

  // ---- tuning helpers -----------------------------------------------------------
  // A new mode starts on its default channel filter.
  const pickMode = (m) => { setAudioMode(m); setBandwidthHz(null); };
  useEffect(() => { driver.setBandwidth?.(bandwidthHz); }, [bandwidthHz, driver]);
  const tuneTo = useCallback((hz, mode) => {
    const f = clampHz(hz);
    if (rxModeRef.current === 'sweep') { setSweepRunning(false); driver.stopSweep(); setRxMode('live'); }
    // With no radio the dial still moves; the next connect starts there.
    if (driver.connectionType) driver.sendCommand(`freq ${f}`);
    else driver.setStandbyFrequency?.(f);
    driver.setChannelOffset(0);
    if (mode) pickMode(mode);
  }, [driver, setRxMode]);
  const tuneAndListen = tuneTo;
  // Other pages (FREQMAN) tune through the deck so the mode follows the bookmark.
  useEffect(() => { if (tuneRef) tuneRef.current = tuneTo; }, [tuneRef, tuneTo]);
  const pickChannel = useCallback((hz) => {
    const snap = audioMode === 'WFM' ? 100000 : 1000;
    const off = Math.round((hz - driver.frequency) / snap) * snap;
    driver.setChannelOffset(off);
  }, [driver, audioMode]);

  const sweepActive = rxMode === 'sweep' && sweepRunning && isLiveRf;
  useEffect(() => { if (onSweepingChange) onSweepingChange(sweepActive); }, [sweepActive, onSweepingChange]);

  // ---- sweep runner ---------------------------------------------------------------
  useEffect(() => {
    if (rxMode !== 'sweep' || !sweepRunning || !isLiveRf) return undefined;
    let active = true;
    const { startHz, endHz } = band;
    const model = { startHz, endHz, cells: new Float32Array(SWEEP_CELLS).fill(NaN), cursorHz: startHz, floorDb: null };
    sweepRef.current = model;
    const cellOf = (f) => Math.min(SWEEP_CELLS - 1, Math.max(0, Math.floor(((f - startHz) / (endHz - startHz)) * SWEEP_CELLS)));

    const buildPeaks = () => {
      setPeaks(findPeaks(model.cells, startHz, endHz, thresholdRef.current));
      setPeaksMeta({ band: { startHz, endHz }, ts: new Date().toISOString() });
    };

    const run = async () => {
      while (active) {
        try {
          await driver.sweepBand({
            startHz, endHz,
            onSegment: ({ centerHz, spanHz, useSpanHz, spec }) => {
              if (!active) return;
              const N = spec.length;
              const lo = centerHz - spanHz / 2;
              const dcMask = spanHz * 0.012;
              const winLo = centerHz - useSpanHz / 2, winHi = centerHz + useSpanHz / 2;
              // Per cell max over the bins that fall into it (DC spike masked).
              const tmp = new Map();
              for (let i = 0; i < N; i++) {
                const f = lo + ((i + 0.5) / N) * spanHz;
                if (f < winLo || f > winHi || f < startHz || f > endHz) continue;
                const d = Math.abs(f - centerHz);
                let v = spec[i];
                if (d < dcMask) {
                  // Use the bin just outside the DC mask instead of the spike.
                  const j = Math.min(N - 1, Math.max(0, i + Math.round((dcMask * 1.3 * N) / spanHz) * (f < centerHz ? -1 : 1)));
                  v = spec[j];
                }
                const c = cellOf(f);
                const cur = tmp.get(c);
                if (cur === undefined || v > cur) tmp.set(c, v);
              }
              tmp.forEach((v, c) => { model.cells[c] = v; });
              model.cursorHz = winHi;
            }
          });
        } catch (e) { driver.log(`Sweep stopped: ${e.message}`, 'warning'); break; }
        if (!active) break;
        // One pass done: a row for the waterfall, the peaks, the floor.
        const filled = Array.from(model.cells).filter((v) => Number.isFinite(v)).sort((a, b) => a - b);
        model.floorDb = filled.length ? filled[filled.length >> 1] : null;
        pushRow({ lo: startHz, hi: endHz, data: Float32Array.from(model.cells) });
        buildPeaks();
        setSweepPass((p) => p + 1);
      }
    };
    run();
    return () => { active = false; driver.stopSweep(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rxMode, sweepRunning, isLiveRf, band.startHz, band.endHz, driver]);

  // ---- view (zoom / pan) ------------------------------------------------------------
  const currentBase = useCallback(() => {
    if (rxModeRef.current === 'sweep') { const b = bandRef.current; return { lo: b.startHz, hi: b.endHz }; }
    const c = driver.frequency, sr = driver.sampleRate;
    return { lo: c - sr / 2, hi: c + sr / 2 };
  }, [driver]);
  const getView = useCallback(() => {
    const base = currentBase();
    const prev = baseRef.current;
    if (!prev || prev.lo !== base.lo || prev.hi !== base.hi) {
      baseRef.current = base;
      const v = viewRef.current;
      if (v) {
        // Keep the zoom if it still fits in the new span, else fit.
        const span = v.hi - v.lo;
        if (span >= base.hi - base.lo) viewRef.current = null;
        else {
          let lo = Math.max(base.lo, Math.min(v.lo, base.hi - span));
          viewRef.current = { lo, hi: lo + span };
        }
      }
    }
    return viewRef.current || base;
  }, [currentBase]);
  const setView = useCallback((lo, hi) => {
    const base = baseRef.current || currentBase();
    const baseSpan = base.hi - base.lo;
    const minSpan = Math.max(baseSpan / 400, 2000);
    let span = Math.max(minSpan, Math.min(baseSpan, hi - lo));
    if (span >= baseSpan - 1) { viewRef.current = null; return; }
    lo = Math.max(base.lo, Math.min(lo, base.hi - span));
    viewRef.current = { lo, hi: lo + span };
  }, [currentBase]);
  const zoomAt = useCallback((fHz, factor) => {
    const v = getView();
    const span = v.hi - v.lo;
    const t = (fHz - v.lo) / span;
    const nspan = span * factor;
    setView(fHz - t * nspan, fHz - t * nspan + nspan);
  }, [getView, setView]);
  const zoomCenter = (factor) => { const v = getView(); zoomAt((v.lo + v.hi) / 2, factor); };
  const resetView = () => { viewRef.current = null; };

  const xToHz = useCallback((clientX) => {
    const cvs = canvasRef.current; if (!cvs) return 0;
    const rect = cvs.getBoundingClientRect();
    const v = getView();
    return v.lo + ((clientX - rect.left) / rect.width) * (v.hi - v.lo);
  }, [getView]);

  // Native wheel listener (React's is passive, so preventDefault would not stop page scroll).
  useEffect(() => {
    const cvs = canvasRef.current; if (!cvs) return undefined;
    const onWheel = (e) => { e.preventDefault(); zoomAt(xToHz(e.clientX), e.deltaY > 0 ? 1.25 : 0.8); };
    cvs.addEventListener('wheel', onWheel, { passive: false });
    return () => cvs.removeEventListener('wheel', onWheel);
  }, [zoomAt, xToHz]);

  const onMouseDown = (e) => {
    if (!hasSignal) return; dragRef.current = { x0: e.clientX, view: { ...getView() }, moved: false }; };
  const onMouseMove = (e) => {
    const d = dragRef.current; if (!d) return;
    const cvs = canvasRef.current; if (!cvs) return;
    const rect = cvs.getBoundingClientRect();
    const dx = e.clientX - d.x0;
    if (Math.abs(dx) > 4) d.moved = true;
    if (!d.moved) return;
    const span = d.view.hi - d.view.lo;
    const dHz = -(dx / rect.width) * span;
    setView(d.view.lo + dHz, d.view.hi + dHz);
  };
  const onMouseUp = (e) => {
    const d = dragRef.current; dragRef.current = null;
    if (!d || d.moved) return;
    const f = xToHz(e.clientX);
    if (rxModeRef.current === 'sweep') tuneAndListen(f);
    else if (hasSignal) pickChannel(f);
  };
  const onDoubleClick = (e) => { if (hasSignal && rxModeRef.current === 'live') tuneTo(xToHz(e.clientX)); };

  // ---- render loop -------------------------------------------------------------------
  useEffect(() => {
    const cvs = canvasRef.current; if (!cvs) return undefined;
    const ctx = cvs.getContext('2d');
    let anim, lastSeq = -1, lastInfoTs = 0;
    let colStarts = new Float64Array(W_DEFAULT + 1);
    const accent = themeRgb(cvs, '--tw-amber-400', '251 191 36');
    const accentSoft = themeRgb(cvs, '--tw-amber-400', '251 191 36', 0.16);
    const accentLive = themeRgb(cvs, '--tw-amber-400', '251 191 36', 0.28);
    const mark = themeRgb(cvs, '--tw-sky-300', '125 211 252');
    const bg = themeRgb(cvs, '--tw-slate-950', '2 6 23');
    const gridColor = themeRgb(cvs, '--tw-slate-800', '30 41 59');
    const textColor = themeRgb(cvs, '--tw-slate-300', '203 213 225');

    const render = () => {
      const { w: W, h: H } = dimsRef.current;
      const SPEC_H = specHeight(H);
      const wfH = Math.max(1, H - SPEC_H);
      if (colStarts.length !== W + 1) colStarts = new Float64Array(W + 1);
      const live = driver.connectionType === 'webusb' || driver.connectionType === 'sample';
      const mode = rxModeRef.current;
      const view = getView();
      const vlo = view.lo, vhi = view.hi, vspan = vhi - vlo;
      for (let x = 0; x <= W; x++) colStarts[x] = vlo + (x / W) * vspan;
      const now = performance.now();
      if (now - lastInfoTs > 200) {
        lastInfoTs = now;
        const base = baseRef.current;
        setViewInfo((p) => (p.lo === vlo && p.hi === vhi ? p : { lo: vlo, hi: vhi, zoomed: !!viewRef.current && !!base }));
      }

      // Ingest the newest live frame as a waterfall row.
      const f = liveFrameRef.current;
      let newRow = false;
      if (mode === 'live' && live && f && f.seq !== lastSeq) {
        lastSeq = f.seq;
        pushRow({ lo: f.centerHz - f.sampleRate / 2, hi: f.centerHz + f.sampleRate / 2, data: f.spec });
        newRow = true;
      }
      const sweep = sweepRef.current;
      const trace = mode === 'sweep'
        ? (sweep ? { lo: sweep.startHz, hi: sweep.endHz, data: sweep.cells } : null)
        : (live && f ? rowsRef.current[0] : null);
      const floor = mode === 'sweep' ? (sweep && sweep.floorDb != null ? sweep.floorDb : (f ? f.floorDb : -60)) : (f && f.floorDb != null ? f.floorDb : -60);
      const dbLo = floor - SPEC_FLOOR_PAD_DB, dbHi = floor + SPEC_RANGE_DB;
      const frac = (db) => (db - dbLo) / (dbHi - dbLo);

      // --- spectrum panel ---
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, W, SPEC_H);
      ctx.font = '12px monospace';
      ctx.lineWidth = 1;
      if (!live) {
        // The explanation is HTML over the canvas (see the display below).
        ctx.fillRect(0, SPEC_H, W, wfH);
        anim = requestAnimationFrame(render);
        return;
      }
      // dB grid
      const dbStep = 20;
      for (let db = Math.ceil(dbLo / dbStep) * dbStep; db <= dbHi; db += dbStep) {
        const y = Math.round(SPEC_H - frac(db) * SPEC_H) + 0.5;
        ctx.strokeStyle = gridColor; ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke();
        ctx.fillStyle = textColor; if (y > 16 && y < SPEC_H - 18) ctx.fillText(`${db}`, 4, y - 3);
      }
      // frequency ticks
      const step = niceStep(vspan, Math.max(3, Math.floor(W / 110)));
      const dec = step >= 1e6 ? (step >= 10e6 ? 0 : 1) : step >= 1e5 ? 2 : step >= 1e4 ? 3 : step >= 1e3 ? 4 : 5;
      for (let fTick = Math.ceil(vlo / step) * step; fTick <= vhi; fTick += step) {
        const x = Math.round(((fTick - vlo) / vspan) * W) + 0.5;
        ctx.strokeStyle = gridColor; ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke();
        ctx.fillStyle = textColor;
        const label = `${(fTick / 1e6).toFixed(dec)}`;
        if (x + 3 + ctx.measureText(label).width < W) ctx.fillText(label, x + 3, SPEC_H - 4);
      }

      // trace
      if (trace) {
        ctx.beginPath();
        let started = false;
        let peakV = -Infinity, peakX = 0;
        for (let x = 0; x < W; x++) {
          const v = sampleRow(trace, colStarts[x], colStarts[x + 1]);
          if (!Number.isFinite(v)) { started = false; continue; }
          const y = SPEC_H - 16 - Math.max(0, Math.min(1, frac(v))) * (SPEC_H - 34);
          if (!started) { ctx.moveTo(x, y); started = true; } else ctx.lineTo(x, y);
          if (v > peakV) { peakV = v; peakX = x; }
        }
        ctx.strokeStyle = traceColorRef.current;
        ctx.lineWidth = 1.2;
        ctx.stroke();
        if (Number.isFinite(peakV)) {
          const summary = `peak ${peakV.toFixed(0)} dBFS @ ${fmtMHz(colStarts[peakX], vspan)}  floor ${floor.toFixed(0)}`;
          ctx.fillStyle = textColor;
          ctx.fillText(summary, Math.max(30, W - ctx.measureText(summary).width - 6), 14);
        }
      } else {
        ctx.fillStyle = textColor;
        ctx.fillText(mode === 'sweep' ? 'Press START to scan the band.' : 'Waiting for IQ from the HackRF…', 16, SPEC_H / 2);
      }

      // Bookmarks in view, labelled where there is room.
      ctx.fillStyle = mark;
      let labelEnd = -Infinity;
      for (const b of [...bookmarksRef.current].sort((x, y) => x.freq - y.freq)) {
        if (b.freq < vlo || b.freq > vhi) continue;
        const x = ((b.freq - vlo) / vspan) * W;
        ctx.beginPath(); ctx.moveTo(x, 50); ctx.lineTo(x - 4, 42); ctx.lineTo(x + 4, 42); ctx.closePath(); ctx.fill();
        const name = b.label.length > 18 ? `${b.label.slice(0, 17)}…` : b.label;
        const width = ctx.measureText(name).width;
        if (x + 6 > labelEnd && x + 6 + width < W) { ctx.fillText(name, x + 6, 49); labelEnd = x + 14 + width; }
      }

      if (mode === 'live') {
        // LO centre and the listening channel.
        const c = driver.frequency;
        const xC = ((c - vlo) / vspan) * W;
        if (xC >= 0 && xC <= W) {
          ctx.strokeStyle = textColor; ctx.setLineDash([3, 3]);
          ctx.beginPath(); ctx.moveTo(xC + 0.5, 0); ctx.lineTo(xC + 0.5, H); ctx.stroke(); ctx.setLineDash([]);
        }
        const lf = c + driver.channelOffsetHz;
        const bw = channelBandwidthHz(driver.audioMode, driver.bandwidthHz);
        const x0 = ((lf - bw / 2 - vlo) / vspan) * W, x1 = ((lf + bw / 2 - vlo) / vspan) * W;
        if (x1 >= 0 && x0 <= W) {
          ctx.fillStyle = audioOnRef.current ? accentLive : accentSoft;
          ctx.fillRect(Math.max(0, x0), 0, Math.max(2, Math.min(W, x1) - Math.max(0, x0)), H);
          const xm = ((lf - vlo) / vspan) * W;
          ctx.strokeStyle = accent; ctx.beginPath(); ctx.moveTo(xm + 0.5, 0); ctx.lineTo(xm + 0.5, H); ctx.stroke();
          ctx.fillStyle = accent; ctx.font = 'bold 12px monospace';
          ctx.fillText(`${fmtMHz(lf, vspan)} ${driver.audioMode}`, Math.min(W - 160, Math.max(2, xm + 6)), 30);
          ctx.font = '12px monospace';
        }
        const sql = squelchRef.current;
        if (sql > -150) {
          const y = Math.round(SPEC_H - Math.max(0, Math.min(1, frac(sql))) * SPEC_H) + 0.5;
          ctx.strokeStyle = accent; ctx.setLineDash([4, 4]);
          ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke(); ctx.setLineDash([]);
          ctx.fillStyle = accent; ctx.fillText(`SQL ${sql} dBFS`, W - 110, y - 3);
        }
      } else if (sweep) {
        const y = Math.round(SPEC_H - 16 - Math.max(0, Math.min(1, frac(thresholdRef.current))) * (SPEC_H - 34)) + 0.5;
        ctx.strokeStyle = accent; ctx.setLineDash([4, 4]);
        ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke(); ctx.setLineDash([]);
        ctx.fillStyle = accent; ctx.fillText(`threshold ${thresholdRef.current} dBFS`, W - 180, y - 4);
        const xc = ((sweep.cursorHz - vlo) / vspan) * W;
        if (driver.connectionType === 'webusb' && xc >= 0 && xc <= W) { ctx.fillRect(xc - 1, 0, 2, SPEC_H); }
        for (const p of peaksRef.current) {
          const x = ((p.freqHz - vlo) / vspan) * W;
          if (x < 0 || x > W) continue;
          ctx.beginPath(); ctx.moveTo(x, 7); ctx.lineTo(x - 5, 0); ctx.lineTo(x + 5, 0); ctx.closePath(); ctx.fill();
        }
      }

      // --- waterfall ---
      const rows = rowsRef.current;
      const LUT = lutRef.current;
      const wfKey = `${vlo}:${vhi}:${rowsVerRef.current}:${Math.round(floor * 2)}:${themeIdRef.current}:${wfH}`;
      const cache = wfCacheRef.current;
      if (!cache.img || cache.key !== wfKey || newRow) {
        const img = cache.img && cache.img.width === W && cache.img.height === wfH ? cache.img : ctx.createImageData(W, wfH);
        const px = img.data;
        px.fill(0);
        const mapCache = new Map();
        const scale = 255 / (dbHi - dbLo);
        for (let r = 0; r < rows.length && r < wfH; r++) {
          const row = rows[r];
          const mk = `${row.lo}:${row.hi}:${row.data.length}`;
          let map = mapCache.get(mk);
          if (!map) {
            // Per column: [b0, b1) bin range in this row (b1 <= b0 means empty).
            map = new Int32Array(W * 2);
            const N = row.data.length, k = N / (row.hi - row.lo);
            for (let x = 0; x < W; x++) {
              const f0 = colStarts[x], f1 = colStarts[x + 1];
              if (f1 <= row.lo || f0 >= row.hi) { map[2 * x] = 0; map[2 * x + 1] = 0; continue; }
              let b0 = Math.floor((f0 - row.lo) * k), b1 = Math.ceil((f1 - row.lo) * k);
              if (b0 < 0) b0 = 0; if (b1 > N) b1 = N; if (b1 <= b0) b1 = Math.min(N, b0 + 1);
              map[2 * x] = b0; map[2 * x + 1] = b1;
            }
            mapCache.set(mk, map);
          }
          const data = row.data;
          let o = r * W * 4;
          for (let x = 0; x < W; x++, o += 4) {
            const b0 = map[2 * x], b1 = map[2 * x + 1];
            if (b1 <= b0) { px[o + 3] = 255; px[o] = 6; px[o + 1] = 8; px[o + 2] = 19; continue; }
            let m = -Infinity;
            for (let b = b0; b < b1; b++) if (data[b] > m) m = data[b];
            if (!Number.isFinite(m)) { px[o + 3] = 255; px[o] = 6; px[o + 1] = 8; px[o + 2] = 19; continue; }
            let v = ((m - dbLo) * scale) | 0;
            if (v < 0) v = 0; else if (v > 255) v = 255;
            px[o] = LUT[v * 3]; px[o + 1] = LUT[v * 3 + 1]; px[o + 2] = LUT[v * 3 + 2]; px[o + 3] = 255;
          }
        }
        // Rows not yet filled: dark.
        for (let o = rows.length * W * 4; o < px.length; o += 4) { px[o] = 6; px[o + 1] = 8; px[o + 2] = 19; px[o + 3] = 255; }
        cache.img = img; cache.key = wfKey;
      }
      ctx.putImageData(cache.img, 0, SPEC_H);

      anim = requestAnimationFrame(render);
    };
    render();
    return () => cancelAnimationFrame(anim);
  }, [driver, getView]);

  // ---- UI ----------------------------------------------------------------------------
  const listeningHz = state.frequency + (state.channelOffsetHz || 0);
  const vspan = viewInfo.hi - viewInfo.lo;
  const sweeping = rxMode === 'sweep';
  const gainsOff = !hasSignal || state.agcEnabled;
  const liveOnly = isSample ? SAMPLE_REASON : 'Connect over WebUSB (HackRF mode) to listen';
  const field = 'rounded border border-slate-700 bg-slate-950 px-1.5 py-1 text-xs text-slate-100 disabled:opacity-40';
  const key = (active) => `rounded border px-2 py-1 text-xs font-bold transition disabled:opacity-40 ${active ? 'border-amber-400 bg-amber-400 text-slate-950' : 'border-slate-700 bg-slate-900 text-slate-200 hover:border-amber-500/60'}`;
  const heading = 'mb-1.5 text-xs font-bold uppercase tracking-widest text-amber-300';
  const group = 'border-b border-slate-800 px-2.5 py-2';
  const row = 'flex items-center gap-2 text-xs text-slate-300';
  const tuneInput = () => { const m = parseFloat(freqInput); if (!isNaN(m)) tuneTo(m * 1e6); };
  const gain = (label, value, max, step, cmd, help) => (
    <label className={row} title={help}>
      <span className="w-8 font-bold">{label}</span>
      <input type="range" min="0" max={max} step={step} value={value} disabled={gainsOff} aria-label={`${label} gain`}
        onChange={(e) => driver.sendCommand(`${cmd} ${e.target.value}`)} className="min-w-0 flex-1 accent-amber-400 disabled:opacity-40" />
      <span className="w-10 text-right font-bold tabular-nums text-slate-100">{value} dB</span>
    </label>
  );
  const exportPeaks = () => {
    const blob = new Blob([peaksToCsv(peaks, peaksMeta.band, isSample ? 'sample' : peaksMeta.ts)], { type: 'text/csv' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = isSample ? 'sweep-peaks-SAMPLE.csv' : `sweep-peaks-${peaksMeta.ts.replace(/[:.]/g, '-')}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
  const near = (hz) => bookmarkNear(bookmarks, hz, sweeping ? Math.max(12500, (band.endHz - band.startHz) / SWEEP_CELLS) : 12500);
  const listening = near(listeningHz);

  return (
    <div className="flex min-w-0 flex-col gap-2 text-xs @md:min-h-0 @md:flex-1">
      {/* VFO bar (the scanner has its own strip and needs the height) */}
      <div className={sweeping ? 'hidden' : 'flex shrink-0 flex-wrap items-center gap-2'}>
        <FrequencyDial hz={state.frequency} onTune={(hz) => tuneTo(hz)}
          title="LO frequency. Wheel over a digit, click its upper or lower half, use the arrow keys or type." />
        <SignalMeter db={audioOn && channelDb != null ? channelDb : level} label={audioOn ? 'Channel' : 'Signal'} />
        <div className="flex rounded-md border border-slate-800 bg-slate-950 p-0.5" role="group" aria-label="Demodulation mode">
          {['WFM', 'NFM', 'AM', 'USB', 'LSB'].map((m) => (
            <button key={m} type="button" onClick={() => pickMode(m)} aria-pressed={audioMode === m}
              className={`rounded px-2 py-1 text-xs font-bold ${audioMode === m ? 'bg-amber-400 text-slate-950' : 'text-slate-300 hover:text-slate-50'}`}>{m}</button>
          ))}
        </div>
        <label className={row}>BW
          <select aria-label="Channel bandwidth" value={bandwidthHz || ''} disabled={MODE_BANDWIDTH_CHOICES[audioMode].length < 2}
            onChange={(e) => setBandwidthHz(e.target.value ? Number(e.target.value) : null)} className={field} title="Channel filter width (NFM and AM)">
            {MODE_BANDWIDTH_CHOICES[audioMode].map((bw) => <option key={bw || 0} value={bw || ''}>{fmtSpan(channelBandwidthHz(audioMode, bw))}</option>)}
          </select>
        </label>
        <div className="min-w-0 text-xs text-slate-300" title="The channel being demodulated">
          <div><span className="font-bold tabular-nums text-slate-100">{(listeningHz / 1e6).toFixed(4)} MHz</span>
            {state.channelOffsetHz ? <span className="text-slate-400"> ({state.channelOffsetHz > 0 ? '+' : ''}{(state.channelOffsetHz / 1e3).toFixed(1)} kHz)</span> : null}
            {state.channelOffsetHz ? <button type="button" onClick={() => tuneTo(listeningHz)} className="ml-1 rounded border border-slate-700 bg-slate-900 px-1 text-slate-200 hover:border-amber-500/60" title="Move the LO onto the channel"><Crosshair className="inline h-3 w-3" /> centre</button> : null}
          </div>
          <div className="max-w-[16rem] truncate text-sky-300">{listening ? listening.label : 'no bookmark here'}</div>
        </div>
      </div>

      <div className="flex min-w-0 flex-col gap-2 @md:min-h-0 @md:flex-1 @md:flex-row">
        {/* Radio controls */}
        <aside aria-label="Radio controls" className="order-2 shrink-0 overflow-y-auto rounded-md border border-slate-800 bg-slate-900/80 @md:order-1 @md:w-60">
          <div className={group}>
            <h3 className={heading}>Tuning</h3>
            <div className="flex items-center gap-1">
              <input type="text" value={freqInput} onChange={(e) => setFreqInput(e.target.value)} aria-label="Frequency in MHz"
                onKeyDown={(e) => { if (e.key === 'Enter') tuneInput(); }} className={`${field} w-24 min-w-0 flex-1`} title="Centre frequency in MHz (Enter to tune)" />
              <span className="text-slate-400">MHz</span>
              <button type="button" onClick={tuneInput} className={key(false)}>TUNE</button>
            </div>
            <div className="mt-1.5 flex items-center gap-1">
              <button type="button" onClick={() => tuneTo(state.frequency - stepHz)} className={key(false)} title="Step down">−</button>
              <select value={stepHz} onChange={(e) => setStepHz(parseInt(e.target.value, 10))} className={`${field} min-w-0 flex-1`} aria-label="Tuning step" title="Tuning step">
                {TUNE_STEPS.map((s) => <option key={s.v} value={s.v}>step {s.l}</option>)}
              </select>
              <button type="button" onClick={() => tuneTo(state.frequency + stepHz)} className={key(false)} title="Step up">+</button>
            </div>
            <select value={QUICK_FREQS.some((q) => q.hz === state.frequency) ? state.frequency : ''} onChange={(e) => { const q = QUICK_FREQS.find((x) => String(x.hz) === e.target.value); if (q) tuneTo(q.hz, q.mode); }}
              className={`${field} mt-1.5 w-full`} aria-label="Quick presets" title="Quick presets">
              <option value="">Quick presets…</option>
              {QUICK_FREQS.map((q) => <option key={q.hz} value={q.hz}>{q.label}{q.mode ? ` (${q.mode})` : ''}</option>)}
            </select>
            <label className={`${row} mt-1.5`}>SPAN
              <select value={state.sampleRate} onChange={(e) => driver.setSampleRate(parseInt(e.target.value, 10))}
                className={`${field} min-w-0 flex-1`} title="HackRF sample rate = visible bandwidth">
                {HACKRF_SAMPLE_RATES.map((r) => <option key={r} value={r}>{r / 1e6} MHz</option>)}
              </select>
            </label>
            {onBookmark && !sweeping && (
              <button type="button" onClick={() => onBookmark(listeningHz, audioMode, channelBandwidthHz(audioMode, bandwidthHz))} className={`${key(false)} mt-1.5 flex w-full items-center justify-center gap-1.5`}>
                <BookmarkPlus className="h-3.5 w-3.5" /> Bookmark this channel
              </button>
            )}
          </div>

          <div className={group}>
            <h3 className={heading}>RF gain</h3>
            {gain('LNA', state.lnaGain, 40, 8, 'lna', 'LNA (RF) gain, 0–40 dB in 8 dB steps')}
            {gain('VGA', state.vgaGain, 62, 2, 'vga', 'VGA (baseband) gain, 0–62 dB in 2 dB steps')}
            <div className="mt-1.5 flex gap-1.5">
              <button type="button" onClick={() => driver.sendCommand(`amp ${state.amp > 0 ? '0' : '1'}`)} disabled={!hasSignal} aria-pressed={state.amp > 0}
                className={`${key(state.amp > 0)} flex-1`} title="RF front-end amplifier (+14 dB). Keep off on strong signals.">
                AMP {state.amp > 0 ? '+14' : 'OFF'}
              </button>
              <button type="button" onClick={() => driver.setAgc(!state.agcEnabled)} disabled={!isLiveRf} aria-pressed={!!state.agcEnabled}
                className={`${key(state.agcEnabled)} flex flex-1 items-center justify-center gap-1`}
                title={isSample ? SAMPLE_REASON : 'Automatic gain: holds the IQ RMS between 7 and 22 ADC counts (VGA first, then LNA)'}>
                <Activity className="h-3.5 w-3.5" /> AGC
              </button>
            </div>
          </div>

          <div className={group}>
            <h3 className={heading}>Audio</h3>
            <button type="button" onClick={() => setAudioOn(!audioOn)} disabled={!isLiveRf}
              title={isLiveRf ? 'Demodulate the channel to audio through your speakers' : liveOnly}
              className={`${key(audioOn)} flex w-full items-center justify-center gap-1.5`}>
              <Headphones className="h-3.5 w-3.5" /> {audioOn ? 'LISTENING' : 'LISTEN'}
            </button>
            <label className={`${row} mt-1.5`} title="Squelch: mute below this channel power">
              <span className="w-8 font-bold">SQL</span>
              <input type="range" min="-100" max="-10" value={Math.max(-100, squelchDb)} aria-label="Squelch" onChange={(e) => setSquelchDb(parseInt(e.target.value, 10) <= -100 ? -200 : parseInt(e.target.value, 10))} className="min-w-0 flex-1 accent-amber-400" />
              <span className="w-10 text-right tabular-nums text-slate-100">{squelchDb <= -100 ? 'open' : squelchDb}</span>
            </label>
            <label className={row} title="Volume">
              <span className="w-8"><Volume2 className="h-3.5 w-3.5" /></span>
              <input type="range" min="0" max="100" value={volume} aria-label="Volume" onChange={(e) => setVolume(parseInt(e.target.value, 10))} className="min-w-0 flex-1 accent-amber-400" />
              <span className="w-10 text-right tabular-nums text-slate-100">{volume}%</span>
            </label>
            {audioOn && !squelchOpen && <div className="text-slate-400">squelched</div>}
          </div>

          <div className={group}>
            <h3 className={heading}>IQ record</h3>
            <RecordControls driver={driver} state={state} compact />
          </div>

          <div className={group}>
            <h3 className={heading}>Display</h3>
            <label className={row} title="Waterfall colour theme">
              <span className="inline-block h-3 w-8 shrink-0 rounded border border-slate-700" style={{ background: themeGradient(themeId) }} />
              <select value={themeId} onChange={(e) => setThemeId(e.target.value)} aria-label="Waterfall colours" className={`${field} min-w-0 flex-1`}>
                {WATERFALL_THEMES.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
              </select>
            </label>
            <div className="mt-1.5 flex gap-1.5">
              <button type="button" onClick={() => zoomCenter(0.5)} className={`${key(false)} flex flex-1 justify-center`} title="Zoom in (or mouse wheel on the display)"><ZoomIn className="h-3.5 w-3.5" /></button>
              <button type="button" onClick={() => zoomCenter(2)} className={`${key(false)} flex flex-1 justify-center`} title="Zoom out"><ZoomOut className="h-3.5 w-3.5" /></button>
              <button type="button" onClick={resetView} className={`${key(viewInfo.zoomed)} flex flex-1 justify-center`} title="Fit the whole span"><Maximize2 className="h-3.5 w-3.5" /></button>
            </div>
          </div>
        </aside>

        {/* Spectrum, waterfall, scanner */}
        <div className="order-1 flex min-w-0 flex-col gap-2 @md:order-2 @md:min-h-0 @md:flex-1">
          {sweeping && (
            <div className="flex shrink-0 flex-wrap items-center gap-2 rounded-md border border-slate-800 bg-slate-900/80 px-2 py-1.5">
              <select value={band.name === 'Custom' ? 'Custom' : preset.name} aria-label="Band" onChange={(e) => { setPreset(SWEEP_PRESETS.find((p) => p.name === e.target.value) || SWEEP_PRESETS[0]); setCustomStart(''); setCustomEnd(''); }} className={`${field} w-52`}>
                {band.name === 'Custom' && <option value="Custom">Custom range</option>}
                {SWEEP_PRESETS.map((p) => <option key={p.name} value={p.name}>{p.name}</option>)}
              </select>
              <input type="text" placeholder="start MHz" aria-label="Start MHz" value={customStart} onChange={(e) => setCustomStart(e.target.value)} className={`${field} w-20`} />
              <input type="text" placeholder="end MHz" aria-label="End MHz" value={customEnd} onChange={(e) => setCustomEnd(e.target.value)} className={`${field} w-20`} />
              <button type="button" onClick={() => setSweepRunning((v) => !v)} disabled={!isLiveRf} title={isSample ? SAMPLE_REASON : 'Pause or restart the sweep'}
                className={`${key(false)} flex items-center gap-1`}>
                {sweepRunning && isLiveRf ? <Square className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />} {sweepRunning && isLiveRf ? 'PAUSE' : 'START'}
              </button>
              <label className="flex items-center gap-1.5 text-slate-300">Threshold
                <input type="range" min="-90" max="-10" aria-label="Threshold" value={thresholdDb} onChange={(e) => setThresholdDb(parseInt(e.target.value, 10))} className="w-20 accent-amber-400" />
                <span className="w-14 tabular-nums text-slate-100">{thresholdDb} dB</span>
              </label>
              <span className="text-slate-400" title={`${fmtSpan(state.sampleRate * 0.6)} per hop; a wider SPAN makes passes faster`}>{isSample ? 'sample pass' : `pass ${sweepPass}`}</span>
            </div>
          )}

          <div ref={displayRef} className={`relative shrink-0 overflow-hidden rounded-md border border-slate-700 bg-slate-950 @md:shrink @md:flex-1 ${sweeping ? 'h-64 @md:h-auto @md:min-h-[150px]' : 'h-80 @md:h-auto @md:min-h-[260px]'}`}>
            <canvas
              ref={canvasRef} width={W_DEFAULT} height={H_DEFAULT} aria-label="Spectrum and waterfall" className="absolute inset-0 block h-full w-full select-none"
              style={{ cursor: hasSignal ? (dragRef.current ? 'grabbing' : 'crosshair') : 'default' }}
              onMouseDown={onMouseDown} onMouseMove={onMouseMove} onMouseUp={onMouseUp} onMouseLeave={() => { dragRef.current = null; }}
              onDoubleClick={onDoubleClick}
            />
            {!hasSignal && (
              <div data-empty-state className="absolute inset-0 flex flex-col items-center justify-center gap-2 px-4 text-center">
                <Radio className="h-10 w-10 text-amber-300" />
                <h3 className="font-display text-xl font-bold tracking-wide text-slate-100">{state.connectionType === 'serial' ? 'The serial console has no IQ' : 'No radio connected'}</h3>
                <p className="max-w-md text-xs leading-relaxed text-slate-300">
                  {state.connectionType === 'serial'
                    ? 'Put the PortaPack in HackRF mode, disconnect, and click Connect WebUSB to get the spectrum and waterfall.'
                    : 'Plug in a HackRF One (or a PortaPack in HackRF mode) and click Connect WebUSB, or click Sample receiver to try the controls without a radio.'}
                </p>
              </div>
            )}
          </div>
          <div className="shrink-0 text-xs text-slate-400">
            {hasSignal ? `${fmtMHz(viewInfo.lo, vspan)} – ${fmtMHz(viewInfo.hi, vspan)} · ` : ''}wheel: zoom · drag: pan · click: {sweeping ? 'tune' : 'pick channel'} · double-click: centre LO
          </div>

          <CaptureResultStrip driver={driver} state={state} />

          {sweeping && (
            <section aria-label="Peaks" className="flex shrink-0 flex-col rounded-md border border-slate-800 bg-slate-900/80 @md:h-44">
              <div className="flex flex-wrap items-center gap-2 border-b border-slate-800 px-2 py-1">
                <span className="font-bold uppercase tracking-widest text-amber-300">Peaks above threshold ({peaks.length})</span>
                <span className="min-w-0 flex-1 truncate text-slate-400">{(band.startHz / 1e6).toFixed(1)} – {(band.endHz / 1e6).toFixed(1)} MHz · last complete pass</span>
                <button type="button" disabled={!peaks.length || !peaksMeta} onClick={exportPeaks} className={`${key(false)} flex items-center gap-1`}>
                  <Download className="h-3.5 w-3.5" /> Export peaks CSV
                </button>
              </div>
              <div className="min-h-0 flex-1 overflow-auto">
                <DataTable dense rowKey="id" rows={peaks}
                  empty={sweepPass === 0 ? (hasSignal ? 'Waiting for the first pass…' : 'Connect a radio to scan.') : 'Nothing above the threshold. Lower it, or pick another band.'}
                  columns={[
                    { key: 'freqHz', label: 'Frequency', render: (p) => <span className="font-bold tabular-nums text-amber-300">{(p.freqHz / 1e6).toFixed(4)} MHz</span> },
                    { key: 'powerDb', label: 'Level', align: 'right', render: (p) => `${p.powerDb} dBFS` },
                    { key: 'name', label: 'Bookmark', render: (p) => near(p.freqHz)?.label || <span className="text-slate-400">–</span> },
                    { key: 'act', label: '', align: 'right', render: (p) => (
                      <span className="inline-flex gap-1">
                        <button type="button" onClick={() => tuneTo(p.freqHz)} className="inline-flex items-center gap-1 whitespace-nowrap rounded border border-slate-700 bg-slate-950 px-1.5 text-slate-100 hover:border-amber-500/60"><ArrowUpRight className="h-3 w-3" /> Tune &amp; Listen</button>
                        {onBookmark && <button type="button" title="Bookmark this peak" aria-label={`Bookmark ${(p.freqHz / 1e6).toFixed(4)} MHz`} onClick={() => onBookmark(p.freqHz, audioMode, channelBandwidthHz(audioMode, bandwidthHz))} className="rounded border border-slate-700 bg-slate-950 px-1 text-slate-100 hover:border-amber-500/60"><BookmarkPlus className="h-3 w-3" /></button>}
                      </span>
                    ) }
                  ]} />
              </div>
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
