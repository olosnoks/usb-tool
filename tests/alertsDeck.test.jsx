import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { renderToString } from 'react-dom/server';

const serial = { current: { subscribeRx: () => () => {}, isConnected: false } };
vi.mock('../src/context/SerialContext', () => ({ useSerial: () => serial.current }));

const { default: CrashAlertDeck, buildSample, lampFor } = await import('../src/components/CrashAlertDeck.jsx');
const { defaultRules } = await import('../src/utils/alertsEngine.js');

describe('CrashAlertDeck view', () => {
  it('says what to do when nothing is connected', () => {
    const html = renderToString(<CrashAlertDeck />);
    expect(html).toContain('No crashes detected');
    expect(html).toContain('Connect a serial port');
    expect(html).toContain('Replay sample crash log');
    expect(html).toContain('data-state="offline"');
    expect(html).not.toContain('Simulated data');
  });

  it('labels the sample and lights its tiles', () => {
    const html = renderToString(<CrashAlertDeck initialSample />);
    expect(html).toContain('Simulated data');
    expect(html).toContain('SAMPLE');
    expect(html).toMatch(/data-testid="alerts-tile-guru"[^>]*data-state="alarm"/);
    expect(html).toMatch(/data-testid="alerts-tile-panic"[^>]*data-state="clear"/);
  });

  it('keeps the lamp honest, including after the port is unplugged', () => {
    expect(lampFor({ sample: false, unacked: 0, connected: true })).toEqual({ state: 'ready', label: 'Monitoring' });
    expect(lampFor({ sample: false, unacked: 0, connected: false }).state).toBe('offline');
    expect(lampFor({ sample: false, unacked: 2, connected: true }).state).toBe('error');
    expect(lampFor({ sample: true, unacked: 6, connected: true }).label).toBe('SAMPLE');
  });

  it('replays the sample newest first with a reboot history', () => {
    const s = buildSample(defaultRules());
    expect(s.incidents).toHaveLength(6);
    expect(s.incidents[0].sigId).toBe('assert');
    expect(s.boots).toEqual([0, 9050, 23900, 31500]);
  });
});
