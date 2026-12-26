import React from 'react';
import { describe, it, expect, beforeEach } from 'vitest';
import { renderToString } from 'react-dom/server';
import SessionLogPanel from '../src/components/tools/SessionLogPanel';
import { record, getEntries, parseJsonLog, _resetForTests } from '../src/utils/sessionLog';
import { buildReport, devicesSeen, filterEntries, normalizeEntries, summarize, formatDuration } from '../src/utils/sessionReport';
import { SAMPLE_ENTRIES } from '../src/data/samples/sessionLogSample';

const render = (props) => renderToString(<SessionLogPanel {...props} />).replace(/<!-- -->/g, '');

beforeEach(() => _resetForTests());

describe('Session Log panel', () => {
  it('shows an empty state with Load example', () => {
    const html = render();
    expect(html).toContain('data-empty-state');
    expect(html).toContain('Load example');
    expect(html).toContain('Log empty');
    expect(html).not.toContain('Simulated data.');
  });

  it('labels the example, masks its password and leaves the real log alone', () => {
    record('Real Tool', 'info', 'real entry');
    const html = render({ initialSample: true });
    expect(html).toContain('Simulated data.');
    expect(html).toContain('>SAMPLE<');
    expect(html).toContain('Exit example');
    expect(html).not.toContain('real entry');
    expect(html).not.toContain('example-not-real');
    expect(getEntries().map((e) => e.text)).toEqual(['real entry']);
    expect(render()).toContain('real entry');
    expect(render()).not.toContain('Example Phone');
  });

  it('previews a masked report', () => {
    const html = render({ initialSample: true, initialTab: 'report' });
    expect(html).toContain('data-testid="export-preview"');
    expect(html).toContain('Download .md');
    expect(html).not.toContain('example-not-real');
  });
});

describe('session report', () => {
  it('summarizes duration, tools, devices and errors', () => {
    const s = summarize(SAMPLE_ENTRIES);
    expect([s.entries, s.devices, s.errors, s.warnings, s.tools.length]).toEqual([23, 3, 2, 1, 5]);
    expect(formatDuration(s.duration)).toBe('10m 05s');
    expect(formatDuration(3660000)).toBe('1h 01m');
    const phone = devicesSeen(SAMPLE_ENTRIES).find((d) => d.info.name === 'Example Phone');
    expect(phone).toMatchObject({ unplugged: true, events: 2 });
  });

  it('filters by tool, level, search, time range and pins', () => {
    const n = (f) => filterEntries(SAMPLE_ENTRIES, f).length;
    expect(n({ tool: 'USB-PD Trigger' })).toBe(4);
    expect(n({ levels: new Set(['error']) })).toBe(2);
    expect(n({ query: 'broker was down' })).toBe(1);
    expect(n({ lastMinutes: 1 })).toBe(2);
    expect(n({ from: SAMPLE_ENTRIES[1].t, to: SAMPLE_ENTRIES[3].t })).toBe(3);
    expect(n({ pinnedOnly: true })).toBe(3);
  });

  it('builds Markdown with the chosen title and sections, masked by default', () => {
    const md = buildReport(SAMPLE_ENTRIES, { title: 'Ticket 7', sessionNote: 'api_key=abc123' });
    expect(md).toContain('# Ticket 7');
    expect(md).toContain('## Pinned and annotated');
    expect(md).not.toContain('example-not-real');
    expect(md).not.toContain('abc123');
    const only = buildReport(SAMPLE_ENTRIES, { sections: ['devices'] });
    expect(only).toContain('## Devices seen');
    expect(only).not.toContain('## Timeline');
    expect(buildReport(SAMPLE_ENTRIES, { redact: false })).toContain('example-not-real');
    expect(buildReport([], {})).toContain('No entries.');
  });

  it('escapes logged text in HTML and Markdown', () => {
    const list = [{ seq: 1, t: 0, tool: 'x', level: 'error', text: '<img src=x onerror=alert(1)> password=hunter2' }];
    for (const format of ['html', 'md']) {
      const out = buildReport(list, { format, sections: ['problems'], title: '<script>' });
      expect(out).not.toContain('<img');
      expect(out).not.toContain('<script>');
      expect(out).not.toContain('hunter2');
    }
  });

  it('writes JSON that opens again with notes and pins', () => {
    const json = buildReport(SAMPLE_ENTRIES, { format: 'json', title: 'T', sessionNote: 'done' });
    expect(json).not.toContain('example-not-real');
    expect(JSON.parse(json)).toMatchObject({ title: 'T', sessionNote: 'done', redacted: true });
    const back = normalizeEntries(parseJsonLog(json));
    expect(back).toHaveLength(SAMPLE_ENTRIES.length);
    expect(back.filter((e) => e.pinned)).toHaveLength(2);
    expect(back.some((e) => e.note)).toBe(true);
  });

  it('makes a damaged file safe to show and reports bad JSON', () => {
    expect(normalizeEntries([{ t: 1e20, text: 'x', level: 'nope', tool: 5, note: {} }])).toEqual([{ seq: 1, t: 0, tool: 'unknown', level: 'info', text: 'x' }]);
    expect(() => parseJsonLog('{"entries": [')).toThrow(SyntaxError);
  });
});
