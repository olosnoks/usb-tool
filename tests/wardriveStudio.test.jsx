import React from 'react';
import { describe, it, expect, vi } from 'vitest';
vi.mock('leaflet', () => ({ default: {} }));
import { renderToString } from 'react-dom/server';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import WardriveGeneratorWorkbench from '../src/components/tools/WardriveGeneratorWorkbench';
import { generateDemoAps, exportPythonScriptSource } from '../src/utils/wardriveDemoGenerator';
import {
  DEFAULT_PARAMS, toGeneratorOptions, missingInput, planDrive, summarizeAps, securityClass,
  serializeRecipe, parseRecipe, buildGeoJson, buildKml, buildArtSvg, sampleEvenly,
} from '../src/utils/wardriveArtExport';

const params = (over) => ({ ...DEFAULT_PARAMS, startTime: '2026-06-15T10:00', ...over });
const make = (over) => generateDemoAps(toGeneratorOptions(params(over)));
const html = (props) => renderToString(<WardriveGeneratorWorkbench {...props} />).replace(/<!-- -->/g, '');

describe('Demo Wardrive Generator studio', () => {
  it('opens with a labelled synthetic dataset on a canvas that requests no tiles', () => {
    const out = html();
    expect(out).toContain('SYNTH-MAP');
    expect(out).toContain('SYNTHETIC DEMO DATA');
    expect(out).toContain('Do not upload it to WiGLE.net');
    expect(out).toMatch(/Synthetic · [\d,]+ networks/);
    expect(out).toContain('data-state="ready"');
    expect(out).toContain('<option value="blank" selected="">Canvas</option>');
    for (const label of ['Route', 'Networks', 'Heat', 'Labels', 'SVG', 'PNG', 'WiGLE CSV', 'Kepler CSV', 'KML', 'GeoJSON']) expect(out).toContain(`${label}</button>`);
    expect(out).not.toContain('data-empty-state');
    expect(out).not.toContain('WiGLE upload');
  });

  it('shows an empty state and an idle lamp when there is nothing to draw', () => {
    const out = html({ initialParams: { text: '' } });
    expect(out).toContain('data-empty-state');
    expect(out).toContain('Type a word to draw.');
    expect(out).toContain('data-state="idle"');
    expect(missingInput(params({ mode: 'svg' }))).toMatch(/SVG/);
    expect(missingInput(params({ mode: 'route', waypoints: [] }))).toMatch(/2 waypoints/);
  });

  it('spaces timestamps without drifting over a long drive', () => {
    const res = make({ apsPerUnit: 500 });
    const last = new Date(res.aps.at(-1).first_seen.replace(' ', 'T'));
    const expected = res.startTime.getTime() + (res.durationSeconds * 1000 * (res.aps.length - 1)) / Math.round(res.totalPathLengthKm * 500);
    expect(Math.abs(last.getTime() - expected)).toBeLessThan(2000);
  });

  it('estimates the network count from the geometry without generating', () => {
    const plan = planDrive(params({ apsPerUnit: 100 }));
    const real = make({ apsPerUnit: 100 });
    expect(Math.abs(plan.estimate - real.aps.length)).toBeLessThanOrEqual(2);
    expect(plan.masterPath).toHaveLength(real.masterPath.length);
  });

  it('summarises security, band and signal so the parts add up', () => {
    const { aps } = make();
    const s = summarizeAps(aps);
    expect(s.total).toBe(aps.length);
    for (const group of [s.security, s.band, s.signal]) expect(Object.values(group).reduce((a, b) => a + b, 0)).toBe(aps.length);
    expect(s.channels.reduce((n, [, c]) => n + c, 0)).toBe(aps.length);
    expect(securityClass('[WPA2-PSK-CCMP][RSN-SAE-CCMP][ESS]')).toBe('WPA2/WPA3');
    expect(securityClass('[ESS]')).toBe('Open');
    expect(sampleEvenly([1, 2, 3, 4, 5, 6], 3)).toEqual([1, 3, 5]);
  });

  it('marks every GeoJSON feature, KML placemark and SVG as synthetic', () => {
    const result = make({ apsPerUnit: 10 });
    const geo = JSON.parse(buildGeoJson(result));
    expect(geo.synthetic).toBe(true);
    expect(geo.features.length).toBe(result.aps.length + 1);
    expect(geo.features.every((f) => f.properties.synthetic === true && f.properties.marker === 'SYNTHETIC')).toBe(true);

    const kml = buildKml(result);
    const marks = kml.match(/<Placemark>.*<\/Placemark>/g);
    expect(marks).toHaveLength(result.aps.length + 1);
    expect(marks.every((m) => m.includes('SYNTHETIC'))).toBe(true);

    const svg = buildArtSvg(result, { layers: {}, palette: 'ink' });
    expect(svg).toContain('data-synthetic="true"');
    expect(svg).toContain('NOT A REAL SURVEY');
  });

  it('draws only the chosen layers and escapes SSID text', () => {
    const result = make({ text: 'A', ssidMode: 'prefix' });
    result.aps[0].ssid = '<b>&"';
    const all = buildArtSvg(result, { layers: { route: true, networks: true, heat: true, labels: true } });
    for (const layer of ['route', 'networks', 'heat', 'labels']) expect(all).toContain(`data-layer="${layer}"`);
    expect(all).toContain('&lt;b&gt;&amp;&quot;');
    expect(all).not.toContain('<b>');
    expect(buildKml(result)).not.toContain('<b>');
    expect(buildArtSvg(result, { layers: { route: true } })).not.toContain('data-layer="networks"');
  });

  it('rebuilds the same dataset from a saved recipe', () => {
    const p = params({ seed: 1234, apsPerUnit: 30, rotationDeg: 45 });
    const json = serializeRecipe(p);
    expect(JSON.parse(json).synthetic).toBe(true);
    const back = parseRecipe(json);
    expect(generateDemoAps(toGeneratorOptions(back.params)).aps).toEqual(generateDemoAps(toGeneratorOptions(p)).aps);
    const route = readFileSync(join(__dirname, 'fixtures/wardrive-generator/route-recipe.json'), 'utf8');
    expect(parseRecipe(route).params.mode).toBe('route');
  });

  it('reports where a malformed recipe is wrong', () => {
    expect(() => parseRecipe('{ "kind": ')).toThrow(/Not valid JSON/);
    expect(() => parseRecipe('{"a":1}')).toThrow(/Not a recipe file/);
    const bad = readFileSync(join(__dirname, 'fixtures/wardrive-generator/broken-recipe.json'), 'utf8');
    expect(() => parseRecipe(bad)).toThrow(/params\.apsPerUnit/);
  });
});

const hasPython = spawnSync('python3', ['--version']).status === 0;

describe.runIf(hasPython)('exported Python script', () => {
  const runScript = (source) => {
    const dir = mkdtempSync(join(tmpdir(), 'synth-py-'));
    try {
      writeFileSync(join(dir, 'gen.py'), source);
      execFileSync('python3', ['-I', 'gen.py'], { cwd: dir });
      return { wigle: readFileSync(join(dir, 'SYNTHETIC_hi_wigle.csv'), 'utf8'), kepler: readFileSync(join(dir, 'SYNTHETIC_hi_kepler.csv'), 'utf8') };
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  };

  it('follows the same drive as the browser generator and marks its files', () => {
    const p = params({ text: 'HI', ssidMode: 'prefix', apsPerUnit: 20, rotationDeg: 30 });
    const options = toGeneratorOptions(p);
    const js = generateDemoAps(options);
    const source = exportPythonScriptSource({ ...options, startTime: p.startTime });
    expect(source).toContain('random.seed(42)');
    const { wigle, kepler } = runScript(source);
    expect(wigle.startsWith('WigleWifi-1.6,appRelease=SYNTHETIC-DEMO-DATA')).toBe(true);
    const rows = kepler.trim().split(/\r?\n/).slice(1).map((l) => l.split(','));
    expect(rows).toHaveLength(js.aps.length);
    rows.forEach((r, i) => {
      // Both truncate to whole seconds, so a boundary may fall either way.
      expect(Math.abs(new Date(r[3].replace(' ', 'T')) - new Date(js.aps[i].first_seen.replace(' ', 'T')))).toBeLessThanOrEqual(1000);
      expect(Math.abs(Number(r[6]) - js.aps[i].lat)).toBeLessThan(0.00001);
      expect(Math.abs(Number(r[7]) - js.aps[i].lon)).toBeLessThan(0.00001);
      expect(r[8]).toBe('SYNTHETIC');
    });
  });

  it('carries the chosen seed into the script', () => {
    expect(exportPythonScriptSource({ seed: 777 })).toContain('random.seed(777)');
  });
});
