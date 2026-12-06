import { execFileSync } from "node:child_process";
import { realpathSync } from "node:fs";
import { resolve } from "node:path";
import { gitEnvironment } from "./repository-files.ts";

const hooksDirectory = ".githooks";
const hooksKey = "core.hooksPath";

/**
 * Points this checkout at the repository's hooks (the pre-push check) once, from `npm ci`. It never
 * fails the install: CI, a missing git, an unpacked archive without .git and a project inside a
 * larger checkout are left alone, and a hooks path the developer set, locally or globally, is kept.
 */
export function installHooks(
  root: string,
  env: NodeJS.ProcessEnv = gitEnvironment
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
