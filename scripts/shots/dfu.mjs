const win = '[data-window="dfu"]';
const sample = [{ clickText: 'Load sample' }, { wait: 500 }];
const open = (file) => [{ upload: { selector: `${win} [data-testid="dfu-file"]`, file: `tests/fixtures/dfu/${file}` } }, { wait: 500 }];
const shot = (name, ...steps) => ({ name, height: 900, steps: steps.flat() });

export default {
  tool: 'dfu',
  shots: [
    shot('start'),
    shot('sample', sample),
    shot('sectors', sample, { clickText: 'Sectors' }),
    shot('alt-setting', sample, { clickText: 'OTP Memory' }),
    shot('open-hex', sample, open('two-segments.hex')),
    shot('open-file-only', open('two-segments.hex')),
    shot('bad-file', open('bad-checksum.hex')),
    shot('address', open('blink.bin'), { type: { selector: `${win} input[placeholder="0x08000000"]`, text: '0x08004000' } }, { wait: 300 }),
    shot('log', sample, { clickText: 'Log (' }),
    { name: 'narrow', width: 420, height: 900, steps: [{ eval: `[...document.querySelectorAll('${win} button')].find((b) => b.textContent.trim() === 'Load sample').click()` }, { wait: 800 }, { eval: `document.querySelector('${win} [role="listbox"]').scrollIntoView({ block: 'start' })` }, { wait: 300 }] },
  ],
};
