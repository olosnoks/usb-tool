const w = '[data-window="usb-rea"]';
const example = [{ clickText: 'Load example' }, { wait: 1200 }];
const view = (name) => ({ clickText: name });
const open = [{ upload: { selector: `${w} input[aria-label="Capture file"]`, file: 'tests/fixtures/usb-rea/lamp.pcap' } }, { wait: 500 }];
const markers = [{ upload: { selector: `${w} input[accept=".json"]`, file: 'tests/fixtures/usb-rea/lamp.pcap.actions.json' } }, { wait: 300 }];
const mark = (text) => [{ type: { selector: `${w} input[aria-label="Action label"]`, text } }, { clickText: 'Mark' }, { wait: 250 }];

export default {
  tool: 'usb-rea',
  shots: [
    { name: 'empty' },
    { name: 'example', steps: example },
    // select the value bytes of the first inferred command so the tree and hex pane are linked
    { name: 'detail', steps: [...example, { eval: `[...document.querySelectorAll('${w} [role="treeitem"] > div')].find((d) => d.textContent.includes('value:'))?.click()` }] },
    { name: 'filter', steps: [...example, { eval: `(() => { const s = document.querySelector('${w} select[aria-label="Command filter"]'); Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(s, 'color'); s.dispatchEvent(new Event('change', { bubbles: true })); })()` }] },
    { name: 'commands', steps: [...example, view('Commands')] },
    { name: 'descriptors', steps: [...example, view('Descriptors')] },
    { name: 'report', steps: [...example, view('Report')] },
    { name: 'driver', steps: [...example, view('Driver')] },
    { name: 'dissector', steps: [...example, view('Dissector')] },
    { name: 'open', steps: open },
    { name: 'markers', steps: [...open, ...markers] },
    { name: 'inferred', steps: [...open, ...markers, { clickText: 'Infer protocol' }, { wait: 1200 }, view('Packets')] },
    { name: 'labels', steps: [...open, { clickText: 'Labels only (split on pauses)' }, { type: { selector: `${w} textarea[aria-label="Action labels"]`, text: 'brightness 0%\nbrightness 25%\nbrightness 50%\nbrightness 75%\nbrightness 100%\npower off\npower on\nhue 0\nhue 120\nhue 240' } }] },
    { name: 'marker', steps: [view('Marker'), ...mark('brightness 0%'), ...mark('brightness 50%'), ...mark('brightness 100%')] },
    { name: 'lookup', steps: [view('Lookup'), { type: { selector: `${w} input[aria-label="VID:PID"]`, text: '1e71:170e' } }, { clickText: 'Look up' }, { wait: 1500 }] },
    { name: 'help', steps: [view('Capture help')] },
    { name: 'narrow', width: 420, height: 900, steps: [{ eval: `[...document.querySelectorAll('${w} button')].find((b) => b.textContent.trim() === 'Load example').click()` }, { wait: 1200 }] },
  ],
};
