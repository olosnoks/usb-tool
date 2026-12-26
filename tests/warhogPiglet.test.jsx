import { describe, it, expect, vi } from 'vitest';
import React from 'react';
import { renderToString } from 'react-dom/server';

vi.mock('leaflet', () => ({ default: {} }));
vi.mock('leaflet/dist/leaflet.css', () => ({}));

import WarhogPigletWorkbench, {
  HARDWARE_PRESETS, serializeWardriverConfig, parseWardriverConfigText, DEFAULT_WARDRIVER_CFG
} from '../src/components/workbenches/WarhogPigletWorkbench';
import PigletSessionView, { toSession } from '../src/components/workbenches/piglet/PigletSessionView';
import { parseWigle, cfgReadKey, looksLikeConfig } from '../src/utils/pigletToolkit';
import { sessionStats, mergeSessions, fmtDuration, fmtDistance, inBand, securityLabel } from '../src/utils/pigletSessions';
import { checkConfig, maskSecrets } from '../src/utils/pigletConfigCheck';
import { linkStatus } from '../src/utils/pigletLink';
import { createSampleClient, SAMPLE_LOGS, SAMPLE_CONFIG, SAMPLE_REASON } from '../src/data/samples/warhog-pigletSample';

const KEYS = Object.keys(DEFAULT_WARDRIVER_CFG);
const row = (mac, t, lat, lon, extra = {}) => ({ mac, ssid: mac, auth: '', seen: t, lat, lon, rssi: -50, type: 'WIFI', ...extra });

describe('flashing targets (must not drift)', () => {
  it('keeps each board manifest and image name', () => {
    const pairs = Object.values(HARDWARE_PRESETS).map((p) => [p.id, p.manifest, p.bin, p.firmware?.ham.manifest, p.firmware?.ham.bin]);
    expect(pairs).toEqual([
      ['freenove-s3-cyd', 'freenove-s3-cyd-ham-ui4.json', 'freenove-s3-cyd-ham-ui4.bin', undefined, undefined],
      ['guition-jc8048w550', 'guition-jc8048w550.json', 'guition-jc8048w550.bin', undefined, undefined],
      ['xiao-c5-core', 'xiao_c5.json', undefined, 'xiao_c5-ham.json', 'Piglet.ino.merged.bin'],
      ['warhognode-c5', 'warhognode_c5.json', undefined, 'pigletnode_c5-ham.json', 'PigletNode.ino.merged.bin'],
      ['c3-node', 'esp32c3_oled.json', 'esp32c3_oled.bin', undefined, undefined],
      ['xiao-s3', null, undefined, undefined, undefined],
      ['tdongle-c5', 'tdongle_c5-ham.json', 'TDongleC5_Piglet.ino.merged.bin', undefined, undefined],
      ['waveshare-c6', 'waveshare_c6.json', 'waveshare_c6.bin', undefined, undefined]
    ]);
  });
});

describe('session figures', () => {
  it('counts networks, duration and distance, ignoring jitter and glitches', () => {
    const s = sessionStats([
      row('a', '2030-01-01 10:00:00', 1, 1),
      row('b', '2030-01-01 10:00:05', 1.00001, 1),   // ~1 m: jitter
      row('c', '2030-01-01 10:01:00', 1.001, 1),     // ~111 m
      row('d', '2030-01-01 10:01:01', 5, 1),         // jump: glitch
      row('a', '2030-01-01 10:02:00', 0, 0)          // no fix
    ]);
    expect(s.networks).toBe(4);
    expect(s.withFix).toBe(4);
    expect(s.durationMs).toBe(120000);
    expect(s.distanceM).toBeGreaterThan(105);
    expect(s.distanceM).toBeLessThan(118);
  });

  it('reports unknown rather than zero when there is nothing to measure', () => {
    const s = sessionStats([row('a', 'bad time', null, null)]);
    expect(s.durationMs).toBeNull();
    expect(s.distanceM).toBeNull();
    expect(fmtDuration(null)).toBe('--');
    expect(fmtDistance(1234)).toBe('1.23 km');
  });

  it('merges sessions: one row per MAC, durations summed', () => {
    const [a, b] = Object.values(SAMPLE_LOGS).map((t) => parseWigle(t));
    const m = mergeSessions([a, b]);
    expect(m.rows.length).toBe(new Set([...a.rows, ...b.rows].map((r) => r.mac)).size);
    expect(m.rows.length).toBeLessThan(a.rows.length + b.rows.length);
    expect(m.stats.durationMs).toBe(sessionStats(a.rows).durationMs + sessionStats(b.rows).durationMs);
  });

  it('filters by band and open security', () => {
    const open = { type: 'WIFI', auth: '[ESS]', ch: 6 };
    expect(securityLabel(open)).toBe('OPEN');
    expect(inBand(open, 'OPEN')).toBe(true);
    expect(inBand(open, '2.4GHz')).toBe(true);
    expect(inBand({ type: 'WIFI', ch: 36, freq: 5180 }, '5GHz')).toBe(true);
    expect(inBand({ type: 'BLE', auth: '' }, 'OPEN')).toBe(false);
  });
});

describe('wardriver.cfg', () => {
  it('reads an empty value as empty, not as the next line', () => {
    expect(cfgReadKey('homeSsid=\nhomePsk=secret123\n', 'homeSsid')).toBe('');
  });

  it('accepts the sample config and every board preset', () => {
    expect(checkConfig(SAMPLE_CONFIG, KEYS)).toEqual([]);
    for (const p of Object.values(HARDWARE_PRESETS)) {
      const text = serializeWardriverConfig(p.patch);
      expect(checkConfig(text, KEYS)).toEqual([]);
      expect(looksLikeConfig(new TextEncoder().encode(text))).toBe(true);
      expect(parseWardriverConfigText(text).deviceName).toBe(p.patch.deviceName);
    }
  });

  it('points at the line of each problem', () => {
    const issues = checkConfig('scan24=yes\ngpsBaud=fast\nhomePsk=short\njunk\nfoo=1\nscan24=true\n', KEYS);
    expect(issues.map((i) => [i.level, i.line])).toEqual([
      ['error', 1], ['error', 2], ['error', 3], ['error', 4], ['warn', 5], ['warn', 6]
    ]);
  });

  it('masks secrets for display only', () => {
    expect(maskSecrets('homePsk=hunter22x\nhomeSsid=Net\nwigleBasicToken=\n')).toBe('homePsk=********\nhomeSsid=Net\nwigleBasicToken=\n');
  });
});

describe('sample device', () => {
  it('serves readable logs from open water and refuses writes', async () => {
    const c = createSampleClient();
    const root = await c.ls('/');
    expect(root.dirs).toEqual(['/wardriving']);
    for (const f of (await c.ls('/wardriving')).files) {
      const parsed = parseWigle(new TextDecoder().decode(await c.get(f.path)));
      expect(parsed.bad).toBe(0);
      expect(parsed.rows.every((r) => r.lat < -48 && r.lon < -123)).toBe(true);
      expect(parsed.rows.every((r) => r.mac.startsWith('02:00:5A'))).toBe(true);
      expect(parsed.rows.every((r) => !r.ssid || r.ssid.startsWith('DEMO-'))).toBe(true);
    }
    for (const write of [c.put, c.cfgPut, c.rm, c.writeLine]) await expect(write()).rejects.toThrow(SAMPLE_REASON);
  });
});

describe('status lamp', () => {
  const base = { supported: true };
  it('never says connected for a sample, and goes offline when the link drops', () => {
    expect(linkStatus({ ...base, sample: true, connected: true }).label).toBe('SAMPLE');
    expect(linkStatus({ ...base, connected: true })).toEqual({ state: 'ready', label: 'Connected' });
    expect(linkStatus({ ...base, lost: true })).toEqual({ state: 'offline', label: 'Link lost' });
    expect(linkStatus({ supported: false }).state).toBe('offline');
  });
});

describe('suite layout', () => {
  it('shows the device card, the three steps and an empty state with no board', () => {
    const html = renderToString(<WarhogPigletWorkbench />);
    expect(html).toContain('data-product-shell');
    expect(html).toContain('No board linked');
    for (const s of ['Flash', 'Configure', 'Collect']) expect(html).toContain(`>${s}<`);
    expect(html).toContain('data-empty-state');
    expect(html).toContain('Sample device');
    expect(html).toContain('Open log files');
  });

  it('keeps every sub-tool entry point', () => {
    expect(renderToString(<WarhogPigletWorkbench initialTab="config" />)).toContain('No config open');
    expect(renderToString(<WarhogPigletWorkbench initialTab="flasher" />)).toContain('Firmware update');
    expect(renderToString(<WarhogPigletWorkbench initialTab="live" />)).toContain('Serial Console');
    expect(renderToString(<WarhogPigletWorkbench initialTab="pinouts" />)).toContain('PinMapDefs.h');
  });

  it('renders a session table, figures and networks for an opened log', () => {
    const [name, text] = Object.entries(SAMPLE_LOGS)[0];
    const session = toSession({ name, source: 'SD card', rows: parseWigle(text).rows, bad: 0, text });
    const html = renderToString(<PigletSessionView sessions={[session]} selectedId={session.id} onSelect={() => {}} onOpen={() => {}} onClear={() => {}} />);
    expect(html).toContain('First seen (log time)');
    expect(html).toContain('Distance');
    expect(html).toContain('Export KML');
    expect(html).toContain('DEMO-Lighthouse');
  });
});
