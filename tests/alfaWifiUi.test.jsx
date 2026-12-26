import { describe, it, expect, vi } from 'vitest';
vi.mock('leaflet', () => ({ default: {} }));
import React from 'react';
import { renderToString } from 'react-dom/server';
import AlfaWifiWorkbench from '../src/components/workbenches/AlfaWifiWorkbench';
import { parse80211Frame } from '../src/utils/wifiParser';
import {
  alfaLamp, isSameUsbDevice, sortNetworks, nextSort, matchesFilters, apDescriptorFields, transmittedByAp,
  appendSignal, decodeElement, buildNetworkCsv, occupancy, SIGNAL_POINTS
} from '../src/utils/alfaView';
import { buildSurveyExport, parseSurveyExport } from '../src/utils/alfaSurvey';
import { createSampleSurvey, sampleBeacon, SAMPLE_NETWORKS } from '../src/data/samples/alfa-wifiSample';

const render = (props) => renderToString(<AlfaWifiWorkbench {...props} />).replace(/<!-- -->/g, '');

describe('Wi-Fi Monitor layout', () => {
  it('opens with an empty state, no adapter and no invented data', () => {
    const html = render();
    expect(html).toContain('data-empty-state');
    expect(html).toContain('No networks surveyed');
    expect(html).toContain('data-state="offline"');
    expect(html).toContain('Connect via WebUSB');
    expect(html).toContain('Sample device');
    expect(html).not.toContain('Simulated data');
    expect(html).not.toContain('00:C0:CA');
    expect(html).not.toContain('Example-');
  });

  it('sample mode is labelled, never "connected", and fills the table, charts and detail pane', () => {
    const html = render({ initialSample: true });
    expect(html).toContain('Simulated data');
    expect(html).toContain('>SAMPLE<');
    expect(html).not.toContain('Adapter ready');
    expect(html).not.toContain('Connect via WebUSB');
    for (const n of SAMPLE_NETWORKS.filter((x) => x.ssid)) expect(html).toContain(n.ssid);
    expect(html).toContain('2.4 GHz channel occupancy');
    expect(html).toContain('Signal strength over time');
    expect(html).toContain('Beacon elements');
    expect(html).toContain('RSN (WPA2/WPA3)');
  });

  it('the lamp goes offline when the adapter is unplugged', () => {
    expect(alfaLamp({ lost: true }).state).toBe('offline');
    expect(alfaLamp({}).state).toBe('offline');
    expect(alfaLamp({ sample: true, connected: true, monitoring: true }).label).toBe('SAMPLE');
    expect(alfaLamp({ connected: true, monitoring: true }).state).toBe('busy');
    expect(alfaLamp({ connected: true }).state).toBe('ready');
    const usb = {};
    expect(isSameUsbDevice({ device: usb }, usb)).toBe(true);
    expect(isSameUsbDevice({ device: usb }, {})).toBe(false);
    expect(isSameUsbDevice({ vendorId: 1, productId: 2 }, { vendorId: 1, productId: 2 })).toBe(true);
    expect(isSameUsbDevice(null, usb)).toBe(false);
  });
});

describe('sample survey', () => {
  it('is deterministic, generic and decoded by the real parser', () => {
    const a = createSampleSurvey();
    const strip = (s) => JSON.stringify([s.devices, s.clients, s.channelStats]);
    expect(strip(createSampleSurvey())).toBe(strip(a));
    for (const [mac, d] of Object.entries(a.devices)) {
      expect(mac.startsWith('02:')).toBe(true);
      expect(d.ssid === '<Hidden SSID>' || d.ssid.startsWith('Example-')).toBe(true);
    }
    expect(Object.values(a.devices).map((d) => d.security)).toEqual(
      expect.arrayContaining(['Open', 'WEP', 'WPA', 'WPA2', 'WPA3', 'WPA2/WPA3 Mixed'])
    );
  });
});

describe('correctness', () => {
  const beacon = parse80211Frame(sampleBeacon(SAMPLE_NETWORKS[0]));

  it('keeps the elements of a beacon and takes a 5 GHz channel from HT operation', () => {
    expect(beacon.elements.length).toBeGreaterThan(5);
    expect(beacon.beaconInterval).toBe(100);
    expect(parse80211Frame(sampleBeacon(SAMPLE_NETWORKS.find((n) => n.channel === 149))).channel).toBe(149);
  });

  it('frames without security elements do not overwrite what the beacon advertised', () => {
    const fromBeacon = apDescriptorFields(null, beacon);
    expect(fromBeacon).toMatchObject({ security: 'WPA2', beaconCount: 1 });
    const afterAuth = apDescriptorFields(fromBeacon, { type: 'Auth', security: 'Open' });
    expect(afterAuth).toMatchObject({ security: 'WPA2', beaconCount: 1 });
    expect(afterAuth.elements).toBe(fromBeacon.elements);
    expect(apDescriptorFields(null, { type: 'Data' }).security).toBeNull();
  });

  it('only the AP\'s own frames give the AP signal', () => {
    expect(transmittedByAp({ bssid: 'A', sourceMac: 'A' })).toBe(true);
    expect(transmittedByAp({ bssid: 'A', sourceMac: 'B' })).toBe(false);
  });

  it('records signal at most once a second, strongest kept, bounded', () => {
    let s = appendSignal([], 1000, -70);
    s = appendSignal(s, 1500, -60);
    s = appendSignal(s, 1600, -80);
    expect(s).toEqual([[1000, -60]]);
    for (let i = 1; i <= SIGNAL_POINTS + 5; i += 1) s = appendSignal(s, 1000 + i * 1000, -50);
    expect(s).toHaveLength(SIGNAL_POINTS);
    expect(appendSignal(s, 1e9, null)).toBe(s);
  });
});

describe('table, charts, elements and export', () => {
  const list = Object.values(createSampleSurvey().devices);

  it('sorts and filters', () => {
    expect(sortNetworks(list, 'channel-asc')[0].channel).toBe(1);
    expect(sortNetworks(list, 'rssi-desc')[0].rssi).toBe(Math.max(...list.map((d) => d.rssi)));
    expect(nextSort('rssi-desc', 'rssi')).toBe('rssi-asc');
    expect(nextSort('rssi-desc', 'ssid')).toBe('ssid-asc');
    expect(list.filter((d) => matchesFilters(d, { band: '5' })).every((d) => d.channel > 14)).toBe(true);
    expect(list.filter((d) => matchesFilters(d, { security: 'open' })).map((d) => d.ssid)).toEqual(['Example-Guest']);
    expect(list.filter((d) => matchesFilters(d, { security: 'wpa2' })).map((d) => d.security)).not.toContain('WPA3');
  });

  it('draws the strongest AP of a band last', () => {
    const aps = occupancy(createSampleSurvey().devices, '5');
    expect(aps).toHaveLength(3);
    expect(aps[0].rssi).toBeLessThanOrEqual(aps[2].rssi);
  });

  it('decodes elements and survives truncated ones', () => {
    expect(decodeElement({ id: 0, data: '' }).value).toBe('Hidden (empty)');
    expect(decodeElement({ id: 11, data: '0900600000' }).value).toBe('9 stations, channel 38% busy');
    expect(decodeElement({ id: 48, data: '0100' }).value).toBe('Truncated');
    expect(decodeElement({ id: 48, data: '0100000fac040100000fac040100000fac08c000' }).value).toBe('group CCMP-128, pairwise CCMP-128, AKM SAE, MFP required');
    expect(() => decodeElement({ id: 61, data: '' })).not.toThrow();
    expect(() => decodeElement(null)).not.toThrow();
  });

  it('writes a CSV that neutralises formulas', () => {
    const csv = buildNetworkCsv([{ bssid: '02:00:00:00:00:01', ssid: '=1+1,"x"', channel: 6, rssi: -40 }]);
    expect(csv.split('\r\n')[1]).toBe(`02:00:00:00:00:01`.replace(/.*/, '"\'=1+1,""x""",$&') + ',,6,2437,2.4,,-40,,,,,,,');
  });

  it('round-trips beacon elements and signal history through JSON, marks samples and drops bad shapes', () => {
    const s = createSampleSurvey();
    const back = parseSurveyExport(JSON.stringify(buildSurveyExport(s.devices, s.clients, { sample: true })));
    expect(back.sample).toBe(true);
    const [mac, ap] = Object.entries(s.devices)[0];
    expect(back.devices[mac].elements).toEqual(ap.elements);
    expect(back.devices[mac].signalSeries).toEqual(ap.signalSeries);
    expect(parseSurveyExport(buildSurveyExport(s.devices, {})).sample).toBe(false);
    const bad = parseSurveyExport({ schemaVersion: 1, accessPoints: { '02:00:00:00:00:01': { ssid: { a: 1 }, signalSeries: 'x', elements: [1] } } });
    expect(bad.devices['02:00:00:00:00:01']).toMatchObject({ signalSeries: [], elements: [] });
    expect(bad.devices['02:00:00:00:00:01'].ssid).toBeUndefined();
  });
});
