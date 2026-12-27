/**
 * String line assembler for serial consumers that already hold decoded text.
 *
 * A thin adapter over `rxLines.js` (one place owns the CR / LF / CRLF rules). Feed it the
 * output of one streaming TextDecoder:
 *   push(chunk)  -> complete lines (CR, LF and CRLF all end a line, also across chunks)
 *   flush()      -> the unterminated remainder as [line], or [] when there is none
 *   reset()      -> drop any carried text
 * A line longer than `maxLen` characters is emitted in pieces instead of growing forever.
 */
import { createLineAssembler as createByteAssembler } from './rxLines.js';

export function createLineAssembler({ maxLen = 4096 } = {}) {
  const inner = createByteAssembler({ maxLine: maxLen });
  const texts = (lines) => lines.map((l) => l.text);
  return {
    push: (chunk) => texts(inner.push(String(chunk ?? ''), 0)),
    flush: () => texts(inner.flush()),
    reset: () => inner.reset(),
  };
}
