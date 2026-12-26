const win = '[data-window="mayhem"]';
const q = `document.querySelector('${win} [data-product-shell]')`;
// Click a button by its exact text, without scrolling rules of clickText.
const btn = (text) => ({ eval: `[...document.querySelectorAll('${win} button')].find((b) => b.textContent.trim() === ${JSON.stringify(text)}).click()` });
const sample = btn('Sample receiver');
const set = (label, value) => ({ eval: `(() => { const s = document.querySelector('${win} [aria-label="${label}"], ${win} [title="${label}"]'); const p = s.tagName === 'SELECT' ? HTMLSelectElement : HTMLInputElement; Object.getOwnPropertyDescriptor(p.prototype, 'value').set.call(s, '${value}'); s.dispatchEvent(new Event(s.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true })); })()` });
const tune = (mhz) => [set('Frequency in MHz', mhz), btn('TUNE')];
const upload = { upload: { selector: `${win} [data-testid="freqman-import"]`, file: 'tests/fixtures/mayhem/FREQMAN.TXT' } };
const imported = [btn('FREQMAN'), upload, { wait: 300 }];
const settle = { wait: 700 };
const top = { eval: `${q} && [...${q}.querySelectorAll('.overflow-auto, .overflow-y-auto')].forEach((e) => { e.scrollTop = 0; })` };
// The flasher asks GitHub for the release list when it opens; keep the shots offline.
const offline = { eval: `window.fetch = () => Promise.reject(new Error('offline while taking screenshots'))` };

export default {
  tool: 'mayhem',
  shots: [
    { name: 'start', steps: [] },
    { name: 'sample', steps: [sample, settle] },
    { name: 'tune-entry', steps: [sample, ...tune('162.400'), btn('NFM'), settle] },
    { name: 'tune-digit', steps: [sample, { eval: `document.querySelector('${win} [data-place="6"]').focus()` }, settle] },
    { name: 'span-gain', steps: [sample, set('HackRF sample rate = visible bandwidth', '8000000'), set('LNA gain', '32'), settle] },
    { name: 'mode-bandwidth', steps: [sample, btn('NFM'), set('Channel bandwidth', '25000'), settle] },
    { name: 'bookmark', steps: [...imported, btn('Built-in Receiver'), sample, ...tune('434.300'), btn('NFM'), btn('Bookmark this channel'), settle] },
    { name: 'adsb-tune', steps: [sample, set('Quick presets', '1090000000'), settle] },
    { name: 'map', steps: [sample, btn('Tactical Map (ADS-B)'), settle] },
    { name: 'scanner', steps: [...imported, btn('Built-in Receiver'), sample, btn('Scanner'), set('Band', 'UHF Ham & LMR (400-470)'), settle, top] },
    { name: 'scanner-custom', steps: [...imported, btn('Built-in Receiver'), sample, btn('Scanner'), set('Start MHz', '433'), set('End MHz', '435'), set('Threshold', '-65'), settle, top] },
    { name: 'scanner-tuned', steps: [...imported, btn('Built-in Receiver'), sample, btn('Scanner'), set('Start MHz', '433'), set('End MHz', '435'), settle, btn('Tune & Listen'), settle] },
    { name: 'freqman', steps: [btn('FREQMAN')] },
    { name: 'freqman-import', steps: imported },
    { name: 'freqman-add', steps: [btn('FREQMAN'), set('New frequency in MHz', '446.00625'), set('New label', 'Handheld ch 1'), btn('Add'), settle] },
    { name: 'freqman-search', steps: [...imported, set('Search bookmarks', '433'), settle] },
    { name: 'device', steps: [btn('Screen & Console'), settle] },
    { name: 'console', steps: [sample, btn('Screen & Console'), set('Command', 'freq 868300000'), btn('SEND'), btn('amp 1'), settle] },
    { name: 'mayhem-mobile', steps: [btn('Mayhem Mobile SDR'), { wait: 2500 }] },
    { name: 'flasher', steps: [offline, btn('SPI Flasher & Unbrick'), { wait: 800 }] },
    { name: 'narrow', width: 420, steps: [sample, settle] }
  ]
};
