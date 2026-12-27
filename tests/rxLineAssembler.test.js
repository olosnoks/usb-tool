import { describe, it, expect } from 'vitest';
import { createLineAssembler } from '../src/utils/rxLineAssembler.js';

describe('createLineAssembler', () => {
  it('joins a line split across chunks', () => {
    const a = createLineAssembler();
    expect(a.push('temp:2')).toEqual([]);
    expect(a.push('4.5\n')).toEqual(['temp:24.5']);
  });

  it('treats CR, LF and CRLF as one line end, also split across chunks', () => {
    const a = createLineAssembler();
    expect(a.push('a\r')).toEqual(['a']);
    expect(a.push('\nb\nc\rd\r\n')).toEqual(['b', 'c', 'd']);
  });

  it('keeps empty lines and repeats identical chunks', () => {
    const a = createLineAssembler();
    expect(a.push('x\n\n')).toEqual(['x', '']);
    expect(a.push('x\n')).toEqual(['x']);
    expect(a.push('x\n')).toEqual(['x']);
  });

  it('cuts a line that exceeds maxLen', () => {
    const a = createLineAssembler({ maxLen: 4 });
    expect(a.push('abcdefghij')).toEqual(['abcd', 'efgh']);
    expect(a.flush()).toEqual(['ij']);
  });

  it('flushes the remainder once and resets', () => {
    const a = createLineAssembler();
    a.push('partial');
    expect(a.flush()).toEqual(['partial']);
    expect(a.flush()).toEqual([]);
    a.push('dropped');
    a.reset();
    expect(a.push('new\n')).toEqual(['new']);
  });
});
