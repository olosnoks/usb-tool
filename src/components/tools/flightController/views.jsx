import React from 'react';
import { Check, Minus, RotateCcw, Upload } from 'lucide-react';
import { DataTable, EmptyState, ToolbarButton, useAccent } from '../../common/product';
import { MSP } from '../../../utils/mspProtocol';
import {
  armingSummary, channelName, compareConfigs, parseSerialPorts, sensorList, variantOfConfig,
} from '../../../utils/flightControllerView';

const LABEL = 'text-xs font-bold uppercase tracking-wider text-slate-300';
const HEAD = `${LABEL} flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-1`;

export const fmt = (n, digits = 1) => (typeof n === 'number' && Number.isFinite(n) ? n.toFixed(digits) : '--');

function Section({ title, aside, className = '', children }) {
  return (
    <section className={`flex min-w-0 flex-col gap-2 ${className}`}>
      <h3 className={HEAD}><span>{title}</span>{aside && <span className="font-normal normal-case tracking-normal text-slate-400">{aside}</span>}</h3>
      {children}
    </section>
  );
}

const ErrorLine = ({ msg }) => (msg ? <p className="text-xs text-amber-300">Not available: {msg}</p> : null);

function Rows({ rows }) {
  return (
    <dl className="grid grid-cols-[auto_1fr] gap-x-4 text-xs">
      {rows.map(([label, value]) => (
        <React.Fragment key={label}>
          <dt className="border-b border-slate-800/70 py-0.5 text-slate-400">{label}</dt>
          <dd className="min-w-0 break-all border-b border-slate-800/70 py-0.5 text-right text-slate-100">
            {value === undefined || value === null || value === '' ? '--' : value}
          </dd>
        </React.Fragment>
      ))}
    </dl>
  );
}

// ---- Status strip ------------------------------------------------------------

const TONE = { ok: 'text-emerald-300', warn: 'text-amber-300', info: 'text-slate-100', none: 'text-slate-400' };

function Gauge({ label, value, detail, tone = 'info', testid }) {
  return (
    <div className="min-w-0 border-l-2 border-slate-700 pl-2" data-testid={testid} title={detail}>
      <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">{label}</div>
      <div className={`truncate text-sm font-bold tabular-nums ${TONE[value === '--' ? 'none' : tone]}`}>{value}</div>
    </div>
  );
}

export function StatusStrip({ data, mode }) {
  const arm = armingSummary(data.status);
  const { analog, status } = data;
  const variant = data.identify.variant?.identifier;
  return (
    <div role="group" aria-label="Flight controller status" className="grid grid-cols-2 gap-x-3 gap-y-1.5 @sm:grid-cols-3 @lg:grid-cols-[1.4fr_1fr_1fr_1fr_1fr_2.4fr]">
      <Gauge label="Arming" value={arm.text} detail={arm.detail} tone={arm.tone} testid="fc-arming" />
      <Gauge label="Battery" value={analog ? `${fmt(analog.voltageV, 2)} V` : '--'} testid="fc-voltage" />
      <Gauge label="CPU load" value={status?.cpuLoadPct === undefined ? '--' : `${status.cpuLoadPct} %`} tone={status?.cpuLoadPct > 75 ? 'warn' : 'info'} />
      <Gauge label="Cycle time" value={status ? `${status.cycleTimeUs} us` : '--'} />
      <Gauge label="Protocol" value={mode === 'cli' ? 'CLI MODE' : mode === 'entering' ? 'ENTERING CLI' : 'MSP MODE'} tone={mode === 'msp' ? 'info' : 'warn'} />
      <div className="col-span-2 flex min-w-0 flex-wrap items-center gap-1 @sm:col-span-3 @lg:col-span-1 @lg:justify-end">
        {(status ? sensorList(status, variant) : ['ACC', 'GYRO', 'BARO', 'MAG', 'GPS'].map((name) => ({ name }))).map((s) => (
          <span key={s.name} className={`rounded border px-1.5 py-0.5 text-[10px] font-bold ${s.present ? 'border-emerald-500/50 bg-emerald-500/10 text-emerald-300' : 'border-slate-700 text-slate-400'}`}>
            {s.name}
          </span>
        ))}
      </div>
    </div>
  );
}

// ---- Setup -------------------------------------------------------------------

function Horizon({ rollDeg, pitchDeg }) {
  // Nose up moves the horizon down; right wing down turns it counter-clockwise on screen.
  const pitch = typeof pitchDeg === 'number' ? pitchDeg : 0;
  const offset = Math.max(-80, Math.min(80, pitch * 2.2));
  const roll = typeof rollDeg === 'number' ? rollDeg : 0;
  const live = typeof rollDeg === 'number';
  return (
    <svg viewBox="-110 -110 220 220" className="mx-auto aspect-square w-full max-w-[17rem]" role="img" aria-label="Attitude indicator">
      <defs><clipPath id="fc-horizon-clip"><circle r="96" /></clipPath></defs>
      <circle r="104" className="fill-slate-950 stroke-slate-700" strokeWidth="2" />
      <g clipPath="url(#fc-horizon-clip)" opacity={live ? 1 : 0.35}>
        <g transform={`rotate(${-roll}) translate(0 ${offset})`}>
          <rect x="-300" y="-300" width="600" height="300" className="fill-sky-800" />
          <rect x="-300" y="0" width="600" height="300" className="fill-orange-900" />
          <line x1="-300" x2="300" className="stroke-slate-100" strokeWidth="1.5" />
          {[-30, -20, -10, 10, 20, 30].map((deg) => (
            <g key={deg} transform={`translate(0 ${-deg * 2.2})`}>
              <line x1={deg % 20 ? -14 : -24} x2={deg % 20 ? 14 : 24} className="stroke-slate-200" strokeWidth="1" />
              <text x="30" y="3" fontSize="8" className="fill-slate-200">{Math.abs(deg)}</text>
            </g>
          ))}
        </g>
      </g>
      {[-60, -45, -30, -20, -10, 0, 10, 20, 30, 45, 60].map((deg) => (
        <line key={deg} y1="-96" y2={deg % 30 ? -101 : -104} transform={`rotate(${deg})`} className="stroke-slate-300" strokeWidth="1.5" />
      ))}
      <path d="M0 -95 L-6 -84 L6 -84 Z" transform={`rotate(${-roll})`} className="fill-orange-300" />
      <path d="M-52 0 H-18 L-9 9 L0 0 L9 9 L18 0 H52" fill="none" className="stroke-orange-300" strokeWidth="3.5" />
      <circle r="2.5" className="fill-orange-300" />
    </svg>
  );
}

const IDENTITY_ROWS = [
  { key: 'api', label: 'MSP_API_VERSION (1)', rows: (v) => [['API version', v.apiVersion], ['Protocol', v.protocolVersion]] },
  { key: 'variant', label: 'MSP_FC_VARIANT (2)', rows: (v) => [['Variant', v.name], ['Identifier', v.identifier]] },
  { key: 'version', label: 'MSP_FC_VERSION (3)', rows: (v) => [['Firmware', v.version]] },
  { key: 'board', label: 'MSP_BOARD_INFO (4)', rows: (v) => [['Board id', v.identifier], ['Hardware rev', v.hardwareRevision], ['Target', v.targetName], ['Board name', v.boardName], ['Manufacturer', v.manufacturerId]] },
  { key: 'build', label: 'MSP_BUILD_INFO (5)', rows: (v) => [['Build date', v.buildDate], ['Build time', v.buildTime], ['Git revision', v.gitRevision]] },
];

export function SetupView({ data }) {
  const { attitude, status, analog } = data;
  const a = useAccent();
  const read = Object.keys(data.identify).length || Object.keys(data.identifyErr).length;
  return (
    <div className="grid grid-cols-1 gap-4 @lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      <div className="flex min-w-0 flex-col gap-4">
        <Section title="Attitude" aside="MSP_ATTITUDE (108)">
          <Horizon rollDeg={attitude?.rollDeg} pitchDeg={attitude?.pitchDeg} />
          <div className="grid grid-cols-3 gap-2 text-center">
            {[['Roll', attitude ? fmt(attitude.rollDeg) : '--'], ['Pitch', attitude ? fmt(attitude.pitchDeg) : '--'], ['Heading', attitude ? String(attitude.yawDeg) : '--']].map(([label, v]) => (
              <div key={label} className="rounded-md bg-slate-950 py-1">
                <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">{label}</div>
                <div className={`text-2xl font-bold tabular-nums ${v === '--' ? 'text-slate-400' : a.text}`}>{v}<span className="ml-0.5 text-[11px] text-slate-400">deg</span></div>
              </div>
            ))}
          </div>
          <ErrorLine msg={data.cmdErrors[MSP.ATTITUDE]} />
        </Section>
        <Section title="Battery" aside="MSP_ANALOG (110)">
          <Rows rows={[
            ['Voltage', analog ? `${fmt(analog.voltageV, 2)} V` : '--'],
            ['Current', analog ? `${fmt(analog.currentA, 2)} A` : '--'],
            ['Used', analog ? `${analog.mahDrawn} mAh` : '--'],
            ['RSSI (raw, 0-1023)', analog ? `${analog.rssiRaw} (${Math.round(Math.min(1023, analog.rssiRaw) / 10.23)} %)` : '--'],
          ]} />
          <ErrorLine msg={data.cmdErrors[MSP.ANALOG]} />
        </Section>
      </div>
      <div className="flex min-w-0 flex-col gap-4">
        <Section title="Identity" aside="read-only requests">
          {!read && <p className="text-xs text-slate-400">Not read yet. Press Read identity: five read-only requests, nothing is written to the flight controller.</p>}
          <div data-testid="fc-identity" className="flex flex-col gap-1.5">
            {IDENTITY_ROWS.map((step) => {
              const v = data.identify[step.key];
              const e = data.identifyErr[step.key];
              return (
                <div key={step.key}>
                  <div className={`text-[11px] font-bold ${a.text}`}>{step.label}</div>
                  {v ? <Rows rows={step.rows(v)} /> : <p className={`text-xs ${e ? 'text-amber-300' : 'text-slate-400'}`}>{e ? `Not available: ${e}` : '--'}</p>}
                </div>
              );
            })}
          </div>
        </Section>
        <Section title="Status" aside="MSP_STATUS_EX (150)">
          <Rows rows={[
            ['Loop rate', status ? `${fmt(status.sampleRateHz, 0)} Hz` : '--'],
            ['I2C errors', status?.i2cErrors],
            ['PID profile', status?.pidProfile],
            ['Rate profile', status?.rateProfile],
            ['Mode flags (raw)', status ? `0x${status.flightModeFlagsRaw.toString(16).padStart(8, '0')}` : '--'],
            ['Arming detail', armingSummary(status).detail],
          ]} />
          <ErrorLine msg={data.cmdErrors[MSP.STATUS_EX]} />
        </Section>
      </div>
    </div>
  );
}

// ---- Receiver ----------------------------------------------------------------

const pct = (v, min, max) => Math.max(0, Math.min(100, ((v - min) / (max - min)) * 100));
const RC_COLS = 'grid grid-cols-[4.5rem_minmax(0,1fr)_3rem] items-center gap-x-2 @sm:grid-cols-[5rem_minmax(0,1fr)_3.5rem_3rem_3rem_3rem]';

export function ReceiverView({ data, onResetRange }) {
  const a = useAccent();
  if (!data.rc || !data.rc.length) {
    return <EmptyState title="No receiver data yet" body={data.cmdErrors[MSP.RC] ? `Not available: ${data.cmdErrors[MSP.RC]}` : 'Connect the flight controller and switch the transmitter on. Channels appear as soon as MSP_RC (105) answers.'} />;
  }
  return (
    <Section title="Receiver channels" aside="MSP_RC (105), scale 885 to 2115">
      <div className="flex justify-end"><ToolbarButton icon={RotateCcw} label="Reset min/max" onClick={onResetRange} /></div>
      <div className={`${RC_COLS} text-[11px] font-bold uppercase text-slate-400`}>
        <span>Channel</span><span>Position (band = range seen)</span><span className="text-right">Now</span>
        <span className="hidden text-right @sm:block">Min</span><span className="hidden text-right @sm:block">Max</span><span className="hidden text-right @sm:block">Pos</span>
      </div>
      {data.rc.map((v, i) => {
        const r = data.rcRange[i];
        return (
          <div key={i} className={`${RC_COLS} text-xs`} data-testid="fc-channel">
            <span className="font-bold text-slate-200">{channelName(i)}</span>
            <span className="relative h-5 overflow-hidden rounded bg-slate-950">
              {r && <span className="absolute inset-y-0 bg-orange-500/25" style={{ left: `${pct(r.min, 885, 2115)}%`, width: `${pct(r.max, 885, 2115) - pct(r.min, 885, 2115)}%` }} />}
              <span className="absolute inset-y-1.5 left-0 rounded-r bg-orange-400" style={{ width: `${pct(v, 885, 2115)}%` }} />
              <span className="absolute inset-y-0 left-1/2 w-px bg-slate-300" />
            </span>
            <span className={`text-right text-sm font-bold tabular-nums ${a.text}`}>{v}</span>
            <span className="hidden text-right tabular-nums text-slate-300 @sm:block">{r ? r.min : '--'}</span>
            <span className="hidden text-right tabular-nums text-slate-300 @sm:block">{r ? r.max : '--'}</span>
            <span className="hidden text-right font-bold text-slate-200 @sm:block">{v < 1300 ? 'LOW' : v > 1700 ? 'HIGH' : 'MID'}</span>
          </div>
        );
      })}
    </Section>
  );
}

// ---- Sensors -----------------------------------------------------------------

const AXES = [['X', 'text-orange-300'], ['Y', 'text-emerald-300'], ['Z', 'text-sky-300']];
const GRAPHS = [['Gyroscope', 'gyro'], ['Accelerometer', 'acc'], ['Magnetometer', 'mag']];

function Graph({ title, history, field }) {
  const n = history.length;
  let peak = 1;
  for (const s of history) for (const v of s[field]) peak = Math.max(peak, Math.abs(v));
  const last = n ? history[n - 1][field] : null;
  return (
    <Section title={`${title} (raw)`} aside={n > 1 ? `scale +/-${peak}` : 'waiting for RAW_IMU samples'}>
      <div className="relative rounded-md bg-slate-950">
        <svg viewBox="0 0 600 100" preserveAspectRatio="none" className="block h-28 w-full" role="img" aria-label={`${title} chart`}>
          {[25, 50, 75].map((y) => <line key={y} x2="600" y1={y} y2={y} className="stroke-slate-800" vectorEffect="non-scaling-stroke" />)}
          {n > 1 && AXES.map(([axis, color], k) => (
            <polyline
              key={axis}
              className={color}
              fill="none"
              stroke="currentColor"
              strokeWidth="1.5"
              vectorEffect="non-scaling-stroke"
              points={history.map((s, i) => `${((i / (n - 1)) * 600).toFixed(1)},${(50 - (s[field][k] / peak) * 46).toFixed(1)}`).join(' ')}
            />
          ))}
        </svg>
      </div>
      <div className="flex gap-4 text-xs">
        {AXES.map(([axis, color], k) => (
          <span key={axis} className={color}><b>{axis}</b> <span className="tabular-nums">{last ? last[k] : '--'}</span></span>
        ))}
      </div>
    </Section>
  );
}

export function SensorsView({ data }) {
  return (
    <div className="flex flex-col gap-4">
      <p className="text-xs text-slate-400">MSP_RAW_IMU (102): the newest 240 samples, raw signed counts, no unit conversion.</p>
      <ErrorLine msg={data.cmdErrors[MSP.RAW_IMU]} />
      {GRAPHS.map(([title, field]) => <Graph key={field} title={title} field={field} history={data.imuHistory} />)}
    </div>
  );
}

// ---- Motors (readout only) ---------------------------------------------------

export function MotorsView({ data }) {
  const a = useAccent();
  return (
    <Section title="Motor outputs, readout only" aside="MSP_MOTOR (104)">
      <p className="text-xs text-slate-300">This tool only reads motor values. It never spins or tests motors.</p>
      {data.motors && data.motors.length ? (
        <div className="grid grid-cols-4 gap-2 @lg:grid-cols-8">
          {data.motors.map((v, i) => (
            <div key={i} className="flex flex-col items-center gap-1" data-testid="fc-motor">
              <span className="text-xs font-bold text-slate-200">M{i + 1}</span>
              <span className="relative h-56 w-full max-w-[3.5rem] overflow-hidden rounded bg-slate-950">
                <span className="absolute inset-x-0 bottom-0 bg-orange-400" style={{ height: `${v ? Math.max(2, pct(v, 1000, 2000)) : 0}%` }} />
              </span>
              <span className={`text-sm font-bold tabular-nums ${v ? a.text : 'text-slate-400'}`}>{v}</span>
              <span className="text-[11px] text-slate-400">{v === 0 ? 'unused' : v <= 1000 ? 'stopped' : `${Math.round(pct(v, 1000, 2000))} %`}</span>
            </div>
          ))}
        </div>
      ) : (
        <EmptyState title="No motor readout yet" body={data.cmdErrors[MSP.MOTOR] ? `Not available: ${data.cmdErrors[MSP.MOTOR]}` : 'Connect the flight controller to see what it is sending to each output.'} />
      )}
    </Section>
  );
}

// ---- Saved configuration files ----------------------------------------------

export function FileButton({ label, onFile, disabled, title }) {
  return (
    <label title={title} className={`inline-flex min-h-[28px] cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-md border border-slate-700 px-2.5 py-1 text-xs font-bold uppercase tracking-wide text-slate-200 hover:bg-slate-800 ${disabled ? 'pointer-events-none opacity-40' : ''}`}>
      <Upload className="h-3.5 w-3.5" aria-hidden="true" />
      {label}
      <input
        type="file"
        accept=".txt,.diff,.dump,.cli,text/plain"
        className="sr-only"
        disabled={disabled}
        data-testid={`fc-file-${label.toLowerCase().replace(/\W+/g, '-')}`}
        onChange={(e) => { const f = e.target.files?.[0]; if (f) onFile(f); e.target.value = ''; }}
      />
    </label>
  );
}

/** Read-only serial port table, from the `serial` lines of a diff or dump. */
export function PortsView({ source, fileControls }) {
  const ports = source ? parseSerialPorts(source.text, variantOfConfig(source.text)) : [];
  return (
    <Section title="Serial ports" aside={source ? `from ${source.name}` : 'from a diff or dump'}>
      <div className="flex flex-wrap items-center gap-2">{fileControls}</div>
      {ports.length ? (
        <>
          <DataTable
            rowKey="id"
            rows={ports}
            columns={[
              { key: 'name', label: 'Port', render: (p) => <b className="text-slate-100">{p.name}</b> },
              { key: 'functions', label: 'Function', render: (p) => (p.functions.length ? p.functions.join(', ') : <span className="text-slate-400">unused</span>) },
              { key: 'mask', label: 'Mask', align: 'right' },
              { key: 'msp', label: 'MSP baud', align: 'right' },
              { key: 'gps', label: 'GPS baud', align: 'right' },
              { key: 'telemetry', label: 'Telem', align: 'right' },
              { key: 'blackbox', label: 'Blackbox', align: 'right' },
            ]}
          />
          <p className="text-xs text-slate-400">Read-only view. A diff lists only ports changed from the default; a dump lists all of them. A telemetry baud of 0 means automatic. Change ports with the CLI serial command.</p>
        </>
      ) : (
        <EmptyState
          title={source ? 'No serial lines in this text' : 'No configuration loaded'}
          body="Capture diff all or dump on the CLI tab, or load a saved one here. The table is built from its serial lines."
        />
      )}
    </Section>
  );
}

const CHANGE_TONE = { changed: 'text-amber-300', 'only in A': 'text-rose-300', 'only in B': 'text-emerald-300' };

export function CompareView({ a, b, fileControls }) {
  const rows = a && b ? compareConfigs(a.text, b.text) : [];
  return (
    <div className="flex min-h-0 flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2">{fileControls}</div>
      <p className="text-xs text-slate-300">
        A: <b className="text-slate-100">{a ? a.name : 'nothing loaded'}</b> <span className="text-slate-400">vs</span> B: <b className="text-slate-100">{b ? b.name : 'capture or load a second file'}</b>
      </p>
      {a && b ? (
        <>
          <p className="flex items-center gap-1.5 text-xs text-slate-200" data-testid="fc-compare-count">
            {rows.length ? <Minus className="h-3.5 w-3.5 text-amber-300" /> : <Check className="h-3.5 w-3.5 text-emerald-300" />}
            {rows.length} difference{rows.length === 1 ? '' : 's'}
          </p>
          <DataTable
            dense
            rowKey="key"
            rows={rows}
            empty="The two files have the same settings."
            columns={[
              { key: 'section', label: 'Section', render: (r) => r.section || 'global' },
              { key: 'name', label: 'Setting', render: (r) => <b className="break-all text-slate-100">{r.name}</b> },
              { key: 'a', label: 'A', render: (r) => r.a ?? '--' },
              { key: 'b', label: 'B', render: (r) => r.b ?? '--' },
              { key: 'change', label: 'Change', render: (r) => <span className={CHANGE_TONE[r.change]}>{r.change}</span> },
            ]}
          />
          <p className="text-xs text-slate-400">Compare like with like: a diff leaves out default values, so diff against dump lists every default as missing. Nothing is sent to the board.</p>
        </>
      ) : (
        <EmptyState title="Two configurations to compare" body="Load an old backup as A. B is the capture you just took, or a second file." />
      )}
    </div>
  );
}
