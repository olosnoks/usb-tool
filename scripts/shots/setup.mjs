const win = '[data-window="setup"]';
const tab = (name) => ({ click: `${win} [role="tab"]:nth-of-type(${name})` });
const symptom = (label) => ({ eval: `[...document.querySelectorAll('${win} nav button')].find((b) => b.textContent.startsWith(${JSON.stringify(label)})).click()` });
const example = [tab(4), { clickText: 'Load example' }];
const run = { eval: `[...document.querySelectorAll('${win} button:not([role])')].find((b) => b.textContent.trim() === 'Identify').click()` };
const pick = (label) => ({ eval: `document.querySelector('${win} [aria-label="${label}"]').click()` });

export default {
  tool: 'setup',
  shots: [
    { name: 'troubleshoot' },
    { name: 'permission', steps: [symptom('Permission denied'), pick('Done: Find which group owns the port')] },
    { name: 'windows', steps: [{ clickText: 'Windows' }, symptom('Wrong driver')] },
    { name: 'rules', steps: [tab(2)] },
    { name: 'rules-pick', steps: [tab(2), { clickText: 'All common serial vendors (recommended start)' }, pick('Include 10c4:ea60'), pick('Include 0483:df11'), { type: { selector: `${win} [aria-label="Custom VID:PID"]`, text: '303a:1001' } }, { clickText: 'Add' }] },
    { name: 'matrix', steps: [tab(3)] },
    { name: 'matrix-filter', steps: [tab(3), { type: { selector: `${win} [aria-label="Filter drivers"]`, text: 'df11' } }] },
    { name: 'identify-example', steps: example },
    { name: 'identify-result', steps: [...example, run] },
    { name: 'identify-rules', steps: [...example, run, { clickText: 'Make udev rules for these' }] },
    { name: 'browser', steps: [tab(5), { clickText: 'Check granted devices' }, { wait: 300 }] },
    { name: 'narrow', width: 420 },
  ],
};
