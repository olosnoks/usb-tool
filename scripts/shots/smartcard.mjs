const win = '[data-window="smartcard"]';
const sample = [{ clickText: 'Load sample card' }, { wait: 400 }];
const tab = (name) => ({ eval: `[...document.querySelectorAll('${win} [role="tab"]')].find((b) => b.textContent === '${name}').click()` });
const click = (text) => [{ clickText: text }, { wait: 250 }];
const type = (label, text) => [{ type: { selector: `${win} [aria-label="${label}"]`, text } }, { wait: 250 }];
const app = (name) => [{ eval: `document.querySelector('${win} button[title^="${name}"]').click()` }, { wait: 250 }];
// Scroll the left pane so that the named part of the console is in view.
const see = (selector) => [{ eval: `document.querySelector('${win} ${selector}').scrollIntoView({ block: 'nearest' })` }, { wait: 200 }];
const shot = (name, ...steps) => ({ name, steps: steps.flat() });

export default {
  tool: 'smartcard',
  shots: [
    shot('start'),
    shot('sample', sample),
    shot('atr-paste', click('Example T=0')),
    shot('atr-byte', sample, { eval: `[...document.querySelectorAll('${win} [aria-label="ATR bytes"] button')].find((b) => b.textContent.endsWith('TA3')).click()` }, { wait: 200 }),
    shot('app-select', sample, tab('APDU console'), app('OpenPGP'), see('[aria-label="Command APDU hex"]')),
    shot('app-reply', sample, tab('APDU console'), app('OpenPGP'), click('Send'), see('[data-testid="sc-sw"]')),
    shot('follow-up', sample, tab('APDU console'), app('PIV'), click('Send'), see('[data-testid="sc-sw"]')),
    shot('follow-up-done', sample, tab('APDU console'), app('PIV'), click('Send'), click('Get response (31 bytes)'), click('Send'), see('[aria-label="Response APDU hex"]'), { eval: `document.querySelector('${win} [data-testid="sc-sw"]').scrollIntoView({ block: 'start' })` }, { wait: 200 }),
    shot('record', tab('APDU console'), type('Command APDU hex', '00 A4 04 00 06 D2 76 00 01 24 01 00'), type('Response APDU hex', '6A 82'), click('Record'), see('[data-testid="sc-sw"]')),
    shot('pin-unknown', tab('APDU console'), type('Command APDU hex', '00 20 00 80 08 31 32 33 34 35 36 FF FF'), see('[data-testid="sc-pin-guard"]')),
    shot('pin-query', tab('APDU console'), type('Command APDU hex', '00 20 00 80 08 31 32 33 34 35 36 FF FF'), click('Query tries'), type('Response APDU hex', '63 C3'), click('Record'), see('[data-testid="sc-sw"]')),
    shot('pin-send', sample, tab('APDU console'), type('Command APDU hex', '00 20 00 80 08 31 32 33 34 35 36 FF FF'), see('[data-testid="sc-pin-guard"]')),
    shot('trace', tab('Trace'), click('Example trace')),
    shot('trace-loaded', tab('Trace'), click('Example trace'), click('Load into history')),
    shot('tlv', tab('TLV'), click('Example record')),
    { name: 'narrow', width: 420, height: 900, steps: [{ eval: `[...document.querySelectorAll('${win} button')].find((b) => b.textContent.includes('Load sample card')).click()` }, { wait: 500 }] },
  ],
};
