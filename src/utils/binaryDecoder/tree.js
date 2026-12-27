/**
 * Helpers for the field tree of the Binary Payload Decoder: paths, byte-to-field lookup,
 * visible rows, filtering and header/payload boundaries. Pure functions.
 * A path is "r" for the root, then ".<child index>" per level.
 */

export function nodeAt(root, path) {
  if (!root || !path) return null;
  let node = root;
  for (const i of path.split('.').slice(1)) {
    node = node.children?.[Number(i)];
    if (!node) return null;
  }
  return node;
}

const covers = (n, offset) => offset >= n.offset && offset < n.offset + n.length;

/** Path of the deepest node whose bytes include `offset`, or null. */
export function findPathAt(root, offset) {
  if (!root || !covers(root, offset)) return null;
  let node = root;
  let path = 'r';
  for (;;) {
    const i = (node.children || []).findIndex((c) => covers(c, offset));
    if (i < 0) return path;
    node = node.children[i];
    path += `.${i}`;
  }
}

/** Every ancestor path of `path` (root first), without `path` itself. */
export function ancestorsOf(path) {
  const parts = path.split('.');
  return parts.slice(0, -1).map((_, i) => parts.slice(0, i + 1).join('.'));
}

/** What to show for a node: CBOR/MessagePack map pairs read as "key → value". */
export function describeNode(node) {
  if (node.type === 'pair' && node.children?.length === 2) {
    const [k, v] = node.children;
    return { label: k.value, type: v.type, value: v.value };
  }
  return { label: node.label || '·', type: node.type, value: node.value };
}

const matches = (node, q) => {
  const d = describeNode(node);
  return `${d.label} ${d.type} ${d.value}`.toLowerCase().includes(q);
};

const roleIn = (parent, i) => (parent.type === 'pair' ? ['key', 'value'][i] : undefined);

/**
 * Rows of the tree as displayed. With a query, only matching nodes and their
 * ancestors are listed, all open. `maxChildren` caps each level, `maxRows` the whole list.
 */
export function visibleRows(root, { expanded = {}, query = '', maxChildren = 500, maxRows = 3000 } = {}) {
  const rows = [];
  const q = query.trim().toLowerCase();
  let hits = 0;
  if (q) {
    const walk = (node, path, depth, role) => {
      const hit = matches(node, q);
      if (hit) hits++;
      const at = rows.length;
      rows.push({ path, node, depth, role, hit, hasKids: !!node.children?.length, open: true });
      let below = false;
      (node.children || []).forEach((c, i) => {
        if (rows.length < maxRows && walk(c, `${path}.${i}`, depth + 1, roleIn(node, i))) below = true;
      });
      if (!hit && !below) { rows.length = at; return false; }
      return true;
    };
    if (root) walk(root, 'r', 0);
    return { rows, hits };
  }
  const walk = (node, path, depth, role) => {
    if (rows.length >= maxRows) return;
    const kids = node.children || [];
    // a map pair of two plain values already reads "key, value" on its own row
    const open = expanded[path] ?? (depth < 2 && (node.type !== 'pair' || !!node.children[1]?.children));
    rows.push({ path, node, depth, role, hasKids: kids.length > 0, open });
    if (!open) return;
    kids.slice(0, maxChildren).forEach((c, i) => walk(c, `${path}.${i}`, depth + 1, roleIn(node, i)));
    if (kids.length > maxChildren) rows.push({ path: `${path}.more`, depth: depth + 1, more: kids.length - maxChildren });
  };
  if (root) walk(root, 'r', 0);
  return { rows, hits };
}

/** Expanded map that opens (or closes) every container below the root. */
export function expandAll(root, open) {
  const out = {};
  const walk = (node, path) => {
    if (!node.children?.length) return;
    out[path] = path === 'r' ? true : open;
    node.children.forEach((c, i) => walk(c, `${path}.${i}`));
  };
  if (root) walk(root, 'r');
  return out;
}

function varintEnd(bytes, pos) {
  while (pos < bytes.length && bytes[pos] & 0x80) pos++;
  return pos + 1;
}

/**
 * Number of bytes at the start of a node that are framing (protobuf key and length,
 * container headers) rather than value. 0 when it cannot be told apart.
 */
export function headerLength(node, bytes, format) {
  if (!node) return 0;
  if (format === 'protobuf' && node.meta) {
    let pos = varintEnd(bytes, node.offset);
    if (node.meta.wire === 2) pos = varintEnd(bytes, pos);
    return Math.min(node.length, pos - node.offset);
  }
  const first = node.children?.[0];
  return first && first.offset > node.offset ? first.offset - node.offset : 0;
}
