import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, extname, isAbsolute, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ignored = new Set([".git", "dist", "node_modules"]);
const checkedExtensions = new Set([".html", ".md"]);

function collect(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    if (ignored.has(entry.name)) return [];
    const absolute = resolve(directory, entry.name);
    return entry.isDirectory() ? collect(absolute) : [absolute];
  });
}

function localTarget(rawTarget: string): string | undefined {
  const target = rawTarget.trim().replace(/^<|>$/g, "");
  if (
    target === "" ||
    target.startsWith("#") ||
    /^(?:https?|mailto|data|javascript):/.test(target)
  ) {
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
  for (const file of collect(root).filter((candidate) =>
    checkedExtensions.has(extname(candidate))
  )) {
    const isMarkdown = extname(file) === ".md";
    const source = readFileSync(file, "utf8");
    // Shell snippets in fenced blocks are examples, not links.
    const content = isMarkdown ? source.replace(/^```[^\n]*\n[\s\S]*?^```/gmu, "") : source;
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
        errors.push(`${relative(root, file)} → ${rawTarget}`);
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
