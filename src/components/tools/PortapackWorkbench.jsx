import React, { useState } from 'react';
import { ExternalLink, RotateCcw, HardDrive, Sparkles } from 'lucide-react';
import HackRfFlasherWorkbench from './HackRfFlasherWorkbench';
import NativeReceiver from './portapack/NativeReceiver';
import { ToolbarButton } from '../common/product';

/** The embedded RocketGod Mayhem Mobile app (a prebuilt bundle in public/mayhem). */
function MayhemMobilePage() {
  const [iframeKey, setIframeKey] = useState(0);
  const [isLoading, setIsLoading] = useState(true);
  const handleReload = () => {
    setIsLoading(true);
    setIframeKey((prev) => prev + 1);
  };
  const handlePopOut = () => {
    window.open('./mayhem/index.html', '_blank', 'noopener,noreferrer');
  };

  return (
    <div className="flex min-h-[480px] flex-1 flex-col gap-2">
      {/* GPL-3.0 §6: the app is served compiled, so offer its corresponding source from the same place */}
      <div className="flex shrink-0 flex-wrap items-center gap-2 text-xs text-slate-300">
        <span className="min-w-0 flex-1">
          Mayhem Mobile is licensed under the GPL-3.0 (built from PortaPack Mayhem).{' '}
          <a href="./mayhem/mayhem-mobile-source.zip" className="text-amber-300 underline" download>Source code</a>
          {' · '}
          <a href="./mayhem/LICENSE.txt" className="text-amber-300 underline" target="_blank" rel="noreferrer">License</a>
        </span>
        <ToolbarButton icon={RotateCcw} label="Reload" onClick={handleReload} title="Reload Mayhem Mobile Suite" />
        <ToolbarButton icon={ExternalLink} label="Pop Out" onClick={handlePopOut} title="Pop out into full tab / new window" />
      </div>
      <div className="relative flex min-h-0 flex-1 flex-col overflow-hidden rounded-md border border-slate-700 bg-slate-950">
        {isLoading && (
          <div className="pointer-events-none absolute inset-0 z-10 flex flex-col items-center justify-center gap-3 bg-slate-950 text-xs text-amber-300">
            <div className="h-8 w-8 animate-spin rounded-full border-2 border-amber-400 border-t-transparent" />
            <div>Loading Mayhem Mobile: WebUSB driver, DSP worker and AudioWorklet…</div>
          </div>
        )}
        <iframe
          key={iframeKey}
          src="./mayhem/index.html"
          title="RocketGod Mayhem Mobile SDR"
          className="min-h-0 w-full flex-1 border-0"
          allow="usb; microphone; geolocation; hid"
          onLoad={() => setIsLoading(false)}
        />
      </div>
    </div>
  );
}

const EXTRA_PAGES = [
  {
    id: 'app', label: 'Mayhem Mobile SDR', icon: Sparkles,
    lamp: { state: 'idle', label: 'Embedded app' },
    render: () => <MayhemMobilePage />
  },
  {
    id: 'flasher', label: 'SPI Flasher & Unbrick', icon: HardDrive,
    lamp: { state: 'idle', label: 'Flasher' },
    render: () => <div className="shrink-0"><HackRfFlasherWorkbench embedded /></div>
  }
];

export default function PortapackWorkbench({ initialPage, initialSample }) {
  return <NativeReceiver extraPages={EXTRA_PAGES} initialPage={initialPage} initialSample={initialSample} />;
}
