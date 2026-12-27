// How CT Search gets crt.sh records: the site's Worker relay first, else the proxy setting.
import { proxiedFetch, isProxyEnabled } from './netClient';
import { crtShUrl, crtShRelayUrl } from './crtsh.js';

const looksJson = (t) => /^\s*[[{]/.test(t || '');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
export const RETRY_STATUS = new Set([429, 502, 503, 504]);

/** One crt.sh request: relay first, then the proxy setting / direct. -> { resp, text, route } */
async function crtFetchOnce(base, opts) {
  try {
    const resp = await fetch(crtShRelayUrl(base, opts), { headers: { accept: 'application/json' } });
    const text = await resp.text();
    if (!(resp.status === 404 && !looksJson(text))) return { resp, text, route: 'site relay' };
  } catch { /* relay unreachable; fall back */ }
  const resp = await proxiedFetch(crtShUrl(base, opts), { headers: { accept: 'application/json' } });
  const text = await resp.text();
  return { resp, text, route: isProxyEnabled() ? 'proxy' : 'direct' };
}

export async function crtFetch(base, opts, onRetry, sleep = wait) {
  let last;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      last = await crtFetchOnce(base, opts);
      if (!RETRY_STATUS.has(last.resp.status)) return last;
    } catch (e) {
      if (attempt === 2) throw e;
    }
    if (attempt < 2) { onRetry?.(attempt + 1); await sleep(1500 * 2 ** attempt); }
  }
  return last;
}
