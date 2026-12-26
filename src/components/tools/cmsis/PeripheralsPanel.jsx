import React, { useState, useEffect, useRef, useMemo } from 'react';
import { Upload, RefreshCw, Edit3, ChevronDown, ChevronRight } from 'lucide-react';
import { parseSvd, decodeRegister, insertField, isWritable, isReadable } from '../../../utils/svd';
import { packStore } from '../../../utils/packStore';
import { confirmAction } from '../../../utils/sessionLog';
import { h8, FIELD, BTN, TH, LABEL, SAMPLE_REASON } from './ui';

const input = FIELD;
const btn = BTN;

const parseValue = (s) => {
  const t = String(s).trim();
  const v = /^0b/i.test(t) ? parseInt(t.slice(2), 2) : /^0x/i.test(t) ? parseInt(t.slice(2), 16) : /^\d+$/.test(t) ? parseInt(t, 10) : NaN;
  if (Number.isNaN(v) || v < 0 || v > 0xffffffff) throw new Error(`"${s}" is not a number (use decimal, 0x hex or 0b binary).`);
  return v >>> 0;
};

/**
 * Peripheral register tree: load a .svd (a file of your own, or one from the
 * loaded CMSIS-Pack), read registers live, decode bit fields, write with a
 * confirmation. Registers whose read has side effects (clear-on-read FIFOs and
 * flags) are never read in bulk.
 */
export default function PeripheralsPanel({ client, guard, setError, pack, initialSvd, initialValues, sample = false }) {
  const [svd, setSvd] = useState(() => (initialSvd ? parseSvd(initialSvd.text) : null));
  const [svdName, setSvdName] = useState(initialSvd?.name || '');
  const [saved, setSaved] = useState([]);
  const [filter, setFilter] = useState('');
  const [selected, setSelected] = useState(() => svd?.peripherals[0]?.name || '');
  const [values, setValues] = useState(initialValues || {}); // address -> value
  const [open, setOpen] = useState(() => svd?.peripherals[0]?.registers[0]?.name || ''); // selected register
  const [expanded, setExpanded] = useState(true);
  const [edits, setEdits] = useState({});
  const fileRef = useRef(null);

  useEffect(() => { packStore.list('svd').then(setSaved); }, []);

  const load = (text, name) => {
    const parsed = parseSvd(text);
    setSvd(parsed);
    setSvdName(name);
    setSelected(parsed.peripherals[0]?.name || '');
    setValues({});
    setOpen(parsed.peripherals[0]?.registers[0]?.name || '');
    setExpanded(true);
  };

  const onFile = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setError('');
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      load(new TextDecoder().decode(bytes), file.name);
      if (!sample) await packStore.save('svd', file.name, bytes);
      setSaved(await packStore.list('svd'));
    } catch (err) {
      setError(`Could not load ${file.name}: ${err.message}`);
    }
  };

  const loadSaved = async (name) => {
    if (!name) return;
    try {
      const bytes = await packStore.load('svd', name);
      if (!bytes) throw new Error('not in the browser store any more');
      load(new TextDecoder().decode(bytes), name);
    } catch (err) {
      setError(`Could not load ${name}: ${err.message}`);
    }
  };

  const loadFromPack = async (path) => {
    if (!path) return;
    try {
      const bytes = await pack.load(path);
      const name = path.split('/').pop();
      load(new TextDecoder().decode(bytes), name);
      await packStore.save('svd', name, bytes);
      setSaved(await packStore.list('svd'));
    } catch (err) {
      setError(`Could not load ${path}: ${err.message}`);
    }
  };

  const periph = svd?.peripherals.find((p) => p.name === selected);
  const list = useMemo(() => (svd ? svd.peripherals.filter((p) => p.name.toLowerCase().includes(filter.toLowerCase())) : []), [svd, filter]);

  const readReg = (reg) => guard('periph', async () => {
    const [w] = await client.target.readWords(reg.address & ~3, 1);
    setValues((v) => ({ ...v, [reg.address]: w }));
  });

  const readAll = () => guard('periph', async () => {
    const next = {};
    for (const reg of periph.registers) {
      if (reg.sideEffects || !isReadable(reg.access)) continue;
      const [w] = await client.target.readWords(reg.address & ~3, 1);
      next[reg.address] = w;
    }
    setValues((v) => ({ ...v, ...next }));
  });

  // Registers narrower than 32 bits live inside a word: shift the value out, mask it back in.
  const rawFor = (reg, word) => {
    const bits = reg.size || 32;
    if (bits >= 32) return word >>> 0;
    return ((word >>> ((reg.address & 3) * 8)) & ((1 << bits) - 1)) >>> 0;
  };

  const writeReg = (reg, newValue, what) => guard('periph', async () => {
    if (!isWritable(reg.access)) throw new Error(`${reg.name} is read-only.`);
    if ((reg.size || 32) < 32) throw new Error(`${reg.name} is ${reg.size} bits wide: writing it through the 32-bit access port would touch its neighbours, so it is not offered.`);
    if (!confirmAction(`Write ${h8(newValue)} to ${periph.name}.${reg.name} (${h8(reg.address)})${what ? ` (${what})` : ''}?\n\nPeripheral writes act immediately on the running hardware.`)) return;
    await client.target.writeWord(reg.address, newValue);
    if (isReadable(reg.access) && !reg.sideEffects) {
      const [w] = await client.target.readWords(reg.address, 1);
      setValues((v) => ({ ...v, [reg.address]: w }));
    }
  });

  const writeField = (reg, field) => {
    const cur = values[reg.address];
    if (cur === undefined) { setError('Read the register first: a field write changes only its own bits of the value read.'); return; }
    if (reg.access === 'write-only') { setError(`${reg.name} is write-only: its current value cannot be read, so single fields cannot be changed. Write the whole register.`); return; }
    try {
      const fv = parseValue(edits[`${reg.name}.${field.name}`] ?? '');
      const next = insertField(rawFor(reg, cur), field, fv);
      writeReg(reg, next, `${field.name} = ${fv}`);
    } catch (e) { setError(e.message); }
  };

  const current = periph?.registers.find((r) => r.name === open);
  const word = current ? values[current.address] : undefined;
  const raw = word === undefined ? undefined : rawFor(current, word);
  const show = (reg, v) => `0x${v.toString(16).toUpperCase().padStart((reg.size || 32) / 4, '0')}`;
  const pick = (name) => {
    if (name === selected) { setExpanded((x) => !x); return; }
    setSelected(name);
    setExpanded(true);
    setOpen(svd.peripherals.find((p) => p.name === name)?.registers[0]?.name || '');
  };

  return (
    <div className="flex flex-col">
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-800 px-2 py-1.5">
        <button onClick={() => fileRef.current?.click()} className={btn}><Upload className="h-3.5 w-3.5" /> Open .svd</button>
        <input ref={fileRef} data-dap-svd type="file" accept=".svd,.xml" className="hidden" onChange={onFile} />
        {saved.length > 0 && !sample && (
          <select aria-label="Saved SVDs" value="" onChange={(e) => loadSaved(e.target.value)} className={input}>
            <option value="">saved SVDs ({saved.length})</option>
            {saved.map((n) => <option key={n} value={n}>{n}</option>)}
          </select>
        )}
        {pack?.svds?.length > 0 && (
          <select aria-label="SVD from pack" value="" onChange={(e) => loadFromPack(e.target.value)} className={input}>
            <option value="">SVD from pack ({pack.svds.length})</option>
            {pack.svds.map((n) => <option key={n} value={n}>{n.split('/').pop()}</option>)}
          </select>
        )}
        {svd && <span className="text-slate-300">{svdName}: {svd.name}, {svd.peripherals.length} peripherals</span>}
        {periph && <button onClick={readAll} className={`${btn} ml-auto`}><RefreshCw className="h-3.5 w-3.5" /> Read {periph.name}</button>}
      </div>

      {!svd && <p className="px-3 py-6 text-center text-slate-300">No register description loaded. Open the CMSIS-SVD file for your chip (from its vendor pack, or one of your own).</p>}

      {svd && (
        <div className="grid gap-px bg-slate-800 @lg:grid-cols-[minmax(0,17rem)_minmax(0,1fr)]">
          <div className="flex min-w-0 flex-col bg-slate-950">
            <input aria-label="Filter peripherals" value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="filter peripherals" className={`${input} m-1`} />
            <ul role="tree" aria-label="Peripheral registers" className="max-h-72 overflow-auto">
              {list.map((p) => {
                const isOpen = selected === p.name && expanded;
                return (
                  <li key={p.name} role="treeitem" aria-expanded={isOpen}>
                    <button type="button" onClick={() => pick(p.name)} className="flex w-full items-center gap-1 px-1 py-0.5 text-left hover:bg-slate-800">
                      {isOpen ? <ChevronDown className="h-3.5 w-3.5 text-violet-300" /> : <ChevronRight className="h-3.5 w-3.5 text-slate-300" />}
                      <span className="font-bold text-slate-100">{p.name}</span>
                      <span className="ml-auto text-slate-300">{h8(p.baseAddress)}</span>
                    </button>
                    {isOpen && (
                      <ul role="group">
                        {p.registers.map((reg) => (
                          <li key={`${reg.name}@${reg.address}`} role="treeitem" aria-selected={open === reg.name}>
                            <button type="button" onClick={() => setOpen(reg.name)} title={reg.description} className={`flex w-full items-center gap-1 py-0.5 pl-7 pr-1 text-left ${open === reg.name ? 'bg-violet-500/25' : 'hover:bg-slate-800'}`}>
                              <span className="text-slate-100">{reg.name}{reg.sideEffects && <span className="text-amber-300" title="Reading this register has side effects (clears flags or pops data)"> *</span>}</span>
                              <span className="ml-auto font-bold tabular-nums text-violet-300">{values[reg.address] === undefined ? '--' : show(reg, rawFor(reg, values[reg.address]))}</span>
                            </button>
                          </li>
                        ))}
                      </ul>
                    )}
                  </li>
                );
              })}
            </ul>
          </div>

          <div className="max-h-80 min-w-0 overflow-auto bg-slate-950">
            {current ? (
              <>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 px-2 py-1.5">
                  <span className="font-bold text-violet-200">{periph.name}.{current.name}</span>
                  <span className="text-slate-300">{h8(current.address)}, {current.access}</span>
                  <span className="font-display text-lg font-bold text-slate-50">{raw === undefined ? '--' : show(current, raw)}</span>
                  <span className="text-slate-300">reset {current.resetValue === undefined ? '--' : show(current, current.resetValue)}</span>
                  <button disabled={!isReadable(current.access)} onClick={() => readReg(current)} title={current.sideEffects ? 'Read (this has side effects)' : 'Read'} className={`${btn} ml-auto`}><RefreshCw className="h-3 w-3" /> Read</button>
                </div>
                {current.description && <p className="px-2 pb-1 text-slate-300">{current.description}{current.sideEffects ? ' *Skipped by the bulk read.' : ''}</p>}
                {current.fields.length === 0 && <p className="px-2 py-1 text-slate-300">No bit fields defined.</p>}
                {current.fields.length > 0 && (
                  <table className="w-full border-collapse">
                    <thead><tr>{['Bits', 'Field', 'Value', 'Meaning', 'Write'].map((c) => <th key={c} className={TH}>{c}</th>)}</tr></thead>
                    <tbody>
                      {(raw === undefined ? current.fields.map((f) => ({ ...f, value: undefined })) : decodeRegister(current, raw)).map((f) => {
                        const fieldDef = current.fields.find((x) => x.name === f.name && x.bitOffset === f.bitOffset);
                        const key = `${current.name}.${f.name}`;
                        return (
                          <tr key={key} className="border-b border-slate-800">
                            <td className="px-2 py-0.5 text-slate-300">{f.bitWidth > 1 ? `${f.bitOffset + f.bitWidth - 1}:${f.bitOffset}` : f.bitOffset}</td>
                            <td className="px-2 font-bold text-slate-100" title={f.description}>{f.name}</td>
                            <td className="px-2 font-bold tabular-nums text-violet-300">{f.value === undefined ? '--' : f.value}</td>
                            <td className="px-2 text-emerald-300">{f.enumName || <span className="text-slate-300">{f.description}</span>}</td>
                            <td className="px-2 text-right">
                              {isWritable(fieldDef.access ?? current.access) && isWritable(current.access) && (
                                <span className="inline-flex gap-1">
                                  <input aria-label={`New value for ${key}`} value={edits[key] ?? ''} disabled={sample} onChange={(e) => setEdits((x) => ({ ...x, [key]: e.target.value }))} className={`${input} w-16 py-0`} />
                                  <button onClick={() => writeField(current, fieldDef)} disabled={sample} title={sample ? SAMPLE_REASON : `Write ${key}`} aria-label={`Write ${key}`} className={`${btn} py-0`}><Edit3 className="h-3 w-3" /></button>
                                </span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                )}
                {isWritable(current.access) && (
                  <div className="flex flex-wrap items-center gap-2 px-2 py-1.5">
                    <span className={LABEL}>Whole register</span>
                    <input aria-label="New register value" value={edits[current.name] ?? ''} disabled={sample} onChange={(e) => setEdits((x) => ({ ...x, [current.name]: e.target.value }))} placeholder="0x..." className={`${input} w-28`} />
                    <button disabled={sample} title={sample ? SAMPLE_REASON : undefined} onClick={() => { try { writeReg(current, parseValue(edits[current.name] ?? '')); } catch (err) { setError(err.message); } }} className={btn}>Write</button>
                  </div>
                )}
              </>
            ) : <p className="px-3 py-6 text-center text-slate-300">Pick a register in the tree.</p>}
          </div>
        </div>
      )}
    </div>
  );
}
