import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { renderToString } from 'react-dom/server';
import AvrIspWorkbench from '../src/components/tools/AvrIspWorkbench';
import { AvrIspClient, watchUnplug } from '../src/utils/avrIspDriver';
import { FakeSerialPort, SerialLink } from '../src/utils/serialLink';

const render = (props) => renderToString(<AvrIspWorkbench {...props} />).replace(/<!-- -->/g, '');
// The opening tag of the button whose content ends with `label`.
const buttonTag = (html, label) => html.split('<button').find((part) => part.split('</button>')[0].endsWith(label));

describe('AVR ISP workbench', () => {
  it('opens with an empty state and Connect as the only primary action', () => {
    const html = render();
    expect(html).toContain('data-empty-state');
    expect(html).toContain('No chip read yet');
    expect(html).toContain('Not connected');
    expect(html.match(/bg-amber-400 hover:bg-amber-300/g)).toHaveLength(1);
    expect(buttonTag(html, '<span>Connect programmer</span>')).toContain('bg-amber-400');
    expect(buttonTag(html, 'Chip erase')).toContain('disabled=""');
    expect(html).not.toContain('Simulated data');
  });

  it('sample MCU is labelled, never "connected", and hardware actions give a reason', () => {
    const html = render({ initialSample: true });
    expect(html).toContain('Simulated data');
    expect(html).toContain('>Sample<');
    expect(html).not.toContain('Programmer ready');
    expect(html).toContain('1E 95 0F');
    expect(html).toContain('0C 94 34 00');
    for (const label of ['Chip erase', 'Burn as bootloader', 'Write fuses', 'Write lock bits', 'Read', 'Verify']) {
      const tag = buttonTag(html, label);
      expect(tag, label).toContain('disabled=""');
      expect(tag, label).toContain('Sample MCU: nothing is sent to hardware.');
    }
  });

  it('shows the equivalent command line', () => {
    const html = render({ initialSample: true, initialTab: 'cmd' });
    expect(html).toContain('avrdude -c stk500v1 -p m328p');
  });
});

describe('unplugging the programmer', () => {
  it('closes the client and reports it, without throwing', async () => {
    const serial = new EventTarget();
    const port = new FakeSerialPort(() => {});
    const link = new SerialLink(port);
    await link.open({ baudRate: 19200 });
    const client = new AvrIspClient(() => {});
    client.link = link;
    client.isConnected = true;
    const offline = vi.fn();
    client.onDisconnect = offline;
    const lost = vi.fn();
    const stop = watchUnplug(serial, client, lost);
    const event = (target) => {
      const e = new Event('disconnect');
      Object.defineProperty(e, 'target', { value: target });
      return e;
    };
    serial.dispatchEvent(event({}));
    expect(lost).not.toHaveBeenCalled();
    serial.dispatchEvent(event(port));
    expect(lost).toHaveBeenCalledWith('Programmer unplugged.');
    await vi.waitFor(() => expect(offline).toHaveBeenCalled());
    expect(client.isConnected).toBe(false);
    stop();
  });
});
