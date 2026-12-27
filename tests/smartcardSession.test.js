import { describe, it, expect } from 'vitest';
import { parseAtr, parseTrace, parseTlv, decodeCommandApdu, parseHex, toHex, EXAMPLES } from '../src/utils/smartcardTools.js';
import {
  accountMask, annotateAtr, applicationList, chainMasks, exchangesFromTrace, exportScript, followUp,
  isSecretCommandText, makeExchange, maskCommand, maskedHex, pinGate, pinTries, redactText, spendsPinTry,
} from '../src/utils/smartcardSession.js';
import { SAMPLE_ATR, SAMPLE_SCRIPT, sampleReply } from '../src/data/samples/smartcardSample.js';

const VERIFY = '00 20 00 80 08 31 32 33 34 FF FF FF FF';
const PAN = '47 61 73 90 01 01 01 19';

describe('bug fixes', () => {
  it('reads an already decoded inverse-convention ATR (3F) as reported by readers', () => {
    const a = parseAtr('3F 65 25 00 52 09 6A 90 00');
    expect(a.convention).toBe('inverse');
    expect([a.T0, a.K]).toEqual([0x65, 5]);
    expect(a.ok).toBe(true);
  });
  it('decodes a raw inverse capture (TS read as 03)', () => {
    const a = parseAtr('03 59 5B FF 6A FD 56 F6 FF');
    expect(a.convention).toBe('inverse');
    expect(a.T0).toBe(0x65);
  });
  it('does not list T=15 as a protocol but still wants TCK', () => {
    const a = parseAtr('3B 80 80 1F 03 1C');
    expect(a.protocols).toEqual([0]);
    expect(a.tck.required).toBe(true);
  });
  it('parses compact hex in a trace and ignores trailing words', () => {
    const t = parseTrace('>> 00A4040000\n<< 9000 added later');
    expect(t.steps.map((s) => s.hex)).toEqual(['00 A4 04 00 00', '90 00']);
  });
  it('skips 00 padding inside a template', () => {
    const r = parseTlv('70 06 00 00 5F 30 01 01');
    expect(r.errors).toEqual([]);
    expect(r.nodes[0].children.map((c) => c.tag)).toEqual(['5F30']);
  });
  it('reads further interindustry CLA as logical channels 4 to 19', () => {
    expect(decodeCommandApdu('41 B0 00 00 00').classInfo.logicalChannel).toBe(5);
    expect(decodeCommandApdu('FF CA 00 00 00').classInfo.kind).toMatch(/pseudo-APDU/);
  });
});

describe('account numbers stay masked', () => {
  const shown = (hex) => maskedHex(parseHex(hex), accountMask(parseHex(hex)));
  it('masks PAN (keeping the last four) and track 2, also when truncated', () => {
    expect(shown(`5A 08 ${PAN}`)).toBe('5A 08 ** ** ** ** ** ** 01 19');
    expect(shown('57 0B 47 61 73 90 01 01 01 19 D2 51 2F')).toBe('57 0B ** ** ** ** ** ** ** ** ** ** **');
    expect(shown('70 15 5A 08 47 61 73 90')).toBe('70 15 5A 08 ** ** ** **');
  });
  it('catches a number split over a 61 xx chain', () => {
    const [a, b] = chainMasks([parseHex('70 0A 5A 08 47 61'), parseHex('73 90 01 01 01 19')]);
    expect(a.size).toBe(2);
    expect(b.size).toBe(4);
  });
  it('redacts pasted text and the export', () => {
    const r = redactText(`<< ${EXAMPLES.tlv} 90 00\nPAN 4761739001010119\n%B4761739001010119^A/B^2512`);
    expect(r.accounts).toBe(true);
    expect(r.text).not.toContain('47 61 73');
    expect(r.text).not.toContain('476173900101');
    const out = exportScript([makeExchange(1, '00 B2 01 0C 00', `${EXAMPLES.tlv} 90 00`)]);
    expect(out).not.toContain('47 61 73');
  });
  it('leaves ordinary data alone', () => {
    expect(redactText(`>> ${EXAMPLES.apdu}`)).toMatchObject({ accounts: false, secrets: false });
    // A reply or TLV data with 20 as its second byte is not a VERIFY; digit-only hex is not a card number.
    expect(redactText('6F 20 84 0B A0 00 00 03 08 00 00 10 90 00').secrets).toBe(false);
    expect(redactText('30190000000000000001')).toMatchObject({ accounts: false, secrets: false });
  });
  it('catches a split number in a trace with GET RESPONSE between the parts', () => {
    const r = redactText('<< 70 0A 5A 08 47 61 61 04\n>> 00 C0 00 00 04\n<< 73 90 01 19 90 00');
    expect(r.text).not.toContain('73 90');
  });
});

describe('PINs and keys', () => {
  it('recognises secret commands, also half typed', () => {
    expect(isSecretCommandText(VERIFY)).toBe(true);
    expect(isSecretCommandText('00 20 00 80 08 3')).toBe(true);
    expect(isSecretCommandText('00200080')).toBe(false);
    expect(isSecretCommandText('00 DA 00 D3 03 AA BB CC')).toBe(true);
    expect(isSecretCommandText(EXAMPLES.apdu)).toBe(false);
  });
  it('keeps no PIN bytes in history, masks display and leaves it out of the export', () => {
    const e = makeExchange(1, VERIFY, '63 C2');
    expect(e.bytes).toBeNull();
    expect(e.text).toBe('00 20 00 80 08 ** ** ** ** ** ** ** **');
    expect(JSON.stringify(e)).not.toContain('31 32 33 34');
    expect(exportScript([e])).not.toMatch(/31 32 33 34|>> 00 20/);
    expect(maskCommand(parseHex(VERIFY))).not.toContain('31');
    expect(redactText(`>> ${VERIFY}`).text).not.toContain('31 32');
  });
  it('shows the retry counter and blocks a send until it is known', () => {
    expect(spendsPinTry(parseHex(VERIFY))).toBe(true);
    expect(spendsPinTry(parseHex('00 20 00 80'))).toBe(false);
    const query = makeExchange(1, '00 20 00 80', '63 C3');
    expect(pinGate(pinTries([], 0x80)).allowed).toBe(false);
    expect(pinTries([query], 0x80)).toEqual({ kind: 'left', left: 3 });
    expect(pinGate(pinTries([query], 0x80)).allowed).toBe(true);
    const last = pinTries([makeExchange(1, VERIFY, '63 C1')], 0x80);
    expect(pinGate(last).allowed).toBe(false);
    expect(pinGate(last, true).allowed).toBe(true);
    expect(pinGate(pinTries([makeExchange(1, VERIFY, '69 83')], 0x80), true).allowed).toBe(false);
  });
  it('forgets the counter after a SELECT or an unanswered attempt', () => {
    const query = makeExchange(1, '00 20 00 80', '63 C3');
    expect(pinTries([query, makeExchange(2, EXAMPLES.apdu, '90 00')], 0x80).kind).toBe('unknown');
    expect(pinTries([query, makeExchange(2, VERIFY, null)], 0x80).kind).toBe('unknown');
  });
});

describe('console helpers', () => {
  it('offers the follow-up for 61 xx and 6C xx, never resending a PIN', () => {
    expect(followUp(null, makeExchange(1, EXAMPLES.apdu, '61 22').sw).hex).toBe('00 C0 00 00 22');
    const rb = parseHex('00 B0 00 00 00');
    expect(followUp(rb, makeExchange(1, rb, '6C 10').sw).hex).toBe('00 B0 00 00 10');
    expect(followUp(parseHex(VERIFY), makeExchange(1, VERIFY, '6C 08').sw)).toBeNull();
  });
  it('lists applications from the SELECTs in the history', () => {
    const { rows, selected } = applicationList(SAMPLE_SCRIPT.map((c, i) => makeExchange(i + 1, c, sampleReply(c))));
    expect(selected).toBe('piv');
    expect(rows.find((r) => r.id === 'piv').state).toBe('present');
    expect(rows.find((r) => r.id === 'visa').state).toBe('absent');
  });
  it('loads a trace and round-trips the export', () => {
    const found = exchangesFromTrace(EXAMPLES.trace);
    expect(found.atr).toMatch(/^3B 8F/);
    expect(found.exchanges).toHaveLength(4);
    const again = exchangesFromTrace(exportScript(found.exchanges, found.atr));
    expect(again.exchanges).toHaveLength(3); // the VERIFY is not exported
  });
  it('names every ATR byte', () => {
    const { bytes } = annotateAtr(SAMPLE_ATR);
    expect(bytes.map((b) => b.name).slice(0, 7)).toEqual(['TS', 'T0', 'TA1', 'TD1', 'TD2', 'TA3', 'TB3']);
    expect(bytes.at(-1).name).toBe('TCK');
    expect(bytes.find((b) => b.name === 'TA3').meaning).toMatch(/IFSC=254/);
    expect(bytes.find((b) => /Pre-issuing/.test(b.meaning))).toBeTruthy();
    expect(annotateAtr('00 11').bytes).toHaveLength(2);
  });
});

describe('sample card', () => {
  it('has a valid ATR, well-formed replies and no account data', () => {
    expect(parseAtr(SAMPLE_ATR).ok).toBe(true);
    for (const c of SAMPLE_SCRIPT) {
      const r = sampleReply(c);
      expect(toHex(parseHex(r))).toBe(r);
      expect(accountMask(parseHex(r)).size).toBe(0);
    }
  });
});
