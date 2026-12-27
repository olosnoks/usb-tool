// Key presses are dispatched to the focused test area exactly as typing would deliver
// them; the VIA views use the tool's own labelled sample device.
const W = '[data-window="keyboard-tester"]';
const AREA = `${W} [data-testid="key-test-area"]`;
const press = (list) => ({
  eval: `(() => { const a = document.querySelector('${AREA}');
    for (const [type, code, key] of ${JSON.stringify(list)}) a.dispatchEvent(new KeyboardEvent(type, { code, key, bubbles: true, cancelable: true })); })()`,
});
const tap = (code, key) => [['keydown', code, key], ['keyup', code, key]];
const hold = (code, key) => [['keydown', code, key]];
const sample = { clickText: 'Sample device' };
const view = (name) => ({ clickText: name });
const key = (at) => ({ click: `${W} [data-matrix="${at}"]` });
const bottom = (selector) => ({ eval: `document.querySelector('${W} ${selector}').scrollIntoView({ block: 'end' })` });

export default {
  tool: 'keyboard-tester',
  shots: [
    { name: 'start' },
    { name: 'listening', steps: [
      { clickText: 'Start test' },
      press([...tap('Escape', 'Escape'), ...tap('Digit1', '1'), ...tap('Digit2', '2'), ...tap('Digit3', '3'),
        ...hold('KeyA', 'a'), ...hold('KeyS', 's'), ...hold('KeyD', 'd'), ...hold('KeyF', 'f'), ...hold('KeyJ', 'j'), ...hold('KeyK', 'k'), ...hold('KeyL', 'l')]),
      { wait: 200 },
    ] },
    { name: 'layout', steps: [{ clickText: '60%' }, { clickText: 'ISO' }] },
    { name: 'chatter', steps: [sample] },
    { name: 'log', steps: [sample, bottom('[data-testid="untested-keys"]')] },
    { name: 'definition', steps: [
      view('Keymap'),
      { upload: { selector: `${W} [data-testid="via-definition-file"]`, file: 'tests/fixtures/keyboard-tester/macropad-definition.json' } },
      { clickText: 'Paste a VIA definition JSON instead' },
      { wait: 200 },
    ] },
    { name: 'keymap', steps: [sample, view('Keymap')] },
    { name: 'layer', steps: [sample, view('Keymap'), { click: `${W} button[aria-label="Layer 1"]` }, key('1,2')] },
    { name: 'pick', steps: [sample, view('Keymap'), key('2,0'), { clickText: 'Modifiers' }, { click: `${W} [data-picker] button[title^="KC_LCTL"]` }, bottom('[data-picker]')] },
    { name: 'confirm', steps: [sample, view('Keymap'), key('2,0'), { click: `${W} [data-picker] button[title^="KC_ESC"]` }, { clickText: 'Write to keyboard...' }, bottom('[data-picker]')] },
    { name: 'matrix', steps: [sample, view('Matrix')] },
    { name: 'narrow', width: 420, height: 860, steps: [sample] },
  ],
};
