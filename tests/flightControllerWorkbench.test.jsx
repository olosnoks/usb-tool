import React from 'react';
import { describe, it, expect } from 'vitest';
import { renderToString } from 'react-dom/server';
import FlightControllerWorkbench from '../src/components/tools/FlightControllerWorkbench.jsx';
import { SerialProvider } from '../src/context/SerialContext.jsx';
import { MSP, decodeStatusEx, decodeAnalog } from '../src/utils/mspProtocol.js';
import {
  EMPTY_DATA, applyFrame, armingSummary, channelName, compareConfigs, parseSerialPorts,
  riskOfCliCommand, sensorList, trackRange,
} from '../src/utils/flightControllerView.js';
import { SAMPLE_BACKUP, SAMPLE_DATA, SAMPLE_DIFF } from '../src/data/samples/fc-configuratorSample.js';

const u16 = (n) => [n & 0xff, (n >> 8) & 0xff];
const render = (props) => renderToString(<SerialProvider><FlightControllerWorkbench {...props} /></SerialProvider>).replace(/<!-- -->/g, '');

describe('STATUS_EX tail and ANALOG voltage', () => {
  const btfl = Uint8Array.from([...u16(125), 0, 0, 1, 0, 0, 0, 0, 0, 0, ...u16(37), 4, 1, 1, 0xaa, 26, 0x05, 0, 0, 0x80]);

  it('reads CPU load, rate profile and arming-disable bits past the extra flag bytes (Betaflight)', () => {
    const s = decodeStatusEx(btfl, 'BTFL');
    expect(s).toMatchObject({ cpuLoadPct: 37, rateProfile: 1, armingDisableFlags: 0x80000005 });
    expect(armingSummary(s).text).toBe('3 disable flags');
    expect(armingSummary(s).detail).toContain('bits 0, 2, 31');
  });

  it('does not guess arming flags without a known firmware or a full payload', () => {
    expect(decodeStatusEx(btfl).armingDisableFlags).toBeUndefined();
    expect(decodeStatusEx(btfl.slice(0, 18), 'BTFL').armingDisableFlags).toBeUndefined();
    expect(armingSummary(decodeStatusEx(btfl)).text).toBe('--');
    const inav = Uint8Array.from([...u16(500), 0, 0, 1, 0, 0, 0, 0, 0, 0, ...u16(9), ...u16(0x0204), 0]);
    expect(decodeStatusEx(inav, 'INAV')).toMatchObject({ cpuLoadPct: 9, inavArmingFlags: 0x0204 });
  });

  it('uses the 16-bit voltage so packs above 25.5 V are not wrong', () => {
    const p = Uint8Array.from([255, 0, 0, 0, 0, 0, 0, ...u16(3340)]);
    expect(decodeAnalog(p).voltageV).toBe(33.4);
  });

  it('names sensors for the firmware', () => {
    const s = { sensorMask: 0x20, sensors: [] };
    expect(sensorList(s, 'BTFL').filter((x) => x.present).map((x) => x.name)).toEqual(['GYRO']);
    expect(sensorList(s, 'INAV').filter((x) => x.present).map((x) => x.name)).toEqual(['OPFLOW']);
  });
});

describe('view state', () => {
  it('keeps the old value and records an error on a short payload', () => {
    const good = applyFrame(EMPTY_DATA, MSP.ATTITUDE, Uint8Array.from([...u16(100), 0, 0, 0, 0]));
    const bad = applyFrame(good, MSP.ATTITUDE, Uint8Array.of(1));
    expect(bad.attitude).toBe(good.attitude);
    expect(bad.cmdErrors[MSP.ATTITUDE]).toBe('short payload (1 bytes)');
  });

  it('tracks channel min and max, ignoring a dead channel', () => {
    const r = trackRange(trackRange([], [1500, 0]), [1100, 0]);
    expect(r).toEqual([{ min: 1100, max: 1500 }, null]);
    expect([0, 3, 4].map(channelName)).toEqual(['Roll', 'Throttle', 'AUX 1']);
  });
});

describe('CLI commands that need a confirmation', () => {
  it('asks for reboot, motor, ESC and erase commands', () => {
    for (const line of ['exit', ' SAVE ', 'defaults', 'bl', 'motor 0 1100', 'dshotprog 0 1', 'escprog ki 1', 'flash_erase']) {
      expect(riskOfCliCommand(line), line).toBeTruthy();
    }
    expect(riskOfCliCommand('save').reboots).toBe(true);
    expect(riskOfCliCommand('defaults nosave').reboots).toBe(false);
  });

  it('lets read and set commands through', () => {
    for (const line of ['status', 'diff all', 'motor 0', 'set p_pitch = 50', 'get exit']) expect(riskOfCliCommand(line), line).toBeNull();
  });
});

describe('saved configurations', () => {
  it('reads serial lines into ports', () => {
    const ports = parseSerialPorts(SAMPLE_DIFF, 'BTFL');
    expect(ports.map((p) => p.name)).toEqual(['USB VCP', 'UART1', 'UART3', 'UART4', 'UART6']);
    expect(ports[1].functions).toEqual(['Serial RX']);
    expect(parseSerialPorts('serial UART2 2048 1 2 3 4', 'INAV')[0]).toMatchObject({ name: 'UART2', functions: ['bit 11'] });
  });

  it('compares settings by profile, and feature lines as on / off', () => {
    const rows = compareConfigs(SAMPLE_BACKUP.text, SAMPLE_DIFF);
    expect(rows.map((r) => [r.section, r.name, r.a, r.b])).toEqual([
      ['', 'feature telemetry', 'off', 'on'],
      ['profile 0', 'feedforward_boost', '15', '18'],
      ['profile 0', 'p_pitch', '47', '52'],
    ]);
    expect(compareConfigs('profile 0\nset a = 1\nprofile 1\nset a = 2', 'profile 0\nset a = 1')).toEqual([
      expect.objectContaining({ section: 'profile 1', change: 'only in A' }),
    ]);
  });
});

describe('sample device', () => {
  it('decodes through the real decoders', () => {
    expect(SAMPLE_DATA.identify.variant.name).toBe('Betaflight');
    expect(SAMPLE_DATA.identify.board.targetName).toBe('SAMPLEF405');
    expect(SAMPLE_DATA.analog.voltageV).toBe(16.24);
    expect(SAMPLE_DATA.status).toMatchObject({ cpuLoadPct: 23, armingDisableFlags: 0x10004 });
    expect(SAMPLE_DATA.imuHistory.length).toBe(180);
    expect(SAMPLE_DATA.cmdErrors).toEqual({});
  });

  it('is labelled, never reads as connected, and disables hardware actions', () => {
    const html = render({ initialSample: true });
    expect(html).toContain('Sample flight controller');
    expect(html).toContain('>SAMPLE<');
    expect(html).not.toContain('CONNECTED');
    expect(html).toContain('16.24 V');
    expect(html).toContain('2 disable flags');
    expect(html).toContain('MSP MODE');
    expect(html).not.toContain('CLI MODE');
  });

  it('renders every tab', () => {
    expect(render({ initialSample: true, initialTab: 'receiver' })).toContain('Throttle');
    expect(render({ initialSample: true, initialTab: 'sensors' })).toContain('Magnetometer chart');
    expect(render({ initialSample: true, initialTab: 'motors' })).toContain('never spins or tests motors');
    expect(render({ initialSample: true, initialTab: 'ports' })).toContain('UART6');
    expect(render({ initialSample: true, initialTab: 'cli' })).toContain('Arming disable flags: RXLOSS CLI');
  });

  it('shows empty states without a board', () => {
    expect(render({ initialTab: 'receiver' })).toContain('No receiver data yet');
    expect(render({ initialTab: 'motors' })).toContain('No motor readout yet');
    expect(render({ initialTab: 'ports' })).toContain('No configuration loaded');
    expect(render()).toContain('data-state="offline"');
  });
});
