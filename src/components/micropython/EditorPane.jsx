import React, { useMemo } from 'react';
import CodeMirror from '@uiw/react-codemirror';
import { json } from '@codemirror/lang-json';
import { EditorView } from '@codemirror/view';
import { FileCode, Package, X } from 'lucide-react';
import { pythonHighlight } from '../../utils/micropythonHighlight';
import { baseName, fmtSize, hexDump } from '../../utils/micropythonSession';

const THEME = [
  'min-h-0 flex-1 overflow-hidden text-xs text-slate-100',
  '[&_.cm-editor]:h-full [&_.cm-editor]:!bg-slate-950 [&_.cm-scroller]:!font-mono [&_.cm-scroller]:leading-5',
  '[&_.cm-gutters]:!border-slate-800 [&_.cm-gutters]:!bg-slate-900 [&_.cm-gutters]:!text-slate-400',
  '[&_.cm-activeLine]:!bg-slate-800/50 [&_.cm-activeLineGutter]:!bg-slate-800 [&_.cm-content]:!caret-pink-300',
  '[&_.cm-cursor]:!border-l-pink-300 [&_.cm-selectionBackground]:!bg-pink-500/30',
].join(' ');

export const PACKAGES_TAB = 'packages';

/** Tabbed editor. `tabs`: [{ path, content, saved, binary? }]; dirty when saved !== content. */
export default function EditorPane({ tabs, active, onActivate, onClose, onChange, empty, packages }) {
  const tab = tabs.find((t) => t.path === active);
  const extensions = useMemo(() => {
    const path = tab?.path || '';
    const lang = /\.py$/i.test(path) ? [pythonHighlight] : /\.json$/i.test(path) ? [json()] : [];
    return [EditorView.lineWrapping, ...lang];
  }, [tab?.path]);

  const tabClass = (on) => `flex shrink-0 items-center gap-1.5 border-r border-slate-800 border-t-2 px-2.5 py-1.5 text-xs ${on ? 'border-t-pink-400 bg-slate-950 text-slate-50' : 'border-t-transparent bg-slate-900 text-slate-300 hover:text-slate-50'}`;

  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col">
      <div role="tablist" className="flex shrink-0 overflow-x-auto border-b border-slate-800 bg-slate-900">
        {tabs.map((t) => {
          const dirty = !t.binary && t.saved !== t.content;
          return (
            <span key={t.path} className={tabClass(t.path === active)}>
              <button type="button" role="tab" aria-selected={t.path === active} title={t.path} onClick={() => onActivate(t.path)} className="flex items-center gap-1.5">
                <FileCode className="h-3.5 w-3.5 text-pink-300" />
                {baseName(t.path)}
                {dirty && <span aria-label="unsaved" className="h-2 w-2 rounded-full bg-amber-300" />}
              </button>
              <button type="button" aria-label={`Close ${baseName(t.path)}`} onClick={() => onClose(t.path)} className="rounded text-slate-400 hover:text-rose-300">
                <X className="h-3.5 w-3.5" />
              </button>
            </span>
          );
        })}
        <button type="button" role="tab" aria-selected={active === PACKAGES_TAB} onClick={() => onActivate(PACKAGES_TAB)} className={`ml-auto border-l ${tabClass(active === PACKAGES_TAB)}`}>
          <Package className="h-3.5 w-3.5 text-pink-300" /> Packages (mip)
        </button>
      </div>
      {active === PACKAGES_TAB ? packages : !tab ? empty : tab.binary ? (
        <div className="flex min-h-0 flex-1 flex-col bg-slate-950">
          <p className="border-b border-slate-800 px-3 py-1.5 text-xs text-amber-300">
            Binary file ({fmtSize(tab.binary.length)}): shown as hex and not editable. Download keeps every byte.
          </p>
          <pre className="min-h-0 flex-1 overflow-auto p-3 text-xs leading-5 text-slate-100">{hexDump(tab.binary)}</pre>
        </div>
      ) : (
        <CodeMirror
          key={tab.path}
          value={tab.content}
          height="100%"
          theme="none"
          className={THEME}
          extensions={extensions}
          onChange={(value) => onChange(tab.path, value)}
          aria-label={`Editor: ${tab.path}`}
          basicSetup={{ foldGutter: false, autocompletion: false, syntaxHighlighting: !/\.py$/i.test(tab.path) }}
        />
      )}
    </div>
  );
}
