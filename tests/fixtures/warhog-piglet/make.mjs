// Regenerate the screenshot fixtures from the sample data:
//   node tests/fixtures/warhog-piglet/make.mjs
import { writeFileSync } from 'node:fs';
import { SAMPLE_LOGS } from '../../../src/data/samples/warhog-pigletSample.js';

for (const [path, text] of Object.entries(SAMPLE_LOGS)) {
  writeFileSync(new URL(path.split('/').pop().replace('sample-', 'fixture-'), import.meta.url), text);
}
writeFileSync(new URL('fixture-wardriver.cfg', import.meta.url), [
  '# fixture config with mistakes for the editor to find',
  'deviceName=Fixture-Core', 'board=s3', 'scanMode=turbo', 'scan24=true', 'scan5=yes',
  'homeSsid=DEMO-Harbour', 'homePsk=short', 'gpsBaud=9600', 'myCustomKey=1', ''
].join('\n'));
