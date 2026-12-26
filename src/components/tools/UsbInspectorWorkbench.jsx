import React, { useState } from 'react';
import { Network, Terminal, Zap, BookOpen } from 'lucide-react';
import UsbReconDeck from '../UsbReconDeck';
import UsbDescriptorExplorer from './UsbDescriptorExplorer';
import { ToolbarButton } from '../common/product';

const VIEWS = [
  { id: 'tree', label: 'Device tree', icon: Network },
  { id: 'console', label: 'Raw console', icon: Terminal },
  { id: 'knocks', label: 'Boot knocks', icon: Zap },
  { id: 'notes', label: 'Teardown notes', icon: BookOpen }
];
const RECON_SECTION = { console: 'interrogate', knocks: 'forcer', notes: 'guide' };

/**
 * USB Explorer & Autopsy: one place to interrogate a USB device. The descriptor
 * tree (lsusb -v in the browser) and the raw-transfer console stay mounted so
 * neither loses its device when you switch views; the sample device is shared.
 */
export default function UsbInspectorWorkbench({ initialTab = 'recon', ...reconProps }) {
  const [view, setView] = useState(initialTab === 'descriptors' ? 'tree' : 'console');
  const [sample, setSample] = useState(false);
  const [handoff, setHandoff] = useState(null);

  const viewSwitch = VIEWS.map((v) => (
    <ToolbarButton key={v.id} icon={v.icon} label={v.label} active={view === v.id} onClick={() => setView(v.id)} />
  ));
  const openConsole = (device) => {
    if (device && !sample) setHandoff({ device });
    setView('console');
  };

  return (
    <div className="h-full min-h-0 w-full min-w-0 max-w-full">
      <div className={view === 'tree' ? 'h-full min-h-0' : 'hidden'}>
        <UsbDescriptorExplorer viewSwitch={viewSwitch} sample={sample} onSampleChange={setSample} onOpenConsole={openConsole} />
      </div>
      <div className={view === 'tree' ? 'hidden' : 'h-full min-h-0'}>
        <UsbReconDeck {...reconProps} viewSwitch={viewSwitch} section={RECON_SECTION[view]} sample={sample} onSampleChange={setSample} handoff={handoff} />
      </div>
    </div>
  );
}
