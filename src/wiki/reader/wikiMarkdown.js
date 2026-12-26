/**
 * The wiki's markdown subset, parsed into a block tree. Pure: the reader renders
 * it, the table of contents and the search index are built from it.
 */

const FENCE = /^(\s*)(```|~~~)\s*([\w+-]*)\s*$/;
const IMAGE = /^\s*!\[([^\]]*)\]\(([^)\s]+)\)\s*$/;
const HEADING = /^(#{1,4}) +(.*)$/;
const RULE = /^\s*(-{3,}|\*{3,}|_{3,})\s*$/;
const ITEM = /^(\s*)(?:([-*+])|(\d{1,3})\.)\s+(.*)$/;
const TABLE_ROW = /^\s*\|.*\|\s*$/;

const indentOf = (line) => line.length - line.trimStart().length;

/** Inline markup removed, for headings, slugs and search text. */
export function inlineToText(src) {
  return String(src || '')
    .split(/(`[^`]*`)/)
    .map((part, i) => (i % 2
      ? part.slice(1, -1)
      : part
        .replace(/!?\[((?:[^\]])*)\]\([^)]*\)/g, '$1')
        .replace(/\*\*/g, '')
        .replace(/(^|[^\w*])\*(?!\s)([^*]+?)(?<!\s)\*(?![\w*])/g, '$1$2')
        .replace(/<\/?(kbd|br|sub|sup)\s*\/?>/g, '')
        .replace(/\\\|/g, '|')))
    .join('')
    // a link whose text is a code span survives the split above as "[x](url)"
    .replace(/\[([^\]]*)\]\((?:https?:|\?|#|\.|\/)[^)]*\)/g, '$1')
    .trim();
}

export function slugify(text) {
  return text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-+|-+$/g, '') || 'section';
}

/** Cells of a table row; a pipe inside a code span or written `\|` is text. */
export function splitRow(line) {
  const body = line.trim().slice(1, -1);
  const cells = [''];
  let code = false;
  for (let i = 0; i < body.length; i++) {
    const c = body[i];
    if (c === '\\' && body[i + 1] === '|') { cells[cells.length - 1] += '|'; i++; continue; }
    if (c === '`') code = !code;
    if (c === '|' && !code) cells.push('');
    else cells[cells.length - 1] += c;
  }
  return cells.map((s) => s.trim());
}

const WARNING = /^(warning|caution|danger|important|legal|scope|only |do not|never |check the voltage|beginner trap|capture is not|browser reality)/i;

/** A quote or lead-in paragraph is a warning or a note, judged by how it starts. */
export function calloutKind(text) {
  return WARNING.test(inlineToText(text).replace(/^\[!(\w+)\]\s*/, '$1 ')) ? 'warning' : 'note';
}

function parseBlocks(lines, ctx) {
  const out = [];
  // Numbering runs across the figures between steps; a heading ends it.
  let step = null;
  let interrupted = false;
  let i = 0;

  const push = (block, breaks = true) => { out.push(block); if (breaks) interrupted = true; };

  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();
    if (!trimmed) { i++; continue; }

    if (trimmed.startsWith('<details')) {
      let depth = 1;
      let summary = 'Technical details';
      const inner = [];
      for (i++; i < lines.length; i++) {
        const t = lines[i].trim();
        if (t.startsWith('<details')) depth++;
        if (t.startsWith('</details>') && --depth === 0) { i++; break; }
        const s = depth === 1 && t.match(/^<summary>(.*)<\/summary>$/);
        if (s) summary = s[1]; else inner.push(lines[i]);
      }
      push({ type: 'details', summary, blocks: parseBlocks(inner, ctx) });
      continue;
    }

    const fence = line.match(FENCE);
    if (fence) {
      const [, pad, mark, lang] = fence;
      const body = [];
      for (i++; i < lines.length && !lines[i].trim().startsWith(mark); i++) {
        body.push(lines[i].slice(Math.min(pad.length, indentOf(lines[i]))));
      }
      i++;
      push({ type: 'code', lang, text: body.join('\n') }, false);
      continue;
    }

    if (TABLE_ROW.test(line)) {
      const rows = [];
      while (i < lines.length && TABLE_ROW.test(lines[i])) rows.push(splitRow(lines[i++]));
      const divided = rows.length > 1 && rows[1].every((c) => /^:?-+:?$/.test(c));
      push({ type: 'table', header: rows[0], rows: rows.slice(divided ? 2 : 1) });
      continue;
    }

    const heading = line.match(HEADING);
    if (heading) {
      const level = heading[1].length;
      const text = inlineToText(heading[2]);
      let slug = slugify(text);
      const seen = ctx.slugs.get(slug) || 0;
      ctx.slugs.set(slug, seen + 1);
      if (seen) slug = `${slug}-${seen + 1}`;
      out.push({ type: 'heading', level, raw: heading[2], text, slug });
      step = null;
      interrupted = false;
      i++;
      continue;
    }

    if (RULE.test(line)) { push({ type: 'hr' }); i++; continue; }

    const image = line.match(IMAGE);
    if (image) {
      const figure = { type: 'figure', caption: image[1], src: image[2], index: ctx.figures.length, inStep: step !== null && !interrupted };
      ctx.figures.push(figure);
      out.push(figure);
      i++;
      continue;
    }

    if (trimmed.startsWith('>')) {
      const inner = [];
      while (i < lines.length && lines[i].trim().startsWith('>')) inner.push(lines[i++].trim().replace(/^>\s?/, ''));
      const gh = inner[0] && inner[0].match(/^\[!(\w+)\]\s*(.*)$/);
      const kind = calloutKind(inner.join(' '));
      if (gh) inner[0] = gh[2];
      ctx.quoted++;
      push({ type: 'callout', kind, blocks: parseBlocks(inner, ctx) });
      ctx.quoted--;
      continue;
    }

    const item = line.match(ITEM);
    if (item) {
      const [, pad, bullet, number, text] = item;
      const children = [];
      i++;
      while (i < lines.length) {
        const next = lines[i];
        if (!next.trim()) {
          // a blank line belongs to the item only if indented text follows
          const after = lines.slice(i + 1).find((l) => l.trim());
          if (!after || indentOf(after) <= pad.length) break;
        } else if (indentOf(next) <= pad.length) break;
        children.push(next);
        i++;
      }
      const pads = children.filter((l) => l.trim()).map(indentOf);
      const cut = pads.length ? Math.min(...pads) : 0;
      const entry = { text, blocks: parseBlocks(children.map((l) => l.slice(cut)), ctx) };
      const type = bullet ? 'ul' : 'ol';
      if (!bullet) {
        const own = Number(number);
        step = step === null || (own === 1 && interrupted) ? own : step + 1;
        interrupted = false;
        entry.n = step;
      }
      const last = out[out.length - 1];
      if (last && last.type === type) last.items.push(entry);
      else out.push({ type, items: [entry] });
      continue;
    }

    // one source line is one paragraph, as the articles are written
    if (!ctx.quoted && /^(\*\*)?(note|warning|caution|important|tip)\b[^:*]{0,40}:/i.test(trimmed)) {
      push({ type: 'callout', kind: calloutKind(trimmed), blocks: [{ type: 'p', text: trimmed }] });
    } else {
      push({ type: 'p', text: trimmed });
    }
    i++;
  }
  return out;
}

const cache = new Map();

/**
 * `{ title, blocks, figures, toc }`. A leading `#` heading becomes the title and
 * is left out of `blocks`; `toc` lists the second and third level headings.
 */
export function parseMarkdown(content) {
  const source = String(content || '');
  const hit = cache.get(source);
  if (hit) return hit;

  const ctx = { slugs: new Map(), figures: [], quoted: 0 };
  let blocks = parseBlocks(source.replace(/\r\n/g, '\n').trim().split('\n'), ctx);
  let title = null;
  if (blocks[0]?.type === 'heading' && blocks[0].level === 1) {
    title = blocks[0];
    blocks = blocks.slice(1);
  }
  const toc = [];
  const walk = (list) => list.forEach((b) => {
    if (b.type === 'heading' && (b.level === 2 || b.level === 3)) toc.push({ level: b.level, text: b.text, slug: b.slug });
    else if (b.type === 'details') walk(b.blocks);
  });
  walk(blocks);

  const doc = { title, blocks, figures: ctx.figures, toc };
  cache.set(source, doc);
  return doc;
}
