// Geometry for the Pinouts Reference drawings. Pure functions, no DOM.

export const DIAGRAM_WIDTH = 640;
export const ROW = 24;
const TOP = 54;

/** Chips are offered in this order; a pin shows the first few it has. */
const PRIORITY = ['power', 'ground', 'strap', 'usb', 'uart', 'i2c', 'spi', 'adc', 'debug', 'ctrl', 'nc', 'gpio'];
export const orderTags = (tags) => [...tags].sort((a, b) => PRIORITY.indexOf(a) - PRIORITY.indexOf(b));

const clip = (s, n) => (s.length > n ? `${s.slice(0, n - 1)}~` : s);

/** The text in a pin's label box: the signal name, with the pin id in front when it says more. */
export function pinLabel(pin) {
  const numbered = /^\d+$/.test(pin.pin) || /^(GND|3V3|RST)-\d+$/.test(pin.pin);
  if (numbered || pin.pin === pin.name) return clip(pin.name, 16);
  const both = `${pin.pin.replace('GPIO', 'IO')} ${pin.name}`;
  if (pin.name === pin.pin.replace('GPIO', 'IO')) return clip(pin.pin, 16);
  return clip(both.length <= 16 ? both : pin.pin, 16);
}

/** Break a sentence into lines of at most `max` characters. */
export function wrapText(text, max = 92) {
  const lines = [];
  let line = '';
  for (const word of String(text).split(/\s+/)) {
    if (line && line.length + word.length + 1 > max) { lines.push(line); line = word; }
    else line = line ? `${line} ${word}` : word;
  }
  if (line) lines.push(line);
  return lines;
}

/**
 * Where each pin of a board is drawn. 'dual' and 'row' follow the header order in
 * layout.left / layout.right; 'signals' lists the pins in two columns and is not physical.
 */
export function layoutBoard(board) {
  const { kind, body } = board.layout;
  if (kind === 'none') return null;
  const byId = new Map(board.pins.map((p) => [p.pin, p]));
  let left;
  let right;
  if (kind === 'signals') {
    const half = Math.ceil(board.pins.length / 2);
    left = board.pins.slice(0, half);
    right = board.pins.slice(half);
  } else {
    left = (board.layout.left || []).map((id) => byId.get(id));
    right = (board.layout.right || []).map((id) => byId.get(id));
  }
  const single = kind === 'row';
  const place = (list, side) => list.map((pin, i) => ({ pin, side, y: TOP + i * ROW + ROW / 2 }));
  const rows = Math.max(left.length, right.length);
  return {
    kind,
    single,
    bodyText: body,
    body: single
      ? { x: 24, y: TOP - 4, w: 150, h: rows * ROW + 8 }
      : { x: 250, y: TOP - 4, w: 140, h: rows * ROW + 8 },
    items: [...place(left, 'left'), ...place(right, single ? 'single' : 'right')],
    height: TOP + rows * ROW + 16,
  };
}

/** Terminal positions for a wiring recipe. */
export function layoutRecipe(recipe) {
  const step = 44;
  const rows = Math.max(recipe.left.pins.length, recipe.right.pins.length);
  const place = (side, x) => Object.fromEntries(recipe[side].pins.map((p, i) => [p.id, { ...p, x, y: 96 + i * step }]));
  const hasShunt = recipe.wires.some((x) => x.shunt);
  return {
    left: place('left', 180),
    right: place('right', 460),
    height: 96 + (rows - 1) * step + (hasShunt ? 60 : 44),
  };
}
