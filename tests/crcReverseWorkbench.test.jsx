import React from 'react';
import { describe, it, expect } from 'vitest';
import { renderToString } from 'react-dom/server';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import CrcReverseWorkbench, { mergeCandidates, rankMatches } from '../src/components/tools/CrcReverseWorkbench.jsx';
import {
  CRC_CATALOGUE, allChecksums, bytesFromInput, cName, crcOf, findCrcModel, generateC, hexOf, locateCrc,
  matchExpected, parseHex, parseModel, parseSampleText, reverseCrc, revengString, wireBytes,
} from '../src/utils/crcReverse.js';
import { CALC_EXAMPLE, REVERSE_EXAMPLE, LOCATE_EXAMPLE } from '../src/data/samples/crc-reverseSample.js';

const hasGcc = spawnSync('gcc', ['--version']).status === 0;

describe('CrcReverseWorkbench', () => {
  it('first open shows the calculator, an empty state and one example button', () => {
    const html = renderToString(<CrcReverseWorkbench />);
    for (const text of ['CRC Reverse', 'CRC-LAB', 'Calculator', 'Reverse', 'Locate', 'Expected value', 'Load example', 'No input']) {
      expect(html).toContain(text);
    }
    expect(html).toContain('data-empty-state');
    expect(html).not.toContain('Simulated data');
  });

  it('every tab has its own empty state', () => {
    expect(renderToString(<CrcReverseWorkbench initialTab="reverse" />)).toContain('No model yet');
    expect(renderToString(<CrcReverseWorkbench initialTab="locate" />)).toContain('Which bytes does the CRC cover?');
  });

  it('the example is labelled, reads SAMPLE and shows the model card with C code', () => {
    const html = renderToString(<CrcReverseWorkbench initialExample />);
    expect(html).toContain('Simulated data');
    expect(html).toContain('SAMPLE');
    expect(html).toContain('crc16_modbus');
    expect(html).toContain('match LE');
  });
});

describe('example data', () => {
  it('calculator: the expected bytes are CRC-16/MODBUS sent low byte first', () => {
    const list = allChecksums(bytesFromInput(CALC_EXAMPLE.text, CALC_EXAMPLE.mode));
    expect(matchExpected(list, CALC_EXAMPLE.expected).swapped.map((c) => c.name)).toContain('CRC-16/MODBUS');
  });

  it('reverse: every frame parses and solves to CRC-16/MODBUS, listed once', async () => {
    const { samples, errors } = parseSampleText(REVERSE_EXAMPLE.text, REVERSE_EXAMPLE);
    expect(errors).toEqual([]);
    expect(samples).toHaveLength(5);
    const { candidates } = await reverseCrc(samples, { orders: ['be', 'le'] });
    const merged = mergeCandidates(candidates);
    expect(merged).toHaveLength(1);
    expect(merged[0]).toMatchObject({ name: 'CRC-16/MODBUS', byteOrder: 'le', determined: true });
  });

  it('locate: CRC-16/XMODEM over the bytes after the marker', async () => {
    const { matches } = await locateCrc(parseHex(LOCATE_EXAMPLE.frame), { k: LOCATE_EXAMPLE.checksumBytes });
    expect(matches).toContainEqual(expect.objectContaining({ name: 'CRC-16/XMODEM', start: 2, end: 8 }));
  });
});

describe('input parsing', () => {
  it('reports the position of a bad character', () => {
    expect(() => parseHex('01 0G 02')).toThrow('position 5');
  });

  it('does not silently re-pair digits of an odd-length group', () => {
    expect(() => parseHex('010 203')).toThrow('Odd number');
    expect(Array.from(parseHex('1 2 0x03,\\x04:0506'))).toEqual([1, 2, 3, 4, 5, 6]);
  });

  it('numbers sample errors by the real line, skipping blanks and comments', () => {
    const { errors, samples } = parseSampleText('# note\n\n010203\n\nZZ0102', { tailBytes: 1 });
    expect(samples[0].line).toBe(3);
    expect(errors[0]).toMatch(/^line 5:/);
  });

  it('a bad custom model names the field', () => {
    const good = { width: '8', poly: '0x07', init: '0', refin: false, refout: false, xorout: '00' };
    expect(crcOf(parseHex('31 32 33 34 35 36 37 38 39'), parseModel(good))).toBe(0xf4n);
    expect(() => parseModel({ ...good, width: '65' })).toThrow('Width');
    expect(() => parseModel({ ...good, poly: '0x107' })).toThrow('Poly does not fit');
    expect(() => parseModel({ ...good, init: 'x' })).toThrow('Init');
  });
});

describe('solver and locate fixes', () => {
  it('residue follows the RevEng definition (before the final XOR)', () => {
    expect(revengString(findCrcModel('CRC-32/ISO-HDLC'))).toContain('residue=0xdebb20e3');
    expect(revengString(findCrcModel('CRC-16/X-25'))).toContain('residue=0xf0b8');
  });

  it('a one-byte checksum is not reported once per byte order', async () => {
    const payload = parseHex('10 20 30 40');
    const crc = crcOf(payload, findCrcModel('CRC-8/SMBUS'));
    const frame = Uint8Array.from([...payload, Number(crc)]);
    const located = await locateCrc(frame, { k: 1 });
    expect(located.matches.every((m) => m.byteOrder === 'be')).toBe(true);
    const { candidates } = await reverseCrc([{ payload, checksum: frame.slice(4) }], { orders: ['be', 'le'] });
    expect(candidates.every((c) => c.byteOrder === 'be')).toBe(true);
  });

  it('ranks wide matches ahead of narrow chance matches', () => {
    const ranked = rankMatches([{ width: 8, start: 0 }, { width: 16, start: 3 }, { width: 16, start: 1 }]);
    expect(ranked.map((m) => [m.width, m.start])).toEqual([[16, 1], [16, 3], [8, 0]]);
  });

  it('wire bytes in both orders', () => {
    expect(Array.from(wireBytes(0x0bc4n, 16))).toEqual([0x0b, 0xc4]);
    expect(Array.from(wireBytes(0x0bc4n, 16, 'le'))).toEqual([0xc4, 0x0b]);
  });
});

describe('generated C', () => {
  it('names the function after the model', () => {
    expect(cName('CRC-16/MODBUS')).toBe('crc16_modbus');
    expect(cName('')).toBe('crc_custom');
  });

  it.skipIf(!hasGcc)('bitwise and table code reproduce the check value of every catalogue model', () => {
    const dir = mkdtempSync(join(tmpdir(), 'crc-c-'));
    try {
      const calls = [];
      const units = [];
      CRC_CATALOGUE.forEach((m, i) => {
        for (const table of [false, true]) {
          const name = `crc_${i}_${table ? 't' : 'b'}`;
          units.push(generateC(m, { name, table }).replace(/reflect_bits/g, `reflect_${i}_${table ? 't' : 'b'}`));
          calls.push(`  if (${cName(name)}((const uint8_t *)"123456789", 9) != 0x${hexOf(m.check, m.width)}ULL) { puts("${m.name} ${table}"); bad = 1; }`);
        }
      });
      const file = join(dir, 'all.c');
      writeFileSync(file, `#include <stdio.h>\n${units.join('\n')}\nint main(void) {\n  int bad = 0;\n${calls.join('\n')}\n  return bad;\n}\n`);
      execFileSync('gcc', ['-std=c99', '-Wall', '-Werror', '-o', join(dir, 'all'), file]);
      const run = spawnSync(join(dir, 'all'), { encoding: 'utf8' });
      expect(run.stdout).toBe('');
      expect(run.status).toBe(0);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }, 60000);
});
