import React, { useState } from 'react';
import { Save, Send } from 'lucide-react';
import { DataTable, Toolbar, ToolbarButton } from './common/product';
import {
  buildUbxPacket,
  buildCfgRate,
  buildCfgPrtUart,
  buildCfgSave,
  buildCfgNav5,
  buildCfgNmeaMsg,
  UBX_CLASSES
} from '../utils/ubxProtocol';
import { toHex } from '../utils/wardriveGnss';
import { confirmAction } from '../utils/sessionLog';

const RATES = [['1 Hz', 1000], ['5 Hz', 200], ['10 Hz', 100]];
const BAUDS = [9600, 38400, 115200];
const MODELS = [['Portable', 0], ['Stationary', 2], ['Pedestrian', 3], ['Automotive', 4]];
const SENTENCES = [['GGA', 0], ['GSA', 2], ['GSV', 3], ['RMC', 4]];

function Row({ label, hint, children }) {
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-slate-800 py-1.5">
      <div className="w-44 shrink-0">
        <div className="text-xs font-bold text-slate-100">{label}</div>
        <div className="text-xs text-slate-400">{hint}</div>
      </div>
      <Toolbar>{children}</Toolbar>
    </div>
  );
}

/** UBX message view and receiver configuration (u-blox binary protocol). */
export default function UbxConfigDeck({
  isConnected,
  onSendRawBytes,
  onLogMessage,
  frames = [],
  sample = false
}) {
  const [lastSent, setLastSent] = useState(null);
  const [error, setError] = useState('');
  const [selected, setSelected] = useState(null);

  const blocked = sample
    ? 'Sample receiver: nothing is sent to hardware.'
    : !isConnected
      ? 'Connect the receiver with the header CONNECT button to send commands.'
      : '';

  const send = async (bytes, description, question) => {
    if (blocked) return;
    if (question && !confirmAction(question, 'GPS')) return;
    setError('');
    try {
      await onSendRawBytes?.(bytes);
      setLastSent({ description, hex: toHex(bytes) });
      onLogMessage?.(`[UBX TX] ${description} (${bytes.length} bytes): ${toHex(bytes)}`, 'tx', bytes);
    } catch (e) {
      setError(`Sending failed: ${e.message}`);
    }
  };

  const Key = ({ label, onClick, icon, variant }) => (
    <ToolbarButton label={label} icon={icon} variant={variant} onClick={onClick} disabled={!!blocked} title={blocked || undefined} />
  );

  const rows = frames.slice(-100).reverse();
  const current = rows.find((f) => f.n === selected) || rows[0];

  return (
    <div className="flex min-w-0 flex-col gap-3" data-testid="gnss-ubx">
      <section aria-label="u-blox configuration">
        <h3 className="text-xs font-bold uppercase tracking-wider text-slate-100">Receiver configuration · u-blox M6 to M8 message set</h3>
        {blocked && <p className="text-xs text-amber-300">{blocked}</p>}
        <Row label="Update rate" hint="CFG-RATE">
          {RATES.map(([name, ms]) => <Key key={ms} label={name} onClick={() => send(buildCfgRate(ms), `Set update rate ${name}`)} />)}
        </Row>
        <Row label="UART1 baud" hint="CFG-PRT">
          {BAUDS.map((b) => (
            <Key key={b} label={String(b)} onClick={() => send(buildCfgPrtUart(b), `Set UART1 to ${b} baud`,
              `Change the receiver to ${b} baud? The link stops being readable until you reconnect in the header at ${b}.`)} />
          ))}
        </Row>
        <Row label="Dynamic model" hint="CFG-NAV5">
          {MODELS.map(([name, m]) => <Key key={m} label={name} onClick={() => send(buildCfgNav5(m), `Set dynamic model ${name}`)} />)}
        </Row>
        <Row label="NMEA sentences" hint="CFG-MSG on / off">
          {SENTENCES.map(([name, id]) => (
            <span key={id} className="inline-flex">
              <Key label={`${name} on`} onClick={() => send(buildCfgNmeaMsg(id, 1), `Enable ${name}`)} />
              <Key label="off" onClick={() => send(buildCfgNmeaMsg(id, 0), `Disable ${name}`)} />
            </span>
          ))}
        </Row>
        <Row label="Receiver" hint="MON-VER · CFG-CFG">
          <Key icon={Send} label="Poll version" onClick={() => send(buildUbxPacket(UBX_CLASSES.MON, 0x04), 'Poll MON-VER')} />
          <Key icon={Save} variant="danger" label="Save to flash" onClick={() => send(buildCfgSave(), 'Save settings to flash',
            'Write the current settings into the receiver\'s flash / EEPROM? They stay after power off.')} />
        </Row>
        {error && <p role="alert" className="py-1 text-xs text-rose-300">{error}</p>}
        {lastSent && (
          <p className="break-all py-1 text-xs text-slate-300">
            <span className="font-bold text-slate-100">Sent: {lastSent.description}</span> · <code className="text-emerald-300">{lastSent.hex}</code>
          </p>
        )}
      </section>

      <section aria-label="Received UBX messages">
        <h3 className="mb-1 text-xs font-bold uppercase tracking-wider text-slate-100">Received UBX messages ({frames.length})</h3>
        <DataTable
          dense
          maxHeight={220}
          rowKey="n"
          rows={rows}
          selectedKey={current?.n}
          onRowClick={(f) => setSelected(f.n)}
          empty="No UBX frames received. Receivers send NMEA by default; an ACK or a version reply appears here after a command."
          columns={[
            { key: 'name', label: 'Message', render: (f) => <span className="font-bold text-emerald-300">{f.name}</span> },
            { key: 'length', label: 'Len', align: 'right' },
            { key: 'ok', label: 'Checksum', render: (f) => <span className={f.ok ? 'text-emerald-300' : 'font-bold text-rose-300'}>{f.ok ? 'OK' : 'BAD'}</span> },
            { key: 'summary', label: 'Decoded' }
          ]}
        />
        {current && (
          <div className="mt-2 rounded border border-slate-800 bg-slate-950 p-2 text-xs">
            {current.data?.extensions?.length > 0 && <p className="text-slate-200">{current.data.extensions.filter(Boolean).join(' · ')}</p>}
            <code className="block max-h-24 overflow-auto break-all text-slate-300">{current.hex}</code>
          </div>
        )}
      </section>
    </div>
  );
}
