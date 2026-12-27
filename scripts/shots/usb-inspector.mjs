const tree = { clickText: 'Device tree' };
const sample = [tree, { clickText: 'Load sample device' }, { wait: 300 }];
const file = (name) => ({ upload: { selector: '[data-testid="usb-inspector-file"]', file: `tests/fixtures/usb-inspector/${name}` } });
const consoleView = [{ clickText: 'Raw console' }];
const consoleSample = [...consoleView, { clickText: 'Load sample device' }, { wait: 300 }];

export default {
  tool: 'usb-inspector',
  shots: [
    { name: 'empty', steps: [tree] },
    { name: 'sample', steps: sample },
    { name: 'endpoint', steps: [...sample, { clickText: 'EP 0x81 IN Bulk' }] },
    { name: 'field', steps: [...sample, { clickText: 'EP 0x81 IN Bulk' }, { clickText: 'wMaxPacketSize' }] },
    { name: 'pinned', steps: [...sample, { clickText: 'Pin' }] },
    { name: 'file', steps: [...sample, { clickText: 'Pin' }, file('sample-v2.txt'), { wait: 500 }] },
    { name: 'compare', steps: [...sample, { clickText: 'Pin' }, file('sample-v2.txt'), { wait: 500 }, { clickText: 'Compare' }] },
    { name: 'bad-file', steps: [tree, file('broken.txt'), { wait: 400 }] },
    { name: 'console-empty', steps: consoleView },
    { name: 'console', steps: consoleSample },
    { name: 'console-endpoint', steps: [...consoleSample, { clickText: '0x01 OUT bulk' }] },
    { name: 'knocks', steps: [...consoleSample, { clickText: 'Boot knocks' }, { clickText: 'USB DFU Detach' }] },
    { name: 'notes', steps: [{ clickText: 'Teardown notes' }, { clickText: 'STEP 2: FINDING GND & 3.3V POWER' }] },
    { name: 'narrow', width: 420, height: 900, steps: sample },
  ],
};
