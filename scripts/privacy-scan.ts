import { readFileSync } from "node:fs";
import { extname, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { listRepositoryFiles } from "./repository-files.ts";

// A pattern search, not data-flow analysis: an early signal next to the CSP in the built page.
// Secrets are not searched here: gitleaks does that in CI (and `npm run secrets:scan`).
const sourceExtensions = new Set([".cjs", ".js", ".mjs", ".ts", ".tsx"]);

const forbiddenFiles = [
  // .env and .env.*, except the committed .env.example template; its contents are still scanned.
  /(^|\/)\.env(?!\.example$)($|\.)/,
  /(^|\/)\.workspace\//,
  /(^|\/)id_(?:rsa|dsa|ecdsa|ed25519)$/,
  /\.(?:key|pem|p12|pfx)$/
];

const sourceRules = [
  {
    label: "найден сетевой API",
    pattern: /\b(?:fetch|XMLHttpRequest|WebSocket|EventSource|sendBeacon)\b/
  },
  {
    label: "найдено хранилище браузера",
    pattern:
      /\b(?:localStorage|sessionStorage|indexedDB)\b|\bcaches\.|\bdocument\.cookie\b|\bcookieStore\b/
  },
  {
    // CSP does not stop navigation, so leaving the page with data in the URL is caught here.
    label: "найден переход на другой адрес",
    pattern:
      /\bwindow\.open\s*(?:\?\.\s*)?\(|\blocation\s*(?:\.\s*(?:href|pathname|search|hash|host|hostname|port|protocol)\s*)?(?:\+|\|\||&&|\?\?)?=(?![=>])|\blocation\s*\.\s*(?:assign|replace)\s*(?:\?\.\s*)?\(/
  },
  {
    label: "найдена загрузка внешнего ресурса",
    pattern: /\bimport\s*\(|\bnew\s+(?:Image|Worker|SharedWorker)\b/
  }
];

const pageRules = [
  {
    label: "ресурс загружается с внешнего адреса",
    pattern:
      /<(?:script|link|img|iframe|source|video|audio|embed|track|object)\b[^>]*\b(?:src|href|data|srcset)\s*=\s*["']?(?:https?:)?\/\//i
  },
  { label: "встроенный скрипт", pattern: /<script\b(?![^>]*\bsrc\s*=)[^>]*>/i },
  { label: "форма отправляет данные", pattern: /<form\b[^>]*\baction\s*=/i }
];

const styleRules = [
  {
    label: "стиль загружает внешний ресурс",
    pattern: /url\(\s*["']?(?:https?:)?\/\/|@import\b/i
  }
];

/** Every finding as "path: reason"; an empty list means the tree passed. */
export function findPrivacyIssues(root: string): string[] {
  const errors: string[] = [];
  const report = (file: string, label: string) =>
    errors.push(`${relative(root, file).split(sep).join("/")}: ${label}`);
  const check = (file: string, content: string, rules: { label: string; pattern: RegExp }[]) => {
    for (const { label, pattern } of rules) {
      if (pattern.test(content)) report(file, label);
    }
  };

  for (const file of listRepositoryFiles(root)) {
    const name = relative(root, file).split(sep).join("/");
    if (forbiddenFiles.some((pattern) => pattern.test(name))) {
      errors.push(`запрещённый файл: ${name}`);
    }
    const extension = extname(file);
    // public/ is copied into the build as is, so its scripts follow the same rules as src/.
    const rules = [
      /^(?:src|public)\//u.test(name) && sourceExtensions.has(extension) ? sourceRules : [],
      extension === ".html" ? pageRules : [],
      extension === ".css" ? styleRules : []
    ].flat();
    if (rules.length > 0) check(file, readFileSync(file, "utf8"), rules);
  }
  return errors;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const errors = findPrivacyIssues(resolve(import.meta.dirname, ".."));
  if (errors.length > 0) {
    throw new Error(`Проверка приватности не пройдена:\n- ${errors.join("\n- ")}`);
  }
  console.log(
    "Проверка приватности пройдена: сетевых API, хранилищ браузера и внешних ресурсов не найдено."
  );
}
