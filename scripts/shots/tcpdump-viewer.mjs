const w = '[data-window="tcpdump-viewer"]';
const file = (name) => ({ upload: { selector: `${w} input[aria-label="Capture file"]`, file: `tests/fixtures/tcpdump-viewer/${name}` } });
const example = [{ clickText: 'Load example capture' }, { wait: 500 }];
const filter = (text) => ({ type: { selector: `${w} input[aria-label="Display filter"]`, text } });
const packet = (n) => ({ click: `${w} tr[data-packet="${n}"] td` });
const field = (label) => ({ eval: `[...document.querySelectorAll('${w} [role="tree"] button')].find((b) => b.textContent.startsWith(${JSON.stringify(label)})).click()` });

export default {
  tool: 'tcpdump-viewer',
  shots: [
    { name: 'empty' },
    { name: 'example', height: 940, steps: example },
    { name: 'detail', height: 940, steps: [...example, packet(14), field('SNI:'), { wait: 300 }] },
    { name: 'filter', height: 940, steps: [...example, filter('dns host 192.0.2.23'), { wait: 300 }] },
    { name: 'problems', height: 940, steps: [...example, { clickText: 'TCP problems' }, { wait: 300 }] },
    { name: 'apply', height: 940, steps: [...example, packet(27), field('Destination port:'), { clickText: 'Apply as filter' }, { wait: 300 }] },
    { name: 'filter-error', height: 940, steps: [...example, filter('tcp port https'), { wait: 300 }] },
    { name: 'statistics', height: 940, steps: [...example, { clickText: 'Statistics' }, { wait: 300 }] },
    { name: 'conversations', height: 940, steps: [...example, { clickText: 'Statistics' }, { eval: `[...document.querySelectorAll('${w} h3')].find((h) => h.textContent.includes('conversations')).scrollIntoView()` }, { wait: 300 }] },
    { name: 'open-file', height: 940, steps: [file('web-session.pcap'), { wait: 500 }] },
    { name: 'bad-file', steps: [file('not-a-capture.pcap'), { wait: 500 }] },
    { name: 'narrow', width: 420, height: 900, steps: [{ eval: `[...document.querySelectorAll('${w} button')].find((b) => b.textContent.trim() === 'Load example capture').click()` }, { wait: 800 }] },
  ],
};
