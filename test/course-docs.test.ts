import assert from "node:assert/strict";
import { access, readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { test } from "node:test";

// In a course repository README.md and AGENTS.md are the product: learners follow them step by
// step. These tests pin the facts the route depends on (addresses, branch names, commands, file
// names, the baseline size, the planning-only boundary) and not the wording of the prose, so an
// edit that keeps the facts passes. Calculator behaviour is tested in test/calculator*.test.ts.
const root = resolve(import.meta.dirname, "..");
const read = (path: string) => readFile(resolve(root, path), "utf8");
const mentions = (text: string, ...facts: string[]) => {
  for (const fact of facts) assert.ok(text.includes(fact), `missing: ${fact}`);
};

test("README names the route's files, branches and commands", async () => {
  const readme = await read("README.md");
  mentions(
    readme,
    "request-and-answers.md",
    "intent-template.md",
    "examples/clear-calculation-result.md",
    "intents/clear-calculation-result.md",
    "guides/s3-openspec.html",
    "new change add-reset-and-years-term --schema spec-driven",
    "git clone https://github.com/your_login/ai-pdlc-learning-stage-3.git",
    "git push -u origin course/your_login/stage-3-base",
    "git push -u origin course/your_login/stage-3-reset-years",
    "Git: Clone",
    "Create new branch",
    "Source Control",
    "Publish Branch"
  );
  assert.match(readme, /planning MR имеет source.*stage-3-reset-years.*target.*stage-3-base/su);
  // Two sequences up to the address of the learner's copy, then the shared clone.
  assert.match(readme, /GitHub: откройте.*\*\*Fork\*\*.*\*\*Create fork\*\*/su);
  assert.match(
    readme,
    /GitLab: \*\*New project\*\*.*\*\*Import project\*\*.*\*\*Repository by URL\*\*.*https:\/\/github\.com\/apolenkov\/ai-pdlc-learning-stage-3\.git.*\*\*Create project\*\*/su
  );
  assert.ok(readme.indexOf("Create project") < readme.indexOf("Git: Clone Repository"));
  assert.doesNotMatch(readme, /корпоративн|git remote add|\.kilocode/u);

  // The main route is the browser and VS Code; the terminal equivalents are folded into one block,
  // while commit and push stay in the main text next to the VS Code actions.
  assert.ok(
    readme.indexOf("Git: Clone") < readme.indexOf("git clone https://github.com/your_login/")
  );
  const terminalBlock =
    /<details><summary>Развернуть точные команды<\/summary>([\s\S]*?)<\/details>/u.exec(readme);
  assert.ok(terminalBlock);
  const mainText = readme.slice(0, terminalBlock.index);
  mentions(
    mainText,
    '**Commit** (`git commit -m "docs: propose reset and year-based term"`)',
    "`git push -u origin course/your_login/stage-3-base`",
    "`git push -u origin course/your_login/stage-3-reset-years`"
  );
  mentions(
    terminalBlock[1] ?? "",
    "git clone https://github.com/your_login/ai-pdlc-learning-stage-3.git",
    "git push -u origin course/your_login/stage-3-base",
    "git push -u origin course/your_login/stage-3-reset-years"
  );
});

test("README links only to the public course hosts and owners", async () => {
  const readme = await read("README.md");
  // Any scheme, scheme-relative or scp-style address must lead to a public course host and owner.
  const readmeAddresses = [
    ...[
      ...readme.matchAll(
        /(?:\b[a-z][a-z0-9+.-]*:)?\/\/(?:[^@/\s)`'"<>]+@)?([^/:\s)`'"<>]+)(?::\d+)?(\/[^\s)`'"<>]*)?/giu
      )
    ].map((match) => ({ host: (match[1] ?? "").toLowerCase(), path: match[2] ?? "" })),
    ...[...readme.matchAll(/\b[\w.-]+@([\w-]+(?:\.[\w-]+)+):(\S*)/gu)].map((match) => ({
      host: (match[1] ?? "").toLowerCase(),
      path: `/${match[2]}`
    }))
  ];
  const publicGitHubOwners = ["apolenkov", "your_login", "Fission-AI"];
  assert.deepEqual(
    readmeAddresses
      .filter(({ host, path }) =>
        host === "github.com"
          ? !publicGitHubOwners.includes(path.split("/")[1] ?? "")
          : host !== "apolenkov.github.io"
      )
      .map(({ host, path }) => `${host}${path}`),
    [],
    "README links only to the public course hosts and owners, never to a corporate one"
  );
});

test("the contributing guide names the canonical personal base branch", async () => {
  const contributing = await read("CONTRIBUTING.md");
  assert.match(contributing, /course\/your_login\/stage-3-base/u);
  assert.doesNotMatch(contributing, /stage-3-import-base/u);
});

test("the cumulative contract maps current and pending behavior without claiming implementation", async () => {
  const [config, traceability, transfer] = await Promise.all([
    read("openspec/config.yaml"),
    read("docs/templates/requirements-traceability.md"),
    read("docs/templates/stage-2-transfer.md")
  ]);
  const storeOnly = /^store:\s*sdd-credit-calculator-product-meta\s*$/mu.test(config);
  if (storeOnly) {
    await assert.rejects(access(resolve(root, "openspec/specs")), /ENOENT/u);
    await assert.rejects(access(resolve(root, "openspec/changes")), /ENOENT/u);
  } else {
    const baseline = await read("openspec/specs/credit-calculator/spec.md");
    assert.match(baseline, /Ошибка очищает предыдущий результат/u);
    assert.doesNotMatch(baseline, /Сброс формы|Срок в годах|20 лет/u);
  }
  mentions(
    traceability,
    "3 000 000 / 16 / 240",
    "`0,5→6` и `20→240`",
    "незавершённая реализация",
    "Main specs: `<ACTUAL_PATHS_OR_EXPLICIT_EMPTY>`",
    "Active Changes: `<ALL_ACTIVE_CHANGE_PATHS>`",
    "Источник планирования (SHA)",
    "Service pin"
  );
  mentions(
    transfer,
    "Полный SHA принятого R2",
    "Исходный путь: `specification.md`",
    "course/<login>/"
  );
});

test("the developer handoff separates repo-local and Store planning from code authorization", async () => {
  const handoff = await read("docs/developer-handoff.md");
  mentions(
    handoff,
    "instructions apply --change add-reset-and-years-term --json",
    "course_source=../ai-pdlc-learning-stage-1",
    "course_source=../ai-pdlc-learning-stage-2",
    'git -C "$course_source" show "${source_sha}:specification.md"',
    "store doctor sdd-credit-calculator-product-meta --json",
    "store-only-config.yaml",
    "не запускайте Apply"
  );
  assert.match(handoff, /\.workspace\/services\/credit-calculator.*read-only/u);
  assert.doesNotMatch(
    handoff,
    /sdd-credit-calculator-(?:stage-[12]-example|product-meta-example)/u
  );
});

test("package metadata uses the current repository name", async () => {
  const [manifest, lockfile] = await Promise.all([read("package.json"), read("package-lock.json")]);
  for (const content of [manifest, lockfile]) {
    assert.match(content, /"name": "ai-pdlc-learning-stage-3"/u);
    assert.doesNotMatch(content, /"name": "sdd-credit-calculator-example"/u);
  }
});

test("the agreed reset and year-term behavior stays planning-only", async () => {
  const [readme, design, agents] = await Promise.all([
    read("README.md"),
    read("DESIGN.md"),
    read("AGENTS.md")
  ]);
  for (const content of [readme, design]) {
    assert.match(content, /3 000 000/u);
    assert.match(content, /16%?/u);
    assert.match(content, /240/u);
    assert.match(content, /0,5/u);
    assert.match(content, /20 лет/u);
    assert.match(content, /переключ|режим «месяцы/iu);
  }
  mentions(readme, "Apply не выполняется");
  assert.match(
    agents,
    /Apply, правки приложения\/runtime-тестов, закрытие tasks и архивирование Change запрещены/u
  );
});

test("the baseline spec stays 3 requirements and 6 scenarios; personal branches are fully prefixed", async () => {
  const [spec, agents, contributing] = await Promise.all([
    read("openspec/specs/credit-calculator/spec.md"),
    read("AGENTS.md"),
    read("CONTRIBUTING.md")
  ]);
  assert.equal((spec.match(/^### Requirement:/gmu) ?? []).length, 3);
  assert.equal((spec.match(/^#### Scenario:/gmu) ?? []).length, 6);
  for (const doc of [agents, contributing]) {
    assert.doesNotMatch(
      doc,
      /(?<!course\/(?:your_login|<login>)\/)stage-3-(?:base|reset-years)\b/u
    );
  }
});
