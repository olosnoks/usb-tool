// Frequency manager page of the PortaPack workbench: the bookmark table with
// search, add, delete, and Mayhem FREQMAN.TXT import / export. The list lives
// on the driver (and in localStorage); handlers come in as props.
import { useRef, useState } from 'react';
import { Download, Trash2, Upload, RotateCcw, ArrowUpRight, Plus } from 'lucide-react';
import { DataTable } from '../../common/product';
import { confirmAction } from '../../../utils/sessionLog';

const FIELD = 'rounded border border-slate-700 bg-slate-950 px-2 py-1 text-xs text-slate-100';
const BTN = 'inline-flex items-center gap-1.5 rounded border border-slate-700 bg-slate-900 px-2 py-1 text-xs font-bold text-slate-200 hover:border-amber-500/60';

export default function FreqmanView({
  customFreqInput,
  customLabel,
  customMod,
  driver,
  handleAddCustomFreq,
  handleExportFreqman,
  handleTunePreset,
  setCustomFreqInput,
  setCustomLabel,
  setCustomMod,
  onFreqmanChange
}) {
  const fileRef = useRef(null);
  const [notice, setNotice] = useState('');
  const [query, setQuery] = useState('');
  const [, setTick] = useState(0);
  const changed = () => { setTick((t) => t + 1); if (onFreqmanChange) onFreqmanChange(); };
  const onImportFile = async (file) => {
    if (!file) return;
    try {
      const res = driver.importFreqmanTxt(await file.text());
      setNotice(res.applied
        ? `Imported ${res.imported} entr${res.imported === 1 ? 'y' : 'ies'} from ${file.name}; ${res.rejected} line${res.rejected === 1 ? '' : 's'} rejected, ${res.duplicates} duplicate${res.duplicates === 1 ? '' : 's'} skipped.`
        : `Nothing imported from ${file.name}: no valid lines (${res.rejected} rejected). The list was not changed.`);
      changed();
    } catch (e) { setNotice(`Could not read ${file.name}: ${e.message}`); }
  };
  const add = () => {
    const problem = handleAddCustomFreq();
    setNotice(problem || '');
    changed();
  };
  const reset = () => {
    if (!confirmAction('Reset the frequency list to the built-in presets? Your own and imported entries are removed.')) return;
    driver.resetFreqmanToPresets();
    setNotice('List reset to the built-in presets.');
    changed();
  };

  const q = query.trim().toLowerCase();
  const rows = q
    ? driver.freqList.filter((f) => `${(f.freq / 1e6).toFixed(4)} ${f.mod} ${f.label} ${f.category}`.toLowerCase().includes(q))
    : driver.freqList;

  return (
    <div className="flex min-h-0 flex-col gap-2 text-xs @md:flex-1">
      <div className="flex shrink-0 flex-wrap items-center gap-2">
        <span className="font-bold uppercase tracking-widest text-amber-300">/FREQMAN/ database ({driver.freqList.length} frequencies)</span>
        <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search label, MHz, mode" aria-label="Search bookmarks" className={`${FIELD} min-w-[10rem] flex-1`} />
        <button type="button" onClick={() => fileRef.current && fileRef.current.click()} className={BTN}>
          <Upload className="h-3.5 w-3.5" /> Import FREQMAN.TXT
        </button>
        <input ref={fileRef} type="file" accept=".txt,text/plain" className="hidden" data-testid="freqman-import"
          onChange={(e) => { onImportFile(e.target.files && e.target.files[0]); e.target.value = ''; }} />
        <button type="button" onClick={handleExportFreqman} className={BTN}>
          <Download className="h-3.5 w-3.5" /> Export FREQMAN.TXT
        </button>
        <button type="button" onClick={reset} className={BTN}>
          <RotateCcw className="h-3.5 w-3.5" /> Reset to presets
        </button>
      </div>

      <form className="flex shrink-0 flex-wrap items-center gap-2 rounded-md border border-slate-800 bg-slate-900/80 p-2" onSubmit={(e) => { e.preventDefault(); add(); }}>
        <input type="text" value={customFreqInput} onChange={(e) => setCustomFreqInput(e.target.value)} placeholder="Freq (MHz)" aria-label="New frequency in MHz" className={`${FIELD} w-28`} />
        <select value={customMod} onChange={(e) => setCustomMod(e.target.value)} aria-label="New modulation" className={FIELD}>
          <option value="NFM">NFM (Narrow)</option>
          <option value="WFM">WFM (Wide)</option>
          <option value="AM">AM (Voice)</option>
          <option value="USB">USB</option>
          <option value="LSB">LSB</option>
          <option value="SPEC">SPEC (Raw)</option>
          <option value="ASK">ASK (OOK)</option>
        </select>
        <input type="text" value={customLabel} onChange={(e) => setCustomLabel(e.target.value)} placeholder="Description label" aria-label="New label" className={`${FIELD} min-w-[10rem] flex-1`} />
        <button type="submit" className="inline-flex items-center gap-1.5 rounded bg-amber-400 px-3 py-1 text-xs font-bold text-slate-950 hover:bg-amber-300">
          <Plus className="h-3.5 w-3.5" /> Add
        </button>
      </form>
      {notice && <div role="status" className="shrink-0 rounded border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-slate-200">{notice}</div>}

      <div className="min-h-0 overflow-auto rounded-md border border-slate-800 bg-slate-950/80 @md:flex-1">
        <DataTable dense rowKey="id" rows={rows} empty={q ? 'No bookmark matches the search.' : 'No bookmarks. Add one above or import a FREQMAN.TXT.'}
          columns={[
            { key: 'freq', label: 'MHz', align: 'right', render: (f) => <span className="font-bold text-amber-300">{(f.freq / 1e6).toFixed(4)}</span> },
            { key: 'mod', label: 'Mode', render: (f) => f.mod },
            { key: 'label', label: 'Description', render: (f) => <span className="text-slate-100">{f.label}</span> },
            { key: 'bw', label: 'BW kHz', align: 'right', render: (f) => +(f.bw / 1000).toFixed(1) },
            { key: 'category', label: 'Group', render: (f) => f.category },
            { key: 'act', label: '', align: 'right', render: (f) => (
              <span className="inline-flex gap-1">
                <button type="button" onClick={() => handleTunePreset(f)} className="inline-flex items-center gap-1 rounded border border-slate-700 bg-slate-900 px-1.5 text-slate-100 hover:border-amber-500/60"><ArrowUpRight className="h-3 w-3" /> TUNE</button>
                <button type="button" onClick={() => { driver.deleteFrequency(f.id); changed(); }} className="rounded px-1 text-slate-300 hover:text-rose-300" title="Delete" aria-label={`Delete ${f.label}`}><Trash2 className="h-3.5 w-3.5" /></button>
              </span>
            ) }
          ]} />
      </div>
    </div>
  );
}
