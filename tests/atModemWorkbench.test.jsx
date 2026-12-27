import React from 'react';
import { describe, it, expect } from 'vitest';
import { renderToString } from 'react-dom/server';
import AtModemWorkbench, { storableCommands } from '../src/components/tools/AtModemWorkbench.jsx';
import { signalBars } from '../src/components/tools/AtModemViews.jsx';

const text = (el) => renderToString(el).replace(/<!-- -->/g, '');

// Server render without a serial provider or browser APIs.
describe('AtModemWorkbench', () => {
  it('renders the idle state with an empty state and no readings', () => {
    const html = text(<AtModemWorkbench />);
    expect(html).toContain('AT Modem Console');
    expect(html).toContain('CELL-AT');
    expect(html).toContain('NOT CONNECTED');
    expect(html).toContain('data-state="offline"');
    expect(html).toContain('This view has no serial context');
    expect(html).toContain('Identify module');
    expect(html).toContain('data-empty-state');
    expect(html).toContain('data-bars="0"');
    expect(html).toContain('Load sample');
    expect(html).not.toContain('Simulated');
  });

  it('labels the sample, reads SAMPLE and disables hardware actions with a reason', () => {
    const html = text(<AtModemWorkbench initialSample />);
    expect(html).toContain('Simulated data.');
    expect(html).toContain('>SAMPLE<');
    expect(html).not.toContain('Port open');
    expect(html).toContain('Exit sample');
    expect(html).not.toContain('Connect port<');
    expect(html).toContain('Sample data: exit the sample to use a modem.');
    expect(html).toContain('Sample Network');
    expect(html).toContain('SAMPLE-LTE');
    expect(html).toContain('data-bars="3"');
  });

  it.each([
    ['signal', 'Signal log (24)'],
    ['network', 'registered, home network'],
    ['apn', '192.0.2.45'],
    ['sms', '+15550142'],
    ['gnss', '-98'],
    ['commands', 'Your command list'],
  ])('fills the %s panel from the sample', (tab, expected) => {
    expect(text(<AtModemWorkbench initialSample initialTab={tab} />)).toContain(expected);
  });

  it('never keeps a PIN or password in the stored command list', () => {
    expect(storableCommands('AT+CSQ\nAT+CPIN="1234"\nAT+CPWD="SC","1111","2222"'))
      .not.toMatch(/1234|1111|2222/);
    expect(storableCommands('AT+CSQ\nAT')).toBe('AT+CSQ\nAT');
  });

  it('rates signal bars from RSRP, else RSSI', () => {
    expect(signalBars(-75, -110)).toBe(5);
    expect(signalBars(-93, null)).toBe(3);
    expect(signalBars(-130, null)).toBe(1);
    expect(signalBars(null, -85)).toBe(3);
    expect(signalBars(null, null)).toBe(0);
  });
});
