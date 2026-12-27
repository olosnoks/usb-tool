import React, { useState } from 'react';
import { Search } from 'lucide-react';
import { MICROPYTHON_DRIVERS } from '../../utils/microPythonDrivers';

const FIELD = 'min-w-0 rounded border border-slate-700 bg-slate-950 px-2 py-1.5 text-xs text-slate-100 outline-none placeholder:text-slate-400 focus:border-pink-400';
const BUTTON = 'whitespace-nowrap rounded border border-slate-600 px-2.5 py-1 text-xs font-bold text-slate-100 hover:border-pink-400 hover:text-pink-300 disabled:pointer-events-none disabled:opacity-40';

/** mip installs (fetched by the browser) and the drivers bundled with the app. */
export default function PackagesPane({ disabledReason, status, onMip, onBundled }) {
  const [spec, setSpec] = useState('');
  const [query, setQuery] = useState('');
  const q = query.toLowerCase();
  const drivers = MICROPYTHON_DRIVERS.filter((d) => !q || [d.name, d.description, d.category].some((v) => v.toLowerCase().includes(q)));
  return (
    <div className="flex min-h-0 flex-1 flex-col bg-slate-950">
      {disabledReason && <p className="border-b border-slate-800 px-3 py-1.5 text-xs text-amber-300">Installing is off: {disabledReason}</p>}
      <form
        className="flex flex-wrap items-center gap-2 border-b border-slate-800 px-3 py-2"
        onSubmit={(e) => { e.preventDefault(); if (spec.trim() && !disabledReason) onMip(spec.trim()); }}
      >
        <span className="text-xs font-bold text-slate-200">mip install</span>
        <input value={spec} onChange={(e) => setSpec(e.target.value)} aria-label="mip package" placeholder="umqtt.simple, github:org/repo/file.py or https://.../package.json" className={`${FIELD} flex-1 basis-56`} />
        <button type="submit" disabled={!!disabledReason || !spec.trim()} className={BUTTON}>mip install</button>
        {status && <span role="status" className="w-full break-all text-xs text-slate-200">{status}</span>}
      </form>
      <label className="flex items-center gap-2 border-b border-slate-800 px-3 py-1.5">
        <Search className="h-3.5 w-3.5 text-slate-400" />
        <span className="whitespace-nowrap text-xs font-bold text-slate-200">Offline drivers (bundled)</span>
        <input value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Search drivers" placeholder="Search: OLED, BME280, AHT20" className={`${FIELD} flex-1`} />
      </label>
      <ul className="min-h-0 flex-1 divide-y divide-slate-800 overflow-auto">
        {drivers.map((d) => (
          <li key={d.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2 odd:bg-slate-900/40">
            <div className="min-w-0 flex-1 basis-60">
              <div className="text-xs font-bold text-slate-100">{d.name} <span className="ml-1 font-normal text-pink-300">{d.category}</span></div>
              <div className="text-xs text-slate-300">{d.description}</div>
            </div>
            <span className="text-xs text-slate-400">/lib/{d.filename} ({d.size})</span>
            <button type="button" disabled={!!disabledReason} title={disabledReason || undefined} onClick={() => onBundled(d)} className={BUTTON}>Install to /lib</button>
          </li>
        ))}
        {!drivers.length && <li className="px-3 py-4 text-xs text-slate-300">No bundled driver matches.</li>}
      </ul>
    </div>
  );
}
