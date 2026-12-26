import React, { useState, useRef, useCallback, useEffect, useMemo } from 'react';
import { CheckCheck, Download, Eraser, FileUp, FlaskConical, LogOut, Power, Trash2, Upload, Usb, Zap } from 'lucide-react';
import { DfuDevice, discoverDfuInterface } from '../../utils/dfuDriver';
import {
  DEFAULT_TARGET_ADDRESS,
  addr,
  cortexVectors,
  crc32,
  fmtSize,
  hex,
  id4,
  isRelocatable,
  loadFirmware,
  parseAddress,
  planDownload,
  resolveElements
} from '../../utils/dfuImage';
import { actionReasons, downloadElements, eraseSectors, lampFor, verifyElements, watchUnplug, SAMPLE_REASON } from '../../utils/dfuSession';
import { SAMPLE_DEVICE, SAMPLE_FILE_NAME, buildSampleDfu } from '../../data/samples/dfuSample';
import { ProductShell, Toolbar, ToolbarButton, ToolbarSeparator, SplitPane, EmptyState } from '../common/product';
import { DemoBanner } from '../common/DemoNotice';
import { confirmAction, record } from '../../utils/sessionLog';
import { DeviceCard, MemoryMap, SectorTable, Facts, Section, HexPane, LogPane, FIELD, SMALL } from './dfu/views';

const KIND_LABEL = {
  bin: 'Raw binary',
  dfu: 'Binary with DFU suffix',
  dfuse: 'DfuSe container',
  hex: 'Intel HEX',
  elf: 'ELF (loadable segments)'
};

const saveBin = (data, name) => {
  const url = URL.createObjectURL(new Blob([data], { type: 'application/octet-stream' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};

export default function DfuFlasher() {
  const [device, setDevice] = useState(null); // raw USBDevice (or the sample description)
  const [dfu, setDfu] = useState(null); // DfuDevice driver instance
  const [ifaceInfo, setIfaceInfo] = useState(null);
  const [sample, setSample] = useState(false);
  const [dfuStatus, setDfuStatus] = useState(null); // last DFU_GETSTATUS
  const [altIndex, setAltIndex] = useState(0);
  const [connecting, setConnecting] = useState(false);
  const [job, setJob] = useState(null); // { label, done, total }
  const [outcome, setOutcome] = useState(null); // { state: 'ready'|'error', text }
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  const [firmware, setFirmware] = useState(null);
  const [targetOverride, setTargetOverride] = useState(''); // '' = the file's or region's address
  const [erasePageSize, setErasePageSize] = useState('2048');
  const [massErase, setMassErase] = useState(false);
  const [verifyAfter, setVerifyAfter] = useState(true);
  const [leaveAfter, setLeaveAfter] = useState(true);
  const [readLength, setReadLength] = useState('65536');
  const [readAddress, setReadAddress] = useState('0x08000000');
  const [readBack, setReadBack] = useState(null); // { address, data }

  const [states, setStates] = useState({}); // "alt:sectorStart" -> state
  const [picked, setPicked] = useState(() => new Set()); // sector addresses chosen for erase
  const [tab, setTab] = useState('hex');
  const [hexSource, setHexSource] = useState('file0');
  const [jump, setJump] = useState(null);
  const [log, setLog] = useState([]);

  const fileInput = useRef(null);
  const deviceRef = useRef(null);
  const leaving = useRef(false);

  const addLog = useCallback((msg, kind = 'info') => {
    record('DFU', kind, msg);
    const ts = new Date().toLocaleTimeString();
    setLog((prev) => [...prev.slice(-199), { ts, msg, kind }]);
  }, []);

  const webUsbAvailable = typeof navigator !== 'undefined' && 'usb' in navigator;
  const alternates = ifaceInfo?.alternates || [];
  const selectedAlt = alternates[altIndex] || null;
  const region = selectedAlt?.region || null;
  const runtimeOnly = Boolean(ifaceInfo?.runtimeOnly);
  const stLikely = ifaceInfo?.bcdDFU === 0x011a;
  const dfuseMode = Boolean(region) || stLikely || firmware?.kind === 'dfuse';
  const busy = Boolean(job) || connecting;
  const attrs = ifaceInfo?.attributes || {};

  // --- What the file would do to this device ---------------------------------
  const resolved = useMemo(() => {
    try {
      // Plain DFU 1.1 has no addresses, so a raw image is shown from 0.
      const plain = Boolean(dfu) && !dfuseMode && ['bin', 'dfu'].includes(firmware?.kind);
      return { elements: resolveElements(firmware, { override: plain ? '0' : targetOverride, alternates, selected: selectedAlt }) };
    } catch (err) {
      return { elements: [], problem: err.message };
    }
  }, [firmware, targetOverride, ifaceInfo, altIndex, dfu, dfuseMode]); // eslint-disable-line react-hooks/exhaustive-deps

  const planned = useMemo(() => {
    try {
      return { plan: planDownload(resolved.elements) };
    } catch (err) {
      return { plan: [], problem: err.message };
    }
  }, [resolved]);
  const fileProblem = resolved.problem || planned.problem || '';
  const covered = useMemo(() => new Set(planned.plan.map((p) => `${p.alternate}:${p.sector.start}`)), [planned]);

  // --- Device bookkeeping ----------------------------------------------------
  const reset = useCallback(() => {
    deviceRef.current = null;
    setDevice(null);
    setDfu(null);
    setIfaceInfo(null);
    setDfuStatus(null);
    setAltIndex(0);
    setStates({});
    setPicked(new Set());
    setReadBack(null);
    setHexSource('file0');
    setOutcome(null);
    setJob(null);
  }, []);

  useEffect(() => watchUnplug(typeof navigator !== 'undefined' ? navigator.usb : null, device, () => {
    if (deviceRef.current !== device) return;
    const expected = leaving.current;
    reset();
    setNotice(expected ? 'The device left DFU mode and dropped off the bus, as expected.' : 'The device was unplugged.');
    addLog(expected ? 'Device reset out of DFU mode.' : 'Device unplugged.', expected ? 'info' : 'err');
  }), [device, reset, addLog]);

  // Release the claimed interface if the tool is closed.
  useEffect(() => () => { deviceRef.current?.close?.().catch(() => {}); }, []);

  const refreshStatus = async (driver) => {
    try {
      const s = await driver.getStatus();
      if (deviceRef.current === driver.device) setDfuStatus(s);
    } catch {
      /* the device may already have reset */
    }
  };

  const applyRegion = (alt) => {
    if (!alt?.region) return;
    setReadAddress(addr(alt.region.start));
    setReadLength(String(alt.region.end - alt.region.start));
  };

  const connect = async () => {
    if (!webUsbAvailable || sample) return;
    setConnecting(true);
    setError('');
    setNotice('');
    let dev = null;
    try {
      // Filter to the DFU interface class so the chooser lists DFU devices,
      // including composite devices that carry a DFU interface.
      dev = await navigator.usb.requestDevice({ filters: [{ classCode: 0xfe, subclassCode: 0x01 }] });
      await dev.open();
      if (!dev.configuration) await dev.selectConfiguration(1);
      const info = await discoverDfuInterface(dev);
      if (!info) {
        await dev.close();
        setError('Device opened but exposes no DFU interface. Is it in bootloader/DFU mode?');
        addLog('No DFU (class 0xFE / subclass 0x01) interface found on this device.', 'err');
        return;
      }
      await dev.claimInterface(info.interfaceNumber);
      const alts = (info.alternates || []).filter((a) => a.interfaceNumber === info.interfaceNumber);
      const first = Math.max(0, alts.findIndex((a) => a.alternate === info.alternate));
      info.alternates = alts;
      if (info.alternate) {
        try {
          await dev.selectAlternateInterface(info.interfaceNumber, info.alternate);
        } catch {
          /* some devices reject SET_INTERFACE on single-alt descriptors */
        }
      }
      const driver = new DfuDevice(dev, info.interfaceNumber, {
        transferSize: info.transferSize,
        dfuse: Boolean(alts[first]?.region) || info.bcdDFU === 0x011a,
        log: (m) => addLog(m)
      });
      reset();
      deviceRef.current = dev;
      leaving.current = false;
      setDevice(dev);
      setDfu(driver);
      setIfaceInfo(info);
      setAltIndex(first);
      applyRegion(alts[first]);
      addLog(
        `Connected: ${dev.productName || 'Unknown'} (${id4(dev.vendorId)}:${id4(dev.productId)}), ` +
          `DFU ${info.bcdDFU ? hex(info.bcdDFU, 4) : '1.1'}, transferSize=${info.transferSize}`,
        'ok'
      );
      if (info.runtimeOnly) {
        addLog('Device exposes only a DFU runtime interface (protocol 1); download is not possible.', 'err');
      } else {
        await refreshStatus(driver);
      }
    } catch (err) {
      dev?.close?.().catch(() => {});
      setError(err.message || 'Connection cancelled');
      addLog(`Connect failed: ${err.message}`, 'err');
    } finally {
      setConnecting(false);
    }
  };

  const disconnect = async () => {
    const dev = deviceRef.current;
    reset();
    setNotice('');
    setError('');
    try {
      await dev?.close?.();
    } catch {
      /* already gone */
    }
  };

  // --- Sample device -----------------------------------------------------------
  const loadSample = () => {
    reset();
    setSample(true);
    setError('');
    setNotice('');
    setDevice(SAMPLE_DEVICE);
    setIfaceInfo(SAMPLE_DEVICE.info);
    setDfuStatus({ status: 0, statusText: 'OK', state: 2, stateText: 'dfuIDLE' });
    applyRegion(SAMPLE_DEVICE.info.alternates[0]);
    setFirmware(loadFirmware(SAMPLE_FILE_NAME, buildSampleDfu()));
    setTargetOverride('');
    addLog('Sample device and sample image loaded. No hardware is involved.');
  };

  const exitSample = () => {
    reset();
    setSample(false);
    setFirmware((f) => (f?.name === SAMPLE_FILE_NAME ? null : f));
    addLog('Sample device removed.');
  };

  // --- Alt settings and sector selection ----------------------------------------
  const selectAlt = async (idx) => {
    const alt = alternates[idx];
    if (!alt || !device) return;
    try {
      if (!sample) await device.selectAlternateInterface(alt.interfaceNumber, alt.alternate);
      setAltIndex(idx);
      setPicked(new Set());
      if (dfu) dfu.dfuse = Boolean(alt.region) || stLikely;
      applyRegion(alt);
      addLog(`Selected alt ${alt.alternate}: ${alt.name || '(unnamed)'}`);
      if (alt.layoutError) addLog(`Layout not parsed: ${alt.layoutError}`, 'err');
    } catch (err) {
      addLog(`Could not select alt ${alt.alternate}: ${err.message}`, 'err');
    }
  };

  const togglePick = (start) =>
    setPicked((p) => {
      const next = new Set(p);
      if (!next.delete(start)) next.add(start);
      return next;
    });

  // --- Firmware file --------------------------------------------------------------
  const openFile = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setError('');
    setOutcome(null);
    setStates({});
    setTargetOverride('');
    setHexSource('file0');
    setTab('hex');
    try {
      const fw = loadFirmware(file.name, new Uint8Array(await file.arrayBuffer()));
      setFirmware(fw);
      addLog(`Loaded ${fw.name}: ${KIND_LABEL[fw.kind]}, ${fw.fileSize} bytes, ${fw.segments.length} segment(s)`, 'ok');
      if (fw.suffix.present) {
        addLog(
          `DFU suffix: ${id4(fw.suffix.idVendor)}:${id4(fw.suffix.idProduct)}, CRC ${fw.suffix.valid ? 'OK' : 'MISMATCH'}`,
          fw.suffix.valid ? 'info' : 'err'
        );
      }
    } catch (err) {
      setFirmware(null);
      setError(`Could not read ${file.name}: ${err.message}`);
      addLog(`Could not parse ${file.name}: ${err.message}`, 'err');
    }
  };

  const clearFile = () => {
    setFirmware(null);
    setStates({});
    setOutcome(null);
    setError('');
    setTargetOverride('');
  };

  // --- Operations -------------------------------------------------------------------
  /** Run one device operation with progress, lamp and unplug handling. */
  const run = async (label, work) => {
    const driver = dfu;
    const dev = deviceRef.current;
    if (!driver || !dev) return;
    setError('');
    setNotice('');
    setOutcome(null);
    leaving.current = false;
    setJob({ label, done: 0, total: 0 });
    try {
      const text = await work(driver, dev);
      if (text && deviceRef.current === dev) setOutcome({ state: 'ready', text });
    } catch (err) {
      addLog(`✗ ${label} failed: ${err.message}`, 'err');
      if (deviceRef.current === dev) {
        setOutcome({ state: 'error', text: `${label} failed` });
        setError(`${label} failed: ${err.message}`);
        setStates((s) => Object.fromEntries(Object.entries(s).map(([k, v]) => [k, v === 'erasing' ? 'failed' : v])));
      }
    } finally {
      if (deviceRef.current === dev) {
        setJob(null);
        if (!leaving.current) await refreshStatus(driver);
      }
    }
  };

  const switchAlt = async (driver, dev, alt) => {
    if (!alt) return;
    await dev.selectAlternateInterface(alt.interfaceNumber, alt.alternate);
    driver.dfuse = Boolean(alt.region) || stLikely || firmware?.kind === 'dfuse';
    setAltIndex(Math.max(0, alternates.findIndex((a) => a.alternate === alt.alternate)));
  };

  /** Colour the sectors an element has reached; `failedAt` marks just that one. */
  const markRange = (el, upTo, state, failedAt) => {
    const sectors = el.alt?.region?.sectors;
    if (!sectors) return;
    const done = el.address + upTo;
    const end = el.address + el.data.length;
    setStates((prev) => {
      const next = { ...prev };
      for (const s of sectors) {
        if (s.start + s.size <= el.address || s.start >= end) continue;
        const hit = failedAt === undefined ? done >= Math.min(end, s.start + s.size) : failedAt >= s.start && failedAt < s.start + s.size;
        if (hit) next[`${el.alternate}:${s.start}`] = state;
      }
      return next;
    });
  };

  const transferContext = (driver, dev, elements) => ({
    driver,
    elements,
    switchAlt: (alt) => switchAlt(driver, dev, alt),
    log: addLog,
    progress: (label, done, total) => setJob({ label, done, total }),
    mark: markRange,
    onErase: (el, sector, done) => setStates((p) => ({ ...p, [`${el.alternate}:${sector.start}`]: done ? 'erased' : 'erasing' })),
    onLeaving: () => { leaving.current = true; }
  });

  const confirmFile = () => {
    const sfx = firmware.suffix;
    if (!sfx.present) return true;
    if (!sfx.valid && !confirmAction(
      'The DFU suffix CRC does not match: the file is damaged or was edited.\n\nDownload it anyway?', 'DFU'
    )) return false;
    const mismatch =
      (sfx.idVendor !== 0xffff && sfx.idVendor !== device.vendorId) ||
      (sfx.idProduct !== 0xffff && sfx.idProduct !== device.productId);
    return !mismatch || confirmAction(
      `Firmware suffix targets ${id4(sfx.idVendor)}:${id4(sfx.idProduct)} but the connected device is ` +
        `${id4(device.vendorId)}:${id4(device.productId)}.\n\nFlashing mismatched firmware can brick the device. Continue anyway?`,
      'DFU'
    );
  };

  const download = async () => {
    if (!dfu || !firmware || fileProblem) return;
    if (!confirmFile()) {
      addLog('Download aborted by user.', 'err');
      return;
    }
    const elements = resolved.elements;
    const useDfuse = dfuseMode || dfu.dfuse;
    const pageSize = parseInt(erasePageSize, 10) || 0;
    const noLayout = useDfuse && elements.some((el) => !el.alt?.region);
    if (massErase && noLayout && !confirmAction(
      'MASS ERASE wipes the ENTIRE flash of the device, including any stored settings.\n\nContinue?', 'DFU'
    )) {
      addLog('Download aborted by user (mass erase declined).', 'err');
      return;
    }
    if (!confirmAction(
      `Write ${fmtSize(elements.reduce((a, e) => a + e.data.length, 0))} from ${firmware.name} to the device?\n\n` +
        'The flash it covers is erased first and cannot be recovered.', 'DFU'
    )) return;

    setStates({});
    await run('Download', async (driver, dev) => {
      driver.dfuse = useDfuse;
      await downloadElements({
        ...transferContext(driver, dev, elements),
        dfuse: useDfuse,
        massErase,
        pageSize,
        verify: verifyAfter,
        leave: leaveAfter
      });
      return 'DOWNLOAD DONE';
    });
  };

  const verifyOnly = () =>
    run('Verify', async (driver, dev) => {
      await verifyElements(transferContext(driver, dev, resolved.elements));
      return 'VERIFY OK';
    });

  const upload = () => {
    const length = Number(String(readLength).trim());
    const address = parseAddress(readAddress);
    if (!Number.isInteger(length) || length <= 0 || length > 64 * 1024 * 1024) {
      setError('Enter an upload length in bytes (1 to 67108864).');
      return undefined;
    }
    if (dfu?.dfuse && address === null) {
      setError(`"${readAddress}" is not a hex address.`);
      return undefined;
    }
    return run('Upload', async (driver) => {
      addLog(`Reading ${length} bytes${driver.dfuse ? ` from ${addr(address)}` : ''}…`);
      const data = await driver.upload(length, ({ read, total }) => setJob({ label: 'Upload', done: read, total }), { address });
      const start = driver.dfuse ? address : 0;
      setReadBack({ address: start, data });
      setHexSource('device');
      setTab('hex');
      if (region) markRange({ alt: selectedAlt, alternate: selectedAlt.alternate, address: start, data }, data.length, 'read');
      saveBin(data, `dfu-read-${driver.dfuse ? start.toString(16) + '-' : ''}${data.length}.bin`);
      addLog(`✓ Read ${data.length} bytes.${data.length < length ? ` The device ended early (asked for ${length}).` : ''}`, 'ok');
      return 'UPLOAD DONE';
    });
  };

  const eraseSectors = () => {
    const sectors = (region?.sectors || []).filter((s) => picked.has(s.start) && s.erasable);
    if (!sectors.length) return undefined;
    const bytes = sectors.reduce((a, s) => a + s.size, 0);
    if (!confirmAction(
      `Erase ${sectors.length} sector(s), ${fmtSize(bytes)}, starting at ${addr(sectors[0].start)}?\n\nTheir contents cannot be recovered.`, 'DFU'
    )) return undefined;
    return run('Erase', async (driver) => {
      await eraseSectors({
        driver,
        sectors,
        log: addLog,
        progress: (label, done, total) => setJob({ label, done, total }),
        onSector: (s, state) => setStates((p) => ({ ...p, [`${selectedAlt.alternate}:${s.start}`]: state }))
      });
      setPicked(new Set());
      return 'ERASE DONE';
    });
  };

  const leave = () =>
    run('Leave', async (driver) => {
      const address = resolved.elements[0]?.address ?? region?.start ?? DEFAULT_TARGET_ADDRESS;
      leaving.current = true;
      await driver.dfuseLeave(address);
      addLog(`✓ Leave sent: the device jumps to ${addr(address)}.`, 'ok');
      return 'LEFT DFU MODE';
    });

  const detach = async () => {
    try {
      await dfu.detach(1000);
      addLog('DFU_DETACH sent. The device should re-enumerate in DFU mode; select it again.', 'ok');
    } catch (err) {
      addLog(`Detach failed: ${err.message}`, 'err');
    }
    await disconnect();
    setNotice('Detach sent. Wait for the device to re-enumerate, then click Select DFU Device again.');
  };

  const why = actionReasons({
    sample, connected: Boolean(dfu), runtimeOnly, busy, hasFile: Boolean(firmware), fileProblem, attrs, region,
    dfuse: dfuseMode || Boolean(dfu?.dfuse), picked: picked.size
  });
  const lamp = lampFor({
    sample, connecting, job, runtimeOnly, outcome, connected: Boolean(dfu), dfuState: dfuStatus?.stateText, error
  });

  // Exactly one primary action for the state.
  const primary = runtimeOnly ? 'detach' : !device ? 'connect' : !firmware || sample ? 'open' : 'download';
  const open = () => fileInput.current?.click();

  const actions = (
    <>
      {sample ? (
        <ToolbarButton icon={FlaskConical} label="Exit sample" onClick={exitSample} />
      ) : (
        !device && <ToolbarButton icon={FlaskConical} label="Load sample" onClick={loadSample} disabled={connecting} />
      )}
      {!device || sample ? (
        <ToolbarButton
          icon={Usb}
          label="Select DFU Device"
          variant={primary === 'connect' ? 'primary' : 'ghost'}
          onClick={connect}
          disabled={!webUsbAvailable || connecting || sample}
          title={sample ? SAMPLE_REASON : !webUsbAvailable ? 'WebUSB is not available in this browser.' : undefined}
        />
      ) : (
        <ToolbarButton icon={Power} label="Disconnect" onClick={disconnect} disabled={Boolean(job)} />
      )}
    </>
  );

  const toolbar = (
    <Toolbar>
      <ToolbarButton icon={FileUp} label="Open file" variant={primary === 'open' ? 'primary' : 'ghost'} onClick={open} disabled={busy} />
      <ToolbarButton icon={Zap} label="Download" variant={primary === 'download' ? 'primary' : 'ghost'} onClick={download} disabled={Boolean(why.download)} title={why.download || 'Erase, write and (optionally) verify the file'} />
      <ToolbarButton icon={CheckCheck} label="Verify" onClick={verifyOnly} disabled={Boolean(why.verify)} title={why.verify || 'Read back and compare with the file, writing nothing'} />
      <ToolbarButton icon={Upload} label="Upload" onClick={upload} disabled={Boolean(why.upload)} title={why.upload || 'Read device memory and save it as .bin'} />
      <ToolbarButton icon={Eraser} label={picked.size ? `Erase ${picked.size}` : 'Erase sectors'} variant={picked.size ? 'danger' : 'ghost'} onClick={eraseSectors} disabled={Boolean(why.erase)} title={why.erase || 'Erase the picked sectors'} />
      <ToolbarButton icon={LogOut} label="Leave DFU" onClick={leave} disabled={Boolean(why.leave)} title={why.leave || 'Jump to the application'} />
      <ToolbarSeparator />
      <label className="inline-flex items-center gap-1.5 text-xs text-slate-200">
        <input type="checkbox" checked={verifyAfter} onChange={(e) => setVerifyAfter(e.target.checked)} className="accent-cyan-500" />
        Verify after write
      </label>
      <label className="inline-flex items-center gap-1.5 text-xs text-slate-200">
        <input type="checkbox" checked={leaveAfter} onChange={(e) => setLeaveAfter(e.target.checked)} className="accent-cyan-500" />
        Run application after
      </label>
      {/* With a sector layout only the covered sectors are erased, so mass erase does not apply. */}
      <label
        className={`inline-flex items-center gap-1.5 text-xs ${region ? 'text-slate-400' : 'text-rose-300'}`}
        title={region ? 'Not used: this memory reports its sector layout, so only the sectors the file covers are erased.' : 'Wipes the whole flash; asks to confirm'}
      >
        <input type="checkbox" checked={massErase && !region} disabled={Boolean(region)} onChange={(e) => setMassErase(e.target.checked)} className="accent-rose-500" />
        Mass erase
      </label>
    </Toolbar>
  );

  // --- Panes ----------------------------------------------------------------------------
  const sfx = firmware?.suffix;
  const vectors = resolved.elements[0] && cortexVectors(resolved.elements[0].data, resolved.elements[0].address);
  const totalBytes = firmware?.segments.reduce((a, s) => a + s.data.length, 0) || 0;

  const filePane = (
    <div className="flex min-w-0 flex-col gap-3 pr-1">
      <Section
        title="File"
        actions={firmware && (
          <button type="button" className={SMALL} onClick={clearFile} disabled={busy}>
            <Trash2 className="h-3.5 w-3.5" /> Clear
          </button>
        )}
      >
        {!firmware ? (
          <p className="text-xs text-slate-300">
            No file. Open a <b className="text-slate-100">.dfu</b>, <b className="text-slate-100">.bin</b>,{' '}
            <b className="text-slate-100">.hex</b> or <b className="text-slate-100">.elf</b>; it is read here and never leaves the browser.
          </p>
        ) : (
          <>
            <Facts
              rows={[
                ['Name', firmware.name],
                ['Format', KIND_LABEL[firmware.kind]],
                ['Data', `${totalBytes.toLocaleString('en-US')} bytes in ${firmware.segments.length} segment(s)`],
                vectors && ['Vector table', `SP ${addr(vectors.sp)}, reset ${addr(vectors.reset)}`],
                sfx.present && ['DFU suffix', sfx.valid ? 'CRC OK' : 'CRC MISMATCH', sfx.valid ? 'text-emerald-300' : 'text-rose-300'],
                sfx.present && ['Suffix VID:PID', `${id4(sfx.idVendor)}:${id4(sfx.idProduct)}`],
                sfx.present && ['bcdDevice / bcdDFU', `${hex(sfx.bcdDevice, 4)} / ${hex(sfx.bcdDFU, 4)}`],
                sfx.present && ['Stored CRC', hex(sfx.crcStored, 8)]
              ]}
            />
            <table className="mt-2 w-full text-xs">
              <thead>
                <tr className="border-b border-slate-700 text-left text-slate-300">
                  <th className="py-0.5 font-bold">Alt</th>
                  <th className="font-bold">Address</th>
                  <th className="text-right font-bold">Size</th>
                  <th className="pl-3 font-bold">CRC-32</th>
                </tr>
              </thead>
              <tbody>
                {firmware.segments.map((s, i) => (
                  <tr key={i} className="border-b border-slate-800/70 text-slate-100">
                    <td className="py-0.5">{resolved.elements[i]?.alternate ?? s.alternate ?? '-'}</td>
                    <td className="text-cyan-300">{addr(resolved.elements[i]?.address ?? s.address ?? DEFAULT_TARGET_ADDRESS)}</td>
                    <td className="text-right tabular-nums">{fmtSize(s.data.length)}</td>
                    <td className="pl-3 tabular-nums">{hex(crc32(s.data), 8)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </>
        )}
        {fileProblem && firmware && <p role="alert" className="mt-1 text-xs text-rose-300">{fileProblem}</p>}
      </Section>

      <Section title="Addresses">
        <div className="flex flex-wrap items-end gap-2">
          {isRelocatable(firmware) && (dfuseMode || !dfu) && (
            <label className="text-xs text-slate-300">
              Target address
              <input
                value={targetOverride}
                onChange={(e) => setTargetOverride(e.target.value)}
                placeholder={addr(firmware.segments[0].address ?? region?.start ?? DEFAULT_TARGET_ADDRESS)}
                className={`${FIELD} block w-32`}
              />
            </label>
          )}
          {dfuseMode && !region && (
            <label className="text-xs text-slate-300">
              Erase page size (bytes)
              <input value={erasePageSize} onChange={(e) => setErasePageSize(e.target.value)} className={`${FIELD} block w-32`} />
            </label>
          )}
          <label className="text-xs text-slate-300">
            Upload from
            <input value={readAddress} onChange={(e) => setReadAddress(e.target.value)} disabled={!dfuseMode && Boolean(dfu) && !dfu.dfuse} className={`${FIELD} block w-32`} />
          </label>
          <label className="text-xs text-slate-300">
            Upload length (bytes)
            <input value={readLength} onChange={(e) => setReadLength(e.target.value)} className={`${FIELD} block w-28`} />
          </label>
        </div>
      </Section>
    </div>
  );

  const hexSources = [
    ...resolved.elements.map((e, i) => ({ key: `file${i}`, label: `File @ ${addr(e.address)}`, address: e.address, data: e.data })),
    ...(readBack ? [{ key: 'device', label: `Device @ ${addr(readBack.address)}`, address: readBack.address, data: readBack.data, saveable: true }] : [])
  ];
  const activeSource = hexSources.find((s) => s.key === hexSource) || hexSources[0];
  const byteAt = (list, address) => {
    const hit = list.find((s) => address >= s.address && address < s.address + s.data.length);
    return hit ? hit.data[address - hit.address] : undefined;
  };
  const others = hexSources.filter((s) => (activeSource?.key === 'device') !== (s.key === 'device'));

  const tabs = [['hex', 'Hex'], ['sectors', 'Sectors'], ['log', `Log (${log.length})`]];
  const dataPane = (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col gap-1.5 pl-1">
      <div role="tablist" className="flex shrink-0 border-b border-slate-800">
        {tabs.map(([key, label]) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={tab === key}
            onClick={() => setTab(key)}
            className={`border-b-2 px-3 py-1 text-xs font-bold uppercase ${tab === key ? 'border-cyan-400 text-cyan-300' : 'border-transparent text-slate-300'}`}
          >
            {label}
          </button>
        ))}
      </div>
      <div className="min-h-0 flex-1 overflow-auto">
        {tab === 'hex' && (
          <HexPane
            sources={hexSources}
            sourceKey={hexSource}
            onSource={setHexSource}
            jump={jump}
            compare={(a) => byteAt(others, a)}
            onSave={() => saveBin(readBack.data, `dfu-read-${readBack.address.toString(16)}-${readBack.data.length}.bin`)}
          />
        )}
        {tab === 'sectors' && <SectorTable region={region} alternate={selectedAlt?.alternate} states={states} covered={covered} />}
        {tab === 'log' && <LogPane log={log} />}
      </div>
    </div>
  );

  const percent = job?.total ? Math.floor((job.done / job.total) * 100) : outcome?.state === 'ready' ? 100 : 0;

  return (
    <ProductShell
      title="DFU Programmer"
      subtitle="USB DFU 1.1 and ST DfuSe download, upload and verify over WebUSB"
      icon={Download}
      accent="cyan"
      surface="brushed"
      brand="DFU-LOAD"
      status={lamp}
      actions={actions}
      toolbar={toolbar}
      footer={
        <>
          <span>{webUsbAvailable ? 'WebUSB available' : 'WebUSB unavailable: use Chrome or Edge over HTTPS or localhost'}</span>
          <span>A wrong address or image can leave a board unbootable.</span>
        </>
      }
    >
      <input ref={fileInput} data-testid="dfu-file" type="file" accept=".bin,.dfu,.dfuse,.hex,.ihex,.elf,.axf,.out" onChange={openFile} className="hidden" />

      {sample && (
        <DemoBanner>
          Sample device and sample image, built by this app. Explore the memory map and the file; download, verify, upload, erase and leave are off.
        </DemoBanner>
      )}
      {error && <div role="alert" className="shrink-0 border-l-4 border-rose-400 bg-rose-500/10 px-3 py-1.5 text-xs text-rose-200">{error}</div>}
      {notice && <div role="status" aria-live="polite" className="shrink-0 border-l-4 border-amber-400 bg-amber-500/10 px-3 py-1.5 text-xs text-amber-200">{notice}</div>}
      {runtimeOnly && (
        <div className="flex shrink-0 flex-wrap items-center gap-3 border-l-4 border-amber-400 bg-amber-500/10 px-3 py-2 text-xs text-amber-100">
          <span className="min-w-0 flex-1 basis-64">
            This device is in runtime mode (DFU protocol 1) and cannot be flashed. Detach it, or reboot it into its bootloader (boot button or BOOT0), then select it again.
          </span>
          <ToolbarButton icon={Power} label="Detach to DFU mode" variant="primary" onClick={detach} />
        </div>
      )}

      {!device && !firmware ? (
        <EmptyState
          icon={Usb}
          title="Put the board in DFU mode"
          body={
            <>
              STM32: pull BOOT0 high, reset, plug in USB. Other boards: hold the boot or DFU button while plugging in. Then select the device, or open a firmware file first to inspect it.
            </>
          }
          action={
            <>
              <ToolbarButton icon={FileUp} label="Inspect a file" onClick={open} />
              <ToolbarButton icon={FlaskConical} label="Try the sample device" onClick={loadSample} />
            </>
          }
        />
      ) : (
        <>
          <DeviceCard
            device={device}
            info={ifaceInfo}
            dfuStatus={dfuStatus}
            mode={runtimeOnly ? 'Runtime' : region || stLikely ? 'DfuSe (ST)' : 'DFU 1.1'}
          />
          {alternates.length > 0 && !runtimeOnly && (
            <div className="shrink-0">
              <MemoryMap
                alternates={alternates}
                selectedIndex={altIndex}
                onSelectAlt={selectAlt}
                disabled={Boolean(job)}
                states={states}
                covered={covered}
                picked={picked}
                onToggle={togglePick}
              />
            </div>
          )}
          {!device && <p className="shrink-0 text-xs text-slate-300">No device: the memory map appears once one is selected.</p>}
          <div className="flex shrink-0 items-center gap-2 text-xs text-slate-200">
            <div
              role="progressbar"
              aria-label="Transfer progress"
              aria-valuenow={percent}
              aria-valuemin={0}
              aria-valuemax={100}
              className="h-2 flex-1 overflow-hidden bg-slate-800"
            >
              <div className={`h-full ${outcome?.state === 'error' ? 'bg-rose-400' : 'bg-cyan-400'}`} style={{ width: `${percent}%` }} />
            </div>
            <span className="w-52 shrink-0 truncate text-right tabular-nums">
              {job ? `${job.label}: ${percent}%` : outcome ? outcome.text : 'Idle'}
            </span>
          </div>
          <div className="flex min-h-[18rem] flex-1 flex-col">
            <SplitPane initial={0.38} min={240} left={filePane} right={dataPane} />
          </div>
        </>
      )}
    </ProductShell>
  );
}
