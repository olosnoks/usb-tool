import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { renderToString } from 'react-dom/server';
import Workbench from '../src/components/tools/PwnedPasswordsCheckerWorkbench';
import { checkEntries, makeRangeFetcher, parsePasswordCsv, resultsToCsv, sha1Upper, isRangeBody, MAX_FAILURES_IN_A_ROW } from '../src/utils/breachCheck';
import { estimateStrength, generatePassword } from '../src/utils/pwnedStrength';
import { SAMPLE_CSV, SAMPLE_PASSWORD, sampleFetchRange } from '../src/data/samples/pwned-passwordsSample';

describe('Pwned Passwords workbench', () => {
  it('opens on an empty masked field with one Check action', () => {
    const html = renderToString(<Workbench />);
    expect(html).toContain('BREACH-CHECK');
    expect(html).toMatch(/type="password"/);
    expect(html).toMatch(/spellcheck="false"/i);
    expect(html).toContain('Not checked yet');
    expect(html).not.toContain('Simulated data');
  });

  it('labels the example, keeps it masked and offers no live check', () => {
    const html = renderToString(<Workbench initialSample />);
    expect(html).toContain('Simulated data');
    expect(html).toContain('SAMPLE');
    expect(html).toContain('48,213');
    expect(html).toContain('29019');
    expect(html).toMatch(/type="password"/);
  });

  it('renders the list tab with its empty state', () => {
    expect(renderToString(<Workbench initialTab="list" />)).toContain('No results yet');
  });
});

describe('sample data', () => {
  it('matches the fake passwords, with padding rows', async () => {
    const entries = parsePasswordCsv(SAMPLE_CSV).entries;
    const fetchRange = vi.fn(sampleFetchRange);
    const { results } = await checkEntries(entries, { fetchRange });
    expect(results.map((r) => r.count)).toEqual([48213, 6, 37, 0, 912, 48213, 0]);
    expect(results[0]).toMatchObject({ prefix: (await sha1Upper(SAMPLE_PASSWORD)).slice(0, 5), decoys: 24, reuse: 2 });
    expect(results[0].returned).toBeGreaterThan(700);
  });

  it('keeps passwords, hashes, masks and prefixes out of the export', async () => {
    const entries = parsePasswordCsv(SAMPLE_CSV).entries;
    const { results, sent } = await checkEntries(entries, { fetchRange: sampleFetchRange });
    const csv = resultsToCsv(results);
    for (const e of entries) expect(csv).not.toContain(e.password);
    for (const p of sent) expect(csv).not.toContain(p);
    expect(csv).not.toContain('•');
  });
});

describe('range safety', () => {
  it('rejects a reply that is not a range instead of reporting "not found"', async () => {
    const fetchRange = makeRangeFetcher(async () => new Response('<html>proxy login</html>', { status: 200 }));
    const { results } = await checkEntries([{ password: 'x' }], { fetchRange });
    expect(results[0].count).toBe(-1);
    expect(results[0].error).toMatch(/unexpected response/);
    expect(isRangeBody(`${'A'.repeat(35)}:3`, 'sha1')).toBe(true);
    expect(isRangeBody(`${'A'.repeat(27)}:0`, 'ntlm')).toBe(true);
  });

  it('stops a run after several failed requests in a row', async () => {
    const entries = Array.from({ length: 40 }, (_, i) => ({ password: `fake-${i}` }));
    const fetchRange = vi.fn(async () => { throw new Error('offline'); });
    const r = await checkEntries(entries, { fetchRange });
    expect(fetchRange).toHaveBeenCalledTimes(MAX_FAILURES_IN_A_ROW);
    expect(r.results).toHaveLength(MAX_FAILURES_IN_A_ROW);
    expect(r.stopped).toBe('offline');
  });
});

describe('strength estimate', () => {
  it('rates short and common passwords low, long random ones high', () => {
    expect(estimateStrength('').score).toBe(0);
    expect(estimateStrength('abc123').score).toBeLessThanOrEqual(1);
    expect(estimateStrength('P@ssw0rd2024!').score).toBeLessThanOrEqual(2);
    expect(estimateStrength('P@ssw0rd2024!').reasons.map((x) => x.text).join(' ')).toMatch(/common word/);
    expect(estimateStrength('aaaaaaaaaaaaaaaa').score).toBeLessThanOrEqual(2);
    expect(estimateStrength('vT7#qLm2!zRw9^Kd').score).toBe(4);
  });

  it('generates a password using every character set', () => {
    const p = generatePassword();
    expect(p).toHaveLength(20);
    expect(p).toMatch(/[a-z]/);
    expect(p).toMatch(/[A-Z]/);
    expect(p).toMatch(/\d/);
    expect(p).toMatch(/[^A-Za-z0-9]/);
    expect(generatePassword()).not.toBe(p);
  });
});
