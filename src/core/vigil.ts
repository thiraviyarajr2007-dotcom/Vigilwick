export type Evidence = 'idle' | 'lit' | 'guttering' | 'out';

export type VigilEvent =
  | { type: 'START'; at: number }
  | { type: 'ATTENTION_LOST'; at: number; reason: 'hidden' | 'idle' | 'blur' }
  | { type: 'ATTENTION_RETURNED'; at: number }
  | { type: 'TICK'; at: number; deltaMs: number }
  | { type: 'RELIGHT'; at: number }
  | { type: 'RELEASE'; at: number };

export interface Interruption {
  at: number;
  reason: string;
}

export interface VigilState {
  evidence: Evidence;
  delivered: number;
  lineProgressMs: number;
  released: boolean;
  litAt: number | null;
  totalLitMs: number;
  interruptions: Interruption[];
  gutteredAt: number | null;
  completedAt: number | null;
}

export const LINE_MS = 4500;
export const IDLE_MS = 25_000;
export const OUT_AFTER_MS = 60_000;
export const MAX_TICK_MS = 1000;

export function initialVigil(): VigilState {
  return {
    evidence: 'idle',
    delivered: 0,
    lineProgressMs: 0,
    released: false,
    litAt: null,
    totalLitMs: 0,
    interruptions: [],
    gutteredAt: null,
    completedAt: null,
  };
}

function lit(state: VigilState, at: number): VigilState {
  return {
    ...state,
    evidence: 'lit',
    litAt: state.litAt ?? at,
    gutteredAt: null,
  };
}

export function reduce(
  state: VigilState,
  event: VigilEvent,
  lineCount: number,
): VigilState {
  switch (event.type) {
    case 'START':
      return state.evidence === 'idle' ? lit(state, event.at) : state;

    case 'ATTENTION_LOST': {
      if (state.evidence !== 'lit' || state.released) return state;
      return {
        ...state,
        evidence: 'guttering',
        gutteredAt: event.at,
        interruptions: [...state.interruptions, { at: event.at, reason: event.reason }],
      };
    }

    case 'ATTENTION_RETURNED':
      return state.evidence === 'guttering' ? lit(state, event.at) : state;

    case 'RELIGHT':
      return state.evidence === 'out' ? lit(state, event.at) : state;

    case 'RELEASE':
      return {
        ...state,
        released: true,
        evidence: state.evidence === 'guttering' || state.evidence === 'out' ? 'lit' : state.evidence,
        gutteredAt: null,
      };

    case 'TICK': {
      if (state.evidence === 'guttering' && state.gutteredAt !== null) {
        if (event.at - state.gutteredAt >= OUT_AFTER_MS) {
          return { ...state, evidence: 'out' };
        }
        return state;
      }
      if (state.evidence !== 'lit') return state;
      if (state.delivered >= lineCount) {
        return state.completedAt === null ? { ...state, completedAt: event.at } : state;
      }

      const delta = Math.min(MAX_TICK_MS, Math.max(0, event.deltaMs));
      let delivered = state.delivered;
      let progress = state.lineProgressMs + delta;
      let completedAt = state.completedAt;

      while (progress >= LINE_MS && delivered < lineCount) {
        progress -= LINE_MS;
        delivered += 1;
      }
      if (delivered >= lineCount) {
        progress = 0;
        completedAt = completedAt ?? event.at;
      }

      return {
        ...state,
        delivered,
        lineProgressMs: progress,
        totalLitMs: state.totalLitMs + delta,
        completedAt,
      };
    }

    default:
      return state;
  }
}

export function witnessLine(s: VigilState): string {
  const total = Math.round(s.totalLitMs / 1000);
  const m = Math.floor(total / 60);
  const sec = total % 60;
  const duration = m > 0 ? `${m}m ${String(sec).padStart(2, '0')}s` : `${sec}s`;
  const gutter = s.interruptions.length;
  const times =
    gutter === 0 ? 'never guttered' : gutter === 1 ? 'guttered once' : `guttered ${gutter} times`;
  return `kept the vigil ${duration} · ${times}`;
}
