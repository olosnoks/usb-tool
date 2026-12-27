// Made-up crt.sh `output=json` rows for the CT Search tool's "Load example".
// Every host is under example.com, every CA and serial number is invented, and
// none of the ids exists on crt.sh.

/** The example is judged against this date, so it always looks the same. */
export const SAMPLE_NOW = Date.parse('2026-03-20T00:00:00Z');
export const SAMPLE_DOMAIN = 'example.com';

const CA = {
  open: 'C=US, O=Example Open CA, CN=Example Open CA R1',
  trust: 'C=US, O="Sample Trust Services, Inc.", CN=Sample TLS RSA CA',
  cloud: 'C=US, O=Demo Cloud CA, CN=Demo Cloud Edge CA 2',
  odd: 'C=ZZ, O=Unfamiliar Test Authority, CN=UTA DV 1',
};

const addDays = (date, days) => new Date(Date.parse(`${date}T00:00:00Z`) + days * 86400000).toISOString().slice(0, 19);

// [CA, issued, lifetime in days, names]
const ISSUED = [
  ['trust', '2025-02-11', 397, ['example.com', 'www.example.com']],
  ['open', '2025-03-02', 90, ['api.example.com']],
  ['open', '2025-03-18', 90, ['blog.example.com']],
  ['cloud', '2025-04-07', 180, ['cdn.example.com', 'static.example.com']],
  ['open', '2025-05-30', 90, ['api.example.com']],
  ['open', '2025-06-14', 90, ['staging.example.com', 'api.staging.example.com']],
  ['trust', '2025-07-01', 397, ['mail.example.com', 'autodiscover.example.com']],
  ['open', '2025-08-27', 90, ['api.example.com']],
  ['open', '2025-09-12', 90, ['staging.example.com', 'api.staging.example.com']],
  ['cloud', '2025-10-03', 180, ['*.example.com', 'example.com']],
  ['open', '2025-11-24', 90, ['api.example.com']],
  ['open', '2025-12-09', 90, ['status.example.com']],
  ['open', '2025-12-11', 90, ['vpn.example.com']],
  ['trust', '2026-01-15', 397, ['example.com', 'www.example.com', 'shop.example.com']],
  ['open', '2026-01-20', 90, ['docs.example.com']],
  ['open', '2026-02-21', 90, ['api.example.com']],
  ['open', '2026-03-01', 90, ['dev.example.com', '*.dev.example.com']],
  ['odd', '2026-03-09', 365, ['login.example.com']],
  ['open', '2026-03-10', 90, ['status.example.com']],
];

// Each certificate is logged twice, as on the real logs: precertificate, then certificate.
export const SAMPLE_ROWS = ISSUED.flatMap(([ca, issued, life, names], i) => [0, 1].map((leaf) => ({
  id: 1000 + i * 2 + leaf,
  issuer_name: CA[ca],
  common_name: names[0],
  name_value: names.join('\n'),
  entry_timestamp: `${issued}T0${8 + leaf}:15:00.000`,
  not_before: `${issued}T00:00:00`,
  not_after: addDays(issued, life),
  serial_number: `5a3f${String(i + 1).padStart(4, '0')}`,
})));
