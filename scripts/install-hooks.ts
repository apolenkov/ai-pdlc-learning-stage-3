import { execFileSync } from "node:child_process";
import { realpathSync } from "node:fs";
import { resolve } from "node:path";

// What git sees from npm: without the GIT_* variables a hook exports to pick a repository, but
// with GIT_CONFIG_*, which carry the developer's own configuration. Read at call time.
const hookEnvironment = (): NodeJS.ProcessEnv =>
  Object.fromEntries(
    Object.entries(process.env).filter(
      ([name]) => !name.startsWith("GIT_") || name.startsWith("GIT_CONFIG_")
    )
  );

const hooksDirectory = ".githooks";
const hooksKey = "core.hooksPath";

/**
 * Points this checkout at the repository's hooks (the pre-push check) once, from `npm ci`. On the
 * Node that engines requires it never fails the install: CI, a missing git, an unpacked archive
 * without .git and a project inside a larger checkout are left alone, and a hooks path the
 * developer set, locally or globally, is kept.
 */
export function installHooks(
  root: string,
  env: NodeJS.ProcessEnv = hookEnvironment()
): "installed" | "kept" | "skipped" {
  if (env.CI) return "skipped";
  const git = (...args: string[]) =>
    execFileSync("git", args, {
      cwd: root,
      env,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"]
    }).trim();
  try {
    if (realpathSync(git("rev-parse", "--show-toplevel")) !== realpathSync(root)) return "skipped";
    let current = "";
    try {
      current = git("config", "--get", hooksKey);
    } catch {
      // Unset: git config --get exits with 1.
    }
    if (current === hooksDirectory) return "installed";
    if (current) return "kept";
    git("config", hooksKey, hooksDirectory);
    return "installed";
  } catch {
    return "skipped";
  }
}

if (import.meta.main) {
  if (installHooks(resolve(import.meta.dirname, "..")) === "kept") {
    console.log(
      `Git hooks: your own hooks path is kept. For this repository's pre-push check run: git config ${hooksKey} ${hooksDirectory}`
    );
  }
}
