import React from 'react';
import { describe, it, expect } from 'vitest';
import { renderToString } from 'react-dom/server';
import { SerialProvider } from '../../src/context/SerialContext';
import FlipperWorkbench from '../../src/components/tools/flipper/FlipperWorkbench';

const render = (props) => renderToString(<SerialProvider><FlipperWorkbench {...props} /></SerialProvider>).replace(/<!-- -->/g, '');

describe('Flipper Zero Suite view', () => {
  it('first open shows an empty state, an offline lamp and no sample data', () => {
    const html = render();
    expect(html).toContain('data-empty-state');
    expect(html).toContain('data-state="offline"');
    expect(html).toContain('FLIP-LINK');
    expect(html).toContain('Connect Flipper');
    expect(html).not.toContain('Simulated data');
  });

  it('sample mode is labelled, reads SAMPLE and disables device actions', () => {
    const html = render({ initialSample: true });
    expect(html).toContain('Simulated data');
    expect(html).toContain('>SAMPLE<');
    expect(html).not.toContain('>Connected<');
    expect(html).toContain('Disabled while the sample device is shown');
    expect(html).toContain('0.0.0-sample');
    expect(html).toMatch(/aria-label="OK"[^>]*disabled=""/);
  });

  it('shows the SD card with a decoded preview, upload disabled and download enabled', () => {
    const html = render({ initialSample: true, initialTab: 'files', initialFile: '/ext/subghz/sample_doorbell.sub' });
    expect(html).toContain('sample_doorbell.sub');
    expect(html).toContain('433.920 MHz');
    const button = (label) => html.match(new RegExp(`<button[^>]*>(?:(?!</button>).)*>${label}</span></button>`))[0];
    expect(button('Upload')).toContain('disabled=""');
    expect(button('Delete')).toContain('disabled=""');
    expect(button('Download')).not.toContain('disabled=""');
  });

  it('shows the properties table and the console in sample mode', () => {
    expect(render({ initialSample: true, initialTab: 'info' })).toContain('radio_ble_mac');
    const cli = render({ initialSample: true, initialTab: 'cli' });
    expect(cli).toContain('These lines are invented');
    expect(cli).toMatch(/aria-label="CLI command"[^>]*disabled=""/);
  });
});
