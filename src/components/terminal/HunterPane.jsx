import React from 'react';
import { Radar, Square } from 'lucide-react';
import { CANDIDATE_BAUD_RATES } from '../../utils/baudScanner';
import { BTN, BTN_ON, BTN_OFF } from './styles';

const scoreTone = (c) => (c > 70 ? 'text-emerald-300' : c > 35 ? 'text-amber-300' : 'text-slate-300');
const TH = 'sticky top-0 border-b border-slate-700 bg-slate-900 px-2 py-1 text-left font-bold uppercase tracking-wider text-slate-300';

/** The side pane: scan the candidate rates and score what each one received. */
export default function HunterPane({ results, scanning, testing, probeMode, onToggleProbe, onRun, onStop, onApply, message, disabledReason, currentBaud }) {
  const best = results.reduce((a, r) => (!a || r.confidence > a.confidence ? r : a), null);
  return (
    <div data-testid="terminal-hunter" className="flex min-h-[300px] flex-1 flex-col overflow-hidden rounded-lg border border-slate-700 bg-slate-950 text-xs">
      <div className="flex flex-wrap items-center gap-1.5 border-b border-slate-800 bg-slate-900/80 px-2 py-1.5">
        <span className="font-bold uppercase tracking-wider text-slate-100">Baud Hunter</span>
        <button type="button" onClick={onToggleProbe} disabled={scanning} title="Active sends a CR/LF at each rate; passive only listens" className={`${BTN} ${BTN_OFF} ml-auto`}>
          {probeMode === 'active' ? 'Probe: Active (CR LF)' : 'Probe: Passive (Listen)'}
        </button>
        {scanning && <button type="button" onClick={onStop} className={`${BTN} border-rose-500/50 bg-rose-500/10 text-rose-300`}><Square className="h-3 w-3" /> STOP</button>}
        <button type="button" onClick={onRun} disabled={scanning || !!disabledReason} title={disabledReason || undefined} className={`${BTN} ${BTN_ON}`}>
          <Radar className={`h-3.5 w-3.5 ${scanning ? 'animate-spin' : ''}`} />
          {scanning ? `SCANNING ${testing || ''}...` : 'RUN BAUD SCAN'}
        </button>
      </div>
      <p className="border-b border-slate-800 px-2 py-1.5 leading-relaxed text-slate-300">
        Reopens the port at {CANDIDATE_BAUD_RATES.length} rates and scores each sample by printable ASCII and entropy.
      </p>
      {disabledReason && <p className="px-2 py-1 text-amber-300">{disabledReason}</p>}
      {message && <p role="status" className="px-2 py-1 text-amber-300">{message}</p>}
      <div className="min-h-0 flex-1 basis-0 overflow-auto">
        <table className="w-full border-collapse">
          <thead>
            <tr><th className={TH}>Baud</th><th className={TH}>Score</th><th className={TH}>Verdict</th><th className={TH}><span className="sr-only">Apply</span></th></tr>
          </thead>
          <tbody>
            {results.map((r) => (
              <tr key={r.baud} className={`border-b border-slate-800/70 ${r === best && r.confidence > 50 ? 'bg-emerald-500/10' : ''}`}>
                <td className="px-2 py-0.5 align-top font-bold tabular-nums text-slate-100">{r.baud}</td>
                <td className={`px-2 py-0.5 align-top font-bold tabular-nums ${scoreTone(r.confidence)}`}>{r.confidence}%</td>
                <td className="px-2 py-0.5 align-top text-slate-200">
                  {r.verdict}
                  {r.previewText && r.confidence > 50 && <div className="max-w-[13rem] truncate text-slate-300">{r.previewText}</div>}
                </td>
                <td className="px-2 py-0.5 text-right align-top">
                  <button type="button" onClick={() => onApply(r.baud)} disabled={r.baud === currentBaud || !!disabledReason} className={`${BTN} ${BTN_OFF}`}>{r.baud === currentBaud ? 'In use' : 'Apply'}</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {results.length === 0 && <p className="px-3 py-8 text-center text-slate-300">No scan yet. Run one while the device is printing.</p>}
      </div>
    </div>
  );
}
