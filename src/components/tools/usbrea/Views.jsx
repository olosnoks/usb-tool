// The side views of USB Protocol RE: inferred commands, descriptors, generated files and what you did.
import React from 'react';
import { Copy, Download } from 'lucide-react';
import { DataTable, ToolbarButton, Readout } from '../../common/product';
import { find_descriptors } from '../../../utils/usbrea/setupDecode';
import { download, field, label, ROLE } from './ui';

export function CommandsView({ notes, onJump }) {
  const commands = notes.commands;
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-3 gap-2">
        <Readout size="sm" label="Commands" value={commands.length} />
        <Readout size="sm" label="Actions matched" value={notes.actions.filter((a) => a.frames.length).length} />
        <Readout size="sm" label="Reply types" value={notes.replies.length} />
      </div>
      <div className="flex flex-wrap gap-1.5 text-xs">
        {['const', 'command', 'value', 'lookup', 'counter', 'checksum', 'unknown'].map((k) => <span key={k} className={`rounded px-1.5 py-0.5 ${ROLE[k]}`}>{k}</span>)}
      </div>
      {!commands.length && <p className="text-xs text-slate-300">No host-to-device command was matched to an action. Check the markers and the timestamp offset.</p>}
      {commands.map((c) => (
        <section key={c.name} className="border-t border-slate-700 pt-2" data-testid="command">
          <header className="flex flex-wrap items-baseline gap-x-3">
            <h3 className="font-display text-lg font-bold text-slate-50">{c.name}</h3>
            <span className="text-xs text-slate-300">endpoint 0x{c.endpoint.toString(16).padStart(2, '0')} · {c.length} bytes · {c.frames.length} packets · {Math.round(c.confidence * 100)}% explained</span>
          </header>
          <div className="my-2 flex flex-wrap gap-1">
            {c.fields.map((f) => (
              <div key={f.offset} title={f.text} className={`min-w-[3rem] rounded px-1.5 py-1 text-center ${ROLE[f.kind] || ''}`}>
                <div className="text-base font-bold">{(c.samples[0]?.[1] || '').replace(/\s/g, '').slice(f.offset * 2, (f.offset + f.width) * 2) || '??'}</div>
                <div className="text-xs">{f.offset} {f.kind}</div>
              </div>
            ))}
          </div>
          <div className="grid gap-3 @md:grid-cols-2">
            <ul className="space-y-0.5 text-xs">
              {c.fields.filter((f) => f.kind !== 'const').map((f) => (
                <li key={f.offset}><span className="text-slate-300">byte {f.offset}: </span><span className="break-words text-slate-100">{f.text}</span></li>
              ))}
            </ul>
            <ul className="text-xs">
              {c.samples.map(([action, bytes, frame]) => (
                <li key={frame}>
                  <button type="button" onClick={() => onJump(frame)} className="flex w-full gap-3 rounded px-1 text-left hover:bg-slate-800">
                    <span className="w-16 shrink-0 text-indigo-300 underline">#{frame}</span>
                    <span className="w-28 shrink-0 truncate text-slate-100">{action}</span>
                    <span className="truncate text-slate-300">{bytes}</span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        </section>
      ))}
    </div>
  );
}

export function DescriptorsView({ transfers, onJump }) {
  const rows = find_descriptors(transfers);
  return (
    <div className="space-y-2">
      <h3 className={label}>Descriptors found in capture</h3>
      <p className="text-xs text-slate-300">
        Descriptors are only present if the capture started before the device was plugged in. Select a row to open its decoded fields in the packet view.
      </p>
      <DataTable
        rowKey="frame"
        onRowClick={(d) => onJump(d.frame)}
        empty="None in this capture. Start recording, then plug the device in."
        columns={[
          { key: 'frame', label: 'Frame', width: 70, render: (d) => <span className="text-xs">{d.frame}</span> },
          { key: 'device', label: 'Device', width: 70, render: (d) => <span className="text-xs">{d.device}</span> },
          { key: 'kind', label: 'Descriptor', width: 150, render: (d) => <span className="text-xs">{d.kind}</span> },
          { key: 'summary', label: 'Summary', render: (d) => <span className="break-all text-xs text-slate-100">{d.summary}</span> },
        ]}
        rows={rows}
      />
    </div>
  );
}

export function OutputView({ name, text, stale }) {
  return (
    <div className="flex min-h-[320px] flex-1 flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-mono text-xs font-bold text-slate-100">{name}</span>
        {stale && <span className="text-xs text-amber-300">Inputs changed since this was generated: infer again.</span>}
        <div className="flex-1" />
        <ToolbarButton icon={Copy} label="Copy" onClick={() => navigator.clipboard?.writeText(text)} />
        <ToolbarButton icon={Download} label={`Download ${name}`} onClick={() => download(name, text)} />
      </div>
      <pre className="min-h-0 flex-1 overflow-auto whitespace-pre border border-slate-700 bg-slate-950 p-3 text-xs leading-relaxed text-slate-100" data-testid="output-text">{text}</pre>
    </div>
  );
}

export function SessionView({ mode, setMode, markersText, setMarkersText, labelsText, setLabelsText, offsetText, setOffsetText, devices, device, setDevice, onMarkersFile }) {
  const tab = (id, text) => (
    <button type="button" aria-pressed={mode === id} onClick={() => setMode(id)} className={`border-b-2 px-3 py-1 text-xs font-bold uppercase tracking-wide ${mode === id ? 'border-indigo-400 text-indigo-200' : 'border-transparent text-slate-300 hover:text-slate-50'}`}>{text}</button>
  );
  return (
    <div className="flex min-h-[320px] flex-1 flex-col gap-3">
      <div>
        <h3 className={label}>What you did while recording</h3>
        <p className="text-xs text-slate-300">The analyser lines these actions up with the bytes that changed.</p>
      </div>
      {devices.length > 0 && (
        <label className="flex flex-wrap items-center gap-2 text-xs text-slate-300">Target device
          <select value={device} onChange={(e) => setDevice(e.target.value)} className={field}>
            <option value="">Auto (most host→device data)</option>
            {devices.map((d) => <option key={d.device} value={d.device}>#{d.device}{d.id ? ` ${d.id}` : ''}{d.name ? ` ${d.name}` : ''}, {d.packets} packets</option>)}
          </select>
        </label>
      )}
      <div className="flex flex-wrap border-b border-slate-700">
        {tab('markers', 'Timestamped markers')}
        {tab('labels', 'Labels only (split on pauses)')}
      </div>
      {mode === 'markers' ? (
        <>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <label className="flex items-center gap-2 text-xs text-slate-300">Actions file
              <input type="file" accept=".json" onChange={onMarkersFile} className="text-xs text-slate-100" />
            </label>
            <label className="flex items-center gap-2 text-xs text-slate-300">Timestamp offset (s)
              <input type="number" step="0.1" value={offsetText} onChange={(e) => setOffsetText(e.target.value)} className={`${field} w-24`} aria-label="Marker timestamp offset in seconds" />
              <span>added to every marker (clock skew)</span>
            </label>
          </div>
          <textarea value={markersText} onChange={(e) => setMarkersText(e.target.value)} aria-label="Actions JSON" spellCheck={false} className={`${field} min-h-[220px] flex-1`}
            placeholder='[{"label": "brightness 0%", "start": 1763337600.12, "end": null}, ...]' />
        </>
      ) : (
        <textarea value={labelsText} onChange={(e) => setLabelsText(e.target.value)} aria-label="Action labels" className={`${field} min-h-[220px] flex-1`}
          placeholder={'One action per line, in the order you clicked them:\nbrightness 0%\nbrightness 50%\nbrightness 100%\npower off\npower on'} />
      )}
    </div>
  );
}
