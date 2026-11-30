// Baesian's Google Antigravity plugin: a folder of its own (B-p4mgw), its hooks fed Antigravity's own input, the bundle
// a copy carries, and `baesian plugin antigravity`, which installs it (B-es6k1, B-1zwe0).
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { cpSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, readlinkSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { ANTIGRAVITY_PLUGIN_DIR, bundleAntigravity, installAntigravity, pluginToInstall } from "../src/antigravity.js";
import { VERSION, main } from "../src/cli.js";
import { Store } from "../src/store.js";
// @ts-expect-error: the hooks are plain JavaScript, so they run with Node alone wherever the plugin is installed
import { sessionMemory } from "../plugins/baesian/hooks/baesian.mjs";
// @ts-expect-error: plain JavaScript, as above
import { CHOICE_REASON, QUESTION_REASON } from "../plugins/baesian/hooks/choices.mjs";
// @ts-expect-error: plain JavaScript, as above
import { ANTIGRAVITY_BACKGROUND, ANTIGRAVITY_UPDATE, PLUGIN_VERSION, onAntigravity, repoDirOf, startsTurn } from "../plugins/antigravity/hooks/antigravity.mjs";
import { REVIEWER, cleanup, draftFile, repo } from "./helpers.js";

afterEach(cleanup);

const ROOT = join(import.meta.dirname, "..");
const PLUGIN = join(ROOT, "plugins", "antigravity");
const SCRIPT = "node ./hooks/antigravity.mjs";
const readJson = (path: string) => JSON.parse(readFileSync(path, "utf8"));

const folders: string[] = [];
afterEach(() => {
  for (const dir of folders.splice(0)) rmSync(dir, { recursive: true, force: true });
});
const scratch = (name = "baesian-antigravity-") => {
  const dir = mkdtempSync(join(tmpdir(), name));
  folders.push(dir);
  return dir;
};
/** The plugin's memories, each in a folder of the test's own. */
const memories = () => {
  const dir = scratch("baesian-memory-");
  return { version: sessionMemory("version", dir), turns: sessionMemory("turn", dir), asked: sessionMemory("asked", dir), reminded: sessionMemory("reminded", dir) };
};

/** The CLI, in-process, the way the hooks run it: arguments, stdin, and the repo it's in. */
async function cli(args: string[], input: string, cwd: string) {
  const out: string[] = [];
  const err: string[] = [];
  const status = await main(["node", "baesian", ...args], { out: (l) => out.push(l), err: (l) => err.push(l), stdin: () => input, cwd });
  return { status, stdout: out.join("\n"), stderr: err.join("\n") };
}
const missing = async () => ({ missing: true, status: 1, stdout: "", stderr: "spawnSync baesian ENOENT" });

/** Antigravity 2.35.1's input for an event: camelCase, the common fields, and the event's own. */
const input = (cwd: string, event: string, extra: Record<string, unknown> = {}) => ({
  conversationId: "c-1",
  workspacePaths: [cwd],
  transcriptPath: join(cwd, "no-transcript.jsonl"),
  artifactDirectoryPath: join(cwd, "artifacts"),
  modelName: "gemini-4-neon-high",
  lastUserInput: "Carry on",
  hookEventName: event,
  cwd,
  ...extra,
});

/** A card filed in the repo, and an answer to it. */
async function answered(dir: string, store: Store) {
  const filed = await cli(["file", "--json"], draftFile(), dir);
  const id: string = JSON.parse(filed.stdout).card.meta.id;
  store.addVerdict({ card: id, revision: 1, response: "accept", ...REVIEWER });
  return id;
}

describe("the plugin's folder (B-p4mgw)", () => {
  it("is its own: Antigravity's files, none of Claude Code's or Codex's, and none of its in theirs", () => {
    expect(readdirSync(PLUGIN).sort()).toEqual(["hooks", "hooks.json", "mcp_config.json", "plugin.json", "skills"]);
    expect(existsSync(join(PLUGIN, "hooks", "hooks.json"))).toBe(false);
    for (const name of ["plugin.json", "hooks.json", "mcp_config.json"]) expect(existsSync(join(ROOT, "plugins", "baesian", name))).toBe(false);
  });

  it("has a manifest of Antigravity's documented fields, its release the CLI's, as the release commit sets it (B-3femd)", () => {
    const manifest = readJson(join(PLUGIN, "plugin.json"));
    expect(Object.keys(manifest).sort()).toEqual(["author", "description", "displayName", "homepage", "name", "repository", "suggestedPrompts", "version"]);
    expect(manifest.name).toBe("baesian");
    expect(manifest.version).toBe(VERSION);
    expect(PLUGIN_VERSION).toBe(VERSION);
    for (const url of [manifest.homepage, manifest.repository]) expect(url).toMatch(/^https:\/\//);
  });

  it("registers the MCP server as `baesian mcp` on PATH, as Claude Code's and Codex's does (D165)", () => {
    expect(readJson(join(PLUGIN, "mcp_config.json"))).toEqual({ mcpServers: { baesian: { command: "baesian", args: ["mcp"] } } });
  });

  it("runs one script for each event, flat or grouped as Antigravity takes it, from the plugin's folder", () => {
    const hooks = readJson(join(PLUGIN, "hooks.json"));
    expect(Object.keys(hooks)).toEqual(["baesian"]);
    const { SessionStart, PreInvocation, PreToolUse, Stop, ...rest } = hooks.baesian;
    expect(rest).toEqual({});
    for (const flat of [SessionStart, PreInvocation, Stop]) expect(flat).toEqual([{ type: "command", command: SCRIPT, timeout: 30 }]);
    // Only the question tool: an answer of "allow" for another tool would skip asking the person.
    expect(PreToolUse).toEqual([{ matcher: "ask_question", hooks: [{ type: "command", command: SCRIPT, timeout: 15 }] }]);
  });

  it("has its own copy of the skill, in Antigravity's words", () => {
    const skill = readFileSync(join(PLUGIN, "skills", "baesian", "SKILL.md"), "utf8");
    expect(skill).toMatch(/^---\nname: baesian\ndescription: .+\n---\n/);
    for (const word of ["ask_question", "run_command", "WaitMsBeforeAsync", "`cwd`", "it's in your deck"]) expect(skill).toContain(word);
    for (const word of ["AskUserQuestion", "run_in_background", "argument-hint", "/baesian", "$baesian", "Codex"]) expect(skill).not.toContain(word);
  });
});

describe("the hook when a conversation starts", () => {
  it("brings in new verdicts as a system message, once for each conversation, and notes the model (B-ghhym, B-k0w7d)", async () => {
    const { dir, store } = repo();
    const m = memories();
    expect(await onAntigravity(input(dir, "SessionStart"), { run: cli, ...m })).toEqual({});
    expect(await onAntigravity(input(dir, "SessionStart", { conversationId: "c-2" }), { run: cli, ...m })).toEqual({});
    expect(Store.open(dir).sessionModel(["c-1"])).toBe("gemini-4-neon-high");
    const id = await answered(dir, store);
    const out = await onAntigravity(input(dir, "SessionStart"), { run: cli, ...m });
    expect(out.injectSteps).toHaveLength(1);
    expect(out.injectSteps[0].systemMessage.systemMessage).toContain(`${id} r1  accept`);
    expect(await onAntigravity(input(dir, "SessionStart"), { run: cli, ...m })).toEqual({});
    expect((await onAntigravity(input(dir, "SessionStart", { conversationId: "c-2" }), { run: cli, ...m })).injectSteps[0].systemMessage.systemMessage).toContain(id);
  });

  it("says once when the `baesian` on PATH isn't the plugin's release, and how to update the plugin here (B-pw9ak)", async () => {
    const { dir } = repo();
    const m = memories();
    const at = (version: string) => async (args: string[]) => ({ status: 0, stdout: args[0] === "--version" ? `${version}\n` : "", stderr: "" });
    const newer = await onAntigravity(input(dir, "SessionStart"), { run: at("9.0.0"), ...m });
    expect(newer.injectSteps[0].systemMessage.systemMessage).toContain(ANTIGRAVITY_UPDATE);
    expect(ANTIGRAVITY_UPDATE).toContain("baesian plugin antigravity");
    expect(await onAntigravity(input(dir, "SessionStart"), { run: at("9.0.0"), ...m })).toEqual({});
    const older = await onAntigravity(input(dir, "SessionStart", { conversationId: "c-2" }), { run: at("0.9.0"), ...m });
    expect(older.injectSteps[0].systemMessage.systemMessage).toContain(`npm install -g baesian@${VERSION}`);
  });

  it("says nothing outside a repo that uses Baesian, or without the CLI", async () => {
    const plain = scratch();
    execFileSync("git", ["init", "-q"], { cwd: plain });
    expect(await onAntigravity(input(plain, "SessionStart"), { run: cli, ...memories() })).toEqual({});
    const { dir } = repo();
    expect(await onAntigravity(input(dir, "SessionStart"), { run: missing, ...memories() })).toEqual({
      injectSteps: [{ systemMessage: { systemMessage: expect.stringContaining("no `baesian` command on PATH") } }],
    });
  });

  it("finds the repo among the workspace's folders when the agent's directory isn't one", () => {
    const { dir } = repo();
    const plain = scratch();
    expect(repoDirOf({ cwd: plain, workspacePaths: [plain, dir] })).toBe(dir);
    expect(repoDirOf({ cwd: dir, workspacePaths: [] })).toBe(dir);
    expect(repoDirOf({ cwd: plain })).toBeUndefined();
    expect(repoDirOf(undefined)).toBeUndefined();
  });
});

describe("the hook before each model call", () => {
  it("brings in new verdicts at a turn's first call only, so they never land mid-task (D116)", async () => {
    const { dir, store } = repo();
    const m = memories();
    const call = (n: number, said = "Carry on") => input(dir, "PreInvocation", { invocationNum: n, initialNumSteps: 4, lastUserInput: said });
    expect(await onAntigravity(call(1), { run: cli, ...m })).toEqual({});
    const id = await answered(dir, store);
    expect(await onAntigravity(call(2), { run: cli, ...m })).toEqual({}); // mid-task: held for later
    expect(await onAntigravity(call(7), { run: cli, ...m })).toEqual({});
    const next = await onAntigravity(call(8, "And the tests?"), { run: cli, ...m }); // a new message starts a turn
    expect(next.injectSteps[0].systemMessage.systemMessage).toContain(`${id} r1  accept`);
  });

  it("knows a turn's start by its first call, 0 or 1, as a number or a string, or by a new message", () => {
    const turns = memories().turns;
    const at = (n: unknown, said = "Go") => ({ conversationId: "c-1", invocationNum: n, lastUserInput: said });
    expect(startsTurn(at(5), turns)).toBe(true); // the first message the plugin sees
    expect(startsTurn(at(6), turns)).toBe(false);
    for (const n of [0, 1, "1"]) expect(startsTurn(at(n), turns)).toBe(true);
    expect(startsTurn(at(9, "Now this"), turns)).toBe(true);
  });

  it("notes the model at every call, since it may change mid-conversation", async () => {
    const { dir } = repo();
    const m = memories();
    await onAntigravity(input(dir, "PreInvocation", { invocationNum: 1 }), { run: cli, ...m });
    await onAntigravity(input(dir, "PreInvocation", { invocationNum: 2, modelName: "gemini-4-flash" }), { run: cli, ...m });
    expect(Store.open(dir).sessionModel(["c-1"])).toBe("gemini-4-flash");
  });
});

describe("the hook on ask_question (B-qrdhh)", () => {
  /** `ask_question`'s arguments: each question with its options, labelled by their text. */
  const QUESTIONS = [{ question: "Where should the branches view live?", options: [{ text: "A panel" }, { text: "A tab" }], isMultiSelect: false }];
  const asking = (cwd: string, args: unknown = { questions: QUESTIONS }, extra: Record<string, unknown> = {}) =>
    input(cwd, "PreToolUse", { toolCall: { id: "toolu_1", name: "ask_question", args }, stepIdx: 12, ...extra });
  const DENY = { decision: "deny", reason: QUESTION_REASON };
  const ALLOW = { decision: "allow" };

  it("sends a question with options back once, to be a card; asked again unchanged, it goes through", async () => {
    const { dir } = repo();
    const m = memories();
    expect(await onAntigravity(asking(dir), m)).toEqual(DENY);
    expect(await onAntigravity(asking(dir), m)).toEqual(ALLOW);
    expect(await onAntigravity(asking(dir, undefined, { conversationId: "c-2" }), m)).toEqual(DENY);
  });

  it("reads arguments given JSON-encoded, as Antigravity's transcript records them", async () => {
    const { dir } = repo();
    expect(await onAntigravity(asking(dir, { questions: JSON.stringify(QUESTIONS) }), memories())).toEqual(DENY);
    expect(await onAntigravity(asking(dir, JSON.stringify({ questions: QUESTIONS })), memories())).toEqual(DENY);
  });

  it("lets a question without options through, and any question outside a repo that uses Baesian", async () => {
    const { dir } = repo();
    expect(await onAntigravity(asking(dir, { questions: [{ question: "What did you see?", options: [] }] }), memories())).toEqual(ALLOW);
    expect(await onAntigravity(asking(scratch()), memories())).toEqual(ALLOW);
  });

  it("says nothing of another tool, never allowing it for the person", async () => {
    const { dir } = repo();
    expect(await onAntigravity(input(dir, "PreToolUse", { toolCall: { id: "t", name: "run_command", args: { CommandLine: "ls" } } }), memories())).toEqual({});
  });
});

describe("the hook at the end of a turn", () => {
  const stopped = (cwd: string, extra: Record<string, unknown> = {}) =>
    input(cwd, "Stop", { executionNum: 0, terminationReason: "NO_TOOL_CALL", error: "", fullyIdle: true, continuationActive: false, ...extra });
  /** A transcript whose last reply is `reply`, as Antigravity writes it. */
  const transcript = (reply: string) => {
    const path = join(scratch(), "transcript.jsonl");
    const rows = [
      { type: "USER_INPUT", source: "USER_EXPLICIT", content: "Set it up" },
      { type: "PLANNER_RESPONSE", source: "MODEL", content: reply, tool_calls: [] },
    ];
    writeFileSync(path, rows.map((r) => JSON.stringify(r)).join("\n") + "\n");
    return path;
  };

  it("brings in new verdicts once, carrying the turn on to act on them", async () => {
    const { dir, store } = repo();
    const m = memories();
    const id = await answered(dir, store);
    // The answered card isn't open, so nothing to remind of once it's in.
    const out = await onAntigravity(stopped(dir), { run: cli, ...m });
    expect(out.decision).toBe("continue");
    expect(out.reason).toContain(`${id} r1  accept`);
    expect(out.reason).toContain("act on these before you finish");
    expect(await onAntigravity(stopped(dir, { continuationActive: true }), { run: cli, ...m })).toEqual({});
  });

  it("sends a choice put in chat back once a turn, never while carrying on for a Stop hook", async () => {
    const { dir } = repo();
    const asks = transcript("Which do you prefer for the store, SQLite or files?");
    expect(await onAntigravity(stopped(dir, { transcriptPath: asks, fullyIdle: false }), { run: cli, ...memories() })).toEqual({ decision: "continue", reason: CHOICE_REASON });
    expect(await onAntigravity(stopped(dir, { transcriptPath: asks, continuationActive: true }), { run: cli, ...memories() })).toEqual({});
    expect(await onAntigravity(stopped(dir, { transcriptPath: transcript("Done: the tests pass."), fullyIdle: false }), { run: cli, ...memories() })).toEqual({});
  });

  it("reminds once of the cards still open when nothing runs in the background, naming run_command (B-xnae9)", async () => {
    const { dir } = repo();
    const m = memories();
    const filed = await cli(["file", "--json"], draftFile(), dir);
    const id: string = JSON.parse(filed.stdout).card.meta.id;
    expect(await onAntigravity(stopped(dir, { fullyIdle: false }), { run: cli, ...m })).toEqual({}); // a wait may be running
    expect(await onAntigravity(stopped(dir, { continuationActive: true }), { run: cli, ...m })).toEqual({});
    const out = await onAntigravity(stopped(dir), { run: cli, ...m });
    expect(out.decision).toBe("continue");
    expect(out.reason).toContain(`baesian wait ${id} --until-answered`);
    expect(out.reason).toContain(ANTIGRAVITY_BACKGROUND);
    expect(await onAntigravity(stopped(dir), { run: cli, ...m })).toEqual({}); // once
  });

  it("does nothing for a turn that ended any other way, outside a repo that uses Baesian, or without the CLI", async () => {
    const { dir } = repo();
    for (const reason of ["USER_CANCELED", "ERROR", "MAX_INVOCATIONS"]) {
      expect(await onAntigravity(stopped(dir, { terminationReason: reason }), { run: cli, ...memories() })).toEqual({});
    }
    expect(await onAntigravity(stopped(scratch()), { run: cli, ...memories() })).toEqual({});
    expect(await onAntigravity(stopped(dir, { transcriptPath: transcript("Which do you prefer, A or B?") }), { run: missing, ...memories() })).toEqual({});
  });
});

/** Run a plugin folder's hook as Antigravity does: `sh -c "node ./hooks/antigravity.mjs"` in the folder, input on stdin. */
function runHook(folder: string, stdin: string): string {
  return execFileSync("sh", ["-c", SCRIPT], { cwd: folder, input: stdin, encoding: "utf8", env: { ...process.env, PLUGIN_ROOT: folder } });
}

describe("the hook script, run as Antigravity runs it", () => {
  it("answers in JSON through a link to the folder, as a clone linked by hand", () => {
    const { dir } = repo();
    const link = join(scratch(), "baesian");
    symlinkSync(PLUGIN, link);
    const ask = { ...input(dir, "PreToolUse"), conversationId: randomUUID(), toolCall: { id: "t", name: "ask_question", args: { questions: [{ question: "Panel or tab?", options: [{ text: "Panel" }, { text: "Tab" }] }] } } };
    expect(JSON.parse(runHook(link, JSON.stringify(ask)))).toEqual({ decision: "deny", reason: QUESTION_REASON });
    expect(JSON.parse(runHook(link, JSON.stringify(ask)))).toEqual({ decision: "allow" });
  });

  it("prints `{}` for input it can't read, or outside a repo that uses Baesian", () => {
    expect(runHook(PLUGIN, "not json")).toBe("{}");
    expect(runHook(PLUGIN, JSON.stringify(input(scratch(), "Stop", { terminationReason: "NO_TOOL_CALL" })))).toBe("{}");
  });
});

describe("the bundle a copy carries (B-p4mgw)", () => {
  it("has the shared hook code beside the script, and imports nothing from outside its folder", () => {
    const dest = join(scratch(), "baesian");
    bundleAntigravity(ROOT, dest);
    expect(readdirSync(join(dest, "hooks", "shared")).sort()).toEqual(["baesian.mjs", "choices.mjs", "question-asked.mjs", "turn-ended.mjs"]);
    const script = readFileSync(join(dest, "hooks", "antigravity.mjs"), "utf8");
    expect(script).not.toContain("../../baesian/hooks/");
    expect(script).toContain('from "./shared/baesian.mjs"');
    for (const name of ["plugin.json", "hooks.json", "mcp_config.json", "skills/baesian/SKILL.md"]) {
      expect(readFileSync(join(dest, name), "utf8")).toBe(readFileSync(join(PLUGIN, name), "utf8"));
    }
    // Moved away from the repo, it still runs.
    const moved = join(scratch(), "baesian");
    cpSync(dest, moved, { recursive: true });
    const { dir } = repo();
    const ask = { ...input(dir, "PreToolUse"), conversationId: randomUUID(), toolCall: { id: "t", name: "ask_question", args: { questions: [{ question: "Panel or tab?", options: ["Panel", "Tab"] }] } } };
    expect(JSON.parse(runHook(moved, JSON.stringify(ask)))).toEqual({ decision: "deny", reason: QUESTION_REASON });
  });

  it("is made from a clone's source when the CLI runs from it, unbuilt", () => {
    const bundle = pluginToInstall(new URL("../src/antigravity.ts", import.meta.url).href)!;
    folders.push(join(bundle, ".."));
    expect(readJson(join(bundle, "plugin.json")).version).toBe(VERSION);
    expect(existsSync(join(bundle, "hooks", "shared", "baesian.mjs"))).toBe(true);
  });
});

describe("baesian plugin antigravity (B-es6k1, B-1zwe0)", () => {
  const bundled = () => {
    const dest = join(scratch(), "bundle");
    bundleAntigravity(ROOT, dest);
    return dest;
  };
  async function plugin(args: string[], home: string, bundle: string | undefined) {
    const out: string[] = [];
    const err: string[] = [];
    const status = await main(["node", "baesian", "plugin", ...args], { out: (l) => out.push(l), err: (l) => err.push(l), stdin: () => "", cwd: home, home, antigravityPlugin: () => bundle });
    return { status, out: out.join("\n"), err: err.join("\n") };
  }

  it("copies the plugin to ~/.gemini/config/plugins/baesian, and replaces it when run again", async () => {
    const home = scratch("baesian-home-");
    const bundle = bundled();
    const first = await plugin(["antigravity"], home, bundle);
    expect(first.status).toBe(0);
    expect(first.out).toContain(`installed Baesian's Antigravity plugin, release ${VERSION}, at ${join(home, ANTIGRAVITY_PLUGIN_DIR)}`);
    expect(first.out).toContain("Start a new conversation in Antigravity");
    const installed = join(home, ".gemini", "config", "plugins", "baesian");
    expect(readJson(join(installed, "plugin.json")).name).toBe("baesian");
    writeFileSync(join(installed, "left-over.txt"), "from an older release");
    const again = await plugin(["Antigravity"], home, bundle);
    expect(again.out).toContain("updated Baesian's Antigravity plugin");
    expect(existsSync(join(installed, "left-over.txt"))).toBe(false);
  });

  it("leaves a link as it is, and never overwrites what isn't Baesian's plugin", async () => {
    const home = scratch("baesian-home-");
    const plugins = join(home, ".gemini", "config", "plugins");
    mkdirSync(plugins, { recursive: true });
    symlinkSync(PLUGIN, join(plugins, "baesian"));
    const linked = await plugin(["antigravity"], home, bundled());
    expect(linked.status).toBe(0);
    expect(linked.out).toContain(`links to ${PLUGIN}, so it was left as it is`);
    expect(lstatSync(join(plugins, "baesian")).isSymbolicLink()).toBe(true);
    expect(readlinkSync(join(plugins, "baesian"))).toBe(PLUGIN);

    const other = scratch("baesian-home-");
    const theirs = join(other, ANTIGRAVITY_PLUGIN_DIR);
    mkdirSync(theirs, { recursive: true });
    writeFileSync(join(theirs, "plugin.json"), JSON.stringify({ name: "someone-elses" }));
    const refused = await plugin(["antigravity"], other, bundled());
    expect(refused.status).toBe(1);
    expect(refused.err).toContain("holds something other than Baesian's plugin");
    expect(readJson(join(theirs, "plugin.json")).name).toBe("someone-elses");
    expect(() => installAntigravity(bundled(), other)).toThrow(/left as it is/);
  });

  it("alone, says which harness it installs for and how the others get theirs; another harness is refused", async () => {
    const home = scratch("baesian-home-");
    const listed = await plugin([], home, undefined);
    expect(listed.status).toBe(0);
    for (const line of ["baesian plugin antigravity", "/plugin install baesian@baesian", "codex plugin add baesian@baesian"]) expect(listed.out).toContain(line);
    const other = await plugin(["cursor"], home, undefined);
    expect(other.status).toBe(1);
    expect(other.err).toContain('only for antigravity, not "cursor"');
    const none = await plugin(["antigravity"], home, undefined);
    expect(none.status).toBe(1);
    expect(none.err).toContain("carries no Antigravity plugin");
    expect(existsSync(join(home, ".gemini"))).toBe(false);
  });
});
