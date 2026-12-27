import React from 'react';
import { describe, it, expect } from 'vitest';
import { renderToString } from 'react-dom/server';
import PicobootWorkbench, { openImage } from '../src/components/tools/PicobootWorkbench.jsx';
import { buildSampleFile, buildSampleFlash, SAMPLE_FILE_NAME } from '../src/data/samples/picobootSample';
import { parseBinaryInfo, binaryInfoPins, planFlashSegments, readVectors } from '../src/utils/picoboot';

describe('PicobootWorkbench', () => {
  it('renders the disconnected state with an empty state and says it is untested on hardware', () => {
    const html = renderToString(<PicobootWorkbench />);
    expect(html).toContain('Connect PICOBOOT (WebUSB)');
    expect(html).toContain('Not connected');
    expect(html).toContain('UNTESTED ON HARDWARE');
    expect(html).toContain('mass-storage');
    expect(html).toContain('data-empty-state');
    expect(html).toContain('PICO-BOOT');
  });

  it('labels the sample device and never calls it connected', () => {
    const html = renderToString(<PicobootWorkbench initialSample />);
    expect(html).toContain('Simulated data.');
    expect(html).toContain('>SAMPLE<');
    expect(html).toContain('sample_blink');
    expect(html).toContain('nothing is sent to hardware');
    expect(html).not.toContain('Disconnect');
  });

  it('has sample data the real parsers read', () => {
    const flash = buildSampleFlash();
    const info = parseBinaryInfo(flash);
    expect(info.program).toMatchObject({ name: 'sample_blink', version: '1.0.0', board: 'pico' });
    expect(info.program.features).toHaveLength(2);
    const pins = binaryInfoPins(info.entries, 'RP2040');
    expect(pins.map((p) => p.pin)).toEqual([0, 1, 4, 5, 25]);
    expect(pins[0]).toMatchObject({ func: 'UART', labels: ['Console TX'] });
    expect(pins[3]).toMatchObject({ func: 'I2C', labels: ['Sensor SCL'] });
    expect(readVectors(flash, 'RP2040')).toMatchObject({ offset: 0x100, spInRam: true, resetInFlash: true });

    const file = openImage(SAMPLE_FILE_NAME, buildSampleFile().buffer);
    expect(file.info.program.version).toBe('1.1.0');
    expect(planFlashSegments(file.segments).eraseBytes).toBe(412 * 1024);
  });

  it('rejects other file types and empty files', () => {
    expect(() => openImage('a.hex', new ArrayBuffer(4))).toThrow(/Only \.bin and \.uf2/);
    expect(() => openImage('a.bin', new ArrayBuffer(0))).toThrow(/empty/);
    expect(() => openImage('a.uf2', new ArrayBuffer(100))).toThrow(/512-byte blocks/);
  });
});
