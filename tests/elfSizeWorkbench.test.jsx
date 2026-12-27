import React from 'react';
import { describe, it, expect } from 'vitest';
import { renderToString } from 'react-dom/server';
import ElfSizeWorkbench, { Budget, readBuildFile } from '../src/components/tools/ElfSizeWorkbench.jsx';
import { TreemapView } from '../src/components/tools/elfSize/ElfSizeViews.jsx';
import { sampleBuilds } from '../src/data/samples/elf-sizeSample.js';
import { aggregateMap, parseElf, parseMapFile, regionUsage, sizeReport } from '../src/utils/elfSize.js';

const render = (el) => renderToString(el).replace(/<!-- -->/g, '');
const data = sampleBuilds();
const slot = (d) => ({
  elf: { name: d.elfName, fileSize: d.elfBytes.length, ...parseElf(d.elfBytes) },
  map: { name: d.mapName, fileSize: d.mapText.length, ...parseMapFile(d.mapText) },
  errors: [],
});

describe('ElfSizeWorkbench', () => {
  it('renders the idle state with both build slots and the empty summary', () => {
    const html = render(<ElfSizeWorkbench />);
    expect(html).toContain('ELF / Map Size Analyzer');
    expect(html).toContain('MAP-SIZE');
    expect(html).toContain('Build A (primary)');
    expect(html).toContain('Build B (compare)');
    expect(html).toContain('Choose ELF and/or .map');
    expect(html).toContain('Load an ELF (.elf, .axf, .out) and/or a GNU ld map (.map) for build A.');
    expect(html).toContain('Load example');
    expect(html).not.toContain('Simulated data');
  });

  it('labels the example build as sample data', () => {
    const html = render(<ElfSizeWorkbench initialSample />);
    expect(html).toContain('Simulated data');
    expect(html).toContain('SAMPLE');
    expect(html).toContain('weather-node-v1.4.0.elf');
    expect(html).toContain('data-region="FLASH"');
    expect(html).toContain('data-testid="elf-treemap"');
  });

  it.each([
    ['symbols', 'net::Mqtt::publish'],
    ['objects', 'libmbedtls.a'],
    ['sections', '.isr_vector'],
    ['compare', 'legacy_csv_export'],
  ])('renders the %s view of the example', (tab, text) => {
    expect(render(<ElfSizeWorkbench initialSample initialTab={tab} />)).toContain(text);
  });

  it('highlights growth in the treemap', () => {
    const html = render(<TreemapView a={slot(data.A)} b={slot(data.B)} initialGrowth />);
    expect(html).toContain('new in B');
    expect(html).toContain('bg-rose-500/45');
    expect(html).toContain('app::Display::drawChart');
  });

  it('asks for limits when only an ELF is loaded, and draws bars once set', () => {
    const only = { ...slot(data.A), map: null };
    const none = { elf: null, map: null, errors: [] };
    const without = render(<Budget a={only} b={none} limits={{ FLASH: '', RAM: '' }} onLimit={() => {}} />);
    expect(without).toContain('No limit set');
    expect(without).not.toContain('role="meter"');
    const withLimit = render(<Budget a={only} b={none} limits={{ FLASH: '200K', RAM: '' }} onLimit={() => {}} />);
    expect(withLimit).toContain('role="meter"');
    expect(withLimit).toContain('OVER by');
  });

  it('refuses a flashable image with advice, not a map-parser error', () => {
    expect(() => readBuildFile('app.bin', 4, new Uint8Array([1, 2, 3, 4]))).toThrow(/load the \.elf or the \.map/);
  });
});

describe('sample builds', () => {
  it('agree between ELF and map, fit the part, and grow from A to B', () => {
    for (const s of [slot(data.A), slot(data.B)]) {
      const [flash, ram] = regionUsage(s);
      expect(flash.used).toBe(s.elf.flashBytes);
      expect(ram.used).toBe(s.elf.ramBytes);
      expect(flash.used).toBeLessThan(flash.length);
      expect(ram.used).toBeLessThan(ram.length);
      expect(aggregateMap(s.map).byLibrary.length).toBeGreaterThan(5);
    }
    expect(slot(data.B).elf.flashBytes).toBeGreaterThan(slot(data.A).elf.flashBytes);
  });

  it('writes a report that says it is sample data', () => {
    const md = sizeReport(slot(data.A), slot(data.B), { sample: true });
    expect(md).toContain('SAMPLE DATA');
    expect(md).toContain('## Largest growth');
    expect(md).toContain('app::Display::drawChart');
    expect(md).toContain('| FLASH |');
  });
});
