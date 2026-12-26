// Firmware and device properties exactly as the Flipper reported them.
import React, { useState } from 'react';
import { Download, Power, RotateCcw } from 'lucide-react';
import { DataTable, Readout, Toolbar, ToolbarButton, ToolbarSeparator } from '../../../common/product';

export default function InfoView({ state, onExport, onReboot, onDfu, reason, sample }) {
  const [filter, setFilter] = useState('');
  const all = Object.entries(state.properties || {}).map(([key, value]) => ({ key, value }));
  const needle = filter.trim().toLowerCase();
  const rows = needle ? all.filter((r) => `${r.key} ${r.value}`.toLowerCase().includes(needle)) : all;
  return (
    <div className="flex min-w-0 flex-col gap-3">
      <div className="grid grid-cols-1 gap-2 @lg:grid-cols-3">
        <Readout label="Firmware" value={state.firmwareVersion} size="sm" hint={state.firmwareCommit ? `commit ${state.firmwareCommit}` : undefined} />
        <Readout label="Branch" value={state.firmwareBranch} size="sm" />
        <Readout label="Build date" value={state.firmwareBuildDate} size="sm" />
      </div>
      <Toolbar>
        <input
          aria-label="Filter properties"
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
          placeholder="Filter properties"
          className="min-w-0 flex-1 rounded-md border border-slate-700 bg-slate-950 px-2 py-1 text-xs text-slate-100 placeholder:text-slate-400 focus:border-orange-400 focus:outline-none"
        />
        <ToolbarButton icon={Download} label="Export JSON" variant={sample ? 'ghost' : 'primary'} onClick={onExport} disabled={!all.length} />
        <ToolbarSeparator />
        <ToolbarButton icon={RotateCcw} label="Reboot" onClick={onReboot} disabled={Boolean(reason)} title={reason || 'Restart the Flipper'} />
        <ToolbarButton icon={Power} label="DFU mode" variant="danger" onClick={onDfu} disabled={Boolean(reason)} title={reason || 'Restart into the USB recovery bootloader'} />
      </Toolbar>
      {reason && <p className="text-xs text-amber-300">{reason}</p>}
      <div className="rounded-lg border border-slate-800 bg-slate-950/70">
        <DataTable
          dense
          rowKey="key"
          rows={rows}
          empty={all.length ? 'No property matches the filter.' : 'No properties reported yet. Press Sync.'}
          columns={[
            { key: 'key', label: 'Property', width: '45%', render: (r) => <span className="break-all text-slate-300">{r.key}</span> },
            { key: 'value', label: 'Value', render: (r) => <span className="select-text break-all font-bold text-slate-100">{r.value}</span> },
          ]}
        />
      </div>
      <p className="text-xs text-slate-400">Firmware installation and updates are not done here: use the Flipper's own updater apps.</p>
    </div>
  );
}
