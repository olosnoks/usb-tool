import React, { useState } from 'react';
import { Trash2, X } from 'lucide-react';

const btn = 'rounded-md border border-slate-700 bg-slate-950 px-2.5 py-1 text-xs font-bold text-slate-200 hover:border-amber-400';
const primary = 'rounded-md bg-amber-400 px-3 py-1 text-xs font-bold text-slate-950 hover:bg-amber-300';
const input = 'w-full rounded-md border border-slate-700 bg-slate-950 px-2 py-1.5 text-xs text-slate-100 focus:border-amber-400 focus:outline-none';

function Modal({ title, label, onClose, children }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4" onKeyDown={(e) => e.key === 'Escape' && onClose()}>
      <div role="dialog" aria-label={label || title} className="flex max-h-full w-full max-w-lg flex-col rounded-lg border border-slate-700 bg-cyber-card shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-800 px-4 py-2">
          <h3 className="text-sm font-bold uppercase tracking-wider text-slate-50">{title}</h3>
          <button type="button" onClick={onClose} aria-label="Close" className="p-1 text-slate-300 hover:text-slate-50"><X className="h-4 w-4" /></button>
        </div>
        <div className="space-y-3 overflow-y-auto p-4 text-xs">{children}</div>
      </div>
    </div>
  );
}

export function MagicModal({ result, onApply, onClose }) {
  return (
    <Modal title="Magic: detect encoding" onClose={onClose}>
      {!result ? (
        <p className="text-slate-300">Nothing to analyse.</p>
      ) : (
        <>
          <dl className="grid grid-cols-3 gap-2 border-b border-slate-800 pb-3">
            <div><dt className="text-slate-300">Entropy</dt><dd className="text-sm font-bold text-amber-300">{result.entropy} / 8.0</dd></div>
            <div><dt className="text-slate-300">Header</dt><dd className="text-sm font-bold text-slate-100">{result.magicBytes || 'None'}</dd></div>
            <div><dt className="text-slate-300">Printable</dt><dd className="text-sm font-bold text-slate-100">{Math.round(result.printableRatio * 100)}%</dd></div>
          </dl>
          {result.suggestions.length === 0 ? (
            <p className="py-4 text-center text-slate-300">No decoding pattern detected for this input.</p>
          ) : (
            <ul className="divide-y divide-slate-800">
              {result.suggestions.map((s, i) => (
                <li key={i} className="flex items-center justify-between gap-3 py-2">
                  <div className="min-w-0">
                    <p className="font-bold text-slate-100">{s.op} <span className="font-normal text-slate-300">{Math.round(s.confidence * 100)}% confidence</span></p>
                    <p className="text-slate-300">{s.reason}</p>
                    {s.preview && <p className="truncate text-emerald-300">{s.preview}</p>}
                  </div>
                  <button type="button" className={primary} onClick={() => onApply(s.recipe)}>Apply</button>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </Modal>
  );
}

export function ImportModal({ text, onText, error, report, exportNote, onImport, onClose }) {
  return (
    <Modal title="Import CyberChef recipe" label="Import CyberChef recipe" onClose={onClose}>
      <p className="text-slate-300">
        Paste a recipe string such as <span className="text-slate-100">{"From_Hex('Auto')To_Base64('A-Za-z0-9+/=')"}</span>, or a full CyberChef link.
        Operations or options this tool does not support are listed below instead of being dropped silently.
      </p>
      <textarea value={text} onChange={(e) => onText(e.target.value)} rows={4} spellCheck={false} aria-label="Recipe string or link" className={input} placeholder="To_Base64('A-Za-z0-9+/=')" />
      {error && <p role="alert" className="rounded border border-rose-500/40 bg-rose-500/10 px-2 py-1.5 text-rose-300">{error}</p>}
      {report && (
        <div className="space-y-1 rounded border border-amber-500/40 bg-amber-500/10 px-2 py-1.5 text-amber-200">
          <p className="font-bold">{report.imported} operation(s) loaded; {report.unsupported.length} not supported:</p>
          <ul className="list-disc pl-4">
            {report.unsupported.map((u, i) => (
              <li key={`${u.name}-${i}`}><span className="font-bold">{u.name}</span> (step {u.index + 1}): {u.reason}</li>
            ))}
          </ul>
        </div>
      )}
      {exportNote && <p className="text-slate-300">Last CyberChef copy: {exportNote}</p>}
      <div className="flex justify-end gap-2">
        <button type="button" className={btn} onClick={onClose}>Close</button>
        <button type="button" className={primary} onClick={onImport}>Import</button>
      </div>
    </Modal>
  );
}

export function PresetsModal({ builtIn, saved, canSave, onSave, onLoad, onDelete, onTest, onClose }) {
  const [name, setName] = useState('');
  const save = () => { if (name.trim()) { onSave(name.trim()); setName(''); } };
  const rows = (list, own) => (
    <ul className="divide-y divide-slate-800">
      {list.map((p) => (
        <li key={p.name} className="flex items-center justify-between gap-2 py-1.5">
          <div className="min-w-0">
            <p className="font-bold text-slate-100">{p.name}</p>
            <p className="truncate text-slate-300">{p.steps.map((s) => s.op).join(' → ')}</p>
          </div>
          <span className="flex shrink-0 gap-1">
            <button type="button" className={btn} onClick={() => onTest(p.steps)}>Test</button>
            <button type="button" className={btn} onClick={() => onLoad(p)}>Load</button>
            {own && (
              <button type="button" className="p-1 text-slate-300 hover:text-rose-300" onClick={() => onDelete(p.name)} aria-label={`Delete ${p.name}`}>
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            )}
          </span>
        </li>
      ))}
    </ul>
  );
  return (
    <Modal title="Recipe presets" onClose={onClose}>
      <div className="flex gap-2">
        <input value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && save()} placeholder="Name for the current recipe" aria-label="Preset name" className={input} />
        <button type="button" className={primary} onClick={save} disabled={!canSave}>Save</button>
      </div>
      <h4 className="font-bold uppercase tracking-wider text-slate-300">Built-in</h4>
      {rows(builtIn, false)}
      <h4 className="font-bold uppercase tracking-wider text-slate-300">Saved in this browser</h4>
      {saved.length ? rows(saved, true) : <p className="text-slate-300">Nothing saved yet.</p>}
    </Modal>
  );
}

const SOURCES = [
  ['serial', 'Serial port', 'Bytes received on the app-wide serial connection'],
  ['mock_nmea', 'Mock GPS NMEA-0183', 'Generated sentences, not from a receiver'],
  ['mock_esp32', 'Mock ESP32 log lines', 'Generated text, not from a board'],
  ['mock_binary', 'Mock binary frames', 'Generated 16-byte frames'],
  ['mock_wifi', 'Mock 802.11 beacon frames', 'Generated bytes, not captured off the air']
];
const LIMITS = [['2 KB', 2048], ['5 KB', 5120], ['10 KB', 10240], ['50 KB', 51200], ['Unlimited', 0]];

export function PipeModal({ source, onSource, limit, onLimit, serial, active, bytes, onClear, onToggle, onClose }) {
  const connected = serial?.activeBoard?.status === 'connected';
  return (
    <Modal title="Pipe a stream into the input" onClose={onClose}>
      <div className="divide-y divide-slate-800">
        {SOURCES.map(([id, name, desc]) => (
          <label key={id} className="flex cursor-pointer items-center gap-2 py-1.5">
            <input type="radio" name="cyberchef-source" checked={source === id} onChange={() => onSource(id)} className="accent-amber-400" />
            <span><span className="font-bold text-slate-100">{name}</span> <span className="block text-slate-300">{desc}</span></span>
          </label>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-1">
        <span className="mr-1 text-slate-300">Keep the latest</span>
        {LIMITS.map(([label, value]) => (
          <button key={value} type="button" aria-pressed={limit === value} onClick={() => onLimit(value)} className={limit === value ? primary : btn}>{label}</button>
        ))}
      </div>
      {source === 'serial' && serial && (
        <div className="flex items-center justify-between gap-2 border-t border-slate-800 pt-2">
          <span className="text-slate-300">Port: {serial.activeBoard?.status || 'disconnected'} at {serial.activeBoard?.baudRate || 115200} baud</span>
          <button type="button" className={btn} onClick={() => (connected ? serial.disconnect?.() : serial.connect?.())}>{connected ? 'Disconnect' : 'Connect port'}</button>
        </div>
      )}
      <div className="flex justify-between gap-2 border-t border-slate-800 pt-3">
        <button type="button" className={btn} onClick={onClear}>Clear buffer ({bytes.toLocaleString('en-US')} B)</button>
        <button type="button" className={primary} onClick={onToggle}>{active ? 'Stop stream' : 'Start piping'}</button>
      </div>
    </Modal>
  );
}
