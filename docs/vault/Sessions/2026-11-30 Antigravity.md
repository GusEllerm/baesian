---
type: session
status: active
livedocs: snapshot
summary: "2026-11-30, on v1/next: a global Google Antigravity plugin, asked for through a handoff spec. The spec checked against Antigravity 2.35.1 and held. Three cards, all hard and all answered by the user: a folder of its own (B-p4mgw, against the agent's pick), installed by the CLI (B-es6k1), as `baesian plugin antigravity` (B-1zwe0). Built, tested, and installed on the user's machine."
created: 2026-11-30
tags: [baesian, session]
---

# 2026-11-30: Antigravity

On `v1/next`, after [[2026-11-14 The Privacy Policy for Members]], whose release, 1.1.0, is out. The user, from an Antigravity conversation in another project, asked for "a reusable global Google Antigravity plugin for Baesian, installed or symlinked to `~/.gemini/config/plugins/baesian/`", following a handoff spec written there, and a report with any open cards.

## Checked

The spec's claims, against Antigravity's own docs (its `agy-customizations` skill), the app (2.35.1), and one real conversation's files: all held, and what they found is in [[Antigravity Plugin]]. Its one hedge, a launcher for PATH, isn't needed: the language server has the login shell's PATH. Two facts it lacked: `ask_question`'s options are labelled by `text`, and the transcript keeps a long reply's end.

## Cards

- **B-p4mgw, "Where Baesian's Antigravity plugin lives"** (`adapters/antigravity-plugin`): the agent's pick, the same folder as Claude Code's and Codex's, as B-x9z32 did for Codex; filed provisional, raised to hard by the repo's preferences ("Product behaviour: never without me").
- **B-es6k1, "How people install Baesian's Antigravity plugin"** (`adapters/antigravity-install`): the agent's pick, from the CLI, against a marketplace of Baesian's own; filed blocking, raised to hard because it publishes.

Both are in deck `antigravity`. A wait of 100 seconds found the reviewer away, so the plugin's files, the hook script, the skill's lines and the link in `~/.gemini/config/plugins/` wait for the answers.

## Built

- The CLI recognises Antigravity: `harnessName()`, `harnessSession()`, `modelSessions()`, `clientAgentName()`, and `HARNESS_VARS` for plain output.
- The hooks' helpers read Antigravity's input: `sessionOf()`, `modelOf()`, `questionsOf()`, and `lastReplyIn()`, checked on the real transcript too.
- [[Antigravity Plugin]], with what was checked and the parked plan; [[File Formats]] updated; the [[Decision Log]]'s agent decision.

## Tests

- **Unit:** 1,066 passing, 2 skipped (11 new); the typecheck.

## The answers, and the plugin

The user answered both cards the same morning: B-es6k1 **"From the command line"** (the pick), and B-p4mgw **"A folder of its own"**, against the pick: "I think it will be easier to manage in the future if each plugin has distinct files." No reply: the agent held no fact the user lacked. The command's name went on a card of its own, as B-es6k1 said, **B-1zwe0**, raised to hard by the repo's preferences, and answered within minutes: **`baesian plugin antigravity`**, the pick.

- **`plugins/antigravity/`:** its manifest, `mcp_config.json`, `hooks.json`, one hook script for every event over the shared hook code, and its own copy of the skill ([[Antigravity Plugin]]).
- **The shared hook code opened up:** `versionNote()` takes the update instructions, and the question tool's and end-of-turn reminder's logic are functions of their own (`sendBack()`, `stillOpen()`, `reminderText()`), which Claude Code's hooks call unchanged.
- **The bundle and the command:** `npm run build` bundles the plugin into `dist/plugins/antigravity/`, which the package carries; `baesian plugin antigravity` copies it to `~/.gemini/config/plugins/baesian`.
- **Docs:** the README and the setup guide say how Antigravity gets the plugin, and how it's updated.
- **Installed** on the user's machine, by the command from this clone's build; Antigravity found it without a restart. Each hook was run as Antigravity runs it, from the installed copy with the `baesian` on PATH, in a scratch repo.

Tests: **unit**, 1,093 passing, 2 skipped (27 new for Antigravity); the typecheck; the build.

## Not done

- **A real conversation in Antigravity:** the plugin in Customizations, the folder its MCP server starts in, and a verdict arriving at a stop.
- **`npm install -g baesian`** on the user's machine: the `baesian` on PATH is 1.0.2, so the plugin's first words in a Baesian repo ask for 1.1.0; `baesian plugin` comes with the next release.

## Next

- Check it in a real Antigravity conversation; then release it with the next release, whose notes say to run `baesian plugin antigravity`.
