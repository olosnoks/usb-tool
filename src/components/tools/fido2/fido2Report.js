/** The key report that "Export report" saves (what `fido2-token -I` would print, as JSON). Pure, for tests. */
export function buildKeyReport({ ctap, info, retries, sample = false, when = new Date() }) {
  return {
    tool: 'usb-tool FIDO2 Security Key',
    source: sample ? 'SAMPLE DATA - not read from any device' : 'read from a security key over WebHID',
    readAt: when.toISOString(),
    ctaphid: ctap,
    getInfo: info,
    retries: retries || null
  };
}

export function downloadJson(filename, value) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(value, null, 2)], { type: 'application/json' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** What each getInfo option means; shown beside its value. */
export const OPTION_HELP = {
  rk: 'Can store discoverable credentials (passkeys)',
  up: 'Can test user presence (touch)',
  uv: 'Built-in user verification (true = enrolled)',
  plat: 'Built into the computer (platform authenticator)',
  clientPin: 'PIN supported (true = a PIN is set)',
  credMgmt: 'Stored credentials can be listed and deleted',
  credentialMgmtPreview: 'Preview form of credential management',
  bioEnroll: 'Fingerprint enrolment (true = enrolled)',
  userVerificationMgmtPreview: 'Preview form of fingerprint enrolment',
  pinUvAuthToken: 'Issues permission-scoped PIN/UV tokens',
  largeBlobs: 'Stores large per-credential blobs',
  setMinPINLength: 'Minimum PIN length can be raised',
  makeCredUvNotRqd: 'Non-discoverable registration without PIN',
  alwaysUv: 'Always demands PIN or biometric',
  ep: 'Enterprise attestation (true = enabled)',
  authnrCfg: 'Supports authenticatorConfig',
  noMcGaPermissionsWithClientPin: 'PIN token cannot register or sign'
};
