// Sample target for the CMSIS-DAP debugger: a static, made-up Cortex-M4 halted
// in its HardFault handler. Nothing here comes from hardware; the UI labels it
// SAMPLE and keeps every hardware action disabled.
import { buildSymbolTable, formatSymbol, symbolAddress, readFaultReport } from '../../utils/cortexDebug';

export const SAMPLE_INFO = {
  probe: 'Sample CMSIS-DAP probe',
  vendor: 'Sample data',
  serial: 'SAMPLE-0000',
  firmware: '2.1.0',
  transport: 'none (static snapshot)',
  dpidr: 0x2ba01477,
  apIdr: 0x24770011,
  cpuid: 0x410fc241,
  core: 'Cortex-M4 r0p1',
  packetSize: 512,
  capabilities: { swd: true, jtag: true, swoUart: true, swoManchester: false },
  clockHz: 1_000_000,
  underReset: false
};

const fn = (name, addr, size) => ({ name, value: addr | 1, size, shndx: 1, type: 2 });
const obj = (name, addr, size) => ({ name, value: addr, size, shndx: 2, type: 1 });
export const SAMPLE_SYMBOLS = buildSymbolTable({
  symbolList: [
    fn('Reset_Handler', 0x08000100, 0x40), fn('main', 0x08000200, 0x80), fn('sensor_read', 0x08000280, 0x40),
    fn('uart_puts', 0x080002c0, 0x40), fn('HardFault_Handler', 0x08000300, 0x20), fn('SysTick_Handler', 0x08000320, 0x20),
    obj('tick_count', 0x20000010, 4), obj('sensor_temp', 0x20000014, 4), obj('adc_raw', 0x20000018, 2),
    obj('app_state', 0x2000001c, 1), obj('greeting', 0x20000020, 32), obj('_SEGGER_RTT', 0x20000100, 0xa8)
  ]
});

export const SAMPLE_REGISTERS = [
  0x60000004, 0x00000000, 0x20000014, 0x000000ff, 0x40004400, 0x20000020, 0x00000000, 0x20001fc8,
  0x00000000, 0x00000000, 0x20000000, 0x00000000, 0x08000300, 0x20001fc8, 0xfffffff9, 0x08000304,
  0x01000003, 0x20001fc8, 0x00000000, 0x00
];

const memory = new Map();
const put = (addr, words) => words.forEach((w, i) => memory.set((addr + i * 4) >>> 0, w >>> 0));
const putBytes = (addr, bytes) => {
  for (let i = 0; i < bytes.length; i += 4) put(addr + i, [(bytes[i] | (bytes[i + 1] << 8) | (bytes[i + 2] << 16) | (bytes[i + 3] << 24)) >>> 0]);
};

// Flash: vector table, then filler that looks like Thumb code.
const thumb = [0xb580, 0xaf00, 0x4b0c, 0x681b, 0x3301, 0x4a0a, 0x6013, 0xf7ff, 0xffd1, 0x2000, 0xbd80, 0x4770, 0xbf00, 0xe7fe];
for (let a = 0; a < 0x400; a += 4) put(0x08000000 + a, [(thumb[(a / 2) % thumb.length] | (thumb[(a / 2 + 1) % thumb.length] << 16)) >>> 0]);
put(0x08000000, [0x20002000, 0x08000101, 0x08000135, 0x08000301, 0x08000139, 0x0800013d, 0x08000141, 0, 0, 0, 0, 0x08000145, 0x08000149, 0, 0x0800014d, 0x08000321]);

// SRAM: variables, a string, an RTT control block and the stack with the faulting frame.
for (let a = 0; a < 0x400; a += 4) put(0x20000000 + a, [0]);
put(0x20000000, [0x5a5a0001, 0x00000000, 0x08000200, 0x00000040]);
put(0x20000010, [48213, 0x41bc0000, 0x00000a3f, 0x00000002]); // tick_count, sensor_temp 23.5, adc_raw, app_state
const text = new Array(32).fill(0);
[...'sample target: hello\r\n'].forEach((c, i) => { text[i] = c.charCodeAt(0); });
putBytes(0x20000020, text);
putBytes(0x20000100, [...'SEGGER RTT\0\0\0\0\0\0'].map((c) => c.charCodeAt(0)));
put(0x20000110, [1, 1, 0x20000200, 0x20000300, 0x00000100, 0x0000005c, 0x0000005c, 0]);
for (let a = 0; a < 0x100; a += 4) put(0x20001f00 + a, [0xa5a5a5a5]);
put(0x20001fc8, [0x60000004, 0x00000000, 0x20000014, 0x000000ff, 0x00000000, 0x08000215, 0x08000292, 0x21000000]);

// Peripheral registers matching SAMPLE_SVD.
put(0x40000000, [0x00000001]); put(0x40000024, [0x00001a2c]); put(0x4000002c, [0x0000ffff]);
put(0x40004400, [0x000000c0, 0x00000041, 0x0000008b, 0x0000200c]);
put(0x40020000, [0xa8000400]); put(0x40020010, [0x0000c020]); put(0x40020014, [0x00000020]);
// System control block: a precise bus fault escalated to HardFault, caught at the vector.
put(0xe000ed28, [0x00008200, 0x40000000, 0x00000009, 0x60000004, 0x60000004]);

/** Words from the snapshot. Addresses outside it are an error, never zeros. */
export function sampleWords(addr, count) {
  return Array.from({ length: count }, (_, i) => {
    const a = (addr + i * 4) >>> 0;
    if (!memory.has(a)) throw new Error(`0x${a.toString(16).toUpperCase().padStart(8, '0')} is not in the sample snapshot (flash 0x08000000-0x080003FF, SRAM 0x20000000-0x200003FF, the stack and the sample peripherals).`);
    return memory.get(a);
  });
}

const reg = (name, offset, description, fields = '', extra = '') => `<register><name>${name}</name><description>${description}</description><addressOffset>${offset}</addressOffset>${extra}${fields ? `<fields>${fields}</fields>` : ''}</register>`;
const field = (name, offset, width, description, enums = '') => `<field><name>${name}</name><description>${description}</description><bitOffset>${offset}</bitOffset><bitWidth>${width}</bitWidth>${enums ? `<enumeratedValues>${enums}</enumeratedValues>` : ''}</field>`;
const en = (name, value) => `<enumeratedValue><name>${name}</name><value>${value}</value></enumeratedValue>`;
const modes = en('Input', 0) + en('Output', 1) + en('Alternate', 2) + en('Analog', 3);
const peripheral = (name, base, description, registers) => `<peripheral><name>${name}</name><description>${description}</description><baseAddress>${base}</baseAddress><registers>${registers}</registers></peripheral>`;

export const SAMPLE_SVD = `<device><name>SAMPLEM4</name><size>32</size><access>read-write</access><peripherals>
${peripheral('GPIOA', '0x40020000', 'General purpose I/O, port A', [
  reg('MODER', '0x00', 'Pin mode', [field('MODE5', 10, 2, 'Pin 5 mode', modes), field('MODE13', 26, 2, 'Pin 13 mode', modes), field('MODE14', 28, 2, 'Pin 14 mode', modes), field('MODE15', 30, 2, 'Pin 15 mode', modes)].join('')),
  reg('IDR', '0x10', 'Input data', field('ID5', 5, 1, 'Pin 5 input') + field('ID14', 14, 1, 'Pin 14 input') + field('ID15', 15, 1, 'Pin 15 input'), '<access>read-only</access>'),
  reg('ODR', '0x14', 'Output data', field('OD5', 5, 1, 'Pin 5 output', en('Low', 0) + en('High', 1)))
].join(''))}
${peripheral('TIM2', '0x40000000', 'General purpose timer', [
  reg('CR1', '0x00', 'Control 1', field('CEN', 0, 1, 'Counter enable', en('Stopped', 0) + en('Counting', 1)) + field('DIR', 4, 1, 'Direction', en('Up', 0) + en('Down', 1))),
  reg('CNT', '0x24', 'Counter'), reg('ARR', '0x2C', 'Auto-reload')
].join(''))}
${peripheral('USART2', '0x40004400', 'Serial port', [
  reg('SR', '0x00', 'Status', field('RXNE', 5, 1, 'Receive data ready') + field('TC', 6, 1, 'Transmission complete') + field('TXE', 7, 1, 'Transmit register empty')),
  reg('DR', '0x04', 'Data (reading pops the receive register)', field('DR', 0, 9, 'Data'), '<readAction>modifyExternal</readAction>'),
  reg('BRR', '0x08', 'Baud rate divider', field('FRACTION', 0, 4, 'Fraction') + field('MANTISSA', 4, 12, 'Mantissa')),
  reg('CR1', '0x0C', 'Control 1', field('RE', 2, 1, 'Receiver enable') + field('TE', 3, 1, 'Transmitter enable') + field('UE', 13, 1, 'USART enable'))
].join(''))}
</peripherals></device>`;

export const SAMPLE_WATCHES = [
  { expr: 'tick_count', type: 'u32' }, { expr: 'sensor_temp', type: 'float' },
  { expr: 'adc_raw', type: 'u16' }, { expr: 'app_state', type: 'u8' }
];
export const SAMPLE_RTT = {
  address: 0x20000100,
  up: [{ index: 0, name: 'Terminal', size: 256 }],
  down: [{ index: 0, name: 'Terminal', size: 16 }],
  text: [
    '[sample] boot: clock 84 MHz, reset cause POR',
    '[sample] uart2 ready at 115200 8N1',
    '[sample] i2c1: sensor found at 0x48',
    '[sample] tick 47000 temp=23.4 C adc=2621',
    '[sample] tick 48000 temp=23.5 C adc=2623',
    '[sample] WARN: config pointer 0x60000004 looks outside RAM',
    ''
  ].join('\n')
};
export const SAMPLE_SWO = { 0: 'ITM sample: scheduler start\nITM sample: task sensor 12 us\nITM sample: task uart 41 us\n' };
export const SAMPLE_BREAKPOINTS = [0x08000200, 0x08000280];
export const SAMPLE_WATCHPOINTS = [{ addr: 0x2000001c, size: 1, access: 'write' }];
export const SAMPLE_UNITS = { breakpoints: 6, watchpoints: 4 };

const readOnly = () => { throw new Error('Sample target: nothing can be written.'); };

/** A read-only stand-in with the parts of CmsisDapClient the views use. */
export function createSampleClient() {
  const target = {
    readWords: async (a, n) => sampleWords(a, n),
    readWord: async (a) => sampleWords(a, 1)[0],
    writeWord: async () => readOnly(),
    writeWords: async () => readOnly()
  };
  return {
    sample: true,
    info: SAMPLE_INFO,
    probe: { capabilities: SAMPLE_INFO.capabilities },
    target,
    symbols: SAMPLE_SYMBOLS,
    breakpoints: { active: SAMPLE_BREAKPOINTS },
    watchpoints: { active: SAMPLE_WATCHPOINTS },
    symbolFor: (a) => formatSymbol(SAMPLE_SYMBOLS, a),
    symbolAddress: (name) => symbolAddress(SAMPLE_SYMBOLS, name),
    readMemory: async (address, count) => sampleWords((address & ~3) >>> 0, count).map((value, i) => ({ address: ((address & ~3) + i * 4) >>> 0, value })),
    readFaultReport: (registers) => readFaultReport(target, { cpuid: SAMPLE_INFO.cpuid, registers }),
    stopSwo: async () => {}
  };
}
