// The repo has no DOM for tests, so this runs HardwareControlsTab as a plain
// function with a tiny hook runtime and reads the element tree it returns.
// Use via:
//   vi.mock('react', async (orig) => (await import('./helpers/hardwareControlsHarness.js')).mockReactHooks(await orig()));
let current = null;

export function mockReactHooks(actual) {
  const slot = (init) => {
    const i = current.cursor++;
    if (!(i in current.slots)) current.slots[i] = init();
    return current.slots[i];
  };
  const useState = (initial) => {
    const host = current;
    const cell = slot(() => ({ value: typeof initial === 'function' ? initial() : initial }));
    return [cell.value, (next) => {
      const value = typeof next === 'function' ? next(cell.value) : next;
      if (!Object.is(value, cell.value)) { cell.value = value; host.dirty = true; }
    }];
  };
  const useRef = (initial) => slot(() => ({ current: initial }));
  const useEffect = (fn, deps) => {
    const cell = slot(() => ({}));
    if (cell.deps && deps && deps.length === cell.deps.length && deps.every((d, i) => Object.is(d, cell.deps[i]))) return;
    cell.deps = deps;
    current.pending.push({ cell, fn });
  };
  const hooks = { useState, useRef, useEffect };
  return { ...actual, ...hooks, default: { ...actual.default, ...hooks } };
}

export function mount(Component, props = {}) {
  const host = { slots: [], cursor: 0, pending: [], dirty: false, tree: null };
  const render = () => {
    for (let pass = 0; pass < 20; pass++) {
      current = host;
      host.cursor = 0;
      host.pending = [];
      host.dirty = false;
      host.tree = Component(props);
      for (const { cell, fn } of host.pending) { cell.cleanup?.(); cell.cleanup = fn(); }
      if (!host.dirty) return;
    }
    throw new Error('component did not settle');
  };

  const all = () => {
    render();
    const out = [];
    const walk = (node) => {
      if (Array.isArray(node)) { node.forEach(walk); return; }
      if (!node || typeof node !== 'object' || !node.props) return;
      out.push(node);
      for (const key of ['actions', 'footer', 'action', 'aside', 'children']) walk(node.props[key]);
    };
    walk(host.tree);
    return out;
  };
  const text = (node) => {
    if (Array.isArray(node)) return node.map(text).join('');
    if (node === null || node === undefined || typeof node === 'boolean') return '';
    if (typeof node !== 'object') return String(node);
    return text(node.props?.children);
  };
  return {
    all,
    text,
    find: (test) => all().find(test),
    byTestId: (id) => all().find((n) => n.props['data-testid'] === id),
    button: (label) => all().find((n) => n.props.label === label && typeof n.props.onClick === 'function'),
    status: () => all().find((n) => n.props.status).props.status,
    unmount: () => host.slots.forEach((s) => s?.cleanup?.())
  };
}
