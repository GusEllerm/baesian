---
type: session
status: active
livedocs: snapshot
summary: "2026-11-30, on v1/next: a global Google Antigravity plugin, asked for through a handoff spec. The spec checked against Antigravity 2.35.1 and held; two cards filed, both raised to hard (B-p4mgw where the plugin lives, B-es6k1 how people install it), so the plugin is parked. Built what both answers need: the CLI recognises Antigravity, and the hooks' helpers read its input."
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

## Not done

- The plugin, until B-p4mgw and B-es6k1 are answered; then the live check in Antigravity.
- The `baesian` on the user's PATH is 1.0.2: `npm install -g baesian` brings 1.1.0, which the plugin's version check would otherwise ask for.

## Next

- Answer B-p4mgw and B-es6k1; then build the plugin as [[Antigravity Plugin]] sets out, link it, and check it live.
