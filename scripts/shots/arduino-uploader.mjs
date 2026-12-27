const win = '[data-window="arduino-uploader"]';
const load = (name) => ({ upload: { selector: `${win} input[type="file"]`, file: `tests/fixtures/arduino-uploader/${name}` } });
const sample = [{ clickText: 'Sample board' }, { wait: 300 }];
const board = (id) => ({ eval: `(() => { const s = document.querySelector('${win} select[aria-label="Board preset"]'); Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(s, '${id}'); s.dispatchEvent(new Event('change', { bubbles: true })); })()` });
const shot = (name, ...steps) => ({ name, height: 900, steps: [...steps.flat(), { wait: 300 }] });

export default {
  tool: 'arduino-uploader',
  shots: [
    shot('start'),
    shot('board', board('nano-old')),
    shot('loaded', load('blink.hex')),
    shot('action', load('blink.hex'), { clickText: 'Verify only' }),
    shot('toobig', load('too-big.bin')),
    shot('damaged', load('damaged.hex')),
    shot('caterina', board('leonardo'), load('blink.hex')),
    shot('sample', sample),
        shot('verify', sample, { clickText: 'Verify only' }),
    shot('read', sample, { clickText: 'Read flash back' }),
    shot('avrdude', load('blink.hex'), { clickText: 'avrdude' }),
    { name: 'narrow', width: 420, height: 900, steps: [load('blink.hex'), { wait: 300 }] }
  ]
};
