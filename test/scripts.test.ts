import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, dirname, join } from "node:path";
import { describe, it, type TestContext } from "node:test";
import { findBrokenLinks } from "../scripts/check-local-links.ts";
import { findPrivacyIssues } from "../scripts/privacy-scan.ts";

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
  const root = await mkdtemp(join(tmpdir(), "stage4-scripts-"));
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

  it("allows an npm token taken from the environment", async (t) => {
    const root = await fixture(t, {
      ".npmrc": `//registry.npmjs.org/:${"_auth" + "Token"}=\${NPM_TOKEN}`
    });
    assert.deepEqual(findPrivacyIssues(root), []);
  });

  it("scans the content of the committed .env.example template", async (t) => {
    const root = await fixture(t, {
      ".env.example": `TOKEN=${fake("gh" + "p_")}`,
      "app/.env.example": "TOKEN="
    });
    assert.deepEqual(findPrivacyIssues(root), [".env.example: GitHub-токен"]);
  });

  it("in a Git work tree skips the files that .gitignore keeps out of commits", async (t) => {
    const root = await fixture(t, {
      ".gitignore": ".env\n.kilo/worktrees/\n",
      ".env": "LOCAL=1",
      ".kilo/worktrees/copy/notes.md": `TOKEN=${fake("gh" + "p_")}`,
      "deploy/.env.production": "X=1"
    });
    execFileSync("git", ["init", "--quiet"], { cwd: root });
    assert.deepEqual(findPrivacyIssues(root), ["запрещённый файл: deploy/.env.production"]);
  });

  it("finds network, storage and resource loading in src", async (t) => {
    const root = await fixture(t, {
      "src/a.ts": "await fetch('/x');",
      "src/b.ts": "localStorage.setItem('k', 'v');",
      "src/c.ts": "await import('./later.ts');",
      "src/d.ts": "new Image().src = '/pixel';",
      "test/e.ts": "await fetch('/allowed-outside-src');"
    });
    assert.deepEqual(findPrivacyIssues(root).sort(), [
      "src/a.ts: найден сетевой API",
      "src/b.ts: найдено хранилище браузера",
      "src/c.ts: найдена загрузка внешнего ресурса",
      "src/d.ts: найдена загрузка внешнего ресурса"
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

  it("reports missing targets, but not shell examples in fenced blocks", async (t) => {
    const root = await fixture(t, {
      "README.md": "[gone](missing.md)\n\n```bash\necho [x](not-a-link.md)\n```\n",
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
