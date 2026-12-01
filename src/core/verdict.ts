import type { Metrics, Verdict } from './types';

export const VERDICT_DAYS = { dormant: 180, dying: 365, dead: 730 } as const;

export const SEVERITY: Record<Verdict, number> = {
  alive: 0,
  dormant: 1,
  dying: 2,
  dead: 3,
  buried: 4,
};

export function verdictFor(m: Metrics): Verdict {
  if (m.archived) return 'buried';
  if (m.daysSincePush >= VERDICT_DAYS.dead) return 'dead';
  if (m.daysSincePush >= VERDICT_DAYS.dying) return 'dying';
  if (m.daysSincePush >= VERDICT_DAYS.dormant) return 'dormant';
  return 'alive';
}

export function isTerminal(v: Verdict): boolean {
  return v === 'buried';
}
