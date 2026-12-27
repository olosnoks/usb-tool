const win = '[data-window="binary-decoder"]';
const click = (text) => [{ clickText: text }, { wait: 300 }];
const tab = (label) => ({ eval: `[...document.querySelectorAll('${win} [role="toolbar"] button')].find((b) => b.textContent.trim() === ${JSON.stringify(label)}).click()` });
const row = (path) => [{ click: `${win} tr[data-path="${path}"] td:nth-child(3)` }, { wait: 200 }];
const byte = (n) => [{ click: `${win} [data-byte="${n}"]` }, { wait: 200 }];
const select = (label, value) => ({
  eval: `(() => { const s = document.querySelector('${win} select[aria-label=${JSON.stringify(label)}]'); Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(s, ${JSON.stringify(value)}); s.dispatchEvent(new Event('change', { bubbles: true })); })()`,
});
const shot = (name, steps = [], height = 900) => ({ name, height, steps });

export default {
  tool: 'binary-decoder',
  shots: [
    shot('start'),
    shot('loaded', click('Protobuf')),
    shot('select-field', [...click('Protobuf'), ...row('r.2.0')]),
    shot('click-byte', [...click('Protobuf'), ...byte(27)]),
    shot('read-as', [...click('Protobuf'), ...row('r.2'), select('Interpret field 3 as', 'bytes'), { wait: 200 }]),
    shot('find', [...click('Protobuf'), { type: { selector: `${win} [aria-label="Find in fields"]`, text: 'degC' } }, { wait: 200 }]),
    shot('open-file', [{ upload: { selector: `${win} input[type="file"]`, file: 'tests/fixtures/binary-decoder/record.msgpack' } }, { wait: 500 }]),
    shot('cbor', click('CBOR')),
    shot('frames', [...click('COBS stream'), { click: `${win} tbody tr[tabindex="0"]:nth-child(2)` }, { wait: 300 }], 992),
    shot('encode-empty', [tab('Encode JSON')]),
    shot('encode', [tab('Encode JSON'), ...click('Sensor JSON')]),
    shot('framing', [tab('Framing'), ...click('COBS/R vector')]),
    shot('split', [tab('Framing'), { type: { selector: `${win} [aria-label="Framing input"]`, text: 'c0 01 db dc 02 c0 c0 03 04 c0' } }, select('Framing mode', 'slip'), select('Direction', 'decode'), { wait: 300 }]),
    { name: 'narrow', width: 420, height: 900, steps: [{ eval: `[...document.querySelectorAll('${win} button')].find((b) => b.textContent.trim() === 'Protobuf').click()` }, { wait: 500 }] },
  ],
};
