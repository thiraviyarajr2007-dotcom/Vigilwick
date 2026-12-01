import { describe, expect, it } from 'vitest';
import {
  IDLE_MS,
  LINE_MS,
  MAX_TICK_MS,
  OUT_AFTER_MS,
  initialVigil,
  reduce,
  witnessLine,
} from '../index';
import type { VigilState } from '../index';

function litVigil(lines = 5): VigilState {
  return reduce(initialVigil(), { type: 'START', at: 0 }, lines);
}

function tick(state: VigilState, at: number, lines = 5, deltaMs = MAX_TICK_MS): VigilState {
  return reduce(state, { type: 'TICK', at, deltaMs }, lines);
}

describe('the vigil', () => {
  it('starts idle and lights once', () => {
    const s = litVigil();
    expect(s.evidence).toBe('lit');
    expect(s.litAt).toBe(0);
    const again = reduce(s, { type: 'START', at: 500 }, 5);
    expect(again).toBe(s);
  });

  it('does not advance while the flame is out or idle', () => {
    const idle = tick(initialVigil(), 1000);
    expect(idle.delivered).toBe(0);
    expect(idle.totalLitMs).toBe(0);
  });

  it(`delivers one line per ${LINE_MS} ms of attention`, () => {
    let s = litVigil();
    for (let i = 1; i <= 4; i += 1) s = tick(s, i * 1000);
    expect(s.delivered).toBe(0);
    s = tick(s, 4500);
    expect(s.delivered).toBe(1);
    // 5000 ms of attention: one full line, 500 ms already banked toward the next.
    expect(s.lineProgressMs).toBe(500);
  });

  it('clamps a burst delta instead of granting free reading', () => {
    const s = tick(litVigil(), 60_000, 5, 60_000);
    expect(s.delivered).toBe(0);
    expect(s.totalLitMs).toBe(MAX_TICK_MS);
  });

  it('marks completion at the moment the last line is delivered', () => {
    let s = litVigil(2);
    for (let t = 1000; t <= 9000; t += 1000) s = tick(s, t, 2);
    expect(s.delivered).toBe(2);
    expect(s.completedAt).toBe(9000);
    const after = tick(s, 12_000, 2);
    expect(after.delivered).toBe(2);
    expect(after.completedAt).toBe(9000);
  });

  it('gutters when attention is lost, and relights when it returns', () => {
    const s = reduce(litVigil(), { type: 'ATTENTION_LOST', at: 1000, reason: 'idle' }, 5);
    expect(s.evidence).toBe('guttering');
    expect(s.gutteredAt).toBe(1000);
    expect(s.interruptions).toEqual([{ at: 1000, reason: 'idle' }]);
    const back = reduce(s, { type: 'ATTENTION_RETURNED', at: 2000 }, 5);
    expect(back.evidence).toBe('lit');
    expect(back.gutteredAt).toBeNull();
    expect(back.interruptions).toHaveLength(1);
  });

  it('goes out after a minute of absence, and the vigil can be relit', () => {
    const guttering = reduce(litVigil(), { type: 'ATTENTION_LOST', at: 0, reason: 'hidden' }, 5);
    const early = tick(guttering, OUT_AFTER_MS - 1);
    expect(early.evidence).toBe('guttering');
    const out = tick(guttering, OUT_AFTER_MS);
    expect(out.evidence).toBe('out');
    expect(out.delivered).toBe(0);
    const relit = reduce(out, { type: 'RELIGHT', at: OUT_AFTER_MS + 800 }, 5);
    expect(relit.evidence).toBe('lit');
    expect(relit.delivered).toBe(0);
  });

  it('ignores RELEASE while the flame is idle', () => {
    const s = reduce(initialVigil(), { type: 'RELEASE', at: 10 }, 5);
    expect(s.released).toBe(true);
    expect(s.evidence).toBe('idle');
  });

  it('ignores attention events while released', () => {
    const s = reduce(litVigil(), { type: 'RELEASE', at: 100 }, 5);
    const lost = reduce(s, { type: 'ATTENTION_LOST', at: 200, reason: 'blur' }, 5);
    expect(lost).toBe(s);
  });

  it('has a defined idle threshold below the out threshold', () => {
    expect(IDLE_MS).toBeLessThan(OUT_AFTER_MS);
  });
});

describe('witness line', () => {
  it('reads as a sentence', () => {
    const s = litVigil();
    expect(witnessLine(s)).toBe('kept the vigil 0s · never guttered');
  });

  it('counts gutters in words', () => {
    let s = litVigil();
    s = reduce(s, { type: 'ATTENTION_LOST', at: 100, reason: 'idle' }, 5);
    s = reduce(s, { type: 'ATTENTION_RETURNED', at: 200 }, 5);
    expect(witnessLine(s)).toContain('guttered once');
    s = reduce(s, { type: 'ATTENTION_LOST', at: 300, reason: 'hidden' }, 5);
    s = reduce(s, { type: 'ATTENTION_RETURNED', at: 400 }, 5);
    expect(witnessLine(s)).toContain('guttered 2 times');
  });

  it('formats the duration in minutes and seconds', () => {
    let s = litVigil(100);
    for (let t = 1000; t <= 65_000; t += 1000) s = tick(s, t, 100);
    expect(witnessLine(s)).toContain('1m 05s');
  });
});
