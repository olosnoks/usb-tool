import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderToString } from 'react-dom/server';
import { cleanups, makeFakeSerial } from './helpers/runEffects.js';

vi.mock('react', async (orig) => (await import('./helpers/runEffects.js')).mockReactEffects(await orig()));
const serial = { current: null };
vi.mock('../src/context/SerialContext', () => ({ useSerial: () => serial.current }));

const { default: TelemetryDashboard } = await import('../src/components/TelemetryDashboard.jsx');
const render = (props) => renderToString(<TelemetryDashboard {...props} />).replace(/<!-- -->/g, '');

describe('TelemetryDashboard honesty and wiring', () => {
  beforeEach(() => { cleanups.length = 0; serial.current = makeFakeSerial(); });

  it('shows dashes, no needle and no value before data arrives', () => {
    const html = render();
    expect(html).toContain('Live telemetry feeds (0)');
    expect(html).toContain('Waiting for data');
    expect(html).toContain('>--<');
    expect(html).not.toContain('data-needle');
    expect(html).not.toContain('data-peak');
    for (const fake of ['2400', '24.5', '12.1', '145']) expect(html).not.toContain(`>${fake}<`);
    expect(html).toContain('NO PORT');
    expect(html).toContain('data-state="offline"');
  });

  it('waits, without claiming LIVE, on an open port that has sent nothing', () => {
    serial.current.isConnected = true;
    const html = render();
    expect(html).toContain('WAITING');
    expect(html).not.toContain('>LIVE<');
  });

  it('subscribes to the raw RX stream and survives chunked input', () => {
    render();
    expect(serial.current.count()).toBe(1);
    expect(() => {
      serial.current.emit('temp:2');
      serial.current.emit('4.5\n{"rpm":3200}\n');
    }).not.toThrow();
  });

  it('labels the sample stream and draws the whole cluster from it', () => {
    const html = render({ initialSample: true });
    expect(html).toContain('Simulated data.');
    expect(html).toContain('>SAMPLE<');
    expect(html).not.toContain('>LIVE<');
    expect(html).toContain('Exit sample');
    expect(html).toContain('data-needle');
    expect(html).toContain('data-peak');
    expect(html).toContain('data-zone="alarm"');
    expect(html).toContain('data-gauge="bar"');
    expect(html).toContain('data-testid="telemetry-horizon"');
    expect(html).toContain('Live telemetry feeds (8)');
  });

  it('lists alarm crossings and raw lines from the sample stream', () => {
    expect(render({ initialSample: true, initialTab: 'alarms' })).toContain('>alarm<');
    expect(render({ initialSample: true, initialTab: 'lines' })).toContain('rpm=');
  });
});
