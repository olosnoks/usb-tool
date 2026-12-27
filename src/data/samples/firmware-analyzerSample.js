// Made-up firmware image for the Firmware Analyzer's "Load example" button.
// Nothing here comes from a real device: the names, addresses (example.com,
// 192.0.2.0/24), passwords and keys are placeholders, and the "certificate",
// "public key" and SquashFS data are filler. The headers, CRCs, tar checksums
// and the gzip stream are built correctly so every panel has something to show.
import { crc32 } from '../../utils/hashSuite.js';

export const EXAMPLE_IMAGE_NAME = 'example-router-fw.bin';
export const EXAMPLE_IMAGE_SIZE = 0x80000;
const EPOCH = 1700000000;

const ascii = (s) => Uint8Array.from(s, (c) => c.charCodeAt(0));

function random(seed) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s >>> 24;
  };
}

function uimage(data, { name, type, comp }) {
  const out = new Uint8Array(64 + data.length);
  const dv = new DataView(out.buffer);
  dv.setUint32(0, 0x27051956);
  dv.setUint32(8, EPOCH);
  dv.setUint32(12, data.length);
  dv.setUint32(16, 0x80002000);
  dv.setUint32(20, 0x80002000);
  dv.setUint32(24, crc32(data));
  out.set([5, 5, type, comp], 28); // Linux, MIPS
  out.set(ascii(name).slice(0, 31), 32);
  dv.setUint32(4, crc32(out.subarray(0, 64)));
  out.set(data, 64);
  return out;
}

async function gzip(data) {
  const stream = new Blob([data]).stream().pipeThrough(new CompressionStream('gzip'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

function kernelText() {
  const next = random(41);
  const words = ['irq', 'dma', 'sched', 'page', 'alloc', 'netdev', 'skb', 'mtd', 'flash', 'gpio', 'uart', 'timer', 'vfs', 'inode', 'probe', 'init'];
  let s = 'Linux version 5.4.0-example (builder@build.example.com)\n';
  while (s.length < 150000) s += `${words[next() % 16]}_${words[next() % 16]}_${next().toString(16)} `;
  return ascii(s);
}

function deviceTree() {
  const strings = ascii('model\0compatible\0');
  const struct = [];
  const u32 = (v) => struct.push((v >>> 24) & 255, (v >>> 16) & 255, (v >>> 8) & 255, v & 255);
  const text = (t) => { struct.push(...ascii(`${t}\0`)); while (struct.length % 4) struct.push(0); };
  const prop = (nameOff, value) => { u32(3); u32(value.length + 1); u32(nameOff); text(value); };
  u32(1); text('');
  prop(0, 'Example Router');
  prop(6, 'example,router-v1');
  u32(2);
  u32(9);
  const offStruct = 56;
  const offStrings = offStruct + struct.length;
  const total = offStrings + strings.length;
  const out = new Uint8Array(total);
  const dv = new DataView(out.buffer);
  [0xd00dfeed, total, offStruct, offStrings, 40, 17, 16, 0, strings.length, struct.length]
    .forEach((v, i) => dv.setUint32(i * 4, v));
  out.set(struct, offStruct);
  out.set(strings, offStrings);
  return out;
}

function squashfs(bytesUsed) {
  const next = random(7);
  const out = new Uint8Array(bytesUsed);
  for (let i = 96; i < bytesUsed; i++) out[i] = next();
  const dv = new DataView(out.buffer);
  out.set(ascii('hsqs'), 0);
  dv.setUint32(4, 312, true); // inodes
  dv.setUint32(8, EPOCH, true);
  dv.setUint32(12, 131072, true); // block size
  dv.setUint16(20, 4, true); // xz
  dv.setUint16(22, 17, true);
  dv.setUint16(28, 4, true);
  dv.setUint32(40, bytesUsed, true);
  return out;
}

function tarEntry(name, content) {
  const data = ascii(content);
  const out = new Uint8Array(512 + Math.ceil(data.length / 512) * 512);
  const put = (text, at) => out.set(ascii(text), at);
  put(name, 0);
  put('0000644\0', 100);
  put('0000000\0', 108);
  put('0000000\0', 116);
  put(`${data.length.toString(8).padStart(11, '0')}\0`, 124);
  put(`${EPOCH.toString(8).padStart(11, '0')}\0`, 136);
  out[156] = 0x30;
  put('ustar\x0000', 257);
  let sum = 0;
  for (let i = 0; i < 512; i++) sum += i >= 148 && i < 156 ? 0x20 : out[i];
  put(`${sum.toString(8).padStart(6, '0')}\0 `, 148);
  out.set(data, 512);
  return out;
}

const FILES = [
  ['etc/config/system', 'hostname=example-router\nntp_server=192.0.2.123\nupdate_url=http://update.example.com/fw/latest.bin\n'],
  ['etc/config/admin', 'username=admin\npassword=example-not-a-real-password\napi_token=EXAMPLE-TOKEN-0000\n'],
  ['etc/init.d/rcS', '#!/bin/sh\n/usr/sbin/httpd -p 80 -h /www/pages\ntelnetd -l /bin/login\n']
];

const BLOCK = 'A'.repeat(64);
const CERTIFICATE = `-----BEGIN CERTIFICATE-----\n${`ZXhhbXBsZSBvbmx5${BLOCK.slice(16)}\n`}${`${BLOCK}\n`.repeat(8)}-----END CERTIFICATE-----\n`;
const SSH_KEY = `ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAA${'EXAMPLE0'.repeat(5)}EXA= support@build.example.com\n`;

/** Build the example image (async: the gzip stream uses CompressionStream). */
export async function buildExampleImage() {
  const out = new Uint8Array(EXAMPLE_IMAGE_SIZE).fill(0xff);

  const loader = new Uint8Array(0x3000);
  loader.set(ascii('U-Boot 2016.01-example\0bootcmd=bootm 0x10000\0bootargs=console=ttyS0,115200 root=/dev/mtdblock3\0serverip=192.0.2.1\0ipaddr=192.0.2.20\0'), 0x400);
  Array.from('Example Recovery Console').forEach((c, i) => { loader[0x800 + i * 2] = c.charCodeAt(0); loader[0x801 + i * 2] = 0; });
  out.set(uimage(loader, { name: 'example bootloader', type: 1, comp: 0 }), 0);

  out.set(uimage(await gzip(Uint8Array.from([...kernelText(), ...deviceTree()])), { name: 'Linux-5.4.0-example', type: 2, comp: 1 }), 0x10000);
  out.set(deviceTree(), 0x30000);
  out.set(squashfs(0x2c000), 0x40000);

  let at = 0x70000;
  for (const [name, content] of FILES) {
    const entry = tarEntry(name, content);
    out.set(entry, at);
    at += entry.length;
  }
  out.set(ascii(CERTIFICATE), 0x72000);
  out.set(ascii(SSH_KEY), 0x73000);
  return out;
}
