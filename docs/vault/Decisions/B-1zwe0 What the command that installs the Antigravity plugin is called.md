---
type: decision
format: 1
status: active
authority: log
livedocs: snapshot
summary: "What the command that installs the Antigravity plugin is called: `baesian plugin antigravity` (B-1zwe0)."
created: 2026-11-30
updated: 2026-11-30
tags:
  - baesian
  - decision
aliases:
  - B-1zwe0
card: B-1zwe0
revision: 1
title: What the command that installs the Antigravity plugin is called
question: What should the command that puts Baesian's Antigravity plugin in place be called?
answer: "`baesian plugin antigravity`"
response: accept
not_chosen:
  - "`baesian antigravity`"
answered: 2026-11-30T16:23:40.095Z
answered_by: GusEllerm
topic: adapters/antigravity-install/command
deck: antigravity
level: hard
reverse: moderate
touches:
  - public-api
  - user-facing
filed: 2026-11-30T16:23:22.873Z
filed_by: claude-code
branch: v1/next
depends_on:
  - "[[B-es6k1 How people install Baesian's Antigravity plugin|B-es6k1]]"
  - "[[B-p4mgw Where Baesian's Antigravity plugin lives|B-p4mgw]]"
---

# What the command that installs the Antigravity plugin is called

What should the command that puts Baesian's Antigravity plugin in place be called?

**Decided:** `baesian plugin antigravity`, the agent's pick. Then `baesian plugin antigravity` installs or updates it, and `baesian plugin` alone says which harnesses it installs for (Antigravity) and how Claude Code and Codex get theirs; another harness's plugin, if one comes, is `baesian plugin <harness>`.

**Not chosen:** `baesian antigravity`. Then `baesian antigravity` installs or updates it: a top-level command named for the harness, as `baesian ci` is named for CI. Another harness, if one comes, gets a command of its own.

**It turned on:** Will Baesian's command line install plugins for harnesses other than Antigravity? It may: `baesian plugin antigravity`. It won't: `baesian antigravity`.

**The fact given:** Claude Code and Codex install Baesian's plugin from its repo, as a marketplace of their own; only Antigravity's is put in place by the command line (B-es6k1). From 1.0, a released command keeps its name and flags in every 1.x release. The top-level commands include `init`, `login`, `file`, `wait`, `inbox`, `list`, `ci`, `serve` and `mcp`.

**The agent's case:** It names what it installs, a plugin, and leaves room for a harness that has no marketplace Baesian can use, without another top-level command; `baesian plugin` alone can point Claude Code and Codex users to their own install.

**Wrong if:** no other harness ever needs its plugin installed by Baesian, so the extra word only costs typing.

Answered by GusEllerm on 2026-11-30, through Baesian (card B-1zwe0, revision 1). Filed by claude-code on v1/next, in the deck “Baesian in Google Antigravity”.

The record is in `.baesian/cards/B-1zwe0/`. To change this decision, answer the card again or file one that supersedes it: editing this note changes nothing.

## Background

Background. B-es6k1 decided that the npm package carries the plugin and one command of the CLI's puts it at
`~/.gemini/config/plugins/baesian`, run again after an update; B-p4mgw that it's a folder of its own,
`plugins/antigravity/`, bundled with the shared hook code for a copy. Either name does the same: it copies the
bundled folder into place, replacing a copy it put there before, and leaves a link (a clone linked by hand) as it is.
