import React, { useState, useEffect, useMemo } from 'react';
import { 
  Search, 
  Cpu, 
  Download, 
  ExternalLink, 
  Sparkles, 
  RefreshCw, 
  Layers, 
  CheckCircle2, 
  AlertCircle,
  HardDrive,
  Info,
  Radio,
  FileCode,
  Sliders,
  ChevronRight
} from 'lucide-react';
import { 
  fetchFirmwareCatalog, 
  getCachedCatalogSync, 
  downloadFirmwareBinary, 
  BUNDLED_FALLBACK_PRESETS,
  groupFirmwareCatalog 
} from '../../services/firmwareCatalogService';
import PigletUnifiedCard from './PigletUnifiedCard';
import FirmwareGroupCard from './FirmwareGroupCard';

export default function CloudFirmwareCatalog({ onSelectFirmwareForFlashing }) {
  const [catalog, setCatalog] = useState(() => getCachedCatalogSync() || BUNDLED_FALLBACK_PRESETS);
  const [isLoading, setIsLoading] = useState(false);
  const [hasLoadedRemote, setHasLoadedRemote] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedChip, setSelectedChip] = useState('ALL');
  const [selectedCategory, setSelectedCategory] = useState('ALL');
  const [selectedFirmware, setSelectedFirmware] = useState(null);
  const [downloadProgress, setDownloadProgress] = useState(null);

  const loadCatalog = async (force = false) => {
    setIsLoading(true);
    try {
      const res = await fetchFirmwareCatalog(force);
      if (res && res.options && res.options.length > 0) {
        setCatalog(res.options);
        setHasLoadedRemote(true);
      }
    } catch (e) {
      console.warn('Catalog load notice:', e);
    } finally {
      setIsLoading(false);
    }
  };

  // Automatically load the full catalog manifest on mount
  useEffect(() => {
    loadCatalog(false);
  }, []);

  // If user enters a search query and hasn't loaded remote catalog yet, trigger background load
  useEffect(() => {
    if (searchQuery.trim().length > 1 && !hasLoadedRemote && !isLoading) {
      loadCatalog(false);
    }
  }, [searchQuery, hasLoadedRemote, isLoading]);

  // Filter chips
  const CHIP_FILTERS = ['ALL', 'ESP32', 'ESP32-S3', 'ESP32-S2', 'ESP32-C3', 'ESP32-C5', 'ESP32-C6', 'ESP8266', 'BW16'];

  const CATEGORY_FILTERS = [
    { id: 'ALL', label: 'All Categories' },
    { id: 'piglet', label: 'Piglet Wardriver' },
    { id: 'evilportal', label: 'Evil Portal' },
    { id: 'marauder', label: 'Marauder' },
    { id: 'bruce', label: 'Bruce' },
    { id: 'minino', label: 'Minino IoT' },
    { id: 'rocketgod', label: 'RocketGod' },
    { id: 'iot', label: 'IoT / WLED' },
    { id: 'interpreter', label: 'MicroPython' },
  ];

  // Group flat firmware catalog into consolidated suites with board & version dropdowns
  const groupedSuites = useMemo(() => {
    return groupFirmwareCatalog(catalog);
  }, [catalog]);

  const filteredSuites = useMemo(() => {
    return groupedSuites.filter(suite => {
      const q = searchQuery.toLowerCase();

      if (suite.isPigletSuite) {
        const matchesSearch = !q || 
          q.includes('piglet') || 
          q.includes('skon') || 
          q.includes('ham') || 
          q.includes('wardrive') || 
          q.includes('cyd') || 
          q.includes('xiao');
        const matchesChip = selectedChip === 'ALL' || 
          ['ESP32', 'ESP32-S3', 'ESP32-C3', 'ESP32-C5', 'ESP32-C6'].includes(selectedChip);
        const matchesCategory = selectedCategory === 'ALL' || selectedCategory.toLowerCase() === 'piglet';
        return matchesSearch && matchesChip && matchesCategory;
      }

      const matchesSearch = !q || 
        suite.familyName?.toLowerCase().includes(q) ||
        suite.type?.toLowerCase().includes(q) ||
        suite.repoUrl?.toLowerCase().includes(q) ||
        suite.boards?.some(b => 
          b.name?.toLowerCase().includes(q) ||
          b.description?.toLowerCase().includes(q) ||
          b.device?.toLowerCase().includes(q) ||
          b.repoUrl?.toLowerCase().includes(q)
        );

      const matchesChip = selectedChip === 'ALL' ||
        suite.boards?.some(b => 
          b.device?.toUpperCase().includes(selectedChip) ||
          (selectedChip === 'ESP32' && b.device?.toUpperCase() === 'ESP32')
        );

      const isRocketGod = suite.repoUrl?.toLowerCase().includes('rocketgod') ||
        suite.boards?.some(b => b.repoUrl?.toLowerCase().includes('rocketgod'));

      const matchesCategory = selectedCategory === 'ALL' ||
        (selectedCategory === 'rocketgod' && isRocketGod) ||
        suite.type?.toLowerCase() === selectedCategory.toLowerCase() ||
        suite.familyName?.toLowerCase().includes(selectedCategory.toLowerCase());

      return matchesSearch && matchesChip && matchesCategory;
    });
  }, [groupedSuites, searchQuery, selectedChip, selectedCategory]);

  const totalBoardsCount = useMemo(() => {
    return filteredSuites.reduce((acc, s) => {
      if (s.isPigletSuite) return acc + 9;
      return acc + (s.boards?.length || 1);
    }, 0);
  }, [filteredSuites]);

  const handleDownloadAndFlash = async (firmware) => {
    if (!onSelectFirmwareForFlashing) return;
    setDownloadProgress({ status: 'fetching', message: `Initializing download for ${firmware.name}...` });

    try {
      // Prepare partition files list
      const filesToLoad = [];
      const files = firmware.files && firmware.files.length > 0 
        ? firmware.files 
        : [{ name: `${firmware.name}.bin`, address: firmware.isMergedBinary ? '0x0' : '0x10000', downloadUrl: firmware.downloadUrl }];

      for (let i = 0; i < files.length; i++) {
        const file = files[i];
        setDownloadProgress({ 
          status: 'downloading', 
          message: `Downloading part ${i + 1}/${files.length}: ${file.name}...` 
        });

        const { data, size } = await downloadFirmwareBinary(file.downloadUrl, (step) => {
          setDownloadProgress({ status: 'downloading', message: `[${file.name}] ${step}` });
        });

        filesToLoad.push({
          name: file.name,
          address: file.address || (i === 0 && firmware.isMergedBinary ? '0x0' : '0x10000'),
          data,
          size
        });
      }

      setDownloadProgress({ status: 'ready', message: `Successfully loaded ${filesToLoad.length} partition(s)! Redirecting to flasher...` });
      setTimeout(() => setDownloadProgress(null), 2500);

      onSelectFirmwareForFlashing({
        firmware,
        files: filesToLoad,
        flashConfig: firmware.flashConfig || { baudRate: 921600, eraseAll: Boolean(firmware.isMergedBinary) }
      });
    } catch (err) {
      console.error('Firmware download error:', err);
      setDownloadProgress({ status: 'error', message: `Download failed: ${err.message}` });
      setTimeout(() => setDownloadProgress(null), 5000);
    }
  };

  const pigletSuite = filteredSuites.find((suite) => suite.isPigletSuite);
  const rows = filteredSuites.filter((suite) => !suite.isPigletSuite);
  const filterButton = (on) => `rounded border px-2 py-0.5 text-xs whitespace-nowrap ${on
    ? 'border-orange-500/60 bg-orange-500/20 font-bold text-orange-200'
    : 'border-slate-700 bg-slate-900 text-slate-300 hover:text-slate-50'}`;

  return (
    <div className="flex min-w-0 shrink-0 flex-col gap-3">
      {/* Search and filters */}
      <div className="space-y-1.5">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-[14rem] flex-1">
            <Search className="absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              aria-label="Search the firmware catalog"
              placeholder="Search firmware (Marauder, Meshtastic, Bruce, Piglet...)"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full rounded border border-slate-700 bg-slate-950 py-1.5 pl-8 pr-3 text-xs text-slate-100 placeholder-slate-400 focus:border-orange-400 focus:outline-none"
            />
          </div>
          <button type="button" onClick={() => loadCatalog(true)} disabled={isLoading} className="inline-flex items-center gap-1.5 rounded border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs font-bold text-slate-200 hover:border-orange-500/60">
            <RefreshCw className={`h-3.5 w-3.5 text-orange-300 ${isLoading ? 'animate-spin' : ''}`} /> Refresh
          </button>
          <span className="whitespace-nowrap text-xs text-slate-300">{filteredSuites.length} Suites ({totalBoardsCount} Boards)</span>
        </div>

        <div className="flex flex-wrap items-center gap-1">
          <span className="mr-1 w-16 text-xs font-bold uppercase text-slate-400">Target</span>
          {CHIP_FILTERS.map((chip) => (
            <button type="button" key={chip} aria-pressed={selectedChip === chip} onClick={() => setSelectedChip(chip)} className={filterButton(selectedChip === chip)}>{chip}</button>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-1">
          <span className="mr-1 w-16 text-xs font-bold uppercase text-slate-400">Type</span>
          {CATEGORY_FILTERS.map((cat) => (
            <button type="button" key={cat.id} aria-pressed={selectedCategory === cat.id} onClick={() => setSelectedCategory(cat.id)} className={filterButton(selectedCategory === cat.id)}>{cat.label}</button>
          ))}
        </div>
      </div>

      {downloadProgress && (
        <div role="status" className={`flex items-center gap-2 rounded border px-3 py-1.5 text-xs ${
          downloadProgress.status === 'error'
            ? 'border-rose-500/50 bg-rose-500/15 text-rose-200'
            : downloadProgress.status === 'ready'
            ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-200'
            : 'border-orange-500/50 bg-orange-500/15 text-orange-200'
        }`}>
          <RefreshCw className={`h-4 w-4 shrink-0 ${downloadProgress.status === 'downloading' ? 'animate-spin' : ''}`} />
          <span>{downloadProgress.message}</span>
        </div>
      )}

      {pigletSuite && (
        <PigletUnifiedCard
          onSelectFirmwareForFlashing={handleDownloadAndFlash}
          onInspect={setSelectedFirmware}
          currentChipFilter={selectedChip}
        />
      )}

      {isLoading ? (
        <div className="flex items-center justify-center gap-2 py-10 text-xs text-slate-300">
          <RefreshCw className="h-5 w-5 animate-spin text-orange-300" /> Fetching cloud catalog manifest...
        </div>
      ) : filteredSuites.length === 0 ? (
        <div className="rounded border border-dashed border-slate-700 py-10 text-center text-xs text-slate-300">No firmware matched your search criteria.</div>
      ) : rows.length > 0 && (
        <div className="overflow-x-auto rounded-md border border-slate-700 bg-slate-950/80">
          <table className="w-full border-collapse text-xs text-slate-100">
            <thead>
              <tr className="bg-slate-900 text-left uppercase tracking-wider text-slate-300">
                <th scope="col" className="border-b border-slate-700 px-2 py-1">Firmware</th>
                <th scope="col" className="border-b border-slate-700 px-2 py-1">Board / target</th>
                <th scope="col" className="hidden border-b border-slate-700 px-2 py-1 @md:table-cell">Version / flavor</th>
                <th scope="col" className="border-b border-slate-700 px-2 py-1 text-right">Load</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((suite, idx) => (
                <FirmwareGroupCard
                  key={suite.id + idx}
                  group={suite}
                  onSelectFirmwareForFlashing={handleDownloadAndFlash}
                  onInspect={setSelectedFirmware}
                  currentChipFilter={selectedChip}
                />
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Firmware detail */}
      {selectedFirmware && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
          <div role="dialog" aria-label={selectedFirmware.name} className="max-h-[85vh] w-full max-w-xl space-y-3 overflow-y-auto rounded-lg border border-slate-700 bg-slate-950 p-4 text-xs text-slate-200 shadow-2xl">
            <div className="flex items-start justify-between gap-3 border-b border-slate-700 pb-2">
              <div>
                <h3 className="text-base font-bold text-slate-50">{selectedFirmware.name}</h3>
                <span className="text-slate-300">{selectedFirmware.device} · {selectedFirmware.version || 'Latest'}</span>
              </div>
              <button type="button" aria-label="Close" onClick={() => setSelectedFirmware(null)} className="p-1 text-sm text-slate-300 hover:text-slate-50">✕</button>
            </div>
            <p className="leading-relaxed">{selectedFirmware.description}</p>
            {selectedFirmware.note && (
              <div className="rounded border border-amber-500/40 bg-amber-500/10 p-2 text-amber-200">
                <span className="flex items-center gap-1 font-bold"><AlertCircle className="h-3.5 w-3.5" /> Hardware &amp; flashing notes</span>
                <p className="leading-relaxed">{selectedFirmware.note}</p>
              </div>
            )}
            {selectedFirmware.features && (
              <ul className="space-y-1">
                {selectedFirmware.features.map((feat, fIdx) => (
                  <li key={fIdx} className="flex items-start gap-1.5"><CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-300" /><span>{feat}</span></li>
                ))}
              </ul>
            )}
            <div>
              <span className="font-bold uppercase text-slate-300">Partition addresses</span>
              <div className="rounded border border-slate-700 bg-slate-900 p-2">
                {(selectedFirmware.files || [{ name: `${selectedFirmware.name}.bin`, address: '0x0' }]).map((f, fIdx) => (
                  <div key={fIdx} className="flex justify-between gap-3">
                    <span className="text-orange-300">{f.address || '0x0'}</span>
                    <span className="truncate">{f.name}</span>
                  </div>
                ))}
              </div>
            </div>
            <div className="flex justify-end gap-2 border-t border-slate-700 pt-2">
              <button type="button" onClick={() => setSelectedFirmware(null)} className="rounded border border-slate-700 px-3 py-1.5 text-slate-200 hover:bg-slate-800">Close</button>
              <button
                type="button"
                onClick={() => {
                  const fw = selectedFirmware;
                  setSelectedFirmware(null);
                  handleDownloadAndFlash(fw);
                }}
                className="inline-flex items-center gap-1.5 rounded bg-orange-400 px-3 py-1.5 font-bold text-slate-950 hover:bg-orange-300"
              >
                <Download className="h-3.5 w-3.5" /> Load into flasher
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
