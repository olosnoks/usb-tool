// Sample device for the Improv provisioner. Invented: a made-up firmware and
// made-up network names, so every step of the wizard can be seen with no board.
import { IMPROV_CMD, IMPROV_TYPE, improvFrame, improvRpc, improvStrings, improvWifiSettings } from '../../utils/improvSerial';

export const SAMPLE_INFO = ['Sample Sensor Firmware', '1.4.0', 'ESP32-C3', 'sample-sensor'];
export const SAMPLE_URL = 'http://sample-sensor.local';
export const SAMPLE_NAMES = {
  deviceName: 'sample-sensor',
  hostname: 'sample-sensor',
  network: { flags: 2, online: false, interfaces: ['Wi-Fi'], urls: [] }
};
export const SAMPLE_NETWORKS = [
  { ssid: 'Example-Workshop', rssi: -48, secure: true },
  { ssid: 'Example-Office-2G', rssi: -61, secure: true },
  { ssid: 'Example-Guest', rssi: -67, secure: false },
  { ssid: 'Example-Lab-IoT', rssi: -74, secure: true },
  { ssid: 'Example-Far-Shed', rssi: -86, secure: true }
];

const result = (command, strings) => {
  const data = improvStrings(strings);
  return improvFrame(IMPROV_TYPE.RESULT, [command, data.length, ...data]);
};
const tx = (frame) => ({ dir: 'tx', frame });
const rx = (frame) => ({ dir: 'rx', frame });

export const sampleDetectFrames = () => [
  tx(improvRpc(IMPROV_CMD.GET_STATE)),
  rx(improvFrame(IMPROV_TYPE.STATE, [0x02])),
  tx(improvRpc(IMPROV_CMD.GET_INFO)),
  rx(result(IMPROV_CMD.GET_INFO, SAMPLE_INFO))
];

export const sampleScanFrames = () => [
  tx(improvRpc(IMPROV_CMD.SCAN)),
  ...SAMPLE_NETWORKS.map((n) => rx(result(IMPROV_CMD.SCAN, [n.ssid, String(n.rssi), n.secure ? 'YES' : 'NO']))),
  rx(result(IMPROV_CMD.SCAN, []))
];

// The password here is a placeholder; the log masks it like any other.
export const sampleProvisionFrames = (ssid) => [
  tx(improvWifiSettings(ssid, 'sample')),
  rx(improvFrame(IMPROV_TYPE.STATE, [0x03])),
  rx(improvFrame(IMPROV_TYPE.STATE, [0x04])),
  rx(result(IMPROV_CMD.WIFI_SETTINGS, [SAMPLE_URL]))
];
