import React, { useEffect, useRef, useState } from 'react';
import { Activity, Cpu, FlaskConical, Gauge, Plug, Power, PowerOff, Radio, RefreshCw, Send, SlidersHorizontal, HardDrive } from 'lucide-react';
import { ProductShell, SplitPane, Toolbar, ToolbarButton, ToolbarSeparator } from '../common/product';
import { DemoBanner } from '../common/DemoNotice';
import { useOptionalSerial } from '../../context/SerialContext';
import { KissDecoder, buildDetect, buildQuery, buildRomRead, buildRadioState, buildSetRadio, toHex, CMD, RNODE_BAUD } from '../../utils/rnodeLora.js';
import {
  addLogLine, applyFrame, dropDevice, emptySession, packetsToCsv, parseRadioForm, reticulumConfig, rnodeLamp,
} from '../../utils/rnodeLoraSession.js';
import { computeLink, DEFAULT_CALC } from '../../utils/rnodeLoraCalc.js';
import { SAMPLE_SETTINGS, sampleSession } from '../../data/samples/rnode-loraSample.js';
import { CalcView, Computed, ConfigPane, DeviceCard, EepromPane, LogPane, Message, Meters, PacketPane, RadioPanel, Tabs } from './RnodeLoraViews';

/**
 * RNode & LoRa: a LoRa modem configuration utility.
 *  - Modem: talks the RNode KISS command protocol over the shared serial port at 115200 baud
 *    (the protocol Reticulum's RNodeInterface uses). Reads device info and EEPROM, sets radio
 *    parameters, switches the radio on/off, and lists what the modem receives.
 *  - LoRa calculator: offline Semtech AN1200.13 time-on-air, sensitivity, link budget, duty cycle.
 * Flashing and EEPROM provisioning are not done here; use the app's Firmware Flasher.
 */

const SAMPLE_REASON = 'Sample device: exit the sample to use hardware.';
const DEFAULT_FORM = { freqMhz: '868.000', bwHz: 125000, sf: 7, cr: 5, txPower: 14 };
const DETAIL_TABS = [['packets', 'Packets'], ['log', 'Protocol log'], ['eeprom', 'EEPROM'], ['config', 'Reticulum config']];
const nowStamp = () => new Date().toLocaleTimeString([], { hour12: false });

/** initialSample / initialTab / initialDetail exist for tests and deep links. */
export default function RnodeLoraWorkbench({ onLogMessage, initialSample = false, initialTab = 'modem', initialDetail = 'packets' }) {
  const serial = useOptionalSerial();
  const connected = !!serial?.isConnected;
  const baud = serial?.baudRate;
  const boardId = serial?.activeBoardId;

  const [live, setLive] = useState(emptySession);
  const liveRef = useRef(live);
  const commit = (next) => { liveRef.current = next; setLive(next); };
  const [demo, setDemo] = useState(() => (initialSample ? sampleSession() : null));
  const sample = !!demo;

  const [form, setForm] = useState(initialSample ? SAMPLE_SETTINGS : DEFAULT_FORM);
  const [formErrors, setFormErrors] = useState([]);
  const savedForm = useRef(DEFAULT_FORM);
  const [busy, setBusy] = useState(false);
  const [tab, setTab] = useState(initialTab);
  const [detail, setDetail] = useState(initialDetail);
  const [selected, setSelected] = useState(null);
  const [copyNote, setCopyNote] = useState('');
  const [calc, setCalc] = useState(DEFAULT_CALC);
  const [payload, setPayload] = useState(20);

  const logRef = useRef(onLogMessage);
  logRef.current = onLogMessage;
  const report = (text, kind) => logRef.current?.(text, kind === 'err' ? 'error' : 'info');

  const addLog = (text, kind = 'info') => {
    commit(addLogLine(liveRef.current, nowStamp(), text, kind));
    report(text, kind);
  };

  // Receive the active board's chunks and decode KISS frames from them.
  useEffect(() => {
    if (!connected || !serial?.subscribeRx) return undefined;
    const decoder = new KissDecoder();
    const unsubscribe = serial.subscribeRx((bytes, from) => {
      if (from !== undefined && boardId !== undefined && from !== boardId) return;
      let state = liveRef.current;
      for (const frame of decoder.push(bytes)) {
        const step = applyFrame(state, frame, nowStamp());
        state = step.state;
        if (step.message) report(step.message.text, step.message.kind);
      }
      if (state !== liveRef.current) commit(state);
    });
    return () => {
      unsubscribe();
      // Unplugged or another board selected: the old answers no longer describe the device.
      commit(dropDevice(liveRef.current));
    };
  }, [connected, boardId, serial?.subscribeRx]);

  const session = demo || live;
  const hasPort = connected;
  const usable = hasPort && !sample;
  const baudMismatch = usable && !!baud && Number(baud) !== RNODE_BAUD;
  const lamp = rnodeLamp({ sample, hasPort, baudMismatch, busy, detected: live.info.detected, fault: live.fault });

  const send = async (bytes, label) => {
    if (!serial?.isConnected) {
      addLog('Not connected: connect the board first.', 'err');
      return false;
    }
    try {
      await serial.sendRawBytes(bytes);
      addLog(`TX ${label}: ${toHex(bytes)}`, 'tx');
      return true;
    } catch (e) {
      addLog(`Send failed: ${e.message}`, 'err');
      return false;
    }
  };

  const run = async (fn) => {
    setBusy(true);
    try { await fn(); } finally { setBusy(false); }
  };

  const readInfo = async () => {
    await send(buildQuery(CMD.FW_VERSION), 'firmware version');
    await send(buildQuery(CMD.PLATFORM), 'platform');
    await send(buildQuery(CMD.MCU), 'mcu');
    await send(buildQuery(CMD.BOARD), 'board');
  };

  const applyRadio = () => run(async () => {
    const { params, errors } = parseRadioForm(form);
    setFormErrors(errors);
    if (errors.length) return;
    const ok = await send(buildSetRadio(params), 'radio parameters');
    if (ok) commit({ ...liveRef.current, sent: { ...params, at: nowStamp() } });
  });

  const toggleSample = () => {
    setSelected(null);
    setFormErrors([]);
    if (sample) {
      setDemo(null);
      setForm(savedForm.current);
      return;
    }
    savedForm.current = form;
    setForm(SAMPLE_SETTINGS);
    setDemo(sampleSession());
  };

  const parsed = parseRadioForm(form);
  const sent = session.sent;
  const pending = !!sent && Object.keys(parsed.params).some((k) => parsed.params[k] !== sent[k]);
  const inline = computeLink({
    ...calc, sf: form.sf, bwHz: form.bwHz, cr: form.cr, txPower: form.txPower, freqMhz: form.freqMhz, payload,
  });

  const updateSession = (patch) => (sample ? setDemo({ ...demo, ...patch }) : commit({ ...liveRef.current, ...patch }));
  const exportCsv = () => {
    const url = URL.createObjectURL(new Blob([packetsToCsv(session.packets)], { type: 'text/csv' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = sample ? 'rnode-packets-SAMPLE.csv' : 'rnode-packets.csv';
    a.click();
    URL.revokeObjectURL(url);
  };
  const config = parsed.errors.length ? '' : reticulumConfig(parsed.params);
  const copyConfig = async () => {
    try {
      await navigator.clipboard.writeText(config);
      setCopyNote('Copied to the clipboard.');
    } catch {
      setCopyNote('Clipboard blocked: select the text below and copy it.');
    }
  };
  const useStored = () => {
    const c = session.eeprom.config;
    setForm({ freqMhz: (c.freqHz / 1e6).toFixed(3), bwHz: c.bwHz, sf: c.sf, cr: c.cr, txPower: c.txPowerDbm });
    setFormErrors([]);
  };

  // Exactly one primary action for each state.
  let primary;
  if (sample) primary = <ToolbarButton variant="primary" icon={FlaskConical} label="Exit sample" onClick={toggleSample} />;
  else if (tab === 'calc') primary = <ToolbarButton variant="primary" icon={SlidersHorizontal} label="Use modem settings" onClick={() => setCalc({ ...calc, sf: form.sf, bwHz: form.bwHz, cr: form.cr, txPower: form.txPower, freqMhz: form.freqMhz, payload })} />;
  else if (!hasPort) primary = <ToolbarButton variant="primary" icon={Plug} label="Connect serial port" disabled={!serial?.connect} onClick={() => serial.connect()} />;
  else if (baudMismatch) primary = <ToolbarButton variant="primary" icon={Gauge} label={`Set ${RNODE_BAUD} baud`} onClick={() => serial.setBaudRate(RNODE_BAUD)} title="RNode firmware runs at this rate. Disconnect and reconnect afterwards." />;
  else if (!live.info.detected) primary = <ToolbarButton variant="primary" icon={RefreshCw} label="Identify modem" disabled={busy} onClick={() => run(async () => { await send(buildDetect(), 'detect'); await send(buildQuery(CMD.BOARD), 'board'); })} />;
  else primary = <ToolbarButton variant="primary" icon={Send} label="Apply to device" disabled={busy} onClick={applyRadio} title="Sends frequency, bandwidth, TX power, SF and CR. Radio state is unchanged." />;

  const off = !usable || busy;
  const why = sample ? SAMPLE_REASON : !hasPort ? 'Connect a serial port first.' : undefined;
  const command = (icon, label, fn, title) => <ToolbarButton icon={icon} label={label} disabled={off} title={why || title} onClick={() => run(fn)} />;

  const toolbar = (
    <Toolbar>
      <Tabs label="View" value={tab} onChange={setTab} tabs={[['modem', 'RNode (Reticulum)'], ['calc', 'LoRa calculator']]} />
      <ToolbarSeparator />
      {tab === 'modem' && (
        <>
          {command(RefreshCw, 'Detect RNode', () => send(buildDetect(), 'detect'))}
          {command(Cpu, 'Read device info', readInfo)}
          {command(HardDrive, 'Read EEPROM', () => send(buildRomRead(), 'EEPROM read'))}
          <ToolbarSeparator />
          {command(Power, 'Radio on', () => send(buildRadioState(true), 'radio on'))}
          {command(PowerOff, 'Radio off', () => send(buildRadioState(false), 'radio off'))}
          {command(Activity, 'Poll channel stats', () => send(buildQuery(CMD.STAT_CHTM), 'channel stats'))}
          {/* Settings can be sent before the modem is identified; once it is, this is the title-strip action. */}
          {!sample && !live.info.detected && <ToolbarButton icon={Send} label="Apply to device" disabled={off} title={why} onClick={applyRadio} />}
        </>
      )}
    </Toolbar>
  );

  return (
    <ProductShell
      title="RNode & LoRa"
      subtitle="LoRa modem configuration, packet monitor and link calculator"
      icon={Radio}
      accent="cyan"
      surface="brushed"
      brand="RNODE-CTL"
      status={lamp}
      actions={(
        <>
          {primary}
          {sample && <ToolbarButton icon={Send} label="Apply to device" disabled title={SAMPLE_REASON} />}
          {!sample && <ToolbarButton icon={FlaskConical} label="Load sample" onClick={toggleSample} />}
        </>
      )}
      toolbar={toolbar}
      footer={(
        <>
          <span>{sample ? 'Sample device (no port used)' : hasPort ? `Serial connected${baud ? ` at ${baud} baud` : ''}` : 'No serial port connected.'}</span>
          <span>Packets <b className="font-mono text-slate-100">{session.packetCount}</b></span>
          <span className="ml-auto">RNode firmware runs at {RNODE_BAUD} baud. Flashing is done in Firmware Flasher.</span>
        </>
      )}
    >
      {sample && (
        <DemoBanner className="shrink-0">Sample device with invented replies and packets. Nothing is sent to or read from hardware.</DemoBanner>
      )}
      {tab === 'calc' ? (
        <CalcView f={calc} setF={setCalc} result={computeLink(calc)} />
      ) : (
        <>
          {baudMismatch && <Message>The port is set to {baud} baud. RNode firmware answers at {RNODE_BAUD}: set it, then disconnect and reconnect.</Message>}
          <DeviceCard device={session} />
          <SplitPane
            initial={0.4}
            min={300}
            left={(
              <div className="@container space-y-3">
                <RadioPanel form={form} setForm={setForm} errors={formErrors} pending={pending} sent={sent} reported={session.reported} />
                <Computed result={inline} payload={payload} onPayload={setPayload} duty={calc.duty} />
              </div>
            )}
            right={(
              <div className="@container space-y-3">
                <Meters device={session} />
                <div className="min-w-0 rounded-lg border border-slate-800 bg-cyber-card">
                  <div className="border-b border-slate-800 bg-slate-900/80 px-2 pt-1">
                    <Tabs label="Modem data" value={detail} onChange={setDetail} tabs={DETAIL_TABS} />
                  </div>
                  <div className="p-2">
                    {detail === 'packets' && <PacketPane packets={session.packets} selected={selected} onSelect={setSelected} onExport={exportCsv} onClear={() => { updateSession({ packets: [] }); setSelected(null); }} />}
                    {detail === 'log' && <LogPane log={session.log} onClear={() => updateSession({ log: [] })} />}
                    {detail === 'eeprom' && <EepromPane device={session} onUseStored={useStored} />}
                    {detail === 'config' && <ConfigPane text={config} onCopy={copyConfig} note={copyNote} />}
                  </div>
                </div>
              </div>
            )}
          />
        </>
      )}
    </ProductShell>
  );
}
