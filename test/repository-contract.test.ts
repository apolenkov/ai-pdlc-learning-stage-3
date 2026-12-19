import assert from "node:assert/strict";
import { access, readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { test } from "node:test";

import { parse } from "yaml";

import checks from "../standards/checks.json" with { type: "json" };

const root = resolve(import.meta.dirname, "..");
const read = (path: string) => readFile(resolve(root, path), "utf8");

interface Step {
  uses?: string;
  run?: string;
  with?: Record<string, unknown>;
}

interface Job {
  if?: string;
  permissions?: unknown;
  steps?: Step[];
}

interface Workflow {
  on: Record<string, unknown>;
  permissions: Record<string, string>;
  jobs: Record<string, Job>;
}

function assertHookScripts(hook: string, scripts: string[]): void {
  assert.deepEqual(
    [...hook.matchAll(/^(?:exec )?npm run ([\w:-]+)$/gmu)].map((match) => match[1]),
    scripts,
  );
}

const BY_HAND_ONLY = "github.event_name == 'workflow_dispatch'";

function assertTriggers(workflow: Workflow): void {
  assert.deepEqual(
    Object.keys(workflow.on),
    ["pull_request", "workflow_dispatch"],
    "CI starts on a pull request and by hand, never on a push or a schedule",
  );
  assert.deepEqual(workflow.permissions, { contents: "read" });
}

function workflowRuns(workflow: Workflow): string[] {
  return Object.values(workflow.jobs)
    .flatMap((job) => job.steps ?? [])
    .flatMap((step) => (step.run ? [step.run.trim()] : []));
}

function findJobByRun(workflow: Workflow, pattern: RegExp): Job | undefined {
  return Object.values(workflow.jobs).find((job) =>
    (job.steps ?? []).some((step) => pattern.test(step.run ?? "")),
  );
}

function assertLightJob(workflow: Workflow): void {
  // The only job that runs on a pull request stays short: no browser, no download, no history.
  const lightJobs = Object.entries(workflow.jobs).filter(([, job]) => job.if === undefined);
  assert.deepEqual(
    lightJobs.map(([name]) => name),
    ["check"],
  );
  const runs = (lightJobs[0]?.[1].steps ?? []).flatMap((step) => (step.run ? [step.run] : []));
  assert.ok(runs.includes("npm run check"), "CI must run the same npm run check as pre-push");
  assert.ok(runs.includes("npm run test:coverage"), "CI must hold the test coverage thresholds");
}

function assertWorkflowJobs(workflow: Workflow): void {
  assertLightJob(workflow);
  const runs = workflowRuns(workflow);
  assert.ok(runs.includes("npm run test:e2e"), "CI must test the built page in Chrome");
  // The gitleaks job itself checks out the full history; no job widens the read-only token.
  const secretScan = findJobByRun(workflow, /\bgitleaks" git\b/u);
  assert.ok(secretScan, "CI must scan the Git history for secrets");
  assert.ok(
    (secretScan.steps ?? []).some((step) => step.with?.["fetch-depth"] === 0),
    "the secret scan needs the full history",
  );
  // npm run check no longer checks links (lychee does, and needs the program): keep its CI job.
  const linkCheck = findJobByRun(workflow, /lychee" --config lychee\.toml\b/u);
  assert.ok(linkCheck, "CI must check local links and anchors with lychee");
  [findJobByRun(workflow, /npm run test:e2e/u), secretScan, linkCheck].forEach((job) => {
    assert.equal(job?.if, BY_HAND_ONLY, "the heavy jobs start only by hand");
  });
}

function assertPinnedActions(workflow: Workflow, workflowText: string): void {
  const steps = Object.values(workflow.jobs).flatMap((job) => job.steps ?? []);
  // Every uses: entry, including subpaths and quoted values, is pinned to a full commit SHA.
  const actions = steps.flatMap((step) => (step.uses ? [step.uses] : []));
  assert.equal(actions.length, (workflowText.match(/^\s*(?:-\s+)?uses:/gmu) ?? []).length);
  actions.forEach((action) => {
    assert.match(action, /^[\w.-]+\/[\w./-]+@[0-9a-f]{40}$/u, `${action} must be pinned to a SHA`);
  });
  Object.entries(workflow.jobs).forEach(([name, job]) => {
    assert.equal(job.permissions, undefined, `job ${name} must not override permissions`);
  });
}

test("CI runs the pre-push check, the Chrome test, a link check and a full-history secret scan on pinned actions", async () => {
  const [workflowText, prePush, preCommit] = await Promise.all([
    read(".github/workflows/ci.yml"),
    read(".githooks/pre-push"),
    read(".githooks/pre-commit"),
  ]);
  const workflow = parse(workflowText) as Workflow;
  assertHookScripts(prePush, [...checks.hooks["pre-push"], "check:project"]);
  assertHookScripts(preCommit, checks.hooks["pre-commit"]);
  assertTriggers(workflow);
  assertWorkflowJobs(workflow);
  assertPinnedActions(workflow, workflowText);
});

test("CodeQL analyzes every pull request and can be started by hand, on pinned actions", async () => {
  const workflowText = await read(".github/workflows/codeql.yml");
  const workflow = parse(workflowText) as Workflow;
  assert.deepEqual(Object.keys(workflow.on), ["pull_request", "workflow_dispatch"]);
  assert.deepEqual(workflow.permissions, { contents: "read" });
  const steps = Object.values(workflow.jobs).flatMap((job) => job.steps ?? []);
  assert.ok(steps.some((step) => step.uses?.startsWith("github/codeql-action/analyze@")));
  steps.forEach((step) => {
    assert.match(step.uses ?? "", /^[\w.-]+\/[\w./-]+@[0-9a-f]{40}$/u);
  });
});

test("security policy points to private vulnerability reporting", async () => {
  assert.match(
    await read("SECURITY.md"),
    /https:\/\/github\.com\/apolenkov\/ai-pdlc-learning-stage-3\/security\/advisories\/new/u,
  );
});

test("OpenSpec paths follow the repository or Store configuration", async () => {
  const config = await read("openspec/config.yaml");
  if (!/^store:\s*sdd-credit-calculator-product-meta\s*$/mu.test(config)) {
    await Promise.all(
      ["openspec/specs", "openspec/changes"].map((dir) => access(resolve(root, dir))),
    );
    return;
  }
  await Promise.all(
    ["openspec/specs", "openspec/changes"].map(async (dir) => {
      await assert.rejects(
        access(resolve(root, dir)),
        /ENOENT/u,
        `${dir} must not exist beside a Store-only config`,
      );
    }),
  );
});
