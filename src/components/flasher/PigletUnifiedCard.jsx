import React, { useState, useEffect, useMemo } from 'react';
import { 
  Download, 
  ExternalLink, 
  Info, 
  ChevronDown,
  AlertCircle,
  Github
} from 'lucide-react';
import { PIGLET_BOARDS } from '../../services/firmwareCatalogService';

export default function PigletUnifiedCard({ 
  onSelectFirmwareForFlashing, 
  onInspect,
  currentChipFilter = 'ALL'
}) {
  // Selected Board from PIGLET_BOARDS
  const [selectedBoardId, setSelectedBoardId] = useState('freenove-s3-cyd');
  
  // 'skon' or 'ham'
  const [sourceType, setSourceType] = useState('skon');

  // Auto-adapt selected board if currentChipFilter changes to a specific chip
  useEffect(() => {
    if (currentChipFilter !== 'ALL') {
      const match = PIGLET_BOARDS.find(b => b.device?.toUpperCase() === currentChipFilter.toUpperCase());
      if (match) {
        setSelectedBoardId(match.id);
      }
    }
  }, [currentChipFilter]);

  const currentBoard = useMemo(() => {
    return PIGLET_BOARDS.find(b => b.id === selectedBoardId) || PIGLET_BOARDS[0];
  }, [selectedBoardId]);

  // Check what firmware sources exist for the current board
  const hasSkon = Boolean(currentBoard.builds.skon && currentBoard.builds.skon.length > 0);
  const hasHam = Boolean(currentBoard.builds.ham && currentBoard.builds.ham.length > 0);

  // If the active source is not available on this board, auto-switch to the available one
  useEffect(() => {
    if (sourceType === 'skon' && !hasSkon && hasHam) {
      setSourceType('ham');
    } else if (sourceType === 'ham' && !hasHam && hasSkon) {
      setSourceType('skon');
    }
  }, [currentBoard, sourceType, hasSkon, hasHam]);

  // Available builds strictly for this board and active source
  const availableBuilds = useMemo(() => {
    return currentBoard.builds[sourceType] || currentBoard.builds.skon || currentBoard.builds.ham || [];
  }, [currentBoard, sourceType]);

  // Selected build index within this board
  const [selectedBuildIndex, setSelectedBuildIndex] = useState(0);

  // Track whether hardware flashing note is expanded
  const [isNoteExpanded, setIsNoteExpanded] = useState(false);

  // Reset build index and note dropdown when board or source changes
  useEffect(() => {
    setSelectedBuildIndex(0);
    setIsNoteExpanded(false);
  }, [selectedBoardId, sourceType]);

  const selectedBuild = availableBuilds[selectedBuildIndex] || availableBuilds[0];

  if (!currentBoard || !selectedBuild) return null;

  // Active firmware ready for flashing or inspecting
  const activeFirmware = {
    ...currentBoard,
    ...selectedBuild,
    name: selectedBuild.name,
    device: currentBoard.device,
    type: 'piglet',
    source: sourceType,
    version: selectedBuild.version,
    description: selectedBuild.description || currentBoard.description,
    note: currentBoard.note,
    features: currentBoard.features,
    downloadUrl: selectedBuild.downloadUrl,
    files: selectedBuild.files,
    isMergedBinary: selectedBuild.isMergedBinary,
    flashConfig: selectedBuild.flashConfig || currentBoard.flashConfig,
    websiteUrl: selectedBuild.websiteUrl,
    repoUrl: selectedBuild.repoUrl
  };

  const baudRate = activeFirmware.flashConfig?.baudRate || 921600;

  const select = 'w-full rounded border border-slate-700 bg-slate-950 px-2 py-1 text-xs text-slate-100 focus:border-pink-400 focus:outline-none';
  const sourceButton = (id, label, tag, available, title) => (
    <button
      type="button"
      disabled={!available}
      aria-pressed={sourceType === id}
      onClick={() => available && setSourceType(id)}
      title={title}
      className={`flex-1 whitespace-nowrap rounded px-2 py-1 text-xs font-bold ${
        !available ? 'cursor-not-allowed text-slate-400 opacity-40'
          : sourceType === id ? 'border border-pink-500/60 bg-pink-500/25 text-pink-200' : 'border border-slate-700 text-slate-300 hover:text-slate-50'
      }`}
    >
      {label} {available && <span className="font-normal">{tag}</span>}
    </button>
  );

  return (
    <section data-testid="piglet-suite" className="space-y-2 rounded-md border border-pink-500/40 border-l-4 bg-slate-950/90 p-3 text-xs">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <span className="text-lg" aria-hidden="true">🐽</span>
        <h4 className="text-sm font-bold uppercase tracking-wider text-slate-50">Piglet Wardriver Suite</h4>
        <span className="text-slate-300">{currentBoard.device} · {currentBoard.flashSize} · {activeFirmware.version} · merged 0x0 · {baudRate} baud</span>
        <span className="ml-auto flex items-center gap-2">
          {activeFirmware.repoUrl && (
            <a href={activeFirmware.repoUrl} target="_blank" rel="noopener noreferrer" className="text-slate-300 hover:text-pink-300" aria-label="Repository" title={`GitHub Source (${sourceType === 'skon' ? 'olosnoks/piglet' : 'Hamspiced/piglet'})`}>
              <Github className="h-4 w-4" />
            </a>
          )}
          {activeFirmware.websiteUrl && (
            <a href={activeFirmware.websiteUrl} target="_blank" rel="noopener noreferrer" className="text-slate-300 hover:text-pink-300" aria-label="Documentation" title="Documentation & USB Tool">
              <ExternalLink className="h-4 w-4" />
            </a>
          )}
        </span>
      </div>

      <div className="grid grid-cols-1 gap-2 @md:grid-cols-3">
        <div className="flex items-end gap-1">
          {sourceButton('skon', "skon's fork", 'main+fe55704', hasSkon, !hasSkon ? 'This board only tracks upstream official releases' : "skon's customized fork")}
          {sourceButton('ham', "Ham's official", 'v2.7', hasHam, !hasHam ? 'This board is exclusive to skon’s fork' : 'Hamspiced official v2.7 release')}
        </div>
        <label className="block">
          <span className="font-bold uppercase text-slate-300">Target hardware / board</span>
          <select value={selectedBoardId} onChange={(e) => setSelectedBoardId(e.target.value)} className={select}>
            {PIGLET_BOARDS.map((b) => <option key={b.id} value={b.id}>{b.boardName} ({b.device})</option>)}
          </select>
        </label>
        <label className="block">
          <span className="font-bold uppercase text-slate-300">Firmware build</span>
          <select value={selectedBuildIndex} onChange={(e) => setSelectedBuildIndex(Number(e.target.value))} title={selectedBuild.fileName} className={select}>
            {availableBuilds.map((build, idx) => <option key={build.id || idx} value={idx}>{build.fwName} [{build.version}]</option>)}
          </select>
        </label>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <p className="min-w-[14rem] flex-1 text-slate-300">{currentBoard.description}</p>
        {currentBoard.note && (
          <button type="button" aria-expanded={isNoteExpanded} onClick={() => setIsNoteExpanded(!isNoteExpanded)} className="inline-flex items-center gap-1 rounded border border-amber-500/40 bg-amber-500/10 px-2 py-1 font-bold text-amber-200">
            <AlertCircle className="h-3.5 w-3.5" /> Hardware note
            <ChevronDown className={`h-3.5 w-3.5 ${isNoteExpanded ? 'rotate-180' : ''}`} />
          </button>
        )}
        <button type="button" onClick={() => onInspect && onInspect(activeFirmware)} className="inline-flex items-center gap-1 rounded border border-slate-700 px-2 py-1 text-slate-200 hover:text-pink-300">
          <Info className="h-3.5 w-3.5" /> Inspect
        </button>
        <button type="button" onClick={() => onSelectFirmwareForFlashing && onSelectFirmwareForFlashing(activeFirmware)} className="inline-flex items-center gap-1.5 rounded bg-pink-400 px-3 py-1 font-bold text-slate-950 hover:bg-pink-300">
          <Download className="h-3.5 w-3.5" /> Load Preset
        </button>
      </div>
      {isNoteExpanded && <p className="rounded border border-amber-500/30 bg-amber-500/10 p-2 leading-relaxed text-amber-200">{currentBoard.note}</p>}
    </section>
  );
}
