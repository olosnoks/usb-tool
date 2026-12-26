// PTP / MTP camera. The populated shots use the tool's labelled sample device.
const win = '[data-window="ptp"]';
const sample = [{ clickText: 'Sample device' }, { wait: 500 }];
const tick = (name) => ({ click: `${win} input[aria-label="Select ${name}"]` });

export default {
  tool: 'ptp',
  shots: [
    { name: 'start' },
    { name: 'sample', steps: sample },
    { name: 'folder', steps: [...sample, { clickText: '100SAMPL' }, { wait: 300 }] },
    { name: 'filter', steps: [...sample, { clickText: 'RAW 3' }, { wait: 300 }] },
    { name: 'list', steps: [...sample, { click: `${win} button[title="Detail list"]` }, { wait: 300 }] },
    { name: 'fileinfo', steps: [...sample, { clickText: 'SMPL0012.JPG' }, { clickText: 'File info' }, { wait: 300 }] },
    { name: 'select', steps: [...sample, tick('SMPL0014.JPG'), tick('SMPL0013.JPG'), tick('SMPL0012.JPG'), { wait: 300 }] },
    { name: 'settings', steps: [...sample, { clickText: 'Camera' }, { wait: 300 }] },
    { name: 'events', steps: [...sample, { clickText: 'Events' }, { wait: 300 }] },
    { name: 'narrow', width: 420, steps: [
      { eval: "[...document.querySelectorAll('[data-window=\"ptp\"] button')].find((b) => b.textContent.trim() === 'Sample device').click()" },
      { wait: 500 },
    ] },
  ],
};
