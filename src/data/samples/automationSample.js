// Sample device for the Test Runner: an invented modem that answers from a
// fixed table, so a suite can be dry-run without a port. Nothing here is real.

export const SAMPLE_SUITE_NAME = 'Sample: modem bring-up';

export const SAMPLE_SCRIPT = [
  '# Dry run against the sample device: 7 steps pass, 1 fails',
  'send "AT" eol crlf expect "OK" timeout 1000',
  'send "ATI" eol crlf expect /Revision: (\\S+)/ timeout 1000',
  'send "AT+CSQ" eol crlf expect /\\+CSQ: (\\d+),/ timeout 1000',
  'send "AT+CREG?" eol crlf expect ",1" timeout 600 until 5',
  'send "AT+CGATT?" eol crlf expect "+CGATT: 1" timeout 1500 onfail continue',
  'delay 400',
  'send "AT+LEVEL=${1}" eol crlf expect "OK" timeout 1000',
  'send "AT+CPIN?" eol crlf expect-not "ERROR" timeout 500',
].join('\n');

/** A fresh sample device. reply(sentText) -> { text, delayMs } or null (silence). */
export function createSampleDevice() {
  let registrationPolls = 0;
  const table = [
    [/^AT\r?\n?$/, () => 'OK\r\n'],
    [/^ATE0/, () => 'OK\r\n'],
    [/^ATI/, () => 'Sample Modem\r\nRevision: 1.0.0-sample\r\nOK\r\n'],
    [/^AT\+CSQ/, () => '+CSQ: 21,99\r\nOK\r\n'],
    // Registers on the network at the third poll.
    [/^AT\+CREG\?/, () => `+CREG: 0,${++registrationPolls < 3 ? 2 : 1}\r\nOK\r\n`],
    [/^AT\+CGATT\?/, () => '+CGATT: 0\r\nOK\r\n'],
    [/^AT\+LEVEL=\d+/, () => 'OK\r\n'],
    [/^AT\+CPIN\?/, () => '+CPIN: READY\r\nOK\r\n'],
    // Just enough for the MicroPython and U-Boot presets.
    [/^\x03/, () => '\r\n>>> '],
    [/^import sys/, () => 'esp32\r\n>>> '],
    [/^ {3}/, () => '\r\n=> '],
    [/^version/, () => 'U-Boot 2024.01 (sample)\r\n=> '],
  ];
  return {
    reply(sent) {
      const hit = table.find(([re]) => re.test(sent));
      return hit ? { text: hit[1](), delayMs: 140 } : null;
    },
  };
}
