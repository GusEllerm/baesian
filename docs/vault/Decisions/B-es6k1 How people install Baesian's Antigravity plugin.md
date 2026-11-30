---
type: decision
format: 1
status: active
authority: log
livedocs: snapshot
summary: "How people install Baesian's Antigravity plugin: From the command line (B-es6k1)."
created: 2026-11-30
updated: 2026-11-30
tags:
  - baesian
  - decision
aliases:
  - B-es6k1
card: B-es6k1
revision: 1
title: How people install Baesian's Antigravity plugin
question: Should people get Baesian's Antigravity plugin from the command line they install with npm, or from a marketplace of Baesian's own that they add to Antigravity?
answer: From the command line
response: accept
not_chosen:
  - From Baesian's own marketplace
answered: 2026-11-30T16:04:38.752Z
answered_by: GusEllerm
topic: adapters/antigravity-install
deck: antigravity
level: hard
reverse: moderate
touches:
  - user-facing
  - public-api
  - publishes
filed: 2026-11-30T15:50:50.178Z
filed_by: claude-code
branch: v1/next
depends_on:
  - "[[B-x9z32 How Codex users get Baesian's hooks|B-x9z32]]"
---

# How people install Baesian's Antigravity plugin

Should people get Baesian's Antigravity plugin from the command line they install with npm, or from a marketplace of Baesian's own that they add to Antigravity?

**Decided:** From the command line, the agent's pick. Then the npm package carries the plugin's folder, and one command of the CLI's puts it at `~/.gemini/config/plugins/baesian`; after `npm install -g baesian`, running it again updates the plugin, so the plugin is always the CLI's release. Its name goes on a card of its own when it's built.

**Not chosen:** From Baesian's own marketplace. Then each release attaches a zip of the plugin's folder to its GitHub Release, and a marketplace file in the repo names it with its sha256; a person adds Baesian's marketplace to Antigravity once, then installs and updates the plugin from Antigravity's plugin list, as they do Google's.

**It turned on:** Should the plugin be updated with the command line, by one command, or from Antigravity's plugin list? (a preference) With the command line: From the command line. From Antigravity's plugin list: From Baesian's own marketplace.

**The fact given:** Antigravity finds plugins in `~/.gemini/config/plugins/`. Its marketplaces are lists of zip archives, each with a sha256; it has a setting for which marketplaces it reads (Google's official and partner lists by default). The plugin's hooks and MCP tools run the `baesian` on PATH, and at each session's start they tell the agent when that isn't the plugin's release, so the person can update one or the other (B-pw9ak). Claude Code and Codex users install the plugin from Baesian's repo, as a marketplace of their harness's.

**The agent's case:** One install story, `npm install -g baesian` then one command, and a plugin that can't fall behind the CLI it runs. It needs no new release asset and no change to the deploy workflow, and it can be tested here end to end.

**Wrong if:** people use Antigravity without npm's `baesian` on PATH, or Antigravity starts checking plugins installed outside its marketplaces. **To check:** the setup guide's install steps, run on a machine with nothing installed.

Answered by GusEllerm on 2026-11-30, through Baesian (card B-es6k1, revision 1). Filed by claude-code on v1/next, in the deck “Baesian in Google Antigravity”.

The record is in `.baesian/cards/B-es6k1/`. To change this decision, answer the card again or file one that supersedes it: editing this note changes nothing.

## Background

Background. Until this is answered, the plugin is linked by hand from a clone, which is how it's installed on the
user's machine for now: `~/.gemini/config/plugins/baesian` points at `plugins/baesian/` in the Baesian checkout.
Nothing is published and no installer is built until the answer is in.
