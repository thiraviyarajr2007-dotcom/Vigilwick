/**
 * Critically damped spring & reduced-motion utilities aligned with Apple's
 * Designing Fluid Interfaces (damping 1.0, response 0.3–0.4s by default).
 * Interruptible: calling animateSpring on the same key/target blends from the
 * current presentation value and velocity without a "brick wall" cut.
 */

export interface SpringOptions {
  from: number;
  to: number;
  velocity?: number;
  /** Response time in seconds (default 0.35s). Lower = snappier. */
  response?: number;
  /** Damping ratio (1.0 = critically damped, no overshoot; ~0.8 = slight bounce). */
  damping?: number;
  onUpdate: (value: number) => void;
  onComplete?: () => void;
}

export interface SpringHandle {
  cancel: () => void;
  value: () => number;
  velocity: () => number;
}

export function prefersReducedMotion(): boolean {
  return typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export function spring(options: SpringOptions): SpringHandle {
  const {
    from,
    to,
    velocity: initialVelocity = 0,
    response = 0.35,
    damping = 1.0,
    onUpdate,
    onComplete,
  } = options;

  let current = from;
  let velocity = initialVelocity;
  let frame = 0;
  let cancelled = false;

  if (prefersReducedMotion() || Math.abs(to - from) < 0.0005 && Math.abs(velocity) < 0.0005) {
    current = to;
    velocity = 0;
    onUpdate(to);
    onComplete?.();
    return {
      cancel: () => {
        cancelled = true;
      },
      value: () => current,
      velocity: () => 0,
    };
  }

  // Convert Apple's (dampingRatio, response) to physical stiffness & damping
  const omega = (2 * Math.PI) / Math.max(0.05, response);
  const stiffness = omega * omega;
  const dampingCoeff = 2 * damping * omega;

  let last = performance.now();

  const step = (now: number): void => {
    if (cancelled) return;
    // Clamp dt to avoid jumps after tab switches
    const dt = Math.min(0.032, Math.max(0.001, (now - last) / 1000));
    last = now;

    // Semi-implicit Euler integration (2 substeps for stability at high stiffness)
    const substeps = 2;
    const h = dt / substeps;
    for (let i = 0; i < substeps; i += 1) {
      const displacement = current - to;
      const force = -stiffness * displacement - dampingCoeff * velocity;
      velocity += force * h;
      current += velocity * h;
    }

    onUpdate(current);

    if (Math.abs(current - to) < 0.001 && Math.abs(velocity) < 0.005) {
      current = to;
      velocity = 0;
      onUpdate(to);
      onComplete?.();
      return;
    }

    frame = window.requestAnimationFrame(step);
  };

  frame = window.requestAnimationFrame(step);

  return {
    cancel: () => {
      cancelled = true;
      if (frame) window.cancelAnimationFrame(frame);
    },
    value: () => current,
    velocity: () => velocity,
  };
}
