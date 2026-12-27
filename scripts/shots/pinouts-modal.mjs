const ready = [{ wait: 1500 }];
const board = (id) => [...ready, { click: `[data-board="${id}"]` }, { wait: 300 }];
const search = (text) => ({ type: { selector: '[data-testid="pin-search"]', text } });

export default {
  tool: 'pinouts-modal',
  shots: [
    { name: 'overview', steps: ready },
    { name: 'pick-board', steps: board('rp2040') },
    { name: 'pin-detail', steps: [...ready, { click: '[data-pin="GPIO12"]' }] },
    { name: 'filter-uart', steps: [...ready, { clickText: 'UART' }] },
    { name: 'search', steps: [...ready, search('SDA')] },
    { name: 'search-open', steps: [...ready, search('MOSI'), { click: '[data-testid="pin-results"] tbody tr' }] },
    { name: 'enlarge', steps: [...board('rp2040'), { clickText: 'Enlarge' }] },
    { name: 'recipe-uart', steps: board('r-uart-esp32') },
    { name: 'recipe-divider', steps: board('shifter') },
    { name: 'export', steps: [...board('swd10'), { clickText: 'SVG' }, { wait: 300 }] },
    { name: 'usb-c', steps: board('usb-c') },
    { name: 'signal-map', steps: board('esp32-c3') },
    { name: 'narrow', width: 420, steps: ready },
  ],
};
