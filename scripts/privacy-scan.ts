import { readFileSync } from "node:fs";
import { extname, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { listRepositoryFiles } from "./repository-files.ts";

// A pattern search, not data-flow analysis: an early signal next to the CSP in the built page.
const sourceExtensions = new Set([".cjs", ".js", ".mjs", ".ts", ".tsx"]);

const forbiddenFiles = [
  /(^|\/)\.env($|\.)/,
  /(^|\/)\.workspace\//,
  /(^|\/)id_(?:rsa|dsa|ecdsa|ed25519)$/,
  /\.(?:key|pem|p12|pfx)$/
];

// Prefixes are split so that this file does not match itself.
const secretPatterns = [
  { label: "закрытый ключ", pattern: new RegExp("BEGIN (?:[A-Z]+ )*" + "PRIVATE KEY") },
  { label: "API-ключ", pattern: new RegExp("\\b" + "sk" + "-[A-Za-z0-9_-]{20,}") },
  { label: "GitHub-токен", pattern: new RegExp("\\b" + "gh" + "[pousr]_[A-Za-z0-9]{20,}") },
  { label: "GitHub-токен", pattern: new RegExp("\\b" + "github" + "_pat_[A-Za-z0-9_]{20,}") },
  { label: "GitLab-токен", pattern: new RegExp("\\b" + "gl" + "pat-[A-Za-z0-9_-]{20,}") },
  { label: "ключ AWS", pattern: new RegExp("\\b" + "AK" + "IA[0-9A-Z]{16}\\b") },
  { label: "токен npm", pattern: new RegExp("_auth" + "Token=(?!\\$\\{)\\S+") },
  { label: "Bearer-токен", pattern: /\bBearer\s+[A-Za-z0-9._~+/=-]{20,}/i }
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
    // .env.example, in any folder, is allowed as a file, but its contents are still scanned.
    const envTemplate = name === ".env.example" || name.endsWith("/.env.example");
    if (!envTemplate && forbiddenFiles.some((pattern) => pattern.test(name))) {
      errors.push(`запрещённый файл: ${name}`);
    }
    // Binary files are read as text too: a secret pasted into any file must not slip through.
    const content = readFileSync(file, "utf8");
    check(file, content, secretPatterns);

    const extension = extname(file);
    // public/ is copied into the build as is, so its scripts follow the same rules as src/.
    if (/^(?:src|public)\//u.test(name) && sourceExtensions.has(extension))
      check(file, content, sourceRules);
    if (extension === ".html") check(file, content, pageRules);
    if (extension === ".css") check(file, content, styleRules);
  }
  return errors;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const errors = findPrivacyIssues(resolve(import.meta.dirname, ".."));
  if (errors.length > 0) {
    throw new Error(`Проверка приватности не пройдена:\n- ${errors.join("\n- ")}`);
  }
  console.log(
    "Проверка приватности пройдена: секретов, сетевых API, хранилищ браузера и внешних ресурсов не найдено."
  );
}
