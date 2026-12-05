import { execFileSync } from "node:child_process";
import { existsSync, readdirSync } from "node:fs";
import { join, relative, resolve, sep } from "node:path";

const buildOutput = new Set([".git", "dist", "node_modules"]);

function walk(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    if (buildOutput.has(entry.name)) return [];
    const absolute = resolve(directory, entry.name);
    return entry.isDirectory() ? walk(absolute) : [absolute];
  });
}

/**
 * Files a commit could publish: tracked files and new files that .gitignore does not exclude.
 * A local .env or a Kilo worktree stays out. Outside a Git work tree (a test fixture, an
 * unpacked archive) every file except Git data and build output counts.
 */
export function repositoryFiles(root: string): string[] {
  if (!existsSync(join(root, ".git"))) return walk(root);
  return execFileSync("git", ["ls-files", "-z", "--cached", "--others", "--exclude-standard"], {
    cwd: root,
    encoding: "utf8"
  })
    .split("\0")
    .filter(Boolean)
    .map((name) => resolve(root, name))
    .filter((file) => existsSync(file));
}

/** A repository path with "/" separators on every platform, as the scan rules expect. */
export function repositoryPath(root: string, file: string): string {
  return relative(root, file).split(sep).join("/");
}
