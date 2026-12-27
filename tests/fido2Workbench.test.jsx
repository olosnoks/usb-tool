import { describe, it, expect, vi } from 'vitest';
import React from 'react';
import { renderToString } from 'react-dom/server';
import Fido2Workbench from '../src/components/tools/Fido2Workbench';
import WebAuthnLab from '../src/components/tools/fido2/WebAuthnLab';
import { buildKeyReport } from '../src/components/tools/fido2/fido2Report';
import { Fido2Device, buildPackets, watchUnplug, aaguidName, CTAPHID } from '../src/utils/fido2Driver';
import { derToRawSignature, verifyCeremony } from '../src/utils/webauthnLab';
import { SAMPLE_CTAP, SAMPLE_INFO, SAMPLE_RETRIES } from '../src/data/samples/fido2Sample';

describe('FIDO2 workbench', () => {
  it('first open shows an empty state, an offline lamp and no sample data', () => {
    const html = renderToString(<Fido2Workbench />);
    expect(html).toContain('data-empty-state');
    expect(html).toContain('data-state="offline"');
    expect(html).toContain('KEY-MGR');
    expect(html).not.toContain('Simulated data');
    expect(html).not.toContain(SAMPLE_INFO.aaguid);
  });

  it('sample mode is labelled, reads SAMPLE and disables hardware actions', () => {
    const html = renderToString(<Fido2Workbench initialSample />);
    expect(html).toContain('Simulated data');
    expect(html).toContain('SAMPLE');
    expect(html).not.toContain('Key connected');
    expect(html).toContain(SAMPLE_INFO.aaguid);
    expect(html).toContain('Disabled while the sample device is shown');
    expect(renderToString(<WebAuthnLab sample />)).toContain('Decoded attestation');
  });

  it('a report from the sample says so', () => {
    const r = buildKeyReport({ ctap: SAMPLE_CTAP, info: SAMPLE_INFO, retries: SAMPLE_RETRIES, sample: true, when: new Date(0) });
    expect(r.source).toMatch(/SAMPLE DATA/);
    expect(r.readAt).toBe('1970-01-01T00:00:00.000Z');
  });

  it('unplugging the watched key is reported, other devices are not', () => {
    const listeners = new Set();
    const hid = { addEventListener: (_, f) => listeners.add(f), removeEventListener: (_, f) => listeners.delete(f) };
    const device = {};
    const gone = vi.fn();
    const stop = watchUnplug(hid, device, gone);
    listeners.forEach((f) => f({ device: {} }));
    expect(gone).not.toHaveBeenCalled();
    listeners.forEach((f) => f({ device }));
    expect(gone).toHaveBeenCalledTimes(1);
    stop();
    expect(listeners.size).toBe(0);
  });

  it('bundled AAGUID names work without any fetch', () => {
    expect(aaguidName('CB69481E-8FF7-4039-93EC-0A2729A154A8')).toBe('YubiKey 5 Series');
  });
});

// A key that answers each CBOR command with the next queued reply.
function scripted(replies) {
  const sent = [];
  let queue = [];
  return {
    sent,
    async write(p) {
      sent.push(p);
      const next = replies.shift();
      if (next) queue = buildPackets(1, p[4] === (CTAPHID.CBOR | 0x80) ? CTAPHID.CBOR : p[4], Uint8Array.from(next));
    },
    read: () => (queue.length ? Promise.resolve(queue.shift()) : new Promise(() => {}))
  };
}
const device = (t) => { const d = new Fido2Device(t); d.cid = 1; return d; };

describe('PIN retries and touch to identify', () => {
  it('reads the retry counters without sending a PIN', async () => {
    // status 0, {3: 8} then status 0, {5: 3}
    const t = scripted([[0x00, 0xa1, 0x03, 0x08], [0x00, 0xa1, 0x05, 0x03]]);
    const r = await device(t).getRetries({ options: { clientPin: true, uv: true }, versions: ['FIDO_2_1'], pinUvAuthProtocols: [2] });
    expect(r).toMatchObject({ pinRetries: 8, uvRetries: 3 });
    expect(Array.from(t.sent[0].subarray(7, 13))).toEqual([0x06, 0xa2, 0x01, 2, 0x02, 1]);
  });

  it('asks nothing when no PIN is set', async () => {
    const t = scripted([]);
    expect(await device(t).getRetries({ options: { clientPin: false }, versions: [] })).toMatchObject({ pinRetries: null, uvRetries: null });
    expect(t.sent).toHaveLength(0);
  });

  it('select resolves on touch, reports a refusal, and cancels on timeout', async () => {
    expect(await device(scripted([[0x00]])).select()).toBe(true);
    await expect(device(scripted([[0x27]])).select()).rejects.toThrow(/operation denied/);
    const silent = scripted([]);
    await expect(device(silent).select({ timeout: 50 })).rejects.toThrow(/did not answer/);
    expect(silent.sent.at(-1)[4]).toBe(CTAPHID.CANCEL | 0x80);
  });
});

// --- relying-party checks, with a real P-256 signature ------------------------
const rawToDer = (raw) => {
  const int = (b) => { let v = Array.from(b); while (v.length > 1 && v[0] === 0 && !(v[1] & 0x80)) v.shift(); if (v[0] & 0x80) v = [0, ...v]; return [2, v.length, ...v]; };
  const body = [...int(raw.subarray(0, 32)), ...int(raw.subarray(32))];
  return Uint8Array.from([0x30, body.length, ...body]);
};
const b64url = (b) => Buffer.from(b).toString('base64url');
const hex = (b) => Buffer.from(b).toString('hex');

describe('assertion verification', () => {
  it('passes a genuine signature and fails a tampered one', async () => {
    const { subtle } = globalThis.crypto;
    const keys = await subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
    const pub = new Uint8Array(await subtle.exportKey('raw', keys.publicKey));
    const challenge = new Uint8Array(32).fill(7);
    const rpHash = new Uint8Array(await subtle.digest('SHA-256', new TextEncoder().encode('h.example')));
    const authData = Uint8Array.from([...rpHash, 0x01, 0, 0, 0, 5]);
    const clientDataJSON = new TextEncoder().encode(JSON.stringify({ type: 'webauthn.get', challenge: b64url(challenge), origin: 'https://h.example' }));
    const clientHash = new Uint8Array(await subtle.digest('SHA-256', clientDataJSON));
    const raw = new Uint8Array(await subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, keys.privateKey, Uint8Array.from([...authData, ...clientHash])));
    const signature = rawToDer(raw);
    expect(Array.from(derToRawSignature(signature))).toEqual(Array.from(raw));
    const registered = { id: 'abc', attestation: { authData: { attestedCredential: { publicKey: { alg: -7, x: hex(pub.subarray(1, 33)), y: hex(pub.subarray(33)) } } } } };
    const args = { ceremony: 'get', response: { clientDataJSON, authenticatorData: authData, signature }, challenge, rpId: 'h.example', origin: 'https://h.example', registered, credentialId: 'abc', previousSignCount: 4, subtle };
    const ok = Object.fromEntries((await verifyCeremony(args)).map((c) => [c.id, c.ok]));
    expect(ok).toEqual({ type: true, challenge: true, origin: true, rpIdHash: true, up: true, signature: true, counter: true });
    const bad = await verifyCeremony({ ...args, rpId: 'evil.example', previousSignCount: 9, response: { ...args.response, authenticatorData: Uint8Array.from([...rpHash, 0x01, 0, 0, 0, 6]) } });
    const by = Object.fromEntries(bad.map((c) => [c.id, c.ok]));
    expect(by).toMatchObject({ rpIdHash: false, signature: false, counter: false });
  });
});
