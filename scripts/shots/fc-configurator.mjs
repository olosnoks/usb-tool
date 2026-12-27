const win = '[data-window="fc-configurator"]';
const sample = [{ clickText: 'Sample device' }, { wait: 500 }];
const tab = (name) => [{ eval: `[...document.querySelectorAll('${win} [role="tab"]')].find((b) => b.textContent.trim() === '${name}').click()` }, { wait: 400 }];
const shot = (name, ...steps) => ({ name, steps: steps.flat() });

export default {
  tool: 'fc-configurator',
  shots: [
    shot('start'),
    shot('setup', sample),
    shot('receiver', sample, tab('Receiver')),
    shot('sensors', sample, tab('Sensors')),
    shot('motors', sample, tab('Motors')),
    shot('ports', sample, tab('Ports')),
    shot('cli', sample, tab('CLI')),
    shot('compare', sample, tab('CLI'), tab('Compare')),
    shot('offline-compare', tab('CLI'), tab('Compare'),
      { upload: { selector: `${win} [data-testid="fc-file-load-a"]`, file: 'tests/fixtures/fc-configurator/backup-old.txt' } }, { wait: 300 },
      { upload: { selector: `${win} [data-testid="fc-file-load-b"]`, file: 'tests/fixtures/fc-configurator/backup-new.txt' } }, { wait: 400 }),
    { name: 'narrow', width: 420, height: 900, steps: [...sample, ...tab('Receiver')] },
  ],
};
