const win = '[data-window="power-profiler"]';
const sample = [{ clickText: 'Sample device' }, { wait: 500 }];
const drag = (a, b) => ({ eval: `(() => { const el = document.querySelector('${win} [data-testid="ppk2-chart"]'); const r = el.getBoundingClientRect(); const ev = (t, f) => el.dispatchEvent(new PointerEvent(t, { bubbles: true, button: 0, pointerId: 1, clientX: r.left + f * r.width, clientY: r.top + 40 })); ev('pointerdown', ${a}); ev('pointermove', ${b}); ev('pointerup', ${b}); })()` });
// The 5 s window over the 8 s sample starts at 3 s, so the wake-up at 4.2 s sits at 24 %.
const burst = [drag(0.238, 0.254), { wait: 200 }];
const shot = (name, ...steps) => ({ name, height: 1000, steps: steps.flat() });

export default {
  tool: 'power-profiler',
  shots: [
    shot('start'),
    shot('ampere', { clickText: 'Ampere meter' }, { wait: 200 }),
    shot('sample', sample),
    shot('select', sample, burst),
    shot('zoom', sample, burst, { clickText: 'To selection' }, { wait: 300 }),
    shot('linear', sample, burst, { clickText: 'To selection' }, { clickText: 'Linear' }, { wait: 300 }),
    shot('battery', sample, { type: { selector: `${win} [data-testid="ppk2-cell"]`, text: '1000' } }, { wait: 300 }),
    shot('export', sample, burst, { clickText: 'D3' }, { wait: 300 }),
    { name: 'narrow', width: 420, height: 900, steps: [{ eval: `[...document.querySelectorAll('${win} button')].find((b) => b.textContent.includes('Sample device')).click()` }, { wait: 500 }, { eval: `(() => { const c = document.querySelector('${win} [data-testid="ppk2-chart"]'); let b = c.parentElement; while (b && getComputedStyle(b).overflowY !== 'auto') b = b.parentElement; while (b && b.scrollHeight <= b.clientHeight) { b = b.parentElement; } if (b) b.scrollTop += c.getBoundingClientRect().top - b.getBoundingClientRect().top - 40; })()` }, { wait: 200 }] },
  ],
};
