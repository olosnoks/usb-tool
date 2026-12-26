import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Activity, Binary, FileSearch, Layers, Radio } from 'lucide-react';
import { ProductShell, Toolbar, ToolbarButton } from '../common/product';
import PacketAnalyzerWorkbench from './PacketAnalyzerWorkbench';
import KismetStudioWorkbench from './KismetStudioWorkbench';
import HexViewer from '../common/HexViewer';
import PacketFramer from '../PacketFramer';

// Tool ids 'packet-analyzer', 'hex', 'packets' and 'kismet' open the lab on these views.
const VIEWS = [
  ['analyzer', 'Dissect', FileSearch],
  ['hex', 'Byte stream', Binary],
  ['packets', 'Framer', Layers],
  ['kismet', 'Kismet', Radio],
];
const viewOf = (tab) => (VIEWS.some(([id]) => id === tab) ? tab : 'analyzer');

export default function ProtocolPacketLab({
  initialTab = 'analyzer',
  hexByteStream = [],
  onClearHex,
  isConnected = false,
  onLogMessage,
}) {
  const [view, setView] = useState(() => viewOf(initialTab));
  const [statuses, setStatuses] = useState({});
  const [inject, setInject] = useState(null);
  const nonce = useRef(0);

  useEffect(() => { setView(viewOf(initialTab)); }, [initialTab]);

  const report = useCallback((id) => (status) => setStatuses((s) => ({ ...s, [id]: status })), []);
  const dissect = (from, bytes, link, sample) => {
    if (!bytes.length) return;
    setInject({ from, bytes, link, sample: !!sample, nonce: ++nonce.current });
    setView('analyzer');
  };

  return (
    <ProductShell
      title="Packet & Protocol Lab"
      subtitle="Dissect bytes you paste, open or receive: layers, fields, checksums"
      icon={Activity}
      accent="indigo"
      surface="scanline"
      brand="PKT-LAB"
      status={statuses[view] || { state: 'idle', label: 'IDLE' }}
      toolbar={(
        <Toolbar>
          {VIEWS.map(([id, label, icon]) => <ToolbarButton key={id} icon={icon} label={label} active={view === id} onClick={() => setView(id)} />)}
        </Toolbar>
      )}
    >
      {/* The dissector stays mounted so its frame list and serial follow survive a view change. */}
      <div className={view === 'analyzer' ? 'contents' : 'hidden'}>
        <PacketAnalyzerWorkbench onStatus={report('analyzer')} inject={inject} />
      </div>
      {view === 'hex' && <HexViewer byteStream={hexByteStream} onClear={onClearHex} maxDisplayBytes={4096} onStatus={report('hex')} onDissect={(bytes) => dissect('byte stream', bytes, 'auto', statuses.hex?.label === 'SAMPLE')} />}
      {view === 'packets' && <PacketFramer activeHexByteStream={hexByteStream} isConnected={isConnected} onStatus={report('packets')} onDissect={(bytes, link, sample) => dissect('framer', bytes, link, sample)} />}
      {view === 'kismet' && <KismetStudioWorkbench onLogMessage={onLogMessage} onStatus={report('kismet')} />}
    </ProductShell>
  );
}
