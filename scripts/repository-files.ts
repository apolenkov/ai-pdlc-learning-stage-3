import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, statSync } from "node:fs";
import { join, resolve } from "node:path";

const skippedDirectories = new Set([".git", "dist", "node_modules"]);

/**
 * Git hooks export GIT_DIR and related variables. Without them git finds the repository from the
 * working directory, so a check run from a hook reads the root it was given and no other.
 */
export const gitEnvironment = Object.fromEntries(
  Object.entries(process.env).filter(([name]) => !name.startsWith("GIT_"))
);

function walk(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    if (skippedDirectories.has(entry.name)) return [];
    const absolute = resolve(directory, entry.name);
    return entry.isDirectory() ? walk(absolute) : [absolute];
  });
}

/**
 * Files that can reach a commit: tracked plus untracked but not ignored, so local reports such as
 * coverage/ do not fail the checks. A folder without its own .git (an unpacked archive, even one
 * inside an ignored folder of another checkout) or a machine without git: every file counts.
 */
export function listRepositoryFiles(root: string): string[] {
  if (!existsSync(join(root, ".git"))) return walk(root);
  let listed: string;
  try {
    listed = execFileSync("git", ["ls-files", "-z", "--cached", "--others", "--exclude-standard"], {
      cwd: root,
      env: gitEnvironment,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"]
    });
  } catch {
    return walk(root);
  }
  return (
    listed
      .split("\0")
      .filter(Boolean)
      .map((name) => resolve(root, name))
      // The index may still list a path that is now deleted or replaced by a folder.
      .filter((file) => statSync(file, { throwIfNoEntry: false })?.isFile() === true)
  );
}
