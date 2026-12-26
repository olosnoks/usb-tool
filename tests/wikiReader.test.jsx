import { describe, it, expect } from 'vitest';
import React from 'react';
import { renderToString } from 'react-dom/server';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { calloutKind, parseMarkdown, splitRow } from '../src/wiki/reader/wikiMarkdown';
import { articleSections, highlightParts, searchWiki } from '../src/wiki/reader/wikiSearch';
import { articleHref, parseWikiLocation, resolveArticleForTool } from '../src/wiki/reader/wikiRouting';
import { NAV_GROUPS, ORDERED_ARTICLES } from '../src/wiki/reader/wikiCatalog';
import MarkdownView from '../src/wiki/reader/MarkdownView';
import WikiApp from '../src/wiki/WikiApp';
import { WIKI_ARTICLES } from '../src/wiki/wikiArticles';

const html = (md) => renderToString(<MarkdownView blocks={parseMarkdown(md).blocks} />).replace(/<!-- -->/g, '');

describe('wiki markdown', () => {
  it('takes the title out and lists h2 and h3 with unique slugs', () => {
    const doc = parseMarkdown('# Title\n## Use `it`\n### Step\n## Use it\n#### Deep');
    expect(doc.title.text).toBe('Title');
    expect(doc.toc.map((h) => [h.level, h.slug])).toEqual([[2, 'use-it'], [3, 'step'], [2, 'use-it-2']]);
  });

  it('numbers steps across figures, restarts under a heading, and collects figures in order', () => {
    const doc = parseMarkdown('## A\n1. one\n![a](/a.png)\n2. two\n![b](/b.png)\n1. lazy\n## B\n1. again\nText.\n1. new list');
    const numbers = doc.blocks.filter((b) => b.type === 'ol').flatMap((b) => b.items.map((i) => i.n));
    expect(numbers).toEqual([1, 2, 3, 1, 1]);
    expect(doc.figures.map((f) => [f.src, f.index, f.inStep])).toEqual([['/a.png', 0, true], ['/b.png', 1, true]]);
  });

  it('nests indented bullets and code under their item', () => {
    const out = html('1. open\n   - inner\n   ```text\n   AT\n   ```\n2. close');
    expect(out).toMatch(/<li value="1"[\s\S]*<ul[\s\S]*inner[\s\S]*<pre[\s\S]*AT[\s\S]*<li value="2"/);
    expect(out).not.toContain('- inner');
  });

  it('renders inline markup, including code inside bold and links, and italics', () => {
    const out = html('**press `Ctrl` now** and *never* [`x.js`](https://example.com/a_(b)) <kbd>Esc</kbd> 2 * 3 * 4');
    expect(out).toMatch(/<strong[^>]*>press <code[^>]*>Ctrl<\/code> now<\/strong>/);
    expect(out).toMatch(/<em[^>]*>never<\/em>/);
    expect(out).toMatch(/href="https:\/\/example\.com\/a_\(b\)"[^>]*><code[^>]*>x\.js<\/code>/);
    expect(out).toMatch(/<kbd[^>]*>Esc<\/kbd>/);
    expect(out).toContain('2 * 3 * 4');
  });

  it('merges quote lines into one callout and tells warnings from notes', () => {
    const out = html('> **Warning:** first\n> second\n\n> plain note');
    expect(out.match(/data-callout="warning"/g)).toHaveLength(1);
    expect(out.match(/data-callout="note"/g)).toHaveLength(1);
    expect(calloutKind('**Legal Notice**: only your own')).toBe('warning');
  });

  it('keeps pipes inside code cells', () => {
    expect(splitRow('| `a|b` | c \\| d |')).toEqual(['`a|b`', 'c | d']);
  });

  it('escapes raw HTML rather than injecting it', () => {
    expect(html('<img src=x onerror=alert(1)>')).not.toContain('<img');
  });
});

describe('wiki search', () => {
  const articles = [
    { id: 'a', title: 'Alpha', tags: [], summary: 's', content: '# Alpha\nintro\n## Wiring the probe\nConnect SWDIO.\n## Other\nnothing' },
    { id: 'b', title: 'Beta', tags: [], summary: 's', content: 'no match here' },
  ];

  it('searches body text and points at the matching section', () => {
    const [first, ...rest] = searchWiki(articles, 'swdio');
    expect(rest).toEqual([]);
    expect(first.article.id).toBe('a');
    expect(first.hits[0]).toMatchObject({ slug: 'wiring-the-probe', heading: 'Wiring the probe' });
    expect(first.hits[0].snippet).toContain('SWDIO');
  });

  it('ranks a heading match and marks the matched text', () => {
    expect(searchWiki(articles, 'wiring')[0].hits[0].slug).toBe('wiring-the-probe');
    expect(highlightParts('Wiring the probe', ['prob']).filter((p) => p.mark).map((p) => p.text)).toEqual(['prob']);
    expect(highlightParts('a.b', ['(']).map((p) => p.text).join('')).toBe('a.b');
    expect(articleSections(articles[0])[0].slug).toBeNull();
  });
});

describe('wiki deep links', () => {
  it('reads article, tool, heading and the old hash forms', () => {
    expect(parseWikiLocation('?article=adb', '#limits')).toEqual({ target: 'adb', slug: 'limits' });
    expect(parseWikiLocation('?tool=hid', '')).toEqual({ target: 'hid', slug: null });
    expect(parseWikiLocation('', '#tool=dfu')).toEqual({ target: 'dfu', slug: null });
    expect(parseWikiLocation('', '#ble')).toEqual({ target: 'ble', slug: null });
  });

  it('round-trips every article, including those that share a tool id', () => {
    for (const a of WIKI_ARTICLES) {
      const { target } = parseWikiLocation(articleHref(a.id), '');
      expect(resolveArticleForTool(target).id).toBe(a.id);
    }
  });
});

describe('wiki reader', () => {
  const out = renderToString(<WikiApp />).replace(/<!-- -->/g, '');

  it('has one h1, a navigation tree with counts and a launch-free home', () => {
    expect(out.match(/<h1/g)).toHaveLength(1);
    expect(out).toContain('aria-label="Documentation"');
    expect(out).toContain(`${WIKI_ARTICLES.length} articles`);
    expect(out).toContain('On this page');
    expect(out).toContain('aria-label="Previous and next article"');
  });

  it('lists every article in the tree, whatever its category', () => {
    expect(ORDERED_ARTICLES).toHaveLength(WIKI_ARTICLES.length);
    expect(NAV_GROUPS.map((g) => g.id)).not.toContain('other');
  });

  it('renders only the open article: no other article figures are requested', () => {
    const own = parseMarkdown(resolveArticleForTool(null).content).figures.length;
    expect((out.match(/\/wiki\/shots\//g) || []).length).toBeLessThanOrEqual(own * 2);
  });
});

describe('wiki links', () => {
  const links = WIKI_ARTICLES.flatMap((a) => [...a.content.matchAll(/\]\((\?(?:article|tool)=[^)#]+|\/wiki\/shots\/[^)]+)/g)].map((m) => [a.id, m[1]]));

  it('every internal article link and embedded screenshot exists', () => {
    const ids = new Set(WIKI_ARTICLES.map((a) => a.id));
    const broken = links.filter(([, href]) => {
      if (href.startsWith('/')) return !existsSync(join(process.cwd(), 'public', href));
      const target = new URLSearchParams(href.slice(1));
      const wanted = target.get('article');
      return wanted ? !ids.has(wanted) : resolveArticleForTool(target.get('tool')).id === 'workspace';
    });
    expect(broken).toEqual([]);
  });
});
