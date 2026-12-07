import { readFileSync, statSync } from "node:fs";
import { dirname, extname, isAbsolute, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { listRepositoryFiles } from "./repository-files.ts";

const checkedExtensions = new Set([".html", ".md"]);

function localTarget(rawTarget: string): string | undefined {
  const target = rawTarget.trim().replace(/^<|>$/g, "");
  // Any URL scheme (https:, mailto:, tel:, ...) or a protocol-relative //host is not a local file.
  if (target === "" || target.startsWith("#") || /^(?:[a-z][a-z\d+.-]*:|\/\/)/iu.test(target)) {
    return undefined;
  }
  return target.split(/[?#]/, 1)[0];
}

/**
 * GitHub renders a link to a folder from Markdown, so a folder is a valid target there;
 * a static HTML page needs the folder's index.html.
 */
function targetExists(candidate: string, allowFolder: boolean): boolean {
  try {
    const stats = statSync(candidate);
    if (stats.isFile()) return true;
    return (
      stats.isDirectory() && (allowFolder || targetExists(resolve(candidate, "index.html"), false))
    );
  } catch {
    return false;
  }
}

/** Every broken local link as "file → target"; an empty list means all links resolve. */
export function findBrokenLinks(root: string): string[] {
  const errors: string[] = [];
  for (const file of listRepositoryFiles(root).filter((candidate) =>
    checkedExtensions.has(extname(candidate))
  )) {
    const isMarkdown = extname(file) === ".md";
    const source = readFileSync(file, "utf8");
    // Code is an example, not a link: fenced blocks (``` or ~~~, the closing fence may be longer)
    // and inline spans on one line with any number of backticks. A stray backtick does not hide
    // the rest of the text. Indented code blocks and inline spans across lines are not stripped;
    // put such link examples in a fenced block.
    const content = isMarkdown
      ? source
          .replace(/^[ \t]*((`|~)\2{2,})[^\n]*\n[\s\S]*?^[ \t]*\1\2*[ \t]*$/gmu, "")
          .replace(/(?<!`)(`+)(?!`)[^\n]*?(?<!`)\1(?!`)/gu, "")
      : source;
    const targets = [
      ...content.matchAll(/\[[^\]]*\]\(([^)]+)\)/g),
      ...content.matchAll(/(?:href|src)=["']([^"']+)["']/g)
    ];
    for (const [, rawTarget = ""] of targets) {
      const target = localTarget(rawTarget);
      if (!target) continue;
      const candidate = target.startsWith("/")
        ? resolve(root, target.slice(1))
        : resolve(dirname(file), target);
      const insideRoot = relative(root, candidate);
      // A sibling folder such as "<root>-copy" shares the prefix, so compare by relative path.
      if (
        insideRoot.startsWith("..") ||
        isAbsolute(insideRoot) ||
        !targetExists(candidate, isMarkdown)
      ) {
        errors.push(`${relative(root, file).split(sep).join("/")} → ${rawTarget}`);
      }
    }
  }
  return errors;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const errors = findBrokenLinks(resolve(import.meta.dirname, ".."));
  if (errors.length > 0) {
    throw new Error(`Найдены несуществующие локальные ссылки:\n- ${errors.join("\n- ")}`);
  }
  console.log("Локальные ссылки корректны.");
}
