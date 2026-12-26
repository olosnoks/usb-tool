// Example input for the Hash & HMAC calculator. These are ordinary made-up
// files: the tool really hashes them, only the content is ours. The checksum list
// is deliberately part wrong so that PASS, FAIL and MISSING all show up.

export const EXAMPLE_TEXT = 'The quick brown fox jumps over the lazy dog';
export const EXAMPLE_TEXT_SHA256 = 'd7a8fbb307d7809469ca9abcb0082e4f8d5651e46d3cdb762d02d0bf37c9e592';

export const EXAMPLE_FILES = [
  { name: 'release-notes.txt', text: 'Example release 1.0\n- first public build\n- nothing here is a real product\n' },
  { name: 'config.json', text: '{\n  "name": "example",\n  "baud": 115200\n}\n' },
  { name: 'firmware.bin', text: 'EXAMPLE FIRMWARE IMAGE\n'.repeat(2048) },
];

export const EXAMPLE_SUMS_NAME = 'SHA256SUMS';
export const EXAMPLE_SUMS = `# Example checksum list
ff4d0b0c5e8e9b8ac1c6b5f6c6b6d4a7e2b0c9a1f3d5e7a9b1c3d5e7f9a1b3c5  firmware.bin
3cb865dabfee4f1522cf46f9ff36ab078d5f21baa45bf421db2a281e481fa9b2  release-notes.txt
186a60b287aa8d1f0539e866265a122bca778d796849c35ee8a9d0e8dee33059  config.json
9f86d081884c7d659a2feaa0c55ad015a3bf4f1b2b0b822cd15d6c15b0f00a08  bootloader.bin
`;
