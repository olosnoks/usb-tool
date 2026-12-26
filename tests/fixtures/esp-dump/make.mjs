// Rebuilds the screenshot fixture: npx vite-node tests/fixtures/esp-dump/make.mjs
import { writeFileSync } from 'node:fs';
import { sampleFlash } from '../../../src/data/samples/esp-dumpSample.js';

writeFileSync(new URL('./esp_flash_dump_0x10000_4096B.bin', import.meta.url), sampleFlash(0x10000, 4096));
