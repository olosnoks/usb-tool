import { describe, it, expect, vi } from 'vitest';
import React from 'react';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { renderToString } from 'react-dom/server';
import { Usb } from 'lucide-react';
import {
  ProductShell, Panel, Readout, Toolbar, ToolbarButton, ToolbarSeparator, SplitPane,
  EmptyState, DataTable, StatusLamp, Chip, ACCENTS, useAccent,
} from '../src/components/common/product';

const html = (el) => renderToString(el).replace(/<!-- -->/g, '');

/** Every element in a tree of already-rendered host elements. */
function walk(node, out = []) {
  if (Array.isArray(node)) node.forEach((n) => walk(n, out));
  else if (node && typeof node === 'object') { out.push(node); walk(node.props?.children, out); }
  return out;
}

describe('product kit', () => {
  it('has a full class set for every accent', () => {
    expect(Object.keys(ACCENTS).sort()).toEqual(['amber', 'cyan', 'emerald', 'indigo', 'orange', 'pink', 'rose', 'sky', 'teal', 'violet']);
    for (const [hue, set] of Object.entries(ACCENTS)) {
      expect(Object.keys(set).sort()).toEqual(['bg', 'border', 'glow', 'solid', 'text']);
      for (const cls of Object.values(set)) expect(cls).toContain(hue);
    }
  });

  it('ProductShell shows title, subtitle, status, actions, toolbar, footer and body', () => {
    const out = html(
      <ProductShell title="Widget Scope" subtitle="bench unit" icon={Usb} accent="amber"
        status={{ state: 'ready', label: 'Linked' }} actions={<b>act</b>} toolbar={<i>bar</i>} footer="foot">
        body-here
      </ProductShell>
    );
    for (const s of ['data-product-shell', 'Widget Scope', 'bench unit', 'Linked', 'data-state="ready"', '<b>act</b>', '<i>bar</i>', 'foot', 'body-here', '@container']) {
      expect(out).toContain(s);
    }
  });

  it('parts inside a shell follow its accent unless given one', () => {
    const out = html(<ProductShell title="t" accent="rose"><Chip>in</Chip><Chip accent="teal">own</Chip></ProductShell>);
    expect(out).toMatch(/text-rose-300[^"]*">in</);
    expect(out).toMatch(/text-teal-300[^"]*">own</);
  });

  it('every accented part and useAccent() default to the shell accent', () => {
    const Own = () => <em className={useAccent().text}>hook</em>;
    const out = html(
      <ProductShell title="t" accent="violet">
        <Own />
        <Panel title="p">x</Panel>
        <Readout label="r" value="1" />
        <ToolbarButton label="go" variant="primary" />
        <DataTable columns={[{ key: 'id', label: 'ID' }]} rows={[{ id: 1 }]} rowKey="id" selectedKey={1} />
      </ProductShell>
    );
    expect(out).toContain('<em class="text-violet-300">hook</em>');
    expect(out).toMatch(/rounded-full bg-current text-violet-300/);   // Panel marker
    expect(out).toMatch(/tabular-nums[^"]*text-violet-300/);          // Readout digits
    expect(out).toMatch(/<button[^>]*bg-violet-400/);                 // primary button
    expect(out).toMatch(/<tr[^>]*bg-violet-500\/10/);                 // selected row
    expect(out).not.toContain('cyan');
  });

  it('ProductShell draws the chosen surface texture, none when flat', () => {
    expect(html(<ProductShell title="t">x</ProductShell>)).not.toContain('data-surface-texture');
    const textures = ['brushed', 'grid', 'scanline', 'paper', 'carbon'].map((surface) => {
      const out = html(<ProductShell title="t" surface={surface}>x</ProductShell>);
      expect(out).toContain(`data-surface="${surface}"`);
      const layer = out.match(/<div[^>]*data-surface-texture[^>]*>/)[0];
      expect(layer).toContain('currentColor');
      expect(layer).toContain('pointer-events-none');
      return layer;
    });
    expect(new Set(textures).size).toBe(5);
  });

  it('ProductShell shows the brand plate only when given', () => {
    expect(html(<ProductShell title="t" brand="PD-4500">x</ProductShell>)).toMatch(/data-brand[^>]*>PD-4500</);
    expect(html(<ProductShell title="t">x</ProductShell>)).not.toContain('data-brand');
  });

  it('Panel, Readout, StatusLamp, Chip and EmptyState render their props', () => {
    expect(html(<Panel title="Heading" icon={Usb} actions={<b>a</b>}>inside</Panel>)).toMatch(/Heading[\s\S]*<b>a<\/b>[\s\S]*inside/);
    const r = html(<Readout label="Bus volts" value="5.02" unit="V" size="lg" hint="live" />);
    for (const s of ['Bus volts', '5.02', '>V<', 'live', 'tabular-nums', 'text-5xl']) expect(r).toContain(s);
    expect(html(<Readout label="x" value={null} />)).toContain('--');
    expect(html(<Readout label="x" value={0} />)).toContain('>0<');
    expect(html(<StatusLamp state="offline" label="Unplugged" />)).toMatch(/data-state="offline"[\s\S]*Unplugged/);
    expect(html(<Chip icon={Usb}>HID</Chip>)).toContain('HID');
    const e = html(<EmptyState icon={Usb} title="Plug it in" body="Any device" action={<button>Go</button>} />);
    for (const s of ['Plug it in', 'Any device', '<button>Go</button>', '<svg']) expect(e).toContain(s);
  });

  it('Toolbar buttons render variants, pressed and disabled state', () => {
    const out = html(
      <Toolbar>
        <ToolbarButton icon={Usb} label="Connect" variant="primary" />
        <ToolbarSeparator />
        <ToolbarButton label="Hex" active />
        <ToolbarButton label="Stop" variant="danger" disabled title="nothing running" />
      </Toolbar>
    );
    for (const s of ['Connect', 'Hex', 'Stop', 'aria-pressed="true"', 'disabled=""', 'title="nothing running"', 'role="separator"']) {
      expect(out).toContain(s);
    }
  });

  it('SplitPane renders both panes and a divider, stacking below @md', () => {
    const out = html(<SplitPane left="L-pane" right="R-pane" initial={0.25} />);
    for (const s of ['L-pane', 'R-pane', 'role="separator"', '--split:25.00%', '@md:flex-row']) expect(out).toContain(s);
  });

  it('DataTable renders cells, marks the selected row and reports clicks', () => {
    const rows = [{ id: 'a', n: 1 }, { id: 'b', n: 2 }];
    const onRowClick = vi.fn();
    let tree;
    const columns = [{ key: 'id', label: 'ID' }, { key: 'n', label: 'Count', align: 'right', render: (r) => `#${r.n}` }];
    // Call the component during a render so its hooks work and the tree can be inspected.
    const Probe = () => { tree = DataTable({ columns, rows, rowKey: 'id', selectedKey: 'b', onRowClick }); return tree; };
    const out = html(<Probe />);
    for (const s of ['ID', 'Count', '#1', '#2', 'sticky']) expect(out).toContain(s);
    const trs = walk(tree).filter((n) => n.type === 'tr' && n.props.onClick);
    expect(trs.map((n) => n.props['aria-selected'])).toEqual([false, true]);
    trs[0].props.onClick();
    expect(onRowClick).toHaveBeenCalledWith(rows[0]);
  });

  it('DataTable shows the empty content when there are no rows', () => {
    expect(html(<DataTable columns={[{ key: 'x', label: 'X' }]} rows={[]} empty="Nothing captured" />)).toContain('Nothing captured');
  });

  it('uses no raw colour values, so app themes apply', () => {
    const dir = join(__dirname, '../src/components/common/product');
    for (const f of readdirSync(dir)) {
      const src = readFileSync(join(dir, f), 'utf8');
      expect(src, f).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
      expect(src, f).not.toMatch(/rgba?\(/);
    }
  });
});
