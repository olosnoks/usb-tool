/**
 * Sample mesh for the Meshtastic client: invented nodes, names, messages and readings, so
 * every panel can be explored without a radio. The positions are in the open South Pacific,
 * thousands of kilometres from land. Nothing here came from a device.
 */
import { applyFromRadio, beginSync } from '../../utils/meshtastic.js';
import { encodeMessage } from '../../utils/meshtastic/protobuf.js';
import { Position, Routing, Telemetry } from '../../utils/meshtastic/schema.js';
import { PORT_NUM, REGION_CODE, MODEM_PRESET, DEVICE_ROLE, HARDWARE_MODEL, ROUTING_ERROR } from '../../utils/meshtastic/enums.js';

export const SAMPLE_MY_NUM = 0x5a000001;
export const SAMPLE_CENTRE = { lat: -48.87, lon: -123.39 };

// [num, long, short, hardware, role, dLat, dLon, snr, age s, hops, battery, volts]
const NODES = [
  [SAMPLE_MY_NUM, 'Sample Base', 'BASE', 'HELTEC_V3', 'CLIENT', 0, 0, null, 5, null, 101, 4.97],
  [0x5a000002, 'Sample Ridge Relay', 'RDGE', 'RAK4631', 'ROUTER', 0.031, 0.022, 6.25, 45, 0, 88, 4.08],
  [0x5a000003, 'Sample Buoy', 'BUOY', 'TBEAM', 'CLIENT', -0.018, 0.047, -3.5, 210, 1, 64, 3.86],
  [0x5a000004, 'Sample Handheld', 'HAND', 'T_ECHO', 'CLIENT', 0.009, -0.035, 9.75, 130, 0, 41, 3.71],
  [0x5a000005, 'Sample Weather Post', 'WTHR', 'RAK4631', 'CLIENT_MUTE', -0.042, -0.019, -11.25, 1900, 2, 17, 3.52],
  [0x5a000006, 'Sample Deck Unit', 'DECK', 'T_DECK', 'CLIENT', 0.052, -0.048, -7, 5400, 3, 73, 3.95],
  [0x5a000007, 'Sample Silent Node', 'MUTE', 'HELTEC_V3', 'CLIENT', null, null, null, 93000, null, null, null],
];

const enc = (s) => new TextEncoder().encode(s);
const i7 = (deg) => Math.round(deg * 1e7);

/** The sample session, built through the same decode path a real device feeds. */
export function buildSampleSession(nowMs = Date.now()) {
  const { state } = beginSync(() => 0.5);
  const secs = Math.floor(nowMs / 1000);
  const feed = (fr, at = nowMs) => applyFromRadio(state, fr, at);

  feed({ my_info: { my_node_num: SAMPLE_MY_NUM } });
  feed({ metadata: { firmware_version: '2.0.0.sample', hw_model: HARDWARE_MODEL.HELTEC_V3 } });
  for (const [num, long, short, hw, role, dLat, dLon, snr, age, hops, battery, volts] of NODES) {
    feed({
      node_info: {
        num,
        user: { long_name: long, short_name: short, hw_model: HARDWARE_MODEL[hw], role: DEVICE_ROLE[role] },
        ...(dLat === null ? {} : { position: { latitude_i: i7(SAMPLE_CENTRE.lat + dLat), longitude_i: i7(SAMPLE_CENTRE.lon + dLon), altitude: 12, sats_in_view: 9 } }),
        ...(snr === null ? {} : { snr }),
        last_heard: secs - age,
        ...(hops === null ? {} : { hops_away: hops }),
        ...(battery === null ? {} : { device_metrics: { battery_level: battery, voltage: volts, channel_utilization: 4 + (num & 7), air_util_tx: (num & 7) * 0.3, uptime_seconds: 3600 * (num & 15) * 7 } }),
      },
    });
  }
  const channel = (index, role, name, pskBytes, extra = {}) => feed({
    channel: { index, role, settings: { name, psk: new Uint8Array(pskBytes), ...extra } },
  });
  channel(0, 1, '', 1, { module_settings: { position_precision: 32 } });
  channel(1, 2, 'SampleCrew', 32, { module_settings: { position_precision: 13 } });
  channel(2, 2, 'SampleBridge', 16, { uplink_enabled: true });
  channel(3, 0, '', 0);

  feed({ config: { device: { role: DEVICE_ROLE.CLIENT, serial_enabled: true, node_info_broadcast_secs: 10800 } } });
  feed({ config: { position: { position_broadcast_secs: 900, gps_enabled: true, gps_update_interval: 120 } } });
  feed({ config: { power: { is_power_saving: false, wait_bluetooth_secs: 60, ls_secs: 300 } } });
  feed({ config: { network: { wifi_enabled: false, wifi_ssid: 'sample-network', wifi_psk: 'not-a-real-password' } } });
  feed({ config: { display: { screen_on_secs: 60 } } });
  feed({ config: { lora: { use_preset: true, modem_preset: MODEM_PRESET.LONG_FAST, region: REGION_CODE.US, hop_limit: 3, tx_enabled: true, tx_power: 27 } } });
  feed({ config: { bluetooth: { enabled: true, mode: 1, fixed_pin: 0 } } });
  feed({ moduleConfig: { telemetry: { device_update_interval: 1800, device_telemetry_enabled: true } } });
  feed({ config_complete_id: state.wantConfigId });

  let id = 0x100;
  const packet = (agoS, from, portnum, payload, { to = 0xffffffff, channel: ch = 0, snr, hops = 0, request_id } = {}) => feed({
    packet: {
      from, to, channel: ch, id: ++id, rx_time: secs - agoS,
      ...(snr === undefined ? {} : { rx_snr: snr, rx_rssi: Math.round(-95 + snr * 2) }),
      hop_start: 3, hop_limit: 3 - hops,
      decoded: { portnum, payload, ...(request_id ? { request_id } : {}) },
    },
  }, nowMs - agoS * 1000);
  const text = (agoS, from, body, opts) => { packet(agoS, from, PORT_NUM.TEXT_MESSAGE_APP, enc(body), opts); return id; };

  text(1500, 0x5a000002, 'Sample relay is up on the ridge. Radio check?', { snr: 6, hops: 0 });
  const sent = text(1440, SAMPLE_MY_NUM, 'Base here, hearing you fine.');
  packet(1436, 0x5a000002, PORT_NUM.ROUTING_APP, encodeMessage(Routing, { error_reason: ROUTING_ERROR.NONE }), { to: SAMPLE_MY_NUM, snr: 6.25, request_id: sent });
  text(900, 0x5a000003, 'Buoy reporting: sample water temp 11 C.', { snr: -3.5, hops: 1 });
  text(620, 0x5a000004, 'Heading back in about an hour.', { snr: 9.5 });
  text(540, 0x5a000004, 'Crew channel: meet at the sample dock.', { channel: 1, snr: 9.75 });
  text(300, 0x5a000004, 'Can you bring the spare antenna?', { to: SAMPLE_MY_NUM, snr: 9.75 });
  const dm = text(260, SAMPLE_MY_NUM, 'Yes, it is in the case.', { to: 0x5a000004 });
  packet(255, 0x5a000004, PORT_NUM.ROUTING_APP, encodeMessage(Routing, { error_reason: ROUTING_ERROR.NONE }), { to: SAMPLE_MY_NUM, snr: 9.75, request_id: dm });
  const lost = text(200, SAMPLE_MY_NUM, 'Deck unit, do you copy?', { to: 0x5a000006 });
  packet(150, SAMPLE_MY_NUM, PORT_NUM.ROUTING_APP, encodeMessage(Routing, { error_reason: ROUTING_ERROR.MAX_RETRANSMIT }), { to: SAMPLE_MY_NUM, request_id: lost });

  const fix = (dLat, dLon) => encodeMessage(Position, { latitude_i: i7(SAMPLE_CENTRE.lat + dLat), longitude_i: i7(SAMPLE_CENTRE.lon + dLon), altitude: 3 });
  packet(210, 0x5a000003, PORT_NUM.POSITION_APP, fix(-0.018, 0.047), { snr: -3.5, hops: 1 });
  packet(130, 0x5a000004, PORT_NUM.POSITION_APP, fix(0.009, -0.035), { snr: 9.75 });
  packet(45, 0x5a000002, PORT_NUM.TELEMETRY_APP, encodeMessage(Telemetry, { time: secs - 45, device_metrics: { battery_level: 88, voltage: 4.08, channel_utilization: 7.5, air_util_tx: 1.2, uptime_seconds: 431000 } }), { snr: 6.25 });
  feed({ packet: { from: 0x5a000005, to: 0xffffffff, id: ++id, rx_time: secs - 1900, rx_snr: -11.25, rx_rssi: -118, hop_start: 3, hop_limit: 1, encrypted: new Uint8Array(24) } }, nowMs - 1900000);

  // Arrival order for the log views.
  state.packets.sort((a, b) => a.time - b.time).forEach((p, i) => { p.n = i + 1; });
  state.messages.forEach((m) => { m.unread = m.direction === 'in' && (m.channel === 1 || m.direct); });
  state.logs.unshift(
    { time: nowMs - 1600000, text: 'INFO  | Sample console line: LoRa radio started', kind: 'console' },
    { time: nowMs - 1590000, text: 'INFO  | Sample console line: node database loaded, 7 entries', kind: 'console' },
  );
  return state;
}
