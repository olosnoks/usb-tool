const win = '[data-window="packet-analyzer"]';
// An Ethernet/IPv4/UDP DNS query for www.example.com (documentation addresses).
const DUMP = `0000  02 00 5e 10 00 01 02 00 5e 10 00 42 08 00 45 00
0010  00 3d 00 01 40 00 40 11 b6 6f c0 00 02 0a c0 00
0020  02 35 c0 08 00 35 00 29 b1 d2 be ef 01 00 00 01
0030  00 00 00 00 00 00 03 77 77 77 07 65 78 61 6d 70
0040  6c 65 03 63 6f 6d 00 00 01 00 01`;
const sample = [{ clickText: 'Load sample capture' }, { wait: 400 }];
const paste = [{ type: { selector: `${win} [aria-label="Paste bytes"]`, text: DUMP } }];
// The dissect view is dense: a slightly taller window shows the whole inspector.
const shot = (name, ...steps) => ({ name, height: 900, steps: steps.flat() });
const filter = (text) => ({ type: { selector: `${win} [aria-label="Display filter"]`, text } });
const row = (text) => ({ eval: `[...document.querySelectorAll('${win} [aria-label="Frame list"] tbody tr')].find((r) => r.innerText.includes(${JSON.stringify(text)})).click()` });

export default {
  tool: 'packet-analyzer',
  shots: [
    shot('start'),
    shot('paste', paste),
    shot('decoded', paste, { clickText: 'Decode bytes' }, { wait: 300 }),
    shot('open', { upload: { selector: `${win} input[aria-label="Open capture"]`, file: 'tests/fixtures/packet-analyzer/wlan-example.pcap' } }, { wait: 500 }),
    shot('sample', sample),
    shot('field', sample, { clickText: 'SSID: Example-Lab' }, { wait: 300 }),
    shot('checksum', sample, row('ICMP'), { clickText: 'Checksum / CRC' }, { wait: 300 }),
    shot('template', sample, row('unit 17, Read holding registers, response'), { clickText: 'Struct template' }, { type: { selector: `${win} [aria-label="Struct template"]`, text: 'u8 unit; u8 function; u8 bytecount; u16be temperature; u16be pressure; u16be status; u16le crc' } }, { wait: 300 }),
    shot('filter', sample, filter('eapol'), { wait: 300 }, row('#2')),
    shot('networks', sample, { clickText: 'Networks' }, { wait: 300 }),
    shot('stream', { clickText: 'Byte stream' }, { clickText: 'Load sample bytes' }, { wait: 300 }),
    shot('framer', { clickText: 'Framer' }, { clickText: 'Load sample stream' }, { wait: 300 }, { clickText: 'SLIP (0xC0)' }, { wait: 300 }, { eval: `[...document.querySelectorAll('${win} [aria-label="Framed packets"] tbody tr')].find((r) => r.innerText.includes('45 00')).click()` }, { wait: 300 }),
    shot('kismet', { clickText: 'Kismet' }, { clickText: 'Load sample survey' }, { wait: 300 }),
    shot('kismet-setup', { clickText: 'Kismet' }, { clickText: 'Adapter setup' }, { wait: 300 }),
    { name: 'narrow', width: 420, height: 900, steps: [{ eval: `[...document.querySelectorAll('${win} button')].find((b) => b.textContent.includes('Load sample capture')).click()` }, { wait: 500 }, { eval: `document.querySelector('${win} [aria-label="Frame list"]').scrollIntoView({ block: 'start' })` }, { wait: 200 }] },
  ],
};
