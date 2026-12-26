import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Download, FileSearch, FlaskConical, Layers, Pause, Play, Trash2 } from 'lucide-react';
import { DemoBanner } from './common/DemoNotice';
import { DataTable } from './common/product';
import { calculateModbusCRC16 } from '../utils/checksums';
import { FRAME_MODES, cutFrames, unstuff } from '../utils/packetFraming';
import { formatBytes, parseInput } from '../utils/packetInput';
import { SAMPLE_STREAM } from '../data/samples/packet-analyzerSample';
import { BAR, BTN, HEAD, INPUT, PANE, PRIMARY, downloadBlob, tab } from './tools/packetLab/ui';

const clock = () => {
  const d = new Date();
  return `${d.toTimeString().slice(0, 8)}.${String(d.getMilliseconds()).padStart(3, '0')}`;
};

const describe = (raw, id, time) => ({
  id,
  time,
  length: raw.length,
  opcode: raw.length > 1 ? `0x${raw[1].toString(16).padStart(2, '0').toUpperCase()}` : 'N/A',
  hex: formatBytes(raw, 'hex'),
  ascii: formatBytes(raw, 'ascii'),
  raw: Array.from(raw),
});

export default function PacketFramer({ activeHexByteStream = [], isConnected, onDissect, onStatus }) {
  const [frameMode, setFrameMode] = useState('startEnd');
  const [startByte, setStartByte] = useState('0xAA');
  const [endByte, setEndByte] = useState('0x55');
  const [fixedLength, setFixedLength] = useState(16);
  const [isPaused, setIsPaused] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [serialPackets, setSerialPackets] = useState([]);
  const [manual, setManual] = useState(null); // { bytes, sample } when not reading serial
  const [text, setText] = useState('');
  const [error, setError] = useState('');
  const [selectedId, setSelectedId] = useState(null);

  const nextOffset = useRef(0);
  const pending = useRef([]);
  const nextId = useRef(1);
  const options = { start: startByte, end: endByte, length: fixedLength };

  // Changing how frames are cut re-reads the buffer from the start.
  useEffect(() => {
    nextOffset.current = 0;
    pending.current = [];
    setSerialPackets([]);
  }, [frameMode, startByte, endByte, fixedLength]);

  useEffect(() => {
    if (isPaused || !activeHexByteStream.length) return;
    const last = activeHexByteStream[activeHexByteStream.length - 1].offset;
    if (last + 1 < nextOffset.current) nextOffset.current = 0; // the shared buffer was cleared
    const fresh = activeHexByteStream.filter((item) => item.offset >= nextOffset.current);
    if (!fresh.length) return;
    nextOffset.current = last + 1;
    const rx = fresh.filter((item) => item.type !== 'tx').map((item) => item.byte);
    const { frames, rest } = cutFrames([...pending.current, ...rx], frameMode, options);
    pending.current = rest;
    if (!frames.length) return;
    const time = clock();
    const made = frames.map((f) => describe(f, nextId.current++, time));
    setSerialPackets((prev) => [...prev, ...made].slice(-500));
  }, [activeHexByteStream, frameMode, startByte, endByte, fixedLength, isPaused]); // eslint-disable-line react-hooks/exhaustive-deps

  const cut = useMemo(() => {
    if (!manual) return null;
    const { frames, rest } = cutFrames(Array.from(manual.bytes), frameMode, options);
    return { packets: frames.slice(0, 500).map((f, i) => describe(f, i + 1, '-')), rest: rest.length };
  }, [manual, frameMode, startByte, endByte, fixedLength]); // eslint-disable-line react-hooks/exhaustive-deps

  const packets = cut ? cut.packets : serialPackets;
  const filtered = useMemo(() => {
    const q = searchQuery.trim();
    if (!q) return packets;
    return packets.filter((p) => p.hex.includes(q.toUpperCase()) || p.ascii.toLowerCase().includes(q.toLowerCase()));
  }, [packets, searchQuery]);
  const selected = packets.find((p) => p.id === selectedId) || null;
  const payload = selected ? unstuff(Uint8Array.from(selected.raw), frameMode) : null;

  const status = manual?.sample ? { state: 'busy', label: 'SAMPLE' }
    : packets.length ? { state: 'ready', label: `${packets.length} framed` }
      : { state: 'idle', label: isConnected ? 'Waiting for bytes' : 'No bytes' };
  useEffect(() => { onStatus?.(status); }, [status.state, status.label]); // eslint-disable-line react-hooks/exhaustive-deps

  const framePasted = () => {
    try {
      const parsed = parseInput(text);
      const all = parsed.capture ? [parsed.capture] : parsed.frames;
      setManual({ bytes: Uint8Array.from(all.flatMap((f) => Array.from(f))), sample: false });
      setSelectedId(null);
      setError('');
    } catch (e) { setError(e.message); }
  };

  return (
    <div className="flex flex-col gap-2 @md:min-h-0 @md:flex-1 @md:flex-row">
      <aside aria-label="Framing" className={`${PANE} shrink-0 gap-3 overflow-y-auto p-2 @md:w-56`}>
        <div className="space-y-1">
          <h3 className={HEAD}>Frame boundary</h3>
          {FRAME_MODES.map(([id, label]) => (
            <button key={id} type="button" aria-pressed={frameMode === id} className={`${tab(frameMode === id)} block w-full text-left`} onClick={() => setFrameMode(id)}>{label}</button>
          ))}
        </div>
        {frameMode === 'startEnd' && (
          <div className="flex items-center gap-1.5 text-slate-300">
            <label htmlFor="framer-start">Start</label>
            <input id="framer-start" value={startByte} onChange={(e) => setStartByte(e.target.value)} className={`${INPUT} w-16 text-center`} />
            <label htmlFor="framer-end">End</label>
            <input id="framer-end" value={endByte} onChange={(e) => setEndByte(e.target.value)} className={`${INPUT} w-16 text-center`} />
          </div>
        )}
        {frameMode === 'fixedLen' && (
          <label className="flex items-center gap-1.5 text-slate-300">
            Length
            <input type="number" min={1} max={4096} value={fixedLength} onChange={(e) => setFixedLength(e.target.value)} className={`${INPUT} w-20`} />
            bytes
          </label>
        )}
        <div className="space-y-1.5">
          <h3 className={HEAD}>Frame pasted bytes</h3>
          <textarea aria-label="Bytes to frame" rows={5} spellCheck={false} value={text} onChange={(e) => setText(e.target.value)} placeholder="Hex, hex dump, Base64 or C array" className={`${INPUT} w-full resize-y font-mono`} />
          <button type="button" className={`${text.trim() ? PRIMARY : BTN} w-full`} disabled={!text.trim()} onClick={framePasted}>Frame these bytes</button>
          <button type="button" className={`${BTN} w-full`} onClick={() => { setManual({ bytes: SAMPLE_STREAM, sample: true }); setSelectedId(null); setError(''); }}>
            <FlaskConical className="h-3.5 w-3.5 text-amber-300" />Load sample stream
          </button>
          {manual && <button type="button" className={`${BTN} w-full`} onClick={() => { setManual(null); setSelectedId(null); }}>Back to live serial</button>}
        </div>
        <p className="text-slate-300">{manual ? 'Showing the bytes you loaded, not the serial port.' : isConnected ? 'Reading received serial bytes.' : 'No serial port: connect one in the header, or paste bytes.'}</p>
      </aside>

      <div className="flex min-w-0 flex-col gap-2 @md:min-h-0 @md:flex-1">
        {manual?.sample && <DemoBanner className="shrink-0 !py-1 [&_b]:mr-2 [&_b]:inline [&_span]:inline">Built-in example stream. Nothing here came from a serial port.</DemoBanner>}
        {error && <p role="alert" className="rounded-md border border-rose-500/50 bg-rose-500/10 px-2 py-1 text-rose-200">{error}</p>}
        <section className={`${PANE} h-80 @md:h-auto @md:flex-1`} aria-label="Framed packets">
          <div className={BAR}>
            <input aria-label="Search framed packets" placeholder="Search hex bytes or ASCII payload" value={searchQuery} onChange={(e) => setSearchQuery(e.target.value)} className={`${INPUT} w-64`} />
            <span className="text-slate-300">{filtered.length} of {packets.length} frames{cut ? ` · ${cut.rest} B left unframed` : ''}</span>
            <span className="ml-auto flex gap-1">
              <button type="button" className={BTN} disabled={!!manual} title={manual ? 'Pause applies to the live serial stream' : isPaused ? 'Resume framing' : 'Pause framing'} onClick={() => setIsPaused(!isPaused)}>
                {isPaused ? <Play className="h-3.5 w-3.5 text-amber-300" /> : <Pause className="h-3.5 w-3.5" />}{isPaused ? 'Resume' : 'Pause'}
              </button>
              <button type="button" className={BTN} disabled={!packets.length} onClick={() => downloadBlob(manual?.sample ? 'framed_packets_sample.json' : `framed_packets_${Date.now()}.json`, JSON.stringify(packets, null, 2), 'application/json')}>
                <Download className="h-3.5 w-3.5" />Export JSON
              </button>
              <button type="button" className={BTN} disabled={!packets.length} onClick={() => { setSerialPackets([]); setManual(null); setSelectedId(null); }} title="Clear packets">
                <Trash2 className="h-3.5 w-3.5 text-rose-300" />Clear
              </button>
            </span>
          </div>
          <div className="min-h-0 flex-1 overflow-auto">
            {!packets.length ? (
              <div className="flex flex-col items-center gap-2 py-10 text-center text-slate-300">
                <Layers className="h-8 w-8 text-indigo-300" />
                <span className="text-sm font-bold text-slate-100">No frames yet</span>
                <span>Frames appear when the chosen boundary is found in the received bytes.</span>
              </div>
            ) : (
              <DataTable
                dense rowKey="id" rows={filtered} selectedKey={selectedId} onRowClick={(p) => setSelectedId(p.id)} empty="Nothing matches the search"
                columns={[
                  { key: 'id', label: 'No', align: 'right' },
                  { key: 'time', label: 'Time' },
                  { key: 'length', label: 'Bytes', align: 'right' },
                  { key: 'opcode', label: 'Byte 2' },
                  { key: 'hex', label: 'Hex', render: (p) => <span className="block max-w-[28rem] truncate">{p.hex}</span> },
                  { key: 'ascii', label: 'ASCII', render: (p) => <span className="block max-w-[14rem] truncate">{p.ascii}</span> },
                ]}
              />
            )}
          </div>
        </section>
        {selected && (
          <section className={`${PANE} shrink-0 gap-1 p-2`} aria-label="Packet inspector">
            <div className="flex flex-wrap items-center gap-3">
              <span className={HEAD}>Frame {selected.id}: {selected.length} bytes</span>
              <span className="text-slate-300">CRC-16/Modbus of all bytes: <strong className="text-slate-50">{calculateModbusCRC16(Uint8Array.from(selected.raw)).hexLE}</strong></span>
              {onDissect && (
                <button type="button" className={`${PRIMARY} ml-auto`} onClick={() => onDissect(Uint8Array.from(selected.raw), frameMode === 'slip' || frameMode === 'cobs' ? frameMode : 'auto', manual?.sample)}>
                  <FileSearch className="h-3.5 w-3.5" />Open in dissector
                </button>
              )}
            </div>
            <p className="max-h-20 overflow-auto break-all text-slate-100">{selected.hex}</p>
            <p className="break-all text-slate-300">ASCII: {selected.ascii}</p>
            {(frameMode === 'slip' || frameMode === 'cobs') && (
              <p className="break-all text-slate-300">Un-stuffed payload: <span className="text-emerald-300">{payload ? formatBytes(payload, 'hex') : 'not a valid stuffed frame'}</span></p>
            )}
          </section>
        )}
      </div>
    </div>
  );
}
