import assert from "node:assert/strict";
import { access, readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { test } from "node:test";
import { parse } from "yaml";

const root = resolve(import.meta.dirname, "..");
const read = (path: string) => readFile(resolve(root, path), "utf8");

type Step = { uses?: string; run?: string; with?: Record<string, unknown> };
type Workflow = {
  on: Record<string, unknown>;
  permissions: Record<string, string>;
  jobs: Record<string, { permissions?: unknown; steps?: Step[] }>;
};

test("CI runs the pre-push check, the Chrome test, a link check and a full-history secret scan on pinned actions", async () => {
  const [workflowText, hook] = await Promise.all([
    read(".github/workflows/ci.yml"),
    read(".githooks/pre-push")
  ]);
  const workflow = parse(workflowText) as Workflow;
  const steps = Object.values(workflow.jobs).flatMap((job) => job.steps ?? []);
  const runs = steps.flatMap((step) => (step.run ? [step.run.trim()] : []));

  assert.match(hook, /^exec npm run check$/mu);
  assert.deepEqual(workflow.on.push, { branches: ["main"] });
  assert.ok("pull_request" in workflow.on, "CI must run on every pull request");
  assert.deepEqual(workflow.permissions, { contents: "read" });
  assert.ok(runs.includes("npm run check"), "CI must run the same npm run check as pre-push");
  assert.ok(runs.includes("npm run test:e2e"), "CI must test the built page in Chrome");
  // The gitleaks job itself checks out the full history; no job widens the read-only token.
  const secretScan = Object.values(workflow.jobs).find((job) =>
    (job.steps ?? []).some((step) => /\bgitleaks" git\b/u.test(step.run ?? ""))
  );
  assert.ok(secretScan, "CI must scan the Git history for secrets");
  assert.ok(
    (secretScan.steps ?? []).some((step) => step.with?.["fetch-depth"] === 0),
    "the secret scan needs the full history"
  );
  // npm run check no longer checks links (lychee does, and needs the program): keep its CI job.
  const linkCheck = Object.values(workflow.jobs).find((job) =>
    (job.steps ?? []).some((step) => /lychee" --config lychee\.toml\b/u.test(step.run ?? ""))
  );
  assert.ok(linkCheck, "CI must check local links and anchors with lychee");
  for (const [name, job] of Object.entries(workflow.jobs)) {
    assert.equal(job.permissions, undefined, `job ${name} must not override permissions`);
  }

  // Every uses: entry, including subpaths and quoted values, is pinned to a full commit SHA.
  const actions = steps.flatMap((step) => (step.uses ? [step.uses] : []));
  assert.equal(actions.length, (workflowText.match(/^\s*(?:-\s+)?uses:/gmu) ?? []).length);
  for (const action of actions) {
    assert.match(action, /^[\w.-]+\/[\w./-]+@[0-9a-f]{40}$/u, `${action} must be pinned to a SHA`);
  }
});

test("security policy points to private vulnerability reporting", async () => {
  assert.match(
    await read("SECURITY.md"),
    /https:\/\/github\.com\/apolenkov\/ai-pdlc-learning-stage-3\/security\/advisories\/new/u
  );
});

test("a Store-only config leaves no local copy of the specs to edit", async (t) => {
  const config = await read("openspec/config.yaml");
  if (!/^store:\s*sdd-credit-calculator-product-meta\s*$/mu.test(config))
    return t.skip("no Store-only config on this branch");
  for (const dir of ["openspec/specs", "openspec/changes"]) {
    await assert.rejects(
      access(resolve(root, dir)),
      /ENOENT/u,
      `${dir} must not exist beside a Store-only config`
    );
  }
});
