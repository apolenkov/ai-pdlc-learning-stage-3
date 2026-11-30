import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { readdir, readFile } from "node:fs/promises";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const AGENT_SKILLS_URL = new URL("../.agents/skills/", import.meta.url);
const REPO_ROOT = fileURLToPath(new URL("../", import.meta.url));

// Planning-only set for the analytical stage: create or continue a Change
// (propose), think through open branches (explore), and revise existing
// artifacts after review feedback (update). Apply/archive/sync stay out of
// the learner path on this stage.
const EXPECTED_SKILLS = [
  "openspec-explore",
  "openspec-propose",
  "openspec-update-change",
];

// OpenSpec 2.2 installs the router skill with every profile; it only picks
// one of the installed skills.
const ROUTER_SKILL = "openspec";

const ROUTER_REFERENCES = [
  "answers.md",
  "where-things-stand.md",
  "without-skills.md",
];

const FORBIDDEN_SKILLS = [
  "openspec-apply-change",
  "openspec-archive-change",
  "openspec-bulk-archive-change",
  "openspec-continue-change",
  "openspec-ff-change",
  "openspec-new-change",
  "openspec-onboard",
  "openspec-sync-specs",
  "openspec-verify-change",
];

async function readSkill(dirName: string): Promise<string> {
  return readFile(new URL(`${dirName}/SKILL.md`, AGENT_SKILLS_URL), "utf8");
}

test("OpenSpec skills live in the universal .agents/skills location", async () => {
  const entries = (await readdir(AGENT_SKILLS_URL, { withFileTypes: true }))
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort();
  assert.deepEqual(entries, [...EXPECTED_SKILLS, ROUTER_SKILL].sort());
  const target = await readFile(
    new URL(".openspec-target", AGENT_SKILLS_URL),
    "utf8",
  );
  assert.deepEqual(
    target
      .split(/\r?\n/u)
      .filter(Boolean)
      .sort(),
    ["agents", "kilocode"],
  );
  for (const dirName of EXPECTED_SKILLS) {
    const files = await readdir(new URL(`${dirName}/`, AGENT_SKILLS_URL));
    assert.deepEqual(files, ["SKILL.md"]);
    const skill = await readSkill(dirName);
    assert.match(skill, new RegExp(`^name: ${dirName}$`, "mu"));
    assert.doesNotMatch(skill, /generatedBy:/u);
    assert.match(skill, /^allowed-tools: Bash\(openspec:\*\)$/mu);
  }
  const routerFiles = (
    await readdir(new URL(`${ROUTER_SKILL}/`, AGENT_SKILLS_URL))
  ).sort();
  assert.deepEqual(routerFiles, ["SKILL.md", "references"]);
  const referenceFiles = (
    await readdir(new URL(`${ROUTER_SKILL}/references/`, AGENT_SKILLS_URL))
  ).sort();
  assert.deepEqual(referenceFiles, ROUTER_REFERENCES);
  const router = await readSkill(ROUTER_SKILL);
  assert.match(router, new RegExp(`^name: ${ROUTER_SKILL}$`, "mu"));
  assert.match(router, /^allowed-tools: Bash\(openspec:\*\)$/mu);
});

test("OpenSpec 2.x removed the /opsx Kilo commands", () => {
  // The 2.x installer no longer writes /opsx command files for Kilo.
  assert.equal(
    existsSync(new URL("../.kilo/command/", import.meta.url)),
    false,
    ".kilo/command must stay absent",
  );
  assert.equal(
    existsSync(new URL("../.kilo/", import.meta.url)),
    false,
    ".kilo must stay absent",
  );
});

test("the planning boundary stays enforced in universal skills", async () => {
  const propose = await readSkill("openspec-propose");
  assert.match(propose, /^description: Propose a new OpenSpec change/mu);
  assert.match(
    propose,
    /\*\*Planning boundary\*\*: This workflow creates planning artifacts only\./u,
  );
  assert.match(propose, /Do not edit project code\./u);

  const update = await readSkill("openspec-update-change");
  assert.match(update, /^description: Update an OpenSpec change/mu);
  assert.match(update, /Never edit code\./u);

  const explore = await readSkill("openspec-explore");
  assert.match(explore, /^description: Enter OpenSpec explore mode/mu);
  assert.match(explore, /NEVER write code or implement features/u);
});

test("contract workflows do not leak into the planning tree", async () => {
  const skillDirs = (await readdir(AGENT_SKILLS_URL)).sort();
  for (const name of FORBIDDEN_SKILLS) {
    assert.ok(!skillDirs.includes(name), `unexpected skill: ${name}`);
  }
});

test("tracked integration tree is exactly the planning subset", async () => {
  const tracked = execFileSync(
    "git",
    ["ls-files", "-z", "--", ".agents", ".kilo", ".kilocode", ".opencode"],
    { cwd: REPO_ROOT, encoding: "utf8" },
  )
    .split("\0")
    .filter(Boolean)
    .sort();
  const expected = [
    ".agents/skills/.openspec-target",
    ...EXPECTED_SKILLS.map((dirName) => `.agents/skills/${dirName}/SKILL.md`),
    `.agents/skills/${ROUTER_SKILL}/SKILL.md`,
    ...ROUTER_REFERENCES.map(
      (file) => `.agents/skills/${ROUTER_SKILL}/references/${file}`,
    ),
  ].sort();
  assert.deepEqual(tracked, expected);
});

test("retired integration layouts do not return", () => {
  for (const legacy of [".kilo", ".kilo/skills", ".kilocode", ".opencode"]) {
    assert.equal(
      existsSync(new URL(`../${legacy}/`, import.meta.url)),
      false,
      `${legacy} must stay absent`,
    );
  }
});
