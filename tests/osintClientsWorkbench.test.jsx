import React from 'react';
import { describe, it, expect } from 'vitest';
import { renderToString } from 'react-dom/server';
import OsintClientsWorkbench, { lampFor } from '../src/components/tools/OsintClientsWorkbench';
import { ShodanView, SourceRail, SummaryHeader, UrlscanView, RawView } from '../src/components/tools/osint/OsintViews';
import { buildSample, SAMPLE_DETAIL_ID } from '../src/data/samples/osint-clientsSample';
import { diffSnapshot, summarize } from '../src/utils/osintLookup';

const s = buildSample();

describe('OsintClientsWorkbench first open', () => {
  it('shows the empty state, an idle lamp, the query bar and three sources', () => {
    const html = renderToString(<OsintClientsWorkbench />);
    expect(html).toContain('data-empty-state');
    expect(html).toContain('data-state="idle"');
    expect(html).toContain('INTEL-DESK');
    expect(html).toContain('Load example');
    for (const id of ['shodan', 'urlscan', 'hackertarget']) expect(html).toContain(`data-source="${id}"`);
    expect(html).toContain('type="password"');
    expect(html).not.toContain('Simulated data');
  });
});

describe('status lamp', () => {
  it('reads SAMPLE for the example and follows real results otherwise', () => {
    expect(lampFor({ sample: true, results: s.results }).label).toBe('SAMPLE');
    expect(lampFor({ busy: true, results: {} }).state).toBe('busy');
    expect(lampFor({ results: { a: { status: 'error' }, b: { status: 'skipped' } } }).state).toBe('error');
    expect(lampFor({ results: { a: { status: 'error' }, b: { status: 'ok' } } }).label).toBe('Partial results');
  });
});

describe('source views', () => {
  it('renders ports, banner, CVEs and the snapshot changes', () => {
    const html = renderToString(<ShodanView result={s.results.shodan} snapshot={s.snapshot} diff={diffSnapshot(s.snapshot, s.results.shodan.data)} sample />);
    expect(html).toContain('SSH-2.0-OpenSSH');
    expect(html).toContain('CVE-2099-0002');
    expect(html).toContain('new port 8080');
  });
  it('shows the verdict of an opened scan and no live links for sample data', () => {
    const html = renderToString(<UrlscanView result={s.results.urlscan} details={s.details} selected={SAMPLE_DETAIL_ID} query="x" sample />);
    expect(html).toContain('malicious');
    expect(html).toContain('collect.example.org');
    expect(html).not.toContain('urlscan.io/screenshots');
  });
  it('shows the summary, raw reply, errors and a sample lamp per source', () => {
    expect(renderToString(<SummaryHeader target={s.target} summary={summarize(s.results, s.details)} />)).toContain('AS64500');
    expect(renderToString(<RawView source="shodan" result={s.results.shodan} details={{}} />)).toContain('ip_str');
    expect(renderToString(<ShodanView result={{ status: 'error', error: 'HTTP 401' }} />)).toContain('HTTP 401');
    const rail = renderToString(<SourceRail active="shodan" results={s.results} busy={{}} included={{ shodan: true }} sample />);
    expect(rail).toContain('sample');
  });
});
