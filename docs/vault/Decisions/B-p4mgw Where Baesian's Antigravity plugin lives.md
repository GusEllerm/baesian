---
type: decision
format: 1
status: active
authority: log
livedocs: snapshot
summary: "Where Baesian's Antigravity plugin lives: A folder of its own (B-p4mgw)."
created: 2026-11-30
updated: 2026-11-30
tags:
  - baesian
  - decision
aliases:
  - B-p4mgw
card: B-p4mgw
revision: 1
title: Where Baesian's Antigravity plugin lives
question: Should Baesian's Google Antigravity plugin be the folder Claude Code and Codex already install, or a folder of its own?
answer: A folder of its own
response: alternative
not_chosen:
  - The same folder
answered: 2026-11-30T16:05:36.212Z
answered_by: GusEllerm
topic: adapters/antigravity-plugin
deck: antigravity
level: hard
reverse: cheap
touches:
  - user-facing
filed: 2026-11-30T15:50:48.546Z
filed_by: claude-code
branch: v1/next
depends_on:
  - "[[B-x9z32 How Codex users get Baesian's hooks|B-x9z32]]"
---

# Where Baesian's Antigravity plugin lives

Should Baesian's Google Antigravity plugin be the folder Claude Code and Codex already install, or a folder of its own?

**Decided:** A folder of its own, the alternative. Then `plugins/antigravity/` holds Antigravity's manifest, hooks and its own copy of the skill, and its hook scripts import the shared code from `plugins/baesian/hooks/`. It works linked from a clone of the repo; a copy needs a build step that bundles that code in.

**Not chosen:** The same folder, the agent's pick. Then `plugins/baesian/` gains Antigravity's three files at its root (`plugin.json`, `mcp_config.json`, `hooks.json`) and one hook script, `hooks/antigravity.mjs`, which reuses the hooks' code beside it. One skill, one version and one set of tests for all three harnesses; `~/.gemini/config/plugins/baesian` is that folder, linked or copied.

**It turned on:** Can one folder carry all three harnesses' files without any of them reading another's? It can: The same folder. It can't, or not safely: A folder of its own.

**The fact given:** Claude Code and Codex read a plugin's `.claude-plugin/plugin.json`, `.mcp.json` and `hooks/hooks.json`; Codex 0.154's default hooks path is `hooks/hooks.json`, and Baesian's manifest names no other. Antigravity's own docs say a folder with a `plugin.json` at its root is a native plugin, read from its root `hooks.json` and `mcp_config.json` and never from `hooks/hooks.json`. Antigravity's hooks get camelCase input and answer in JSON of their own, so they need their own entry script whichever folder they're in.

**Comment:** "I think it will be easier to manage in the future if each plugin has distinct files."

**The agent's case:** It's how Codex was added (B-x9z32, which rejected a separate Codex plugin): one folder to install, one skill and one version to keep in step, and the hooks' logic shared by plain imports within the folder, so linking it or copying it both work. Antigravity's files have names the other two never read.

**Wrong if:** a harness starts reading another's files: Claude Code or Codex reading a root `hooks.json`, or Antigravity reading `hooks/hooks.json`. **To check:** test/plugin.test.ts pins each harness's files; after an update, each harness's plugin listing shows only its own hooks.

Answered by GusEllerm on 2026-11-30, through Baesian (card B-p4mgw, revision 1). Filed by claude-code on v1/next, in the deck “Baesian in Google Antigravity”.

The record is in `.baesian/cards/B-p4mgw/`. To change this decision, answer the card again or file one that supersedes it: editing this note changes nothing.

## Background

Background. A handoff spec, written in another project, asked for a global Antigravity plugin at
`~/.gemini/config/plugins/baesian/`, "sourced from the baesian repo alongside `plugins/baesian/`", exposing
`baesian mcp`, the skill, and Antigravity's lifecycle hooks: `SessionStart`, `PreInvocation`, `PreToolUse` on
`ask_question`, and `Stop`.

What was checked here: Antigravity 2.35.1's own customization docs (`agy-customizations`), the transcript format
and tool names of a real Antigravity conversation, the variables Antigravity sets on the commands it runs
(`ANTIGRAVITY_AGENT`, `ANTIGRAVITY_CONVERSATION_ID`), the PATH its language server gives hooks and MCP servers
(the login shell's, with nvm's `node` and `baesian` on it), and the hooks path in Codex 0.154's binary.
