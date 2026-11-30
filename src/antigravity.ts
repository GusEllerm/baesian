// Baesian's Google Antigravity plugin, as the command line installs it (B-es6k1, B-1zwe0). `plugins/antigravity/` is a
// folder of its own (B-p4mgw), whose hook script imports the hooks' code from `plugins/baesian/hooks/`; linked from a
// clone, it finds that code there, but a copy needs it bundled in beside it. The build bundles it into the package
// (`dist/plugins/antigravity/`, `bundleAntigravity()`), and `baesian plugin antigravity` copies the bundle to
// `~/.gemini/config/plugins/baesian`, where Antigravity finds it (`installAntigravity()`).
import { cpSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, readlinkSync, rmSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { ValidationError } from "./store.js";

/** Where the hook scripts import the shared code from in the repo, and where a bundle has it. */
const SHARED_IN_REPO = "../../baesian/hooks/";
const SHARED_IN_BUNDLE = "./shared/";

/** The plugin's folder under the home folder, where Antigravity finds a global plugin. */
export const ANTIGRAVITY_PLUGIN_DIR = join(".gemini", "config", "plugins", "baesian");

/** The modules a script imports from `prefix`: `../../baesian/hooks/x.mjs` from the repo's, `./x.mjs` among the shared. */
function importsFrom(text: string, prefix: string): string[] {
  const quoted = prefix.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&");
  return [...text.matchAll(new RegExp(`from "${quoted}([\\w-]+\\.mjs)"`, "g"))].map((m) => m[1]!);
}

/**
 * Bundle the plugin from the repo at `root` into `dest`, replacing it: `plugins/antigravity/`, with the shared hook
 * modules its scripts import, and the ones those import, copied into `hooks/shared/`, and the scripts' imports pointed
 * there. The shared modules are copied as they are.
 */
export function bundleAntigravity(root: string, dest: string): void {
  const shared = join(root, "plugins", "baesian", "hooks");
  rmSync(dest, { recursive: true, force: true });
  cpSync(join(root, "plugins", "antigravity"), dest, { recursive: true });
  const hooks = join(dest, "hooks");
  const wanted = new Set<string>();
  for (const name of readdirSync(hooks).filter((n) => n.endsWith(".mjs"))) {
    const path = join(hooks, name);
    const text = readFileSync(path, "utf8");
    for (const module of importsFrom(text, SHARED_IN_REPO)) wanted.add(module);
    writeFileSync(path, text.replaceAll(`"${SHARED_IN_REPO}`, `"${SHARED_IN_BUNDLE}`));
  }
  const queue = [...wanted];
  while (queue.length) {
    for (const module of importsFrom(readFileSync(join(shared, queue.pop()!), "utf8"), "./")) {
      if (wanted.has(module)) continue;
      wanted.add(module);
      queue.push(module);
    }
  }
  mkdirSync(join(hooks, "shared"), { recursive: true });
  for (const module of [...wanted].sort()) cpSync(join(shared, module), join(hooks, "shared", module));
}

/**
 * The plugin to install: the bundle the package carries (`dist/plugins/antigravity/`, beside this module once built),
 * or, run from a clone's source, a bundle made from it now, in a temporary folder. Undefined when there's neither.
 */
export function pluginToInstall(here: string = import.meta.url): string | undefined {
  const built = fileURLToPath(new URL("./plugins/antigravity/", here));
  if (existsSync(join(built, "plugin.json"))) return built;
  const root = fileURLToPath(new URL("../", here));
  if (!existsSync(join(root, "plugins", "antigravity", "plugin.json"))) return undefined;
  const dest = join(mkdtempSync(join(tmpdir(), "baesian-antigravity-")), "baesian");
  bundleAntigravity(root, dest);
  return dest;
}

export type Installed =
  | { status: "installed" | "updated"; path: string; version: string }
  /** The folder is a link, as a clone linked by hand: left as it is. */
  | { status: "linked"; path: string; target: string };

/**
 * Put the plugin at `~/.gemini/config/plugins/baesian`: a copy of `bundle`, replacing one installed before. A link
 * there is left as it is; anything else that isn't Baesian's plugin is refused, never overwritten.
 */
export function installAntigravity(bundle: string, home: string = homedir()): Installed {
  const path = join(home, ANTIGRAVITY_PLUGIN_DIR);
  const version = String(JSON.parse(readFileSync(join(bundle, "plugin.json"), "utf8")).version);
  let stat;
  try {
    stat = lstatSync(path);
  } catch {
    stat = undefined;
  }
  if (stat?.isSymbolicLink()) return { status: "linked", path, target: readlinkSync(path) };
  if (stat && !(stat.isDirectory() && isBaesians(path))) {
    throw new ValidationError(`${path} holds something other than Baesian's plugin, so it was left as it is: move it, then run this again`);
  }
  mkdirSync(dirname(path), { recursive: true });
  rmSync(path, { recursive: true, force: true });
  cpSync(bundle, path, { recursive: true });
  return { status: stat ? "updated" : "installed", path, version };
}

/** Whether a folder is Baesian's Antigravity plugin, as this command puts it: its manifest names it. */
function isBaesians(dir: string): boolean {
  try {
    return JSON.parse(readFileSync(join(dir, "plugin.json"), "utf8")).name === "baesian";
  } catch {
    return false;
  }
}
