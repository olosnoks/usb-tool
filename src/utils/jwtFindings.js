// JWT Inspector: plain-language findings, claim meanings and the validity
// timeline. Pure functions over an already decoded token. Nothing here guesses
// or tests keys: only what is in the token and the length of a supplied secret
// are looked at.

import { headerWarnings, isSupportedAlg, keyKind, secretToBytes } from './jwt.js';

export const CLAIM_INFO = {
  iss: 'Issuer: who created and signed the token',
  sub: 'Subject: the user or thing the token is about',
  aud: 'Audience: who is meant to accept it',
  exp: 'Expires: reject at or after this time',
  nbf: 'Not before: reject until this time',
  iat: 'Issued at: when it was created',
  jti: 'JWT ID: unique value, used to stop replays',
  auth_time: 'When the user signed in (OpenID Connect)',
  nonce: 'Ties an ID token to one sign-in request',
  azp: 'Authorised party: the client it was issued to',
  scope: 'OAuth scopes granted',
  scp: 'OAuth scopes granted',
  roles: 'Roles (not a registered claim)',
  client_id: 'OAuth client the token was issued to',
  sid: 'Session ID at the issuer',
  name: 'Display name',
  email: 'E-mail address',
};

export const HEADER_INFO = {
  alg: 'Signature (or key) algorithm, chosen by whoever made the token',
  typ: 'Media type of the whole token',
  cty: 'Content type: "JWT" means a token is nested inside',
  kid: 'Key ID: which key to use',
  jku: 'URL of a key set, chosen by the token (fetched only if you press Fetch)',
  x5u: 'URL of a certificate (never fetched by this tool)',
  jwk: 'Public key embedded in the token (not trusted here)',
  x5c: 'Certificate chain embedded in the token (not trusted here)',
  x5t: 'Certificate SHA-1 thumbprint',
  crit: 'Extensions the verifier must understand',
  enc: 'Content encryption algorithm (JWE)',
  zip: 'Compression applied before encryption (JWE)',
};

export const TIME_CLAIMS = ['iat', 'nbf', 'exp', 'auth_time'];

const isDate = (v) => typeof v === 'number' && Number.isFinite(v) && Math.abs(v) < 8.64e12;

/** NumericDate -> "2026-01-01 00:00:00 UTC", or '' when it is not one. */
export function formatDate(sec) {
  if (!isDate(sec)) return '';
  return new Date(sec * 1000).toISOString().replace('T', ' ').replace(/\.\d+Z$/, ' UTC');
}

/** "90 seconds", "1.5 hours", "400 days". */
export function roughDuration(sec) {
  const s = Math.abs(sec);
  const unit = s < 120 ? [1, 'second'] : s < 7200 ? [60, 'minute'] : s < 172800 ? [3600, 'hour'] : [86400, 'day'];
  const n = Math.round((s / unit[0]) * 10) / 10;
  return `${n} ${unit[1]}${n === 1 ? '' : 's'}`;
}

/**
 * The text of "evaluate at": blank means now; otherwise epoch seconds,
 * milliseconds or an ISO 8601 date. Returns { sec } or { error }.
 */
export function parseAt(text, nowSec) {
  const t = String(text || '').trim();
  if (!t) return { sec: nowSec };
  if (/^\d+$/.test(t)) return { sec: t.length >= 12 ? Math.floor(Number(t) / 1000) : Number(t) };
  const ms = Date.parse(t);
  if (Number.isNaN(ms)) return { sec: nowSec, error: 'Not a date: use epoch seconds or ISO 8601, e.g. 2026-01-01T00:30:00Z. Using the current time.' };
  return { sec: Math.floor(ms / 1000) };
}

/** Where iat / nbf / exp and "now" sit on one bar (percentages), plus the lamp. */
export function timeline(payload, nowSec, leeway = 0) {
  const slack = Math.max(0, Number(leeway) || 0);
  const marks = ['iat', 'nbf', 'exp'].filter((c) => isDate(payload?.[c])).map((claim) => ({ claim, t: payload[claim] }));
  const exp = isDate(payload?.exp) ? payload.exp : null;
  const nbf = isDate(payload?.nbf) ? payload.nbf : null;
  let state = 'valid';
  if (exp !== null && nowSec - slack >= exp) state = 'expired';
  else if (nbf !== null && nowSec + slack < nbf) state = 'early';
  else if (exp === null) state = 'open';
  if (!marks.length) return { state, marks: [], now: null, window: null };
  const times = [...marks.map((m) => m.t), nowSec];
  const lo = Math.min(...times); const hi = Math.max(...times);
  const pad = Math.max(1, (hi - lo) * 0.06);
  const at = (t) => Math.round(((t - (lo - pad)) / (hi - lo + 2 * pad)) * 1000) / 10;
  const from = nbf ?? (isDate(payload?.iat) ? payload.iat : null);
  return {
    state,
    marks: marks.map((m) => ({ ...m, at: at(m.t) })),
    now: at(nowSec),
    window: { from: from === null ? 0 : at(from), to: exp === null ? 100 : at(exp) },
  };
}

const ORDER = { high: 0, medium: 1, info: 2 };
const SENSITIVE = /pass(word|wd)?$|secret|private_?key|api_?key|^ssn$|social_security|credit_?card|card_?number|^cvv$|^pin$/i;
const HMAC_BYTES = { HS256: 32, HS384: 48, HS512: 64 };

/**
 * Risky settings in a decoded token, worst first: [{ severity, title, detail }].
 * options: { nowSec, key, secretEncoding }.
 */
export function findings(decoded, { nowSec = Math.floor(Date.now() / 1000), key = '', secretEncoding = 'text' } = {}) {
  if (!decoded) return [];
  const { header, payload, nested, signature } = decoded;
  const out = [];
  const add = (severity, title, detail) => out.push({ severity, title, detail });
  const alg = header?.alg;
  const unsigned = typeof alg === 'string' && alg.toLowerCase() === 'none';

  if (unsigned) add('high', 'Unsigned token (alg none)', 'There is no signature, so anyone can change the claims. A server must reject it.');
  else if (alg === undefined) add('high', 'No alg in the header', 'A verifier cannot know how the token was signed. Reject it.');
  else if (!isSupportedAlg(alg)) add('medium', 'Unrecognised algorithm', 'This tool cannot verify it. A server should accept only the algorithms it expects.');
  if (!unsigned && !signature) add('high', 'Signature is missing', 'The third segment is empty although the header names an algorithm.');
  for (const w of headerWarnings(header || {})) add(/casing variant/.test(w) ? 'high' : 'medium', 'Risky header field', w);

  if (/^HS/.test(alg) && isSupportedAlg(alg)) {
    const kind = keyKind(key);
    if (kind === 'public' || (kind === 'private' && /BEGIN|"kty"/.test(key))) {
      add('high', 'Algorithm confusion risk', `The token is ${alg} (shared secret) but the key supplied is public/private key material. A server that lets the token choose HS with its public key accepts forged tokens. Pin the algorithm.`);
    } else {
      add('info', 'Symmetric signature', 'Everyone who can verify this token can also create one. Keep the secret on trusted servers only.');
      if (kind === 'text') {
        try {
          const n = secretToBytes(key, secretEncoding).length;
          if (n < HMAC_BYTES[alg]) add('medium', 'Secret is shorter than the hash', `${n} bytes supplied; RFC 7518 requires at least ${HMAC_BYTES[alg]} bytes for ${alg}.`);
        } catch { /* the verify step reports a malformed secret */ }
      }
    }
  } else if (isSupportedAlg(alg)) {
    add('info', 'Pin the algorithm on the server', `${alg} is verified with a public key. The server must refuse HS* for that key, or the public key can be abused as an HMAC secret (algorithm confusion).`);
  }

  if (nested) {
    add('info', 'Nested JWT', 'The payload is another token. Verify this signature, then open the inner token and check it too.');
  } else if (payload) {
    for (const c of ['exp', 'nbf', 'iat']) {
      if (!(c in payload)) continue;
      if (typeof payload[c] !== 'number') add('medium', `${c} is not a number`, 'Time claims must be seconds since 1970 as a JSON number. Verifiers may ignore or reject it.');
      else if (payload[c] > 1e11) add('medium', `${c} looks like milliseconds`, 'Time claims are in seconds. Read as seconds this is thousands of years away.');
    }
    if (!('exp' in payload)) add('medium', 'No expiry (exp)', 'The token stays valid until the key changes. A stolen copy keeps working.');
    const start = isDate(payload.iat) ? payload.iat : isDate(payload.nbf) ? payload.nbf : nowSec;
    if (isDate(payload.exp)) {
      const life = payload.exp - start;
      if (life <= 0) add('medium', 'Expires before it starts', 'exp is not later than the issue time.');
      else if (life > 30 * 86400) add('high', 'Very long lifetime', `Valid for ${roughDuration(life)}. Access tokens are normally minutes to hours.`);
      else if (life > 86400) add('medium', 'Long lifetime', `Valid for ${roughDuration(life)}. Access tokens are normally minutes to hours.`);
      if (nowSec >= payload.exp) add('info', 'Token has expired', `Expired ${roughDuration(nowSec - payload.exp)} before the evaluation time.`);
    }
    if (isDate(payload.nbf) && nowSec < payload.nbf) add('info', 'Not valid yet', `Starts ${roughDuration(payload.nbf - nowSec)} after the evaluation time.`);
    const leaky = Object.keys(payload).filter((k) => SENSITIVE.test(k));
    if (leaky.length) add('high', 'Secret-looking claim in a readable payload', `${leaky.join(', ')}: a signed token is not encrypted. Anyone holding it can read this.`);
    const missing = ['iss', 'aud'].filter((c) => !(c in payload));
    if (missing.length) add('info', `No ${missing.join(' or ')}`, 'Without them a token made for one service may be accepted by another.');
  }
  return out.sort((a, b) => ORDER[a.severity] - ORDER[b.severity]);
}
