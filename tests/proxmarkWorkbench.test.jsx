import React from 'react';
import { describe, it, expect } from 'vitest';
import { renderToString } from 'react-dom/server';
import ProxmarkWorkbench, { proxmarkLamp } from '../src/components/tools/proxmark/ProxmarkWorkbench';

const render = (props) => renderToString(<ProxmarkWorkbench {...props} />).replace(/<!-- -->/g, '');

describe('ProxmarkWorkbench', () => {
  it('opens with an empty state, an offline lamp and no data', () => {
    const html = render();
    expect(html).toContain('data-empty-state');
    expect(html).toContain('No dump loaded');
    expect(html).toContain('No card identified');
    expect(html).toContain('data-state="offline"');
    expect(html).toContain('TAG-INSPECT');
    expect(html).not.toContain('Simulated data');
  });
  it('sample mode is labelled, never connected, and hardware actions are off with a reason', () => {
    const html = render({ initialSample: true });
    expect(html).toContain('Simulated data');
    expect(html).toContain('>SAMPLE<');
    expect(html).toContain('00 11 22 33');
    expect(html).toContain('Sector 15');
    expect(html).toMatch(/data-testid="pm3-identify" disabled=""/);
    expect(html).toContain('exit the sample to use hardware');
    expect(render({ initialSample: true, initialTab: 'commands' })).toContain('Execution Locked');
    expect(render({ initialSample: true, initialTab: 'flasher' })).toMatch(/disabled="" title="Sample device[^"]*"[^>]*>(?:(?!<\/button>).)*Verify &amp; Flash/);
  });
  it('shows the compare, NDEF and console views', () => {
    expect(render({ initialSample: true, initialTab: 'diff' })).toContain('data-testid="pm3-diff-summary"');
    expect(render({ initialSample: true, initialTab: 'ndef' })).toContain('No NDEF message found');
    expect(render({ initialSample: true, initialTab: 'logs' })).toContain('Last response');
  });
  it('lamp follows the real state, and SAMPLE wins', () => {
    expect(proxmarkLamp({ state: 'disconnected' }).state).toBe('offline');
    expect(proxmarkLamp({ state: 'disconnected', lost: true }).label).toBe('Device lost');
    expect(proxmarkLamp({ state: 'readyMatched', level: 'unsupported' }).state).toBe('error');
    expect(proxmarkLamp({ state: 'readyMatched', level: 'matched' }).state).toBe('ready');
    expect(proxmarkLamp({ sample: true, state: 'readyMatched' }).label).toBe('SAMPLE');
  });
});
