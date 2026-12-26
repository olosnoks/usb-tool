import { WIKI_ARTICLES, WIKI_CATEGORIES } from '../wikiArticles';

/** Category ids that articles use but the category list does not define. */
const CATEGORY_ALIASES = { hardware: 'rf' };
const listed = WIKI_CATEGORIES.filter((c) => c.id !== 'all');
const known = new Set(listed.map((c) => c.id));

export function categoryOf(article) {
  const id = CATEGORY_ALIASES[article.category] || article.category;
  return known.has(id) ? id : 'other';
}

/** The navigation tree. Nothing is ever hidden: unknown categories land in "Other". */
export const NAV_GROUPS = [...listed, { id: 'other', name: 'Other', icon: 'BookOpen' }]
  .map((c) => ({ ...c, articles: WIKI_ARTICLES.filter((a) => categoryOf(a) === c.id) }))
  .filter((c) => c.articles.length);

/** Reading order, as the tree shows it: what previous / next walk through. */
export const ORDERED_ARTICLES = NAV_GROUPS.flatMap((g) => g.articles);

const headOf = (title) => title.split(/\s+[—–]\s+|:\s+/)[0].trim();
const heads = WIKI_ARTICLES.reduce((m, a) => m.set(headOf(a.title), (m.get(headOf(a.title)) || 0) + 1), new Map());

/** The part of the title before the dash or colon, unless two articles share it. */
export function shortTitle(article) {
  const head = headOf(article.title);
  return heads.get(head) > 1 ? article.title.replace(/\s+[—–]\s+/, ': ') : head;
}

/** Articles that share tags (and, less, the category) with this one. */
export function relatedArticles(article, exclude = [], count = 3) {
  const skip = new Set([article.id, ...exclude]);
  const tags = new Set((article.tags || []).map((t) => t.toLowerCase()));
  return ORDERED_ARTICLES
    .filter((a) => !skip.has(a.id))
    .map((a, i) => {
      const shared = (a.tags || []).filter((t) => tags.has(t.toLowerCase())).length;
      return { a, i, score: shared * 3 + (categoryOf(a) === categoryOf(article) ? 1 : 0), shared };
    })
    .filter((x) => x.shared > 0)
    .sort((x, y) => y.score - x.score || x.i - y.i)
    .slice(0, count)
    .map((x) => x.a);
}
