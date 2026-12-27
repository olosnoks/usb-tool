import React, { useMemo, useState } from 'react';
import { ArrowUpFromLine, Check, Copy, Download, FileCode, FileInput, Radio, Sparkles, X } from 'lucide-react';
import CodeMirror from '@uiw/react-codemirror';
import { json } from '@codemirror/lang-json';
import { EditorView } from '@codemirror/view';
import { Dish } from '../../../utils/cyberchef/index.js';
import CyberChefCharts from '../../workbenches/CyberChefCharts.jsx';
import CyberChefHexEditor from '../../workbenches/CyberChefHexEditor.jsx';
import CyberChefStructuredView from '../../workbenches/CyberChefStructuredView.jsx';

export const OUTPUT_VIEWS = [
  ['text', 'Text'], ['hex', 'Hex'], ['base64', 'Base64'], ['hexdump', 'Hexdump'], ['hexeditor', 'Hex Editor'],
  ['charts', 'Charts'], ['tree', 'JSON Tree'], ['table', 'Table'], ['jwt', 'JWT']
];
const HEX_PREVIEW_BYTES = 64 * 1024;
const MATRIX = '[&_.cm-content]:text-emerald-300';

const looksJson = (s) => {
  const t = (s || '').trim();
  return (t.startsWith('{') && t.endsWith('}')) || (t.startsWith('[') && t.endsWith(']'));
};

function Editor({ value, readOnly, onChange, skin, label, placeholder, wrap = true }) {
  const extensions = useMemo(
    () => [...(wrap ? [EditorView.lineWrapping] : []), EditorView.contentAttributes.of({ 'aria-label': label }), ...(looksJson(value) && value.length < 500000 ? [json()] : [])],
    [value, label, wrap]
  );
  return (
    <CodeMirror
      value={value}
      height="100%"
      theme={skin === 'light' ? 'light' : 'dark'}
      extensions={extensions}
      readOnly={readOnly}
      editable={!readOnly}
      onChange={onChange}
      placeholder={placeholder}
      basicSetup={{ lineNumbers: true, foldGutter: false, highlightActiveLine: false }}
      className={`h-full min-h-0 overflow-hidden text-xs ${skin === 'matrix' ? MATRIX : ''}`}
    />
  );
}

function Stats({ info }) {
  return (
    <dl className="flex flex-wrap items-center gap-x-3 gap-y-0.5 border-t border-slate-800 bg-slate-950 px-2 py-1 text-xs tabular-nums">
      {[['Bytes', info.bytes.toLocaleString('en-US')], ['Lines', info.lines.toLocaleString('en-US')], ['Encoding', info.encoding], ['EOL', info.eol]].map(([k, v]) => (
        <div key={k} className="flex gap-1">
          <dt className="text-slate-300">{k}</dt>
          <dd className="font-bold text-slate-100">{v}</dd>
        </div>
      ))}
    </dl>
  );
}

const small =
  'inline-flex items-center gap-1 rounded px-1.5 py-1 text-xs text-slate-200 hover:bg-slate-800 hover:text-amber-200 disabled:pointer-events-none disabled:opacity-40';
const chip = (on) =>
  `whitespace-nowrap rounded px-1.5 py-0.5 text-xs ${on ? 'bg-amber-500/20 font-bold text-amber-300' : 'text-slate-300 hover:text-slate-50'}`;

export function CyberChefInput({
  tab, bytes, info, skin, initialView = 'text', piping, hasSuggestion,
  onText, onEol, onClearFile, onUpload, onFile, onPipe, onMagic
}) {
  const [picked, setView] = useState(null);
  const view = picked || (tab.fileMeta ? 'hex' : initialView);
  const [dragging, setDragging] = useState(false);
  const hex = useMemo(
    () => (view === 'hex' ? new Dish(bytes.subarray(0, HEX_PREVIEW_BYTES), 'ArrayBuffer').toHexdump() : ''),
    [view, bytes]
  );
  return (
    <div
      onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
      onDragLeave={() => setDragging(false)}
      onDropCapture={(e) => {
        const file = e.dataTransfer?.files?.[0];
        setDragging(false);
        if (!file) return;
        e.preventDefault();
        e.stopPropagation();
        onFile(file);
      }}
      className={`flex h-72 min-h-0 shrink-0 flex-col @md:h-auto @md:flex-1 ${dragging ? 'bg-amber-500/10' : ''}`}
    >
      <div className="flex shrink-0 flex-wrap items-center gap-x-2 gap-y-1 border-b border-slate-800 bg-slate-900/70 px-2 py-1">
        <h3 className="text-xs font-bold uppercase tracking-wider text-slate-100">Input</h3>
        {tab.fileMeta && (
          <span className="flex items-center gap-1 rounded bg-amber-500/15 px-1.5 text-xs text-amber-200">
            <span className="max-w-[10rem] truncate">{tab.fileMeta.name}</span>
            <button type="button" onClick={onClearFile} aria-label="Remove file"><X className="h-3 w-3" /></button>
          </span>
        )}
        <span className="flex" role="group" aria-label="Input view">
          <button type="button" className={chip(view === 'text')} aria-pressed={view === 'text'} onClick={() => setView('text')}>Text</button>
          <button type="button" className={chip(view === 'hex')} aria-pressed={view === 'hex'} onClick={() => setView('hex')}>Hex</button>
        </span>
        <label className="flex items-center gap-1 text-xs text-slate-300" title="Line ending used when baking typed text">
          EOL
          <select
            value={tab.eol || 'LF'}
            onChange={(e) => onEol(e.target.value)}
            disabled={!!tab.inputBuffer}
            aria-label="Input line ending"
            className="rounded border border-slate-700 bg-slate-950 text-xs text-slate-100 disabled:opacity-40"
          >
            <option>LF</option><option>CRLF</option><option>CR</option>
          </select>
        </label>
        <span className="ml-auto flex">
          <button type="button" className={small} onClick={onUpload} title="Open a file as input"><FileInput className="h-3.5 w-3.5" />Open file</button>
          <button type="button" className={small} onClick={onPipe} title="Feed input from the serial port or a mock stream">
            <Radio className={`h-3.5 w-3.5 ${piping ? 'text-amber-300' : ''}`} />{piping ? 'Piping' : 'Pipe'}
          </button>
          <button type="button" className={small} onClick={onMagic} title="Entropy and suggested decoders">
            <Sparkles className="h-3.5 w-3.5" />Magic
            {hasSuggestion && <span aria-label="suggestion available" className="h-1.5 w-1.5 rounded-full bg-emerald-400" />}
          </button>
        </span>
      </div>
      <div className="min-h-0 flex-1">
        {view === 'hex' ? (
          <pre className="h-full overflow-auto p-2 text-xs leading-5 text-slate-200">
            {hex || 'No input bytes.'}
            {bytes.length > HEX_PREVIEW_BYTES && `\n... first 64 KiB of ${bytes.length.toLocaleString('en-US')} bytes shown`}
          </pre>
        ) : (
          <Editor value={tab.inputText} onChange={onText} skin={skin} label="Input text" placeholder="Paste or type input, drop a file here, or use Load example." />
        )}
      </div>
      <Stats info={info} />
    </div>
  );
}

export function CyberChefOutput({
  tab, bytes, info, display, isBaking, skin, onView, onUseAsInput, onCopy, copied, onDownload, onHtml, onApplyBytes
}) {
  const view = tab.outputFormat;
  return (
    <div className={`flex h-80 min-h-0 shrink-0 flex-col border-t-2 border-slate-800 @md:h-auto ${
      view === 'charts' || view === 'hexeditor' ? '@md:flex-[4]' : '@md:flex-[1.25]'
    }`}>
      <div className="flex shrink-0 flex-wrap items-center gap-x-2 gap-y-1 border-b border-slate-800 bg-slate-900/70 px-2 py-1">
        <h3 className="text-xs font-bold uppercase tracking-wider text-emerald-300">Output</h3>
        {isBaking && <span className="text-xs text-amber-300">baking...</span>}
        <span className="ml-auto flex flex-wrap">
          <button type="button" className={small} onClick={onUseAsInput} disabled={!bytes.length} title="Replace the input with this output">
            <ArrowUpFromLine className="h-3.5 w-3.5" />Use Output as Input
          </button>
          <button type="button" className={small} onClick={onCopy} disabled={!display} title="Copy output">
            {copied ? <Check className="h-3.5 w-3.5 text-emerald-300" /> : <Copy className="h-3.5 w-3.5" />}{copied ? 'Copied' : 'Copy'}
          </button>
          <button type="button" className={small} onClick={onDownload} disabled={!display} title="Download output"><Download className="h-3.5 w-3.5" />Download</button>
          <button type="button" className={small} onClick={onHtml} disabled={!display && !tab.inputText} title="Download a standalone offline HTML report"><FileCode className="h-3.5 w-3.5" />HTML</button>
        </span>
        <div className="flex w-full min-w-0 gap-0.5 overflow-x-auto" role="group" aria-label="Output view">
          {OUTPUT_VIEWS.map(([id, label]) => (
            <button key={id} type="button" className={chip(view === id)} aria-pressed={view === id} onClick={() => onView(id)}>{label}</button>
          ))}
        </div>
      </div>
      {info.encoding === 'Binary' && view === 'text' && (
        <p className="shrink-0 border-b border-slate-800 bg-amber-500/10 px-2 py-1 text-xs text-amber-200">
          Binary output: use Hex or Hexdump to read it. Download and Use Output as Input keep the exact bytes.
        </p>
      )}
      <div className="min-h-0 flex-1 overflow-auto">
        {tab.errorMsg ? (
          <p role="alert" className="m-2 break-words rounded border border-rose-500/40 bg-rose-500/10 p-2 text-xs text-rose-300">{tab.errorMsg}</p>
        ) : view === 'charts' ? (
          <CyberChefCharts data={bytes} />
        ) : view === 'hexeditor' ? (
          <CyberChefHexEditor data={bytes} onApplyToInput={onApplyBytes} />
        ) : view === 'tree' || view === 'table' || view === 'jwt' ? (
          <CyberChefStructuredView mode={view} data={tab.outputText} />
        ) : (
          <Editor value={display || ''} wrap={view !== 'hexdump'} readOnly skin={skin} label="Output text" placeholder="The result of the recipe appears here." />
        )}
      </div>
      <Stats info={info} />
    </div>
  );
}
