const win = '[data-window="esp-backtrace"]';
const text = `${win} textarea[aria-label="Crash text"]`;
const elf = { upload: { selector: `${win} input[type="file"]`, file: 'tests/fixtures/esp-backtrace/sensor-node-example.elf' } };
const paste = {
  type: {
    selector: text,
    text: `Guru Meditation Error: Core  1 panic'ed (LoadProhibited). Exception was unhandled.

Core  1 register dump:
PC      : 0x400d0104  PS      : 0x00060730  A0      : 0x800d00e9  A1      : 0x3ffb7290
EXCCAUSE: 0x0000001c  EXCVADDR: 0x00000004

Backtrace: 0x400d0101:0x3ffb7290 0x400d00e6:0x3ffb72b0 0x400d0054:0x3ffb72e0 0x400d00b0:0x3ffb7300
`,
  },
};
const example = [{ clickText: 'Load example' }, { wait: 400 }];
const shot = (name, ...steps) => ({ name, width: 1280, height: 900, steps: [...steps.flat(), { wait: 300 }] });

export default {
  tool: 'esp-backtrace',
  shots: [
    shot('start'),
    shot('elf', elf, { wait: 500 }),
    shot('paste', elf, { wait: 400 }, paste),
    shot('no-elf', paste),
    shot('example', example),
    shot('frame', example, { eval: `document.querySelectorAll('${win} tbody tr')[1].click()` }),
    shot('crashes', example, { clickText: '#1 Interrupt wdt timeout on CPU0' }),
    shot('core', example, { clickText: '#1 Interrupt wdt timeout on CPU0' }, { clickText: 'Core 1' }),
    shot('registers', example, { clickText: 'Registers' }),
    shot('lookup', example, { clickText: 'Lookup' }, { type: { selector: `${win} input[aria-label="Address to look up"]`, text: '0x800d00e9' } }, { clickText: 'Look up' }),
    shot('notes', paste, { clickText: 'Notes' }),
    { name: 'narrow', width: 420, height: 900, steps: [...example, { eval: `document.querySelector('${win} [data-testid="esp-cause"]').scrollIntoView({ block: 'start' })` }, { wait: 300 }] },
  ],
};
