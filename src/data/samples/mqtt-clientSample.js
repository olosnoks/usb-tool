/**
 * Made-up MQTT session for the "Load example" button: an invented home and lab hierarchy on a
 * broker under example.com. Static data; nothing here came from a broker.
 */

const enc = new TextEncoder();
const BASE = Date.UTC(2026, 0, 15, 14, 30, 0);

export const SAMPLE_CONNECTION = Object.freeze({
  url: 'wss://broker.example.com:8884/mqtt',
  clientId: 'example-desk',
  username: 'demo-user',
  password: '',
  keepAlive: '60',
  cleanSession: true,
  willOn: false,
  willTopic: '',
  willMessage: '',
  willQos: 0,
  willRetain: false,
});

export const SAMPLE_SUBSCRIPTIONS = Object.freeze([
  { filter: 'home/#', qos: 1, granted: 1, status: 'example' },
  { filter: 'lab/#', qos: 0, granted: 0, status: 'example' },
]);

// [seconds after the start, topic, payload, qos, retain, direction]
const ROWS = [
  [0, 'home/bridge/status', 'online', 1, true],
  [0, 'home/kitchen/light/state', '{"state":"OFF","brightness":0}', 1, true],
  [0, 'home/kitchen/climate', '{"temperature":20.6,"humidity":47,"battery":91}', 0, true],
  [1, 'home/livingroom/climate', '{"temperature":21.4,"humidity":44,"battery":78}', 0, true],
  [1, 'home/garage/door', 'closed', 1, true],
  [2, 'lab/psu/voltage', '12.02', 0, false],
  [2, 'lab/psu/current', '0.41', 0, false],
  [3, 'lab/printer/status', '{"job":"bracket.gcode","progress":12,"nozzle":{"actual":209.6,"target":210}}', 0, false],
  [30, 'home/kitchen/climate', '{"temperature":20.9,"humidity":47,"battery":91}', 0, false],
  [32, 'lab/psu/voltage', '12.01', 0, false],
  [32, 'lab/psu/current', '0.58', 0, false],
  [41, 'home/kitchen/light/set', '{"state":"ON","brightness":180}', 1, false, 'out'],
  [41, 'home/kitchen/light/state', '{"state":"ON","brightness":180}', 1, false],
  [60, 'home/kitchen/climate', '{"temperature":21.4,"humidity":48,"battery":91}', 0, false],
  [62, 'lab/psu/voltage', '11.98', 0, false],
  [62, 'lab/psu/current', '0.93', 0, false],
  [63, 'lab/printer/status', '{"job":"bracket.gcode","progress":19,"nozzle":{"actual":210.3,"target":210}}', 0, false],
  [90, 'home/kitchen/climate', '{"temperature":22.1,"humidity":51,"battery":91}', 0, false],
  [92, 'lab/psu/voltage', '11.99', 0, false],
  [92, 'lab/psu/current', '0.87', 0, false],
  [105, 'home/garage/door', 'open', 1, false],
  [120, 'home/kitchen/climate', '{"temperature":22.6,"humidity":54,"battery":90}', 0, false],
  [122, 'lab/psu/voltage', '12.00', 0, false],
  [122, 'lab/psu/current', '0.62', 0, false],
  [123, 'lab/printer/status', '{"job":"bracket.gcode","progress":27,"nozzle":{"actual":209.9,"target":210}}', 0, false],
  [150, 'home/kitchen/climate', '{"temperature":22.3,"humidity":52,"battery":90}', 0, false],
  [151, 'home/garage/door', 'closed', 1, false],
  [180, 'home/kitchen/climate', '{"temperature":21.9,"humidity":50,"battery":90}', 0, false],
];

export const SAMPLE_SELECTED_TOPIC = 'home/kitchen/climate';

export function sampleMessages() {
  return ROWS.map(([s, topic, text, qos, retain, direction = 'in'], i) => ({
    seq: i + 1,
    time: BASE + s * 1000,
    topic,
    payload: enc.encode(text),
    qos,
    retain,
    dup: false,
    direction,
  }));
}

export const SAMPLE_LOG = Object.freeze([
  { t: BASE, level: 'info', text: 'Example: subscribed to home/# (granted QoS 1)' },
  { t: BASE, level: 'info', text: 'Example: subscribed to lab/# (granted QoS 0)' },
]);
