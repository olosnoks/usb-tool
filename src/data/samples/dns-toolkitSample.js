// Example data for the DNS Toolkit: a canned resolver for one made-up zone under
// example.com, using documentation address ranges (RFC 5737 / 3849). It answers
// the same DoH JSON a real resolver would, so the example runs through the same
// code as a live lookup. Nothing here was resolved from any server.

export const SAMPLE_NAME = 'example.com';
export const SAMPLE_IP = '192.0.2.10';

// Throwaway 1024-bit public key, generated for this example only.
const DKIM_KEY = 'MIGfMA0GCSqGSIb3DQEBAQUAA4GNADCBiQKBgQDsEsXV8vUPtLi1h3aD7UFDZOGsHpcZvRUMZ9b86roXsd8yGLcCV/9ocSc92q1t2TPgsXcbaDEfxJ91s680jd9fWfMQUKSqW6UOSn7bvoWNUAE0dcazdS+cvfj+1mqtoB6/GOhH6j36MVQBNItOKXb24C0QvRDZybiu8ZOjTSMbPwIDAQAB';

const CODE = { A: 1, NS: 2, CNAME: 5, SOA: 6, PTR: 12, MX: 15, TXT: 16, AAAA: 28, DS: 43, DNSKEY: 48, CAA: 257 };

const ZONE = {
  'example.com': {
    A: [[300, '192.0.2.10'], [300, '192.0.2.11']],
    AAAA: [[300, '2001:db8::10']],
    MX: [[3600, '10 mx1.example.com.'], [3600, '20 mx2.example.com.']],
    NS: [[86400, 'ns1.example.com.'], [86400, 'ns2.example.com.']],
    SOA: [[3600, 'ns1.example.com. hostmaster.example.com. 2026010101 7200 900 1209600 300']],
    CAA: [[3600, '0 issue "ca.example.net"'], [3600, '0 issuewild ";"'], [3600, '0 iodef "mailto:security@example.com"']],
    TXT: [
      [3600, 'v=spf1 ip4:192.0.2.0/24 include:_spf.mail.example.net include:_spf.crm.example.org mx ~all'],
      [3600, 'google-site-verification=EXAMPLE-ONLY-NOT-A-REAL-TOKEN'],
    ],
    DS: [[86400, '12345 13 2 0000000000000000000000000000000000000000000000000000000000000000']],
    DNSKEY: [[3600, '257 3 13 ZXhhbXBsZS1rc2stbm90LWEtcmVhbC1rZXk='], [3600, '256 3 13 ZXhhbXBsZS16c2stbm90LWEtcmVhbC1rZXk=']],
  },
  '_spf.mail.example.net': { TXT: [[3600, 'v=spf1 ip4:198.51.100.0/24 include:_spf2.mail.example.net -all']] },
  '_spf2.mail.example.net': { TXT: [[3600, 'v=spf1 ip6:2001:db8:25::/48 -all']] },
  '_spf.crm.example.org': { TXT: [[3600, 'v=spf1 a mx ip4:203.0.113.0/26 -all']] },
  '_dmarc.example.com': { TXT: [[3600, 'v=DMARC1; p=quarantine; pct=50; rua=mailto:dmarc@example.com; adkim=r; aspf=r']] },
  'default._domainkey.example.com': { TXT: [[3600, `v=DKIM1; k=rsa; p=${DKIM_KEY}`]] },
  '_mta-sts.example.com': { TXT: [[3600, 'v=STSv1; id=20260101T000000']] },
  '_smtp._tls.example.com': { TXT: [[3600, 'v=TLSRPTv1; rua=mailto:tls-reports@example.com']] },
  'mx1.example.com': { A: [[300, '198.51.100.25']] },
  'mx2.example.com': { A: [[300, '198.51.100.26']] },
  '10.2.0.192.in-addr.arpa': { PTR: [[3600, 'www.example.com.']] },
  'www.example.com': { A: [[300, '192.0.2.10']] },
  // Blocklist answers: one refusal and one listing, so both verdicts can be seen.
  '26.100.51.198.zen.spamhaus.org': { A: [[60, '127.255.255.254']] },
  '26.100.51.198.bl.spamcop.net': { A: [[60, '127.0.0.2']] },
};

// Quad9 answers one address differently, so the comparison view has something to show.
const OVERRIDES = { quad9: { 'example.com': { A: [[300, '192.0.2.10'], [300, '203.0.113.7']] } } };

const HOSTS = { 'dns.google': 'google', 'cloudflare-dns.com': 'cloudflare', 'dns.quad9.net': 'quad9' };

const json = (body) => ({ ok: true, status: 200, json: async () => body });

/** fetch() stand-in for DoH URLs. Unknown names are NXDOMAIN. */
export async function sampleFetch(url) {
  const u = new URL(url);
  const name = u.searchParams.get('name').toLowerCase().replace(/\.$/, '');
  const type = u.searchParams.get('type');
  const node = OVERRIDES[HOSTS[u.hostname]]?.[name]?.[type] ? { ...ZONE[name], ...OVERRIDES[HOSTS[u.hostname]][name] } : ZONE[name];
  if (!node) return json({ Status: 3, AD: false });
  const answers = (node[type] || []).map(([TTL, data]) => ({ name: `${name}.`, type: CODE[type], TTL, data }));
  return json({ Status: 0, AD: name === SAMPLE_NAME, Answer: answers });
}

/** fetch() stand-in for the MTA-STS policy file. */
export async function samplePolicyFetch() {
  return { ok: true, status: 200, text: async () => 'version: STSv1\nmode: testing\nmx: mx1.example.com\nmx: mx2.example.com\nmax_age: 86400\n' };
}
