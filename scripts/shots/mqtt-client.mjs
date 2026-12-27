const win = '[data-window="mqtt-client"]';
const example = [{ clickText: 'Load example' }, { wait: 500 }];
const topic = (t) => ({ click: `${win} [data-topic="${t}"]` });
const set = (selector, value) => ({ type: { selector: `${win} ${selector}`, text: value } });
const shot = (name, ...steps) => ({ name, height: 900, steps: steps.flat() });

export default {
  tool: 'mqtt-client',
  shots: [
    shot('start'),
    shot('settings', { clickText: 'Settings' }, set('[aria-label="Broker URL"]', 'wss://broker.example.com:8884/mqtt'), set('[aria-label="User name"]', 'demo-user'), set('[aria-label="Profile name"]', 'workshop'), { wait: 200 }),
    shot('subscribe', set('[aria-label="Topic filter"]', 'home/#'), { clickText: 'Subscribe' }, set('[aria-label="Topic filter"]', 'lab/#'), { clickText: 'Subscribe' }, { wait: 200 }),
    shot('example', example),
    shot('tree', example, { click: `${win} [aria-label="Collapse lab"]` }, topic('home'), { wait: 200 }),
    shot('value', example, topic('lab/printer/status'), { wait: 200 }),
    shot('chart', example, topic('lab/psu/current'), { wait: 200 }),
    shot('publish', example, topic('home/garage/door'), { clickText: 'Use in publish' }, set('[aria-label="Publish topic"]', 'home/kitchen/light/set'), { wait: 200 }),
    shot('log', example, { clickText: 'Message log' }, { click: `${win} [title="Taller panel"]` }, { wait: 200 }),
    shot('filter', example, set('[aria-label="Filter messages"]', 'psu'), { clickText: 'Message log' }, { wait: 200 }),
    shot('guide', { clickText: 'Guide' }, { wait: 200 }),
    { name: 'narrow', width: 420, height: 900, steps: [...example, { eval: `document.querySelector('${win} [aria-label="Topic tree"]').scrollIntoView({ block: 'start' })` }, { wait: 300 }] },
  ],
};
