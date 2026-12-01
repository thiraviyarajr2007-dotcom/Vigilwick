import { clip } from './testimony';
import type { Metrics, PlanStep, RepoSnapshot } from './types';

/**
 * Three steps, always. Each carries the metric it was derived from, so the
 * certificate can never present advice without provenance.
 */
export function planFor(s: RepoSnapshot, m: Metrics): PlanStep[] {
  const steps: PlanStep[] = [];

  const oldest = [...s.issues]
    .filter((i) => i.state === 'open')
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.number - b.number)[0];

  if (oldest) {
    steps.push({
      step: `Answer or close #${oldest.number}, "${clip(oldest.title, 64)}", open since ${oldest.createdAt}.`,
      basis: `median open issue age ${m.medianOpenIssueAgeDays}d`,
    });
  }

  const top = [...s.contributors].sort(
    (a, b) => b.commits - a.commits || a.login.localeCompare(b.login),
  )[0];

  if (top) {
    steps.push({
      step: `Ask ${top.login} for a maintainer handoff \u2014 their last recorded commit was ${
        top.lastCommitAt ?? 'before the window'
      }.`,
      basis: `${m.inactiveTopContributors} of the top five are silent`,
    });
  }

  if (m.staleOpenPrs > 0) {
    steps.push({
      step: `Triage ${m.staleOpenPrs} pull request${m.staleOpenPrs === 1 ? '' : 's'} older than 180 days.`,
      basis: `${m.staleOpenPrs} stale open PRs`,
    });
  }

  if (steps.length < 3) {
    steps.push({
      step: `Cut a release from the last green commit on ${s.repo.defaultBranch}.`,
      basis: `${m.daysSinceRelease}d since the last release`,
    });
  }

  if (steps.length < 3) {
    steps.push({
      step: 'Write a maintenance note in the README so the next visitor knows the project is dormant.',
      basis: `${m.daysSincePush}d since the last commit`,
    });
  }

  if (steps.length < 3) {
    steps.push({
      step: 'If no maintainer comes forward, archive the repository so forks can be found from the original page.',
      basis: `${m.openIssues} open issues, ${m.contributorsActive} active contributors`,
    });
  }

  return steps.slice(0, 3);
}
