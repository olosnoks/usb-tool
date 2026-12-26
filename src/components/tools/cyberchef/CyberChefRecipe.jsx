import React from 'react';
import { DndContext, closestCenter, KeyboardSensor, PointerSensor, useSensor, useSensors } from '@dnd-kit/core';
import { SortableContext, arrayMove, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import {
  Bookmark, CheckCircle2, ClipboardCopy, Download, GripVertical, Link2, Power, RotateCcw, Share2, Trash2, Upload, X
} from 'lucide-react';
import { registry } from '../../../utils/cyberchef/index.js';

const SNIPPETS = [
  ['Reverse', "return input.split('').reverse().join('');"],
  ['Upper', 'return input.toUpperCase();'],
  ['Filter', "return input.split('\\n').filter(Boolean).join('\\n');"]
];
const field =
  'rounded border border-slate-700 bg-slate-950 px-1.5 py-0.5 text-xs text-slate-100 focus:border-amber-400 focus:outline-none';

function ArgField({ arg, value, onChange }) {
  const label = arg.label || arg.name;
  const current = value ?? arg.default ?? '';
  if (arg.name === 'code' || arg.type === 'textarea' || (arg.type === 'text' && String(current).length > 40)) {
    return (
      <div className="space-y-1">
        <div className="flex items-center justify-between gap-2 text-xs text-slate-300">
          <span>{label}</span>
          {arg.name === 'code' && (
            <span className="flex gap-1">
              {SNIPPETS.map(([name, code]) => (
                <button key={name} type="button" onClick={() => onChange(code)} className="rounded border border-slate-700 px-1 text-slate-200 hover:border-amber-400">
                  {name}
                </button>
              ))}
            </span>
          )}
        </div>
        <textarea rows={3} aria-label={label} value={current} onChange={(e) => onChange(e.target.value)} spellCheck={false} className={`w-full ${field}`} />
      </div>
    );
  }
  return (
    <label className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)] items-center gap-2 text-xs text-slate-300">
      <span className="truncate" title={label}>{label}</span>
      {arg.type === 'select' ? (
        <select value={current} onChange={(e) => onChange(e.target.value)} className={`w-full ${field}`}>
          {arg.options?.map((opt) => (
            <option key={opt} value={opt}>{opt}</option>
          ))}
        </select>
      ) : arg.type === 'boolean' ? (
        <input type="checkbox" checked={current === true || current === 'true'} onChange={(e) => onChange(e.target.checked)} className="justify-self-start accent-amber-400" />
      ) : (
        <input type={arg.type === 'number' ? 'number' : 'text'} value={current} onChange={(e) => onChange(e.target.value)} spellCheck={false} className={`w-full ${field}`} />
      )}
    </label>
  );
}

function Step({ step, index, paused, error, onRemove, onUpdateArg, onToggle }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: step.uniqueId });
  const op = registry.get(step.op || step.name || step.id);
  const style = { transform: CSS.Transform.toString(transform), transition, opacity: isDragging ? 0.4 : 1 };
  const edge = error
    ? 'border-l-rose-500 bg-rose-500/10'
    : paused
      ? 'border-l-amber-400 bg-amber-500/10'
      : step.disabled
        ? 'border-l-slate-700'
        : 'border-l-emerald-500/70';
  return (
    <li ref={setNodeRef} style={style} data-step={index + 1} data-step-error={error ? true : undefined} className={`border-b border-l-2 border-b-slate-800 ${edge}`}>
      <div className="flex items-center gap-1.5 py-1 pl-1 pr-1.5">
        <button type="button" {...attributes} {...listeners} title="Drag to reorder" className="cursor-grab p-0.5 text-slate-400 hover:text-amber-300">
          <GripVertical className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          onClick={() => onToggle(index, 'breakpoint')}
          aria-pressed={!!step.breakpoint}
          title={step.breakpoint ? 'Remove breakpoint' : 'Set breakpoint (pause before this step)'}
          className={`h-3 w-3 shrink-0 rounded-full border ${step.breakpoint ? 'border-rose-300 bg-rose-500' : 'border-slate-500 hover:border-rose-400'}`}
        />
        <span className="w-4 shrink-0 text-right text-xs tabular-nums text-slate-300">{index + 1}</span>
        <span className={`min-w-0 flex-1 truncate text-xs font-bold ${step.disabled ? 'text-slate-400 line-through' : 'text-slate-100'}`} title={op?.description}>
          {op?.name || step.op}
        </span>
        {paused && <span className="text-[10px] font-bold text-amber-300">PAUSED</span>}
        <button
          type="button"
          onClick={() => onToggle(index, 'disabled')}
          aria-pressed={!step.disabled}
          title={step.disabled ? 'Enable step' : 'Disable step (skipped when baking)'}
          className={`p-0.5 ${step.disabled ? 'text-slate-400' : 'text-emerald-300'}`}
        >
          <Power className="h-3.5 w-3.5" />
        </button>
        <button type="button" onClick={() => onRemove(index)} title="Remove step" className="p-0.5 text-slate-400 hover:text-rose-300">
          <X className="h-3.5 w-3.5" />
        </button>
      </div>
      {op?.args?.length > 0 && (!step.disabled || op.id === 'custom_script') && (
        <div className="space-y-1 pb-1.5 pl-8 pr-2">
          {op.args.map((arg) => (
            <ArgField key={arg.name} arg={arg} value={step.args?.[arg.name]} onChange={(v) => onUpdateArg(index, arg.name, v)} />
          ))}
        </div>
      )}
      {!op && <p className="pb-1.5 pl-8 pr-2 text-xs text-rose-300">This operation is not available in this tool.</p>}
      {error && <p role="alert" className="break-words pb-1.5 pl-8 pr-2 text-xs text-rose-300">{error}</p>}
    </li>
  );
}

function Action({ icon: Icon, label, ...props }) {
  return (
    <button
      type="button"
      className="inline-flex items-center gap-1 rounded px-1.5 py-1 text-xs text-slate-200 hover:bg-slate-800 hover:text-amber-200 disabled:pointer-events-none disabled:opacity-40"
      {...props}
    >
      <Icon className="h-3.5 w-3.5" />
      {label}
    </button>
  );
}

/** The recipe column: its file actions and the ordered steps. */
export default function CyberChefRecipe({
  steps, pausedIndex, errorIndex, errorMsg, canUndo, notice,
  onReorder, onRemove, onUpdateArg, onToggle, onUndo, onClear, onPresets, onTest,
  onSave, onLoad, onCopyJson, onCopyCc, onImportCc, onShare
}) {
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );
  const onDragEnd = ({ active, over }) => {
    if (!over || active.id === over.id) return;
    const from = steps.findIndex((s) => s.uniqueId === active.id);
    const to = steps.findIndex((s) => s.uniqueId === over.id);
    if (from !== -1 && to !== -1) onReorder(arrayMove(steps, from, to));
  };
  const empty = steps.length === 0;

  return (
    <section aria-label="Recipe" className="flex max-h-96 min-h-0 min-w-0 shrink-0 flex-col @md:max-h-none @md:w-72">
      <div className="shrink-0 border-b border-slate-800 bg-slate-900/70 px-2 py-1">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-100">Recipe ({steps.length})</h3>
          <div className="flex">
            <Action icon={RotateCcw} label="Undo" onClick={onUndo} disabled={!canUndo} title="Undo last recipe change (Ctrl+Z)" />
            <Action icon={Trash2} label="Clear" onClick={onClear} disabled={empty} title="Clear all operations" />
          </div>
        </div>
        <div className="flex flex-wrap">
          <Action icon={Bookmark} label="Presets" onClick={onPresets} title="Built-in and saved recipes" />
          <Action icon={Download} label="Save" onClick={onSave} disabled={empty} title="Save recipe as a JSON file (Ctrl+S)" />
          <Action icon={Upload} label="Load" onClick={onLoad} title="Load a recipe JSON file" />
          <Action icon={ClipboardCopy} label="JSON" onClick={onCopyJson} disabled={empty} title="Copy recipe JSON to the clipboard" />
          <Action icon={Share2} label="CyberChef" onClick={onCopyCc} disabled={empty} title="Copy as a CyberChef recipe string. Operations CyberChef lacks are skipped." />
          <Action icon={Upload} label="Import CC" onClick={onImportCc} title="Import a recipe string or link from CyberChef" />
          <Action icon={Link2} label="Link" onClick={onShare} title="Copy a link holding this recipe and input" />
          <Action icon={CheckCircle2} label="Test" onClick={onTest} disabled={empty} title="Run test cases against this recipe" />
        </div>
        {notice && <p role="status" className="py-0.5 text-xs text-amber-200">{notice}</p>}
      </div>

      {empty ? (
        <div data-empty-state className="flex flex-1 flex-col items-center justify-center gap-2 px-4 py-8 text-center">
          <p className="font-display text-lg font-bold text-slate-100">No recipe yet</p>
          <p className="text-xs leading-relaxed text-slate-300">
            Click operations in the left rail to add steps. They run from top to bottom. An empty recipe passes the input through unchanged.
          </p>
        </div>
      ) : (
        <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
          <SortableContext items={steps.map((s) => s.uniqueId)} strategy={verticalListSortingStrategy}>
            <ol className="min-h-0 flex-1 overflow-y-auto">
              {steps.map((step, index) => (
                <Step
                  key={step.uniqueId}
                  step={step}
                  index={index}
                  paused={pausedIndex === index}
                  error={errorIndex === index ? errorMsg : null}
                  onRemove={onRemove}
                  onUpdateArg={onUpdateArg}
                  onToggle={onToggle}
                />
              ))}
            </ol>
          </SortableContext>
        </DndContext>
      )}
    </section>
  );
}
