import React from 'react';
import { describe, it, expect } from 'vitest';
import { renderToString } from 'react-dom/server';
import LogicAnalyzerWorkbench from '../src/components/tools/LogicAnalyzerWorkbench';
import {
  applySoftwareTrigger, findSoftwareTrigger, isAnalyzerGone, logicLamp, pulseAt, setChannelTrigger,
  sumpTriggerFrom, wavePath, rulerTicks
} from '../src/utils/logicAnalyzerView';
import { buildLogicSample, SAMPLE_GLITCH_AT, SAMPLE_UART_TEXT } from '../src/data/samples/logic-analyzerSample';
import {
  decodeI2cBus, decodeUartFrames, findTrigger, i2cTransactions, parseLogicSession, runStack, serializeLogicSession
} from '../src/utils/logicDecoders';

const render = (props) => renderToString(<LogicAnalyzerWorkbench {...props} />).replace(/<!-- -->/g, '');
// D0 = bit 0: 0 0 1 1 1 0 1 1 1 0 0
const wave = Uint8Array.from([0, 0, 1, 1, 1, 0, 1, 1, 1, 0, 0]);

describe('LogicAnalyzerWorkbench screen', () => {
  it('opens with an empty state, no device and one way in without hardware', () => {
    const html = render();
    expect(html).toContain('data-empty-state');
    expect(html).toContain('NO DEVICE');
    expect(html).toContain('LA-8');
    expect(html).toContain('Load sample capture');
    expect(html).not.toContain('Simulated data');
  });

  it('labels the sample capture, never calls it connected and turns hardware controls off', () => {
    const html = render({ initialSample: true });
    expect(html).toContain('Simulated data');
    expect(html).toContain('SAMPLE');
    expect(html).not.toContain('READY');
    expect(html).toContain('data-testid="la-waveforms"');
    expect(html).toContain('Sample capture: exit the sample to use hardware.');
    expect(html).toContain('0x3C');
    // idle probes are hidden in the sample
    expect(html).toContain('Name of channel D4');
    expect(html).not.toContain('Name of channel D6');
  });

  it('shows offline for an unplugged analyzer and matches only its own device', () => {
    expect(logicLamp({ unplugged: true, sample: false })).toEqual({ state: 'offline', label: 'UNPLUGGED' });
    expect(logicLamp({ source: 'fx2' }).label).toBe('FX2 READY');
    expect(logicLamp({ sample: true, source: 'fx2' }).label).toBe('SAMPLE');
    const device = {};
    const port = {};
    expect(isAnalyzerGone(device, { fx2: { device }, sump: null })).toBe(true);
    expect(isAnalyzerGone(port, { fx2: null, sump: { link: { port } } })).toBe(true);
    expect(isAnalyzerGone({}, { fx2: { device }, sump: null })).toBe(false);
    expect(isAnalyzerGone(undefined, { fx2: null, sump: null })).toBe(false);
  });
});

describe('sample capture', () => {
  const s = buildLogicSample();

  it('is deterministic and decodes to the I2C and UART traffic it describes', () => {
    expect(buildLogicSample().samples).toEqual(s.samples);
    const i2c = decodeI2cBus(s.samples, { scl: 0, sda: 1 });
    const txs = i2cTransactions(i2c);
    expect(txs.map((t) => t.addr)).toEqual([0x3c, 0x76, 0x76, 0x50, 0x51, 0x76, 0x50, 0x50, 0x3c]);
    expect(txs[4].nacked).toBe(true);
    expect(runStack('i2c', 'i2c-registers', i2c, {}).some((x) => /read reg 0xD0 ID = 60/.test(x.label))).toBe(true);
    const uart = decodeUartFrames(s.samples, { channel: 2, baud: 115200, sampleRate: s.sampleRate });
    expect(String.fromCharCode(...uart.map((f) => f.byte))).toBe(SAMPLE_UART_TEXT);
    expect(runStack('uart', 'nmea', uart, {})[0]).toMatchObject({ checksumOk: true });
  });

  it('holds one single-sample glitch on D3 for the glitch search', () => {
    expect(findTrigger(s.samples, { kind: 'pulse', channel: 3, maxWidth: 2 })).toBe(SAMPLE_GLITCH_AT);
  });
});

describe('channel triggers', () => {
  it('keeps one edge and turns levels into the SUMP mask and value', () => {
    let t = setChannelTrigger({}, 0, 'high');
    t = setChannelTrigger(t, 2, 'low');
    t = setChannelTrigger(t, 1, 'rising');
    t = setChannelTrigger(t, 3, 'falling');
    expect(t).toEqual({ 0: 'high', 2: 'low', 3: 'falling' });
    expect(sumpTriggerFrom(t, 8)).toEqual({ triggerMask: 0b101, triggerValue: 0b001, edge: { channel: 3, kind: 'falling' } });
    expect(setChannelTrigger(t, 3, 'none')).toEqual({ 0: 'high', 2: 'low' });
  });

  it('finds the software trigger and keeps the pre-trigger share before it', () => {
    expect(findSoftwareTrigger(wave, { 0: 'rising' })).toBe(2);
    expect(findSoftwareTrigger(wave, { 0: 'falling' }, 6)).toBe(9);
    expect(findSoftwareTrigger(wave, {})).toBe(-1);
    const cut = applySoftwareTrigger(wave, { 0: 'rising' }, { length: 4, preTrigger: 0.5 });
    expect(cut.triggerIndex).toBe(2);
    expect(Array.from(cut.samples)).toEqual([0, 0, 1, 1]);
    const none = applySoftwareTrigger(wave, { 1: 'high' }, { length: 4 });
    expect(none.triggerIndex).toBeNull();
    expect(none.samples.length).toBe(4);
  });
});

describe('pulse measurement and drawing', () => {
  it('measures the pulse under a sample, and admits when the capture cuts it', () => {
    expect(pulseAt(wave, 0, 3)).toMatchObject({ level: 1, width: 3, period: 4, duty: 75 });
    expect(pulseAt(wave, 0, 0)).toMatchObject({ width: null, period: null });
    expect(pulseAt(wave, 0, 99)).toBeNull();
  });

  it('draws a path across the view and round ruler ticks', () => {
    expect(wavePath(wave, 0, 0, 11, 11, 0, 10)).toMatch(/^M0 10L2 10V0L5 0V10/);
    expect(wavePath(new Uint8Array(0), 0, 0, 10, 10, 0, 10)).toBe('');
    expect(rulerTicks(0, 1, 5)).toEqual([0, 0.2, 0.4, 0.6000000000000001, 0.8, 1]);
  });
});

describe('session with several decoders', () => {
  it('round-trips decoders, triggers and the sample label', () => {
    const decoders = [{ id: 'i2c', channels: { scl: 0, sda: 1 }, params: {}, stackId: '' }, { id: 'uart', channels: { rx: 2 }, params: { baud: 9600 }, stackId: 'nmea' }];
    const text = serializeLogicSession({ samples: wave, sampleRate: 1e6, decoders, triggers: { 0: 'rising' }, sample: true });
    expect(parseLogicSession(text)).toMatchObject({ decoders, triggers: { 0: 'rising' }, sample: true });
    expect(parseLogicSession(serializeLogicSession({ samples: wave, sampleRate: 1e6 }))).toMatchObject({ decoders: null, sample: false });
  });
});
