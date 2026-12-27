import React from 'react';
import { Activity, Camera, Download } from 'lucide-react';
import { DataTable, ToolbarButton } from '../../common/product';
import { CH_TEXT, FIELD, Graticule, KEY, LABEL, SECTION, si } from './views';

/** Waveform display, channel / timebase readouts and the scope's front-panel keys. */
export default function ScopePage({
  isScope, family, sample, busy, channels, onChannels, points, onPoints, waves, settings, shot, view, onView,
  onFetch, onScreenshot, onAcquire, onCsv, onSaveImage
}) {
  const rows = Object.entries(waves).map(([ch, wf]) => ({ ch: Number(ch), ...wf }));
  const columns = [
    { key: 'ch', label: 'Ch', render: (r) => <b className={CH_TEXT[r.ch - 1]}>CH{r.ch}</b> },
    { key: 'points', label: 'Points', align: 'right' },
    ...[['pp', 'Vpp'], ['min', 'Min'], ['max', 'Max'], ['mean', 'Mean'], ['rms', 'RMS']].map(([k, label]) => ({ key: k, label, align: 'right', render: (r) => si(r.stats?.[k], 'V') })),
    { key: 'freq', label: 'Freq', align: 'right', render: (r) => (r.stats?.freq ? si(r.stats.freq, 'Hz') : '--') },
    { key: 'rate', label: 'Sample rate', align: 'right', render: (r) => si(1 / r.xinc, 'Sa/s') }
  ];
  const sampleReason = sample ? 'Sample instrument: nothing is connected' : undefined;
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2 @md:flex-row">
      <div className="flex min-h-0 min-w-0 flex-1 flex-col gap-2">
        {!isScope && <div className="text-amber-300">This does not identify as an oscilloscope; waveform commands may not work.</div>}
        <div className="grid shrink-0 grid-cols-2 gap-px overflow-hidden rounded-lg border border-slate-800 bg-slate-800 @3xl:grid-cols-5" data-testid="usbtmc-scope-readouts">
          {[1, 2, 3, 4].map((c) => {
            const s = settings?.channels?.[c];
            return (
              <div key={c} className={`bg-slate-950 px-2 py-1 ${channels.includes(c) ? '' : 'hidden @3xl:block'}`}>
                <div className={`text-xs font-bold ${CH_TEXT[c - 1]}`}>CH{c} {channels.includes(c) ? '' : <span className="text-slate-400">off</span>}</div>
                <div className="text-sm font-bold text-slate-100">{s?.scale != null ? `${si(s.scale, 'V')}/div` : '--'}</div>
                <div className="text-xs text-slate-300">{family === 'tek' ? `pos ${s?.offset != null ? `${s.offset} div` : '--'}` : `ofs ${si(s?.offset, 'V')}`}</div>
              </div>
            );
          })}
          <div className="bg-slate-950 px-2 py-1">
            <div className="text-xs font-bold text-slate-300">TIMEBASE</div>
            <div className="text-sm font-bold text-slate-100">{settings?.timebase != null ? `${si(settings.timebase, 's')}/div` : '--'}</div>
            <div className="text-xs text-slate-300">{settings ? (settings.error ? 'partly read' : 'instrument setting') : 'not read'}</div>
          </div>
        </div>

        {view === 'screen' ? (
          <div className="relative min-h-[200px] flex-1 rounded-lg border-2 border-slate-700 bg-slate-950">
            {shot
              ? <img src={shot.url} alt="Instrument screenshot" className="absolute inset-0 h-full w-full object-contain p-1" />
              : <span className="absolute inset-0 flex items-center justify-center text-sm text-slate-300">No screen image yet. Press Screenshot.</span>}
          </div>
        ) : (
          <Graticule traces={rows.map((r) => ({ ch: r.ch, xs: r.times, ys: r.volts }))} />
        )}

        <div className="shrink-0 overflow-auto rounded-lg border border-slate-800 bg-slate-950">
          <DataTable dense columns={columns} rows={rows.map((r) => ({ ...r }))} rowKey="ch" maxHeight={130} empty="Measurements appear after a waveform fetch." />
        </div>
      </div>

      <aside className="flex shrink-0 flex-col overflow-auto rounded-lg border border-slate-700 bg-slate-900/60 @md:w-52">
        <div className={SECTION}>Capture</div>
        <div className="flex flex-col gap-1 p-1.5">
          <ToolbarButton variant="primary" icon={Activity} label="Fetch waveform" onClick={onFetch} disabled={busy || !channels.length} />
          <button type="button" onClick={onScreenshot} disabled={busy || sample} title={sampleReason} className={KEY}><Camera className="h-3.5 w-3.5" aria-hidden="true" /> Screenshot</button>
          <div className="grid grid-cols-2 gap-1">
            {[['wave', 'Trace'], ['screen', 'Screen']].map(([id, label]) => (
              <button key={id} type="button" aria-pressed={view === id} onClick={() => onView(id)} className={`${KEY} ${view === id ? '!border-amber-400 !text-amber-300' : ''}`}>{label}</button>
            ))}
            <button type="button" onClick={onCsv} disabled={!rows.length} title="Save one CSV file per fetched channel" className={KEY}><Download className="h-3.5 w-3.5" aria-hidden="true" /> CSV</button>
            <button type="button" onClick={onSaveImage} disabled={!shot} title="Save the screen image" className={KEY}><Download className="h-3.5 w-3.5" aria-hidden="true" /> Image</button>
          </div>
        </div>
        <div className={`${SECTION} flex items-center justify-between gap-2`}>
          <span>Channels</span>
          {family !== 'rigol' && family !== 'siglent' && (
            <label className="flex items-center gap-1">
              <span className={LABEL}>Points</span>
              <select value={points} onChange={(e) => onPoints(e.target.value)} className={`${FIELD} !py-0`}>
                {[250, 500, 1000, 2000, 5000, 10000].map((p) => <option key={p} value={p}>{p}</option>)}
              </select>
            </label>
          )}
        </div>
        <div className="grid grid-cols-4 gap-1 p-1.5">
          {[1, 2, 3, 4].map((c) => (
            <label key={c} className={`flex items-center gap-1 text-xs font-bold ${CH_TEXT[c - 1]}`}>
              <input type="checkbox" checked={channels.includes(c)} onChange={(e) => onChannels(e.target.checked ? [...channels, c].sort() : channels.filter((x) => x !== c))} /> {c}
            </label>
          ))}
        </div>
        <div className={SECTION}>Acquisition</div>
        <div className="grid grid-cols-2 gap-1 p-1.5">
          {[['run', 'Run'], ['stop', 'Stop'], ['single', 'Single'], ['auto', 'Auto']].map(([id, label]) => (
            <button key={id} type="button" onClick={() => onAcquire(id)} disabled={busy || sample} title={sampleReason} className={KEY}>{label}</button>
          ))}
        </div>
      </aside>
    </div>
  );
}
