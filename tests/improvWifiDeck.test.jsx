import React from 'react';
import { describe, it, expect } from 'vitest';
import { renderToString } from 'react-dom/server';
import ImprovWifiDeck from '../src/components/ImprovWifiDeck';
import { SerialProvider } from '../src/context/SerialContext';
import { IMPROV_CMD, parseCwlapLine } from '../src/utils/improvSerial';
import { deviceHref, initialSession, isDone, lampFor, sessionReducer, signalBars, wizardView } from '../src/utils/improvSession';
import { SAMPLE_NETWORKS, sampleDetectFrames, sampleProvisionFrames, sampleScanFrames } from '../src/data/samples/improvSample';
import { ImprovParser } from '../src/utils/improvSerial';

const render = (props) => renderToString(<SerialProvider><ImprovWifiDeck {...props} /></SerialProvider>);
const run = (actions, from = initialSession) => actions.reduce(sessionReducer, from);
const packet = (p) => ({ type: 'packet', packet: p });
const result = (command, strings) => packet({ kind: 'result', command, strings });
const state = (s) => packet({ kind: 'state', state: s });
const live = { connected: true, sample: false };

describe('Improv wizard screen', () => {
  it('shows the empty state and an offline lamp with no port', () => {
    const html = render({ isConnected: false });
    expect(html).toContain('data-empty-state');
    expect(html).toContain('No serial port connected');
    expect(html).toContain('data-state="offline"');
    expect(html).toContain('PROVISION');
    expect(html).not.toContain('Simulated data');
  });

  it('labels the sample device and never reads as connected', () => {
    const html = render({ initialSample: true });
    expect(html).toContain('Simulated data');
    expect(html).toContain('>SAMPLE<');
    expect(html).toContain('sample-sensor');
    expect(html).toContain('Show sample scan');
  });
});

describe('Improv session', () => {
  it('walks detect, scan, credentials, provision, done', () => {
    let s = initialSession;
    const at = (ssid = '', problem = 'x') => wizardView(s, { ...live, mode: 'improv', ssid, problem });
    expect(at()).toMatchObject({ step: 0, action: 'detect' });
    s = run([state(2), result(IMPROV_CMD.GET_INFO, ['FW', '1', 'ESP32', 'dev'])], s);
    expect(at()).toMatchObject({ step: 1, action: 'scan' });
    s = run([{ type: 'start', job: 'scan' }, result(IMPROV_CMD.SCAN, ['b', '-70', 'YES']), result(IMPROV_CMD.SCAN, ['a', '-40', 'NO']), result(IMPROV_CMD.SCAN, [])], s);
    expect(s.networks.map((n) => [n.ssid, n.secure])).toEqual([['a', false], ['b', true]]);
    expect(at('a', '')).toMatchObject({ step: 2, action: 'provision', disabled: '' });
    s = run([{ type: 'start', job: 'provision' }, state(3)], s);
    expect(at('a', '')).toMatchObject({ step: 3 });
    expect(lampFor(s, live).state).toBe('busy');
    s = run([state(4), result(IMPROV_CMD.WIFI_SETTINGS, ['http://dev.local'])], s);
    expect(at('a', '')).toMatchObject({ step: 4, action: 'open', disabled: '' });
    expect(lampFor(s, live)).toEqual({ state: 'ready', label: 'PROVISIONED' });
    expect(isDone(run([{ type: 'redo' }], s))).toBe(false);
  });

  it('keeps the URL of an already provisioned device', () => {
    const s = run([state(4), result(IMPROV_CMD.GET_STATE, ['http://old.local'])]);
    expect(isDone(s)).toBe(true);
    expect(s.url).toBe('http://old.local');
  });

  it('reports device errors, timeouts and a required button press', () => {
    const failed = run([state(2), { type: 'start', job: 'provision' }, packet({ kind: 'error', code: 3, message: 'unable to connect to the network' })]);
    expect(failed.error).toMatch(/unable to connect/);
    expect(lampFor(failed, live).state).toBe('error');
    expect(run([{ type: 'start', job: 'detect' }, { type: 'timeout' }]).error).toMatch(/No Improv reply/);
    expect(run([{ type: 'start', job: 'scan' }, { type: 'timeout' }]).error).toMatch(/No scan reply/);
    const auth = run([state(1)]);
    expect(wizardView(auth, { ...live, mode: 'improv', ssid: 'a', problem: '' }).disabled).toMatch(/not authorised/);
  });

  it('goes offline when the port is lost', () => {
    const s = run([state(2), { type: 'reset' }]);
    expect(lampFor(s, { connected: false, sample: false })).toEqual({ state: 'offline', label: 'NO PORT' });
  });

  it('follows an ESP-AT scan and join', () => {
    const line = (l) => ({ type: 'at-line', line: l });
    let s = run([{ type: 'start', job: 'scan' }, line('+CWLAP:(3,"Net",-50,"aa:bb",1)'), line('OK')]);
    expect(s.networks).toHaveLength(1);
    s = run([{ type: 'start', job: 'provision' }, line('WIFI CONNECTED'), line('+CIFSR:STAIP,"192.168.1.9"')], s);
    expect(s).toMatchObject({ joined: true, url: '192.168.1.9', busy: '' });
    expect(run([{ type: 'start', job: 'provision' }, line('+CWJAP:1'), line('FAIL')]).error).toMatch(/could not join/);
  });

  it('only links web addresses, and rates signal', () => {
    expect(deviceHref('192.168.1.9')).toBe('http://192.168.1.9');
    expect(deviceHref('javascript:alert(1)')).toBeNull();
    expect([-40, -60, -75, -90].map(signalBars)).toEqual([4, 3, 2, 1]);
    expect(parseCwlapLine('nothing')).toBeNull();
  });
});

describe('sample device frames', () => {
  it('are valid Improv packets that drive the same session to done', () => {
    const rx = [...sampleDetectFrames(), ...sampleScanFrames(), ...sampleProvisionFrames('Example-Guest')].filter((f) => f.dir === 'rx');
    const parser = new ImprovParser();
    const s = run(rx.flatMap((f) => parser.push(f.frame)).map(packet));
    expect(s.networks).toHaveLength(SAMPLE_NETWORKS.length);
    expect(isDone(s)).toBe(true);
  });
});
