import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { test } from "node:test";

const root = resolve(import.meta.dirname, "..");
const read = (path: string) => readFile(resolve(root, path), "utf8");

test("CI and the pre-push hook run the same full check", async () => {
  const [workflow, hook] = await Promise.all([
    read(".github/workflows/ci.yml"),
    read(".githooks/pre-push")
  ]);

  assert.match(hook, /^exec npm run check$/mu);
  assert.match(workflow, /^\s+- run: npm run check$/mu);
  assert.match(workflow, /^on:\n {2}push:\n {4}branches: \[main\]\n {2}pull_request:\n/mu);
  assert.match(workflow, /^permissions:\n {2}contents: read$/mu);
  const actions = [...workflow.matchAll(/uses: [\w.-]+\/[\w.-]+@(\S+)/gu)];
  assert.ok(actions.length > 0);
  for (const [, ref] of actions) {
    assert.match(ref, /^[0-9a-f]{40}$/u, "actions are pinned to a full commit SHA");
  }
});
