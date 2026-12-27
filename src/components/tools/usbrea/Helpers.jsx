// Before-you-analyse screens of USB Protocol RE: action marker, VID:PID lookup and capture instructions.
import React, { useEffect, useState } from 'react';
import { Download, Trash2, Undo2 } from 'lucide-react';
import { DataTable, ToolbarButton } from '../../common/product';
import * as lookupDb from '../../../utils/usbrea/lookup';
import { lookupProduct } from '../../../utils/usbIds';
import { download, field, label } from './ui';

const MARKS_KEY = 'usbrea.marks';
export const store = {
  get(k, d) { try { const v = window.sessionStorage.getItem(k); return v == null ? d : v; } catch { return d; } },
  set(k, v) { try { window.sessionStorage.setItem(k, v); } catch { /* storage full or blocked */ } },
};

export function MarkerView({ onUse }) {
  const [marks, setMarks] = useState(() => { try { return JSON.parse(store.get(MARKS_KEY, '[]')); } catch { return []; } });
  useEffect(() => { store.set(MARKS_KEY, JSON.stringify(marks)); }, [marks]);
  const [text, setText] = useState('');
  const now = () => Date.now() / 1000;
  const add = (e) => {
    e.preventDefault();
    const lb = text.trim();
    if (!lb) return;
    const t = now();
    setMarks((prev) => {
      if (/^\s*seen\b/i.test(lb)) return [...prev, { label: lb, start: t, end: t }];
      return [...prev.map((m) => (m.end === null ? { ...m, end: t } : m)), { label: lb, start: t, end: null }];
    });
    setText('');
  };
  const json = JSON.stringify(marks, null, 1);
  return (
    <div className="space-y-3">
      <h3 className={label}>Action marker</h3>
      <p className="max-w-3xl text-xs text-slate-300">
        Start the capture (Wireshark with USBPcap or usbmon) on <b>this same computer</b>, then type a label and press Enter
        <i> right before</i> you click that action in the vendor app. Record 3 or more values per setting, for example
        <code className="text-indigo-300"> brightness 0%</code>, <code className="text-indigo-300">brightness 50%</code>, <code className="text-indigo-300">brightness 100%</code>.
        Use <code className="text-indigo-300">seen rpm 1180, temp 34</code> to note what the app displayed.
      </p>
      <form className="flex gap-2" onSubmit={add}>
        <input value={text} onChange={(e) => setText(e.target.value)} className={`${field} min-w-0 flex-1 text-base`} placeholder="Next action, e.g. brightness 50%" aria-label="Action label" />
        <button type="submit" className="rounded-md bg-indigo-400 px-4 text-xs font-bold uppercase tracking-wide text-slate-950 hover:bg-indigo-300">Mark</button>
      </form>
      <div className="flex flex-wrap gap-1">
        <ToolbarButton label="End current action" disabled={!marks.length} onClick={() => setMarks((p) => p.map((m) => (m.end === null ? { ...m, end: now() } : m)))} />
        <ToolbarButton icon={Undo2} label="Undo last" disabled={!marks.length} onClick={() => setMarks((p) => p.slice(0, -1))} />
        <ToolbarButton icon={Download} label="Download .actions.json" disabled={!marks.length} onClick={() => download('capture.pcapng.actions.json', json, 'application/json')} />
        <ToolbarButton label="Use in analysis" disabled={!marks.length} onClick={() => onUse(json)} />
        <ToolbarButton icon={Trash2} label="Clear" disabled={!marks.length} onClick={() => setMarks([])} />
      </div>
      <DataTable
        rowKey={(m, i) => i}
        empty="No marks yet. The first label you enter starts the list."
        columns={[
          { key: 'n', label: '#', width: 50, render: (m, i) => <span className="text-xs">{i + 1}</span> },
          { key: 'label', label: 'Label', render: (m) => <span className="text-xs text-slate-100">{m.label}</span> },
          { key: 'start', label: 'Start', width: 110, render: (m) => <span className="text-xs">{new Date(m.start * 1000).toLocaleTimeString()}</span> },
          { key: 'dur', label: 'Duration', width: 110, render: (m) => <span className="text-xs">{m.end === null ? 'open' : `${(m.end - m.start).toFixed(2)} s`}</span> },
        ]}
        rows={marks}
      />
    </div>
  );
}

export function LookupView() {
  const [query, setQuery] = useState('');
  const [online, setOnline] = useState(false);
  const [result, setResult] = useState(null);
  const [names, setNames] = useState(null);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const onLookup = async (e) => {
    e.preventDefault();
    setError(null);
    setResult(null);
    setNames(null);
    setBusy(true);
    try {
      const [vid, pid] = lookupDb.parse_id(query);
      const info = await lookupDb.lookup(vid, pid, online);
      setResult(lookupDb.render(info));
      try {
        setNames(await lookupProduct(vid, pid));
      } catch { /* the name list is optional */ }
    } catch (err) {
      setError(err.message || String(err));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="space-y-3">
      <h3 className={label}>VID:PID lookup</h3>
      <p className="max-w-3xl text-xs text-slate-300">Before capturing: has an open-source project (liquidctl, rivalcfg, OpenRGB, turing-smart-screen and others) already documented this device?</p>
      <form className="flex gap-2" onSubmit={onLookup}>
        <input value={query} onChange={(e) => setQuery(e.target.value)} className={`${field} min-w-0 flex-1 text-base`} placeholder="1e71:170e  or  ID 1e71:170e" aria-label="VID:PID" />
        <button type="submit" disabled={busy} className="rounded-md bg-indigo-400 px-4 text-xs font-bold uppercase tracking-wide text-slate-950 hover:bg-indigo-300 disabled:opacity-40">Look up</button>
      </form>
      <label className="flex items-center gap-2 text-xs text-slate-300">
        <input type="checkbox" checked={online} onChange={(e) => setOnline(e.target.checked)} />
        Also ask OpenDeviceDB online (sends only the VID:PID)
      </label>
      {error && <div role="alert" className="text-xs text-rose-300">{error}</div>}
      {names && (
        <div className="text-xs text-slate-300">usb.ids: <span className="font-bold text-slate-100">{names.vendor}{names.product ? `, ${names.product}` : ' (product not listed)'}</span></div>
      )}
      {result && <pre className="whitespace-pre-wrap border border-slate-700 bg-slate-950 p-3 text-xs text-slate-100">{result}</pre>}
    </div>
  );
}

export function GuideView() {
  const head = 'mb-1 font-bold text-indigo-300';
  return (
    <div className="max-w-3xl space-y-3 text-xs leading-relaxed text-slate-200">
      <p>A browser cannot sniff USB traffic, so record it with the OS tools while the vendor app drives the device. The analysis then runs in this page and nothing is uploaded.</p>
      <div>
        <div className={head}>Windows (USBPcap + Wireshark)</div>
        <ol className="ml-5 list-decimal space-y-1">
          <li>Install Wireshark with the USBPcap option, then start a capture on the USBPcap root hub the device sits on.</li>
          <li>Open <b>Marker</b> here. Before each click in the vendor app, type what you are about to do (<code>fan 800</code>, <code>fan 1200</code>, <code>color 255 0 0</code>) and press Enter.</li>
          <li>Stop the capture, save it as pcapng, click <b>Use in analysis</b>, open the pcapng and infer.</li>
        </ol>
      </div>
      <div>
        <div className={head}>Linux (usbmon)</div>
        <pre className="border border-slate-700 bg-slate-950 p-2">{'sudo modprobe usbmon\nsudo wireshark   # capture on usbmonN for the bus from lsusb'}</pre>
      </div>
      <div>
        <div className={head}>No markers?</div>
        <p>Click each action with a pause of a couple of seconds in between, then use <b>Labels only</b> in <b>Session</b> and list the actions in order.</p>
      </div>
      <div>
        <div className={head}>What it infers</div>
        <p>Constant headers and command IDs, linear values (8/16/32-bit, LE/BE, several per action), packed bitfields, lookup tables, rolling counters, checksums (sum8, xor8, CRC8, CRC16 variants), device replies and readings (from <code>seen …</code> labels), handshakes, state-gated commands and image streams to device screens.</p>
      </div>
      <p className="text-slate-300">Ported from <a className="text-indigo-300 underline" href="https://github.com/emirmrkaljevic/usb-rea" target="_blank" rel="noreferrer">usb-rea</a> by Emir Mrkaljević (MIT).</p>
    </div>
  );
}
