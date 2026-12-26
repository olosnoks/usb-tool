import React from 'react';
import { describe, it, expect } from 'vitest';
import { renderToString } from 'react-dom/server';
import RegexTesterWorkbench from '../src/components/tools/RegexTesterWorkbench.jsx';
import { EXAMPLE } from '../src/utils/regexTools.js';

const render = (props) => renderToString(<RegexTesterWorkbench {...props} />).replace(/<!-- -->/g, '');

describe('RegexTesterWorkbench', () => {
  it('opens empty: empty state, idle lamp and Load example as the one primary action', () => {
    const html = render();
    expect(html).toContain('data-empty-state');
    expect(html).toContain('data-state="idle"');
    expect(html).toContain('REGEX-LAB');
    expect(html).toContain('Load example');
    expect(html.match(/bg-pink-400 hover:bg-pink-300/g)).toHaveLength(1);
  });
  it('an invalid pattern lights the error lamp and names the position', () => {
    const html = render({ initial: { pattern: 'ab(cd', text: 'abcd' } });
    expect(html).toContain('data-state="error"');
    expect(html).toContain('error at 3');
    expect(html).toContain('data-testid="regex-error-position"');
    expect(html).toContain('Go to error');
    expect(html.match(/bg-pink-400 hover:bg-pink-300/g)).toHaveLength(1);
  });
  it('shows the unit test, substitution and code tabs for the example', () => {
    expect(render({ initial: EXAMPLE, initialTab: 'tests' }).match(/data-testid="regex-case"/g)).toHaveLength(4);
    expect(render({ initial: EXAMPLE, initialTab: 'subst' })).toContain('data-testid="regex-replaced"');
    expect(render({ initial: EXAMPLE, initialTab: 'code' })).toContain('data-testid="regex-code"');
  });
});
