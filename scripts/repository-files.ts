import { execFileSync } from "node:child_process";
import { readdirSync, statSync } from "node:fs";
import { resolve } from "node:path";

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

/** Runs git in root; throws when git is missing, root is outside a checkout or git exits non-zero. */
function git(root: string, args: string[]): string {
  return execFileSync("git", args, {
    cwd: root,
    env: gitEnvironment,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "ignore"]
  });
}

/** A subfolder that the enclosing checkout ignores, such as an unpacked archive in dist/. */
function ignoredByEnclosingCheckout(root: string): boolean {
  try {
    // The checkout's own root is never "ignored", even when every file in it is.
    if (git(root, ["rev-parse", "--show-prefix"]).trim() === "") return false;
    // --no-index: a file force-added inside the ignored folder does not change the answer.
    git(root, ["check-ignore", "--quiet", "--no-index", "."]);
    return true;
  } catch {
    return false;
  }
}

/**
 * Files that can reach a commit: tracked plus untracked but not ignored, so local reports such as
 * coverage/ do not fail the checks. This also holds for a project kept as a subfolder of a larger
 * checkout. Outside git, or in a subfolder that the enclosing checkout ignores, every file counts.
 */
export function listRepositoryFiles(root: string): string[] {
  let listed: string;
  try {
    listed = git(root, ["ls-files", "-z", "--cached", "--others", "--exclude-standard"]);
  } catch {
    return walk(root);
  }
  if (ignoredByEnclosingCheckout(root)) return walk(root);
  return (
    listed
      .split("\0")
      .filter(Boolean)
      .map((name) => resolve(root, name))
      // The index may still list a path that is now deleted or replaced by a folder.
      .filter((file) => statSync(file, { throwIfNoEntry: false })?.isFile() === true)
  );
}
