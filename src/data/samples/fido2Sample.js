/**
 * Sample data for the FIDO2 Security Key tool. NOT from any device: a made-up key with obviously
 * generic values (counting-byte AAGUID, "Sample" vendor names), so every panel can be explored
 * without hardware. The UI shows the DemoBanner for as long as this is on screen.
 */
const rep = (byte, n) => byte.repeat(n);

export const SAMPLE_CTAP = { protocolVersion: 2, deviceVersion: '1.0.0', capabilities: 0x05, capWink: true, capCbor: true, capNmsg: false };

export const SAMPLE_INFO = {
  versions: ['U2F_V2', 'FIDO_2_0', 'FIDO_2_1'],
  extensions: ['credProtect', 'hmac-secret', 'largeBlobKey', 'credBlob', 'minPinLength'],
  aaguid: '01020304-0506-0708-090a-0b0c0d0e0f10',
  aaguidName: 'Sample Security Key (not a real model)',
  options: { rk: true, up: true, plat: false, clientPin: true, credMgmt: true, pinUvAuthToken: true, largeBlobs: true, setMinPINLength: true, makeCredUvNotRqd: true, alwaysUv: false, ep: false },
  maxMsgSize: 1200,
  pinUvAuthProtocols: [2, 1],
  maxCredentialCountInList: 8,
  maxCredentialIdLength: 128,
  transports: ['usb', 'nfc'],
  algorithms: [
    { type: 'public-key', alg: -7, name: 'ES256' },
    { type: 'public-key', alg: -8, name: 'EdDSA' },
    { type: 'public-key', alg: -257, name: 'RS256' }
  ],
  maxSerializedLargeBlobArray: 1024,
  forcePinChange: false,
  minPinLength: 4,
  firmwareVersion: 0x010000,
  maxCredBlobLength: 32,
  maxRpIdsForSetMinPinLength: 1,
  preferredPlatformUvAttempts: null,
  uvModality: null,
  certifications: {},
  remainingDiscoverableCredentials: 23,
  vendorPrototypeConfigCommands: [],
  attestationFormats: ['packed', 'none']
};

export const SAMPLE_RETRIES = { pinRetries: 8, powerCycleState: false, uvRetries: null };

const attestedCredential = {
  aaguid: SAMPLE_INFO.aaguid,
  aaguidName: SAMPLE_INFO.aaguidName,
  credentialId: rep('a1', 32),
  credentialIdLength: 32,
  publicKey: { kty: 'EC2', alg: -7, algName: 'ES256', crv: 'P-256', x: rep('b2', 32), y: rep('c3', 32) }
};
const flags = (raw) => ({ raw, UP: !!(raw & 1), UV: !!(raw & 4), BE: !!(raw & 8), BS: !!(raw & 16), AT: !!(raw & 64), ED: !!(raw & 128) });

export const SAMPLE_REGISTRATION = {
  id: 'SAMPLE-CREDENTIAL-ID',
  type: 'public-key',
  authenticatorAttachment: 'cross-platform',
  transports: ['usb', 'nfc'],
  attestation: {
    fmt: 'packed',
    attStmt: {
      alg: -7,
      algName: 'ES256',
      sigLength: 71,
      x5c: [{ serial: '01020304', issuer: 'CN=Sample Root CA, O=Sample Vendor', subject: 'CN=Sample Attestation, O=Sample Vendor, OU=Authenticator Attestation', notBefore: '2024-01-01T00:00:00.000Z', notAfter: '2044-01-01T00:00:00.000Z' }]
    },
    authData: { rpIdHash: rep('11', 32), flags: flags(0x45), signCount: 1, attestedCredential, extensions: null }
  }
};

export const SAMPLE_ASSERTION = {
  id: 'SAMPLE-CREDENTIAL-ID',
  authenticatorAttachment: 'cross-platform',
  authData: { rpIdHash: rep('11', 32), flags: flags(0x05), signCount: 2, attestedCredential: null, extensions: null },
  signatureLength: 71,
  userHandle: null
};

const check = (id, label) => ({ id, label, ok: true, detail: 'sample value' });
const COMMON = [check('type', 'Ceremony type'), check('challenge', 'Challenge matches'), check('origin', 'Origin is this page'), check('rpIdHash', 'RP ID hash'), check('up', 'User presence (UP)')];
export const SAMPLE_REGISTRATION_CHECKS = COMMON;
export const SAMPLE_ASSERTION_CHECKS = [...COMMON, check('signature', 'Signature verifies'), check('counter', 'Sign count increased')];
