/**
 * Sample data for the Pwned Passwords tool. Everything here is made up: the passwords are fake,
 * the breach counts are invented, the breaches and addresses do not exist, and the range responses
 * are generated on this page instead of being fetched. The UI shows the DemoBanner while any of
 * it is on screen.
 */
export const SAMPLE_PASSWORD = 'example-password-123';

// SHA-1 of each fake password that should read as "found", split as the range API splits it.
const SAMPLE_HITS = {
  29019: [['2AEB008871FAAC7476AE90B3C0DE3FDABF6', 48213]], // example-password-123
  '98CC9': [['B1333B8350D5D804C9CDEBE4E28C67E38D7', 37]], // letmein-example
  D689E: [['AF2BDF3D5F5448E4D278FE158A3BA0223A5', 6]], // Sample-Summer2024
  '88AC9': [['A124AE9C2F3EC7EF327DAFF53CB8084541F', 912]], // qwerty-example
};

/** A made-up range body: filler suffixes, a few padding rows (count 0) and any sample hit. */
export function sampleRangeBody(prefix) {
  let x = parseInt(prefix, 16) + 1;
  const next = () => { x = (Math.imul(x, 1664525) + 1013904223) >>> 0; return x; };
  const suffix = () => Array.from({ length: 35 }, () => ((next() >>> 16) % 16).toString(16)).join('').toUpperCase();
  const real = 780 + (parseInt(prefix, 16) % 90);
  const lines = [];
  for (let i = 0; i < real; i++) lines.push(`${suffix()}:${1 + ((next() >>> 20) % 40)}`);
  for (let i = 0; i < 24; i++) lines.push(`${suffix()}:0`);
  for (const [s, n] of SAMPLE_HITS[prefix] || []) lines.push(`${s}:${n}`);
  return lines.join('\r\n');
}

export const sampleFetchRange = async (prefix) => sampleRangeBody(prefix);

/** A Chrome-style export with invented sites, users and passwords (one password reused). */
export const SAMPLE_CSV = [
  'name,url,username,password',
  'Example Mail,https://mail.example.com,alex@example.com,example-password-123',
  'Example Shop,https://shop.example.net,alex@example.com,Sample-Summer2024',
  'Example Forum,https://forum.example.org,alex_sample,letmein-example',
  'Example Bank,https://bank.example.com,alex.sample,Zq7!fake-Lantern-Orbit-93',
  'Example Wiki,https://wiki.example.org,alex_sample,qwerty-example',
  'Example Photos,https://photos.example.net,alex@example.com,example-password-123',
  'Example Cloud,https://cloud.example.com,alex@example.com,Correct-Example-Horse-Staple-42!',
  '',
].join('\n');

const breach = (name, domain, date, records, dataClasses, verified, description) => ({
  name, title: name, domain, date, records, dataClasses, verified, sensitive: false, description,
});

export const SAMPLE_CATALOG = [
  breach('Example Forum', 'forum.example.org', '2025-03-14', 182000, ['Email addresses', 'Usernames', 'Passwords'], true, 'Made-up entry: a discussion board database that never existed.'),
  breach('Sample Shop', 'shop.example.net', '2023-11-02', 2450000, ['Email addresses', 'Names', 'Physical addresses'], true, 'Made-up entry used to show the catalog layout.'),
  breach('Demo Game Server', 'game.example.com', '2022-06-20', 51300, ['Email addresses', 'IP addresses', 'Passwords'], false, 'Made-up, unverified entry.'),
  breach('Placeholder Social', 'social.example.org', '2019-01-08', 9800000, ['Email addresses', 'Dates of birth', 'Usernames'], true, 'Made-up entry used to show the catalog layout.'),
  breach('Test Newsletter', 'news.example.com', '2016-09-30', 7400, ['Email addresses'], true, 'Made-up entry used to show the catalog layout.'),
];

const exposed = (name) => SAMPLE_CATALOG.find((b) => b.name === name);

export const SAMPLE_EMAILS = 'alex@example.com\nsam@example.org';

export const SAMPLE_EMAIL_RESULTS = [
  { email: 'alex@example.com', sources: [{ name: 'XposedOrNot', rows: [exposed('Example Forum'), exposed('Sample Shop'), exposed('Placeholder Social')] }] },
  { email: 'sam@example.org', sources: [{ name: 'XposedOrNot', rows: [] }] },
];
