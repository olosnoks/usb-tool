/**
 * Made-up sample builds for the ELF / Map Size tool: a fictional "weather-node" firmware for a
 * 512 KiB flash / 128 KiB RAM Cortex-M part, in two versions. Each version is emitted as a real
 * ELF32 image and a real GNU ld map, so the sample goes through the same parsers as user files.
 */

// [symbol, object file, size in build A, size in build B]. 0 means "not in that build".
const obj = (name) => `build/${name}.o`;
const lib = (archive, member) => `lib/${archive}(${member}.o)`;
const SECTIONS = {
  '.isr_vector': [['g_pfnVectors', obj('startup'), 392, 392]],
  '.text': [
    ['_ZN3net4Mqtt7publishEPKcS2_', obj('mqtt'), 6144, 7424],
    ['_ZN3net4Mqtt4loopEv', obj('mqtt'), 4096, 4352],
    ['_ZN3net10TlsSession9handshakeEv', obj('tls'), 14336, 14336],
    ['mbedtls_ssl_read', lib('libmbedtls.a', 'ssl_tls'), 9216, 9216],
    ['mbedtls_x509_crt_parse', lib('libmbedtls.a', 'x509_crt'), 11264, 11264],
    ['mbedtls_aes_crypt_cbc', lib('libmbedtls.a', 'aes'), 5120, 5120],
    ['mbedtls_sha256_update', lib('libmbedtls.a', 'sha256'), 3072, 3072],
    ['_ZN3app7Display6renderEv', obj('display'), 12288, 15872],
    ['_ZN3app7Display9drawChartEPKf', obj('display'), 0, 6656],
    ['_ZN3app6Sensor4readEv', obj('sensor'), 2560, 2816],
    ['_ZN3app6SensorC1Ev', obj('sensor'), 640, 640],
    ['_ZN3app9Scheduler3runEv', obj('scheduler'), 3584, 3584],
    ['main', obj('main'), 1536, 1792],
    ['_printf_float', lib('libc_nano.a', 'nano-vfprintf_float'), 7168, 7168],
    ['_vfprintf_r', lib('libc_nano.a', 'nano-vfprintf'), 4352, 4352],
    ['_malloc_r', lib('libc_nano.a', 'nano-mallocr'), 1024, 1024],
    ['memcpy', lib('libc_nano.a', 'memcpy'), 320, 320],
    ['__aeabi_dmul', lib('libgcc.a', '_muldivdf3'), 1232, 1232],
    ['__aeabi_dadd', lib('libgcc.a', '_addsubdf3'), 892, 892],
    ['xTaskIncrementTick', lib('libfreertos.a', 'tasks'), 2304, 2304],
    ['vTaskSwitchContext', lib('libfreertos.a', 'tasks'), 1152, 1152],
    ['xQueueGenericSend', lib('libfreertos.a', 'queue'), 1984, 1984],
    ['HAL_UART_IRQHandler', obj('hal_uart'), 2816, 2816],
    ['HAL_I2C_Master_Transmit', obj('hal_i2c'), 1888, 1888],
    ['HAL_RCC_OscConfig', obj('hal_rcc'), 3200, 3200],
    ['legacy_csv_export', obj('logger'), 5376, 0],
    ['_ZN3app6Logger5writeEPKc', obj('logger'), 1664, 2112],
  ],
  '.rodata': [
    ['font_roboto_24', obj('fonts'), 38912, 38912],
    ['font_roboto_48_digits', obj('fonts'), 0, 22528],
    ['ca_bundle_pem', obj('tls'), 24576, 24576],
    ['icon_weather_atlas', obj('icons'), 28672, 34816],
    ['_ZL12web_index_gz', obj('web'), 18432, 18432],
    ['boot_logo_rgb565', obj('display'), 20480, 20480],
    ['mbedtls_cipher_tables', lib('libmbedtls.a', 'aes'), 8768, 8768],
    ['_ZTVN3app7DisplayE', obj('display'), 64, 80],
    ['str_messages', obj('main'), 6400, 7168],
  ],
  '.data': [
    ['SystemCoreClock', obj('system'), 4, 4],
    ['_ZN3net12_GLOBAL__N_16configE', obj('mqtt'), 512, 640],
    ['impure_data', lib('libc_nano.a', 'impure'), 96, 96],
    ['uxTopReadyPriority', lib('libfreertos.a', 'tasks'), 4, 4],
  ],
  '.bss': [
    ['ucHeap', lib('libfreertos.a', 'heap_4'), 40960, 40960],
    ['_ZL11framebuffer', obj('display'), 30720, 38400],
    ['_ZN3net10TlsSession9rx_bufferE', obj('tls'), 16384, 16384],
    ['_ZL8log_ring', obj('logger'), 4096, 8192],
    ['huart1', obj('hal_uart'), 144, 144],
    ['_ZN3app9scheduler_E', obj('scheduler'), 288, 288],
    ['sensor_history', obj('sensor'), 2880, 5760],
  ],
};

const FLASH = 0x08000000;
const RAM = 0x20000000;
const align4 = (n) => Math.ceil(n / 4) * 4;
const hex = (n, width = 0) => `0x${n.toString(16).padStart(width, '0')}`;

/** Assign addresses. index is 2 for build A's size column, 3 for build B's. */
function place(index) {
  const out = [];
  let flash = FLASH;
  let ram = RAM;
  for (const [name, rows] of Object.entries(SECTIONS)) {
    const inRam = name === '.data' || name === '.bss';
    const start = inRam ? ram : flash;
    let at = start;
    const symbols = [];
    for (const row of rows) {
      const size = row[index];
      if (!size) continue;
      symbols.push({ name: row[0], file: row[1], size, addr: at });
      at += align4(size);
    }
    const size = at - start;
    out.push({ name, addr: start, size, lma: name === '.data' ? flash : start, symbols });
    if (inRam) ram = at; else flash = at;
    if (name === '.data') flash += size;
  }
  return out;
}

function mapText(sections) {
  const input = { '.isr_vector': () => '.isr_vector', '.text': (n) => `.text.${n}`, '.rodata': (n) => `.rodata.${n}`, '.data': (n) => `.data.${n}`, '.bss': (n) => `.bss.${n}` };
  const lines = [
    'Memory Configuration', '',
    'Name             Origin             Length             Attributes',
    `FLASH            ${hex(FLASH, 16)} ${hex(512 * 1024, 16)} xr`,
    `RAM              ${hex(RAM, 16)} ${hex(128 * 1024, 16)} xrw`,
    '*default*        0x0000000000000000 0xffffffffffffffff', '',
    'Linker script and memory map', '',
  ];
  for (const s of sections) {
    const load = s.name === '.data' ? ` load address ${hex(s.lma, 8)}` : '';
    lines.push(`${s.name.padEnd(15)} ${hex(s.addr, 8)} ${hex(s.size)}${load}`);
    for (const sym of s.symbols) {
      lines.push(` ${input[s.name](sym.name)}`, `                ${hex(sym.addr, 8)} ${hex(sym.size)} ${sym.file}`, `                ${hex(sym.addr, 8)}                ${sym.name}`);
    }
    lines.push('');
  }
  lines.push('.debug_info     0x00000000 0x6a4c0', ' .debug_info    0x00000000 0x6a4c0 build/main.o', '');
  return lines.join('\n');
}

/** A minimal ELF32 little-endian ARM executable holding the sections and their symbols. */
export function sampleElf(sections) {
  const enc = new TextEncoder();
  const table = () => {
    const chunks = [''];
    let length = 1;
    return {
      add(name) { const at = length; chunks.push(name); length += enc.encode(name).length + 1; return at; },
      bytes: () => enc.encode(`${chunks.join('\0')}\0`),
    };
  };
  const shNames = table();
  const symNames = table();
  const headers = [{ name: 0, type: 0, flags: 0, addr: 0, data: null, size: 0, link: 0, entsize: 0 }];
  const symbols = [];
  sections.forEach((s, i) => {
    const nobits = s.name === '.bss';
    const flags = s.name === '.text' || s.name === '.isr_vector' ? 6 : s.name === '.rodata' ? 2 : 3;
    headers.push({ name: shNames.add(s.name), type: nobits ? 8 : 1, flags, addr: s.addr, data: nobits ? null : new Uint8Array(s.size), size: s.size, link: 0, entsize: 0 });
    const func = s.name === '.text';
    for (const sym of s.symbols) {
      const local = sym.name.startsWith('_ZL');
      symbols.push({ name: symNames.add(sym.name), value: sym.addr, size: sym.size, info: ((local ? 0 : 1) << 4) | (func ? 2 : 1), shndx: i + 1 });
    }
  });
  const symData = new Uint8Array((symbols.length + 1) * 16);
  const sv = new DataView(symData.buffer);
  symbols.forEach((s, k) => {
    const o = (k + 1) * 16;
    sv.setUint32(o, s.name, true); sv.setUint32(o + 4, s.value, true); sv.setUint32(o + 8, s.size, true);
    sv.setUint8(o + 12, s.info); sv.setUint16(o + 14, s.shndx, true);
  });
  const symIndex = headers.length;
  const add = (name, type, data, link = 0, entsize = 0) => headers.push({ name: shNames.add(name), type, flags: 0, addr: 0, data, size: data.length, link, entsize });
  add('.symtab', 2, symData, symIndex + 1, 16);
  add('.strtab', 3, symNames.bytes());
  const shstr = { name: shNames.add('.shstrtab'), type: 3, flags: 0, addr: 0, link: 0, entsize: 0 };
  shstr.data = shNames.bytes();
  shstr.size = shstr.data.length;
  headers.push(shstr);

  // One PT_LOAD per section, so .data carries its flash load address.
  const loads = sections.map((s) => ({ ...s, filesz: s.name === '.bss' ? 0 : s.size }));
  let offset = 52 + loads.length * 32;
  for (const h of headers) { h.offset = h.data ? (offset = align4(offset)) : 0; if (h.data) offset += h.data.length; }
  const shoff = align4(offset);
  const buf = new Uint8Array(shoff + headers.length * 40);
  const v = new DataView(buf.buffer);
  const u16 = (o, x) => v.setUint16(o, x, true);
  const u32 = (o, x) => v.setUint32(o, x, true);
  buf.set([0x7f, 0x45, 0x4c, 0x46, 1, 1, 1], 0);
  u16(16, 2); u16(18, 40); u32(20, 1); u32(24, FLASH + 392); u32(28, 52); u32(32, shoff);
  u16(40, 52); u16(42, 32); u16(44, loads.length); u16(46, 40); u16(48, headers.length); u16(50, headers.length - 1);
  loads.forEach((s, i) => {
    const o = 52 + i * 32;
    u32(o, 1); u32(o + 4, headers[i + 1].offset); u32(o + 8, s.addr); u32(o + 12, s.lma);
    u32(o + 16, s.filesz); u32(o + 20, s.size); u32(o + 24, s.name === '.data' || s.name === '.bss' ? 6 : 5);
  });
  headers.forEach((h, i) => {
    const o = shoff + i * 40;
    [h.name, h.type, h.flags, h.addr, h.offset, h.size, h.link, 0, 4, h.entsize].forEach((x, k) => u32(o + k * 4, x));
    if (h.data) buf.set(h.data, h.offset);
  });
  return buf;
}

const build = (version, index) => {
  const sections = place(index);
  return {
    elfName: `weather-node-${version}.elf`,
    mapName: `weather-node-${version}.map`,
    elfBytes: sampleElf(sections),
    mapText: mapText(sections),
  };
};

/** Two versions of the sample firmware: A is the baseline, B the newer, larger one. */
export function sampleBuilds() {
  return { A: build('v1.4.0', 2), B: build('v1.5.0', 3) };
}
