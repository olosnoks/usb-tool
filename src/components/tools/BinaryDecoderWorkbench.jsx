import React, { useMemo, useState } from 'react';
import {
  Binary, ChevronsDownUp, ChevronsUpDown, Copy, Download, FileUp, FlaskConical, PenLine, Scissors, Search, Send, Trash2,
} from 'lucide-react';
import {
  ProductShell, SplitPane, EmptyState, ToolbarButton, ToolbarSeparator, ACCENTS,
} from '../common/product';
import { DemoBanner } from '../common/DemoNotice';
import {
  resolveInput, detectFormats, decodeAs, encodeJson, splitFrames, FORMAT_LABELS, TEXT_ENCODINGS,
  FRAMINGS, toHex, toBase64,
} from '../../utils/binaryDecoder.js';
import { nodeAt, findPathAt, ancestorsOf, visibleRows, expandAll, headerLength } from '../../utils/binaryDecoder/tree.js';
import { EXAMPLES, ENCODE_EXAMPLE, FRAMING_EXAMPLE } from '../../data/samples/binary-decoderSample.js';
import {
  PAGE, FIELD, Pane, FieldTree, HexView, Inspector, FrameTable, copyText, downloadBlob,
} from './BinaryDecoderViews';

/**
 * Binary Payload Decoder: offline, schema-less inspector for serialized payloads.
 * Decode (protobuf, CBOR, MessagePack, BSON; COBS / COBS-R / SLIP / HDLC framing),
 * Encode (JSON to CBOR or MessagePack) and Framing (COBS / COBS-R / SLIP / HDLC).
 * Nothing leaves the browser; no hardware is involved.
 */

const MAX_FILE = 16 * 1024 * 1024;
const TABS = [['decode', 'Decode', Search], ['encode', 'Encode JSON', PenLine], ['framing', 'Framing', Scissors]];
const FRAMING_OPTIONS = [['none', 'None'], ['cobs', 'COBS'], ['cobs-r', 'COBS/R'], ['slip', 'SLIP'], ['hdlc', 'HDLC-style (0x7E/0x7D)']];
const COBS_MODES = new Set(['cobs', 'cobs-r']);
const AREA = `w-full resize-y break-all ${FIELD}`;
const LABEL = 'flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-300';
const emptySource = { kind: 'text', text: '', name: '' };

const exampleSource = (ex) => ({ kind: 'text', text: ex.text, name: '' });

/** Lamp for the decode tab, from real state only. */
function lampFor({ source, sample, inputError, payload, result, frameError }) {
  if (inputError || (result && !result.ok) || frameError) return { state: 'error', label: 'Decode error' };
  if (sample) return { state: 'idle', label: 'SAMPLE' };
  if (source.kind === 'text' && !source.text.trim()) return { state: 'idle', label: 'No payload' };
  if (result?.ok) return { state: 'ready', label: 'Decoded' };
  return { state: 'idle', label: payload?.length ? 'Unrecognised' : 'No payload' };
}

/** initialExample (an example id) and initialSelection (a tree path) exist for tests. */
export default function BinaryDecoderWorkbench({ onLogMessage, initialExample = '', initialSelection = '' }) {
  const initial = EXAMPLES.find((x) => x.id === initialExample);
  const [tab, setTab] = useState('decode');

  // decode
  const [source, setSource] = useState(initial ? exampleSource(initial) : emptySource);
  const [encoding, setEncoding] = useState('auto');
  const [format, setFormat] = useState(initial?.format ?? 'auto');
  const [framing, setFraming] = useState(initial?.framing ?? 'none');
  const [frameIndex, setFrameIndex] = useState(0);
  const [overrides, setOverrides] = useState({});
  const [expanded, setExpanded] = useState({});
  const [selected, setSelected] = useState(initialSelection);
  const [page, setPage] = useState(0);
  const [query, setQuery] = useState('');
  const [fileError, setFileError] = useState('');

  // encode
  const [json, setJson] = useState('');
  const [outFormat, setOutFormat] = useState('cbor');

  // framing
  const [mode, setMode] = useState('cobs-r');
  const [direction, setDirection] = useState('encode');
  const [stream, setStream] = useState('');
  const [delim, setDelim] = useState(true);

  const resetView = () => { setOverrides({}); setExpanded({}); setSelected(''); setPage(0); setQuery(''); };
  const resetAll = () => { resetView(); setFrameIndex(0); setFileError(''); };

  const hasInput = source.kind === 'bytes' || source.text.trim() !== '';
  const resolved = useMemo(() => {
    try {
      const r = source.kind === 'text'
        ? resolveInput({ text: source.text, encoding })
        : resolveInput({ bytes: source.bytes, encoding: 'auto' });
      return { ok: true, ...r };
    } catch (e) {
      return { ok: false, error: e.message };
    }
  }, [source, encoding]);

  const frames = useMemo(() => {
    if (!resolved.ok || framing === 'none') return null;
    return splitFrames(resolved.bytes, framing);
  }, [resolved, framing]);

  const frame = frames?.[frameIndex];
  const payload = framing === 'none' ? (resolved.ok ? resolved.bytes : null) : frame?.payload ?? null;

  const detected = useMemo(() => (payload?.length ? detectFormats(payload) : []), [payload]);
  const activeFormat = format === 'auto' ? detected[0]?.format : format;

  const result = useMemo(() => {
    if (!payload?.length || !activeFormat) return null;
    try {
      return { ok: true, r: decodeAs(payload, activeFormat, { overrides: activeFormat === 'protobuf' ? overrides : {} }) };
    } catch (e) {
      return { ok: false, error: e.message, offset: e.offset };
    }
  }, [payload, activeFormat, overrides]);

  const root = result?.ok ? result.r.root : null;
  const node = nodeAt(root, selected);
  const header = node ? headerLength(node, payload, activeFormat) : 0;
  const tree = useMemo(() => visibleRows(root, { expanded, query }), [root, expanded, query]);

  const example = EXAMPLES.find((x) => source.kind === 'text' && x.text === source.text);
  const framingSample = stream !== '' && (stream === FRAMING_EXAMPLE);
  const sample = tab === 'decode' ? !!example : tab === 'encode' ? json === ENCODE_EXAMPLE : framingSample;

  const select = (path) => {
    setSelected(path);
    const n = nodeAt(root, path);
    if (n) setPage(Math.floor(n.offset / PAGE));
  };
  const selectByte = (offset) => {
    const path = findPathAt(root, offset);
    if (!path) return;
    setExpanded((e) => ({ ...e, ...Object.fromEntries(ancestorsOf(path).map((p) => [p, true])) }));
    setQuery('');
    setSelected(path);
  };

  const loadExample = (ex) => {
    setSource(exampleSource(ex));
    setEncoding('auto');
    setFormat(ex.format ?? 'auto');
    setFraming(ex.framing ?? 'none');
    resetAll();
    setTab('decode');
  };

  const openFile = async (input) => {
    const file = input.files?.[0];
    input.value = ''; // so that the same file can be opened again
    if (!file) return;
    setTab('decode');
    if (file.size > MAX_FILE) { setFileError(`${file.name} is larger than 16 MB; not decoded.`); return; }
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      resetAll();
      setFormat('auto');
      setSource({ kind: 'bytes', bytes, name: file.name });
    } catch (e) {
      setFileError(`${file.name} could not be read: ${e.message}`);
    }
  };

  // bytes moving between tabs
  const sendToDecode = (bytes) => {
    setSource({ kind: 'bytes', bytes: new Uint8Array(bytes), name: 'bytes from another tab' });
    setFraming('none');
    setFormat('auto');
    resetAll();
    setTab('decode');
    onLogMessage?.(`Binary decoder: ${bytes.length} byte(s) sent to the decoder tab`, 'info');
  };
  const sendToFraming = (bytes) => {
    setStream(toHex(bytes, ' '));
    setDirection('encode');
    setTab('framing');
    onLogMessage?.(`Binary decoder: ${bytes.length} byte(s) sent to the framing tab`, 'info');
  };

  // ---------- encode ----------
  const encodedJson = useMemo(() => {
    if (!json.trim()) return null;
    try { return { ok: true, ...encodeJson(json, outFormat) }; }
    catch (e) { return { ok: false, error: e.message }; }
  }, [json, outFormat]);

  // ---------- framing ----------
  const framingInput = useMemo(() => {
    try { return { ok: true, ...resolveInput({ text: stream, encoding: 'auto' }) }; }
    catch (e) { return { ok: false, error: e.message }; }
  }, [stream]);
  const hasStream = framingInput.ok && framingInput.bytes.length > 0;

  const framed = useMemo(() => {
    if (!hasStream || direction !== 'encode') return null;
    let enc = FRAMINGS[mode].encode(framingInput.bytes);
    if (COBS_MODES.has(mode) && delim) {
      const withZero = new Uint8Array(enc.length + 1);
      withZero.set(enc);
      enc = withZero;
    }
    // round-trip check through the matching decoder
    const back = splitFrames(enc, mode);
    const same = back.length === 1 && toHex(back[0].payload) === toHex(framingInput.bytes);
    return { bytes: enc, same };
  }, [framingInput, hasStream, mode, direction, delim]);

  const splitResult = useMemo(
    () => (hasStream && direction === 'decode' ? splitFrames(framingInput.bytes, mode) : null),
    [framingInput, hasStream, mode, direction],
  );

  // ---------- chrome ----------
  let status;
  if (tab === 'decode') {
    status = lampFor({ source, sample: !!example, inputError: !resolved.ok || !!fileError, payload, result, frameError: frame?.error });
  } else if (tab === 'encode') {
    status = encodedJson && !encodedJson.ok ? { state: 'error', label: 'Invalid JSON' }
      : sample ? { state: 'idle', label: 'SAMPLE' }
        : encodedJson ? { state: 'ready', label: 'Encoded' } : { state: 'idle', label: 'No JSON' };
  } else {
    status = !framingInput.ok || (framed && !framed.same) ? { state: 'error', label: 'Framing error' }
      : sample ? { state: 'idle', label: 'SAMPLE' }
        : hasStream ? { state: 'ready', label: direction === 'encode' ? 'Framed' : 'Split' } : { state: 'idle', label: 'No data' };
  }

  const clear = () => {
    if (tab === 'decode') { setSource(emptySource); setEncoding('auto'); setFormat('auto'); setFraming('none'); resetAll(); }
    else if (tab === 'encode') setJson('');
    else setStream('');
  };

  const openButton = (primary) => (
    <label className={`inline-flex min-h-[28px] cursor-pointer items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs font-bold uppercase tracking-wide focus-within:ring-2 focus-within:ring-indigo-400 ${primary ? `border-transparent ${ACCENTS.indigo.solid}` : 'border-slate-700 text-slate-200 hover:bg-slate-800'}`}>
      <FileUp className="h-3.5 w-3.5" aria-hidden="true" /> Open file
      <input type="file" aria-label="Open file" className="sr-only" onChange={(e) => openFile(e.target)} />
    </label>
  );

  const toolbar = (
    <div role="toolbar" className="flex flex-wrap items-center gap-1.5">
      {TABS.map(([k, label, icon]) => <ToolbarButton key={k} icon={icon} label={label} active={tab === k} onClick={() => setTab(k)} />)}
      <ToolbarSeparator />
      {openButton(false)}
      <ToolbarButton icon={Trash2} label="Clear" onClick={clear} />
      <ToolbarSeparator />
      <span className={LABEL}><FlaskConical className="h-3.5 w-3.5" aria-hidden="true" /> Load example</span>
      {tab === 'decode' && EXAMPLES.map((x) => <ToolbarButton key={x.id} label={x.label} active={example?.id === x.id} onClick={() => loadExample(x)} />)}
      {tab === 'encode' && <ToolbarButton label="Sensor JSON" onClick={() => setJson(ENCODE_EXAMPLE)} />}
      {tab === 'framing' && <ToolbarButton label="COBS/R vector" onClick={() => { setStream(FRAMING_EXAMPLE); setMode('cobs-r'); setDirection('encode'); }} />}
    </div>
  );

  const footer = (
    <>
      <span>Offline: nothing you paste or open leaves this browser.</span>
      {tab === 'decode' && payload?.length > 0 && <span className="ml-auto tabular-nums">{payload.length} byte(s){activeFormat ? ` · ${FORMAT_LABELS[activeFormat]}` : ''}{node ? ` · selected @${node.offset} +${node.length}` : ''}</span>}
    </>
  );

  // ---------- decode view ----------
  const controls = (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 border-t border-slate-800 px-3 py-1.5">
      <label className={LABEL}>
        Encoding
        <select value={encoding} disabled={source.kind !== 'text'} onChange={(e) => { setEncoding(e.target.value); resetAll(); }} className={FIELD} aria-label="Text encoding">
          {Object.entries(TEXT_ENCODINGS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
      </label>
      <label className={LABEL}>
        Framing
        <select value={framing} onChange={(e) => { setFraming(e.target.value); setFrameIndex(0); resetView(); }} className={FIELD} aria-label="Framing">
          {FRAMING_OPTIONS.map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
      </label>
      <label className={LABEL}>
        Format
        <select value={format} onChange={(e) => { setFormat(e.target.value); resetView(); }} className={FIELD} aria-label="Payload format">
          <option value="auto">Auto-detect</option>
          {Object.entries(FORMAT_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
      </label>
      {format === 'auto' && detected.length > 0 && (
        <span className="flex flex-wrap items-center gap-1.5" title="Heuristic scores, not proof">
          <span className="text-xs text-slate-300">Guess:</span>
          {detected.map((d, i) => (
            <button
              key={d.format}
              type="button"
              title={d.reason}
              onClick={() => { setFormat(d.format); resetView(); }}
              className={`rounded border px-1.5 py-0.5 text-xs ${i === 0 ? 'border-indigo-500/50 bg-indigo-500/10 text-indigo-300' : 'border-slate-700 text-slate-300 hover:text-slate-50'}`}
            >
              {d.format} {Math.round(d.confidence * 100)}%
            </button>
          ))}
        </span>
      )}
    </div>
  );

  const inputPane = (
    <Pane title="Input" className="shrink-0" actions={resolved.ok && hasInput && <span>{resolved.bytes.length} byte(s) · {resolved.note}</span>}>
      <div className="px-3 py-1.5">
        {source.kind === 'text' ? (
          <textarea
            value={source.text}
            onChange={(e) => { setSource({ kind: 'text', text: e.target.value, name: '' }); resetAll(); }}
            spellCheck={false}
            rows={2}
            aria-label="Payload text"
            placeholder="Paste hex (spaces allowed), base64, base64url or base32 text, or open a file"
            className={AREA}
          />
        ) : (
          <p className="flex items-center gap-2 py-1 text-xs text-slate-100">
            <FileUp className="h-4 w-4 text-indigo-300" aria-hidden="true" />
            <span className="break-all">{source.name}</span>
            <span className="text-slate-300">{source.bytes.length} bytes</span>
          </p>
        )}
        {!resolved.ok && <p role="alert" className="mt-1 text-xs text-rose-300">{resolved.error}</p>}
        {fileError && <p role="alert" className="mt-1 text-xs text-rose-300">{fileError}</p>}
      </div>
      {controls}
    </Pane>
  );

  const treePane = (
    <Pane
      title={`Fields${activeFormat ? ` · ${FORMAT_LABELS[activeFormat]}` : ''}`}
      className="min-h-[14rem] flex-1"
      actions={root && (
        <>
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Find field or value" aria-label="Find in fields" className={`w-40 ${FIELD}`} />
          {query.trim() !== '' && <span>{tree.hits} match{tree.hits === 1 ? '' : 'es'}</span>}
          <ToolbarButton icon={ChevronsUpDown} title="Expand all" onClick={() => setExpanded(expandAll(root, true))} />
          <ToolbarButton icon={ChevronsDownUp} title="Collapse all" onClick={() => setExpanded(expandAll(root, false))} />
        </>
      )}
    >
      {result?.ok && result.r.warnings.map((w) => <p key={w} className="px-3 py-1 text-xs text-amber-300">{w}</p>)}
      {root && (
        <div className="min-h-0 flex-1 overflow-auto">
          <FieldTree rows={tree.rows} selected={selected} onSelect={select} onToggle={(p, open) => setExpanded((e) => ({ ...e, [p]: open }))} />
        </div>
      )}
      {result && !result.ok && (
        <p role="alert" className="m-3 rounded border border-rose-500/50 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
          {activeFormat} decode failed{result.offset !== undefined ? ` at byte offset ${result.offset}` : ''}: {result.error}
        </p>
      )}
      {!result && <p className="px-3 py-3 text-xs text-amber-300">{payload?.length ? 'No format recognised. Choose one in Format, or check the framing.' : 'No payload bytes to decode.'}</p>}
    </Pane>
  );

  const hexPane = (
    <>
      <Pane
        title="Bytes"
        className="max-h-72 min-h-[7rem] shrink-0"
        actions={payload?.length > 0 && (
          <>
            <ToolbarButton icon={Copy} label="Copy hex" onClick={() => copyText(toHex(payload))} />
            <ToolbarButton icon={Send} label="Send to Framing" onClick={() => sendToFraming(payload)} />
          </>
        )}
      >
        <div className="min-h-0 overflow-auto">
          {payload?.length > 0 && <HexView bytes={payload} sel={node} header={header} page={page} setPage={setPage} onByte={root ? selectByte : undefined} />}
        </div>
      </Pane>
      <Pane title="Field inspector" className="min-h-[10rem] flex-1">
        <div className="min-h-0 flex-1 overflow-auto">
          <Inspector node={node} bytes={payload || new Uint8Array(0)} header={header} onMode={(offset, m) => setOverrides((o) => ({ ...o, [offset]: m }))} />
        </div>
      </Pane>
    </>
  );

  const decodeView = !hasInput ? (
    <>
      {fileError && <p role="alert" className="text-xs text-rose-300">{fileError}</p>}
      <textarea
        value=""
        onChange={(e) => { setSource({ kind: 'text', text: e.target.value, name: '' }); resetAll(); }}
        rows={3}
        aria-label="Payload text"
        placeholder="Paste hex (spaces allowed), base64, base64url or base32 text here"
        className={`shrink-0 ${AREA}`}
      />
      <EmptyState
        icon={Binary}
        title="Paste or open a payload"
        body="Protobuf, CBOR, MessagePack and BSON are decoded without a schema into a field tree. Click a field to see its bytes, or click a byte to find its field. COBS, COBS/R, SLIP and HDLC-style streams can be split into frames first."
        action={(
          <>
            <ToolbarButton icon={FlaskConical} label="Load example payload" variant="primary" onClick={() => loadExample(EXAMPLES[0])} />
            {openButton(false)}
          </>
        )}
      />
    </>
  ) : (
    <>
      {inputPane}
      {frames && (
        <Pane title={`${FRAMINGS[framing].label} frames`} className="shrink-0" actions={<span>{frames.length} found · click one to decode it</span>}>
          <FrameTable frames={frames} selected={frameIndex} onSelect={(i) => { setFrameIndex(i); resetView(); }} />
        </Pane>
      )}
      <SplitPane
        initial={0.55}
        left={treePane}
        right={hexPane}
      />
      {root && (
        <div className="flex shrink-0 flex-wrap items-center gap-2">
          <ToolbarButton icon={Download} label="Export JSON" variant="primary" onClick={() => downloadBlob(`decoded-${activeFormat}.json`, JSON.stringify(result.r.json, null, 2), 'application/json')} />
          {activeFormat === 'cbor' && result.r.diag && (
            <ToolbarButton icon={Download} label="Diagnostic" onClick={() => downloadBlob('decoded-cbor.diag.txt', result.r.diag, 'text/plain')} />
          )}
          <span className="text-xs text-slate-300">Offsets count from the start of the {frames ? 'frame payload' : 'payload'}.</span>
        </div>
      )}
    </>
  );

  // ---------- encode view ----------
  const encodeView = (
    <SplitPane
      initial={0.45}
      left={(
        <Pane
          title="JSON input"
          className="min-h-[18rem] flex-1"
          actions={(
            <label className={LABEL}>
              Output
              <select value={outFormat} onChange={(e) => setOutFormat(e.target.value)} className={FIELD} aria-label="Encode output format">
                <option value="cbor">CBOR (RFC 8949)</option>
                <option value="msgpack">MessagePack</option>
              </select>
            </label>
          )}
        >
          <div className="flex min-h-0 flex-1 flex-col gap-2 p-3">
            <textarea value={json} onChange={(e) => setJson(e.target.value)} spellCheck={false} aria-label="JSON to encode" placeholder='{"sensor": "imu", "temp": 21.5}' className={`min-h-[12rem] flex-1 ${AREA}`} />
            <p className="text-xs leading-relaxed text-slate-300">
              For types JSON lacks: {'{"$hex":"0102"}'} byte string, {'{"$int":"18446744073709551616"}'} big integer, {'{"$float":"NaN"}'},
              {' '}{'{"$tag":1,"$value":1363896240}'} and {'{"$simple":16}'} (CBOR only), {'{"$ext":5,"$hex":"ff"}'} (MessagePack ext).
              Whole numbers use the smallest integer form. MessagePack floats are always 64-bit.
            </p>
          </div>
        </Pane>
      )}
      right={!encodedJson ? (
        <EmptyState icon={PenLine} title="Type some JSON" body="The bytes appear here as you type, with a decode check." action={<ToolbarButton icon={FlaskConical} label="Load example JSON" variant="primary" onClick={() => setJson(ENCODE_EXAMPLE)} />} />
      ) : !encodedJson.ok ? (
        <p role="alert" className="rounded border border-rose-500/50 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">{encodedJson.error}</p>
      ) : (
        <Pane title="Encoded bytes" className="shrink-0" actions={<span>{encodedJson.bytes.length} byte(s) · {new TextEncoder().encode(JSON.stringify(JSON.parse(json))).length} as minified JSON · round-trip decode: ok</span>}>
          <HexView bytes={encodedJson.bytes} />
          <dl className="border-t border-slate-800 px-3 py-2 text-xs">
            <dt className="font-bold uppercase tracking-wider text-slate-300">Hex</dt>
            <dd className="mb-2 break-all text-slate-100">{encodedJson.hex}</dd>
            <dt className="font-bold uppercase tracking-wider text-slate-300">Base64</dt>
            <dd className="mb-2 break-all text-slate-100">{encodedJson.base64}</dd>
            {encodedJson.diag && (
              <>
                <dt className="font-bold uppercase tracking-wider text-slate-300">Diagnostic notation</dt>
                <dd className="whitespace-pre-wrap break-all text-indigo-300">{encodedJson.diag}</dd>
              </>
            )}
          </dl>
          <div className="flex flex-wrap items-center gap-2 border-t border-slate-800 px-3 py-2">
            <ToolbarButton icon={Download} label="Download .bin" variant="primary" onClick={() => downloadBlob(`payload.${outFormat}`, encodedJson.bytes, 'application/octet-stream')} />
            <ToolbarButton icon={Copy} label="Copy hex" onClick={() => copyText(encodedJson.hex)} />
            <ToolbarButton icon={Send} label="Decode this" onClick={() => sendToDecode(encodedJson.bytes)} />
          </div>
        </Pane>
      )}
    />
  );

  // ---------- framing view ----------
  const framingView = (
    <>
      <Pane title="Framing" className="shrink-0" actions={hasStream && <span>{framingInput.bytes.length} byte(s) · {framingInput.note}</span>}>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 px-3 py-1.5">
          <label className={LABEL}>
            Mode
            <select value={mode} onChange={(e) => setMode(e.target.value)} className={FIELD} aria-label="Framing mode">
              {FRAMING_OPTIONS.filter(([k]) => k !== 'none').map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </label>
          <label className={LABEL}>
            Direction
            <select value={direction} onChange={(e) => setDirection(e.target.value)} className={FIELD} aria-label="Direction">
              <option value="encode">Encode payload</option>
              <option value="decode">Split / decode stream</option>
            </select>
          </label>
          {COBS_MODES.has(mode) && direction === 'encode' && (
            <label className="flex items-center gap-1.5 text-xs text-slate-200">
              <input type="checkbox" checked={delim} onChange={(e) => setDelim(e.target.checked)} />
              append 0x00 frame delimiter
            </label>
          )}
        </div>
        <div className="border-t border-slate-800 px-3 py-1.5">
          <textarea
            value={stream}
            onChange={(e) => setStream(e.target.value)}
            spellCheck={false}
            rows={3}
            aria-label="Framing input"
            placeholder={direction === 'encode' ? 'Payload as hex or base64 (other text is taken as UTF-8)' : 'Stream as hex or base64 (may hold several frames)'}
            className={AREA}
          />
          {!framingInput.ok && <p role="alert" className="text-xs text-rose-300">{framingInput.error}</p>}
        </div>
      </Pane>
      {!hasStream && framingInput.ok && (
        <EmptyState icon={Scissors} title={direction === 'encode' ? 'Enter a payload to frame' : 'Enter a stream to split'} body="COBS, COBS/R, SLIP and HDLC-style byte stuffing, checked by decoding the result again." action={<ToolbarButton icon={FlaskConical} label="Load example bytes" variant="primary" onClick={() => { setStream(FRAMING_EXAMPLE); setDirection('encode'); }} />} />
      )}
      {framed && (
        <Pane title={`${FRAMINGS[mode].label} encoded`} className="shrink-0" actions={<span>{framed.bytes.length} byte(s) · round-trip through the decoder: {framed.same ? 'ok' : 'MISMATCH'}</span>}>
          <HexView bytes={framed.bytes} />
          <p className="break-all border-t border-slate-800 px-3 py-1.5 text-xs text-slate-100"><span className="text-slate-300">hex </span>{toHex(framed.bytes)}</p>
          <p className="break-all px-3 pb-1.5 text-xs text-slate-100"><span className="text-slate-300">base64 </span>{toBase64(framed.bytes)}</p>
          <div className="flex flex-wrap items-center gap-2 border-t border-slate-800 px-3 py-2">
            <ToolbarButton icon={Download} label="Download .bin" variant="primary" onClick={() => downloadBlob(`frame-${mode}.bin`, framed.bytes, 'application/octet-stream')} />
            <ToolbarButton icon={Copy} label="Copy hex" onClick={() => copyText(toHex(framed.bytes))} />
          </div>
        </Pane>
      )}
      {splitResult && (
        <Pane title={`${FRAMINGS[mode].label} frames`} className="shrink-0" actions={<span>{splitResult.length} found</span>}>
          <FrameTable
            frames={splitResult}
            action={(f) => f.payload?.length > 0 && <ToolbarButton icon={Send} label="Decode payload" onClick={() => sendToDecode(f.payload)} />}
          />
        </Pane>
      )}
    </>
  );

  return (
    <ProductShell
      title="Binary Payload Decoder"
      subtitle="Offline, schema-less protobuf, CBOR, MessagePack and BSON inspector"
      icon={Binary}
      accent="indigo"
      surface="paper"
      brand="WIRE-DECODE"
      status={status}
      toolbar={toolbar}
      footer={footer}
    >
      {sample && <DemoBanner className="shrink-0">Made-up example input built into this tool. It was not captured from any device.</DemoBanner>}
      {tab === 'decode' ? decodeView : tab === 'encode' ? encodeView : framingView}
    </ProductShell>
  );
}
