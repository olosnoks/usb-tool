import { describe, it, expect } from 'vitest';
import {
  runScript, runRepeated, encodeSend, buildMatcher, buildJUnit, buildCsv, buildTextReport, normalizeStep, toEscaped,
} from '../src/utils/scriptModel';
import { parseScript, stepsToScript } from '../src/utils/scriptText';
import { createRxBuffer } from '../src/utils/serialExpect';
import { appendTranscript, lampFor, summarize } from '../src/utils/scriptRunnerPanel';
import { SAMPLE_SCRIPT, createSampleDevice } from '../src/data/samples/automationSample';

function harness(device) {
  let t = 0;
  const buffer = createRxBuffer();
  const sent = [];
  const io = {
    buffer,
    now: () => t,
    sleep: async (ms) => { t += ms; },
    send: async (bytes) => {
      const text = new TextDecoder().decode(bytes);
      sent.push(text);
      const answer = device.reply(text);
      if (answer) buffer.append(answer.text);
    },
  };
  return { io, sent };
}
const bytes = (s) => Array.from(encodeSend(s.send, { lineEnding: s.lineEnding }));

describe('script text', () => {
  it('round-trips control characters, quotes, regex, modes and flow control', () => {
    const steps = [
      { id: 'a', send: 'AT\r\n', expect: 'OK', timeoutMs: 1000 },
      { id: 'b', send: '\x03\x03', expect: 'say "hi"', timeoutMs: 20 },
      { id: 'c', send: 'x', lineEnding: 'crlf', expect: 'a/b (\\d+)', expectMode: 'regex', caseSensitive: false, loopCount: 3, retries: 2, onFail: 'goto', gotoId: 'a' },
      { id: 'd', send: '', expect: 'ERR||FAIL', expectMode: 'any', caseSensitive: false, loopMode: 'until', loopCount: 4, onFail: 'continue' },
      { id: 'e', type: 'delay', value: '50' },
      { id: 'f', send: 'tail\\', expect: 'no', expectMode: 'not' },
    ].map(normalizeStep);
    const parsed = parseScript(stepsToScript(steps));
    expect(parsed.errors).toEqual([]);
    expect(parsed.steps).toHaveLength(steps.length);
    parsed.steps.forEach((s, i) => {
      expect(bytes(s)).toEqual(bytes(steps[i]));
      for (const k of ['type', 'expectMode', 'caseSensitive', 'loopMode', 'loopCount', 'retries', 'onFail']) expect(s[k]).toBe(steps[i][k]);
    });
    expect(parsed.steps[2].gotoId).toBe(parsed.steps[0].id);
    expect(new RegExp(parsed.steps[2].expect).exec('a/b 42')[1]).toBe('42');
  });

  it('reports the line of each mistake without throwing', () => {
    const { errors, steps } = parseScript(['# ok', 'send "AT', 'sned "AT"', 'send "a" expect /(/', 'delay soon', 'send "a" onfail goto 9', 'dtr 2'].join('\n'));
    expect(errors.map((e) => e.line)).toEqual([2, 3, 4, 5, 6, 7]);
    expect(errors[0].message).toMatch(/not closed/);
    expect(errors[1].message).toMatch(/unknown word "sned"/);
    expect(steps).toHaveLength(1);
  });

  it('shows control characters as escapes', () => {
    expect(toEscaped('AT\r\n\x03')).toBe('AT\\r\\n\\x03');
  });
});

describe('expect patterns', () => {
  it('decodes escapes in a text pattern', () => {
    expect(buildMatcher({ expect: 'OK\\r\\n', expectMode: 'plain' })('OK\r\n')).toBeTruthy();
  });
  it('inserts a captured variable literally into a regex', () => {
    const m = buildMatcher({ expect: 'v=${1}$', expectMode: 'regex' }, { 1: '1.5' });
    expect(m('v=1.5')).toBeTruthy();
    expect(m('v=145')).toBeNull();
  });
});

describe('single step and repeat', () => {
  const steps = [
    { id: '1', send: 'AT+CSQ', expect: 'CSQ: (\\d+)', expectMode: 'regex', timeoutMs: 50 },
    { id: '2', send: 'AT+LEVEL=${1}', expect: 'OK', timeoutMs: 50 },
  ];
  it('runs one step at a time, carrying variables', async () => {
    const h = harness(createSampleDevice());
    const first = await runScript(steps, h.io, { single: true });
    expect(first.nextIndex).toBe(1);
    expect(Object.keys(first.results)).toEqual(['1']);
    const second = await runScript(steps, h.io, { single: true, startIndex: 1, initialVars: first.vars });
    expect(second.nextIndex).toBeNull();
    expect(h.sent[1]).toBe('AT+LEVEL=21');
  });

  it('repeats the suite and tallies each step', async () => {
    let n = 0;
    const h = harness({ reply: () => (++n === 2 ? null : { text: 'OK' }) });
    const out = await runRepeated([{ id: 'x', send: 'AT', expect: 'OK', timeoutMs: 50 }], h.io, { repeat: 3, gapMs: 0 });
    expect(out.runs.map((r) => r.passed)).toEqual([true, false, true]);
    expect(out.tally.x).toEqual({ pass: 2, fail: 1 });
  });

  it('stops the series when aborted', async () => {
    let active = true;
    const h = harness({ reply: () => null });
    h.io.isActive = () => active;
    h.io.sleep = async () => { active = false; };
    const out = await runRepeated(steps, h.io, { repeat: 5 });
    expect(out.aborted).toBe(true);
    expect(out.runs).toHaveLength(1);
  });
});

describe('sample device', () => {
  it('gives the advertised dry run: 7 pass, 1 fails', async () => {
    const { steps, errors } = parseScript(SAMPLE_SCRIPT);
    expect(errors).toEqual([]);
    const out = await runScript(steps, harness(createSampleDevice()).io);
    expect(summarize(steps, out.results)).toEqual({ passed: 7, failed: 1, pending: 0 });
    expect(out.results.s4.iterations).toHaveLength(3);
  });
});

describe('reports and panel helpers', () => {
  const steps = [normalizeStep({ id: '1', send: 'AT\r\n', expect: 'OK' }), normalizeStep({ id: '2', send: 'B', expect: 'OK' })];
  const results = { 1: { status: 'fail', timeMs: 12, error: 'expected "OK" timed out' } };

  it('writes JUnit, CSV and text reports', () => {
    const xml = buildJUnit('S', steps, results);
    expect(xml).toContain('tests="2" failures="1" errors="0" skipped="1"');
    expect(xml).toContain('name="#1 AT\\r\\n"');
    expect(buildCsv(steps, results)).toContain('1,send,AT\\r\\n,OK,plain,fail');
    const text = buildTextReport({
      suite: 'S', steps, results, simulated: true,
      summary: { passed: 0, failed: 1, pending: 1, durationMs: 12, runs: 1, runsPassed: 0 },
      transcript: [{ t: 3, dir: 'tx', bytes: [65, 13] }],
    });
    expect(text).toContain('SIMULATED');
    expect(text).toContain('FAIL     #1');
    expect(text).toContain('TX   A\\r');
  });

  it('joins received chunks up to a line end', () => {
    let list = [];
    for (const b of [[79], [75, 10], [62]]) list = appendTranscript(list, { t: 0, dir: 'rx', step: 1, bytes: b });
    expect(list.map((e) => e.bytes)).toEqual([[79, 75, 10], [62]]);
  });

  it('lamp: offline without a port, SAMPLE in sample mode', () => {
    expect(lampFor({ isConnected: false, outcome: 'passed' })).toEqual({ state: 'offline', label: 'NO PORT' });
    expect(lampFor({ sample: true, isConnected: true }).label).toBe('SAMPLE');
    expect(lampFor({ isConnected: true, run: { index: 1 }, total: 4 })).toEqual({ state: 'busy', label: 'RUNNING 2/4' });
  });
});
