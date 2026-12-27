const win = '[data-window="rtl-sdr"]';
const sample = { clickText: 'Load sample' };

export default {
  tool: 'rtl-sdr',
  shots: [
    { name: 'idle', steps: [{ wait: 300 }] },
    { name: 'sample', steps: [sample, { wait: 500 }] },
    { name: 'typed', steps: [sample, { type: { selector: `${win} [aria-label="Frequency in MHz"]`, text: '98.0' } }, { wait: 200 }] },
    { name: 'tuned', steps: [sample, { type: { selector: `${win} [aria-label="Frequency in MHz"]`, text: '98.0' } }, { clickText: 'TUNE' }, { wait: 500 }] },
    { name: 'marker', steps: [sample, { eval: `(() => { const el = document.querySelector('${win} [data-testid="rtl-display"]'); const r = el.getBoundingClientRect(); const o = { bubbles: true, button: 0, pointerId: 1, isPrimary: true, clientX: r.left + r.width * 0.16, clientY: r.top + 60 }; el.dispatchEvent(new PointerEvent('pointerdown', o)); el.dispatchEvent(new PointerEvent('pointerup', o)); })()` }, { wait: 400 }] },
    { name: 'filter', steps: [sample, { clickText: 'NFM' }, { eval: `(() => { const s = document.querySelector('${win} [aria-label="Channel filter width"]'); Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(s, '25000'); s.dispatchEvent(new Event('change', { bubbles: true })); })()` }, { wait: 400 }] },
    { name: 'peak-hold', steps: [sample, { clickText: 'Peak hold' }, { wait: 500 }] },
    { name: 'bookmarks', steps: [sample, { clickText: 'Bookmarks' }, { wait: 300 }] },
    { name: 'bookmark-saved', steps: [sample, { clickText: 'Bookmarks' }, { type: { selector: `${win} [aria-label="Bookmark name"]`, text: 'Example station' } }, { clickText: 'Save' }, { wait: 400 }] },
    { name: 'narrow', width: 420, height: 900, steps: [sample, { wait: 500 }] },
  ],
};
