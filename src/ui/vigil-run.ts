import { IDLE_MS, initialVigil, reduce } from '../core';
import type { VigilState } from '../core';

const TICK_MS = 250;

export interface VigilRun {
  state(): VigilState;
  relight(): void;
  pause(): void;
  resume(): void;
  release(): VigilState;
  stop(): void;
}

export type VigilListener = (state: VigilState, now: number) => void;

export interface VigilStartOptions {
  initialDelivered?: number;
  initialLitMs?: number;
}

/**
 * Runs the attention ritual in real time. The reducer stays pure; this file
 * only converts the browser's clock and events into its vocabulary.
 */
export function startVigil(
  lineCount: number,
  onChange: VigilListener,
  options: VigilStartOptions = {},
): VigilRun {
  const t0 = performance.now();
  const base = initialVigil();
  if (options.initialDelivered && options.initialDelivered > 0) {
    base.delivered = Math.min(lineCount, options.initialDelivered);
  }
  if (options.initialLitMs && options.initialLitMs > 0) {
    base.totalLitMs = options.initialLitMs;
  }
  let state = reduce(base, { type: 'START', at: t0 }, lineCount);
  let lastTick = t0;
  let lastActivity = t0;
  let stopped = false;
  let manuallyPaused = false;
  const cleanups: Array<() => void> = [];

  const emit = (): void => onChange(state, performance.now());

  const tick = window.setInterval(() => {
    if (stopped) return;
    const now = performance.now();
    const delta = now - lastTick;
    lastTick = now;

    if (state.evidence === 'lit' && now - lastActivity >= IDLE_MS) {
      state = reduce(state, { type: 'ATTENTION_LOST', at: now, reason: 'idle' }, lineCount);
    }
    state = reduce(state, { type: 'TICK', at: now, deltaMs: delta }, lineCount);
    emit();
  }, TICK_MS);

  const activity = (event?: Event): void => {
    if (manuallyPaused) return;
    if (event?.target instanceof Element && event.target.closest('#pause-toggle')) {
      return;
    }
    lastActivity = performance.now();
    if (state.evidence === 'guttering') {
      state = reduce(state, { type: 'ATTENTION_RETURNED', at: lastActivity }, lineCount);
      emit();
    }
  };

  const hidden = (): void => {
    if (document.visibilityState !== 'hidden') return;
    if (state.evidence !== 'lit') return;
    state = reduce(state, { type: 'ATTENTION_LOST', at: performance.now(), reason: 'hidden' }, lineCount);
    emit();
  };

  const visible = (): void => {
    lastActivity = performance.now();
    activity();
  };

  const blurred = (): void => {
    if (state.evidence !== 'lit') return;
    state = reduce(state, { type: 'ATTENTION_LOST', at: performance.now(), reason: 'blur' }, lineCount);
    emit();
  };

  const focused = (): void => {
    lastActivity = performance.now();
    activity();
  };

  window.addEventListener('pointerdown', activity, { passive: true });
  window.addEventListener('keydown', activity);
  window.addEventListener('pointermove', activity, { passive: true });
  window.addEventListener('scroll', activity, { passive: true });
  document.addEventListener('visibilitychange', hidden);
  document.addEventListener('visibilitychange', visible);
  window.addEventListener('blur', blurred);
  window.addEventListener('focus', focused);
  cleanups.push(() => {
    window.removeEventListener('pointerdown', activity);
    window.removeEventListener('keydown', activity);
    window.removeEventListener('pointermove', activity);
    window.removeEventListener('scroll', activity);
    document.removeEventListener('visibilitychange', hidden);
    document.removeEventListener('visibilitychange', visible);
    window.removeEventListener('blur', blurred);
    window.removeEventListener('focus', focused);
  });

  emit();

  return {
    state: () => state,
    relight() {
      if (state.evidence !== 'out') return;
      manuallyPaused = false;
      state = reduce(state, { type: 'RELIGHT', at: performance.now() }, lineCount);
      lastActivity = performance.now();
      lastTick = performance.now();
      emit();
    },
    pause() {
      if (state.evidence !== 'lit') return;
      manuallyPaused = true;
      state = reduce(state, { type: 'ATTENTION_LOST', at: performance.now(), reason: 'blur' }, lineCount);
      emit();
    },
    resume() {
      manuallyPaused = false;
      if (state.evidence === 'guttering') {
        lastActivity = performance.now();
        lastTick = performance.now();
        state = reduce(state, { type: 'ATTENTION_RETURNED', at: lastActivity }, lineCount);
        emit();
      } else if (state.evidence === 'out') {
        lastActivity = performance.now();
        lastTick = performance.now();
        state = reduce(state, { type: 'RELIGHT', at: lastActivity }, lineCount);
        emit();
      }
    },
    release() {
      state = reduce(state, { type: 'RELEASE', at: performance.now() }, lineCount);
      emit();
      return state;
    },
    stop() {
      stopped = true;
      window.clearInterval(tick);
      for (const cleanup of cleanups) cleanup();
    },
  };
}
