// Device card (name, firmware, hardware, battery, storage) beside the screen mirror.
import React from 'react';
import { BatteryCharging, BatteryMedium, Cpu, HardDrive, MemoryStick, Vibrate } from 'lucide-react';
import { ToolbarButton } from '../../../common/product';
import { formatBytes, formatKb } from '../../../../utils/flipperDriver';

function Bar({ icon: Icon, label, percent, text }) {
  return (
    <div className="space-y-1">
      <div className="flex flex-wrap items-center justify-between gap-x-2">
        <span className="flex items-center gap-1.5 font-bold text-slate-100"><Icon className="h-3.5 w-3.5 text-orange-300" />{label}</span>
        <span className="tabular-nums text-slate-300">{text}</span>
      </div>
      <div role="meter" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent ?? 0} className="h-2.5 overflow-hidden rounded-sm border border-slate-700 bg-slate-950">
        <div className="h-full bg-orange-400" style={{ width: `${percent ?? 0}%` }} />
      </div>
    </div>
  );
}

/** Used share of a storage volume, from bytes if reported, else KiB. */
function usage(totalBytes, freeBytes, totalKb, freeKb) {
  const bytes = totalBytes != null && freeBytes != null;
  const total = Number(bytes ? totalBytes : totalKb ?? 0);
  const free = Number(bytes ? freeBytes : freeKb ?? 0);
  if (!total) return null;
  const format = bytes ? formatBytes : formatKb;
  return { percent: Math.round(Math.min(100, Math.max(0, ((total - free) / total) * 100))), text: `${format(free)} free of ${format(total)}` };
}

export default function DeviceView({ state, screen, onAlert, reason }) {
  const sd = state.sdMounted ? usage(state.sdTotalBytes, state.sdFreeBytes, state.sdTotalKb, state.sdFreeKb) : null;
  const int = usage(state.intTotalBytes, state.intFreeBytes, state.intTotalKb, state.intFreeKb);
  const rows = [
    ['Firmware', state.firmwareVersion],
    ['Branch', state.firmwareBranch],
    ['Built', state.firmwareBuildDate],
    ['Hardware', [state.hardwareModel, state.hardwareVer].filter(Boolean).join(' ')],
    ['Colour', state.hardwareColor],
    ['Radio', state.radioAlive == null ? null : state.radioAlive ? 'Running' : 'Not running'],
  ];
  return (
    <div className="grid min-w-0 grid-cols-1 items-start gap-3 @3xl:grid-cols-[minmax(17rem,22rem)_minmax(0,1fr)]">
      <section aria-label="Device" className="min-w-0 divide-y divide-slate-800 rounded-lg border border-slate-800 bg-cyber-card">
        <div className="px-3 py-2.5">
          <div className="text-xs font-bold uppercase tracking-widest text-slate-400">Name</div>
          <div className="break-all font-display text-2xl font-bold text-orange-300">{state.deviceName || 'Reading...'}</div>
        </div>
        <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1 px-3 py-2.5">
          {rows.map(([k, v]) => (
            <React.Fragment key={k}>
              <dt className="text-slate-400">{k}</dt>
              <dd className="break-words font-bold text-slate-100">{v || '--'}</dd>
            </React.Fragment>
          ))}
        </dl>
        <div className="space-y-3 px-3 py-3">
          <Bar
            icon={state.chargeState === 'charging' ? BatteryCharging : BatteryMedium}
            label="Battery"
            percent={state.batteryPercent}
            text={state.batteryPercent == null ? 'Not reported' : `${state.batteryPercent}%${state.chargeState ? `, ${state.chargeState}` : ''}`}
          />
          <div className="flex flex-wrap gap-x-4 gap-y-1 tabular-nums text-slate-300">
            <span>Voltage <b className="text-slate-100">{state.batteryVoltageMv != null ? `${state.batteryVoltageMv} mV` : '--'}</b></span>
            <span>Current <b className="text-slate-100">{state.batteryCurrentMa != null ? `${state.batteryCurrentMa} mA` : '--'}</b></span>
            <span>Temp <b className="text-slate-100">{state.batteryTempC != null ? `${state.batteryTempC} °C` : '--'}</b></span>
            <span>Health <b className="text-slate-100">{state.batteryHealth == null ? '--' : typeof state.batteryHealth === 'number' ? `${state.batteryHealth}%` : state.batteryHealth}</b></span>
          </div>
          <Bar icon={HardDrive} label="SD card (/ext)" percent={sd?.percent} text={sd?.text || (state.sdMounted ? 'Reading...' : 'No card reported')} />
          <Bar icon={state.intTotalBytes != null ? MemoryStick : Cpu} label="Internal (/int)" percent={int?.percent} text={int?.text || 'Not reported'} />
        </div>
        <div className="flex flex-wrap items-center gap-2 px-3 py-2">
          <ToolbarButton icon={Vibrate} label="Play alert" onClick={onAlert} disabled={Boolean(reason)} title={reason || 'Buzz and beep the Flipper so you can find it'} />
        </div>
      </section>
      <div className="order-first min-w-0 @3xl:order-none">{screen}</div>
    </div>
  );
}
