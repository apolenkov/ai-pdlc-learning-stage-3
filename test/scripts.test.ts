import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { devNull, tmpdir } from "node:os";
import { basename, dirname, join } from "node:path";
import { describe, it, type TestContext } from "node:test";
import { findBrokenLinks } from "../scripts/check-local-links.ts";
import { installHooks } from "../scripts/install-hooks.ts";
import { findPrivacyIssues } from "../scripts/privacy-scan.ts";
import { gitEnvironment } from "../scripts/repository-files.ts";

// Tests run inside the pre-push hook too: without this, `git init` would reinitialise the real
// repository named by the inherited GIT_DIR.
const git = (root: string, ...args: string[]) =>
  execFileSync("git", args, { cwd: root, env: gitEnvironment, stdio: "ignore" });

async function writeTree(root: string, files: Record<string, string | Uint8Array>): Promise<void> {
  for (const [name, content] of Object.entries(files)) {
    await mkdir(dirname(join(root, name)), { recursive: true });
    await writeFile(join(root, name), content);
  }
}

async function fixture(
  t: TestContext,
  files: Record<string, string | Uint8Array>
): Promise<string> {
  const root = await mkdtemp(join(tmpdir(), "course-scripts-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  await writeTree(root, files);
  return root;
}

// Fake credentials are assembled at run time so the repository scan does not flag this file.
const fake = (prefix: string, body = "A1b2C3d4E5f6G7h8I9j0K1l2") => prefix + body;

const cleanPage = `<!doctype html>
<link rel="icon" href="data:image/svg+xml,%3Csvg%3E%3C/svg%3E" />
<link rel="stylesheet" href="./styles.css" />
<a href="https://example.org/course">Курс</a>
<script type="module" src="./src/app.ts"></script>`;

describe("privacy scan", () => {
  it("passes a clean tree, including binary files", async (t) => {
    const root = await fixture(t, {
      "index.html": cleanPage,
      "styles.css": "body { background: url(./bg.svg); }",
      "src/app.ts": "document.body.textContent = String(1 + 1);",
      "docs/demo.gif": new Uint8Array([71, 73, 70, 0, 1, 2])
    });
    assert.deepEqual(findPrivacyIssues(root), []);
  });

  it("finds credentials in files with and without an extension", async (t) => {
    const root = await fixture(t, {
      ".githooks/pre-push": `export TOKEN=${fake("gl" + "pat-")}`,
      ".npmrc": `//registry.npmjs.org/:${"_auth" + "Token"}=${fake("npm_")}`,
      "notes.txt": `-----${"BEGIN OPENSSH " + "PRIVATE KEY"}-----`,
      "config.json": `{"key": "${"AK" + "IA"}ABCDEFGHIJKLMNOP"}`,
      id_ed25519: "not a real key"
    });
    assert.deepEqual(findPrivacyIssues(root).sort(), [
      ".githooks/pre-push: GitLab-токен",
      ".npmrc: токен npm",
      "config.json: ключ AWS",
      "notes.txt: закрытый ключ",
      "запрещённый файл: id_ed25519"
    ]);
  });

  it("allows .env.example in any folder but scans what it contains", async (t) => {
    const root = await fixture(t, {
      ".env.example": `TOKEN=${fake("gh" + "p_")}`,
      "app/.env.example": "TOKEN=",
      ".workspace/.env.example": "TOKEN="
    });
    // The template exception lifts only the .env rule: .workspace/ stays forbidden.
    assert.deepEqual(findPrivacyIssues(root).sort(), [
      ".env.example: GitHub-токен",
      "запрещённый файл: .workspace/.env.example"
    ]);
  });

  it("in a project kept as a subfolder of a checkout still skips what .gitignore lists", async (t) => {
    const root = await fixture(t, {
      "pkg/.gitignore": ".env\n",
      "pkg/.env": "LOCAL=1",
      "pkg/src/a.ts": "await fetch('/x');"
    });
    git(root, "init", "--quiet");
    assert.deepEqual(findPrivacyIssues(join(root, "pkg")), ["src/a.ts: найден сетевой API"]);
  });

  it("scans every file of a folder for which git lists nothing, such as an ignored one", async (t) => {
    const root = await fixture(t, {
      ".gitignore": "dist/\n",
      "dist/unpacked/.env": "LOCAL=1",
      "dist/unpacked/src/a.ts": "await fetch('/x');"
    });
    git(root, "init", "--quiet");
    assert.deepEqual(findPrivacyIssues(join(root, "dist/unpacked")).sort(), [
      "src/a.ts: найден сетевой API",
      "запрещённый файл: .env"
    ]);
  });

  it("keeps a whitelist .gitignore of a project kept inside a checkout", async (t) => {
    const root = await fixture(t, {
      "pkg/.gitignore": "*\n!.gitignore\n!src/\n!src/**\n",
      "pkg/.env": "LOCAL=1",
      "pkg/src/a.ts": "await fetch('/x');"
    });
    git(root, "init", "--quiet");
    assert.deepEqual(findPrivacyIssues(join(root, "pkg")), ["src/a.ts: найден сетевой API"]);
  });

  it("in a git checkout skips ignored files but scans untracked ones", async (t) => {
    const root = await fixture(t, {
      ".gitignore": "coverage/\n.env\n",
      ".env": `TOKEN=${fake("gh" + "p_")}`,
      "coverage/index.html": "<script>window.report = 1</script>",
      "coverage/page.md": "[gone](missing.md)",
      "src/new.ts": "await fetch('/x');"
    });
    git(root, "init", "--quiet");
    // A path still in the index but now a folder must not crash the scan.
    await writeTree(root, { "notes.txt": "plain" });
    git(root, "add", "notes.txt");
    await rm(join(root, "notes.txt"));
    await writeTree(root, { "notes.txt/inner.txt": "plain" });
    assert.deepEqual(findPrivacyIssues(root), ["src/new.ts: найден сетевой API"]);
    assert.deepEqual(findBrokenLinks(root), []);
  });

  it("allows an npm token taken from the environment", async (t) => {
    const root = await fixture(t, {
      ".npmrc": `//registry.npmjs.org/:${"_auth" + "Token"}=\${NPM_TOKEN}`
    });
    assert.deepEqual(findPrivacyIssues(root), []);
  });

  it("finds network, storage and resource loading in src and public", async (t) => {
    const root = await fixture(t, {
      "src/a.ts": "await fetch('/x');",
      "src/b.ts": "localStorage.setItem('k', 'v');",
      "src/c.ts": "await import('./later.ts');",
      "src/d.ts": "new Image().src = '/pixel';",
      "src/e.ts": "window.open('https://example.org/?amount=' + amount);",
      "src/f.ts": "location.pathname = '/sent/' + amount;",
      "src/h.ts": "location.href += '?amount=' + amount;",
      "src/i.ts": "location.assign?.(url);",
      "public/probe.js": "navigator.sendBeacon('/collect', amount);",
      "src/g.ts":
        "const here = new URL(location.href); if (location.hash === '#x') here.hash = ''; items.map(location => location.id);",
      "test/e.ts": "await fetch('/allowed-outside-src');"
    });
    assert.deepEqual(findPrivacyIssues(root).sort(), [
      "public/probe.js: найден сетевой API",
      "src/a.ts: найден сетевой API",
      "src/b.ts: найдено хранилище браузера",
      "src/c.ts: найдена загрузка внешнего ресурса",
      "src/d.ts: найдена загрузка внешнего ресурса",
      "src/e.ts: найден переход на другой адрес",
      "src/f.ts: найден переход на другой адрес",
      "src/h.ts: найден переход на другой адрес",
      "src/i.ts: найден переход на другой адрес"
    ]);
  });

  it("finds external resources, inline scripts and form targets in pages and styles", async (t) => {
    const root = await fixture(t, {
      "a.html": '<script src="https://cdn.example.org/x.js"></script>',
      "b.html": "<script>console.log(1)</script>",
      "c.html": '<form action="/collect"></form>',
      "d.html": '<link rel="stylesheet" href="//fonts.example.org/f.css">',
      "e.css": "@import 'other.css';",
      "f.css": "body { background: url(https://example.org/bg.png); }"
    });
    assert.deepEqual(findPrivacyIssues(root).sort(), [
      "a.html: ресурс загружается с внешнего адреса",
      "b.html: встроенный скрипт",
      "c.html: форма отправляет данные",
      "d.html: ресурс загружается с внешнего адреса",
      "e.css: стиль загружает внешний ресурс",
      "f.css: стиль загружает внешний ресурс"
    ]);
  });
});

describe("local link check", () => {
  it("accepts existing files and Markdown links to folders", async (t) => {
    const root = await fixture(t, {
      "README.md": "[doc](docs/guide.md) [folder](docs/) [site](https://example.org) [top](#top)",
      "docs/guide.md": "# Guide",
      "index.html": '<a href="site/">site</a>',
      "site/index.html": "<p>ok</p>"
    });
    assert.deepEqual(findBrokenLinks(root), []);
  });

  it("does not let a stray backtick hide a broken link", async (t) => {
    const root = await fixture(t, {
      "a.md": "- uses `cmd\n- see [gone](missing-a.md) and `x`",
      "b.md": "Use ``` here. [gone](missing-b.md)\nand `x`",
      "c.md": "## Flag `-x\nSee [gone](missing-c.md) for `y`"
    });
    assert.deepEqual(findBrokenLinks(root).sort(), [
      "a.md → missing-a.md",
      "b.md → missing-b.md",
      "c.md → missing-c.md"
    ]);
  });

  it("treats any URL scheme and //host as external", async (t) => {
    const root = await fixture(t, {
      "README.md":
        "[a](HTTPS://EXAMPLE.ORG) [b](tel:+10000000000) [c](ftp://example.org/f) [d](//cdn.example.org/x)"
    });
    assert.deepEqual(findBrokenLinks(root), []);
  });

  it("reports missing targets, but not code examples", async (t) => {
    const root = await fixture(t, {
      "README.md": [
        "[gone](missing.md)",
        "```bash\necho [x](not-a-link.md)\n```",
        "~~~\n[y](not-a-link.md)\n~~~",
        "- item\n\n  ```md\n  [z](not-a-link.md)\n  ```",
        "Inline `[w](not-a-link.md)` code and ``[v](`not-a-link`.md)`` too.",
        "~~~\n[u](not-a-link.md)\n~~~~"
      ].join("\n\n"),
      "index.html": '<a href="docs/">docs</a>',
      "docs/guide.md": "# Guide"
    });
    assert.deepEqual(findBrokenLinks(root).sort(), [
      "README.md → missing.md",
      "index.html → docs/"
    ]);
  });

  it("reports a link out of the root even into a sibling folder with the same prefix", async (t) => {
    const root = await fixture(t, {});
    const sibling = `${root}-copy`;
    t.after(() => rm(sibling, { recursive: true, force: true }));
    await writeTree(sibling, { "file.md": "# Outside" });
    await writeTree(root, { "README.md": `[out](../${basename(sibling)}/file.md)` });
    assert.deepEqual(findBrokenLinks(root), [`README.md → ../${basename(sibling)}/file.md`]);
  });
});

describe("installHooks", () => {
  // The developer's own git configuration and the CI variable of a runner must not leak in.
  const isolated = {
    ...gitEnvironment,
    CI: "",
    GIT_CONFIG_GLOBAL: devNull,
    GIT_CONFIG_SYSTEM: devNull
  };
  const hooksPath = (root: string) => {
    try {
      return execFileSync("git", ["config", "--get", "core.hooksPath"], {
        cwd: root,
        env: isolated,
        encoding: "utf8",
        stdio: ["ignore", "pipe", "ignore"]
      }).trim();
    } catch {
      return "";
    }
  };
  const repository = async (t: TestContext) => {
    const root = await fixture(t, {});
    execFileSync("git", ["init", "-q"], { cwd: root, env: isolated });
    return root;
  };

  it("points a fresh checkout at .githooks", async (t) => {
    const root = await repository(t);
    assert.equal(installHooks(root, isolated), "installed");
    assert.equal(hooksPath(root), ".githooks");
  });

  it("keeps a hooks path the developer already set", async (t) => {
    const root = await repository(t);
    execFileSync("git", ["config", "core.hooksPath", "my-hooks"], { cwd: root, env: isolated });
    assert.equal(installHooks(root, isolated), "kept");
    assert.equal(hooksPath(root), "my-hooks");
  });

  it("keeps a hooks path from GIT_CONFIG_GLOBAL in the process environment", async (t) => {
    const root = await repository(t);
    const home = await fixture(t, { gitconfig: "[core]\n\thooksPath = global-hooks\n" });
    const set = { CI: "", GIT_CONFIG_GLOBAL: join(home, "gitconfig"), GIT_CONFIG_SYSTEM: devNull };
    const before = Object.keys(set).map((name) => [name, process.env[name]] as const);
    Object.assign(process.env, set);
    t.after(() => {
      for (const [name, value] of before) {
        if (value === undefined) Reflect.deleteProperty(process.env, name);
        else process.env[name] = value;
      }
    });
    assert.equal(installHooks(root), "kept");
    assert.equal(hooksPath(root), "");
  });

  it("does nothing in CI, without .git and inside a larger checkout", async (t) => {
    const root = await repository(t);
    assert.equal(installHooks(root, { ...isolated, CI: "true" }), "skipped");
    assert.equal(hooksPath(root), "");

    const archive = await fixture(t, {});
    assert.equal(installHooks(archive, isolated), "skipped");

    await writeTree(root, { "project/README.md": "# Project" });
    assert.equal(installHooks(join(root, "project"), isolated), "skipped");
    assert.equal(hooksPath(root), "");
  });
});
