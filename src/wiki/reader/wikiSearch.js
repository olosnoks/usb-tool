import { searchTools, tokenize } from '../../utils/toolSearch';
import { inlineToText, parseMarkdown } from './wikiMarkdown';

export const WIKI_SEARCH_FIELDS = { name: ['title'], id: ['id'], keywords: ['tags'], desc: ['summary'], body: ['content'] };

const blockText = (b) => {
  switch (b.type) {
    case 'p': return inlineToText(b.text);
    case 'code': return b.text.replace(/\s+/g, ' ');
    case 'figure': return b.caption;
    case 'table': return [b.header, ...b.rows].map((r) => r.map(inlineToText).join(' · ')).join(' ');
    case 'ul':
    case 'ol': return b.items.map((it) => [inlineToText(it.text), ...it.blocks.map(blockText)].join(' ')).join(' ');
    case 'callout': return b.blocks.map(blockText).join(' ');
    case 'details': return [inlineToText(b.summary), ...b.blocks.map(blockText)].join(' ');
    default: return '';
  }
};

const sectionCache = new WeakMap();

/** The article cut at its headings: `[{ slug, heading, text }]`, intro first (slug null). */
export function articleSections(article) {
  const hit = sectionCache.get(article);
  if (hit) return hit;
  const sections = [{ slug: null, heading: '', text: [article.summary || ''] }];
  const walk = (blocks) => blocks.forEach((b) => {
    if (b.type === 'heading') sections.push({ slug: b.slug, heading: b.text, text: [] });
    else if (b.type === 'details') {
      sections[sections.length - 1].text.push(inlineToText(b.summary));
      walk(b.blocks);
    } else sections[sections.length - 1].text.push(blockText(b));
  });
  walk(parseMarkdown(article.content).blocks);
  const out = sections.map((s) => ({ ...s, text: s.text.join(' ').trim() }));
  sectionCache.set(article, out);
  return out;
}

/** `text` split into `{ text, mark }` pieces around every query token. */
export function highlightParts(text, tokens) {
  const words = [...new Set(tokens)].filter(Boolean).sort((a, b) => b.length - a.length)
    .map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  if (!words.length || !text) return [{ text: text || '', mark: false }];
  return String(text).split(new RegExp(`(${words.join('|')})`, 'gi'))
    .map((part, i) => ({ text: part, mark: i % 2 === 1 }))
    .filter((p) => p.text);
}

function snippet(text, tokens, width = 120) {
  const low = text.toLowerCase();
  const at = tokens.map((t) => low.indexOf(t)).filter((n) => n >= 0).sort((a, b) => a - b)[0] ?? 0;
  const from = Math.max(0, at - 30);
  const cut = text.slice(from, from + width).trim();
  return `${from > 0 ? '…' : ''}${cut}${from + width < text.length ? '…' : ''}`;
}

/** Weight of one token in a text: a word start counts for more than a match inside a word. */
function found(text, token) {
  if (!text.includes(token)) return 0;
  return new RegExp(`(^|[^\\p{L}\\p{N}])${token.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`, 'u').test(text) ? 1 : 0.2;
}

function sectionHits(article, tokens, limit) {
  const phrase = tokens.join(' ');
  return articleSections(article)
    .map((s, order) => {
      const heading = s.heading.toLowerCase();
      const body = s.text.toLowerCase();
      let score = 0;
      let matched = 0;
      for (const t of tokens) {
        const inHeading = found(heading, t);
        const value = inHeading * 10 || found(body, t);
        if (value) { score += value; matched++; }
      }
      // the words together, as typed, beat the same words scattered
      if (tokens.length > 1) score += heading.includes(phrase) ? 30 : body.includes(phrase) ? 8 : 0;
      return { ...s, order, score: score + matched * 20, matched };
    })
    .filter((s) => s.matched)
    .sort((a, b) => b.score - a.score || a.order - b.order)
    .slice(0, limit)
    .map((s) => ({ slug: s.slug, heading: s.heading, snippet: snippet(s.text || s.heading, tokens) }));
}

/** Ranked articles, each with the sections that match: `[{ article, hits }]`. */
export function searchWiki(articles, query, { category = null, categoryOf = (a) => a.category, limit = 40, perArticle = 3 } = {}) {
  const tokens = tokenize(query);
  if (!tokens.length) return [];
  return searchTools(articles, query, { fields: WIKI_SEARCH_FIELDS })
    .filter((a) => !category || categoryOf(a) === category)
    .slice(0, limit)
    .map((article) => ({ article, hits: sectionHits(article, tokens, perArticle) }));
}
