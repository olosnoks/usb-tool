import React from 'react';
import { describe, it, expect } from 'vitest';
import { renderToString } from 'react-dom/server';
import RnodeLoraWorkbench from '../src/components/tools/RnodeLoraWorkbench.jsx';
import { EepromPane } from '../src/components/tools/RnodeLoraViews.jsx';
import { CMD, decodeEeprom, ROM } from '../src/utils/rnodeLora.js';
import {
  applyFrame, dropDevice, emptySession, hexDump, packetsToCsv, parseRadioForm, reticulumConfig, rnodeLamp,
} from '../src/utils/rnodeLoraSession.js';
import { computeLink, DEFAULT_CALC } from '../src/utils/rnodeLoraCalc.js';
import { sampleRom, sampleSession } from '../src/data/samples/rnode-loraSample.js';

const frame = (cmd, ...bytes) => ({ cmd, payload: Uint8Array.from(bytes) });
const run = (frames) => frames.reduce((s, f) => applyFrame(s, f, '00:00:00').state, emptySession());
const form = { freqMhz: '867.200', bwHz: 125000, sf: 8, cr: 5, txPower: 7 };

// Server render, no serial provider and no device.
describe('RnodeLoraWorkbench', () => {
  it('renders the idle modem view with an empty state and an offline lamp', () => {
    const html = renderToString(<RnodeLoraWorkbench />);
    expect(html).toContain('RNode (Reticulum)');
    expect(html).toContain('LoRa calculator');
    expect(html).toContain('No serial port connected.');
    expect(html).toContain('Firmware Flasher');
    expect(html).toContain('data-empty-state');
    expect(html).toContain('data-state="offline"');
    expect(html).toContain('depend on your region');
    expect(html).not.toContain('Simulated data');
  });

  it('labels the sample device and disables hardware commands', () => {
    const html = renderToString(<RnodeLoraWorkbench initialSample />);
    expect(html).toContain('Simulated data');
    expect(html).toContain('>SAMPLE<');
    expect(html).not.toContain('RNode linked');
    expect(html).toMatch(/disabled="" title="Sample device: exit the sample to use hardware\."/);
    expect(html).toContain('data-testid="rnode-hex"');
  });

  it('renders the calculator view', () => {
    const html = renderToString(<RnodeLoraWorkbench initialTab="calc" />);
    expect(html).toContain('56.58');
    expect(html).toContain('depend on your region');
  });
});

describe('sample device', () => {
  it('replays into a full session without real identifiers', () => {
    const s = sampleSession();
    expect(s.info.detected).toBe(true);
    expect(s.eeprom.checksumOk).toBe(true);
    expect(s.eeprom.serialHex).toBe('00 00 00 01');
    expect(s.packets).toHaveLength(24);
    expect(s.packets.every((p) => p.rssi !== null && p.snr !== null)).toBe(true);
    expect(s.channel.noiseFloor).toBe(-108);
  });
});

describe('session state', () => {
  it('attaches RSSI and SNR to the packet that follows them, once', () => {
    const s = run([frame(CMD.STAT_RSSI, 100), frame(CMD.STAT_SNR, 20), frame(CMD.DATA, 0x41), frame(CMD.DATA, 0x42)]);
    expect(s.packets[0]).toMatchObject({ n: 1, rssi: -57, snr: 5, bytes: [0x41] });
    expect(s.packets[1]).toMatchObject({ n: 2, rssi: null, snr: null });
    expect(s.log.map((l) => l.text).join(' ')).not.toContain('41');
  });

  it('forgets the device on disconnect but keeps packets and log, and the lamp goes offline', () => {
    const s = dropDevice(sampleSession());
    expect(s.info.detected).toBeNull();
    expect(s.eeprom).toBeNull();
    expect(s.radioOn).toBeNull();
    expect(s.rssi).toBeNull();
    expect(s.packets).toHaveLength(24);
    expect(s.log.length).toBeGreaterThan(0);
    expect(rnodeLamp({ hasPort: false, detected: s.info.detected })).toEqual({ state: 'offline', label: 'No port' });
  });

  it('lamp follows the state, and SAMPLE wins', () => {
    expect(rnodeLamp({ sample: true, hasPort: true, detected: true }).label).toBe('SAMPLE');
    expect(rnodeLamp({ hasPort: true, detected: true }).state).toBe('ready');
    expect(rnodeLamp({ hasPort: true, detected: false }).state).toBe('error');
    expect(rnodeLamp({ hasPort: true, fault: run([frame(CMD.ERROR, 0x02)]).fault }).state).toBe('error');
  });
});

describe('settings, exports and calculator', () => {
  it('rejects a blank TX power instead of sending 0 dBm', () => {
    expect(parseRadioForm(form).errors).toEqual([]);
    expect(parseRadioForm({ ...form, txPower: '' }).errors.join()).toContain('TX power');
    expect(parseRadioForm({ ...form, freqMhz: '' }).errors.join()).toContain('Frequency');
  });

  it('builds a Reticulum RNodeInterface block', () => {
    const text = reticulumConfig(parseRadioForm(form).params);
    expect(text).toContain('type = RNodeInterface');
    expect(text).toContain('frequency = 867200000');
    expect(text).toContain('spreadingfactor = 8');
    expect(text).toContain('codingrate = 5');
    expect(text).toContain('txpower = 7');
  });

  it('exports packets as CSV and formats hex rows', () => {
    const csv = packetsToCsv([{ n: 1, t: '10:00:00', length: 2, rssi: -80, snr: null, bytes: [0x41, 0x00] }]);
    expect(csv).toBe('n,time,length,rssi_dbm,snr_db,hex\n1,10:00:00,2,-80,,4100\n');
    const rows = hexDump(Array.from({ length: 17 }, (_, i) => 0x41 + i));
    expect(rows).toHaveLength(2);
    expect(rows[1]).toEqual({ offset: '0010', hex: '51', ascii: 'Q' });
  });

  it('names a blank or zero link-budget field instead of showing a dash or infinite range', () => {
    expect(computeLink(DEFAULT_CALC).toa.totalMs).toBeCloseTo(56.576, 3);
    expect(computeLink({ ...DEFAULT_CALC, fade: '' }).error).toBe('Fade margin needs a number.');
    expect(computeLink({ ...DEFAULT_CALC, freqMhz: '0' }).error).toContain('above 0');
    expect(computeLink({ ...DEFAULT_CALC, payload: '' }).error).toContain('Payload');
  });

  it('does not show stored radio values when the EEPROM config block is not valid', () => {
    const rom = sampleRom();
    rom.fill(0xff, ROM.CONF_SF, ROM.CONF_OK + 1);
    const html = renderToString(<EepromPane device={{ eeprom: decodeEeprom(rom), eepromError: '' }} />);
    expect(html).not.toContain('SF255');
    expect(html).not.toContain('4294.967');
  });
});
