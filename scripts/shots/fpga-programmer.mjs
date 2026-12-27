const win = '[data-window="fpga-programmer"]';
const open = (file) => [{ upload: { selector: `${win} [aria-label="Bitstream file"]`, file: `tests/fixtures/fpga-programmer/${file}` } }, { wait: 400 }];
const sample = [{ clickText: 'Sample device' }, { wait: 400 }];
const pick = (label) => [{ clickText: label }, { wait: 300 }];
const type = (label, text) => ({ type: { selector: `${win} [aria-label="${label}"]`, text } });

export default {
  tool: 'fpga-programmer',
  shots: [
    { name: 'start', height: 960 },
    { name: 'sample', height: 960, steps: sample },
    { name: 'open-file', height: 960, steps: [...open('lp384-sample.bin'), ...pick('Bitstream header')] },
    { name: 'wrong-file', height: 960, steps: open('not-packed.asc') },
    { name: 'program', height: 960, steps: [...sample, type('Flash offset', '0x20000'), { wait: 300 }] },
    { name: 'sram', height: 960, steps: [...sample, ...pick('Program SRAM')] },
    { name: 'verify', height: 960, steps: [...sample, ...pick('Verify flash')] },
    { name: 'read', height: 960, steps: [...sample, ...pick('Read flash'), { clickText: 'Whole flash' }, { wait: 300 }] },
    { name: 'erase', height: 960, steps: [...sample, ...pick('Erase flash'), type('Flash offset', '0x20000'), type('Length in bytes', '0x12000'), { wait: 300 }] },
    { name: 'hex', height: 960, steps: [...sample, ...pick('Hex')] },
    { name: 'narrow', width: 420, height: 960, steps: sample },
  ],
};
