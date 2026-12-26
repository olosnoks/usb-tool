import React from 'react';
import { describe, it, expect } from 'vitest';
import { renderToString } from 'react-dom/server';
import PtpWorkbench from '../src/components/tools/PtpWorkbench';
import { PtpSession } from '../src/utils/ptpSession';
import { PTP_SAMPLE } from '../src/data/samples/ptpSample';

const render = (session) => renderToString(<PtpWorkbench session={session} />);

describe('PTP workbench', () => {
  it('opens on an empty state that says what to plug in', () => {
    const html = render();
    expect(html).toContain('data-empty-state');
    expect(html).toContain('Plug in a camera');
    expect(html).toContain('NO CAMERA');
    expect(html).not.toContain('data-testid="ptp-tile"');
  });

  it('labels the sample device and disables everything that would talk to hardware', () => {
    const session = new PtpSession();
    session.loadSample(PTP_SAMPLE);
    const html = render(session);
    expect(html).toContain('Simulated data.');
    expect(html).toContain('SAMPLE');
    expect(html).not.toContain('>CONNECTED<');
    expect(html.match(/data-testid="ptp-tile"/g)).toHaveLength(PTP_SAMPLE.files.length);
    expect(html).toMatch(/disabled=""[^>]*aria-label="Capture"|aria-label="Capture"[^>]*disabled=""|disabled=""[^>]*title="Sample device/);
    expect(PTP_SAMPLE.info.serialNumber).toBe('SAMPLE');
    for (const url of Object.values(PTP_SAMPLE.thumbs)) expect(url.startsWith('data:image/svg+xml')).toBe(true);
  });

  it('sample folders filter the file list without a camera', () => {
    const session = new PtpSession();
    session.loadSample(PTP_SAMPLE);
    session.openFolder(4);
    expect(session.loaded().map((o) => o.info.filename)).toEqual(['NOTES.TXT']);
    session.openFolder('root');
    expect(session.loaded()).toEqual([]);
  });

  it('shows the unplugged state', () => {
    const session = new PtpSession();
    session.set({ phase: 'lost', error: 'The camera was unplugged or switched off.' });
    const html = render(session);
    expect(html).toContain('UNPLUGGED');
    expect(html).toContain('data-state="offline"');
  });
});
