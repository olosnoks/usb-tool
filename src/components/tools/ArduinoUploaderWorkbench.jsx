import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Cpu, AlertTriangle, Usb, Upload, Download, Square, ArrowRight, CheckCheck, FlaskConical, FolderOpen, Copy, X
} from 'lucide-react';
import { ProductShell, EmptyState, ToolbarButton, ToolbarSeparator, useAccent } from '../common/product';
import { DemoBanner } from '../common/DemoNotice';
import { SerialLink } from '../../utils/serialLink';
import { requestPortFor, releasePort } from '../../utils/portManager';
import {
  ARDUINO_BOARDS,
  ARDUINO_BOARD_IDS,
  PROTOCOL_AVR109,
  avrdudeCommand,
  buildFlashPages,
  flashUsage,
  parseSketchFile,
  programBoard,
  readBoardFlash,
  touchForBootloader,
  toIntelHex,
  verifyBoard
} from '../../utils/arduinoUploader';
import { confirmAction } from '../../utils/sessionLog';
import { SAMPLE_BOARD_ID, SAMPLE_SKETCH, SAMPLE_READBACK, SAMPLE_VERIFY, SAMPLE_RUNS } from '../../data/samples/arduino-uploaderSample';
import { BoardFacts, FlashMap, HexView, OutputConsole, HEADING, hex } from './ArduinoUploaderViews';

const OWNER = { name: 'Arduino Bootloader Uploader', release: () => {} };
const SAMPLE_REASON = 'Sample board: exit the sample to use hardware.';
const ACTIONS = [['program', 'Write and verify sketch', ArrowRight], ['verify', 'Verify only', CheckCheck], ['read', 'Read flash back', Download]];
const RUN_ICON = { program: Upload, verify: CheckCheck, read: Download };
const RUN_LABEL = { program: 'Program board', verify: 'Verify board', read: 'Read flash' };

function download(name, data, type = 'application/octet-stream') {
  const url = URL.createObjectURL(new Blob([data], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** The status lamp for the current state. SAMPLE wins over everything. */
export function arduinoLamp({ sample, hasSerial, lost, busy, progress, waiting, status, image, planError }) {
  if (sample) return { state: 'idle', label: 'SAMPLE' };
  if (lost) return { state: 'offline', label: 'Board unplugged' };
  if (busy) {
    const name = { write: 'Writing', verify: 'Verifying', read: 'Reading' }[progress?.phase];
    return { state: 'busy', label: name ? `${name} ${Math.round((progress.done / progress.total) * 100)}%` : 'Working' };
  }
  if (status?.kind === 'err') return { state: 'error', label: status.lamp || 'Failed' };
  if (!hasSerial) return { state: 'offline', label: 'No Web Serial' };
  if (waiting) return { state: 'busy', label: 'Pick bootloader port' };
  if (status?.kind === 'ok') return { state: 'ready', label: status.lamp || 'Done' };
  if (planError) return { state: 'error', label: 'Does not fit' };
  return image ? { state: 'ready', label: 'Sketch ready' } : { state: 'idle', label: 'No sketch' };
}

/** initialSample / initialAction exist for tests and deep links. */
export default function ArduinoUploaderWorkbench({ onLogMessage, initialSample = false, initialAction = 'program' }) {
  const [sample, setSample] = useState(initialSample);
  const [boardId, setBoardId] = useState(initialSample ? SAMPLE_BOARD_ID : 'uno');
  const [action, setAction] = useState(initialAction); // 'program' | 'verify' | 'read'
  const [userImage, setImage] = useState(null); // { name, type, data, startAddress }
  const [fileError, setFileError] = useState('');
  const [busy, setBusy] = useState(false);
  const [waiting, setWaiting] = useState(false); // Caterina: touched, waiting for the bootloader port
  const [progress, setProgress] = useState(null); // { phase, done, total }
  const [userBars, setBars] = useState(null); // { write: [done, total], ... }
  const [userStatus, setStatus] = useState(null); // { kind: 'ok' | 'err' | 'info', text, lamp }
  const [userRead, setReadResult] = useState(null); // { name, data }
  const [userVerify, setVerifyResult] = useState(null);
  const [logLines, setLogLines] = useState([]);
  const [lost, setLost] = useState(false);
  const [view, setView] = useState('sketch'); // 'sketch' | 'board' | 'cli'
  const [dragging, setDragging] = useState(false);
  const abortRef = useRef(false);
  const lostRef = useRef(false);
  const agreedRef = useRef(null); // the write the user confirmed at Caterina step 1
  const fileRef = useRef(null);
  const a = useAccent('orange');

  useEffect(() => { abortRef.current = false; return () => { abortRef.current = true; }; }, []);

  const hasSerial = typeof navigator !== 'undefined' && !!navigator.serial;

  // Sample mode swaps in static data; the user's own file and results stay untouched underneath.
  const board = ARDUINO_BOARDS[sample ? SAMPLE_BOARD_ID : boardId];
  const isAvr109 = board.protocol === PROTOCOL_AVR109;
  const image = sample ? SAMPLE_SKETCH : userImage;
  const run = sample ? SAMPLE_RUNS[action] : null;
  const status = sample ? run.status : userStatus;
  const bars = sample ? run.bars : userBars;
  const lines = sample ? run.lines : logLines;
  const readResult = sample ? (action === 'read' ? SAMPLE_READBACK : null) : userRead;
  const verifyResult = sample ? (action === 'verify' ? SAMPLE_VERIFY : null) : userVerify;

  // The file must fit this board's sketch area; checked before any port is opened.
  const planError = useMemo(() => {
    if (!image) return '';
    try {
      buildFlashPages(board, image);
      return '';
    } catch (e) {
      return e.message;
    }
  }, [board, image]);

  const pageBytes = image && !planError ? buildFlashPages(board, image).length * board.pageSize : 0;
  const usage = flashUsage(board, image);
  const command = avrdudeCommand(board, action, image?.name);
  const canRun = !busy && !sample && hasSerial && (action === 'read' || (!!image && !planError));

  const pushLog = (text, level = 'info') => {
    const stamp = new Date().toLocaleTimeString();
    setLogLines((prev) => [...prev.slice(-199), `${stamp}  ${text}`]);
    if (onLogMessage) onLogMessage(text, level);
  };

  const fail = (e) => {
    let text = e && e.name === 'NotFoundError' ? 'No port was chosen.' : e && e.message ? e.message : String(e);
    if (lostRef.current) text = `The board was unplugged during the run. ${text}`;
    setStatus({ kind: 'err', text });
    pushLog(text, 'error');
  };

  // Anything that changes what a run would do clears the previous result.
  const clearResults = () => {
    setWaiting(false);
    setProgress(null);
    setBars(null);
    setStatus(null);
    setVerifyResult(null);
    setLost(false);
    lostRef.current = false;
    agreedRef.current = null;
  };

  const onBoardChange = (id) => {
    setBoardId(id);
    setReadResult(null);
    setView('sketch');
    clearResults();
  };

  const onActionChange = (next) => {
    setAction(next);
    if (!waiting) { setStatus(null); setBars(null); }
    setView(sample && next !== 'program' ? 'board' : 'sketch');
  };

  const loadFile = async (file) => {
    if (!file || busy || sample) return;
    setFileError('');
    clearResults();
    setView('sketch');
    try {
      const loaded = parseSketchFile(file.name, new Uint8Array(await file.arrayBuffer()));
      setImage(loaded);
      pushLog(`Loaded ${file.name}: ${loaded.data.length} bytes (${loaded.type}).`);
    } catch (err) {
      setImage(null);
      setFileError(err.message || 'Could not read that file.');
      pushLog(err.message || 'Could not read that file.', 'error');
    }
  };

  const onFile = (e) => {
    const file = e.target.files && e.target.files[0];
    e.target.value = '';
    loadFile(file);
  };

  const toggleSample = () => {
    setSample(!sample);
    setView(!sample && action !== 'program' ? 'board' : 'sketch');
  };

  // Opens the picked port at the board's baud rate, runs `fn`, then always closes it.
  async function withBoardPort(fn) {
    abortRef.current = false;
    lostRef.current = false;
    setLost(false);
    setBusy(true);
    setProgress(null);
    setBars(null);
    let link = null;
    const onUnplug = () => { lostRef.current = true; setLost(true); };
    try {
      link = await SerialLink.request(OWNER, { baudRate: board.baud });
      link.port.addEventListener?.('disconnect', onUnplug);
      return await fn(link);
    } finally {
      link?.port.removeEventListener?.('disconnect', onUnplug);
      if (link) await link.close().catch(() => {});
      setProgress(null);
      setBusy(false);
    }
  }

  const runAction = async (link) => {
    const onProgress = (p) => {
      setProgress(p);
      setBars((prev) => ({ ...prev, [p.phase]: [p.done, p.total] }));
    };
    const opts = { onProgress, log: (s) => pushLog(s), shouldAbort: () => abortRef.current };
    if (action === 'program') {
      const r = await programBoard(link, board, image, opts);
      setStatus({
        kind: 'ok',
        lamp: 'Verified',
        text: `Verified: ${r.bytes} bytes written to ${board.name} and read back identical. The bootloader started the sketch.`
      });
      pushLog(`Verified ${r.bytes} bytes.`, 'success');
    } else if (action === 'verify') {
      const r = await verifyBoard(link, board, image, opts);
      setVerifyResult(r);
      setView('board');
      const text = r.match
        ? `Match: all ${r.compared} bytes of ${image.name} are on the board. Nothing was written.`
        : `Not a match: ${r.mismatches} of ${r.compared} bytes differ, first at ${hex(r.firstAddr)}. Nothing was written.`;
      setStatus({ kind: r.match ? 'ok' : 'err', lamp: r.match ? 'Match' : 'Mismatch', text });
      pushLog(text, r.match ? 'success' : 'error');
    } else {
      const data = await readBoardFlash(link, board, opts);
      setReadResult({ name: `${board.id}-flash`, data });
      setView('board');
      setStatus({
        kind: 'ok',
        lamp: 'Read OK',
        text: `Read ${data.length} bytes of flash from the board. This is what the bootloader returned; nothing was compared against a reference.`
      });
      pushLog(`Read ${data.length} bytes.`, 'success');
    }
  };

  const confirmWrite = () => confirmAction(
    `Write ${image.name} to ${board.name} and verify it?\n\nOnly the pages the sketch needs are rewritten (${pageBytes} bytes). The bootloader, fuses and EEPROM are not touched.`
  );

  // STK500v1 boards: one click. Choose the port, reset, sync, do the work.
  const runStk = async () => {
    if (action === 'program' && !confirmWrite()) return;
    setVerifyResult(null);
    setStatus({ kind: 'info', text: 'Choose the board\'s serial port in the browser picker.' });
    try {
      await withBoardPort(runAction);
    } catch (e) {
      fail(e);
    }
  };

  // AVR109 (Caterina): step 1 touches the port at 1200 baud; the board re-enumerates.
  // The write is confirmed here, because Caterina only waits a few seconds after the touch.
  const touchAvr = async () => {
    if (action === 'program') {
      if (!confirmWrite()) return;
      agreedRef.current = image;
    }
    setBusy(true);
    lostRef.current = false;
    setLost(false);
    setBars(null);
    setVerifyResult(null);
    setStatus({ kind: 'info', text: 'Choose the Arduino\'s normal serial port in the picker, to start the bootloader.' });
    let port = null;
    try {
      port = await requestPortFor(OWNER);
      pushLog(`Opening ${board.name} at 1200 baud and closing again to start the bootloader.`);
      await touchForBootloader(port);
      setWaiting(true);
      setStatus({
        kind: 'info',
        text: 'Bootloader requested. The board now shows up as a NEW serial port. Click step 2 and choose that port within a few seconds.'
      });
      pushLog('1200-baud touch sent. Waiting for the bootloader port.');
    } catch (e) {
      fail(e);
    } finally {
      if (port) releasePort(port, OWNER);
      setBusy(false);
    }
  };

  const runAvrStep2 = async () => {
    if (action === 'program' && agreedRef.current !== image) {
      if (!confirmWrite()) return;
      agreedRef.current = image;
    }
    setStatus({ kind: 'info', text: 'Choose the BOOTLOADER port (the new entry, not the one from step 1).' });
    try {
      await withBoardPort(async (link) => {
        await runAction(link);
        setWaiting(false);
        agreedRef.current = null;
      });
    } catch (e) {
      fail(e);
    }
  };

  const stopRun = () => {
    abortRef.current = true;
    pushLog('Stop requested. The run ends at the next page.');
  };

  const copy = (text) => navigator.clipboard?.writeText(text);

  const runTitle = sample ? SAMPLE_REASON
    : !hasSerial ? 'Web Serial needs Chrome or Edge on desktop.'
      : action !== 'read' && !image ? 'Load a .hex or .bin first.' : planError || '';
  let primary;
  if (!isAvr109) {
    primary = <ToolbarButton variant="primary" icon={RUN_ICON[action]} label={RUN_LABEL[action]} onClick={runStk} disabled={!canRun} title={runTitle} />;
  } else if (!waiting) {
    primary = <ToolbarButton variant="primary" icon={Usb} label="Step 1: start bootloader (1200-baud touch)" onClick={touchAvr} disabled={!canRun} title={runTitle} />;
  } else {
    primary = <ToolbarButton variant="primary" icon={Upload} label={`Step 2: choose bootloader port and ${action}`} onClick={runAvrStep2} disabled={!canRun} title={runTitle} />;
  }

  const actions = (
    <>
      {primary}
      {isAvr109 && waiting && <ToolbarButton icon={X} label="Cancel" onClick={() => { setWaiting(false); setStatus(null); }} disabled={busy} />}
      {busy && <ToolbarButton variant="danger" icon={Square} label="Stop" onClick={stopRun} />}
      <ToolbarButton icon={FlaskConical} label={sample ? 'Exit sample' : 'Sample board'} onClick={toggleSample} disabled={busy || waiting} />
    </>
  );

  const toolbar = (
    <div role="toolbar" aria-label="Upload settings" className="flex flex-wrap items-center gap-x-2 gap-y-1.5">
      <label className={`flex max-w-full items-center gap-2 rounded-md border bg-slate-950 pl-2 ${a.border}`}>
        <Cpu className={`h-4 w-4 shrink-0 ${a.text}`} aria-hidden="true" />
        <select
          aria-label="Board preset"
          value={sample ? SAMPLE_BOARD_ID : boardId}
          onChange={(e) => onBoardChange(e.target.value)}
          disabled={busy || sample}
          title={sample ? SAMPLE_REASON : 'Board preset'}
          className="min-w-0 max-w-full bg-slate-950 py-1.5 pr-1 text-xs font-bold text-slate-100"
        >
          {ARDUINO_BOARD_IDS.map((id) => <option key={id} value={id}>{ARDUINO_BOARDS[id].name}</option>)}
        </select>
      </label>
      <ToolbarSeparator />
      {ACTIONS.map(([key, label, icon]) => (
        <ToolbarButton key={key} icon={icon} label={label} active={action === key} onClick={() => onActionChange(key)} disabled={busy} />
      ))}
      <ToolbarSeparator />
      <ToolbarButton icon={FolderOpen} label="Load .hex or .bin" onClick={() => fileRef.current?.click()} disabled={busy || sample} title={sample ? SAMPLE_REASON : 'Open a compiled sketch'} />
      <input ref={fileRef} type="file" accept=".hex,.bin" aria-label="Sketch file" className="hidden" onChange={onFile} disabled={busy || sample} />
    </div>
  );

  const boardData = action === 'read' ? readResult?.data : action === 'verify' ? verifyResult?.data : readResult?.data || verifyResult?.data;
  const boardBase = boardData && boardData === verifyResult?.data ? verifyResult.start : 0;
  const views = [['sketch', 'Sketch hex'], ['board', 'Board flash'], ['cli', 'avrdude']];

  return (
    <ProductShell
      title="Arduino Bootloader Uploader"
      subtitle="Upload, verify and read back sketches over the board's own serial bootloader"
      icon={Cpu}
      accent="orange"
      surface="grid"
      brand="AVR-BOOT"
      status={arduinoLamp({ sample, hasSerial, lost, busy, progress, waiting, status, image, planError })}
      actions={actions}
      toolbar={toolbar}
      footer={(
        <>
          <span>{board.name}</span>
          <span>{isAvr109 ? 'AVR109' : `STK500v1 at ${board.baud}`}</span>
          <span>Never writes fuses, EEPROM or the bootloader. For ISP use the AVR ISP tool.</span>
        </>
      )}
    >
      {sample && <DemoBanner>Sample board: the sketch, output and flash contents are made up. No serial port is used.</DemoBanner>}
      {!hasSerial && !sample && (
        <div className="flex shrink-0 gap-2 rounded border border-amber-500/50 bg-amber-500/10 p-2 text-amber-200">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          Web Serial is not available here. Use Chrome or Edge on desktop, from https:// or localhost.
        </div>
      )}

      <FlashMap board={board} usage={usage} hasImage={!!image} />

      <div
        className={`grid shrink-0 grid-cols-1 overflow-hidden rounded-lg border bg-slate-950 @md:min-h-[13rem] @md:flex-1 @md:basis-0 @md:grid-cols-[17rem_minmax(0,1fr)] @md:grid-rows-[minmax(0,1fr)] ${dragging ? a.border : 'border-slate-800'}`}
        onDragOver={(e) => { e.preventDefault(); if (!busy && !sample) setDragging(true); }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => { e.preventDefault(); setDragging(false); loadFile(e.dataTransfer.files?.[0]); }}
      >
        <aside className="flex min-h-0 min-w-0 flex-col gap-3 overflow-auto border-b border-slate-800 bg-slate-900/60 p-3 @md:border-b-0 @md:border-r">
          <div>
            <h3 className={`${HEADING} mb-1`}>Sketch</h3>
            {image ? (
              <div className="leading-relaxed">
                <div className={`break-all text-sm font-bold ${a.text}`}>{image.name}</div>
                <div className="text-slate-100">{image.type}, {image.data.length} bytes</div>
                <div className="text-slate-300">{hex(image.startAddress || 0)} to {hex(usage.end)}</div>
                {!!pageBytes && <div className="text-slate-300">{pageBytes / board.pageSize} pages ({pageBytes} bytes) to write</div>}
              </div>
            ) : (
              <div className="text-slate-300">No file loaded.</div>
            )}
            {fileError && !sample && <div role="alert" className="mt-1 leading-relaxed text-rose-300">{fileError}</div>}
            {planError && <div role="alert" className="mt-1 leading-relaxed text-rose-300">{planError}</div>}
          </div>
          <div>
            <h3 className={`${HEADING} mb-1`}>Board</h3>
            <BoardFacts board={board} />
          </div>
          {isAvr109 && (
            <p className="leading-relaxed text-slate-300">
              Caterina boards need two port picks. The 1200-baud touch restarts the board as a new serial port: choose
              that bootloader port in step 2.
            </p>
          )}
        </aside>

        <div className="flex min-h-0 min-w-0 flex-col">
          <div role="tablist" aria-label="Viewer" className="flex shrink-0 flex-wrap border-b border-slate-800 bg-slate-900/70">
            {views.map(([key, label]) => (
              <button
                key={key}
                type="button"
                role="tab"
                aria-selected={view === key}
                onClick={() => setView(key)}
                className={`border-b-2 px-3 py-1.5 font-bold uppercase tracking-wide ${view === key ? `border-current ${a.text}` : 'border-transparent text-slate-300 hover:text-slate-50'}`}
              >
                {label}
              </button>
            ))}
          </div>
          <div className="flex min-h-[16rem] flex-col gap-2 p-3 @md:min-h-0 @md:flex-1 @md:overflow-auto">
            {view === 'sketch' && (image ? (
              <HexView data={image.data} base={image.startAddress || 0} />
            ) : (
              <EmptyState
                icon={Cpu}
                title="Load a compiled sketch"
                body="Drop a .hex or .bin here. In the Arduino IDE, Sketch > Export Compiled Binary writes the .hex next to your sketch. Then plug in the board."
                action={<>
                  <ToolbarButton icon={FolderOpen} label="Choose file" onClick={() => fileRef.current?.click()} />
                  <ToolbarButton icon={FlaskConical} label="Load sample board" onClick={toggleSample} />
                </>}
              />
            ))}
            {view === 'board' && (boardData ? (
              <>
                {readResult && boardData === readResult.data && (
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-slate-100">Read-back: {readResult.data.length} bytes</span>
                    <ToolbarButton icon={Download} label="Save .bin" onClick={() => download(`${readResult.name}-readback.bin`, readResult.data)} />
                    <ToolbarButton icon={Download} label="Save .hex" onClick={() => download(`${readResult.name}-readback.hex`, toIntelHex(readResult.data, 0), 'text/plain')} />
                  </div>
                )}
                {boardData === verifyResult?.data && (
                  <div className={verifyResult.match ? 'text-emerald-300' : 'text-rose-300'}>
                    {verifyResult.match ? 'No differences from the sketch file.' : `${verifyResult.mismatches} bytes differ from the sketch file (highlighted).`}
                  </div>
                )}
                <HexView
                  data={boardData}
                  base={boardBase}
                  expected={image?.data}
                  expectedBase={image?.startAddress || 0}
                  jumpTo={boardData === verifyResult?.data ? verifyResult.firstAddr : null}
                />
              </>
            ) : (
              <EmptyState
                icon={Download}
                title="Nothing read from a board yet"
                body="Run Read flash back to dump the whole flash, or Verify only to compare the board with your file."
              />
            ))}
            {view === 'cli' && (
              <div className="flex flex-col gap-2">
                <h3 className={HEADING}>Same job with avrdude</h3>
                <pre aria-label="avrdude command" className="whitespace-pre-wrap break-all rounded border border-slate-700 bg-slate-900 p-3 text-slate-100">{command}</pre>
                <div><ToolbarButton icon={Copy} label="Copy command" onClick={() => copy(command)} /></div>
                <p className="leading-relaxed text-slate-300">
                  Replace PORT with your port (for example COM5 or /dev/ttyUSB0).
                  {isAvr109 ? ' On a Caterina board do the 1200-baud touch first and use the bootloader port.' : ''}
                  {action === 'program' ? ' -D skips the chip erase; the bootloader erases each page as it writes.' : ''}
                </p>
              </div>
            )}
          </div>
        </div>
      </div>

      <OutputConsole
        status={status}
        bars={bars}
        lines={lines}
        onCopy={() => copy(lines.join('\n'))}
        onSave={() => download(sample ? 'sample-upload-log.txt' : 'arduino-upload-log.txt', `${lines.join('\n')}\n`, 'text/plain')}
        onClear={sample ? undefined : () => setLogLines([])}
      />
    </ProductShell>
  );
}
