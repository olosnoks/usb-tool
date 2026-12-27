const input = '[data-testid="chip-search"]';
const ready = [{ wait: 1500 }];
const type = (text) => [...ready, { type: { selector: input, text } }, { wait: 800 }];
const list = [...ready, { clickText: 'Paste device list' }, { clickText: 'Load example' }];

export default {
  tool: 'intel-modal',
  shots: [
    { name: 'overview', steps: ready },
    { name: 'type-id', steps: type('10c4:ea60') },
    { name: 'copy-udev', steps: [...type('10c4:ea60'), { clickText: 'Look up' }] },
    { name: 'name-search', steps: type('ch340') },
    { name: 'name-open', steps: [...type('ch340'), { clickText: 'Look up' }] },
    { name: 'category', steps: [...ready, { clickText: 'Bootloader' }] },
    { name: 'unknown-product', steps: type('USB\\VID_0403&PID_9999') },
    { name: 'vendor-products', steps: [...type('USB\\VID_0403&PID_9999'), { clickText: 'All products from this vendor' }, { wait: 800 }] },
    { name: 'class-code', steps: type('class 08:06:50') },
    { name: 'list-open', steps: [...ready, { clickText: 'Paste device list' }] },
    { name: 'list-example', steps: list },
    { name: 'list-result', steps: [...list, { clickText: 'Identify devices' }, { wait: 800 }] },
    { name: 'narrow', width: 420, steps: [...type('10c4:ea60'), { eval: "document.querySelector('[data-testid=chip-search]').blur(); document.querySelector('[data-testid=result-count]').scrollIntoView({block:'start'})" }] },
  ],
};
