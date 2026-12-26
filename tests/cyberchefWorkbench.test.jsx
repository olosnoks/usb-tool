import { describe, it, expect } from 'vitest';
import React from 'react';
import { readFileSync } from 'node:fs';
import { renderToString } from 'react-dom/server';
import { SerialProvider } from '../src/context/SerialContext';
import CyberChefWorkbench from '../src/components/tools/CyberChefWorkbench';
import { Chef, ExecutionContext, registry } from '../src/utils/cyberchef/index.js';
import {
  EXAMPLES, DEFAULT_FAVOURITES, applyEol, base64ToBytes, continueOptions, describeBytes, detectEol,
  holdScripts, serializeRecipe, stepOptions, toUiSteps
} from '../src/components/tools/cyberchef/cyberchefData.js';
import { normalizeSteps } from '../src/utils/cyberchef/recipeUrl.js';

const render = (props) =>
  renderToString(<SerialProvider><CyberChefWorkbench {...props} /></SerialProvider>).replace(/<!-- -->/g, '');
const bytes = (s) => new TextEncoder().encode(s);
const chain = [{ op: 'To Hex' }, { op: 'To Base64' }, { op: 'To Hex' }];
const bake = (input, recipe, options) => new Chef().bake(input, recipe, options);

describe('CyberChef workbench UI', () => {
  it('opens empty with the rail, recipe and IO panes and one primary action', () => {
    const html = render();
    for (const s of ['DATA-CHEF', 'Waiting for input', 'No recipe yet', 'Load example', 'Favourites', 'Input', 'Output', 'Auto-bake']) {
      expect(html).toContain(s);
    }
    expect(html).toContain('data-empty-state');
    expect(html).toContain(`${registry.getAll().length} operations`);
    expect(html).not.toContain('Simulated data.');
  });

  it('shows the failing step and its message on that step', () => {
    const html = render({
      initial: {
        inputText: 'abc',
        activeRecipe: toUiSteps([{ op: 'To Hex' }, { op: 'Gunzip' }]),
        errorStepIndex: 1,
        errorMsg: 'Step 2 failed: bad header'
      }
    });
    expect(html).toContain('data-state="error"');
    expect(html).toContain('Step 2 failed');
    expect(html).toMatch(/data-step="2" data-step-error="true"/);
    expect(html).not.toMatch(/data-step="1" data-step-error/);
  });

  it('labels mock stream input as sample data', () => {
    const html = render({ initial: { inputText: '$GNGGA', sampleSource: 'mock_nmea' } });
    expect(html).toContain('Simulated data.');
    expect(html).toContain('SAMPLE');
  });

  it('offers Continue and Step while paused', () => {
    const html = render({
      initial: { inputText: 'abc', activeRecipe: toUiSteps(chain), paused: true, pausedStepIndex: 1 }
    });
    expect(html).toContain('Paused at step 2');
    expect(html).toContain('Continue');
    expect(html).toContain('PAUSED');
  });
});

describe('breakpoints and stepping', () => {
  const stopAt = (index) => chain.map((s, i) => ({ ...s, breakpoint: i === index }));

  it('pauses before the first step when it has a breakpoint', async () => {
    const dish = await bake('hi', stopAt(0));
    expect(dish.paused).toBe(true);
    expect(dish.pausedStepIndex).toBe(0);
    expect(dish.toString()).toBe('hi');
  });

  it('Step runs exactly the paused step on the output of the earlier ones', async () => {
    const dish = await bake('hi', stopAt(1), stepOptions(1));
    expect(dish.pausedStepIndex).toBe(2);
    expect(dish.toString()).toBe((await bake('hi', chain.slice(0, 2))).toString());
  });

  it('Continue finishes with the same output as an uninterrupted bake', async () => {
    const dish = await bake('hi', stopAt(1), continueOptions(1));
    expect(dish.paused).toBe(false);
    expect(dish.toString()).toBe((await bake('hi', chain)).toString());
  });

  it('a thrown error names the failing step', async () => {
    await expect(bake('plain text', [{ op: 'To Hex' }, { op: 'Gunzip' }])).rejects.toMatchObject({ stepIndex: 1 });
    await expect(bake('x', [{ op: 'No Such Operation' }])).rejects.toMatchObject({ stepIndex: 0 });
  });

  it('exports ExecutionContext from the engine entry point', () => {
    expect(typeof ExecutionContext).toBe('function');
  });
});

describe('input and output indicators', () => {
  it('counts bytes and lines and names the encoding and line ending', () => {
    expect(describeBytes(bytes(''))).toEqual({ bytes: 0, lines: 0, encoding: '-', eol: '-' });
    expect(describeBytes(bytes('a\r\nb'))).toEqual({ bytes: 4, lines: 2, encoding: 'ASCII', eol: 'CRLF' });
    expect(describeBytes(bytes('é\nx\ry'))).toMatchObject({ encoding: 'UTF-8', eol: 'Mixed', lines: 3 });
    expect(describeBytes(new Uint8Array([0x1f, 0x8b, 0]))).toMatchObject({ encoding: 'Binary' });
    expect(describeBytes(new Uint8Array([0xff, 0xfe]))).toMatchObject({ encoding: 'Binary' });
  });

  it('applies the chosen line ending and detects an existing one', () => {
    expect(applyEol('a\nb', 'CRLF')).toBe('a\r\nb');
    expect(applyEol('a\r\nb', 'LF')).toBe('a\nb');
    expect(detectEol('a\rb')).toBe('CR');
  });

  it('recovers the exact binary output bytes from a bake', async () => {
    const dish = await bake('ff 00 80', [{ op: 'From Hex' }]);
    expect([...base64ToBytes(dish.toBase64())]).toEqual([255, 0, 128]);
  });
});

describe('recipes and examples', () => {
  it('keeps disabled and breakpoint flags through save and load', () => {
    const saved = serializeRecipe(toUiSteps([{ op: 'To Hex', disabled: true }, { op: 'To Base64', breakpoint: true }]));
    const loaded = toUiSteps(normalizeSteps(JSON.parse(JSON.stringify(saved))));
    expect(loaded.map((s) => [s.op, s.disabled, s.breakpoint])).toEqual([['To Hex', true, false], ['To Base64', false, true]]);
  });

  it('switches Custom Script steps off when a recipe comes from outside', async () => {
    const { steps, held } = holdScripts(toUiSteps([{ op: 'To Hex' }, { op: 'custom_script', args: { code: 'throw 1' } }]));
    expect(held).toBe(1);
    expect(steps.map((s) => s.disabled)).toEqual([false, true]);
    expect((await bake('A', steps)).toString()).toBe('41');
  });

  it('every default favourite and example step exists', () => {
    for (const name of DEFAULT_FAVOURITES) expect(registry.get(name)?.name).toBe(name);
    for (const e of EXAMPLES) for (const s of e.steps) expect(registry.has(s.op)).toBe(true);
  });

  it('bakes each example', async () => {
    const [gzip, log, hex] = await Promise.all(EXAMPLES.map((e) => bake(e.input, e.steps)));
    expect(JSON.parse(gzip.toString()).host).toBe('broker.example.com');
    expect(log.toString()).toContain('198.51.100.7');
    expect(hex.toString()).toContain('|.ELF');
  });

  it('reads the gzip fixture', async () => {
    const file = readFileSync(new URL('./fixtures/cyberchef/config.gz', import.meta.url));
    const dish = await bake(new Uint8Array(file), [{ op: 'Gunzip' }]);
    expect(dish.toString()).toContain('demo-sensor');
  });
});
