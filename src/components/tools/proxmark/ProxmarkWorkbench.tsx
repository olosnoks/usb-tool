import React, { useState, useEffect, useRef } from 'react';
import {
  ProxmarkDevice,
  DeviceFirmwareIdentity,
  ProxmarkState,
  PORT_LOST_REASON
} from '../../../devices/proxmark';
import {
  WebFlashService,
  BUILTIN_FLASH_MANIFESTS,
  FlashTarget,
  NotImplementedError
} from '../../../flasher';
import { PM3_COMMANDS, ISO14A } from '../../../protocols/pm3';
import CommandTreeForm from '../../../ui/components/proxmark/CommandTreeForm';
import { Radio, Usb, ScanLine, FlaskConical, Download, ShieldAlert, Unplug, X } from 'lucide-react';
import { ProductShell, SplitPane, EmptyState, ToolbarButton } from '../../common/product';
import { DemoBanner } from '../../common/DemoNotice';
import { downloadBlob } from '../../../utils/httpSend';
import {
  SAMPLE_CARD, SAMPLE_IDENTITY, SAMPLE_LOG, SAMPLE_RESPONSE, sampleDumpA, sampleDumpB, sampleTagDump
} from '../../../data/samples/proxmarkSample';
import {
  MAX_DUMP_FILE_BYTES, MAX_LOG_FILE_BYTES, decodeCardSelect, describeCard, dumpReport, hexSpaced,
  parseDumpFile, parseLogIdentity, parseTuning
} from './proxmarkData';
import { ConsoleView, DeviceCard, DiffView, FileButton, FirmwarePane, IdentityPanel, MemoryView, NdefView } from './ProxmarkViews';

const LOG_CAP = 1000;
const HISTORY_CAP = 50;
const SAMPLE_REASON = 'Sample device: exit the sample to use hardware.';
const TABS: Array<[Tab, string]> = [
  ['memory', 'Memory'], ['diff', 'Compare'], ['ndef', 'NDEF'], ['logs', 'Console'], ['commands', 'Commands'], ['flasher', 'Firmware']
];
const DUMP_ACCEPT = '.bin,.mfd,.dump,.eml,.json';

type Tab = 'memory' | 'diff' | 'ndef' | 'logs' | 'commands' | 'flasher';
type LogLine = { type: 'tx' | 'rx' | 'debug' | 'error'; text: string; time: number };

/** The status lamp for the current state. SAMPLE wins over everything. */
export function proxmarkLamp({ sample, state, level, lost, working }: {
  sample?: boolean; state: ProxmarkState; level?: string; lost?: boolean; working?: boolean;
}) {
  if (sample) return { state: 'idle', label: 'SAMPLE' };
  if (state === 'connecting' || state === 'interrogating') return { state: 'busy', label: 'Connecting' };
  const linked = state === 'readyMatched' || state === 'readyCompatible' || state === 'lockedUnsupported' || state === 'bootloader';
  if (linked) {
    if (working) return { state: 'busy', label: 'Waiting for reply' };
    if (level === 'unsupported') return { state: 'error', label: 'Commands locked' };
    return { state: 'ready', label: level === 'compatible' ? 'Ready · other build' : 'Ready' };
  }
  if (state === 'error') return { state: 'error', label: 'Connect failed' };
  return { state: 'offline', label: lost ? 'Device lost' : 'No device' };
}

const sampleState = () => ({
  card: { ...SAMPLE_CARD, source: 'Sample card (made up)' } as any,
  history: [{ ...SAMPLE_CARD, source: 'Sample card (made up)' }] as any[],
  dumpA: parseDumpFile('sample-card-a.bin', sampleDumpA()) as any,
  dumpB: parseDumpFile('sample-card-b.bin', sampleDumpB()) as any,
  tuning: { ...parseTuning(SAMPLE_LOG), source: 'the sample log' } as any,
  logs: SAMPLE_LOG.split('\n').map((text) => ({ type: 'debug', text, time: 0 })) as LogLine[],
  response: SAMPLE_RESPONSE as any
});

const EMPTY = { card: null, history: [] as any[], dumpA: null, dumpB: null, tuning: null, logs: [] as LogLine[], response: null };

const save = (data: any, name: string, type = 'text/plain') => downloadBlob(data, name, type);

export default function ProxmarkWorkbench({ initialSample = false, initialTab = 'memory' as Tab }) {
  const [device] = useState(() => new ProxmarkDevice());
  const [deviceState, setDeviceState] = useState<ProxmarkState>('disconnected');
  const [identity, setIdentity] = useState<DeviceFirmwareIdentity | null>(null);
  const [allowOverrides, setAllowOverrides] = useState<boolean>(false);
  const [activeTab, setActiveTab] = useState<Tab>(initialTab);
  const [sample, setSample] = useState(initialSample);
  const [data, setData] = useState<any>(() => (initialSample ? sampleState() : EMPTY));
  const [notice, setNotice] = useState('');
  const [lost, setLost] = useState(false);
  const [isExecuting, setIsExecuting] = useState(false);
  const beforeSample = useRef<any>(EMPTY);

  // WebFlash state
  const [selectedTarget, setSelectedTarget] = useState<FlashTarget>('PM3RDV4');
  const [flashArtifacts, setFlashArtifacts] = useState<Record<string, { file: File | null; hash: string | null; valid: boolean | null }>>({});
  const [flashStatus, setFlashStatus] = useState<string | null>(null);
  const [flashError, setFlashError] = useState<string | null>(null);

  const patch = (changes: any) => setData((prev: any) => ({ ...prev, ...changes }));

  const addLog = (type: LogLine['type'], text: string) => {
    setData((prev: any) => ({ ...prev, logs: [...prev.logs.slice(1 - LOG_CAP), { type, text, time: Date.now() }] }));
  };

  useEffect(() => {
    // Subscribe to device events
    const unsubState = device.on('stateChanged', ({ to }) => {
      setDeviceState(to);
      setIdentity(device.identity);
    });

    const unsubDebug = device.on('debugPrint', ({ message }) => {
      addLog('debug', `[PM3 DEBUG] ${message}`);
      const { lf, hf } = parseTuning(message);
      if (lf !== undefined || hf !== undefined) {
        setData((prev: any) => ({
          ...prev,
          tuning: { lf: lf ?? prev.tuning?.lf, hf: hf ?? prev.tuning?.hf, source: 'device messages' }
        }));
      }
    });

    const hex = (n: number | undefined) => `0x${((n ?? 0) >>> 0).toString(16).padStart(8, '0')}`;
    const frame = (packet: any) =>
      `CMD: 0x${(packet.cmd ?? 0).toString(16).padStart(4, '0')} | LEN: ${packet.length ?? 0} | ARG0: ${hex(packet.arg0)} | ARG1: ${hex(packet.arg1)}`;

    const unsubTx = device.on('packetSent', ({ packet }) => addLog('tx', `TX -> ${frame(packet)}`));

    const unsubRx = device.on('packetReceived', ({ packet }) => {
      if (packet.cmd !== 0x0105) addLog('rx', `RX <- ${frame(packet)}`);
    });

    const unsubError = device.on('error', ({ error }) => {
      addLog('error', `ERROR: ${error.message}`);
    });

    const unsubLost = device.on('disconnected', ({ reason }) => {
      if (reason === PORT_LOST_REASON) {
        setLost(true);
        addLog('error', reason);
      }
    });

    return () => {
      unsubState();
      unsubDebug();
      unsubTx();
      unsubRx();
      unsubError();
      unsubLost();
      device.disconnect();
    };
  }, [device]);

  const handleConnect = async () => {
    try {
      setFlashError(null);
      setNotice('');
      setLost(false);
      addLog('debug', 'Requesting Web Serial port (CDC ACM 0x9ac4:0x4b8f)...');
      await device.connect();
      addLog('debug', 'Handshake completed. Firmware identity interrogated.');
    } catch (err: any) {
      addLog('error', `Connection failed: ${err.message}`);
      setNotice(`Connection failed: ${err.message}`);
    }
  };

  const handleDisconnect = async () => {
    await device.disconnect('User manual disconnect');
    addLog('debug', 'Device disconnected.');
  };

  const handleToggleOverride = (e: React.ChangeEvent<HTMLInputElement>) => {
    const allow = e.target.checked;
    setAllowOverrides(allow);
    device.allowRiskOverrides = allow;
    addLog(
      'debug',
      allow
        ? 'WARNING: Command risk override enabled. High-risk write/magic frames authorized.'
        : 'Command risk override disabled.'
    );
  };

  const keepResponse = (name: string, res: any) =>
    patch({ response: { name, cmd: res.cmd, status: res.status ?? 0, args: res.ng ? null : [res.arg0, res.arg1, res.arg2], payload: res.payload } });

  /** Shows the card in a reader reply, or says why there is none. */
  const readCard = (res: any) => {
    const found = decodeCardSelect(res);
    if (!found) {
      setNotice('The reply is not in the expected card format. Its bytes are on the Console tab.');
    } else if (!found.found) {
      patch({ card: null });
      setNotice('No card answered. Lay it flat on the HF antenna and try again.');
    } else {
      const entry = { ...found, source: `Read from device at ${new Date().toLocaleTimeString()}` };
      setData((prev: any) => ({ ...prev, card: entry, history: [...prev.history.slice(1 - HISTORY_CAP), entry] }));
      setNotice('');
    }
  };

  const handleExecuteCommand = async (commandPayload: any) => {
    setIsExecuting(true);
    setNotice('');
    try {
      const res = await device.executeCommand(commandPayload);
      keepResponse(commandPayload.actionName, res);
      if (commandPayload.actionId === 'reader' && commandPayload.cmd === PM3_COMMANDS.CMD_HF_14A_READER) readCard(res);
      addLog('rx', `Command ${commandPayload.actionName} answered: ${res.payload.length} data byte(s). See Last response.`);
    } catch (err: any) {
      addLog('error', `Command failed: ${err.message}`);
      setNotice(`Command failed: ${err.message}`);
    } finally {
      setIsExecuting(false);
    }
  };

  const handleIdentify = async () => {
    setIsExecuting(true);
    setNotice('');
    try {
      const res = await device.executeCommand({ cmd: PM3_COMMANDS.CMD_HF_14A_READER, arg0: ISO14A.CONNECT }, 4000);
      keepResponse('Identify card', res);
      readCard(res);
    } catch (err: any) {
      addLog('error', `Identify failed: ${err.message}`);
      setNotice(`Identify failed: ${err.message}`);
    } finally {
      setIsExecuting(false);
    }
  };

  const enterSample = () => {
    beforeSample.current = data;
    setData(sampleState());
    setSample(true);
    setNotice('');
    setLost(false);
  };
  const exitSample = () => {
    setData(beforeSample.current);
    setSample(false);
    setNotice('');
  };

  // Files the user picks are real data, so they end sample mode.
  const userData = () => {
    if (!sample) return data;
    setSample(false);
    setData(beforeSample.current);
    return beforeSample.current;
  };

  const loadDump = async (slot: 'dumpA' | 'dumpB', file: File) => {
    try {
      if (file.size > MAX_DUMP_FILE_BYTES) throw new Error(`File is ${file.size} bytes; card dumps are at most ${MAX_DUMP_FILE_BYTES} bytes`);
      const dump = parseDumpFile(file.name, await file.arrayBuffer());
      userData();
      const changes: any = { [slot]: dump };
      if (slot === 'dumpA' && dump.card) changes.card = { ...dump.card, source: `From file ${file.name}` };
      patch(changes);
      setNotice('');
    } catch (err: any) {
      setNotice(`${file.name}: ${err.message}`);
    }
  };

  const loadTagExample = () => {
    if (!sample) enterSample();
    patch({ dumpA: parseDumpFile('sample-tag-ndef.bin', sampleTagDump()), dumpB: null });
  };

  const loadClientLog = async (file: File) => {
    try {
      if (file.size > MAX_LOG_FILE_BYTES) throw new Error('Log is larger than 1 MB');
      const text = await file.text();
      const { lf, hf } = parseTuning(text);
      const card = parseLogIdentity(text);
      if (lf === undefined && hf === undefined && !card) throw new Error('No UID or antenna voltage lines found');
      const base = userData();
      const entry = card ? { ...card, source: `From log ${file.name}` } : null;
      const lines = text.split(/\r?\n/).filter(Boolean).slice(-LOG_CAP).map((line: string) => ({ type: 'debug', text: line, time: 0 }));
      patch({
        logs: [...base.logs, ...lines].slice(-LOG_CAP),
        ...(lf !== undefined || hf !== undefined ? { tuning: { lf, hf, source: file.name } } : {}),
        ...(entry ? { card: entry, history: [...base.history, entry].slice(-HISTORY_CAP) } : {})
      });
      setNotice('');
    } catch (err: any) {
      setNotice(`${file.name}: ${err.message}`);
    }
  };

  const saveLog = () =>
    save(data.logs.map((l: LogLine) => `${l.time ? new Date(l.time).toISOString() : '-'} ${l.type.toUpperCase()} ${l.text}`).join('\n') + '\n', sample ? 'proxmark-SAMPLE-console.txt' : 'proxmark-console.txt');
  const saveResponse = () => save(data.response.payload, sample ? 'proxmark-SAMPLE-response.bin' : 'proxmark-response.bin', 'application/octet-stream');
  const saveIdentity = () => {
    const cards = data.history.map((c: any) => {
      const d = describeCard(c);
      return { uid: d.uid, atqa: d.atqa, sak: d.sak, technology: d.technology, typeGuess: d.type, source: c.source, ...(c.ats?.length ? { ats: hexSpaced(c.ats) } : {}) };
    });
    save(JSON.stringify({ sample, exported: new Date().toISOString(), cards }, null, 2), sample ? 'proxmark-SAMPLE-cards.json' : 'proxmark-cards.json', 'application/json');
  };
  const saveReport = () => save((sample ? 'SAMPLE DATA (made up)\n' : '') + dumpReport(data.dumpA), `${data.dumpA.name}.report.txt`);

  // WebFlash file selection & SHA-256 verification
  const handleFileSelect = async (artifactName: string, file: File) => {
    try {
      const buffer = await file.arrayBuffer();
      const calculatedHash = await WebFlashService.calculateSha256(buffer);

      const manifest = BUILTIN_FLASH_MANIFESTS[selectedTarget];
      const expectedArtifact = manifest.artifacts.find((a) => a.name === artifactName);
      const isValid = expectedArtifact && expectedArtifact.expectedSha256
        ? expectedArtifact.expectedSha256.toLowerCase() === calculatedHash.toLowerCase()
        : false;

      setFlashArtifacts((prev) => ({
        ...prev,
        [artifactName]: { file, hash: calculatedHash, valid: isValid }
      }));
    } catch (err: any) {
      setFlashError(`Failed to process artifact ${artifactName}: ${err.message}`);
    }
  };

  const handlePrepareFlash = async () => {
    setFlashError(null);
    setFlashStatus('Validating firmware blobs against manifest...');
    try {
      const manifest = BUILTIN_FLASH_MANIFESTS[selectedTarget];
      const artifactBlobs: Record<string, Uint8Array> = {};

      for (const expected of manifest.artifacts) {
        const item = flashArtifacts[expected.name];
        if (!item || !item.file) {
          throw new Error(`Artifact "${expected.name}" is missing`);
        }
        const buf = await item.file.arrayBuffer();
        artifactBlobs[expected.name] = new Uint8Array(buf);
      }

      const session = await WebFlashService.prepareFlashSession({
        target: selectedTarget,
        artifactBlobs
      });

      setFlashStatus('Firmware integrity verified. Ready for flash session.');

      // Test execution (triggers fail-closed safety guard)
      await WebFlashService.executeFlashSession(session);
    } catch (err: any) {
      if (err instanceof NotImplementedError) {
        setFlashStatus(null);
        setFlashError(
          `[FAIL-CLOSED SAFETY GUARD ACTIVATED]: ${err.message}`
        );
      } else {
        setFlashStatus(null);
        setFlashError(err.message);
      }
    }
  };

  const linked = device.isConnected;
  const level = linked ? device.compatibilityLevel : undefined;
  const identifyReason = sample ? SAMPLE_REASON
    : !linked ? 'Connect a Proxmark3 first.'
    : !device.canExecute('read') ? 'This firmware is not recognised, so commands are locked.'
    : '';
  const shownIdentity = sample ? SAMPLE_IDENTITY : identity;

  const sampleButton = sample
    ? <ToolbarButton icon={X} label="Exit sample" variant="primary" onClick={exitSample} />
    : <ToolbarButton icon={FlaskConical} label="Sample device" onClick={enterSample} disabled={linked} title={linked ? 'Disconnect first.' : undefined} />;

  const actions = (
    <>
      {sampleButton}
      {linked ? (
        <ToolbarButton icon={Unplug} label="Disconnect" onClick={handleDisconnect} />
      ) : (
        <ToolbarButton
          icon={Usb}
          label="Connect Proxmark"
          variant={sample ? 'ghost' : 'primary'}
          onClick={handleConnect}
          disabled={sample || deviceState === 'connecting' || deviceState === 'interrogating'}
          title={sample ? SAMPLE_REASON : undefined}
        />
      )}
    </>
  );

  const rail = (
    <div className="@container space-y-3 pr-1">
      <button
        type="button"
        data-testid="pm3-identify"
        onClick={handleIdentify}
        disabled={!!identifyReason || isExecuting}
        className={`flex w-full items-center justify-center gap-3 rounded-lg border px-3 py-3 text-base font-bold uppercase tracking-wider transition ${
          identifyReason
            ? 'cursor-not-allowed border-slate-700 bg-slate-900 text-slate-400'
            : 'border-transparent bg-teal-400 text-slate-950 hover:bg-teal-300'
        }`}
      >
        <ScanLine className="h-6 w-6" aria-hidden="true" />
        {isExecuting ? 'Reading...' : 'Identify card'}
      </button>
      {identifyReason && <p className="text-center text-slate-400">{identifyReason}</p>}
      <IdentityPanel entry={data.card} />
    </div>
  );

  const work = (
    <div className="@container flex min-w-0 flex-col gap-2">
      <div role="tablist" aria-label="Views" className="flex flex-wrap gap-x-1 border-b border-slate-700">
        {TABS.map(([id, label]) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={activeTab === id}
            onClick={() => setActiveTab(id)}
            className={`border-b-2 px-2.5 py-1 text-xs font-bold uppercase tracking-wide ${activeTab === id ? 'border-teal-400 text-teal-300' : 'border-transparent text-slate-300 hover:text-slate-50'}`}
          >
            {label}
          </button>
        ))}
      </div>

      {activeTab === 'memory' && (
        data.dumpA ? (
          <>
            <div className="flex flex-wrap items-center gap-2">
              <span className="mr-auto min-w-0 break-all text-slate-100"><b>{data.dumpA.name}</b> <span className="text-slate-400">{data.dumpA.label}, {data.dumpA.bytes.length} bytes</span></span>
              <FileButton label="Load dump" accept={DUMP_ACCEPT} onFile={(f) => loadDump('dumpA', f)} testId="pm3-dump-a" />
              <ToolbarButton icon={Download} label="Export report" onClick={saveReport} />
              {sample && <ToolbarButton label="Sample tag (NDEF)" onClick={loadTagExample} />}
            </div>
            <MemoryView key={data.dumpA.name} dump={data.dumpA} other={data.dumpB} />
          </>
        ) : (
          <EmptyState
            icon={Radio}
            title="No dump loaded"
            body="Open a card dump you already have (.bin, .mfd, .eml or Proxmark .json) to see its sectors, hex, ASCII and access conditions. The file stays in this browser."
            action={<>
              <FileButton label="Load dump" accept={DUMP_ACCEPT} onFile={(f) => loadDump('dumpA', f)} testId="pm3-dump-a" />
              <ToolbarButton icon={FlaskConical} label="Load sample" onClick={enterSample} disabled={linked} />
            </>}
          />
        )
      )}

      {activeTab === 'diff' && (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <FileButton label="Dump A" accept={DUMP_ACCEPT} onFile={(f) => loadDump('dumpA', f)} testId="pm3-diff-a" />
            <span className="break-all text-slate-300">{data.dumpA?.name || 'none'}</span>
            <FileButton label="Dump B" accept={DUMP_ACCEPT} onFile={(f) => loadDump('dumpB', f)} testId="pm3-dump-b" />
            <span className="break-all text-slate-300">{data.dumpB?.name || 'none'}</span>
          </div>
          <DiffView a={data.dumpA} b={data.dumpB} />
        </>
      )}

      {activeTab === 'ndef' && <NdefView dump={data.dumpA} />}

      {activeTab === 'logs' && (
        <ConsoleView
          logs={data.logs}
          response={data.response}
          history={data.history}
          onClear={() => patch({ logs: [] })}
          onSaveLog={saveLog}
          onSaveResponse={saveResponse}
          onSaveIdentity={saveIdentity}
        />
      )}

      {activeTab === 'commands' && (
        <CommandTreeForm
          device={device}
          onExecute={handleExecuteCommand}
          isExecuting={isExecuting}
          lockReason={sample ? SAMPLE_REASON : !linked ? 'Connect a Proxmark3 to run commands.' : ''}
        />
      )}

      {activeTab === 'flasher' && (
        <FirmwarePane
          target={selectedTarget}
          onTarget={(t: FlashTarget) => setSelectedTarget(t)}
          artifacts={flashArtifacts}
          onFile={handleFileSelect}
          status={flashStatus}
          error={flashError}
          onFlash={handlePrepareFlash}
          disabledReason={sample ? SAMPLE_REASON : ''}
        />
      )}
    </div>
  );

  return (
    <ProductShell
      title="Proxmark3 / PM5 Suite"
      subtitle="RFID reader and card inspection station"
      icon={Radio}
      accent="teal"
      surface="brushed"
      brand="TAG-INSPECT"
      status={proxmarkLamp({ sample, state: deviceState, level, lost, working: isExecuting }) as any}
      actions={actions}
      footer={<>
        <span>Web Serial (CDC ACM)</span>
        <span>Reads and shows. Files stay in this browser.</span>
      </>}
    >
      {sample && (
        <DemoBanner className="shrink-0">
          Sample device: the reader, card and dumps are made up (all keys are zero). Nothing is sent to hardware.
        </DemoBanner>
      )}
      {notice && <p role="alert" className="shrink-0 rounded border border-rose-500/40 bg-rose-500/10 px-2 py-1 text-rose-200">{notice}</p>}

      {!sample && linked && level === 'unsupported' && (
        <p role="alert" className="flex shrink-0 items-start gap-2 text-rose-200">
          <ShieldAlert className="h-4 w-4 shrink-0 text-rose-300" />
          <span><b>Firmware Unsupported: Command Execution Locked.</b> The device or its firmware did not identify itself as a supported target.</span>
        </p>
      )}
      {!sample && linked && level === 'compatible' && (
        <p className="shrink-0 text-slate-200">
          <b className="text-teal-300">Compatible firmware (restricted mode).</b> The build differs from the reference. Diagnostic and read commands run; write, magic and raw commands stay locked.
        </p>
      )}
      {deviceState === 'readyCompatible' && (
        <label className="flex shrink-0 cursor-pointer items-center gap-2 text-teal-300">
          <input type="checkbox" checked={allowOverrides} onChange={handleToggleOverride} className="h-4 w-4" />
          <span>Allow Risk Override (write, magic and raw transmissions)</span>
        </label>
      )}

      <DeviceCard
        identity={shownIdentity}
        level={level}
        tuning={data.tuning}
        sample={sample}
        action={<FileButton label="Load client log" accept=".txt,.log" onFile={loadClientLog} testId="pm3-log-file" />}
      />

      <SplitPane initial={0.3} min={250} left={rail} right={work} />
    </ProductShell>
  );
}
