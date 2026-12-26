import React, { useState, useEffect, useMemo } from 'react';
import { 
  Download, 
  ExternalLink, 
  Info, 
  Github
} from 'lucide-react';

/**
 * Interactive card for any grouped firmware project suite.
 * Features:
 * - Board / Hardware Target dropdown
 * - Firmware Version / Flavor dropdown
 * - Auto-adapting chip filter selection
 * - Live dynamic description, tags, features, and baud rate
 */
export default function FirmwareGroupCard({ 
  group, 
  onSelectFirmwareForFlashing, 
  onInspect,
  currentChipFilter = 'ALL'
}) {
  const boards = group.boards || [];
  
  // Track selected board ID / index
  const [selectedBoardIndex, setSelectedBoardIndex] = useState(0);

  // Auto-adapt selected board if user changes chip filter
  useEffect(() => {
    if (currentChipFilter !== 'ALL' && boards.length > 1) {
      const matchingIdx = boards.findIndex(b => 
        b.device?.toUpperCase().includes(currentChipFilter.toUpperCase()) ||
        (currentChipFilter === 'ESP32' && b.device?.toUpperCase() === 'ESP32')
      );
      if (matchingIdx !== -1) {
        setSelectedBoardIndex(matchingIdx);
      }
    }
  }, [currentChipFilter, boards]);

  const currentBoard = boards[selectedBoardIndex] || boards[0];

  // Resolve available versions for the current board
  const availableVersions = useMemo(() => {
    if (!currentBoard) return [];
    if (Array.isArray(currentBoard.availableVersions) && currentBoard.availableVersions.length > 0) {
      return currentBoard.availableVersions;
    }
    return [{
      name: currentBoard.version || 'Latest',
      version: currentBoard.version || 'Latest',
      downloadUrl: currentBoard.downloadUrl,
      files: currentBoard.files,
      description: currentBoard.description,
      features: currentBoard.features,
      isMergedBinary: currentBoard.isMergedBinary,
      flashConfig: currentBoard.flashConfig
    }];
  }, [currentBoard]);

  // Track selected version index
  const [selectedVersionIndex, setSelectedVersionIndex] = useState(0);

  // Reset version index if board changes
  useEffect(() => {
    setSelectedVersionIndex(0);
  }, [selectedBoardIndex]);

  const currentVersion = availableVersions[selectedVersionIndex] || availableVersions[0];

  if (!currentBoard) return null;

  // Build the effective active firmware object
  const activeFirmware = {
    ...currentBoard,
    ...currentVersion,
    name: boards.length > 1 
      ? `${currentBoard.name}` 
      : currentBoard.name,
    version: currentVersion?.version || currentBoard.version,
    description: currentVersion?.description || currentBoard.description,
    features: (currentVersion?.features && currentVersion.features.length > 0) 
      ? currentVersion.features 
      : currentBoard.features,
    downloadUrl: currentVersion?.downloadUrl || currentBoard.downloadUrl,
    files: currentVersion?.files || currentBoard.files,
    isMergedBinary: currentVersion?.isMergedBinary !== undefined 
      ? currentVersion.isMergedBinary 
      : currentBoard.isMergedBinary,
    flashConfig: currentVersion?.flashConfig || currentBoard.flashConfig
  };

  const baudRate = activeFirmware.flashConfig?.baudRate || 921600;

  const select = 'w-full min-w-[9rem] rounded border border-slate-700 bg-slate-950 px-1.5 py-1 text-xs text-slate-100 focus:border-orange-400 focus:outline-none';
  const repo = activeFirmware.repoUrl || group.repoUrl;
  const site = activeFirmware.websiteUrl || group.websiteUrl;
  const versionSelect = (className) => (
    <select aria-label={`${group.familyName} version`} value={selectedVersionIndex} onChange={(e) => setSelectedVersionIndex(Number(e.target.value))} className={`${select} ${className}`}>
      {availableVersions.map((v, idx) => (
        <option key={(v.name || v.version) + idx} value={idx}>{v.name || v.version || 'Latest'} {v.size ? `(${v.size})` : ''}</option>
      ))}
    </select>
  );

  return (
    <tr className="border-b border-slate-800 align-top even:bg-slate-900/50">
      <td className="max-w-[20rem] px-2 py-1">
        <div className="flex items-center gap-2">
          <span className="font-bold text-slate-100">{group.familyName}</span>
          {repo && <a href={repo} target="_blank" rel="noopener noreferrer" title="Official GitHub Repository" aria-label="Repository" className="text-slate-400 hover:text-orange-300"><Github className="h-3.5 w-3.5" /></a>}
          {site && <a href={site} target="_blank" rel="noopener noreferrer" title="Official Documentation & Project Page" aria-label="Project page" className="text-slate-400 hover:text-orange-300"><ExternalLink className="h-3.5 w-3.5" /></a>}
        </div>
        <p className="line-clamp-1 text-slate-300" title={activeFirmware.description}>{activeFirmware.description}</p>
      </td>
      <td className="px-2 py-1">
        <select aria-label={`${group.familyName} board`} value={selectedBoardIndex} onChange={(e) => setSelectedBoardIndex(Number(e.target.value))} className={select}>
          {boards.map((b, idx) => <option key={b.name + idx} value={idx}>{b.name} ({b.device || 'ESP32'})</option>)}
        </select>
        <div className="text-slate-400">{activeFirmware.device || 'ESP32'}{activeFirmware.isMergedBinary ? ' · merged 0x0' : ''} · {baudRate} baud</div>
        {versionSelect('@md:hidden')}
      </td>
      <td className="hidden px-2 py-1 @md:table-cell">{versionSelect('')}</td>
      <td className="whitespace-nowrap px-2 py-1 text-right">
        <button type="button" onClick={() => onInspect && onInspect(activeFirmware)} title="Inspect" aria-label={`Inspect ${group.familyName}`} className="mr-1 rounded border border-slate-700 p-1.5 text-slate-300 hover:text-slate-50">
          <Info className="h-3.5 w-3.5" />
        </button>
        <button type="button" onClick={() => onSelectFirmwareForFlashing && onSelectFirmwareForFlashing(activeFirmware)} className="inline-flex items-center gap-1 rounded border border-orange-500/50 bg-orange-500/10 px-2 py-1 font-bold text-orange-200 hover:bg-orange-500/25">
          <Download className="h-3.5 w-3.5" /> Load
        </button>
      </td>
    </tr>
  );
}
