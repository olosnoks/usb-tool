// Made-up example tokens for the JWT Inspector. Every HS token is signed with an
// obviously fake demo secret. The ES256 token was signed once with a throwaway
// key whose private half was discarded; only the public JWKS is kept here.
// Hosts are under example.com.

import { bytesToB64url, signJwt } from '../../utils/jwt.js';

export const DEMO_SECRET = 'demo-only-fake-secret-never-use-in-production';

const ES256_TOKEN = 'eyJ0eXAiOiJKV1QiLCJraWQiOiJkZW1vLWVjLTIwMjYiLCJhbGciOiJFUzI1NiJ9.eyJpc3MiOiJodHRwczovL2xvZ2luLmV4YW1wbGUuY29tIiwic3ViIjoiZGVtby11c2VyLTQyIiwiYXVkIjoiaHR0cHM6Ly9hcGkuZXhhbXBsZS5jb20iLCJpYXQiOjE3NjcyMjU2MDAsIm5iZiI6MTc2NzIyNTYwMCwiZXhwIjoxNzY3MjI5MjAwLCJqdGkiOiJkZW1vLTAwMDEiLCJzY29wZSI6InJlYWQ6cmVwb3J0cyJ9.rxshBdaAlHEDcls23-f1UP4Pphu3N4XHhinSB2qgX845fvnOw8Mwf050L2yMTq36Hykom3iN4Z3ZhLhwQZKzHg';

const DEMO_JWKS = {
  keys: [
    { kty: 'EC', crv: 'P-256', x: 'e5ZeIzK2Y11zro6vBE27soiBtEGN1AS2wHN-XbX_Njo', y: 'URFACCxZrWE__K1JvssauDlxlEBvAefAn5bMDShlV7I', kid: 'demo-old-2025', use: 'sig', alg: 'ES256' },
    { kty: 'EC', crv: 'P-256', x: 'cbYTfoKDEOWNO_G9LG5t0Dudqohy5cfesSX8z9xpO8I', y: '2c2wt21uPTsBXGCRy4HZZI-ks4rXzVClkUr-4KldU_Q', kid: 'demo-ec-2026', use: 'sig', alg: 'ES256' },
  ],
};

const claims = (nowSec) => ({
  iss: 'https://login.example.com', sub: 'demo-user-42', aud: 'https://api.example.com',
  iat: nowSec - 600, nbf: nowSec - 600, exp: nowSec + 3000, name: 'Demo User', scope: 'read:reports',
});

const hs = (payload, header = { typ: 'JWT' }) => signJwt({ alg: 'HS256', header, payload, key: DEMO_SECRET });
const text64 = (s) => bytesToB64url(new TextEncoder().encode(s));
const filler = (n, seed) => bytesToB64url(Uint8Array.from({ length: n }, (_, i) => (i * 37 + seed) & 0xff));

/** id, button label and builder of each example: build(nowSec) -> { token, key }. */
export const EXAMPLES = [
  { id: 'valid', label: 'Valid HS256', build: async (now) => ({ token: await hs(claims(now)), key: DEMO_SECRET }) },
  { id: 'expired', label: 'Expired ES256', build: async () => ({ token: ES256_TOKEN, key: JSON.stringify(DEMO_JWKS, null, 2) }) },
  {
    id: 'tampered',
    label: 'Tampered',
    build: async (now) => {
      const [h, , sig] = (await hs(claims(now))).split('.');
      return { token: `${h}.${text64(JSON.stringify({ ...claims(now), sub: 'demo-admin', scope: 'admin' }))}.${sig}`, key: DEMO_SECRET };
    },
  },
  {
    id: 'unsigned',
    label: 'Unsigned',
    build: async (now) => ({
      token: `${text64('{"alg":"nOnE","typ":"JWT"}')}.${text64(JSON.stringify({ sub: 'demo-user-42', role: 'admin', password: 'fake-password', iat: now }))}.`,
      key: '',
    }),
  },
  {
    id: 'nested',
    label: 'Nested',
    build: async (now) => {
      const inner = await hs(claims(now));
      // A nested JWT signs the inner token text itself, so it is built by hand.
      const input = `${text64('{"alg":"HS256","cty":"JWT"}')}.${text64(inner)}`;
      const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(DEMO_SECRET), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
      const sig = new Uint8Array(await crypto.subtle.sign('HMAC', k, new TextEncoder().encode(input)));
      return { token: `${input}.${bytesToB64url(sig)}`, key: DEMO_SECRET };
    },
  },
  {
    id: 'jwe',
    label: 'Encrypted (JWE)',
    build: async () => ({
      // The shape of a JWE with filler bytes: there is nothing to decrypt.
      token: [text64('{"alg":"RSA-OAEP-256","enc":"A256GCM","kid":"demo-enc-2026"}'), filler(256, 7), filler(12, 3), filler(96, 11), filler(16, 5)].join('.'),
      key: '',
    }),
  },
];
