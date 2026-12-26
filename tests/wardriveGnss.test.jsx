import { describe, it, expect, vi } from 'vitest';
import React from 'react';
import { renderToString } from 'react-dom/server';
import GpsWardriverDeck from '../src/components/GpsWardriverDeck';
import UbxConfigDeck from '../src/components/UbxConfigDeck';
import {
  addTrackPoint, createGnssSplitter, createReceiver, decodeFrame, ingest, lampStatus, mergeAp, nmeaChecksum,
  parseGsv, satellites, skyXY, trackToGpx, trackToKml, withChecksum
} from '../src/utils/wardriveGnss';
import { buildUbxPacket } from '../src/utils/ubxProtocol';
import { parseNmeaSentence } from '../src/utils/nmeaParser';
import { sampleEpoch, sampleReceiver, SAMPLE_START_MS } from '../src/data/samples/wardriveSample';

vi.mock('leaflet', () => ({ default: {} }));
vi.mock('leaflet/dist/leaflet.css', () => ({}));

const lines = (...l) => l.map((text) => ({ kind: 'line', text }));
const GGA = withChecksum('GNGGA,120000.00,4852.5600,S,12323.5800,W,1,09,0.9,3.0,M,0.0,M,,');
const render = (props) => renderToString(<GpsWardriverDeck {...props} />).replace(/<!-- -->/g, '');

describe('stream splitter', () => {
  it('rejoins sentences and UBX frames split across chunks', () => {
    const splitter = createGnssSplitter();
    const frame = buildUbxPacket(0x05, 0x01, [0x06, 0x08]);
    const bytes = new Uint8Array([...new TextEncoder().encode(`${GGA}\r\n`), ...frame, ...new TextEncoder().encode('$GNR')]);
    const out = [];
    for (const b of bytes) out.push(...splitter.push(new Uint8Array([b])));
    expect(out.map((i) => i.kind)).toEqual(['line', 'ubx']);
    expect(out[0].text).toBe(GGA);
    expect(out[1]).toMatchObject({ name: 'ACK-ACK', ok: true, summary: 'accepted CFG-RATE' });
    expect(splitter.push('MC\n')).toEqual([{ kind: 'line', text: '$GNRMC' }]);
  });

  it('marks a damaged UBX frame and does not decode it', () => {
    const frame = buildUbxPacket(0x05, 0x01, [0x06, 0x08]);
    frame[frame.length - 1] ^= 0xFF;
    expect(decodeFrame(frame)).toMatchObject({ ok: false, data: null });
  });
});

describe('NMEA', () => {
  it('reports checksum status', () => {
    expect(nmeaChecksum(GGA)).toBe('ok');
    expect(nmeaChecksum(GGA.replace(/\*..$/, '*00'))).toBe('bad');
    expect(nmeaChecksum('$GNGGA,1')).toBe('none');
  });

  it('shows a corrupted sentence but never applies it', () => {
    const rx = ingest(createReceiver(), lines(GGA.replace(/\*..$/, '*00')), { now: 1 });
    expect(rx.counts).toMatchObject({ sentences: 1, bad: 1 });
    expect(rx.fix.valid).toBe(false);
    expect(rx.nmea[0].check).toBe('bad');
  });

  it('leaves missing values unknown', () => {
    const p = parseNmeaSentence('$GPGGA,120000,4852.56,S,12323.58,W,1,,,,M,,M,,');
    expect(p.hdop).toBeNull();
    expect(p.altitude).toBeNull();
  });

  it('reads GSV with and without a signal id', () => {
    expect(parseGsv('$GPGSV,1,1,02,05,71,042,46,13,54,298,').sats).toMatchObject([{ id: 'G05', snr: 46 }, { id: 'G13', snr: null }]);
    expect(parseGsv('$GAGSV,1,1,01,03,58,210,44,7').sats).toMatchObject([{ id: 'E03', az: 210 }]);
  });

  it('builds the sample sky with used flags per constellation', () => {
    const rx = sampleReceiver();
    const sats = satellites(rx);
    expect(sats).toHaveLength(16);
    expect(sats.filter((s) => s.used)).toHaveLength(11);
    expect(new Set(sats.map((s) => s.system))).toEqual(new Set(['GPS', 'GLONASS', 'Galileo', 'BeiDou']));
    expect(rx.fix).toMatchObject({ valid: true, mode: 3, hdop: 0.9 });
    expect(rx.fix.lat).toBeLessThan(-48);
    expect(rx.counts.bad).toBeGreaterThan(0);
    expect(rx.aps.every((a) => a.bssid.startsWith('02:00:5E') && a.lat < -48)).toBe(true);
    expect(sampleEpoch(3)).toEqual(sampleEpoch(3));
  });

  it('takes a fix from UBX NAV-PVT', () => {
    const p = new Uint8Array(92);
    const v = new DataView(p.buffer);
    p[20] = 3; p[21] = 1; p[23] = 12;
    v.setInt32(24, -1233930000, true);
    v.setInt32(28, -488760000, true);
    v.setUint32(40, 2500, true);
    const rx = ingest(createReceiver(), [decodeFrame(buildUbxPacket(0x01, 0x07, p))], { now: 5 });
    expect(rx.fix).toMatchObject({ valid: true, mode: 3, satsUsed: 12, accuracy: 2.5 });
    expect(rx.fix.lat).toBeCloseTo(-48.876);
  });
});

describe('wardrive log', () => {
  const ap = (rssi, lat) => ({ bssid: '02:00:00:00:00:01', ssid: 'x', rssi, lat, lon: lat === null ? null : 10, firstSeenTimestamp: rssi * -1 });

  it('keeps the position seen with the strongest signal and the first-seen time', () => {
    let m = mergeAp(undefined, ap(-70, 1));
    m = mergeAp(m, ap(-50, 2));
    m = mergeAp(m, ap(-80, 3));
    m = mergeAp(m, ap(-40, null));
    expect(m).toMatchObject({ lat: 2, rssi: -40, bestRssi: -50, firstSeenTimestamp: 70 });
  });

  it('stamps only a fresh live fix that passes the gate', () => {
    const heard = [{ kind: 'ap', ap: { bssid: '02:00:00:00:00:02', ssid: 'y', rssi: -60 } }];
    const fixed = ingest(createReceiver(), lines(GGA), { now: 1000 });
    expect(ingest(fixed, heard, { now: 2000 }).aps[0].lat).toBeCloseTo(-48.876);
    expect(ingest(fixed, heard, { now: 60000 }).aps[0].lat).toBeUndefined();
    expect(ingest(fixed, heard, { now: 2000, gate: { minSats: 12 } }).aps[0].lat).toBeUndefined();
    const fromFile = ingest(createReceiver(), lines(GGA), { now: 1000, fromFile: true });
    expect(ingest(fromFile, heard, { now: 2000 }).aps[0].lat).toBeUndefined();
  });

  it('holds poor fixes out of the track and counts them', () => {
    const rx = ingest(createReceiver(), lines(GGA), { now: 1, gate: { maxHdop: 0.5 } });
    expect(rx.track).toHaveLength(0);
    expect(rx.heldByGate).toBe(1);
  });

  it('thins the track and writes GPX and KML', () => {
    const p = { lat: -48.876, lon: -123.393, altitude: 3, time: SAMPLE_START_MS };
    const track = addTrackPoint(addTrackPoint([], p), { ...p, lat: -48.87601 });
    expect(track).toHaveLength(1);
    expect(trackToGpx(track)).toContain('<trkpt lat="-48.8760000" lon="-123.3930000"><ele>3</ele><time>2026-01-15T12:00:00.000Z</time></trkpt>');
    expect(trackToKml(track)).toContain('-123.3930000,-48.8760000,3');
  });
});

describe('status lamp', () => {
  const rx = ingest(createReceiver(), lines(GGA), { now: 1000 });
  it('follows the link: waiting, fix, lost, gone', () => {
    expect(lampStatus({ linked: false, rx: createReceiver(), now: 1 })).toEqual({ state: 'offline', label: 'NO RECEIVER' });
    expect(lampStatus({ linked: true, rx: createReceiver(), now: 1 }).label).toBe('WAITING FOR DATA');
    expect(lampStatus({ linked: true, rx, now: 1500 })).toEqual({ state: 'ready', label: 'FIX' });
    expect(lampStatus({ lost: true, linked: false, rx, now: 1500 })).toEqual({ state: 'offline', label: 'LINK LOST' });
    expect(lampStatus({ linked: false, rx, now: 90000 }).state).toBe('offline');
    expect(lampStatus({ sample: true, rx, now: 1 }).label).toBe('SAMPLE');
  });

  it('places the zenith in the middle and north up', () => {
    expect(skyXY(90, 0, 100).y).toBeCloseTo(0);
    expect(skyXY(0, 0, 100).y).toBeCloseTo(-100);
    expect(skyXY(0, 90, 100).x).toBeCloseTo(100);
  });
});

describe('receiver console', () => {
  it('opens empty, with no invented position', () => {
    const html = render();
    expect(html).toContain('data-empty-state');
    expect(html).toContain('No receiver data yet');
    expect(html).toContain('NO RECEIVER');
    expect(html).not.toContain('37.774929');
    expect(html).not.toContain('Simulated data');
  });

  it('labels sample mode, never "connected", and turns exports off', () => {
    const html = render({ initialSample: true });
    expect(html).toContain('Simulated data');
    expect(html).toContain('>SAMPLE<');
    expect(html).toContain('Exit sample');
    expect(html).toContain('16 satellites');
    expect(html).toContain('Example-Lighthouse');
    expect(html).toMatch(/disabled="" title="Sample receiver is on[^"]*"[^>]*>(?:(?!<\/button>).)*GPX/);
  });

  it('locks UBX commands without a port and in sample mode', () => {
    expect(renderToString(<UbxConfigDeck isConnected={false} />)).toContain('header CONNECT');
    const html = renderToString(<UbxConfigDeck isConnected sample frames={sampleReceiver(1).ubx} />);
    expect(html).toContain('nothing is sent to hardware');
    expect(html).toContain('MON-VER');
    expect(html).not.toContain('SAMPLE FW 0.00, HW undefined');
  });
});
