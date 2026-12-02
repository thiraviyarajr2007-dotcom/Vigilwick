// src/core/cause.ts
function causeFor(m) {
	if (m.archived) return {
		cause: "archived",
		evidence: "the repository is archived by its owner and accepts no further commits"
	};
	if (m.medianOpenIssueAgeDays >= 180 && m.inactiveTopContributors >= 1) return {
		cause: "maintainer-exhaustion",
		evidence: `observed signal suggests possible maintainer exhaustion: open issues are ${m.medianOpenIssueAgeDays} days old at the median, and ${m.inactiveTopContributors} of the top five contributors have no recorded commit in 365 days or more`
	};
	if (m.staleOpenPrs >= 3 && m.daysSinceRelease !== null && m.daysSinceRelease >= 365) return {
		cause: "stalled-release",
		evidence: `${m.staleOpenPrs} pull requests have waited more than 180 days, and the last release was ${m.daysSinceRelease} days ago`
	};
	if (m.daysSincePush >= 365) return {
		cause: "silent-abandonment",
		evidence: `no repository push in ${m.daysSincePush} days, with ${m.openIssues} sampled issues still open`
	};
	return {
		cause: "unknown",
		evidence: "the record does not support a cause"
	};
}
const CAUSE_LABEL = {
	archived: "archived by its owner",
	"maintainer-exhaustion": "maintainer exhaustion",
	"stalled-release": "stalled release",
	"silent-abandonment": "silent abandonment",
	unknown: "undetermined"
};
// src/core/dates.ts
const MS_PER_DAY = 864e5;
/**
* Civil date (YYYY-MM-DD) to an integer day number.
* Date.UTC is used only as a calendar conversion; no timezone can enter.
*/
function toDay(iso) {
	const parts = iso.slice(0, 10).split("-");
	const y = Number(parts[0]);
	const m = Number(parts[1]);
	const d = Number(parts[2]);
	if (!Number.isFinite(y) || !Number.isFinite(m) || !Number.isFinite(d)) return 0;
	return Math.floor(Date.UTC(y, m - 1, d) / MS_PER_DAY);
}
/** Whole days from `from` to `to`. Future intervals clamp to 0. */
function daysBetween(from, to) {
	return Math.max(0, toDay(to) - toDay(from));
}
// src/core/metrics.ts
function latestCommitRecord(s) {
	return s.commits.filter((c) => /^\d{4}-\d{2}-\d{2}$/.test(c.at) && c.at <= s.capturedAt).sort((a, b) => b.at.localeCompare(a.at))[0];
}
const DAY = 365;
function median(xs) {
	if (xs.length === 0) return 0;
	const s = [...xs].sort((a, b) => a - b);
	const mid = Math.floor(s.length / 2);
	if (s.length % 2 === 1) return s[mid] ?? 0;
	return Math.floor(((s[mid - 1] ?? 0) + (s[mid] ?? 0)) / 2);
}
function topContributors(contributors) {
	return [...contributors].sort((a, b) => b.commits - a.commits || a.login.localeCompare(b.login)).slice(0, 5);
}
function metricsFor(s) {
	const cap = s.capturedAt;
	const daysSincePush = daysBetween(s.repo.pushedAt, cap);
	const latestCommitAt = latestCommitRecord(s)?.at;
	const commits90d = s.commits.filter((c) => daysBetween(c.at, cap) < 90).length;
	const contributorsActive = s.contributors.filter((c) => c.lastCommitAt !== null && daysBetween(c.lastCommitAt, cap) < DAY).length;
	const top5 = topContributors(s.contributors);
	const inactiveTopContributors = top5.filter((c) => c.lastCommitAt !== null && daysBetween(c.lastCommitAt, cap) >= DAY).length;
	const unknownTopContributors = top5.filter((c) => c.lastCommitAt === null).length;
	const open = s.issues.filter((i) => i.state === "open");
	const staleOpenPrs = s.pulls.filter((p) => p.state === "open" && daysBetween(p.createdAt, cap) > 180).length;
	const lastRelease = s.releases[0];
	const daysSinceRelease = lastRelease ? daysBetween(lastRelease.publishedAt, cap) : null;
	return {
		daysSincePush,
		daysSinceLastCommit: latestCommitAt ? daysBetween(latestCommitAt, cap) : null,
		commits90d,
		contributorsActive,
		contributorsTotal: s.contributors.length,
		inactiveTopContributors,
		unknownTopContributors,
		openIssues: open.length,
		medianOpenIssueAgeDays: median(open.map((i) => daysBetween(i.createdAt, cap))),
		staleOpenPrs,
		daysSinceRelease,
		archived: s.repo.archived
	};
}
// src/core/testimony.ts
function normalize(s) {
	return s.replace(/\s+/g, " ").trim();
}
function repoUrl(s) {
	return `https://github.com/${s.repo.owner}/${s.repo.name}`;
}
function clip(s, max) {
	return s.length <= max ? s : `${s.slice(0, max - 1).trimEnd()}\u2026`;
}
function oldestOpen(s) {
	return [...s.issues].filter((i) => i.state === "open").sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.number - b.number)[0];
}
function loudestOpen(s) {
	return [...s.issues].filter((i) => i.state === "open").sort((a, b) => b.comments - a.comments || a.number - b.number)[0];
}
/**
* Selection only. Every string here comes from the snapshot; nothing is composed,
* paraphrased or generated. That is property P4.
*/
function testimonyFor(s) {
	const out = [];
	const usedIssues = /* @__PURE__ */ new Set();
	const usedShas = /* @__PURE__ */ new Set();
	const url = repoUrl(s);
	const oldest = oldestOpen(s);
	if (oldest) {
		usedIssues.add(oldest.number);
		out.push({
			kind: "oldest-open-issue",
			text: normalize(oldest.title),
			at: oldest.createdAt,
			author: oldest.author,
			url: oldest.url
		});
	}
	const last = latestCommitRecord(s);
	if (last) {
		usedShas.add(last.sha);
		out.push({
			kind: "last-commit",
			text: normalize(last.message),
			at: last.at,
			author: last.author,
			url: `${url}/commit/${last.sha}`
		});
	}
	const top = [...s.contributors].sort((a, b) => b.commits - a.commits || a.login.localeCompare(b.login))[0];
	if (top) {
		const finalCommit = s.commits.find((c) => c.author === top.login && !usedShas.has(c.sha));
		if (finalCommit) {
			usedShas.add(finalCommit.sha);
			out.push({
				kind: "final-commit-of-top-contributor",
				text: normalize(finalCommit.message),
				at: finalCommit.at,
				author: top.login,
				url: `${url}/commit/${finalCommit.sha}`
			});
		}
	}
	const loudest = loudestOpen(s);
	if (loudest && !usedIssues.has(loudest.number)) {
		usedIssues.add(loudest.number);
		out.push({
			kind: "most-discussed-open-issue",
			text: normalize(loudest.title),
			at: loudest.createdAt,
			author: loudest.author,
			url: loudest.url
		});
	}
	const release = s.releases[0];
	if (release) {
		const firstLine = normalize(release.body.split("\n")[0] ?? "");
		if (firstLine.length > 0) out.push({
			kind: "last-release-note",
			text: firstLine,
			at: release.publishedAt,
			author: `release ${release.tag}`,
			url: `${url}/releases/tag/${release.tag}`
		});
	}
	return out.filter((q) => q.text.length > 0);
}
const QUOTE_LABEL = {
	"oldest-open-issue": "the oldest open issue",
	"last-commit": "the last commit",
	"final-commit-of-top-contributor": "the last word of its most prolific contributor",
	"most-discussed-open-issue": "the most discussed open issue",
	"last-release-note": "the last release note"
};
// src/core/plan.ts
/**
* Three steps, always. Each carries the metric it was derived from, so the
* certificate can never present advice without provenance.
*/
function planFor(s, m) {
	const steps = [];
	const oldest = [...s.issues].filter((i) => i.state === "open").sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.number - b.number)[0];
	if (oldest) steps.push({
		step: `Answer or close #${oldest.number}, "${clip(oldest.title, 64)}", open since ${oldest.createdAt}.`,
		basis: `median open issue age ${m.medianOpenIssueAgeDays}d`
	});
	const top = [...s.contributors].sort((a, b) => b.commits - a.commits || a.login.localeCompare(b.login))[0];
	if (top && (m.daysSincePush >= 180 || m.inactiveTopContributors >= 1)) steps.push({
		step: `Ask ${top.login} for a maintainer handoff \u2014 their last recorded commit was ${top.lastCommitAt ?? "not observed in sampled commits (activity unknown)"}.`,
		basis: `${m.inactiveTopContributors} of the top five confirmed silent ≥ 365d`
	});
	if (m.staleOpenPrs > 0) steps.push({
		step: `Triage ${m.staleOpenPrs} pull request${m.staleOpenPrs === 1 ? "" : "s"} older than 180 days (sampled).`,
		basis: `${m.staleOpenPrs} sampled stale open PRs`
	});
	if (steps.length < 3) steps.push({
		step: `Verify CI checks and cut a release from a verified commit on ${s.repo.defaultBranch}.`,
		basis: m.daysSinceRelease !== null ? `${m.daysSinceRelease}d since the last release` : "no release recorded"
	});
	if (steps.length < 3) steps.push(m.daysSincePush >= 180 ? {
		step: "Write a maintenance note in the README so the next visitor knows the project is dormant.",
		basis: `${m.daysSincePush}d since the last repository push`
	} : {
		step: "Document local setup, test commands, and contribution expectations in README or CONTRIBUTING.md.",
		basis: `${m.daysSincePush}d since the last repository push`
	});
	if (steps.length < 3) steps.push(m.daysSincePush >= 365 ? {
		step: "If no maintainer comes forward, archive the repository so forks can be found from the original page.",
		basis: `${m.openIssues} sampled open issues, ${m.contributorsActive} active contributors`
	} : {
		step: "Keep the issue and pull request queue triaged with clear labels and milestone expectations.",
		basis: `${m.openIssues} sampled open issues, ${m.contributorsActive} active contributors`
	});
	return steps.slice(0, 3);
}
// src/core/verdict.ts
const VERDICT_DAYS = {
	dormant: 180,
	dying: 365,
	dead: 730
};
const SEVERITY = {
	alive: 0,
	dormant: 1,
	dying: 2,
	dead: 3,
	buried: 4
};
function verdictFor(m) {
	if (m.archived) return "buried";
	if (m.daysSincePush >= VERDICT_DAYS.dead) return "dead";
	if (m.daysSincePush >= VERDICT_DAYS.dying) return "dying";
	if (m.daysSincePush >= VERDICT_DAYS.dormant) return "dormant";
	return "alive";
}
// src/core/vitality.ts
function clamp01(n) {
	return Math.min(100, Math.max(0, n));
}
function vitalityBreakdown(m, collectionStatus) {
	const issuesFailed = collectionStatus?.issues?.status === "failed";
	const pullsFailed = collectionStatus?.pulls?.status === "failed";
	const releasesFailed = collectionStatus?.releases?.status === "failed";
	const contributorsFailed = collectionStatus?.contributors?.status === "failed";
	return [
		{
			key: "push",
			label: "Repository push recency",
			penalty: Math.min(40, Math.floor(m.daysSincePush / 18)),
			maxPenalty: 40,
			detail: `${m.daysSincePush}d since last push`
		},
		{
			key: "issues",
			label: "Issue responsiveness",
			penalty: issuesFailed ? 0 : Math.min(20, Math.floor(m.medianOpenIssueAgeDays / 30)),
			maxPenalty: 20,
			detail: issuesFailed ? "unavailable (endpoint failed)" : `sampled median open issue age ${m.medianOpenIssueAgeDays}d`,
			unavailable: issuesFailed
		},
		{
			key: "pulls",
			label: "Pull request maintenance",
			penalty: pullsFailed ? 0 : Math.min(15, m.staleOpenPrs * 3),
			maxPenalty: 15,
			detail: pullsFailed ? "unavailable (endpoint failed)" : `${m.staleOpenPrs} sampled open PRs > 180d`,
			unavailable: pullsFailed
		},
		{
			key: "release",
			label: "Release cadence",
			penalty: releasesFailed || m.daysSinceRelease === null ? 0 : Math.min(15, Math.floor(m.daysSinceRelease / 90)),
			maxPenalty: 15,
			detail: releasesFailed ? "unavailable (endpoint failed)" : m.daysSinceRelease === null ? "no release recorded" : `${m.daysSinceRelease}d since last release`,
			unavailable: releasesFailed
		},
		{
			key: "people",
			label: "Contributor continuity",
			penalty: contributorsFailed ? 0 : Math.min(10, m.inactiveTopContributors * 2),
			maxPenalty: 10,
			detail: contributorsFailed ? "unavailable (endpoint failed)" : m.unknownTopContributors && m.unknownTopContributors > 0 ? `${m.inactiveTopContributors} of top 5 confirmed silent ≥ 365d (${m.unknownTopContributors} unknown)` : `${m.inactiveTopContributors} of top 5 silent ≥ 365d`,
			unavailable: contributorsFailed
		}
	];
}
/**
* Integer-only, and every term is non-decreasing in its own staleness metric,
* so vitality is non-increasing in staleness. That is property P2.
*/
function vitalityFor(m) {
	return clamp01(100 - vitalityBreakdown(m).reduce((sum, f) => sum + f.penalty, 0));
}
// src/core/intelligence.ts
const DEPRECATION_RE = /\b(deprecated|no longer maintained|unmaintained|end[- ]of[- ]life|eol|archived|discontinued|replaced by|superseded by|in favor of|maintenance mode)\b/i;
const SUCCESSOR_RE = /(?:use|migrate to|moved to|replaced by|superseded by|try|switch to|see)\s+([a-z0-9_.-]+\/[a-z0-9_.-]+|https?:\/\/github\.com\/[a-z0-9_.-]+\/[a-z0-9_.-]+)/i;
/** Strip control characters and limit length when framing untrusted GitHub text. */
function sanitizeUntrustedText(text, maxLen = 400) {
	return clip(text.replace(/[\u0000-\u001F\u007F]/g, " ").replace(/\s+/g, " ").trim(), maxLen);
}
function detectDeprecation(s) {
	const baseUrl = repoUrl(s);
	if (s.repo.archived) return {
		deprecated: true,
		reason: "Repository is explicitly marked archived (read-only) by its owner on GitHub.",
		successor: findSuccessor(s.repo.description, s.readmeExcerpt),
		sourceUrl: baseUrl
	};
	const sources = [
		s.repo.description ?? "",
		s.readmeExcerpt ?? "",
		s.releases[0]?.body ?? ""
	];
	for (const src of sources) if (DEPRECATION_RE.test(src)) return {
		deprecated: true,
		reason: `Maintainer notice detected in public metadata: "${sanitizeUntrustedText(src, 140)}"`,
		successor: findSuccessor(src, s.readmeExcerpt),
		sourceUrl: baseUrl
	};
	return {
		deprecated: false,
		reason: null,
		successor: null,
		sourceUrl: null
	};
}
function findSuccessor(...texts) {
	for (const t of texts) {
		if (!t) continue;
		const m = SUCCESSOR_RE.exec(t);
		if (m && m[1]) return m[1].replace(/^https?:\/\/github\.com\//i, "").replace(/[.,;:!?)}\]]+$/, "");
	}
	return null;
}
function assessCoverage(s) {
	const available = [];
	const missing = [];
	const limitations = [];
	const status = s.collectionStatus;
	if (s.repo.createdAt && s.repo.pushedAt) available.push("repository metadata");
	const inspectCollection = (key, count, label, missingLabel) => {
		const entry = status?.[key];
		if (entry) {
			if (entry.status === "failed") {
				missing.push(`${missingLabel} (endpoint failed)`);
				limitations.push(`${label} endpoint failed; absence cannot be confirmed.`);
				return;
			}
			if (entry.status === "truncated") {
				available.push(`${count} ${label} (truncated sample)`);
				limitations.push(`${label} truncated at ${count} captured items; older history is not inspected.`);
				return;
			}
			available.push(count === 0 ? `0 ${label} (confirmed empty)` : `${count} ${label}`);
			return;
		}
		if (count > 0) available.push(`${count} ${label}`);
		else missing.push(missingLabel);
	};
	inspectCollection("commits", s.commits.length, "commits", "commit history");
	inspectCollection("contributors", s.contributors.length, "contributors", "contributor statistics");
	inspectCollection("issues", s.issues.length, "issues", "issue history");
	inspectCollection("pulls", s.pulls.length, "pull requests", "pull request history");
	inspectCollection("releases", s.releases.length, "releases", "release tags");
	if (status?.readme?.status === "failed") missing.push("README documentation (endpoint failed)");
	else if (s.readmeExcerpt && s.readmeExcerpt.trim().length > 0) available.push("README excerpt");
	else if (status?.readme?.status === "ok") available.push("no README present (confirmed)");
	else missing.push("README documentation");
	if (status?.rootFiles?.status === "failed") missing.push("root file manifest (endpoint failed)");
	else if (s.rootFiles && s.rootFiles.length > 0) available.push("root file manifest");
	else if (status?.rootFiles?.status === "ok") available.push("empty root file manifest (confirmed)");
	else missing.push("root file manifest");
	const percent = Math.round(available.length / 8 * 100);
	const level = available.length >= 5 ? "sufficient" : available.length >= 3 ? "partial" : "insufficient";
	if (!status && (s.commits.length >= 100 || s.issues.length >= 100 || s.pulls.length >= 100)) {
		const cap = s.commits.length >= 200 || s.issues.length >= 200 || s.pulls.length >= 200 ? 200 : 100;
		limitations.push(`Bounded to the latest ${cap} items per endpoint; older history is not inspected.`);
	}
	if (!s.readmeExcerpt && status?.readme?.status !== "ok") limitations.push("README content was not present in this snapshot; deprecation notices in prose may be unseen.");
	if ((!s.rootFiles || s.rootFiles.length === 0) && status?.rootFiles?.status !== "ok") limitations.push("Root repository file list was not fetched; build/CI file paths cannot be verified.");
	return {
		percent,
		level,
		availableSignals: available,
		missingSignals: missing,
		limitations
	};
}
function ecosystemFromFiles(files) {
	const lower = new Map(files.map((f) => [f.toLowerCase(), f]));
	const pick = (names) => names.map((n) => lower.get(n)).filter((v) => v !== void 0);
	if (lower.has("package.json")) return {
		ecosystem: "Node.js / JavaScript",
		skills: [
			"TypeScript / JavaScript",
			"npm / Node.js",
			"CI/CD"
		],
		verifiedBuildFiles: pick([
			"package.json",
			"package-lock.json",
			"tsconfig.json",
			"readme.md"
		])
	};
	if (lower.has("pyproject.toml") || lower.has("setup.py") || lower.has("requirements.txt")) return {
		ecosystem: "Python",
		skills: [
			"Python",
			"pytest / packaging",
			"CI/CD"
		],
		verifiedBuildFiles: pick([
			"pyproject.toml",
			"setup.py",
			"requirements.txt",
			"readme.md"
		])
	};
	if (lower.has("cargo.toml")) return {
		ecosystem: "Rust",
		skills: [
			"Rust",
			"Cargo",
			"CI/CD"
		],
		verifiedBuildFiles: pick([
			"cargo.toml",
			"cargo.lock",
			"readme.md"
		])
	};
	if (lower.has("go.mod")) return {
		ecosystem: "Go",
		skills: [
			"Go",
			"go test",
			"CI/CD"
		],
		verifiedBuildFiles: pick([
			"go.mod",
			"go.sum",
			"readme.md"
		])
	};
	return {
		ecosystem: "General / Unverified",
		skills: [
			"Git / GitHub",
			"Documentation",
			"Issue Triage"
		],
		verifiedBuildFiles: pick([
			"readme.md",
			"contributing.md",
			"license"
		])
	};
}
function classifyPosture(r, coverage, deprecation) {
	if (coverage.level === "insufficient") return {
		posture: "insufficient-evidence",
		summary: "Public evidence in the captured window is too sparse to diagnose abandonment or justify a revival plan."
	};
	if (deprecation.deprecated) return {
		posture: "preserve-or-migrate",
		summary: deprecation.successor ? `Maintainers marked this project discontinued with a pointer toward ${deprecation.successor}. Preserve history and migrate dependents rather than reviving.` : "Maintainers explicitly archived or deprecated this project. Respect that decision: preserve read-only history or fork only if a clear community need exists."
	};
	if (r.verdict === "alive") return {
		posture: "keep-as-is",
		summary: "Repository shows recent maintenance activity. Focus on targeted contributor support rather than a revival intervention."
	};
	if (r.verdict === "dormant" && r.metrics.openIssues <= 15 && r.metrics.staleOpenPrs === 0) return {
		posture: "keep-as-is",
		summary: "Repository appears quiet but stable (low open issue backlog and no stale PR queue). Mature, feature-complete software does not require artificial churn."
	};
	if (r.verdict === "dormant" || r.verdict === "dying") return {
		posture: "stabilize",
		summary: "Maintenance has slowed while user demand or open threads remain. Targeted triage and maintainer handoff clarity can stabilize the project."
	};
	return {
		posture: "revive",
		summary: "Extended inactivity combined with unresolved issues or pull requests indicates a candidate for structured community revival or a clean fork."
	};
}
function discoverContributions(s, m, deprecation) {
	const baseUrl = repoUrl(s);
	const hasContributing = (s.rootFiles ?? []).some((f) => f.toLowerCase().startsWith("contributing"));
	if (deprecation.deprecated) return [{
		kind: "closed-to-contributions",
		title: s.repo.archived ? "Repository is archived (read-only) — do not open PRs here" : "Repository is marked deprecated/unmaintained",
		reason: deprecation.reason ?? "Maintainers have discontinued active development.",
		url: baseUrl,
		prerequisites: ["Verify whether a maintained fork or successor fits your use case"],
		nextSteps: deprecation.successor ? [`Inspect the referenced successor (${deprecation.successor}) before writing code.`, "Document migration notes for downstream users if needed."] : ["Review open issues to see if a community fork already exists.", "Only fork if you are prepared to own long-term security and CI maintenance."]
	}];
	const tasks = [];
	const openIssues = [...s.issues].filter((i) => i.state === "open");
	const openPulls = [...s.pulls].filter((p) => p.state === "open");
	const targetIssue = openIssues.filter((i) => i.comments === 0).sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0] ?? openIssues.sort((a, b) => b.comments - a.comments || a.number - b.number)[0];
	if (targetIssue) tasks.push({
		kind: "issue",
		title: `Reproduce & triage #${targetIssue.number}: ${clip(normalize(targetIssue.title), 72)}`,
		reason: targetIssue.comments === 0 ? `Opened on ${targetIssue.createdAt} with 0 comments — needs initial reproduction or clarification.` : `Active open discussion (${targetIssue.comments} comments) since ${targetIssue.createdAt}.`,
		url: targetIssue.url,
		prerequisites: ["Local clone and ability to run the project test suite", hasContributing ? "Read CONTRIBUTING.md in repository root" : "Check README.md for local setup"],
		nextSteps: ["Attempt a minimal reproduction on the current default branch.", "Comment with environment details, reproduction result, or a focused fix proposal."]
	});
	const stalePr = openPulls.filter((p) => daysBetween(p.createdAt, s.capturedAt) > 180).sort((a, b) => a.createdAt.localeCompare(b.createdAt))[0];
	if (stalePr) tasks.push({
		kind: "pull-request",
		title: `Review or test stale PR #${stalePr.number}: ${clip(normalize(stalePr.title), 68)}`,
		reason: `Open since ${stalePr.createdAt} (> 180 days). Testing against current ${s.repo.defaultBranch} helps maintainers merge or close safely.`,
		url: stalePr.url,
		prerequisites: ["Familiarity with git branch checkout and running tests locally"],
		nextSteps: [`Check out PR #${stalePr.number} locally and check for merge conflicts against ${s.repo.defaultBranch}.`, "Report test results or offer a clean rebased follow-up if the author is inactive."]
	});
	if (tasks.length < 2 && m.daysSincePush >= 180) tasks.push({
		kind: "documentation",
		title: "Verify setup instructions & document current compatibility",
		reason: `No commits recorded in ${m.daysSincePush} days; installation steps or runtime versions may have drifted.`,
		url: baseUrl,
		prerequisites: ["Fresh local environment"],
		nextSteps: ["Follow README installation and test steps from scratch.", "Open a small, focused PR updating verified runtime versions or broken links."]
	});
	return tasks.slice(0, 3);
}
/**
* Pure, deterministic, evidence-grounded repository intelligence.
* Never fabricates issue numbers, file paths, or URLs.
*/
function analyzeRepository(r) {
	const s = r.snapshot;
	const m = r.metrics;
	const baseUrl = repoUrl(s);
	const coverage = assessCoverage(s);
	const deprecation = detectDeprecation(s);
	const { posture, summary: postureSummary } = classifyPosture(r, coverage, deprecation);
	const eco = ecosystemFromFiles(s.rootFiles ?? []);
	const observedFacts = [
		`Repository ${s.repo.owner}/${s.repo.name} created ${s.repo.createdAt}; last repository push ${s.repo.pushedAt} (${m.daysSincePush}d before capture).`,
		`${m.commits90d} sampled commits in the 90 days before ${s.capturedAt}; ${s.collectionStatus?.contributors?.status === "failed" ? "contributor statistics unavailable (endpoint failed)" : `${m.contributorsActive} of ${m.contributorsTotal} sampled contributors active within 365d`}.`,
		`${s.collectionStatus?.issues?.status === "failed" ? "issue history unavailable (endpoint failed)" : `${m.openIssues} sampled open issues (sampled median age ${m.medianOpenIssueAgeDays}d)`} and ${s.collectionStatus?.pulls?.status === "failed" ? "pull request history unavailable (endpoint failed)" : `${m.staleOpenPrs} sampled open PRs older than 180 days`}.`
	];
	if (s.repo.license) observedFacts.push(`Declared license: ${s.repo.license}.`);
	if (s.releases[0]) observedFacts.push(`Latest captured release: ${s.releases[0].tag} (${s.releases[0].publishedAt}).`);
	const inferredProblems = [];
	if (deprecation.deprecated && deprecation.reason) inferredProblems.push(deprecation.reason);
	if (m.daysSincePush >= 365 && !s.repo.archived) inferredProblems.push(`Extended repository silence (${m.daysSincePush}d since last push) suggests maintainer departure or pause.`);
	if (m.medianOpenIssueAgeDays >= 180 && m.openIssues > 0) inferredProblems.push(`High median open issue age (${m.medianOpenIssueAgeDays}d) indicates an unaddressed triage backlog.`);
	if (m.staleOpenPrs > 0) inferredProblems.push(`${m.staleOpenPrs} pull request(s) waiting > 180 days indicates review bottleneck.`);
	if (inferredProblems.length === 0) inferredProblems.push("No acute maintenance breakdown inferred from the captured signals.");
	return {
		mode: "heuristic",
		modelLabel: null,
		posture,
		postureSummary,
		coverage,
		deprecation,
		observedFacts,
		inferredProblems,
		unknowns: [
			...coverage.missingSignals.map((sig) => `Missing signal: ${sig} was not present in this snapshot.`),
			...m.unknownTopContributors && m.unknownTopContributors > 0 ? [`${m.unknownTopContributors} of top 5 contributor(s) have unknown commit history in the sampled window.`] : [],
			"Private maintainer communications, security advisories, and off-GitHub usage cannot be observed."
		],
		recommendations: buildRecommendations(s, m, posture, deprecation, eco, baseUrl),
		contributions: discoverContributions(s, m, deprecation)
	};
}
function buildRecommendations(s, m, posture, deprecation, eco, baseUrl) {
	const oldestIssue = [...s.issues].filter((i) => i.state === "open").sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.number - b.number)[0];
	const stalePr = [...s.pulls].filter((p) => p.state === "open" && daysBetween(p.createdAt, s.capturedAt) > 180).sort((a, b) => a.createdAt.localeCompare(b.createdAt))[0];
	const topContrib = [...s.contributors].sort((a, b) => b.commits - a.commits || a.login.localeCompare(b.login))[0];
	if (posture === "preserve-or-migrate") return [
		{
			problem: deprecation.reason ?? "Project is archived or explicitly deprecated.",
			evidence: `${s.repo.owner}/${s.repo.name} · ${s.repo.stars} stars · ${m.openIssues} open issues at capture.`,
			action: deprecation.successor ? `Do not revive in place. Document and execute migration from ${s.repo.owner}/${s.repo.name} to ${deprecation.successor}.` : "Preserve the repository as a historical reference and audit downstream dependents for replacement.",
			referenceLabel: deprecation.successor ? `Successor: ${deprecation.successor}` : "Repository overview",
			referenceUrl: deprecation.successor ? `https://github.com/${deprecation.successor}` : baseUrl,
			files: eco.verifiedBuildFiles,
			skills: ["Dependency Auditing", eco.ecosystem],
			effort: "Low–Moderate (1–4 hours per dependent project, depends on API surface)",
			benefit: "Avoids duplicating effort on a discontinued codebase while eliminating unpatched dependencies.",
			acceptanceCriteria: ["Downstream callers no longer rely on unmaintained APIs or have a documented shim.", "Deprecation notice and migration target are recorded for your team."],
			verificationSteps: ["Run downstream test suite after migration or dependency removal.", "Verify lockfile no longer resolves unmaintained transitive packages where possible."],
			risks: ["Breaking API differences in the successor require careful regression testing."]
		},
		{
			problem: "Unresolved community questions remain visible in the issue tracker.",
			evidence: `${m.openIssues} open issues (median age ${m.medianOpenIssueAgeDays}d).`,
			action: oldestIssue ? `Review key open threads such as #${oldestIssue.number} for known workarounds before migrating.` : "Capture any known caveats from the repository before locking internal mirrors.",
			referenceLabel: oldestIssue ? `Issue #${oldestIssue.number}` : "Issue tracker",
			referenceUrl: oldestIssue ? oldestIssue.url : `${baseUrl}/issues`,
			files: [],
			skills: ["Technical Research", "Documentation"],
			effort: "Low (30–60 minutes)",
			benefit: "Prevents re-encountering documented edge cases during migration.",
			acceptanceCriteria: ["Known caveats and workarounds are documented in your migration notes."],
			verificationSteps: ["Cross-check documented edge cases against your test cases."],
			risks: ["Old issue threads may describe behavior from earlier versions."]
		},
		{
			problem: "Potential need for emergency security patches if immediate migration is impossible.",
			evidence: `License: ${s.repo.license ?? "not verified in snapshot"}; archived=${String(s.repo.archived)}.`,
			action: "Verify license compatibility before maintaining a minimal internal security-only fork, and set a sunset date.",
			referenceLabel: "License & repository metadata",
			referenceUrl: baseUrl,
			files: eco.verifiedBuildFiles,
			skills: ["Licensing", "Security Maintenance"],
			effort: "Low (30 minutes to verify) + ongoing patch cost",
			benefit: "Keeps legal compliance and supply-chain risk bounded during transition.",
			acceptanceCriteria: ["License terms confirmed; sunset date established for any temporary fork."],
			verificationSteps: ["Confirm LICENSE file terms match organizational policy."],
			risks: ["Temporary forks often become permanent maintenance burdens without a sunset date."]
		}
	];
	if (posture === "insufficient-evidence") return [
		{
			problem: "Insufficient public GitHub evidence to assess project health reliably.",
			evidence: `Only ${s.commits.length} commits, ${s.issues.length} issues, and ${s.releases.length} releases observed.`,
			action: "Inspect the repository directly on GitHub (branches, tags, and wiki/docs) before concluding abandonment.",
			referenceLabel: "Repository root",
			referenceUrl: baseUrl,
			files: eco.verifiedBuildFiles,
			skills: ["Git", "Manual Code Review"],
			effort: "Low (15–30 minutes)",
			benefit: "Prevents false-positive abandonment assumptions on newly created or mirrored repos.",
			acceptanceCriteria: ["Default branch, mirror status, and license are verified manually."],
			verificationSteps: ["Clone locally and inspect `git log --all` and root documentation."],
			risks: ["A mirror or monorepo sub-project may appear empty on GitHub APIs."]
		},
		{
			problem: "Build and test configuration could not be verified from the snapshot.",
			evidence: `Root files: ${(s.rootFiles ?? []).length > 0 ? (s.rootFiles ?? []).join(", ") : "not captured"}.`,
			action: "Check whether a build manifest and test suite exist locally before proposing changes.",
			referenceLabel: "Repository files",
			referenceUrl: baseUrl,
			files: eco.verifiedBuildFiles,
			skills: eco.skills,
			effort: "Low (30 minutes)",
			benefit: "Establishes a baseline before any maintenance work.",
			acceptanceCriteria: ["Local build/test command is identified and documented."],
			verificationSteps: ["Run the project’s documented build and test commands locally."],
			risks: ["Missing tests increase regression risk for any change."]
		},
		{
			problem: "Maintainer intent is unknown.",
			evidence: `${m.contributorsTotal} contributors in captured window.`,
			action: "Check commit authors and recent forks to see if development moved elsewhere.",
			referenceLabel: "Network / forks",
			referenceUrl: `${baseUrl}/forks`,
			files: [],
			skills: ["Open-Source Investigation"],
			effort: "Low (15 minutes)",
			benefit: "Identifies active community forks before duplicating work.",
			acceptanceCriteria: ["Confirmed whether an active upstream or fork exists."],
			verificationSteps: ["Inspect GitHub forks sorted by recent update."],
			risks: ["Unverified forks may contain unreviewed changes."]
		}
	];
	const recs = [];
	if (oldestIssue) recs.push({
		problem: `Unresolved issue backlog (median age ${m.medianOpenIssueAgeDays} days across ${m.openIssues} open issues).`,
		evidence: `Oldest open issue #${oldestIssue.number} ("${clip(oldestIssue.title, 60)}") opened ${oldestIssue.createdAt} with ${oldestIssue.comments} comments.`,
		action: `Triage and reproduce #${oldestIssue.number} on ${s.repo.defaultBranch}; close if obsolete or link a minimal fix PR.`,
		referenceLabel: `Issue #${oldestIssue.number}`,
		referenceUrl: oldestIssue.url,
		files: eco.verifiedBuildFiles,
		skills: eco.skills,
		effort: "Low–Moderate (1–3 hours, depending on reproduction complexity)",
		benefit: "Reduces stale backlog noise and signals active stewardship to contributors.",
		acceptanceCriteria: [`Issue #${oldestIssue.number} has a verified reproduction result or closure rationale.`, "Related duplicate issues are cross-referenced."],
		verificationSteps: ["Run the existing test suite before and after any fix.", "Add a regression test if a bug fix is submitted."],
		risks: ["Closing issues without clear explanation can frustrate long-waiting users."]
	});
	if (stalePr) recs.push({
		problem: `Pull request review bottleneck (${m.staleOpenPrs} open PRs older than 180 days).`,
		evidence: `PR #${stalePr.number} ("${clip(stalePr.title, 60)}") by ${stalePr.author} open since ${stalePr.createdAt}.`,
		action: `Review, rebase, and run CI checks on PR #${stalePr.number} to either land the work or close it cleanly.`,
		referenceLabel: `PR #${stalePr.number}`,
		referenceUrl: stalePr.url,
		files: eco.verifiedBuildFiles,
		skills: [...eco.skills, "Code Review"],
		effort: "Moderate (2–4 hours, uncertainty from merge conflicts)",
		benefit: "Unblocks community contributions that are already partially implemented.",
		acceptanceCriteria: [`PR #${stalePr.number} merges cleanly or receives a clear technical review.`, "All CI checks pass on the updated branch."],
		verificationSteps: ["Check out PR locally, rebase onto default branch, and run full test suite."],
		risks: ["Original PR author may no longer respond, requiring a co-authored follow-up PR."]
	});
	else if (topContrib && (m.inactiveTopContributors >= 1 || posture !== "keep-as-is" && m.daysSincePush >= 180)) recs.push({
		problem: `Maintainer continuity risk (${m.inactiveTopContributors} of top 5 contributors confirmed silent ≥ 365 days).`,
		evidence: `Top contributor ${topContrib.login} (${topContrib.commits} commits) last observed ${topContrib.lastCommitAt ?? "not observed in sampled commits (activity unknown)"}.`,
		action: `Reach out politely to ${topContrib.login} regarding maintainer handoff, co-maintainer permissions, or official maintenance status.`,
		referenceLabel: `${s.repo.owner}/${s.repo.name} contributors`,
		referenceUrl: `${baseUrl}/graphs/contributors`,
		files: eco.verifiedBuildFiles,
		skills: ["Community Stewardship", "Release Engineering"],
		effort: "Low (30 minutes outreach; timeline depends on maintainer response)",
		benefit: "Prevents wasted effort by clarifying whether upstream accepts new maintainers or prefers a fork.",
		acceptanceCriteria: ["Maintainer intent documented (handoff, co-maintainers, or fork blessing)."],
		verificationSteps: ["Record response in README or GOVERNANCE/MAINTENANCE documentation."],
		risks: ["Maintainer may be unreachable, in which case a transparent community fork is the clean path."]
	});
	if (recs.length < 3) {
		const releaseFailed = s.collectionStatus?.releases?.status === "failed";
		recs.push({
			problem: releaseFailed ? "Release history could not be retrieved (endpoint failed)." : m.daysSinceRelease !== null && m.daysSinceRelease >= 365 ? `Release cadence has stalled (${m.daysSinceRelease} days since last release).` : m.daysSinceRelease !== null ? `Verify release & CI baseline (${m.daysSinceRelease} days since last captured release).` : "No published releases recorded in captured history.",
			evidence: s.releases[0] ? `Last release ${s.releases[0].tag} published ${s.releases[0].publishedAt}.` : `No releases recorded; last push ${s.repo.pushedAt}.`,
			action: `Verify automated tests pass on ${s.repo.defaultBranch} in a clean ${eco.ecosystem} environment and document maintenance status.`,
			referenceLabel: "Releases",
			referenceUrl: `${baseUrl}/releases`,
			files: eco.verifiedBuildFiles,
			skills: eco.skills,
			effort: "Moderate (2–6 hours depending on dependency rot)",
			benefit: "Establishes a reproducible baseline before cutting any new release.",
			acceptanceCriteria: ["Clean CI run passes on the default branch without skipping tests.", "MAINTENANCE.md or README clearly states current support level."],
			verificationSteps: ["Run build and test suite in a fresh container or CI workflow.", "Verify lockfile and runtime version compatibility."],
			risks: ["Transitive dependency updates may introduce breaking changes if upgraded blindly."]
		});
	}
	while (recs.length < 3) recs.push({
		problem: "Onboarding friction for new contributors.",
		evidence: `Captured root files: ${(s.rootFiles ?? []).join(", ") || "not verified"}.`,
		action: "Document local setup, test commands, and scope boundaries in MAINTENANCE.md / CONTRIBUTING.md.",
		referenceLabel: "Repository root",
		referenceUrl: baseUrl,
		files: eco.verifiedBuildFiles,
		skills: ["Technical Writing", eco.ecosystem],
		effort: "Low (1–2 hours)",
		benefit: "Reduces time required for new contributors to make their first verified change.",
		acceptanceCriteria: ["A new contributor can clone, build, and run tests following documented steps."],
		verificationSteps: ["Test setup steps in a clean directory."],
		risks: ["Documentation must be kept in sync with actual CI scripts."]
	});
	return recs.slice(0, 3);
}
// src/core/kit.ts
const TRIAGE_LIMIT = 20;
function safeWorkflowFor(s) {
	const files = new Set((s.rootFiles ?? []).map((f) => f.toLowerCase()));
	const header = [
		"# Proposed Revival CI Workflow (requires human review before committing)",
		"name: revive",
		"on:",
		"  workflow_dispatch:",
		"  pull_request:",
		"  push:",
		`    branches: [${JSON.stringify(s.repo.defaultBranch)}]`,
		"permissions:",
		"  contents: read",
		"jobs:",
		"  check:",
		"    runs-on: ubuntu-latest",
		"    steps:",
		"      - uses: actions/checkout@v4"
	];
	if (files.has("pyproject.toml") || files.has("requirements.txt")) return [
		...header,
		"      - uses: actions/setup-python@v5",
		"        with:",
		"          python-version: \"3.12\"",
		"      - run: python -m pytest",
		""
	].join("\n");
	if (files.has("cargo.toml")) return [
		...header,
		"      - uses: dtolnay/rust-toolchain@stable",
		"      - run: cargo test --locked",
		""
	].join("\n");
	if (files.has("go.mod")) return [
		...header,
		"      - uses: actions/setup-go@v5",
		"        with:",
		"          go-version-file: go.mod",
		"      - run: go test ./...",
		""
	].join("\n");
	if (files.has("package.json") || files.size === 0) return [
		...header,
		"      - uses: actions/setup-node@v4",
		"        with:",
		"          node-version: 22",
		"      - run: npm ci",
		"      - run: npm test",
		""
	].join("\n");
	return [
		...header,
		"      - name: Verify build and tests manually",
		"        run: echo \"Configure the verified build/test command for this repository.\"",
		""
	].join("\n");
}
/**
* The kit is the act, not the report: three files the visitor can commit.
* Deterministic, no clock, no network, nothing invented (R7, P11).
*/
function revivalKit(s, r, intel = analyzeRepository(r)) {
	const slug = `${s.repo.owner}/${s.repo.name}`;
	const open = [...s.issues].filter((i) => i.state === "open").sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.number - b.number);
	const stalePrs = [...s.pulls].filter((p) => p.state === "open").sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.number - b.number).slice(0, 10);
	const triaged = open.slice(0, TRIAGE_LIMIT);
	const triage = [
		`# Triage & Contributor Guide — ${slug}`,
		"",
		`Read on ${s.capturedAt} by Vigilwick (${intel.mode.toUpperCase()} analysis).`,
		`${open.length} issues were open in the captured window; the ${triaged.length} oldest are listed first.`,
		"",
		"## First-Contribution Guidance",
		"",
		...intel.contributions.flatMap((c) => [
			`### ${c.title}`,
			`- Reason: ${c.reason}`,
			...c.url ? [`- Source: ${c.url}`] : [],
			`- Prerequisites: ${c.prerequisites.join("; ")}`,
			`- Next steps: ${c.nextSteps.join(" ")}`,
			""
		]),
		"## Oldest Open Issues",
		"",
		...triaged.length > 0 ? triaged.map((i) => `- [ ] #${i.number} ${i.title} — opened ${i.createdAt} · ${i.comments} comments · ${i.url}`) : ["- None captured in this snapshot."],
		...open.length > triaged.length ? ["", `...and ${open.length - triaged.length} more, unlisted.`] : [],
		...stalePrs.length > 0 ? [
			"",
			"## Open Pull Requests in Window",
			"",
			...stalePrs.map((p) => `- [ ] PR #${p.number} ${p.title} — opened ${p.createdAt} by ${p.author} · ${p.url}`)
		] : [],
		""
	].join("\n");
	const workflow = safeWorkflowFor(s);
	const maintenance = [
		`# Maintenance & Resurrection Report — ${slug}`,
		"",
		`- Repository: ${slug}`,
		`- Verdict (heuristic): ${r.verdict}`,
		`- Posture: ${intel.posture} — ${intel.postureSummary}`,
		`- Cause: ${r.cause}`,
		`- Evidence: ${r.evidence}`,
		`- Vitality index (heuristic): ${r.vitality}/100`,
		`- Evidence coverage: ${intel.coverage.percent}% (${intel.coverage.level})`,
		`- License: ${s.repo.license ?? "not verified in snapshot"}`,
		`- Archived: ${s.repo.archived ? "yes" : "no"}`,
		...intel.deprecation.successor ? [`- Referenced successor: ${intel.deprecation.successor}`] : [],
		`- Record captured: ${s.capturedAt}`,
		`- Analysis provenance: ${intel.provenance ? `${intel.provenance.provider}/${intel.provenance.model} (schema ${intel.provenance.schemaVersion})` : `${intel.mode} (deterministic)`}`,
		"",
		"## Prioritized Roadmap",
		"",
		...intel.recommendations.flatMap((rec, idx) => [
			`### ${idx + 1}. ${rec.action}`,
			`- Observed problem: ${rec.problem}`,
			`- Supporting evidence: ${rec.evidence}`,
			...rec.referenceUrl ? [`- Reference: ${rec.referenceLabel ?? rec.referenceUrl} (${rec.referenceUrl})`] : [],
			`- Required skills: ${rec.skills.join(", ")}`,
			`- Estimated effort: ${rec.effort}`,
			`- Expected benefit: ${rec.benefit}`,
			`- Acceptance criteria: ${rec.acceptanceCriteria.join(" | ")}`,
			`- Verification steps: ${rec.verificationSteps.join(" | ")}`,
			`- Risks: ${rec.risks.join(" | ")}`,
			""
		]),
		"## Limitations & Uncertainty",
		"",
		...intel.coverage.limitations.map((l) => `- ${l}`),
		...intel.unknowns.map((u) => `- ${u}`),
		"",
		"This file records the project as it was found. It is not a claim that the project is healthy, nor a guarantee of revival.",
		""
	].join("\n");
	return [
		{
			path: "TRIAGE.md",
			content: triage
		},
		{
			path: ".github/workflows/revive.yml",
			content: workflow
		},
		{
			path: "MAINTENANCE.md",
			content: maintenance
		}
	];
}
// src/core/vigil.ts
const LINE_MS = 4500;
const IDLE_MS = 25e3;
const OUT_AFTER_MS = 6e4;
const MAX_TICK_MS = 1e3;
function initialVigil() {
	return {
		evidence: "idle",
		delivered: 0,
		lineProgressMs: 0,
		released: false,
		litAt: null,
		totalLitMs: 0,
		interruptions: [],
		gutteredAt: null,
		completedAt: null
	};
}
function lit(state, at) {
	return {
		...state,
		evidence: "lit",
		litAt: state.litAt ?? at,
		gutteredAt: null
	};
}
function reduce(state, event, lineCount) {
	switch (event.type) {
		case "START": return state.evidence === "idle" ? lit(state, event.at) : state;
		case "ATTENTION_LOST":
			if (state.evidence !== "lit" || state.released) return state;
			return {
				...state,
				evidence: "guttering",
				gutteredAt: event.at,
				interruptions: [...state.interruptions, {
					at: event.at,
					reason: event.reason
				}]
			};
		case "ATTENTION_RETURNED": return state.evidence === "guttering" ? lit(state, event.at) : state;
		case "RELIGHT": return state.evidence === "out" ? lit(state, event.at) : state;
		case "RELEASE": return {
			...state,
			released: true,
			evidence: state.evidence === "guttering" || state.evidence === "out" ? "lit" : state.evidence,
			gutteredAt: null
		};
		case "TICK": {
			if (state.evidence === "guttering" && state.gutteredAt !== null) {
				if (event.at - state.gutteredAt >= 6e4) return {
					...state,
					evidence: "out"
				};
				return state;
			}
			if (state.evidence !== "lit") return state;
			if (state.delivered >= lineCount) return state.completedAt === null ? {
				...state,
				completedAt: event.at
			} : state;
			const delta = Math.min(MAX_TICK_MS, Math.max(0, event.deltaMs));
			let delivered = state.delivered;
			let progress = state.lineProgressMs + delta;
			let completedAt = state.completedAt;
			while (progress >= 4500 && delivered < lineCount) {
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
				completedAt
			};
		}
		default: return state;
	}
}
function witnessLine(s) {
	const total = Math.round(s.totalLitMs / 1e3);
	const m = Math.floor(total / 60);
	const sec = total % 60;
	const duration = m > 0 ? `${m}m ${String(sec).padStart(2, "0")}s` : `${sec}s`;
	const gutter = s.interruptions.length;
	return `kept the vigil ${duration} · ${gutter === 0 ? "never guttered" : gutter === 1 ? "guttered once" : `guttered ${gutter} times`}`;
}
// src/core/index.ts
function computeReading(s) {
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
		plan: planFor(s, metrics)
	};
}
export { CAUSE_LABEL, IDLE_MS, LINE_MS, MAX_TICK_MS, OUT_AFTER_MS, QUOTE_LABEL, SEVERITY, VERDICT_DAYS, analyzeRepository, assessCoverage, causeFor, clip, computeReading, daysBetween, detectDeprecation, discoverContributions, initialVigil, latestCommitRecord, median, metricsFor, normalize, planFor, reduce, repoUrl, revivalKit, sanitizeUntrustedText, testimonyFor, toDay, verdictFor, vitalityFor, witnessLine };
