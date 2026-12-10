/**
 * End-to-end checks of the SessionStart hook against real git repositories:
 * stdin payload in, SessionStart JSON (or silence) out.
 */
import { test, describe, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { spawnSync, execFileSync } from "node:child_process";
import { createServer } from "node:http";
import { spawn } from "node:child_process";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const HOOK = resolve(
  dirname(fileURLToPath(import.meta.url)),
  "../plugins/team-skills/hooks/session-context.mjs"
);

let repo;
const git = (...args) => execFileSync("git", args, { cwd: repo, encoding: "utf8" }).trim();

const commit = (message, files = {}) => {
  for (const [path, contents] of Object.entries(files)) {
    writeFileSync(join(repo, path), contents);
  }
  git("add", "-A");
  git("-c", "core.hooksPath=/dev/null", "commit", "--quiet", "--allow-empty", "-m", message);
  return git("rev-parse", "HEAD");
};

const run = (cwd = repo) => {
  const r = spawnSync(process.execPath, [HOOK], {
    input: JSON.stringify({ hook_event_name: "SessionStart", source: "startup", cwd }),
    encoding: "utf8",
    // These tests are about context, never the network.
    env: { ...process.env, TEAM_SKIP_UPDATE_CHECK: "1" },
  });
  return {
    status: r.status,
    context: r.stdout.trim() ? JSON.parse(r.stdout).hookSpecificOutput.additionalContext : null,
  };
};

const managed = (sha) =>
  `# Project\n\n<!-- claude-context: sha=${sha} generated=${new Date()
    .toISOString()
    .slice(0, 10)} -->\n\n## What this is\nA test fixture.\n`;

beforeEach(() => {
  repo = mkdtempSync(join(tmpdir(), "session-ctx-"));
  git("init", "--quiet");
  git("config", "user.name", "Paras");
  git("config", "user.email", "paras@example.com");
});
afterEach(() => {
  rmSync(repo, { recursive: true, force: true });
});

describe("SessionStart context hook", () => {
  test("carries only the workflow nudge when the context is fresh", () => {
    const sha = commit("chore: init", { "README.md": "# hi\n" });
    commit("docs: claude context", { "CLAUDE.md": managed(sha) });
    const r = run();
    assert.equal(r.status, 0);
    assert.match(r.context, /\broute\b/);
    assert.match(r.context, /\bwork\b/);
    assert.doesNotMatch(r.context, /stale|missing|unmanaged/);
  });

  test("adds the nudge to a freshness notice rather than replacing it", () => {
    const r = run();
    assert.match(r.context, /missing/);
    assert.match(r.context, /\broute\b/);
  });

  test("the nudge scopes itself to task requests, not questions", () => {
    commit("chore: init", { "README.md": "# hi\n" });
    assert.match(run().context, /question/i);
  });

  test("tells the main thread to delegate work to background subagents", () => {
    commit("chore: init", { "README.md": "# hi\n" });
    const ctx = run().context;
    assert.match(ctx, /background subagent/i);
    assert.match(ctx, /available to chat/i);
  });

  test("carries the background rule outside a git repository too", () => {
    const plain = mkdtempSync(join(tmpdir(), "session-plain-"));
    try {
      assert.match(run(plain).context, /background subagent/i);
    } finally {
      rmSync(plain, { recursive: true, force: true });
    }
  });

  test("nudges when CLAUDE.md is absent", () => {
    commit("chore: init", { "README.md": "# hi\n" });
    const r = run();
    assert.equal(r.status, 0);
    assert.match(r.context, /missing/);
    assert.match(r.context, /project-context/);
  });

  test("nudges when CLAUDE.md carries no fingerprint", () => {
    commit("chore: init", { "CLAUDE.md": "# Project\n\nhand written\n" });
    assert.match(run().context, /unmanaged/);
  });

  test("nudges after a structural change", () => {
    const sha = commit("chore: init", { "README.md": "# hi\n" });
    commit("docs: claude context", { "CLAUDE.md": managed(sha) });
    commit("chore: add deps", { "package.json": '{"name":"x"}\n' });
    assert.match(run().context, /stale/);
    assert.match(run().context, /package\.json/);
  });

  test("nudges when the recorded commit is not in the repository", () => {
    commit("chore: init", { "README.md": "# hi\n" });
    commit("docs: claude context", {
      "CLAUDE.md": managed("0123456789abcdef0123456789abcdef01234567"),
    });
    assert.match(run().context, /not in this repository/);
  });

  test("adds no repository notices outside a git repository", () => {
    const plain = mkdtempSync(join(tmpdir(), "not-a-repo-"));
    try {
      const r = run(plain);
      assert.equal(r.status, 0);
      assert.doesNotMatch(r.context, /Team workflow|stale|missing|unmanaged/);
    } finally {
      rmSync(plain, { recursive: true, force: true });
    }
  });

  test("never fails the session", () => {
    const r = spawnSync(process.execPath, [HOOK], { input: "not json", encoding: "utf8" });
    assert.equal(r.status, 0);
  });
});

describe("SessionStart context hook: AGENTS.md is canonical", () => {
  test("is quiet when a migrated repo's AGENTS.md is fresh and CLAUDE.md just imports it", () => {
    const sha = commit("chore: init", { "README.md": "# hi\n" });
    commit("docs: context", { "AGENTS.md": managed(sha), "CLAUDE.md": "@AGENTS.md\n" });
    const r = run();
    assert.equal(r.status, 0);
    assert.doesNotMatch(r.context, /stale|missing|unmanaged/);
  });

  test("names AGENTS.md when a migrated repo's context has drifted", () => {
    const sha = commit("chore: init", { "README.md": "# hi\n" });
    commit("docs: context", { "AGENTS.md": managed(sha), "CLAUDE.md": "@AGENTS.md\n" });
    commit("build: add manifest", { "package.json": "{}\n" });
    const r = run();
    assert.match(r.context, /AGENTS\.md is stale/);
    assert.match(r.context, /package\.json/);
  });

  test("an old CLAUDE.md fingerprint does not make a fresh AGENTS.md look stale", () => {
    const old = commit("chore: init", { "README.md": "# hi\n" });
    commit("build: add manifest", { "package.json": "{}\n" });
    const sha = commit("docs: context", {
      "AGENTS.md": managed(old),
      "CLAUDE.md": managed("0123456789abcdef0123456789abcdef01234567"),
    });
    commit("docs: refresh", { "AGENTS.md": managed(sha) });
    assert.doesNotMatch(run().context, /stale|missing|unmanaged/);
  });

  test("falls back to a managed CLAUDE.md in a repo that has not migrated", () => {
    const sha = commit("chore: init", { "README.md": "# hi\n" });
    commit("docs: claude context", { "CLAUDE.md": managed(sha) });
    commit("build: add manifest", { "package.json": "{}\n" });
    assert.match(run().context, /CLAUDE\.md is stale/);
  });

  test("uses the managed CLAUDE.md when AGENTS.md is hand-written", () => {
    const sha = commit("chore: init", { "README.md": "# hi\n" });
    commit("docs: context", { "AGENTS.md": "# hand written\n", "CLAUDE.md": managed(sha) });
    assert.doesNotMatch(run().context, /unmanaged|missing/);
  });

  test("asks for AGENTS.md when neither file exists", () => {
    commit("chore: init", { "README.md": "# hi\n" });
    const r = run();
    assert.match(r.context, /AGENTS\.md is missing/);
    assert.match(r.context, /generate AGENTS\.md/);
  });
});

describe("update notice, end to end", () => {
  let server;
  let tmp;
  const serve = (version) =>
    new Promise((ok) => {
      server = createServer((req, res) => {
        res.setHeader("content-type", "application/json");
        res.end(JSON.stringify({ version }));
      }).listen(0, "127.0.0.1", () => ok(`http://127.0.0.1:${server.address().port}/plugin.json`));
    });
  const runAsync = (url, env = {}) =>
    new Promise((ok) => {
      const child = spawn(process.execPath, [HOOK], {
        env: { ...process.env, TEAM_UPDATE_CHECK_URL: url, TMPDIR: tmp, TEAM_SKIP_UPDATE_CHECK: "", ...env },
      });
      let out = "";
      child.stdout.on("data", (d) => (out += d));
      child.stdin.end(JSON.stringify({ hook_event_name: "SessionStart", source: "startup", cwd: tmp }));
      child.on("close", (code) => ok({ code, out: out.trim() ? JSON.parse(out) : null }));
    });

  beforeEach(() => {
    tmp = mkdtempSync(join(tmpdir(), "update-notice-"));
  });
  afterEach(() => {
    server?.close();
    rmSync(tmp, { recursive: true, force: true });
  });

  test("shows the user a message and tells the model, even outside a git repository", async () => {
    const r = await runAsync(await serve("99.0.0"));
    assert.equal(r.code, 0);
    assert.match(r.out.systemMessage, /99\.0\.0 is available/);
    assert.match(r.out.hookSpecificOutput.additionalContext, /99\.0\.0/);
  });

  test("stays silent when already up to date", async () => {
    const r = await runAsync(await serve("0.0.1"));
    assert.equal(r.code, 0);
    assert.doesNotMatch(r.out?.hookSpecificOutput?.additionalContext ?? "", /newer|update/i);
    assert.equal(r.out?.systemMessage, undefined);
  });

  test("starts normally when the server is unreachable", async () => {
    const r = await runAsync("http://127.0.0.1:1/plugin.json");
    assert.equal(r.code, 0);
    assert.doesNotMatch(r.out?.hookSpecificOutput?.additionalContext ?? "", /newer|update/i);
    assert.equal(r.out?.systemMessage, undefined);
  });

  test("makes no request when opted out", async () => {
    const r = await runAsync(await serve("99.0.0"), { TEAM_SKIP_UPDATE_CHECK: "1" });
    assert.doesNotMatch(r.out?.hookSpecificOutput?.additionalContext ?? "", /newer|update/i);
    assert.equal(r.out?.systemMessage, undefined);
  });
});
