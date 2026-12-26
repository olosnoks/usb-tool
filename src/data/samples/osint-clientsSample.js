// Sample lookup for the OSINT API Clients tool. Made-up data only: example.com,
// documentation address ranges (RFC 5737), a documentation AS number and CVE ids
// that do not exist. It goes through the same parsers as a real reply.

import { parseHackerTarget, parseShodanHost, parseUrlscanResult, parseUrlscanSearch } from '../../utils/osintLookup';

export const SAMPLE_TARGET = { ok: true, type: 'ipv4', value: '203.0.113.10', host: '203.0.113.10', hostType: 'ipv4', note: '' };

const http = (title, server, extra = '') => `HTTP/1.1 200 OK\r\nServer: ${server}\r\nContent-Type: text/html; charset=utf-8\r\n${extra}Connection: keep-alive`;

export const SAMPLE_HOST = {
  ip_str: '203.0.113.10', org: 'Example Hosting Ltd', isp: 'Example Carrier', asn: 'AS64500', os: 'Linux',
  city: 'Exampleville', country_name: 'Documentation Land', last_update: '2026-01-14T09:12:00',
  hostnames: ['www.example.com', 'mail.example.com'], domains: ['example.com'], tags: ['cloud'],
  ports: [22, 25, 80, 443, 8080],
  vulns: ['CVE-2099-0001', 'CVE-2099-0002'],
  data: [
    { port: 22, transport: 'tcp', _shodan: { module: 'ssh' }, product: 'OpenSSH', version: '9.6', data: 'SSH-2.0-OpenSSH_9.6\r\nKey type: ssh-ed25519', timestamp: '2026-01-14T09:12:00' },
    { port: 25, transport: 'tcp', _shodan: { module: 'smtp' }, product: 'Postfix smtpd', data: '220 mail.example.com ESMTP Postfix\r\n250-STARTTLS', timestamp: '2026-01-13T22:40:00' },
    { port: 80, transport: 'tcp', _shodan: { module: 'http' }, product: 'nginx', version: '1.24.0', http: { title: '301 Moved Permanently' }, data: 'HTTP/1.1 301 Moved Permanently\r\nLocation: https://www.example.com/', timestamp: '2026-01-12T04:05:00' },
    { port: 443, transport: 'tcp', _shodan: { module: 'https' }, product: 'nginx', version: '1.24.0', http: { title: 'Example Domain' }, ssl: { cert: { subject: { CN: 'www.example.com' } } }, data: http('Example Domain', 'nginx/1.24.0'), timestamp: '2026-01-14T08:55:00' },
    { port: 8080, transport: 'tcp', _shodan: { module: 'http' }, product: 'Jetty', version: '11.0', http: { title: 'Sign in' }, data: http('Sign in', 'Jetty(11.0)', 'X-Frame-Options: DENY\r\n'), timestamp: '2026-01-10T17:30:00' },
  ],
};

/** An earlier "saved snapshot" so the change strip has something to show. */
export const SAMPLE_SNAPSHOT = { at: '2025-12-01T10:00:00.000Z', ports: [21, 22, 25, 80, 443], vulns: ['CVE-2099-0001'], source: 'host' };

const scan = (n, url, title, time, status = '200') => ({
  _id: `00000000-0000-4000-8000-00000000000${n}`,
  page: { url, title, ip: '203.0.113.10', server: 'nginx', asn: 'AS64500', asnname: 'EXAMPLE-AS', country: 'ZZ', status },
  task: { time, url },
});

export const SAMPLE_URLSCAN = {
  total: 4,
  results: [
    scan(1, 'https://www.example.com/', 'Example Domain', '2026-01-14T07:01:00.000Z'),
    scan(2, 'http://203.0.113.10:8080/login', 'Sign in', '2026-01-09T19:22:00.000Z'),
    scan(3, 'https://www.example.com/docs/', 'Documentation', '2025-12-18T11:40:00.000Z'),
    scan(4, 'http://mail.example.com/', '404 Not Found', '2025-11-30T02:15:00.000Z', '404'),
  ],
};

export const SAMPLE_DETAIL = {
  verdicts: { overall: { score: 60, malicious: true, categories: ['phishing'], brands: [{ name: 'Example Brand' }] } },
  lists: { domains: ['www.example.com', 'static.example.net', 'collect.example.org'], ips: ['203.0.113.10', '198.51.100.7', '192.0.2.44'] },
  data: { requests: new Array(14).fill({}) },
  page: { title: 'Sign in' },
};
export const SAMPLE_DETAIL_ID = SAMPLE_URLSCAN.results[1]._id;

export const SAMPLE_HT_TEXT = '"203.0.113.10","64500","203.0.113.0/24","EXAMPLE-AS, ZZ"';

/** Results in the same shape runSource() returns. */
export function buildSample() {
  const meta = (label) => ({ status: 'ok', http: null, route: '', ms: 0, step: { label } });
  return {
    target: SAMPLE_TARGET,
    results: {
      shodan: { ...meta('Host info (sample)'), raw: SAMPLE_HOST, data: parseShodanHost(SAMPLE_HOST) },
      urlscan: { ...meta('Search past scans (sample)'), raw: SAMPLE_URLSCAN, data: parseUrlscanSearch(SAMPLE_URLSCAN) },
      hackertarget: { ...meta('AS lookup (sample)'), raw: SAMPLE_HT_TEXT, data: { ...parseHackerTarget('aslookup', SAMPLE_HT_TEXT), endpoint: 'aslookup' } },
    },
    details: { [SAMPLE_DETAIL_ID]: { status: 'ok', raw: SAMPLE_DETAIL, data: parseUrlscanResult(SAMPLE_DETAIL) } },
    snapshot: SAMPLE_SNAPSHOT,
  };
}
