import React from 'react';
import { describe, it, expect, vi, afterEach, beforeAll, afterAll } from 'vitest';
import { renderToString } from 'react-dom/server';
import { createRequire } from 'node:module';
import { mkdtempSync, writeFileSync, chmodSync, rmSync, existsSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import NmapScannerWorkbench, { scanLamp } from '../src/components/tools/NmapScannerWorkbench';
import { scanPort, scanHost, isBrowserBlockedPort, guessService } from '../src/utils/portScan';
import {
  parseTarget, checkCustomPorts, compactPorts, fromNmapReply, browserCaveats, stateLabel,
  toCsv, toJson, toMarkdown, toTextReport, parseImport, compareRuns
} from '../src/utils/nmapScannerRuns';
import { SAMPLE_RUNS, SAMPLE_HOST } from '../src/data/samples/nmap-scannerSample';

const render = (props) => renderToString(<NmapScannerWorkbench {...props} />).replace(/<!-- -->/g, '');
afterEach(() => vi.unstubAllGlobals());

/** A fetch that never answers until its signal aborts. */
const hanging = () => vi.fn((url, { signal }) => new Promise((_, reject) => signal.addEventListener('abort', () => reject(new Error('aborted')))));

describe('view', () => {
  it('opens empty with one primary action and the authorisation notice', () => {
    const html = render();
    expect(html).toContain('data-empty-state');
    expect(html).toContain('PORT-SCAN');
    expect(html).toContain('Only scan hosts you own or are authorised to test.');
    expect(html).toContain('No scan');
    expect(html.match(/bg-rose-400 hover:bg-rose-300/g)).toHaveLength(1);
    expect(html).not.toContain('Simulated data');
  });
  it('labels the example as SAMPLE and never claims closed', () => {
    const html = render({ initialExample: true });
    expect(html).toContain('Simulated data');
    expect(html).toContain('>SAMPLE<');
    expect(html).toContain('failed fast');
    expect(html).toContain('not probed');
    expect(html).not.toMatch(/>closed</);
    expect(html).toContain('authorised to test');
  });
  it('has report and compare tabs', () => {
    expect(render({ initialExample: true, initialTab: 'report' })).toContain('EXAMPLE DATA');
    expect(render({ initialExample: true, initialTab: 'compare' })).toContain('3 of 24 ports differ');
  });
  it('drives the lamp from the run', () => {
    expect(scanLamp({ run: null }).label).toBe('No scan');
    expect(scanLamp({ run: SAMPLE_RUNS[0] }).label).toBe('SAMPLE');
    expect(scanLamp({ run: { method: 'browser', total: 3, results: [] }, scanning: true }).label).toBe('Scanning 0/3');
  });
});

describe('target and port input', () => {
  it('accepts one host and brackets IPv6 for URLs', () => {
    expect(parseTarget(' https://nas.example.com/admin ')).toEqual({ host: 'nas.example.com', urlHost: 'nas.example.com' });
    expect(parseTarget('2001:db8::1')).toEqual({ host: '2001:db8::1', urlHost: '[2001:db8::1]' });
    expect(parseTarget('[::1]').urlHost).toBe('[::1]');
  });
  it('rejects blocks, ranges, lists, host:port and bad addresses', () => {
    for (const bad of ['', '192.0.2.0/24', '192.0.2.1-254', '192.0.2.1,192.0.2.2', 'a.example.com b.example.com', 'example.com:8080', '999.1.1.1', 'u@example.com', 'bad!host']) {
      expect(parseTarget(bad).error, bad).toBeTruthy();
    }
  });
  it('reports the position of a bad custom port', () => {
    expect(checkCustomPorts('80, 443, 8000-8010')).toBe('');
    expect(checkCustomPorts('80,abc')).toContain('character 4: "abc"');
    expect(checkCustomPorts('80-')).toContain('character 1');
    expect(checkCustomPorts('70000')).toContain('70000');
    expect(compactPorts([443, 22, 23, 24, 80, 22])).toBe('22-24,80,443');
  });
});

describe('probe engine', () => {
  it('goes straight to the target even when a proxy is stored', async () => {
    const store = { 'skon.net.proxyUrl': 'http://localhost:47101/fetch?url={url}' };
    vi.stubGlobal('localStorage', { getItem: (k) => store[k] ?? null });
    const fetchMock = vi.fn().mockResolvedValue({});
    vi.stubGlobal('fetch', fetchMock);
    await scanPort('example.com', 80);
    expect(fetchMock.mock.calls[0][0]).toBe('http://example.com:80/');
  });
  it('Stop cancels in-flight probes, records nothing for them and starts no more', async () => {
    const fetchMock = hanging();
    vi.stubGlobal('fetch', fetchMock);
    const ctrl = new AbortController();
    const done = scanHost('example.com', [80, 81, 82, 83], { concurrency: 2, timeoutMs: 5000, signal: ctrl.signal });
    ctrl.abort();
    expect(await done).toEqual([]);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
  it('treats every Fetch bad port as not probed', () => {
    expect(isBrowserBlockedPort(4190)).toBe(true);
    expect(isBrowserBlockedPort(6679)).toBe(true);
    expect(guessService(500)).toBe('isakmp');
  });
});

describe('records, reports and compare', () => {
  const [b, a] = SAMPLE_RUNS;
  const nmap = {
    ...a, sample: false, method: 'nmap', warnings: [],
    results: fromNmapReply({ hosts: [{ port: 22, state: 'filtered', service: 'ssh', version: '' }, { port: 80, state: 'open', service: 'http', version: '=cmd|x 1.0' }] }).results,
  };

  it('keeps nmap state words and versions in the reports', () => {
    expect(nmap.results[0].state).toBe('filtered');
    for (const out of [toTextReport(nmap), toMarkdown(nmap), toCsv(nmap)]) expect(out).toContain('1.0');
    expect(toMarkdown(nmap)).toContain('=cmd\\|x');
    expect(toCsv(nmap)).toContain("'=cmd|x 1.0");
  });
  it('names the method in every export', () => {
    for (const make of [toTextReport, toMarkdown, toCsv, toJson]) expect(make(a)).toContain('Browser connect-timing');
    expect(stateLabel('closed', 'browser')).toBe('failed fast');
    expect(stateLabel('closed', 'nmap')).toBe('closed');
  });
  it('round-trips JSON', () => {
    const [run] = parseImport(toJson(b));
    expect(run.host).toBe(SAMPLE_HOST);
    expect(run.sample).toBe(true);
    expect(run.results).toHaveLength(b.results.length);
  });
  it('imports nmap greppable output and explains bad files', () => {
    const text = readFileSync(join(__dirname, 'fixtures/nmap-scanner/lab.gnmap'), 'utf8');
    const [run] = parseImport(text);
    expect(run.method).toBe('import');
    expect(run.host).toBe('lab.example.com (192.0.2.25)');
    expect(run.results.map((r) => [r.port, r.state])).toEqual([[22, 'open'], [80, 'open'], [443, 'closed'], [3306, 'filtered']]);
    expect(run.results[0].version).toBe('OpenSSH 9.6p1 Ubuntu (Ubuntu Linux; protocol 2.0)');
    expect(() => parseImport('hello')).toThrow('-oG');
    expect(() => parseImport('<nmaprun/>')).toThrow('XML');
    expect(() => parseImport('{bad')).toThrow('Not valid JSON');
    expect(() => parseImport('Host: 192.0.2.1 ()\tPorts: xx/open/')).toThrow('Line 1');
  });
  it('compares two runs', () => {
    const diff = compareRuns(a, b).filter((r) => r.change !== 'same');
    expect(diff.map((r) => r.port)).toEqual([8000, 8080, 8443]);
  });
  it('warns about mixed content and all-failed runs', () => {
    const results = [{ state: 'closed' }, { state: 'closed' }];
    expect(browserCaveats({ host: 'example.com', results, scheme: 'auto', pageProtocol: 'https:' })).toHaveLength(2);
    expect(browserCaveats({ host: 'localhost', results: [{ state: 'open' }], scheme: 'auto', pageProtocol: 'https:' })).toHaveLength(0);
  });
});

// The stand-in for nmap is a /bin/sh script found through a ':'-separated PATH, so this
// block only runs on POSIX. On Windows it would find and run the real nmap instead.
describe.skipIf(process.platform === 'win32')('nmap backend', () => {
  const require = createRequire(import.meta.url);
  let server, base, dir, oldPath;
  beforeAll(async () => {
    dir = mkdtempSync(join(tmpdir(), 'fake-nmap-'));
    // Stands in for nmap: answers at once, or hangs for the host "slow.example.com".
    writeFileSync(join(dir, 'nmap'), `#!/bin/sh
for last; do :; done
if [ "$last" = slow.example.com ]; then echo $$ > "${dir}/pid"; exec sleep 30; fi
printf 'Host: 192.0.2.1 ()\\tPorts: 80/open/tcp//http//nginx 1.2, patched/\\n'
`);
    chmodSync(join(dir, 'nmap'), 0o755);
    oldPath = process.env.PATH;
    process.env.PATH = `${dir}:${oldPath}`;
    ({ server } = require('../backend/nmap/server.cjs'));
    await new Promise((r) => server.listen(0, '127.0.0.1', r));
    base = `http://127.0.0.1:${server.address().port}`;
  });
  afterAll(() => {
    process.env.PATH = oldPath;
    server.closeAllConnections();
    server.close();
    rmSync(dir, { recursive: true, force: true });
  });
  const post = (body, signal) => fetch(`${base}/scan`, { method: 'POST', body: JSON.stringify(body), signal });
  const until = async (fn) => { for (let i = 0; i < 200 && !fn(); i++) await new Promise((r) => setTimeout(r, 20)); return fn(); };
  const alive = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } };

  it('returns ports with the whole version string and refuses host ranges', async () => {
    const ok = await (await post({ target: 'example.com', ports: '80' })).json();
    expect(ok.hosts).toEqual([{ port: 80, state: 'open', proto: 'tcp', service: 'http', version: 'nginx 1.2, patched' }]);
    expect((await post({ target: '192.0.2.1-254' })).status).toBe(400);
  });
  it('kills nmap when the client stops waiting', async () => {
    const ctrl = new AbortController();
    const pending = post({ target: 'slow.example.com' }, ctrl.signal).catch(() => 'aborted');
    expect(await until(() => existsSync(join(dir, 'pid')) && readFileSync(join(dir, 'pid'), 'utf8').trim())).toBeTruthy();
    const pid = Number(readFileSync(join(dir, 'pid'), 'utf8'));
    expect((await post({ target: 'example.com' })).status).toBe(409);
    ctrl.abort();
    expect(await pending).toBe('aborted');
    expect(await until(() => !alive(pid))).toBe(true);
  });
});
