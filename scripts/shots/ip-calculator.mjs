const win = '[data-window="ip-calculator"]';
const type = (label, text) => ({ type: { selector: `${win} [aria-label="${label}"]`, text } });
const tab = (label) => ({ click: `${win} [role="tab"]:nth-child(${{ Results: 1, Split: 2, VLSM: 3, Summarise: 4, Overlap: 5, Range: 6 }[label]})` });
const example = { clickText: 'Load example' };
const address = (text) => type('Address with prefix', text);
// Scroll the tool body so the element matching `selector` sits near its top.
const reveal = (selector) => ({ eval: `document.querySelector('${win} ${selector}').scrollIntoView({ block: 'center' })` });
const shot = (name, ...steps) => ({ name, steps: [...steps, { wait: 300 }] });

export default {
  tool: 'ip-calculator',
  shots: [
    shot('start'),
    shot('results', example),
    shot('bits', address('192.168.1.10/24'), { click: `${win} [title="End the prefix after bit 27 (/27)"]` }, reveal('[aria-label="Prefix length slider"]')),
    shot('forms', address('2001:db8:abcd:12::1/64'), reveal('table')),
    shot('ipv6', address('2001:db8:abcd:12::1/64')),
    shot('split', address('10.0.0.0/22'), tab('Split'), { clickText: 'Subnet count' }, type('Split value', '8')),
    shot('split-hosts', address('10.0.0.0/22'), tab('Split'), { clickText: 'Hosts per subnet' }, type('Split value', '50')),
    shot('vlsm', address('192.168.1.0/24'), tab('VLSM'), type('Host requirements', 'Office: 100\nServers: 50\nPrinters: 10')),
    shot('summarise', tab('Summarise'), example),
    shot('overlap', tab('Overlap'), example),
    shot('range', tab('Range'), example),
    shot('error', address('10.0.0.1/33')),
    { name: 'narrow', width: 420, height: 900, steps: [address('192.168.1.10/24'), { wait: 300 }] },
  ],
};
