import React, { useState } from 'react';
import { parseHexBytes, hexDump, ledBits, ledReportBytes, LED_USAGES } from '../../../utils/hidInspector';
import { PaneTitle, field } from './hidUi';

const btn = 'rounded border px-2.5 py-1 text-xs font-bold disabled:opacity-40';

/** Output / feature report composer, keyboard LEDs and the log of what was exchanged. */
export default function HidReportTools({ state, monitor }) {
  const { collections, traffic, phase } = state;
  const outputs = collections.flatMap((c) => c.outputReports);
  const features = collections.flatMap((c) => c.featureReports);
  const [outId, setOutId] = useState(null);
  const [outHex, setOutHex] = useState(null);
  const [featId, setFeatId] = useState(null);
  const [featHex, setFeatHex] = useState('');
  const [leds, setLeds] = useState({});

  const out = outputs.find((r) => r.reportId === outId) || outputs[0];
  const feat = features.find((r) => r.reportId === featId) || features[0];
  const outText = outHex ?? (out ? hexDump(new Uint8Array(out.byteLength)) : '');
  const ledMap = out ? ledBits(out) : {};
  const blocked = phase === 'sample' ? 'Disabled for the sample device: there is no hardware to talk to.' : phase !== 'open' ? 'Open a device first.' : '';

  const withBytes = (text, run) => {
    try { run(parseHexBytes(text)); } catch (e) { monitor.note(e.message, 'err'); }
  };
  const toggleLed = (usage) => {
    const next = { ...leds, [usage]: !leds[usage] };
    setLeds(next);
    const bytes = ledReportBytes(out, next);
    setOutHex(hexDump(bytes));
    monitor.send('output', out.reportId, bytes);
  };
  const picker = (label, list, value, onChange) => (
    <select aria-label={label} value={value} onChange={(e) => onChange(Number(e.target.value))} className={field}>
      {list.map((r) => <option key={r.reportId} value={r.reportId}>report {r.reportId} ({r.byteLength} B)</option>)}
    </select>
  );

  return (
    <div data-hid-composer className="flex min-h-0 flex-col">
      {blocked && <p className="bg-amber-500/10 px-3 py-1.5 text-amber-200">{blocked}</p>}
      <PaneTitle>Output report</PaneTitle>
      {out ? (
        <div className="space-y-2 px-3 py-2">
          <div className="flex gap-2">
            {picker('Output report id', outputs, out.reportId, (v) => { setOutId(v); setOutHex(null); })}
            <button type="button" disabled={!!blocked} title={blocked || undefined} onClick={() => withBytes(outText, (b) => monitor.send('output', out.reportId, b))} className={`${btn} ml-auto border-violet-400 text-violet-200 enabled:hover:bg-violet-500/20`}>Send</button>
          </div>
          <input aria-label="Output report bytes (hex)" value={outText} spellCheck={false} onChange={(e) => setOutHex(e.target.value)} className={`${field} w-full`} />
          {Object.keys(ledMap).length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-slate-300">Keyboard LEDs</span>
              {Object.keys(ledMap).map((usage) => (
                <button key={usage} type="button" aria-pressed={!!leds[usage]} disabled={!!blocked} onClick={() => toggleLed(usage)} className={`${btn} ${leds[usage] ? 'border-emerald-400 bg-emerald-500/20 text-emerald-200' : 'border-slate-700 text-slate-300'}`}>{LED_USAGES[usage]}</button>
              ))}
            </div>
          )}
        </div>
      ) : <p className="px-3 py-2 text-slate-400">This device declares no output reports.</p>}

      <PaneTitle>Feature report</PaneTitle>
      {feat ? (
        <div className="space-y-2 px-3 py-2">
          <div className="flex gap-2">
            {picker('Feature report id', features, feat.reportId, setFeatId)}
            <button type="button" disabled={!!blocked} title={blocked || undefined} onClick={async () => { const b = await monitor.getFeature(feat.reportId); if (b) setFeatHex(hexDump(b)); }} className={`${btn} ml-auto border-slate-600 text-slate-100`}>Get</button>
            <button type="button" disabled={!!blocked} title={blocked || 'Writes to the device after a confirmation'} onClick={() => withBytes(featHex, (b) => monitor.send('feature', feat.reportId, b))} className={`${btn} border-amber-500/60 text-amber-300`}>Set</button>
          </div>
          <input aria-label="Feature report bytes (hex)" value={featHex} spellCheck={false} placeholder="bytes to set, e.g. 01 00 ff" onChange={(e) => setFeatHex(e.target.value)} className={`${field} w-full`} />
        </div>
      ) : <p className="px-3 py-2 text-slate-400">No feature reports.</p>}

      <PaneTitle>Traffic</PaneTitle>
      <ul className="min-h-[4rem] overflow-auto px-3 py-2">
        {!traffic.length && <li className="text-slate-400">Sent and received reports appear here.</li>}
        {traffic.slice().reverse().map((l) => (
          <li key={l.seq} className={l.kind === 'err' ? 'text-rose-300' : l.kind === 'ok' ? 'text-emerald-300' : 'text-slate-300'}>
            <span className="text-slate-400">{l.ts}</span> {l.text}
          </li>
        ))}
      </ul>
    </div>
  );
}
