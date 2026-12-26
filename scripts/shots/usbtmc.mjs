// USBTMC instrument. Populated shots use the tool's labelled sample instruments.
const win = '[data-window="usbtmc"]';
const sample = [{ clickText: 'Sample device' }, { wait: 500 }];
const kind = (value) => [
  { eval: `(() => { const s = document.querySelector('${win} select[aria-label="Sample instrument"]'); Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(s, '${value}'); s.dispatchEvent(new Event('change', { bubbles: true })); })()` },
  { wait: 300 },
];
const tab = (name) => [{ clickText: name }, { wait: 300 }];
const command = (text) => [{ type: { selector: `${win} #usbtmc-cmd`, text } }, { clickText: 'Send' }, { wait: 250 }];
const meter = [...sample, ...kind('dmm'), ...tab('DMM / PSU')];

export default {
  tool: 'usbtmc',
  shots: [
    { name: 'start' },
    { name: 'sample', steps: sample },
    { name: 'filter', steps: [...sample, { type: { selector: `${win} input[aria-label="Filter commands"]`, text: 'trig' } }, { wait: 300 }] },
    { name: 'query', steps: [...sample, ...command(':MEAS:VPP? CHAN1'), ...command(':MEAS:FREQ? CHAN1')] },
    { name: 'set', steps: [...sample, ...command(':CHAN1:SCAL 1')] },
    { name: 'scope', steps: [...sample, ...tab('Scope')] },
    { name: 'scope-fetch', steps: [...sample, ...tab('Scope'), { click: `${win} input[type="checkbox"]:checked` }, { clickText: 'Fetch waveform' }, { wait: 300 }] },
    { name: 'scope-screen', steps: [...sample, ...tab('Scope'), { clickText: 'Screen' }, { wait: 300 }] },
    { name: 'meter', steps: meter },
    { name: 'limits', steps: [...meter, { type: { selector: `${win} input[aria-label="Low limit"]`, text: '3.298' } }, { type: { selector: `${win} input[aria-label="High limit"]`, text: '3.306' } }, { wait: 300 }] },
    { name: 'supply', steps: [...sample, ...kind('psu'), ...tab('DMM / PSU')] },
    { name: 'script-open', steps: [...sample, ...tab('Script')] },
    { name: 'script', steps: [...sample, ...tab('Script'), { clickText: 'Run script' }, { wait: 500 }] },
    { name: 'log', steps: [...sample, ...command(':TIM:SCAL?'), ...tab('Transfer log')] },
    { name: 'narrow', width: 420, steps: [
      { eval: `[...document.querySelectorAll('${win} button')].find((b) => b.textContent.trim() === 'Sample device').click()` },
      { wait: 500 },
    ] },
  ],
};
