import React, { useEffect, useRef, useState } from 'react';
import { BTN, BTN_ON, BTN_OFF } from './styles';

/** Bytes per second between samples taken once a second. */
function useRate(total, live) {
  const now = useRef(total);
  now.current = total;
  const [rate, setRate] = useState(0);
  useEffect(() => {
    if (!live) { setRate(0); return undefined; }
    let last = now.current;
    const t = setInterval(() => { setRate(Math.max(0, now.current - last)); last = now.current; }, 1000);
    return () => clearInterval(t);
  }, [live]);
  return rate;
}

const INPUTS = [['cts', 'CTS'], ['dsr', 'DSR'], ['dcd', 'DCD'], ['ri', 'RI']];

/** Line summary, RX/TX counters, modem lines and break. */
export default function StatusBar({ sample, isConnected, stats, signals, summary, onToggleSignal, onBreak, onResetCounters, signalsAvailable }) {
  const rxRate = useRate(stats.rxBytes, isConnected);
  const txRate = useRate(stats.txBytes, isConnected);
  const why = sample ? 'Sample log: no port is open' : 'Connect a serial port to drive the control lines';
  return (
    <>
      <span className="font-bold text-slate-100">{summary}</span>
      <span>RX <b data-testid="rx-count" className="tabular-nums text-emerald-300">{stats.rxBytes}</b> B <span className="tabular-nums text-slate-400">{rxRate} B/s</span></span>
      <span>TX <b data-testid="tx-count" className="tabular-nums text-amber-300">{stats.txBytes}</b> B <span className="tabular-nums text-slate-400">{txRate} B/s</span></span>
      <button type="button" onClick={onResetCounters} disabled={sample} title={sample ? why : 'Zero the RX and TX counters and the byte stream'} className={`${BTN} ${BTN_OFF}`}>Zero</button>
      <span className="flex flex-wrap items-center gap-1">
        {['dtr', 'rts'].map((line) => (
          <button key={line} type="button" onClick={() => onToggleSignal(line)} disabled={!signalsAvailable} aria-pressed={!!signals[line]} title={signalsAvailable ? `Toggle ${line.toUpperCase()}` : why} className={`${BTN} ${signals[line] ? BTN_ON : BTN_OFF}`}>{line.toUpperCase()}</button>
        ))}
        <button type="button" onClick={() => onBreak(250)} disabled={!signalsAvailable} title={signalsAvailable ? 'Hold TX low for 250 ms' : why} className={`${BTN} ${BTN_OFF}`}>Break</button>
      </span>
      <span className="flex items-center gap-2" aria-label="Input lines">
        {INPUTS.map(([key, label]) => (
          <span key={key} data-signal={key} data-on={!!signals[key]} className="flex items-center gap-1">
            <span aria-hidden="true" className={`h-2 w-2 rounded-full ${signals[key] ? 'bg-emerald-400' : 'border border-slate-500'}`} />
            {label}
          </span>
        ))}
      </span>
    </>
  );
}
