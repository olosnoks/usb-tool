// The programmer is a tab of the Hardware Programmers window, so the shots open that
// window: files are public/wiki/shots/programmers-ch341a-*.png.
const win = '[data-window="programmers"]';
const open = { upload: { selector: `${win} [data-testid="ch341a-file"]`, file: 'tests/fixtures/ch341a/router-config.hex' } };
const sample = [{ clickText: 'Load sample' }, { wait: 700 }];
const type = (label, text) => ({ type: { selector: `${win} input[aria-label="${label}"]`, text } });
const shot = (name, ...steps) => ({ name: `ch341a-${name}`, height: 900, steps: steps.flat() });

export default {
  tool: 'programmers',
  shots: [
    shot('start'),
    shot('sample', sample),
    shot('open-hex', open, { wait: 700 }),
    shot('find', sample, type('Find in buffer', 'hostname'), { clickText: 'Find next' }, { wait: 300 }),
    shot('edit', sample, type('Find in buffer', 'baud='), { clickText: 'Find next' }, { wait: 200 },
      type('Fill from', '0x8022'), type('Fill to', '0x8027'), type('Fill value', '30'), { clickText: 'Fill buffer' }, { wait: 400 }),
    shot('compare', sample, { clickText: 'Compare' }, { wait: 300 }, { clickText: '0x003000' }, { wait: 300 }),
    shot('checksums', sample, { clickText: 'Checksums' }, { wait: 900 }),
    shot('status', sample, { clickText: 'Status register' }),
    shot('i2c', { clickText: 'I2C 24Cxx' }, { wait: 300 }),
    shot('log', open, { wait: 500 }, { clickText: 'Log' }, { wait: 300 }),
    { name: 'ch341a-narrow', width: 420, height: 900, steps: [{ eval: `[...document.querySelectorAll('${win} button')].find((b) => b.textContent.trim() === 'Load sample').click()` }, { wait: 800 },
      { eval: `document.querySelector('${win} [aria-label="Chip identification"]').scrollIntoView({ block: 'start' })` }, { wait: 300 }] },
  ],
};
