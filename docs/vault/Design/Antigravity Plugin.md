---
type: design
status: draft
authority: describes
summary: "Baesian in Google Antigravity: a plugin folder of its own, plugins/antigravity/ (B-p4mgw), which `baesian plugin antigravity` copies to ~/.gemini/config/plugins/baesian (B-es6k1, B-1zwe0). What was checked against Antigravity 2.35.1 (its plugin layout, hooks' input and output, the variables it gives commands, its transcript, the question tool, its PATH, its marketplaces), how the hooks answer each event, the bundle a copy carries, and what isn't checked yet."
created: 2026-11-30
updated: 2026-11-30
tags: [baesian, design, plugin, antigravity]
---

# Antigravity Plugin

> **Status: built and installed on the user's machine (2026-11-30), and in release 1.2.0, which the user asked for before the check in a real conversation (below).** The user asked, through a handoff spec written in another project, for a global Google Antigravity plugin at `~/.gemini/config/plugins/baesian/` exposing `baesian mcp`, the skill, and Antigravity's lifecycle hooks. Three cards decided it, all answered by the user: a folder of its own (B-p4mgw, against the agent's pick of sharing Claude Code's: "easier to manage in the future if each plugin has distinct files"); installed by the CLI (B-es6k1); the command `baesian plugin antigravity` (B-1zwe0).

## What Antigravity does (checked against 2.35.1)

From Antigravity's own customization docs (its built-in `agy-customizations` skill), the app installed on the user's machine, and one real conversation's files:

- **A plugin** is a folder under `~/.gemini/config/plugins/<name>/` (global) with a `plugin.json` at its root. Native plugins are read from their root: `hooks.json`, `mcp_config.json`, `skills/<name>/SKILL.md`, `rules/AGENTS.md`. They never read `hooks/hooks.json`; `agy plugin install` stages that file only when importing a Claude Code or Gemini CLI extension. A disabled plugin is recorded in `~/.gemini/config/config.json`, by folder name.
- **`hooks.json`** maps named hooks to events. `SessionStart`, `PreInvocation`, `PostInvocation` and `Stop` take a flat list of handlers; `PreToolUse` and `PostToolUse` take groups with a `matcher` regex and `hooks`. Handlers run with `sh -c`, in the plugin's folder, with `PLUGIN_ROOT` and `PLUGIN_DATA` set but not substituted into the command, so commands use relative paths (`node ./hooks/x.mjs`).
- **Input** is one camelCase JSON object on stdin: `conversationId`, `workspacePaths`, `transcriptPath`, `artifactDirectoryPath`, `modelName` ("auto" when Antigravity picks), `lastUserInput`, `hookEventName`, `cwd`. `PreInvocation` adds `invocationNum` and `initialNumSteps`; `PreToolUse` adds `toolCall` (`id`, `name`, `args`) and `stepIdx`; `Stop` adds `executionNum`, `terminationReason` (`NO_TOOL_CALL` for a normal end), `error`, `fullyIdle` (no background task running) and `continuationActive` (a Stop hook already kept this turn going).
- **Output** is JSON on stdout. `SessionStart` and `PreInvocation`: `{"injectSteps": [{"systemMessage": {"systemMessage": "…"}}]}`, kept in the conversation. `PreToolUse`: `{"decision": "allow" | "deny" | "ask" | "force_ask", "reason": "…"}`. `Stop`: `{"decision": "continue", "reason": "…"}` carries the turn on, with the reason as a system message.
- **Commands the agent runs** get `ANTIGRAVITY_AGENT=1` and `ANTIGRAVITY_CONVERSATION_ID`, the hooks' `conversationId`, and no `AI_AGENT`. A Claude Code or Codex session started from an Antigravity terminal inherits both.
- **The transcript** (`transcriptPath`, `…/.system_generated/logs/transcript.jsonl`) is one JSON object a line, snake_case: the person's messages are `USER_INPUT`, the model's `PLANNER_RESPONSE` with any text in `content` and its `tool_calls` (each argument JSON-encoded). A long `content` is shortened from its middle, keeping its end.
- **Tool names** are the step types, lowercased: `run_command` (with `WaitMsBeforeAsync`; a command left running wakes the agent when it ends), `read_file`, `write_file`, `edit_file`, and `ask_question`, whose `questions` each have a `question` and `options`, an option's label being its `text`.
- **PATH:** the language server, which runs hooks and MCP servers, has the login shell's PATH, nvm's `bin` included, so `node` and `baesian` resolve with no launcher.
- **Marketplaces:** Antigravity reads plugin marketplaces named in a setting (Google's official and partner lists by default); an entry is a zip archive with its sha256.

## The plugin

`plugins/antigravity/`, Antigravity's files only (B-p4mgw):

- `plugin.json`: Antigravity's documented fields, `name` "baesian", its `version` the CLI's, set by each release commit (B-3femd).
- `mcp_config.json`: `baesian mcp`, from PATH (D165).
- `hooks.json`: one named hook, `baesian`, running `node ./hooks/antigravity.mjs` at `SessionStart`, `PreInvocation`, `Stop`, and `PreToolUse` on `ask_question` only.
- `hooks/antigravity.mjs` (`onAntigravity()`), which imports the Claude Code hooks' code from `plugins/baesian/hooks/` and answers each event in Antigravity's form, always one JSON object:
  - `SessionStart`: notes the model (`noteModel()`), says when the `baesian` on PATH isn't the plugin's release (`versionNote()`, with `baesian plugin antigravity` as the update), and brings in new verdicts (`inbox --quiet --session <conversationId>`), as a system message.
  - `PreInvocation`, before every model call: notes the model; at a turn's start (`startsTurn()`: `invocationNum` 0 or 1, or a new `lastUserInput`), new verdicts, so they arrive with the person's message, never mid-task (D116).
  - `PreToolUse` on `ask_question`: a question with options is denied once with `QUESTION_REASON` (`sendBack()`), then allowed (B-qrdhh). Another tool gets `{}`, never "allow", which would skip asking the person.
  - `Stop`, at `NO_TOOL_CALL` only: new verdicts carry the turn on (`decision: continue`); unless `continuationActive`, a choice put in chat (`asksChoice()` on `lastReplyIn()`) is sent back; and when `fullyIdle`, the cards still open are named once (`stillOpen()`, `reminderText()`), with `run_command` as the way to leave the wait running (B-xnae9).
  - Only in a repo that uses Baesian, found from `cwd` or `workspacePaths` (`repoDirOf()`). Run through a link, the script still knows it's the one node runs (by real path).
- `skills/baesian/SKILL.md`: its own copy, in Antigravity's words: `ask_question`, `run_command` for a wait left running, and `cwd` for the MCP tools.

Not ported: the plan hook (D115), since Antigravity has no tool for approving a plan, and the reminder on user-facing edits (B-bf29j), since Antigravity's `PreToolUse` can't add a line to the agent's context.

**The CLI recognises Antigravity** too, plugin or not (`harnessName()`, `harnessSession()`, `modelSessions()`, `clientAgentName()`, `HARNESS_VARS`): a card an agent files there is the `antigravity` agent's, with the conversation's model, and `baesian inbox` keeps the conversation's own place (B-ghhym).

## The bundle, and the install

A copy can't reach `plugins/baesian/hooks/`, so the build bundles the plugin (`bundleAntigravity()`, run by `scripts/bundle-plugins.mjs`): `dist/plugins/antigravity/`, with the shared modules the script imports, and theirs, in `hooks/shared/`, and its imports pointed there. The package carries it.

`baesian plugin antigravity` (`installAntigravity()`) copies that bundle to `~/.gemini/config/plugins/baesian`, replacing one it put there before; run from a clone's source, it bundles the source first (`pluginToInstall()`). A link there (a clone linked by hand) is left as it is, and a folder that isn't Baesian's plugin is refused, never overwritten. After `npm install -g baesian`, running it again updates the plugin.

## Checked, and not yet

- **Installed** on the user's machine with `node dist/bin.js plugin antigravity` from the clone (the `baesian` on PATH is 1.0.2, which has no `plugin` command). Antigravity made `plugin_data/baesian` for it within the minute, without a restart.
- **Run as Antigravity runs it**, `sh -c "node ./hooks/antigravity.mjs"` in the installed folder with the `baesian` on PATH, in a scratch repo: the release note at a conversation's start; a question with options sent back once; a choice in chat sent back; an open card named once; the model noted.
- **Not yet checked in a conversation:** the plugin in Antigravity's Customizations with its MCP server, skill and hooks; the folder Antigravity starts `baesian mcp` in (the skill tells the agent to give each tool `cwd`, in case it isn't the repo); whether `invocationNum` counts from 0 or 1, and within a turn or a conversation (either works); and a verdict arriving at a stop in a real conversation.
