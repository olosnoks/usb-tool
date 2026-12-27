import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { renderToString } from 'react-dom/server';
import UsbTmcWorkbench, { instrumentStatus } from '../src/components/tools/UsbTmcWorkbench';
import { UsbTmcDevice, buildTrigger, watchUnplug } from '../src/utils/usbtmcDriver';
import { detectProfile, readScopeSettings, psuCommands, turnsOutputOn, limitResult, presetsFor } from '../src/utils/scpiTools';
import { commandTree, allCommands, completeCommand } from '../src/utils/usbtmcCommandTree';
import { SAMPLE_INSTRUMENTS, createSampleInstrument, sampleWaveforms, sampleReadings, sampleScreen } from '../src/data/samples/usbtmcSample';

const render = (props) => renderToString(<UsbTmcWorkbench {...props} />);

describe('USBTMC workbench', () => {
  it('opens on an empty state that says what to plug in', () => {
    const html = render();
    expect(html).toContain('data-empty-state');
    expect(html).toContain('Plug in an instrument');
    expect(html).toContain('NO INSTRUMENT');
    expect(html).toContain('BENCH-TMC');
    expect(html).not.toContain('Simulated data.');
  });

  it('labels the sample instrument and disables everything that would talk to hardware', () => {
    const html = render({ initialSample: 'scope' });
    expect(html).toContain('Simulated data.');
    expect(html).toContain('>SAMPLE<');
    expect(html).not.toContain('>CONNECTED<');
    expect(html).toContain('SAMPLE-SCOPE 4');
    for (const label of ['Abort / clear', 'STB?', 'Read errors']) {
      const button = html.split('<button').find((b) => b.split('</button>')[0].replace(/<[^>]*>/g, '').endsWith(label));
      expect(button, label).toContain('disabled=""');
    }
  });

  it('renders the scope, meter and supply pages from sample data', () => {
    expect(render({ initialSample: 'scope', initialTab: 'scope' })).toContain('data-testid="usbtmc-graticule"');
    const meter = render({ initialSample: 'dmm', initialTab: 'logger' });
    expect(meter).toContain('data-testid="usbtmc-reading"');
    expect(meter).not.toContain('data-testid="usbtmc-supply"');
    expect(render({ initialSample: 'psu', initialTab: 'logger' })).toContain('data-testid="usbtmc-supply"');
  });

  it('goes offline when the instrument is unplugged', () => {
    const listeners = {};
    const usb = {
      addEventListener: (name, fn) => { listeners[name] = fn; },
      removeEventListener: vi.fn()
    };
    const device = {};
    const lost = vi.fn();
    const stop = watchUnplug(usb, device, lost);
    listeners.disconnect({ device: {} });
    expect(lost).not.toHaveBeenCalled();
    listeners.disconnect({ device });
    expect(lost).toHaveBeenCalledTimes(1);
    stop();
    expect(usb.removeEventListener).toHaveBeenCalled();
    expect(instrumentStatus({ lost: true })).toEqual({ state: 'offline', label: 'UNPLUGGED' });
    expect(instrumentStatus({ connected: true, logging: true }).label).toBe('LOGGING');
  });
});

describe('sample instruments', () => {
  it('are obviously invented, deterministic and classified correctly', async () => {
    for (const [kind, s] of Object.entries(SAMPLE_INSTRUMENTS)) {
      const id = detectProfile(await createSampleInstrument(kind).query('*IDN?'));
      expect(id).toMatchObject({ maker: 'Example Instruments', serial: 'SAMPLE', kind, family: 'generic' });
      expect(s.idn).toContain('SAMPLE');
    }
    expect(sampleWaveforms()).toEqual(sampleWaveforms());
    expect(sampleReadings('dmm')).toEqual(sampleReadings('dmm'));
    expect(sampleScreen().url.startsWith('data:image/svg+xml')).toBe(true);
    await expect(createSampleInstrument('dmm').query('NOPE?')).rejects.toThrow(/no canned reply/);
  });
});

describe('command tree', () => {
  it('matches the instrument class and dialect and keeps every preset reachable', () => {
    for (const idn of ['RIGOL,DS1054Z,1,1', 'KEYSIGHT,DSOX1204G,1,1', 'Siglent,SDS1104X-E,1,1', 'TEKTRONIX,TBS1102B,1,1', 'RIGOL,DP832,1,1', 'Siglent,SDG1032X,1,1']) {
      expect(commandTree(detectProfile(idn)).length).toBeGreaterThan(2);
    }
    const scope = detectProfile('Siglent,SDS1104X-E,1,1');
    expect(allCommands(scope)).toContain('C1:VDIV?');
    expect(presetsFor(scope).length).toBeGreaterThan(6);
    expect(commandTree(scope, 'volts per').flatMap((g) => g.items.map((i) => i.cmd))).toEqual(['C1:VDIV?']);
    expect(commandTree(scope, 'zzz')).toEqual([]);
  });

  it('completes and cycles with Tab', () => {
    const list = ['MEAS:VOLT:DC?', 'MEAS:VOLT:AC?', '*IDN?'];
    expect(completeCommand('meas:', list, 0)).toBe('MEAS:VOLT:DC?');
    expect(completeCommand('meas:', list, 1)).toBe('MEAS:VOLT:AC?');
    expect(completeCommand('meas:', list, 2)).toBe('MEAS:VOLT:DC?');
    expect(completeCommand('', list)).toBeNull();
    expect(completeCommand('x', list)).toBeNull();
  });
});

describe('scope settings, supply commands and limits', () => {
  it('reads timebase and channel scales, stopping at the first failure', async () => {
    const good = await readScopeSettings(createSampleInstrument('scope'), { family: 'generic' }, [1, 2]);
    expect(good).toMatchObject({ timebase: 5e-4, channels: { 1: { scale: 1, offset: 0 }, 2: { scale: 0.5 } }, error: null });
    const query = vi.fn(async () => { throw new Error('timed out'); });
    const bad = await readScopeSettings({ query }, { family: 'tek' }, [1, 2]);
    expect(bad.error).toBe('timed out');
    expect(query).toHaveBeenCalledTimes(1);
  });

  it('builds supply commands per dialect', () => {
    expect(psuCommands('rigol', 2, { volts: 5, amps: 1 }).set).toEqual([':APPL CH2,5,1']);
    expect(psuCommands('siglent', 1, { volts: 5, amps: 1 }).set).toEqual(['CH1:VOLT 5', 'CH1:CURR 1']);
    expect(psuCommands('generic', 1, { volts: 5, amps: 1 }).on).toEqual(['INST:NSEL 1', 'OUTP ON']);
  });

  it('spots commands that switch an output on', () => {
    for (const c of ['OUTP ON', ':OUTP CH1,ON', 'C1:OUTP ON', ':OUTP1 1', 'OUTPut:STATe ON']) expect(turnsOutputOn(c), c).toBe(true);
    for (const c of ['OUTP OFF', 'OUTP?', ':OUTP CH1,OFF', 'VOLT 1', ':CHAN1:DISP ON']) expect(turnsOutputOn(c), c).toBe(false);
  });

  it('judges readings against optional limits', () => {
    expect(limitResult(3, '', '')).toBeNull();
    expect(limitResult(3, '2', '')).toBe('pass');
    expect(limitResult(3, '', '2')).toBe('fail');
    expect(limitResult(Infinity, '0', '10')).toBe('fail');
  });
});

describe('USB488 trigger', () => {
  it('sends a header-only TRIGGER message with a fresh bTag', async () => {
    const sent = [];
    const inst = new UsbTmcDevice({ write: async (b) => sent.push(b) });
    await inst.trigger();
    expect(sent[0]).toEqual(buildTrigger(1));
    expect(Array.from(sent[0].slice(0, 3))).toEqual([128, 1, 0xfe]);
    expect(sent[0].length).toBe(12);
  });
});
