const win = '[data-window="automation"]';
const sample = { clickText: 'Dry run against sample device' };
const run = { clickText: 'Dry run' };
const step = { clickText: 'Step' };
const done = { wait: 6500 };
const script = { selector: `${win} textarea[aria-label="Suite script"]` };
const set = (label, value, proto = 'HTMLSelectElement', event = 'change') => ({ eval: `(() => { const s = document.querySelector('${win} [aria-label="${label}"]'); Object.getOwnPropertyDescriptor(${proto}.prototype, 'value').set.call(s, '${value}'); s.dispatchEvent(new Event('${event}', { bubbles: true })); })()` });
const row = (n) => ({ eval: `document.querySelectorAll('${win} tbody tr')[${n - 1}].click()` });
const own = [
  '# Version check',
  'send "AT" eol crlf expect "OK" timeout 1000',
  'delay 500',
  'send "AT+GMR" eol crlf expect /version:(\\d+)/i timeout 2000 retries 1',
].join('\n');

export default {
  tool: 'automation',
  shots: [
    { height: 900, name: 'start' },
    { height: 900, name: 'preset', steps: [set('Load suite', 'p:1')] },
    { height: 900, name: 'write', steps: [{ type: { ...script, text: '' } }, { eval: `(() => { const t = document.querySelector('${win} textarea[aria-label="Suite script"]'); t.focus(); document.execCommand('insertText', false, ${JSON.stringify(own)}); })()` }] },
    { height: 900, name: 'error', steps: [{ type: { ...script, text: 'sned "AT" expect "OK"' } }] },
    { height: 900, name: 'form', steps: [{ clickText: 'Step settings' }] },
    { height: 900, name: 'sample', steps: [sample] },
    { height: 900, name: 'running', steps: [sample, run, { wait: 2600 }] },
    { height: 900, name: 'stopped', steps: [sample, run, { wait: 2600 }, { clickText: 'Stop' }, { wait: 300 }] },
    { height: 900, name: 'results', steps: [sample, run, done] },
    { height: 900, name: 'failed-step', steps: [sample, run, done, row(5)] },
    { height: 900, name: 'captured', steps: [sample, run, done, row(3)] },
    { height: 900, name: 'hex', steps: [sample, run, done, { clickText: 'Hex' }] },
    { height: 900, name: 'step', steps: [sample, step, { wait: 500 }, step, { wait: 500 }] },
    { height: 900, name: 'repeat', steps: [sample, set('Repeat suite', '3', 'HTMLInputElement', 'input'), run, { wait: 20000 }] },
    { height: 900, name: 'saved', steps: [{ type: { selector: `${win} [aria-label="Suite name"]`, text: 'Modem smoke test' } }, { click: `${win} button[title="Save suite in this browser"]` }] },
    { height: 900, name: 'narrow', width: 420, steps: [{ eval: `[...document.querySelectorAll('${win} button')].find((b) => b.textContent.includes('Dry run against')).click()` }, { wait: 300 }] },
  ],
};
