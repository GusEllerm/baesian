// Google Antigravity's hooks: a plugin folder of its own (B-p4mgw), reusing the hooks' code in plugins/baesian/hooks/,
// which `baesian plugin antigravity` bundles in beside it for a copy (B-es6k1, B-1zwe0). One script for every event
// Antigravity runs it on (hooks.json), by `hookEventName`. Antigravity's input is camelCase, and each event answers in
// JSON of its own (Antigravity Plugin, in the vault). What it does is what the Claude Code and Codex hooks do:
// - SessionStart: note the conversation's model (B-k0w7d), say when the `baesian` on PATH isn't the plugin's release
//   (B-pw9ak), and bring in new verdicts, as a system message (D116, B-ghhym).
// - PreInvocation, before every model call: note the model, which may change mid-conversation; at a turn's first call,
//   bring in new verdicts, so they arrive with the person's message, never mid-task (D116).
// - PreToolUse on ask_question: a question with options is sent back once, to be a card (B-qrdhh).
// - Stop, when a turn ends as usual: new verdicts carry the turn on; a choice put in chat is sent back once (B-qrdhh);
//   and with nothing running in the background, the agent is reminded once of the cards still open, and that a
//   `baesian wait` left running wakes it (B-xnae9).
// Only in a repo that uses Baesian, found from the agent's working directory or the workspace's folders. Its output is
// always one JSON object, `{}` when there's nothing to say, as Antigravity requires; it never fails the agent.
import { createHash } from "node:crypto";
import { realpathSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { baesian, lastReplyIn, noteModel, pluginVersion, repoOf, sessionArgs, sessionMemory, sessionOf, versionNote } from "../../baesian/hooks/baesian.mjs";
import { CHOICE_REASON, QUESTION_REASON, asksChoice } from "../../baesian/hooks/choices.mjs";
import { askedIn, questionsOf, sendBack } from "../../baesian/hooks/question-asked.mjs";
import { remindedIn, reminderText, stillOpen } from "../../baesian/hooks/turn-ended.mjs";

/** This plugin's release, from its own manifest, which each release commit sets to the CLI's (B-3femd). */
export const PLUGIN_VERSION = pluginVersion(new URL("../plugin.json", import.meta.url));

/** How the person updates this plugin (B-es6k1, B-1zwe0), for the note on the CLI's release. */
export const ANTIGRAVITY_UPDATE = "run `baesian plugin antigravity`, then start a new conversation in Antigravity";

/** How an agent in Antigravity leaves a command running: it's woken when the command ends. */
export const ANTIGRAVITY_BACKGROUND = "run_command, with WaitMsBeforeAsync at 500 so it goes to the background";

/** The question tool's answer that lets the question through. */
const ALLOW = { decision: "allow" };

/** Text for the agent, as a system message kept in the conversation, or nothing. */
const said = (text) => (text.trim() ? { injectSteps: [{ systemMessage: { systemMessage: text.trim() } }] } : {});

/** A tool's arguments as values: Antigravity may give them, or each of them, JSON-encoded. */
const parsed = (value) => {
  if (typeof value !== "string") return value;
  try {
    return JSON.parse(value);
  } catch {
    return value;
  }
};

/** The folder the conversation works in that uses Baesian: the agent's working directory, else a workspace folder. */
export function repoDirOf(input, repo = repoOf) {
  const dirs = [input?.cwd, ...(Array.isArray(input?.workspacePaths) ? input.workspacePaths : [])];
  return dirs.find((dir) => typeof dir === "string" && dir !== "" && repo(dir) !== undefined);
}

/** What `inbox --quiet` prints for the conversation, which marks it seen there: nothing when there's nothing new. */
async function newVerdicts(input, run) {
  const r = await run(["inbox", "--quiet", ...sessionArgs(input)], "", input.cwd);
  return r.missing || r.status !== 0 ? "" : r.stdout;
}

export async function onSessionStart(input, { run = baesian, version = sessionMemory("version"), plugin = PLUGIN_VERSION } = {}) {
  noteModel(input);
  const note = await versionNote(input, run, version, plugin, ANTIGRAVITY_UPDATE);
  return said(note + (await newVerdicts(input, run)));
}

/**
 * Whether a model call starts a turn: Antigravity's first of the turn (`invocationNum` 0 or 1), or the first since the
 * person's last message changed, as the plugin's own memory has it. Either is enough: a second look at the inbox finds
 * nothing new.
 */
export function startsTurn(input, turns = sessionMemory("turn")) {
  const session = sessionOf(input);
  const message = typeof input?.lastUserInput === "string" ? input.lastUserInput : "";
  const key = createHash("sha256").update(message).digest("hex").slice(0, 32);
  const seen = session ? turns.read(session) : new Set();
  const changed = !seen.has(key);
  if (changed && session) turns.write(session, new Set([key]));
  const call = Number(input?.invocationNum);
  return (Number.isInteger(call) && call <= 1) || changed;
}

export async function onPreInvocation(input, { run = baesian, turns = sessionMemory("turn") } = {}) {
  noteModel(input);
  return startsTurn(input, turns) ? said(await newVerdicts(input, run)) : {};
}

export function onAskQuestion(input, { asked = askedIn(), repo = repoOf } = {}) {
  const args = parsed(input?.toolCall?.args);
  return sendBack(questionsOf(args), sessionOf(input), input.cwd, asked, repo) ? { decision: "deny", reason: QUESTION_REASON } : ALLOW;
}

export async function onStop(input, { run = baesian, reminded = remindedIn() } = {}) {
  if (input?.terminationReason !== "NO_TOOL_CALL") return {};
  // `inbox --quiet` marks what it prints as seen, so a turn carried on to act on it ends quietly next time.
  const r = await run(["inbox", "--quiet", ...sessionArgs(input)], "", input.cwd);
  if (r.missing) return {};
  const news = r.status === 0 ? r.stdout.trim() : "";
  const choice = !input.continuationActive && asksChoice(lastReplyIn(input.transcriptPath));
  if (news || choice) {
    const reason = [news && `${news}\nYou've reached a stopping point: act on these before you finish.`, choice && CHOICE_REASON].filter(Boolean).join("\n\n");
    return { decision: "continue", reason };
  }
  // Only when nothing runs in the background, a `baesian wait` included, and never while carrying on for a Stop hook.
  if (input.continuationActive || input.fullyIdle !== true) return {};
  const session = sessionOf(input);
  const open = session ? await stillOpen(session, input.cwd, run, reminded) : undefined;
  return open ? { decision: "continue", reason: reminderText(open, ANTIGRAVITY_BACKGROUND) } : {};
}

/** The answer for an event when there's nothing to say: the question goes through, and anything else is `{}`. */
const quiet = (input) => (input?.hookEventName === "PreToolUse" && input?.toolCall?.name === "ask_question" ? ALLOW : {});

/** The hook's output for Antigravity's input; `deps` replaces the CLI and the plugin's memory, for tests. */
export async function onAntigravity(input, deps = {}) {
  const dir = repoDirOf(input, deps.repo);
  if (!dir) return quiet(input);
  const at = { ...input, cwd: dir };
  switch (input.hookEventName) {
    case "SessionStart":
      return onSessionStart(at, deps);
    case "PreInvocation":
      return onPreInvocation(at, deps);
    case "PreToolUse":
      return input.toolCall?.name === "ask_question" ? onAskQuestion(at, deps) : {};
    case "Stop":
      return onStop(at, deps);
    default:
      return {};
  }
}

/** Read the input from stdin, and write one JSON object, whatever happens. */
async function main() {
  let text = "";
  for await (const chunk of process.stdin) text += chunk;
  let input;
  try {
    input = JSON.parse(text);
  } catch {
    input = undefined;
  }
  let out;
  try {
    out = await onAntigravity(input);
  } catch (e) {
    process.stderr.write(`baesian: ${e instanceof Error ? e.message : String(e)}\n`);
    out = quiet(input);
  }
  process.stdout.write(JSON.stringify(out ?? {}));
}

/** Whether this file is the script node runs: compared by real path, since the plugin's folder may be a link. */
function isMain() {
  try {
    return Boolean(process.argv[1]) && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href;
  } catch {
    return false;
  }
}

if (isMain()) await main();
