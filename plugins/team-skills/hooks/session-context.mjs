#!/usr/bin/env node
/**
 * Claude Code SessionStart hook.
 *
 * Checks whether the project's context file (AGENTS.md, else CLAUDE.md) has
 * drifted from the repository and,
 * if so, injects a short notice so the session starts by refreshing context
 * instead of working from stale facts. Every session in a git repository also
 * gets the one-paragraph workflow nudge (`workflow-nudge.mjs`). This runs on
 * every session, so it must be fast and quiet.
 *
 * Noticing is all this does. Insisting happens at push time, in
 * `guard-git.mjs`: a notice at the start of a session is read once and then
 * outlived by the work that makes it wrong.
 *
 * A newer-version notice (`update-check.mjs`) applies in every directory; the
 * rest only inside a git repository. Rules live in `context-freshness.mjs`; repository reads in `repo-facts.mjs`;
 * this file is the hook contract and nothing else.
 */

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { assessContextFreshness, renderNotice } from "./context-freshness.mjs";
import { repositoryFacts } from "./repo-facts.mjs";
import { FETCH_TIMEOUT_MS, LATEST_URL, checkForUpdate } from "./update-check.mjs";
import { withBackgroundRule, withWorkflowNudge } from "./workflow-nudge.mjs";

const emit = (context, userMessage) => {
  if (context || userMessage) {
    const out = {};
    if (context) {
      out.hookSpecificOutput = { hookEventName: "SessionStart", additionalContext: context };
    }
    if (userMessage) out.systemMessage = userMessage;
    process.stdout.write(JSON.stringify(out));
  }
  process.exit(0);
};

// The version this hook belongs to, read from the plugin it ships in.
const installedVersion = () => {
  try {
    const manifest = join(dirname(fileURLToPath(import.meta.url)), "../.claude-plugin/plugin.json");
    return JSON.parse(readFileSync(manifest, "utf8")).version;
  } catch {
    return null;
  }
};

const CACHE_FILE = join(tmpdir(), "team-skills", "update-check.json");

const updateNotice = () =>
  checkForUpdate({
    installed: installedVersion(),
    env: process.env,
    now: Date.now(),
    fetchLatest: async () => {
      const url = process.env.TEAM_UPDATE_CHECK_URL || LATEST_URL;
      const res = await fetch(url, { signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });
      if (!res.ok) throw new Error(`status ${res.status}`);
      return (await res.json()).version;
    },
    readCache: () => {
      try {
        return JSON.parse(readFileSync(CACHE_FILE, "utf8"));
      } catch {
        return null;
      }
    },
    writeCache: (entry) => {
      mkdirSync(dirname(CACHE_FILE), { recursive: true });
      writeFileSync(CACHE_FILE, JSON.stringify(entry));
    },
  });

let cwd = process.cwd();
try {
  const payload = JSON.parse(readFileSync(0, "utf8"));
  if (payload?.cwd) cwd = payload.cwd;
} catch {
  // no/!parseable payload — fall back to cwd
}

const notice = await updateNotice();
const facts = repositoryFacts(cwd);

// Context freshness and the workflow nudge only mean something inside a git
// repository; the update notice applies everywhere.
const context = facts
  ? withWorkflowNudge(renderNotice(assessContextFreshness(facts)))
  : null;

emit(
  withBackgroundRule([context, notice?.modelContext].filter(Boolean).join("\n\n") || null),
  notice?.userMessage
);
