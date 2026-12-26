import { describe, it, expect, afterEach, vi } from 'vitest';
import React from 'react';
import { renderToString } from 'react-dom/server';
import DuckyScriptStudio from '../src/components/tools/DuckyScriptStudio';

const render = (saved) => {
  if (saved !== undefined) vi.stubGlobal('localStorage', { getItem: (k) => (k.endsWith('.script') ? saved : null), setItem() {} });
  return renderToString(<DuckyScriptStudio />).replace(/<!-- -->/g, '');
};
afterEach(() => vi.unstubAllGlobals());

describe('DuckyScript Studio', () => {
  it('opens on the first example with the IDE parts', () => {
    const html = render();
    for (const s of ['DUCKY-IDE', 'Script OK', 'Run simulation', 'Command reference', 'Problems', 'CircuitPython', 'On-screen keyboard', 'US keyboard layout']) {
      expect(html).toContain(s);
    }
  });

  it('restores the saved script and reports its errors', () => {
    const html = render('FOOBAR\nENTER');
    expect(html).toContain('FOOBAR');
    expect(html).toContain('data-state="error"');
    expect(html).toContain('Unknown command &quot;FOOBAR&quot;');
    expect(html).toContain('data-gutter="error"');
  });

  it('says on the export button that lines are skipped', () => {
    vi.stubGlobal('localStorage', { getItem: (k) => (k.endsWith('.script') ? 'FOOBAR\nENTER' : null), setItem() {} });
    for (const tab of ['arduino', 'circuitpython']) {
      const html = renderToString(<DuckyScriptStudio initialTab={tab} />).replace(/<!-- -->/g, '');
      expect(html).toContain('1 line skipped');
      expect(html).toContain('1 of 2 commands translated');
    }
  });

  it('shows an empty state for an empty script', () => {
    const html = render('');
    expect(html).toContain('data-empty-state');
    expect(html).toContain('Nothing to run');
    expect(html).toContain('No script');
  });
});
