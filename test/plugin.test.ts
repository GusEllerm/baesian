import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { AGENTS_BLOCK, agentsBlock } from "../src/agents.js";
import { VERSION, main } from "../src/cli.js";
import { globToRegExp as gateGlob } from "../src/globs.js";
import { slug } from "../src/git.js";
import { MCP_INSTRUCTIONS } from "../src/mcp.js";
import { Config, writtenFormat } from "../src/schema.js";
import { Store, modelPath } from "../src/store.js";
// @ts-expect-error: plain JavaScript, as below
import { lastReplyIn, modelOf, noteModel, pluginVersion, repoOf, sessionArgs, sessionMemory, sessionOf, slug as hookSlug, versionNote } from "../plugins/baesian/hooks/baesian.mjs";
// @ts-expect-error: plain JavaScript, as below
import { onModelSwitched } from "../plugins/baesian/hooks/model-switched.mjs";
// @ts-expect-error: plain JavaScript, as below
import { CHOICE_REASON, CHOICE_TAIL, QUESTION_REASON, asksChoice, choiceSignals } from "../plugins/baesian/hooks/choices.mjs";
// @ts-expect-error: plain JavaScript, as below
import { onQuestion, questionsOf } from "../plugins/baesian/hooks/question-asked.mjs";
// @ts-expect-error: plain JavaScript, as below
import { editedPaths, globToRegExp as hookGlob, onEdit, reminderFor } from "../plugins/baesian/hooks/user-facing-edit.mjs";
// @ts-expect-error: the hook is plain JavaScript, so it runs with Node alone wherever the plugin is installed
import { contextFor, deckFor, onPlanApproved } from "../plugins/baesian/hooks/plan-approved.mjs";
// @ts-expect-error: plain JavaScript, as above
import { newVerdicts } from "../plugins/baesian/hooks/new-verdicts.mjs";
// @ts-expect-error: plain JavaScript, as above
import { onTurnEnded, remindedIn } from "../plugins/baesian/hooks/turn-ended.mjs";
import { REVIEWER, cleanup, draftFile, repo } from "./helpers.js";

afterEach(cleanup);

const ROOT = join(import.meta.dirname, "..");
const PLUGIN = join(ROOT, "plugins", "baesian");
const readJson = (path: string) => JSON.parse(readFileSync(path, "utf8"));

/** The CLI, in-process, the way the hooks run it: arguments, stdin, and the repo it's in. */
async function cli(args: string[], input: string, cwd: string) {
  const out: string[] = [];
  const err: string[] = [];
  const io = { out: (l: string) => out.push(l), err: (l: string) => err.push(l), stdin: () => input, cwd };
  const status = await main(["node", "baesian", ...args], io);
  return { status, stdout: out.join("\n"), stderr: err.join("\n") };
}

const PLAN = "# Plan: Move the store to SQLite\n\n1. Add `better-sqlite3`.\n2. Migrate the cards.\n";
const approved = (cwd: string, response: Record<string, unknown> = {}) => ({
  hook_event_name: "PostToolUse",
  tool_name: "ExitPlanMode",
  tool_input: { plan: PLAN },
  tool_response: { plan: PLAN, filePath: "/home/someone/.claude/plans/a-plan.md", ...response },
  cwd,
});

describe("the plugin's files", () => {
  it("are listed by the marketplace at the repo's root", () => {
    const market = readJson(join(ROOT, ".claude-plugin", "marketplace.json"));
    const entry = market.plugins.find((p: { name: string }) => p.name === "baesian");
    expect(join(ROOT, entry.source)).toBe(PLUGIN);
    expect(readJson(join(PLUGIN, ".claude-plugin", "plugin.json")).name).toBe("baesian");
    expect(existsSync(join(PLUGIN, "skills", "baesian", "SKILL.md"))).toBe(true);
  });

  it("version with the CLI: the manifest's is package.json's and the service's, as the release commit sets them (D114, B-3femd)", () => {
    const manifest = readJson(join(PLUGIN, ".claude-plugin", "plugin.json"));
    // src/version.ts, which `npm version` sets from package.json (scripts/set-version.mjs), is what the CLI reports.
    expect(VERSION).toBe(readJson(join(ROOT, "package.json")).version);
    expect(readJson(join(ROOT, "package.json")).scripts.version).toBe("node scripts/set-version.mjs");
    expect(manifest.version).toBe(VERSION);
    expect(readJson(join(ROOT, "service", "package.json")).version).toBe(VERSION);
    expect(pluginVersion()).toBe(VERSION);
    // Claude Code reads the version from plugin.json, and reports a marketplace entry that says another.
    expect(readJson(join(ROOT, ".claude-plugin", "marketplace.json")).plugins[0]).not.toHaveProperty("version");
  });

  it("register the MCP server, as `baesian mcp` on PATH, with no timeouts, so one file serves both harnesses (D165)", () => {
    expect(readJson(join(PLUGIN, ".mcp.json"))).toEqual({ mcpServers: { baesian: { command: "baesian", args: ["mcp"] } } });
  });

  it("bring new verdicts in at stopping points only, and never decide whether a plan is approved", () => {
    const { hooks } = readJson(join(PLUGIN, "hooks", "hooks.json"));
    for (const event of ["SessionStart", "UserPromptSubmit"]) {
      expect(hooks[event][0].hooks[0].command).toContain("hooks/new-verdicts.mjs");
    }
    expect(hooks.Stop[0].hooks[0].command).toContain("hooks/turn-ended.mjs");
    expect(hooks.PostToolUse).toEqual([expect.objectContaining({ matcher: "ExitPlanMode" })]);
    // Nothing mid-task (D116), and only a person approves a plan: a PreToolUse hook on ExitPlanMode could answer
    // for them.
    expect(Object.keys(hooks).sort()).toEqual(["PostModelSwitch", "PostToolUse", "PreToolUse", "SessionStart", "Stop", "UserPromptSubmit"]);
    // A model switch only notes the session's model (B-k0w7d): it prints nothing, and never blocks.
    expect(hooks.PostModelSwitch).toEqual([{ hooks: [expect.objectContaining({ type: "command", command: expect.stringContaining("hooks/model-switched.mjs") })] }]);
    for (const { matcher } of hooks.PreToolUse) expect(matcher.split("|")).not.toContain("ExitPlanMode");
  });

  it("check as the agent acts (B-qrdhh): the question tool, and edits, with command hooks only, which Codex runs too", () => {
    const { hooks } = readJson(join(PLUGIN, "hooks", "hooks.json"));
    expect(hooks.PreToolUse).toEqual([
      { matcher: "AskUserQuestion|request_user_input", hooks: [expect.objectContaining({ type: "command", command: expect.stringContaining("hooks/question-asked.mjs") })] },
      // Codex's apply_patch matches Edit and Write too; named, in case it doesn't.
      { matcher: "Edit|Write|MultiEdit|NotebookEdit|apply_patch", hooks: [expect.objectContaining({ type: "command", command: expect.stringContaining("hooks/user-facing-edit.mjs") })] },
    ]);
    // No prompt hook: one would run a model at every turn's end, and Codex skips them.
    const handlers = Object.values(hooks).flatMap((groups) => (groups as { hooks: { type: string }[] }[]).flatMap((g) => g.hooks));
    expect(new Set(handlers.map((h) => h.type))).toEqual(new Set(["command"]));
  });
});

describe("the hook on an approved plan", () => {
  it("names the deck from the plan's first heading", () => {
    expect(deckFor(PLAN)).toEqual({ title: "Move the store to SQLite", id: "plan-move-the-store-to-sqlite" });
    expect(deckFor("## **The `v2` API**\n...")).toEqual({ title: "The v2 API", id: "plan-the-v2-api" });
    expect(deckFor("Just some steps.\n")).toEqual({ title: "An approved plan", id: "plan-an-approved-plan" });
    expect(deckFor(`# ${"a very long title ".repeat(8)}`).id).toBe("plan-a-very-long-title-a-very-long-title-a");
  });

  it("makes the plan a deck's briefing, without its path, and tells the agent to file into it", async () => {
    const { dir, store } = repo();
    const out = await onPlanApproved(approved(dir), cli);
    expect(out).toEqual({
      hookSpecificOutput: { hookEventName: "PostToolUse", additionalContext: contextFor("plan-move-the-store-to-sqlite", "Move the store to SQLite") },
    });
    expect(out.hookSpecificOutput.additionalContext).toContain("deck: plan-move-the-store-to-sqlite");
    const deck = store.deck("plan-move-the-store-to-sqlite")!;
    expect(deck.meta).toMatchObject({ title: "Move the store to SQLite", branch: "main" });
    expect(deck.meta.from).toBeUndefined(); // the plan's file is outside the repo, in someone's home
    expect(deck.body.trim()).toBe(PLAN.trim());
  });

  it("takes the next free name when the plan's is taken", async () => {
    const { dir, store } = repo();
    await onPlanApproved(approved(dir), cli);
    const again = await onPlanApproved(approved(dir), cli);
    expect(again.hookSpecificOutput.additionalContext).toContain("`plan-move-the-store-to-sqlite-2`");
    expect(store.deck("plan-move-the-store-to-sqlite-2")?.body.trim()).toBe(PLAN.trim());
  });

  it("does nothing for a subagent's plan, one awaiting a team lead, or another tool", async () => {
    const { dir, store } = repo();
    expect(await onPlanApproved(approved(dir, { isAgent: true }), cli)).toBeUndefined();
    expect(await onPlanApproved(approved(dir, { awaitingLeaderApproval: true }), cli)).toBeUndefined();
    expect(await onPlanApproved({ ...approved(dir), tool_name: "Bash" }, cli)).toBeUndefined();
    expect(store.deck("plan-move-the-store-to-sqlite")).toBeUndefined();
  });

  it("says nothing outside a repo that uses Baesian, or without the CLI", async () => {
    const plain = mkdtempSync(join(tmpdir(), "baesian-plain-"));
    try {
      expect(await onPlanApproved(approved(plain), cli)).toBeUndefined();
    } finally {
      rmSync(plain, { recursive: true, force: true });
    }
    const missing = async () => ({ missing: true, status: 1, stderr: "spawnSync baesian ENOENT" });
    expect(await onPlanApproved(approved("/"), missing)).toBeUndefined();
  });

  it("reports any other failure, for Claude Code to show", async () => {
    const broken = async () => ({ status: 1, stderr: "the deck is invalid" });
    await expect(onPlanApproved(approved("/"), broken)).rejects.toThrow("the deck is invalid");
  });
});

describe("the hooks when a session starts and with your next message", () => {
  const started = (cwd: string, session: string) => ({ hook_event_name: "SessionStart", session_id: session, source: "startup", cwd });

  it("bring in new verdicts as plain text, once for each session on the branch (B-ghhym)", async () => {
    const { dir, store } = repo();
    const filed = await cli(["--agent", "claude-code", "file"], draftFile(), dir);
    const id = /filed (B-\w{5})/.exec(filed.stdout)![1]!;
    expect(await newVerdicts(started(dir, "s-1"), cli)).toBe("");
    expect(await newVerdicts(started(dir, "s-2"), cli)).toBe("");
    store.addVerdict({ card: id, revision: 1, response: "accept", ...REVIEWER });
    const one = await newVerdicts({ hook_event_name: "UserPromptSubmit", session_id: "s-1", prompt: "go on", cwd: dir }, cli);
    expect(one).toContain(`${id} r1  accept`);
    expect(await newVerdicts(started(dir, "s-1"), cli)).toBe(""); // seen by this session
    expect(await onTurnEnded({ hook_event_name: "Stop", session_id: "s-2", cwd: dir }, cli)).toMatchObject({ hookSpecificOutput: { additionalContext: expect.stringContaining(`${id} r1  accept`) } });
  });

  it("say nothing without the CLI", async () => {
    const missing = async () => ({ missing: true, status: 1, stdout: "", stderr: "spawnSync baesian ENOENT" });
    expect(await newVerdicts(started("/", "s-1"), missing)).toBe("");
  });
});

describe("the CLI's release, checked at a session's start (B-pw9ak)", () => {
  const started = (cwd: string, session = "s-1") => ({ hook_event_name: "SessionStart", session_id: session, source: "startup", cwd });
  const at = (version: string) => async (args: string[]) => (args[0] === "--version" ? { status: 0, stdout: `${version}\n`, stderr: "" } : { status: 0, stdout: "", stderr: "" });
  const missing = async () => ({ missing: true, status: 1, stdout: "", stderr: "spawnSync baesian ENOENT" });
  const folders: string[] = [];
  const memory = () => {
    const dir = mkdtempSync(join(tmpdir(), "baesian-version-"));
    folders.push(dir);
    return sessionMemory("version", dir);
  };
  afterEach(() => {
    for (const dir of folders.splice(0)) rmSync(dir, { recursive: true, force: true });
  });

  it("says nothing when the `baesian` on PATH is the plugin's release, as the CLI in this tree is", async () => {
    const { dir } = repo();
    expect(await versionNote(started(dir), cli, memory())).toBe("");
    expect(await versionNote(started(dir), at("1.2.0"), memory(), "1.2.0")).toBe("");
  });

  it("asks the agent to have the person update the CLI when it's older, or the plugin when it's newer, naming the command", async () => {
    const { dir } = repo();
    const older = await versionNote(started(dir), at("1.1.4"), memory(), "1.2.0");
    expect(older).toBe(
      "The `baesian` on PATH is release 1.1.4, but Baesian's plugin is 1.2.0: the plugin's hooks and MCP tools run the `baesian` on PATH, and may expect commands or flags another release lacks. Ask the user to update the command line to the plugin's release: `npm install -g baesian@1.2.0`.\n",
    );
    const newer = await versionNote(started(dir), at("1.10.0"), memory(), "1.9.3");
    expect(newer).toContain("Ask the user to update the plugin to the command line's release: in Claude Code `claude plugin update baesian@baesian`, in Codex `codex plugin add baesian@baesian`, then a new session.");
    const odd = await versionNote(started(dir), at("dev"), memory(), "1.2.0");
    expect(odd).toContain("Ask the user to install the same release of both: the command line with `npm install -g baesian@1.2.0`, or the plugin");
  });

  it("asks for the install when there's no `baesian` on PATH", async () => {
    const { dir } = repo();
    expect(await versionNote(started(dir), missing, memory(), "1.2.0")).toBe(
      "Baesian's plugin is release 1.2.0, but there's no `baesian` command on PATH, so Baesian's hooks, its MCP tools and its commit gate can't run. Ask the user to install it: `npm install -g baesian@1.2.0`.\n",
    );
  });

  it("says it once a session, at its start, before the new verdicts", async () => {
    const { dir } = repo();
    const seen = memory();
    const first = await newVerdicts(started(dir), at("1.1.4"), seen);
    expect(first).toMatch(/^The `baesian` on PATH is release 1\.1\.4, but Baesian's plugin is /);
    expect(await newVerdicts(started(dir), at("1.1.4"), seen)).toBe(""); // resumed: said already
    expect(await newVerdicts({ hook_event_name: "UserPromptSubmit", session_id: "s-2", prompt: "go on", cwd: dir }, at("1.1.4"), seen)).toBe("");
    expect(await newVerdicts(started(dir, "s-2"), at("1.1.4"), seen)).toBe(first);
    expect(await newVerdicts(started(dir, "s-2"), missing, seen)).toContain("there's no `baesian` command on PATH"); // a change since
  });

  it("says nothing outside a repo that uses Baesian, or when the version can't be read", async () => {
    const plain = mkdtempSync(join(tmpdir(), "baesian-plain-"));
    folders.push(plain);
    expect(await versionNote(started(plain), missing, memory(), "1.2.0")).toBe("");
    execFileSync("git", ["init", "-q"], { cwd: plain });
    expect(await versionNote(started(plain), missing, memory(), "1.2.0")).toBe("");
    const { dir } = repo();
    expect(await versionNote(started(dir), async () => ({ status: 1, stdout: "", stderr: "boom" }), memory(), "1.2.0")).toBe("");
    expect(await versionNote(started(dir), missing, memory(), "")).toBe(""); // a manifest with no version
  });
});

describe("the session's model, kept for the cards it files (B-k0w7d)", () => {
  const modelIn = (dir: string, session: string) => Store.open(dir).sessionModel([session]);

  it("is noted when Claude Code starts a session and names it, and when it switches; a start that leaves it out writes nothing", async () => {
    const { dir } = repo();
    const at = () => "2026-11-10T20:00:00.000Z";
    expect(await newVerdicts({ hook_event_name: "SessionStart", session_id: "s-1", source: "clear", cwd: dir }, cli)).toBe("");
    expect(modelIn(dir, "s-1")).toBeUndefined();
    await newVerdicts({ hook_event_name: "SessionStart", session_id: "s-1", source: "startup", model: "claude-opus-5-5", cwd: dir }, cli);
    expect(modelIn(dir, "s-1")).toBe("claude-opus-5-5");
    expect(await onModelSwitched({ hook_event_name: "PostModelSwitch", session_id: "s-1", from_model: "claude-opus-5-5", to_model: "claude-sonnet-5", requested_model: "sonnet", cwd: dir })).toBe("");
    expect(modelIn(dir, "s-1")).toBe("claude-sonnet-5");
    // The file is Baesian's own format, which the store reads; unchanged, it isn't written again. The hook is plain
    // JavaScript, so it writes its format by hand: the one this release writes (B-4p43b), which this holds it to.
    const file = join(Store.open(dir).live, modelPath("s-1"));
    expect(JSON.parse(readFileSync(file, "utf8"))).toEqual({ type: "session-model", format: writtenFormat("session-model"), model: "claude-sonnet-5", at: expect.any(String) });
    expect(noteModel({ session_id: "s-1", model: "claude-sonnet-5", cwd: dir }, at)).toBe(false);
    expect(noteModel({ session_id: "s-1", model: "claude-opus-5-5", cwd: dir }, at)).toBe(true);
    expect(JSON.parse(readFileSync(file, "utf8")).at).toBe("2026-11-10T20:00:00.000Z");
  });

  it("is noted from every Codex hook that runs new-verdicts.mjs, each of which names the model", async () => {
    const { dir } = repo();
    await newVerdicts({ hook_event_name: "UserPromptSubmit", session_id: "019a-thread", turn_id: "t", model: "gpt-5.5-codex", prompt: "go on", cwd: dir }, cli);
    expect(modelIn(dir, "019a-thread")).toBe("gpt-5.5-codex");
  });

  it("is kept by the session's ID as Baesian names its files", () => {
    for (const id of ["2f6c0b1e-5d3a-4c1f-9e2b-7a8d6c5b4a39", "019A_Thread/7", "---", "Ünïcode session"]) expect(hookSlug(id)).toBe(slug(id));
  });

  it("is read from `to_model`, then `model`, and nothing that isn't a name", () => {
    expect(modelOf({ model: "a", to_model: "b" })).toBe("b");
    expect(modelOf({ model: " claude-opus-5-5 " })).toBe("claude-opus-5-5");
    for (const input of [{}, { model: "" }, { model: 5 }, { model: "x".repeat(201) }, undefined]) expect(modelOf(input)).toBeUndefined();
  });

  it("writes nothing, and never fails, outside a repo that uses Baesian, or with no session", async () => {
    const outside = mkdtempSync(join(tmpdir(), "baesian-plugin-"));
    try {
      expect(noteModel({ session_id: "s-1", model: "m", cwd: outside })).toBe(false);
      execFileSync("git", ["init", "-q"], { cwd: outside });
      expect(noteModel({ session_id: "s-1", model: "m", cwd: outside })).toBe(false);
      expect(existsSync(join(outside, ".git", "baesian"))).toBe(false);
    } finally {
      rmSync(outside, { recursive: true, force: true });
    }
    const { dir } = repo();
    expect(noteModel({ model: "m", cwd: dir })).toBe(false);
    expect(await onModelSwitched({ hook_event_name: "PostModelSwitch", cwd: dir })).toBe("");
  });
});

describe("the hooks' helpers, reading Google Antigravity's input", () => {
  /** Antigravity's common hook input (2.35.1): camelCase, the session as `conversationId`, the model as `modelName`. */
  const antigravity = (cwd: string, extra: Record<string, unknown> = {}) => ({
    conversationId: "1a5f38ea-9772-4c9d-bc96-063066708f30",
    workspacePaths: [cwd],
    transcriptPath: join(cwd, "transcript.jsonl"),
    modelName: "gemini-4-neon-high",
    hookEventName: "SessionStart",
    cwd,
    ...extra,
  });

  it("take the session from `conversationId`, for the inbox's place and the model's file (B-ghhym, B-k0w7d)", () => {
    const { dir } = repo();
    expect(sessionOf(antigravity(dir))).toBe("1a5f38ea-9772-4c9d-bc96-063066708f30");
    expect(sessionArgs(antigravity(dir))).toEqual(["--session", "1a5f38ea-9772-4c9d-bc96-063066708f30"]);
    expect(sessionOf({ session_id: "s-1", conversationId: "c-1" })).toBe("s-1");
    for (const input of [{}, { conversationId: " " }, { conversationId: 5 }, undefined]) expect(sessionArgs(input)).toEqual([]);
    expect(noteModel(antigravity(dir))).toBe(true);
    expect(Store.open(dir).sessionModel(["1a5f38ea-9772-4c9d-bc96-063066708f30"])).toBe("gemini-4-neon-high");
  });

  it("take the model from `modelName`, but not \"auto\", which names none", () => {
    expect(modelOf({ modelName: "gemini-4-neon-high" })).toBe("gemini-4-neon-high");
    expect(modelOf({ modelName: "auto" })).toBeUndefined();
    expect(modelOf({ modelName: " Auto " })).toBeUndefined();
    expect(modelOf({ model: "auto" })).toBe("auto"); // a name Claude Code or Codex gives is kept as it is
    const { dir } = repo();
    expect(noteModel(antigravity(dir, { modelName: "auto" }))).toBe(false);
  });

  it("read `ask_question`'s options by their `text`, and arguments given JSON-encoded", () => {
    const entry = { question: "Where should the branches view live?", options: [{ text: "A panel" }, { text: "A tab" }], isMultiSelect: false };
    expect(questionsOf({ questions: [entry] })).toEqual([{ question: entry.question, options: ["A panel", "A tab"] }]);
    expect(questionsOf({ questions: JSON.stringify([entry]) })).toEqual([{ question: entry.question, options: ["A panel", "A tab"] }]);
    expect(questionsOf({ questions: [{ ...entry, options: JSON.stringify(["A panel", "A tab"]) }] })[0].options).toEqual(["A panel", "A tab"]);
    expect(questionsOf({ questions: "[not json" })).toEqual([]);
  });

  describe("the agent's last reply, from Antigravity's transcript", () => {
    const folders: string[] = [];
    afterEach(() => {
      for (const dir of folders.splice(0)) rmSync(dir, { recursive: true, force: true });
    });
    /** A transcript as Antigravity 2.35.1 writes it, one JSON object a line. */
    const transcript = (rows: Record<string, unknown>[], prefix = "") => {
      const dir = mkdtempSync(join(tmpdir(), "baesian-transcript-"));
      folders.push(dir);
      const path = join(dir, "transcript.jsonl");
      writeFileSync(path, prefix + rows.map((r) => JSON.stringify(r)).join("\n") + "\n");
      return path;
    };
    const user = (content: string) => ({ step_index: 0, source: "USER_EXPLICIT", type: "USER_INPUT", status: "DONE", content });
    const reply = (content?: string, tools: unknown[] = []) => ({ source: "MODEL", type: "PLANNER_RESPONSE", status: "DONE", model: "gemini-4-neon-high", ...(content === undefined ? {} : { content }), tool_calls: tools });
    const step = { source: "MODEL", type: "GENERIC", status: "DONE", content: "Created At: …" };

    it("is the text of the last model response since the person's last message", () => {
      const path = transcript([user("Set it up"), reply("Looking.", [{ name: "run_command" }]), step, reply(undefined, [{ name: "read_file" }]), step, reply("Which do you prefer for the store, SQLite or files?")]);
      expect(lastReplyIn(path)).toBe("Which do you prefer for the store, SQLite or files?");
      expect(asksChoice(lastReplyIn(path))).toBe(true);
    });

    it("is none when the person has spoken since, and never fails on a missing or broken file", () => {
      expect(lastReplyIn(transcript([user("First"), reply("Done."), user("And now?")]))).toBeUndefined();
      expect(lastReplyIn(transcript([reply("Done."), { type: "PLANNER_RESPONSE" }]))).toBe("Done.");
      expect(lastReplyIn(transcript([reply("Done.")], "{ not json\n"))).toBe("Done.");
      for (const path of [undefined, "", "/no/such/transcript.jsonl"]) expect(lastReplyIn(path)).toBeUndefined();
    });

    it("reads only the end of a long transcript, and a line cut by it is skipped", () => {
      const long = Array.from({ length: 400 }, (_, i) => reply(`Step ${i}: ${"x".repeat(4000)}`));
      const path = transcript([user("Go"), ...long, reply("Which do you prefer, a panel or a tab?")]);
      expect(lastReplyIn(path)).toBe("Which do you prefer, a panel or a tab?");
    });
  });
});

describe("the hook at the end of a turn", () => {
  const stopped = (cwd: string) => ({ hook_event_name: "Stop", stop_hook_active: false, cwd });

  it("brings in new verdicts once, so the agent carries on to act on them", async () => {
    const { dir, store } = repo();
    const filed = await cli(["--agent", "claude-code", "file"], draftFile(), dir);
    const id = /filed (B-\w{5})/.exec(filed.stdout)![1]!;
    expect(await onTurnEnded(stopped(dir), cli)).toBeUndefined(); // nothing new: the agent stops as usual
    store.addVerdict({ card: id, revision: 1, response: "accept", ...REVIEWER });
    const out = await onTurnEnded(stopped(dir), cli);
    expect(out.hookSpecificOutput.hookEventName).toBe("Stop");
    expect(out.hookSpecificOutput.additionalContext).toContain(`${id} r1  accept`);
    expect(out.hookSpecificOutput.additionalContext).toContain("act on these before you finish");
    expect(await onTurnEnded({ ...stopped(dir), stop_hook_active: true }, cli)).toBeUndefined(); // seen: no loop
  });

  it("answers Codex in its own form: a block with a reason (D118)", async () => {
    const { dir, store } = repo();
    const filed = await cli(["file", "--json"], draftFile(), dir);
    const id: string = JSON.parse(filed.stdout).card.meta.id;
    store.addVerdict({ card: id, revision: 1, response: "accept", ...REVIEWER });
    // Codex's Stop input, as its hooks schema gives it.
    const codex = { ...stopped(dir), turn_id: "turn-1", model: "gpt-5", last_assistant_message: null };
    const out = await onTurnEnded(codex, cli);
    expect(Object.keys(out)).toEqual(["decision", "reason"]);
    expect(out.decision).toBe("block");
    expect(out.reason).toContain(`${id} r1  accept`);
    expect(await onTurnEnded({ ...codex, stop_hook_active: true }, cli)).toBeUndefined();
  });

  describe("with cards still open, in Claude Code (B-xnae9)", () => {
    /** Claude Code's Stop input since 2.1.145, which lists the session's background tasks. */
    const claude = (cwd: string, extra: Record<string, unknown> = {}) => ({ ...stopped(cwd), session_id: "s-1", background_tasks: [], session_crons: [], ...extra });
    const memory = () => {
      const kept = new Map<string, Set<string>>();
      return { read: (s: string) => new Set(kept.get(s) ?? []), write: (s: string, keys: Set<string>) => kept.set(s, new Set(keys)) };
    };

    it("reminds the agent once that it can leave a wait running in the background, naming the cards", async () => {
      const { dir, store } = repo();
      const a = /filed (B-\w{5})/.exec((await cli(["--agent", "claude-code", "file"], draftFile({ level: "blocking" }), dir)).stdout)![1]!;
      const b = /filed (B-\w{5})/.exec((await cli(["--agent", "claude-code", "file", "--new"], draftFile({ title: "Which queue carries jobs", topic: "area/queue" }), dir)).stdout)![1]!;
      const answered = /filed (B-\w{5})/.exec((await cli(["--agent", "claude-code", "file", "--new"], draftFile({ title: "How logs rotate", topic: "area/logs" }), dir)).stdout)![1]!;
      store.addVerdict({ card: answered, revision: 1, response: "accept", ...REVIEWER });
      const seen = memory();
      // The answer comes first, as before; the reminder waits for a turn with nothing new.
      expect((await onTurnEnded(claude(dir), cli, seen)).hookSpecificOutput.additionalContext).toContain(`${answered} r1  accept`);
      const out = await onTurnEnded(claude(dir), cli, seen);
      expect(out.hookSpecificOutput.hookEventName).toBe("Stop");
      const text: string = out.hookSpecificOutput.additionalContext;
      expect(text.split("\n")[0]).toBe(`Cards on this branch are still with the reviewer: ${a} (blocking), ${b} (provisional).`);
      expect(text).toContain(`\`baesian wait ${a} ${b} --until-answered\` running in the background`);
      expect(text).not.toContain(answered);
      // Once a session: not at its next turn, but a new session is told.
      expect(await onTurnEnded(claude(dir), cli, seen)).toBeUndefined();
      expect(await onTurnEnded(claude(dir, { session_id: "s-2" }), cli, seen)).toMatchObject({ hookSpecificOutput: { additionalContext: expect.stringContaining(a) } });
    });

    it("says nothing when a wait is running in the background, while carrying on for a Stop hook, in Codex, or in an older Claude Code", async () => {
      const { dir } = repo();
      await cli(["--agent", "claude-code", "file"], draftFile({ level: "blocking" }), dir);
      const running = [{ id: "task-1", type: "shell", status: "running", description: "wait for answers", command: "baesian wait B-aaaaa B-bbbbb --until-answered" }];
      expect(await onTurnEnded(claude(dir, { background_tasks: running }), cli, memory())).toBeUndefined();
      expect(await onTurnEnded(claude(dir, { stop_hook_active: true }), cli, memory())).toBeUndefined();
      expect(await onTurnEnded(claude(dir, { turn_id: "turn-1" }), cli, memory())).toBeUndefined();
      const { background_tasks: _, ...older } = claude(dir);
      expect(await onTurnEnded(older, cli, memory())).toBeUndefined();
      // Another background task isn't a wait.
      const other = [{ id: "task-2", type: "shell", status: "running", description: "tail logs", command: "tail -f server.log" }];
      expect(await onTurnEnded(claude(dir, { background_tasks: other }), cli, memory())).toBeDefined();
    });

    it("keeps what it reminded of between runs in a file of its own, and says nothing outside a repo that uses Baesian", async () => {
      const { dir } = repo();
      await cli(["--agent", "claude-code", "file"], draftFile({ level: "blocking" }), dir);
      const folder = mkdtempSync(join(tmpdir(), "baesian-reminded-"));
      try {
        expect(await onTurnEnded(claude(dir), cli, remindedIn(folder))).toBeDefined();
        expect(await onTurnEnded(claude(dir), cli, remindedIn(folder))).toBeUndefined();
        const plain = mkdtempSync(join(tmpdir(), "baesian-plain-"));
        expect(await onTurnEnded(claude(plain, { session_id: "s-3" }), cli, remindedIn(folder))).toBeUndefined();
        rmSync(plain, { recursive: true, force: true });
      } finally {
        rmSync(folder, { recursive: true, force: true });
      }
    });
  });

  it("says nothing outside a repo that uses Baesian, without the CLI, or for another event", async () => {
    const plain = mkdtempSync(join(tmpdir(), "baesian-plain-"));
    try {
      expect(await onTurnEnded(stopped(plain), cli)).toBeUndefined();
    } finally {
      rmSync(plain, { recursive: true, force: true });
    }
    const missing = async () => ({ missing: true, status: 1, stdout: "", stderr: "spawnSync baesian ENOENT" });
    expect(await onTurnEnded(stopped("/"), missing)).toBeUndefined();
    const { dir } = repo();
    expect(await onTurnEnded({ ...stopped(dir), hook_event_name: "SubagentStop" }, cli)).toBeUndefined();
  });
});

// ---------------------------------------------------------------- checking as the agent acts (B-qrdhh)

/** The plugin's memory, kept in a map for a test. */
const memory = () => {
  const kept = new Map<string, Set<string>>();
  return { read: (s: string) => new Set(kept.get(s) ?? []), write: (s: string, keys: Set<string>) => kept.set(s, new Set(keys)) };
};

describe("the instructions on a choice put in chat (B-qrdhh)", () => {
  const oneLine = (text: string) => text.replace(/\*\*/g, "").replace(/\s+/g, " ");

  it("say it goes as a card even when the reviewer is there, without listing the options, and that restoring a decision cites it", () => {
    const skill = readFileSync(join(PLUGIN, "skills", "baesian", "SKILL.md"), "utf8");
    for (const text of [AGENTS_BLOCK, MCP_INSTRUCTIONS, skill].map(oneLine)) {
      expect(text).toMatch(/A choice you'd put to the (?:reviewer|person) in chat (?:goes as|is) a card,? even when they're in the conversation/);
      expect(text).toContain(`say "it's in your deck"`);
      expect(text).toContain("don't list the options there, so they still choose before seeing your pick");
      expect(text).toContain("A change that only restores what a card or rule decided cites it, and needs no card.");
    }
  });

  it("are in this repo's own AGENTS.md, as `baesian init` writes them", () => {
    const agents = readFileSync(join(ROOT, "AGENTS.md"), "utf8");
    expect(agents).toContain(agentsBlock({ rules: "docs/vault/Rules/", notes: ["docs/vault/Working Agreement.md"] }));
  });
});

/** The last message of a turn that put a choice to the person in chat, on 2026-11-05: it became B-b0dzp. */
const MISS =
  'In the same screenshot, the options read "then The relay notes…". The card shows the word "then" before the agent\'s text, and the agent started that text with a capital. I can lowercase the first letter when it follows "then", or tell agents in the card template to write it lowercase. Say which you\'d prefer.';

describe("the pattern for a choice put in chat", () => {
  it("fires on choices and on picks put for approval, not on go-aheads, questions of fact, reports or answers relayed", () => {
    for (const text of [
      MISS,
      "Two things I'd like your take on:\n- Should card notes live in the vault's `Decisions/` folder, as I proposed, or stay in a separate `.baesian/` directory?",
      "**Where does it live?** A panel from the desk's menu like Calibration, or a tab on the project's page? I'd go with the panel.",
      'I\'d hide merges from the trunk into a short-lived branch by default, or fold them into the "began" row. Shall I?',
      "**Eight decisions, with my recommendation on each:**\n1. **Drop citations**: **yes**.\n\nShall I go with all eight?",
      'Reply "sign off" to accept 1–13, or give the numbers you want to overturn.',
    ]) {
      expect(asksChoice(text), text).toBe(true);
    }
    for (const text of [
      "Shall I start it?",
      "M3c is still uncommitted. Should I commit it with that ack, push, and start M3b?",
      "Should I commit it now, or wait until you've tried round 2?",
      "And did you install the app from Chrome or Safari?",
      "The `v0.1.6` deploy is running. When it finishes, the same background job syncs this repo. I'll report once both are done.",
      "Your three answers: all three were my pick, and the builder has them: a sign-in lasts until 30 days without use.",
      'They use sample questions, like "WebSockets or server-sent events for live updates?". Shall I build the script?',
      "Waiting on your answers:\n- **B-5s5h2:** whether text spans its box. I'm waiting on both cards in the background.",
      "",
    ]) {
      expect(asksChoice(text), text).toBe(false);
    }
    expect(asksChoice(undefined)).toBe(false);
    expect(asksChoice(null)).toBe(false); // Codex's last message can be null
  });

  it("reads only the end of a message, where a turn's ask is", () => {
    expect(asksChoice(`Should it live in A or in B?\n\n${"A long report. ".repeat(200)}`)).toBe(false);
    expect(asksChoice(`${"A long report. ".repeat(200)}\n\nShould it live in A or in B?`)).toBe(true);
  });

  it("is measured on 228 real turn endings, labelled by hand (test/fixtures/turn-endings.json)", () => {
    const { items } = readJson(join(ROOT, "test", "fixtures", "turn-endings.json")) as { items: { label: string; text: string }[] };
    expect(items).toHaveLength(228);
    for (const i of items) expect(i.text.length).toBeLessThanOrEqual(CHOICE_TAIL);
    const count = (label: (l: string) => boolean, fires: boolean) => items.filter((i) => label(i.label) && asksChoice(i.text) === fires).length;
    const choice = (l: string) => l === "choice";
    const asked = (l: string) => l !== "other";
    const other = (l: string) => l === "other";
    // Choices between options: 8 of 11 caught. With picks put for approval too: 23 of 29.
    expect([count(choice, true), count(choice, false)]).toEqual([8, 3]);
    expect([count(asked, true), count(asked, false)]).toEqual([23, 6]);
    // It fires on 6 of the 199 other endings: 29 fires in 228 turns, where the agent is asked to judge.
    expect([count(other, true), count(other, false)]).toEqual([6, 193]);
    // The miss that started it all.
    expect(items.some((i) => i.label === "choice" && i.text.endsWith("Say which you'd prefer.") && asksChoice(i.text))).toBe(true);
  });

  it("names what it found", () => {
    expect(choiceSignals(MISS)).toEqual(expect.arrayContaining(["offer", "prefer"]));
    expect(choiceSignals("Shall I start it?")).toEqual([]);
  });
});

describe("the hook at the end of a turn, on a choice put in chat (B-qrdhh)", () => {
  const stopped = (cwd: string, message: string | null, extra: Record<string, unknown> = {}) => ({
    hook_event_name: "Stop",
    stop_hook_active: false,
    session_id: "s-1",
    last_assistant_message: message,
    cwd,
    ...extra,
  });

  it("asks the agent once whether it put a choice in chat, to file a card and say it's in the deck rather than list the options", async () => {
    const { dir } = repo();
    const out = await onTurnEnded(stopped(dir, MISS), cli, memory());
    expect(out).toEqual({ hookSpecificOutput: { hookEventName: "Stop", additionalContext: CHOICE_REASON } });
    expect(CHOICE_REASON).toContain("file_card");
    expect(CHOICE_REASON).toContain("it's in their deck without listing the options");
    expect(CHOICE_REASON).toContain("end your turn with no further message");
    // Once: not while the agent carries on because of a Stop hook.
    expect(await onTurnEnded(stopped(dir, MISS, { stop_hook_active: true }), cli, memory())).toBeUndefined();
  });

  it("lets a go-ahead or a report end the turn", async () => {
    const { dir } = repo();
    expect(await onTurnEnded(stopped(dir, "Shall I start it?"), cli, memory())).toBeUndefined();
    expect(await onTurnEnded(stopped(dir, null), cli, memory())).toBeUndefined();
  });

  it("answers Codex with a block and the reason, since Codex has no prompt hooks", async () => {
    const { dir } = repo();
    const out = await onTurnEnded(stopped(dir, MISS, { turn_id: "turn-1", model: "gpt-5" }), cli, memory());
    expect(out).toEqual({ decision: "block", reason: CHOICE_REASON });
  });

  it("brings new verdicts in beside it", async () => {
    const { dir, store } = repo();
    const filed = await cli(["--agent", "claude-code", "file"], draftFile(), dir);
    const id = /filed (B-\w{5})/.exec(filed.stdout)![1]!;
    store.addVerdict({ card: id, revision: 1, response: "accept", ...REVIEWER });
    const text: string = (await onTurnEnded(stopped(dir, MISS), cli, memory())).hookSpecificOutput.additionalContext;
    expect(text).toContain(`${id} r1  accept`);
    expect(text.endsWith(CHOICE_REASON)).toBe(true);
  });

  it("says nothing outside a repo that uses Baesian, or without the CLI", async () => {
    const plain = mkdtempSync(join(tmpdir(), "baesian-plain-"));
    try {
      expect(await onTurnEnded(stopped(plain, MISS), cli, memory())).toBeUndefined();
    } finally {
      rmSync(plain, { recursive: true, force: true });
    }
    const missing = async () => ({ missing: true, status: 1, stdout: "", stderr: "spawnSync baesian ENOENT" });
    expect(await onTurnEnded(stopped("/", MISS), missing, memory())).toBeUndefined();
  });
});

describe("the hook on the question tool (B-qrdhh)", () => {
  const QUESTIONS = [
    {
      question: "Where should the branches view live?",
      header: "Branches",
      options: [
        { label: "A panel", description: "From the desk's menu" },
        { label: "A tab", description: "On the project's page" },
      ],
      multiSelect: false,
    },
  ];
  const asking = (cwd: string, extra: Record<string, unknown> = {}) => ({
    hook_event_name: "PreToolUse",
    session_id: "s-1",
    tool_name: "AskUserQuestion",
    tool_input: { questions: QUESTIONS },
    tool_use_id: "toolu_1",
    cwd,
    ...extra,
  });
  const DENY = { hookSpecificOutput: { hookEventName: "PreToolUse", permissionDecision: "deny", permissionDecisionReason: QUESTION_REASON } };

  it("sends a question with options back once, to be a card; asked again unchanged, it goes through", async () => {
    const { dir } = repo();
    const asked = memory();
    expect(await onQuestion(asking(dir), asked)).toEqual(DENY);
    expect(QUESTION_REASON).toContain("ask it again unchanged and it will go through");
    expect(await onQuestion(asking(dir), asked)).toBeUndefined();
    // Another question is sent back too, and the same one in another session.
    const other = [{ ...QUESTIONS[0], question: "Should old branches fold away?" }];
    expect(await onQuestion(asking(dir, { tool_input: { questions: other } }), asked)).toEqual(DENY);
    expect(await onQuestion(asking(dir, { session_id: "s-2" }), asked)).toEqual(DENY);
  });

  it("takes Codex's request_user_input the same way", async () => {
    const { dir } = repo();
    const codex = asking(dir, { tool_name: "request_user_input", turn_id: "turn-1", tool_input: { questions: [{ id: "where", header: "Branches", question: "Where should it live?", options: QUESTIONS[0]!.options }] } });
    expect(await onQuestion(codex, memory())).toEqual(DENY);
  });

  it("lets a question without options through, and says nothing outside a repo that uses Baesian, or for another tool", async () => {
    const { dir } = repo();
    expect(await onQuestion(asking(dir, { tool_input: { questions: [{ question: "What did you see?", header: "Seen", options: [] }] } }), memory())).toBeUndefined();
    expect(await onQuestion(asking(dir, { tool_name: "Bash", tool_input: { command: "ls" } }), memory())).toBeUndefined();
    const plain = mkdtempSync(join(tmpdir(), "baesian-plain-"));
    try {
      expect(await onQuestion(asking(plain), memory())).toBeUndefined();
    } finally {
      rmSync(plain, { recursive: true, force: true });
    }
  });
});

describe("the hook on edits to user-facing paths (B-qrdhh, B-bf29j)", () => {
  const GLOBS = ["client/src/**/*.tsx", "src/cli.ts"];
  /** A repo whose config declares user-facing paths, as `baesian init` and an agent would leave it. */
  const declared = (globs: string[] = GLOBS) => {
    const { dir, store } = repo();
    const path = join(dir, ".baesian", "config.json");
    writeFileSync(path, JSON.stringify({ ...JSON.parse(readFileSync(path, "utf8")), user_facing: globs }));
    expect(store.config().user_facing).toEqual(globs); // the store reads it too
    return dir;
  };
  const editing = (cwd: string, tool: string, input: Record<string, unknown>, extra: Record<string, unknown> = {}) => ({
    hook_event_name: "PreToolUse",
    session_id: "s-1",
    tool_name: tool,
    tool_input: input,
    cwd,
    ...extra,
  });
  const told = (paths: string[]) => ({ hookSpecificOutput: { hookEventName: "PreToolUse", additionalContext: reminderFor(paths) } });

  it("adds a one-line reminder, never a block, once a session for each file", async () => {
    const dir = declared();
    const seen = memory();
    const card = join(dir, "client", "src", "Card.tsx");
    const out = await onEdit(editing(dir, "Edit", { file_path: card, old_string: "a", new_string: "b" }), seen);
    expect(out).toEqual(told(["client/src/Card.tsx"]));
    expect(out.hookSpecificOutput.permissionDecision).toBeUndefined();
    expect(out.hookSpecificOutput.additionalContext).not.toContain("\n");
    expect(out.hookSpecificOutput.additionalContext).toContain("a change that only restores what a card or rule decided cites it instead");
    expect(await onEdit(editing(dir, "Write", { file_path: card, content: "" }), seen)).toBeUndefined(); // once
    expect(await onEdit(editing(dir, "Write", { file_path: join(dir, "src", "cli.ts"), content: "" }), seen)).toEqual(told(["src/cli.ts"]));
    expect(await onEdit(editing(dir, "Write", { file_path: card, content: "" }, { session_id: "s-2" }), seen)).toEqual(told(["client/src/Card.tsx"]));
  });

  it("says nothing for other paths, outside the repo, with no globs declared, or outside a repo that uses Baesian", async () => {
    const dir = declared();
    expect(await onEdit(editing(dir, "Edit", { file_path: join(dir, "src", "store.ts") }), memory())).toBeUndefined();
    expect(await onEdit(editing(dir, "Edit", { file_path: "/elsewhere/client/src/Card.tsx" }), memory())).toBeUndefined();
    const { dir: none } = repo();
    expect(await onEdit(editing(none, "Edit", { file_path: join(none, "client", "src", "Card.tsx") }), memory())).toBeUndefined();
    const plain = mkdtempSync(join(tmpdir(), "baesian-plain-"));
    try {
      execFileSync("git", ["init", "-q"], { cwd: plain });
      expect(await onEdit(editing(plain, "Edit", { file_path: join(plain, "client", "src", "Card.tsx") }), memory())).toBeUndefined();
    } finally {
      rmSync(plain, { recursive: true, force: true });
    }
  });

  it("reads Codex's apply_patch, and NotebookEdit's path", async () => {
    const dir = declared(["client/src/**/*.tsx", "notebooks/*.ipynb"]);
    const patch = "*** Begin Patch\n*** Update File: client/src/Card.tsx\n@@\n-a\n+b\n*** Add File: client/src/New.tsx\n+x\n*** Update File: src/store.ts\n*** End Patch\n";
    expect(editedPaths("apply_patch", { command: patch })).toEqual(["client/src/Card.tsx", "client/src/New.tsx", "src/store.ts"]);
    expect(await onEdit(editing(dir, "apply_patch", { command: patch }, { turn_id: "turn-1" }), memory())).toEqual(told(["client/src/Card.tsx", "client/src/New.tsx"]));
    expect(await onEdit(editing(dir, "NotebookEdit", { notebook_path: join(dir, "notebooks", "a.ipynb"), new_source: "" }), memory())).toEqual(told(["notebooks/a.ipynb"]));
  });

  it("reads a personal clone's own config, where nothing is committed (B-4rwyz)", async () => {
    const { dir } = repo();
    rmSync(join(dir, ".baesian"), { recursive: true, force: true });
    mkdirSync(join(dir, ".git", "baesian"), { recursive: true });
    writeFileSync(join(dir, ".git", "baesian", "config.json"), JSON.stringify({ format: 1, user_facing: ["ui/**"] }));
    expect(repoOf(dir)).toEqual({ toplevel: dir, config: { format: 1, user_facing: ["ui/**"] } });
    expect(await onEdit(editing(dir, "Write", { file_path: join(dir, "ui", "page.html") }), memory())).toEqual(told(["ui/page.html"]));
  });

  it("reads globs as the commit gate does", () => {
    const paths = ["client/src/Card.tsx", "client/src/site/Page.tsx", "client/Card.tsx", "src/cli.ts", "src/cli.tsx", "a/b/c.css", "x.css", "q?.md", "qa.md"];
    for (const glob of ["client/src/**/*.tsx", "src/cli.ts", "**/*.css", "*.css", "q?.md", "**"]) {
      for (const p of paths) expect(hookGlob(glob).test(p), `${glob} ${p}`).toBe(gateGlob(glob).test(p));
    }
  });

  it("are a list of globs in the config, at least one, with no built-in list (B-bf29j)", () => {
    expect(Config.parse({ user_facing: ["client/src/**/*.tsx"] }).user_facing).toEqual(["client/src/**/*.tsx"]);
    expect(() => Config.parse({ user_facing: [] })).toThrow();
    expect(() => Config.parse({ user_facing: [" padded"] })).toThrow();
    expect(Config.parse({}).user_facing).toBeUndefined();
    // This repo's own.
    expect(readJson(join(ROOT, ".baesian", "config.json")).user_facing).toEqual(expect.arrayContaining(["client/src/**/*.tsx", "client/src/**/*.css", "src/cli.ts"]));
  });
});
