---
type: design
status: draft
authority: describes
summary: "Baesian in Google Antigravity: what was checked against Antigravity 2.35.1 (its plugin layout, hooks' input and output, the variables it gives commands, its transcript, the question tool, its PATH, its marketplaces), what is built (the CLI recognises Antigravity; the hooks' helpers read its input), and what is parked on two hard cards: where the plugin lives (B-p4mgw) and how people install it (B-es6k1)."
created: 2026-11-30
updated: 2026-11-30
tags: [baesian, design, plugin, antigravity]
---

# Antigravity Plugin

> **Status: parked on two hard cards, B-p4mgw (where the plugin lives) and B-es6k1 (how people install it), both in deck `antigravity`.** The user asked, through a handoff spec written in another project (2026-11-30), for a global Google Antigravity plugin at `~/.gemini/config/plugins/baesian/` exposing `baesian mcp`, the skill, and Antigravity's lifecycle hooks. The repo's preferences raised the layout card to hard ("Product behaviour: never without me"), and the install card is hard because it publishes, so only the parts both answers need are built.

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

## Built (2026-11-30)

- **The CLI recognises Antigravity** (`harnessName()`, `harnessSession()`, `modelSessions()`, `clientAgentName()`, `HARNESS_VARS`): a card an agent files from Antigravity is the `antigravity` agent's, `baesian inbox` keeps the conversation's own place (B-ghhym), and output is plain (B-qszqr). Antigravity's variables come after Claude Code's and Codex's.
- **The hooks' helpers read Antigravity's input:** `sessionOf()` and `sessionArgs()` take `conversationId`; `modelOf()` takes `modelName` but not "auto"; `questionsOf()` reads an option's `text` and JSON-encoded arguments; `lastReplyIn()` reads the agent's last reply from the transcript's last megabyte, for the Stop hook's check of a choice put in chat (B-qrdhh). Nothing runs them in Antigravity yet.

## Parked until the cards are answered

If B-p4mgw goes to the same folder: `plugins/baesian/` gains `plugin.json` (name, version kept with the CLI's by the release commit, B-3femd), `mcp_config.json` (`baesian mcp`), `hooks.json`, and `hooks/antigravity.mjs`, one script for every event, answering in Antigravity's forms:

- `SessionStart`: note the model, the CLI-release note (`versionNote()`, with Antigravity's own update instructions, which B-es6k1 decides), and `baesian inbox --quiet --session <conversationId>`, injected as a system message.
- `PreInvocation`: note the model; check the inbox only at a turn's first model call, the first `invocationNum` or a new `lastUserInput`, so verdicts arrive with the person's message, never mid-task (D116).
- `PreToolUse` on `ask_question`: send a question with options back once, as `question-asked.mjs` does (B-qrdhh).
- `Stop`, at `NO_TOOL_CALL` only: new verdicts carry the turn on; unless `continuationActive`, a choice put in chat (`asksChoice()` on `lastReplyIn()`) is sent back; and when `fullyIdle`, the reminder to leave `baesian wait … --until-answered` running (B-xnae9), with `run_command` named in place of Claude Code's Bash.
- The skill says Antigravity wakes the agent when a background `run_command` ends, and that the MCP tools take `cwd` (to check: the folder Antigravity starts `baesian mcp` in).
- Not ported: the plan hook (D115), since Antigravity has no tool for approving a plan, and the reminder on user-facing edits (B-bf29j), since Antigravity's `PreToolUse` can't add a line to the agent's context.

Then `~/.gemini/config/plugins/baesian` links to the folder, and the live check: the plugin listed with its MCP server, skill and hooks; a card filed and answered; the verdict arriving at a stop.
