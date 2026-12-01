import { prefersReducedMotion, spring, type SpringHandle } from './spring';

export interface HoldOptions {
  onComplete: () => void;
  durationMs?: number;
}

const HYSTERESIS_PX = 14;

/**
 * Press and keep. Responds immediately on pointer-down, tracks pointer capture
 * with hysteresis, drains via a critically damped spring when released early
 * (so re-grabbing mid-drain is seamless), and offers an accessible single-press
 * fallback when prefers-reduced-motion is active.
 */
export function bindHold(button: HTMLElement, options: HoldOptions): () => void {
  const duration = options.durationMs ?? 800;
  let startedAt: number | null = null;
  let startFraction = 0;
  let currentFraction = 0;
  let frame = 0;
  let drainSpring: SpringHandle | null = null;
  let activePointerId: number | null = null;
  let completed = false;
  let resetTimer = 0;

  const paint = (fraction: number): void => {
    currentFraction = Math.max(0, Math.min(1, fraction));
    button.style.setProperty('--fill', String(currentFraction));
    button.dataset.full = currentFraction >= 0.98 ? 'true' : 'false';
    const meter = button.querySelector<HTMLElement>('[data-meter]');
    if (meter) meter.setAttribute('aria-valuenow', String(Math.round(currentFraction * 100)));
  };

  const stopAnimations = (): void => {
    if (frame) {
      window.cancelAnimationFrame(frame);
      frame = 0;
    }
    if (drainSpring) {
      drainSpring.cancel();
      drainSpring = null;
    }
    if (resetTimer) {
      window.clearTimeout(resetTimer);
      resetTimer = 0;
    }
  };

  const step = (now: number): void => {
    if (startedAt === null) return;
    const elapsed = now - startedAt;
    const fraction = startFraction + elapsed / duration;
    paint(fraction);
    if (fraction >= 1) {
      if (!completed) {
        completed = true;
        startedAt = null;
        button.dataset.holding = 'false';
        resetTimer = window.setTimeout(() => {
          drainSpring = spring({
            from: 1,
            to: 0,
            response: 0.28,
            damping: 1.0,
            onUpdate: paint,
            onComplete: () => {
              completed = false;
              drainSpring = null;
            },
          });
        }, 180);
        options.onComplete();
      }
      return;
    }
    frame = window.requestAnimationFrame(step);
  };

  const begin = (event: Event): void => {
    if (startedAt !== null || completed) return;
    if (event instanceof KeyboardEvent) {
      if (event.key !== ' ' && event.key !== 'Enter') return;
      if (event.repeat) return;
    }
    if (event.cancelable) event.preventDefault();

    // Reduced-motion / accessible alternative: single press or Enter/Space commits immediately
    if (prefersReducedMotion()) {
      completed = true;
      paint(1);
      button.dataset.holding = 'false';
      options.onComplete();
      resetTimer = window.setTimeout(() => {
        paint(0);
        completed = false;
      }, 120);
      return;
    }

    stopAnimations();

    if (event instanceof PointerEvent) {
      activePointerId = event.pointerId;
      try {
        button.setPointerCapture(event.pointerId);
      } catch {
        // Ignore if pointer capture is unsupported in synthetic test environments
      }
    }

    // Interruptible: resume from current presentation value if mid-drain!
    startFraction = currentFraction;
    startedAt = performance.now();
    button.dataset.holding = 'true';
    frame = window.requestAnimationFrame(step);
  };

  const end = (event?: Event): void => {
    if (event instanceof PointerEvent && activePointerId !== null && event.pointerId !== activePointerId) {
      return;
    }
    if (activePointerId !== null && event instanceof PointerEvent) {
      try {
        if (button.hasPointerCapture(activePointerId)) {
          button.releasePointerCapture(activePointerId);
        }
      } catch {
        // Ignore
      }
      activePointerId = null;
    }

    if (startedAt === null) return;
    window.cancelAnimationFrame(frame);
    frame = 0;
    startedAt = null;
    button.dataset.holding = 'false';
    if (completed) return;

    // Critically damped spring drain from current presentation value
    drainSpring = spring({
      from: currentFraction,
      to: 0,
      velocity: -0.4,
      response: 0.32,
      damping: 1.0,
      onUpdate: paint,
      onComplete: () => {
        drainSpring = null;
      },
    });
  };

  const onPointerMove = (event: PointerEvent): void => {
    if (startedAt === null || activePointerId !== event.pointerId) return;
    const rect = button.getBoundingClientRect();
    const outX = event.clientX < rect.left - HYSTERESIS_PX || event.clientX > rect.right + HYSTERESIS_PX;
    const outY = event.clientY < rect.top - HYSTERESIS_PX || event.clientY > rect.bottom + HYSTERESIS_PX;
    if (outX || outY) {
      end(event);
    }
  };

  button.addEventListener('pointerdown', begin);
  button.addEventListener('pointermove', onPointerMove);
  button.addEventListener('pointerup', end);
  button.addEventListener('pointercancel', end);
  button.addEventListener('keydown', begin);
  button.addEventListener('keyup', end);
  button.addEventListener('blur', end);

  return () => {
    stopAnimations();
    button.removeEventListener('pointerdown', begin);
    button.removeEventListener('pointermove', onPointerMove);
    button.removeEventListener('pointerup', end);
    button.removeEventListener('pointercancel', end);
    button.removeEventListener('keydown', begin);
    button.removeEventListener('keyup', end);
    button.removeEventListener('blur', end);
  };
}
