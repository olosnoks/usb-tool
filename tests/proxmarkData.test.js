import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import {
  parseHex, describeCard, decodeCardSelect, parseTuning, parseLogIdentity, parseDumpFile, classicSectors,
  decodeAccessBits, accessGroupOf, diffDumps, dumpReport, ndefFromDump, decodeNdef
} from '../src/components/tools/proxmark/proxmarkData';
import { SAMPLE_CARD, SAMPLE_RESPONSE, sampleDumpA, sampleDumpB, sampleTagDump } from '../src/data/samples/proxmarkSample';
import { ProxmarkDevice, PORT_LOST_REASON } from '../src/devices/proxmark';
import { COMMAND_TREE } from '../src/ui/components/proxmark/commandSchema';
import { packResponseFrame } from '../src/protocols/pm3';

const fixture = (name) => new Uint8Array(readFileSync(`tests/fixtures/proxmark/${name}`));
const trailer = (hex) => parseHex(`000000000000 ${hex} 000000000000`);

describe('proxmark card identity', () => {
  it('explains UID, ATQA, SAK and guesses the type', () => {
    const d = describeCard(SAMPLE_CARD);
    expect(d.uid).toBe('00 11 22 33');
    expect(d.atqa).toBe('00 04');
    expect(d.sak).toBe('08');
    expect(d.type).toContain('Classic 1K');
    expect(describeCard({ uid: [4, 1, 2, 3, 4, 5, 6], atqa: [0x44, 0], sak: 0 }).uidNote).toContain('NXP');
  });
  it('decodes a select reply, a no-card reply, and refuses other shapes', () => {
    const reply = { ng: false, arg0: 2, payload: SAMPLE_RESPONSE.payload };
    expect(decodeCardSelect(reply)).toMatchObject({ found: true, uid: [0, 0x11, 0x22, 0x33], sak: 8, atqa: [4, 0] });
    expect(decodeCardSelect({ ng: false, arg0: 0, payload: new Uint8Array(0) })).toEqual({ found: false });
    expect(decodeCardSelect({ ng: false, arg0: 1, payload: new Uint8Array(3) })).toBeNull();
    expect(decodeCardSelect({ ng: true, arg0: 0, payload: new Uint8Array(20) })).toBeNull();
  });
  it('sends the CONNECT flag for the reader action, not a timeout', () => {
    const reader = COMMAND_TREE[0].subsystems[0].actions.find((a) => a.id === 'reader');
    expect(reader.formatPayload({})).toEqual({ arg0: 1 });
  });
  it('reads tuning voltages and identity from client text', () => {
    const text = new TextDecoder().decode(fixture('hw-tune.log'));
    expect(parseTuning(text)).toEqual({ lf: 31.5, hf: 22.75 });
    expect(parseTuning('[+]  125.00 kHz ........... 45.89 V\n[+]  13.56 MHz............ 27.42 V')).toEqual({ lf: 45.89, hf: 27.42 });
    expect(parseTuning('nothing here')).toEqual({ lf: undefined, hf: undefined });
    expect(parseLogIdentity(text)).toEqual(SAMPLE_CARD);
  });
});

describe('proxmark dumps and access bits', () => {
  it('reads bin, eml and json', () => {
    expect(parseDumpFile('a.bin', fixture('card-before.bin')).label).toBe('MIFARE Classic 1K');
    const eml = parseDumpFile('b.eml', fixture('card-after.eml'));
    const json = parseDumpFile('c.json', fixture('card.json'));
    expect(Array.from(json.bytes)).toEqual(Array.from(eml.bytes));
    expect(json.card).toEqual(SAMPLE_CARD);
  });
  it('reports where bad input breaks', () => {
    expect(() => parseDumpFile('x.eml', new TextEncoder().encode('00112233\nzz'))).toThrow('Line 2');
    expect(() => parseDumpFile('x.json', new TextEncoder().encode('{"blocks":{"1":"00112233"}}'))).toThrow('block 0');
    expect(() => parseDumpFile('x.bin', new Uint8Array(1003))).toThrow('cut off');
    expect(() => parseDumpFile('x.bin', new Uint8Array(0))).toThrow('no data');
    expect(() => parseHex('00 0g')).toThrow('character 5');
  });
  it('decodes transport and other access conditions, and flags bad bits', () => {
    const t = decodeAccessBits(trailer('FF078069'));
    expect(t.valid).toBe(true);
    expect(t.groups.map((g) => g.code)).toEqual(['000', '000', '000', '001']);
    expect(t.groups[3]).toMatchObject({ writeA: 'A', readAccess: 'A', writeAccess: 'A', readB: 'A', writeB: 'A' });
    expect(decodeAccessBits(trailer('78778869')).groups.map((g) => g.code)).toEqual(['100', '100', '100', '011']);
    expect(decodeAccessBits(trailer('8F078769')).groups[0].valid).toBeUndefined();
    expect(decodeAccessBits(trailer('8F078769')).groups[0]).toMatchObject({ code: '010', write: 'never' });
    expect(decodeAccessBits(trailer('00000000')).valid).toBe(false);
    expect(accessGroupOf(7, 16)).toBe(1);
    expect(accessGroupOf(15, 16)).toBe(3);
    const big = parseDumpFile('k.bin', new Uint8Array(4096));
    expect(classicSectors(big)).toHaveLength(40);
  });
  it('diffs two dumps byte by byte and reports the sample', () => {
    const a = parseDumpFile('a.bin', sampleDumpA());
    const diff = diffDumps(a, parseDumpFile('b.bin', sampleDumpB()));
    expect(diff.rows.map((r) => r.block)).toEqual([5, 6, 9]);
    expect(diff.changedBytes).toBeGreaterThan(3);
    expect(diffDumps(a, a).rows).toEqual([]);
    expect(dumpReport(a)).toContain('Sector 15');
  });
  it('the sample holds no key: every key byte is zero', () => {
    for (const bytes of [sampleDumpA(), sampleDumpB()]) {
      for (let block = 3; block < 64; block += 4) {
        const t = bytes.slice(block * 16, block * 16 + 16);
        expect([...t.slice(0, 6), ...t.slice(10)].every((b) => b === 0)).toBe(true);
        expect(decodeAccessBits(t).valid).toBe(true);
      }
    }
  });
});

describe('proxmark NDEF', () => {
  it('decodes the sample tag records', () => {
    const records = decodeNdef(ndefFromDump(parseDumpFile('t.bin', sampleTagDump())));
    expect(records.map((r) => r.value)).toEqual(['Sample text!', 'https://example.com']);
  });
  it('names the byte where a record is cut off', () => {
    expect(() => decodeNdef(parseHex('D1 01 20 55 04'))).toThrow(/payload runs past the end at byte 4/);
    expect(ndefFromDump(parseDumpFile('z.bin', new Uint8Array(1024)))).toBeNull();
  });
});

describe('proxmark unplug', () => {
  it('goes to disconnected when the port stream ends', async () => {
    let stream;
    const readable = new ReadableStream({ start(c) { stream = c; } });
    const version = packResponseFrame({ cmd: 0x0107, payload: new TextEncoder().encode('RDV4 commit: b4a8e21') });
    const writable = new WritableStream({ write() { setTimeout(() => stream.enqueue(version), 0); } });
    const port = {
      readable: null, writable: null,
      open: async () => { port.readable = readable; port.writable = writable; },
      close: async () => { port.readable = null; port.writable = null; }
    };
    const device = new ProxmarkDevice();
    await device.connect(port);
    const reason = new Promise((resolve) => device.on('disconnected', (e) => resolve(e.reason)));
    stream.close();
    expect(await reason).toBe(PORT_LOST_REASON);
    expect(device.state).toBe('disconnected');
  });
});
