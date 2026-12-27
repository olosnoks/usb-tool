const tab = (id) => ({ click: `[data-window="at-modem"] [data-testid="at-tab-${id}"]` });
const load = { clickText: 'Load sample' };

export default {
  tool: 'at-modem',
  shots: [
    { name: 'start', steps: [{ wait: 300 }] },
    { name: 'sample', steps: [load, { wait: 300 }] },
    { name: 'signal', steps: [load, tab('signal'), { wait: 300 }] },
    { name: 'network', steps: [load, tab('network'), { wait: 300 }] },
    { name: 'apn', steps: [load, tab('apn'), { clickText: 'internet.example' }, { wait: 300 }] },
    { name: 'sms', steps: [load, tab('sms'), { wait: 300 }] },
    { name: 'sms-send', steps: [load, tab('sms'), { type: { selector: '[data-window="at-modem"] input[placeholder="+15550100"]', text: '+15550100' } }, { type: { selector: '[data-window="at-modem"] textarea', text: 'Sample message: please reply with STATUS.' } }, { eval: "document.querySelector('[data-window=\"at-modem\"] textarea').closest('section').scrollIntoView({block:'end'})" }, { wait: 300 }] },
    { name: 'gnss', steps: [load, tab('gnss'), { wait: 300 }] },
    { name: 'commands', steps: [load, tab('commands'), { wait: 300 }] },
    { name: 'commands-list', steps: [load, tab('commands'), { eval: "document.querySelector('[data-window=\"at-modem\"] textarea').closest('section').scrollIntoView({block:'end'})" }, { wait: 300 }] },
    { name: 'report', steps: [load, { clickText: 'IDs in report' }, { wait: 300 }] },
    { name: 'narrow', width: 420, height: 900, steps: [load, { wait: 300 }] },
  ],
};
