/**
 * Made-up crash log for the Crash & Panic Alerts sample mode. It stitches several
 * kinds of failure together so every panel has something to show; it did not come
 * from any device. `atMs` is the offset from the start of the replay.
 */
const boot = (code, name) => `rst:${code} (${name}),boot:0x13 (SPI_FAST_FLASH_BOOT)\n`;

export const SAMPLE_CHUNKS = [
  { atMs: 0, text: `${boot('0x1', 'POWERON_RESET')}I (312) app: demo firmware 1.0.0\nI (318) app: starting sensor task\nI (1320) sensor: temp=21.4 humidity=40\n` },
  {
    atMs: 8420,
    text: `I (8412) net: packet received, 24 bytes
Guru Meditation Error: Core  1 panic'ed (LoadProhibited). Exception was unhandled.

Core  1 register dump:
PC      : 0x400d1824  PS      : 0x00060030  A0      : 0x800d195c  A1      : 0x3ffb1d90
A2      : 0x00000000  A3      : 0x3ffb1dc0  A4      : 0x00000001  A5      : 0x00000000
EXCVADDR: 0x00000004  EXCCAUSE: 0x0000001c

Backtrace: 0x400d1821:0x3ffb1d90 0x400d1959:0x3ffb1db0 0x400d2a10:0x3ffb1de0 0x40085b3d:0x3ffb1e00

Rebooting...
`
  },
  { atMs: 9050, text: `${boot('0xc', 'SW_CPU_RESET')}I (318) app: starting sensor task\n` },
  {
    atMs: 21730,
    text: `E (12410) task_wdt: Task watchdog got triggered. The following tasks did not reset the watchdog in time:
E (12410) task_wdt:  - IDLE0 (CPU 0)
E (12410) task_wdt: Tasks currently running:
E (12410) task_wdt: CPU 0: sensor_task
`
  },
  { atMs: 23900, text: `${boot('0x8', 'TG1WDT_SYS_RESET')}I (318) app: starting sensor task\n` },
  { atMs: 31040, text: 'I (6900) radio: transmit at full power\nBrownout detector was triggered\n' },
  { atMs: 31500, text: `${boot('0xc', 'SW_CPU_RESET')}I (318) app: starting sensor task\n` },
  {
    atMs: 44210,
    text: `I (12700) log: formatting report
***ERROR*** A stack overflow in task logger has been detected.
Backtrace: 0x40085b3d:0x3ffb4c10 0x400d2a10:0x3ffb4c40
`
  },
  {
    atMs: 58600,
    text: `[motor-board] step 1200 of 4000
[motor-board] *** HardFault ***
CFSR: 0x00008200  HFSR: 0x40000000  BFAR: 0x20030000
PC : 0x08001a34  LR : 0x080019f1  SP : 0x2001ffa0
`
  },
  { atMs: 66150, text: '[motor-board] queue depth 17\nassert failed: queue_push queue.c:88 (q->count < QUEUE_LEN)\nabort() was called at PC 0x400d2a12 on core 0\n' }
];

/** Stand-in for a loaded ELF while the sample is shown. */
export const SAMPLE_SYMBOLS = [
  { name: 'HAL_SPI_Transfer', addr: 0x08001a00, size: 0x80 },
  { name: 'motor_step', addr: 0x080019a0, size: 0x60 },
  { name: 'vTaskSwitchContext', addr: 0x40085b00, size: 0x100 },
  { name: 'parse_packet', addr: 0x400d1800, size: 0x100 },
  { name: 'net_rx_task', addr: 0x400d1900, size: 0x100 },
  { name: 'queue_push', addr: 0x400d2a00, size: 0x80 }
].sort((a, b) => a.addr - b.addr);
