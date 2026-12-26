import { describe, it, expect, vi } from 'vitest';
import React from 'react';
import { renderToString } from 'react-dom/server';

vi.mock('../src/wiki/wikiArticles', () => ({
  WIKI_CATEGORIES: [{ id: 'all', name: 'All' }],
  WIKI_ARTICLES: [{
    id: 'workspace', title: 'Shots', category: 'all', summary: 's', tags: [], readTime: '1 min',
    content: [
      '## First', '1. one', '![The overview](/wiki/shots/x.png)', '2. two',
      '## Second', '1. again', '```', '![in code](/wiki/shots/code.png)', '```',
    ].join('\n'),
  }],
}));

const { default: WikiApp } = await import('../src/wiki/WikiApp');

describe('wiki images', () => {
  const out = renderToString(<WikiApp />).replace(/<!-- -->/g, '');

  it('renders an image line as a figure with a lazy image and caption', () => {
    const figures = out.match(/<figure[\s\S]*?<\/figure>/g) || [];
    expect(figures).toHaveLength(1);
    expect(figures[0]).toMatch(/<img[^>]*src="\/wiki\/shots\/x\.png"/);
    expect(figures[0]).toMatch(/<img[^>]*loading="lazy"/);
    expect(figures[0]).toMatch(/<figcaption[^>]*>The overview<\/figcaption>/);
  });

  it('renders a second-level heading as a heading, not as literal hashes', () => {
    expect(out).toMatch(/<h2[^>]*>First<\/h2>/);
    expect(out).toMatch(/<h2[^>]*>Second<\/h2>/);
    expect(out).not.toContain('## First');
  });

  it('leaves image syntax inside code blocks alone', () => {
    expect(out).toContain('![in code](/wiki/shots/code.png)');
    expect(out).not.toContain('src="/wiki/shots/code.png"');
  });
});
