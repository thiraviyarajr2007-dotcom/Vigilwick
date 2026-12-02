import { causeFor } from './cause';
import { metricsFor } from './metrics';
import { planFor } from './plan';
import { testimonyFor } from './testimony';
import { verdictFor } from './verdict';
import { vitalityFor } from './vitality';
import type { Reading, RepoSnapshot } from './types';

export function computeReading(s: RepoSnapshot): Reading {
  const metrics = metricsFor(s);
  const verdict = verdictFor(metrics);
  const { cause, evidence } = causeFor(metrics);
  return {
    snapshot: s,
    metrics,
    verdict,
    cause,
    evidence,
    vitality: vitalityFor(metrics),
    testimony: testimonyFor(s),
    plan: planFor(s, metrics),
  };
}

export * from './types';
export { daysBetween, toDay } from './dates';
export { metricsFor, median, latestCommitRecord } from './metrics';
export { verdictFor, SEVERITY, VERDICT_DAYS } from './verdict';
export { causeFor, CAUSE_LABEL } from './cause';
export { vitalityFor } from './vitality';
export { testimonyFor, normalize, repoUrl, clip, QUOTE_LABEL } from './testimony';
export { planFor } from './plan';
export { revivalKit } from './kit';
export {
  analyzeRepository,
  assessCoverage,
  detectDeprecation,
  discoverContributions,
  sanitizeUntrustedText,
  type AnalysisProvenance,
  type ContributionOpportunity,
  type DeprecationSignal,
  type EvidenceCoverage,
  type EvidenceLevel,
  type IntelligentRecommendation,
  type RepositoryIntelligence,
  type RevivalPosture,
} from './intelligence';
export * from './vigil';
