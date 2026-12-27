// View-only decoders for the text files a Flipper Zero keeps on its SD card
// (.sub, .nfc, .rfid, .ir, .ibtn and other "Key: value" files). Nothing here
// writes, edits or sends anything.

const KIND_BY_EXT = {
  sub: 'Sub-GHz capture', nfc: 'NFC card', rfid: '125 kHz tag', ir: 'Infrared remote',
  ibtn: 'iButton key', fmf: 'Manifest', fim: 'Manifest',
};
const MAX_TIMINGS = 600;

export function flipperKind(name = '') {
  return KIND_BY_EXT[String(name).split('.').pop().toLowerCase()] || null;
}

/** Split Flipper Format text into blocks of entries; "#" lines start a new block. */
export function parseFlipperText(text) {
  const blocks = [[]];
  const comments = [];
  const errors = [];
  String(text).split('\n').forEach((raw, i) => {
    const line = raw.replace(/\r$/, '').trim();
    if (!line) return;
    if (line.startsWith('#')) {
      const note = line.slice(1).trim();
      if (note) comments.push(note);
      if (blocks[blocks.length - 1].length) blocks.push([]);
      return;
    }
    const at = line.indexOf(':');
    if (at < 1) {
      errors.push({ line: i + 1, message: 'no "Key: value" separator' });
      return;
    }
    blocks[blocks.length - 1].push({ line: i + 1, key: line.slice(0, at).trim(), value: line.slice(at + 1).trim() });
  });
  return { blocks: blocks.filter((b) => b.length), comments, errors };
}

/** Signed microsecond timings of the RAW_Data lines: positive is carrier on. */
export function rawTimings(entries) {
  const values = [];
  const errors = [];
  for (const e of entries) {
    if (e.key !== 'RAW_Data') continue;
    for (const token of e.value.split(/\s+/).filter(Boolean)) {
      if (/^-?\d+$/.test(token)) values.push(Number(token));
      else errors.push({ line: e.line, message: `"${token.slice(0, 16)}" is not a timing` });
    }
  }
  if (!values.length) return { stats: null, timings: [], errors };
  let total = 0, min = Infinity, max = 0;
  for (const v of values) {
    const a = Math.abs(v);
    total += a;
    if (a < min) min = a;
    if (a > max) max = a;
  }
  return { stats: { count: values.length, totalUs: total, minUs: min, maxUs: max }, timings: values.slice(0, MAX_TIMINGS), errors };
}

const mhz = (v) => (/^\d+$/.test(v) ? `${(Number(v) / 1e6).toFixed(3)} MHz` : null);

/**
 * Decode a file for the preview pane. Returns null when the text is not a
 * Flipper format file.
 */
export function decodeFlipperFile(name, text) {
  const kind = flipperKind(name);
  const { blocks, comments, errors } = parseFlipperText(text);
  const all = blocks.flat();
  const filetype = all.find((e) => e.key === 'Filetype')?.value;
  if (!kind && !filetype) return null;

  const isRemote = /\.ir$/i.test(name) || /^IR /i.test(filetype || '');
  const header = isRemote ? all.filter((e) => e.key === 'Filetype' || e.key === 'Version') : all;
  const fields = header
    .filter((e) => e.key !== 'RAW_Data' && !/^(Block|Page) \d+$/.test(e.key))
    .map((e) => ({ line: e.line, key: e.key, value: e.value, note: e.key === 'Frequency' ? mhz(e.value) : null }));
  const memory = all.filter((e) => /^(Block|Page) \d+$/.test(e.key))
    .map((e) => ({ line: e.line, key: e.key, value: e.value }));
  const signals = isRemote
    ? blocks.filter((b) => b.some((e) => e.key === 'name')).map((b) => {
      const get = (k) => b.find((e) => e.key === k)?.value;
      const data = get('data');
      return {
        line: b[0].line, name: get('name'), type: get('type') || '', protocol: get('protocol') || (data ? 'raw' : ''),
        address: get('address') || '', command: get('command') || (data ? `${data.split(/\s+/).length} timings` : ''),
      };
    })
    : [];
  const raw = rawTimings(all);
  return {
    kind: kind || filetype,
    filetype: filetype || null,
    fields,
    memory,
    signals,
    raw: raw.stats,
    timings: raw.timings,
    comments,
    errors: [...errors, ...raw.errors],
  };
}
