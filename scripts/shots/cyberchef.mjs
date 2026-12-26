const S = '[data-window="cyberchef"]';
const example = (id) => ({
  eval: `(() => { const el = document.querySelector('${S} select[aria-label="Load an example"]');
    Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(el, '${id}');
    el.dispatchEvent(new Event('change', { bubbles: true })); })()`
});
const input = (text) => ({ type: { selector: `${S} [aria-label="Input text"]`, text } });
const search = (text) => ({ type: { selector: `${S} input[aria-label="Search operations"]`, text } });
const add = (op) => [search(op), { click: `${S} section[aria-label="Operations"] li button[title]:not([aria-pressed])` }];
const wait = { wait: 900 };
const gzip = [example('gzip-config'), wait];
const paused = [...gzip, { click: `${S} [data-step="2"] button[title^="Set breakpoint"]` }, wait];

export default {
  tool: 'cyberchef',
  shots: [
    { name: 'start' },
    { name: 'example', steps: gzip },
    { name: 'input', steps: [input('hello from the bench'), wait] },
    { name: 'search', steps: [input('hello from the bench'), search('base64'), wait] },
    { name: 'recipe', steps: [input('hello from the bench'), ...add('To Base64'), ...add('To Hex'), search(''), wait] },
    { name: 'disabled', steps: [...gzip, { click: `${S} [data-step="3"] button[title^="Disable step"]` }, wait] },
    { name: 'paused', steps: paused },
    { name: 'stepped', steps: [...paused, { clickText: 'Step' }, wait] },
    { name: 'failed', steps: [input('this is not compressed'), ...add('To Hex'), ...add('Gunzip'), search(''), wait] },
    { name: 'magic', steps: [input('SGVsbG8gZnJvbSB0aGUgYmVuY2gsIHRoaXMgaXMgYSBkZW1vIHN0cmluZy4='), wait, { clickText: 'Magic' }, wait] },
    { name: 'magic-applied', steps: [input('SGVsbG8gZnJvbSB0aGUgYmVuY2gsIHRoaXMgaXMgYSBkZW1vIHN0cmluZy4='), wait, { clickText: 'Magic' }, { clickText: 'Apply' }, wait] },
    { name: 'open-file', steps: [{ upload: { selector: `${S} input[data-cyberchef-input-file]`, file: 'tests/fixtures/cyberchef/config.gz' } }, wait] },
    { name: 'file-baked', steps: [{ upload: { selector: `${S} input[data-cyberchef-input-file]`, file: 'tests/fixtures/cyberchef/config.gz' } }, ...add('Gunzip'), search(''), wait] },
    { name: 'hexdump', steps: [...gzip, { clickText: 'Hexdump' }, wait] },
    { name: 'charts', steps: [...gzip, { clickText: 'Presentation mode' }, { clickText: 'Charts' }, { clickText: 'Byte Frequency (256 Bins)' }, wait] },
    { name: 'indicators', steps: [example('indicators'), wait] },
    { name: 'presets', steps: [...gzip, { clickText: 'Presets' }, wait] },
    { name: 'import', steps: [{ clickText: 'Import CC' }, { type: { selector: `${S} textarea[aria-label="Recipe string or link"]`, text: "From_Base64('A-Za-z0-9+/=',true,false)Gunzip()Magic(3,false,false,'')" } }, wait] },
    { name: 'import-report', steps: [{ clickText: 'Import CC' }, { type: { selector: `${S} textarea[aria-label="Recipe string or link"]`, text: "From_Base64('A-Za-z0-9+/=',true,false)Gunzip()Render_Image('Raw')" } }, { click: `${S} [role="dialog"] button.bg-amber-400` }, wait] },
    { name: 'pipe', steps: [{ clickText: 'Pipe' }, wait] },
    { name: 'sample-stream', steps: [{ clickText: 'Pipe' }, { clickText: 'Start piping' }, { wait: 1600 }] },
    { name: 'narrow', width: 420, height: 900, steps: gzip },
  ],
};
