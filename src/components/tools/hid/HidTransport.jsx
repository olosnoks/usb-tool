import React, { useRef } from 'react';
import { Circle, Download, Play, Square, Upload } from 'lucide-react';
import { parseRecording, serializeRecording } from '../../../utils/hidInspector';
import { ToolbarButton, ToolbarSeparator } from '../../common/product';
import { downloadText, fileStem } from './hidUi';

/** Record / play-back transport for input reports. */
export default function HidTransport({ state, monitor }) {
  const { record, recording, playing, recordName, phase, meta } = state;
  const file = useRef(null);
  const seconds = record.length ? (record[record.length - 1].t - record[0].t) / 1000 : 0;
  const progress = playing ? playing.done / playing.total : 0;
  // One primary action: Record on a live device, Play on the sample capture.
  const sample = phase === 'sample';

  const load = async (e) => {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    try {
      const r = parseRecording(await f.text());
      monitor.setRecord(r.reports, f.name);
      monitor.note(`Loaded ${r.reports.length} reports from ${f.name}${r.device?.productName ? ` (${r.device.productName})` : ''}.`, 'ok');
      monitor.setError('');
    } catch (err) {
      monitor.setError(`${f.name}: ${err.message}`);
    }
  };

  return (
    <div data-hid-transport className="flex shrink-0 flex-wrap items-center gap-2 rounded-lg border border-violet-500/40 bg-slate-950 px-3 py-1.5">
      {recording ? (
        <ToolbarButton variant="primary" icon={Square} label="Stop recording" onClick={monitor.stopRecording} />
      ) : (
        <ToolbarButton variant={sample ? 'ghost' : 'primary'} icon={Circle} label="Record" disabled={phase !== 'open' || !!playing} title={sample ? 'Recording needs a real device' : 'Record input reports with their timing'} onClick={monitor.startRecording} />
      )}
      {playing ? (
        <ToolbarButton icon={Square} label="Stop playback" onClick={monitor.stopPlayback} />
      ) : (
        <ToolbarButton variant={sample ? 'primary' : 'ghost'} icon={Play} label="Play" disabled={!record.length || recording || !(sample || phase === 'open')} title="Play the recording back through the decoder. Nothing is typed or sent." onClick={monitor.play} />
      )}
      <div className="h-2 min-w-[6rem] flex-1 overflow-hidden rounded-full bg-slate-800" role="progressbar" aria-label="Playback position" aria-valuenow={Math.round(progress * 100)}>
        <div className={`h-full ${recording ? 'w-full animate-pulse bg-rose-400' : 'bg-violet-400'}`} style={recording ? undefined : { width: `${progress * 100}%` }} />
      </div>
      <span className="text-xs tabular-nums text-slate-100">
        {playing ? `${playing.done}/${playing.total}` : `${record.length} reports, ${seconds.toFixed(2)} s`}
        {recordName && <span className="text-slate-400"> ({recordName})</span>}
      </span>
      <ToolbarSeparator />
      <ToolbarButton icon={Upload} label="Open" title="Open a saved recording (.json)" disabled={recording || !!playing} onClick={() => file.current?.click()} />
      <ToolbarButton icon={Download} label="Save" title="Save the recording as JSON" disabled={!record.length || recording} onClick={() => downloadText(`${fileStem(meta)}-${Date.now()}.json`, serializeRecording(meta, record), 'application/json')} />
      <input ref={file} data-hid-recording-input type="file" accept=".json" className="hidden" onChange={load} />
    </div>
  );
}
