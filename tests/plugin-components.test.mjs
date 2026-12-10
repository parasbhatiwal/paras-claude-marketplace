import { test, describe, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import {
  parseFlatFrontmatter,
  validateAgents,
  validateFrontmatterYaml,
  validateEvals,
  validateHookEvents,
  validateSkillFrontmatter,
} from "../scripts/plugin-components.mjs";

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const PLUGIN = join(REPO_ROOT, "plugins", "team-skills");

const collect = () => {
  const errors = [];
  return { errors, err: (m) => errors.push(m) };
};

let dir;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "components-test-"));
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

const write = (rel, text) => {
  mkdirSync(dirname(join(dir, rel)), { recursive: true });
  writeFileSync(join(dir, rel), text);
};

describe("parseFlatFrontmatter", () => {
  test("reads keys, strips quotes, returns null without a block", () => {
    assert.deepEqual(parseFlatFrontmatter('---\nname: a\ninput_match: "x|y"\n---\nbody'), { name: "a", input_match: "x|y" });
    assert.equal(parseFlatFrontmatter("no frontmatter"), null);
  });
});

describe("validateFrontmatterYaml", () => {
  const check = (fm) => {
    const { errors, err } = collect();
    validateFrontmatterYaml("f", `---\n${fm}\n---\nbody`, err);
    return errors;
  };
  test("flags an unquoted value with a colon-space (the review-changes bug)", () => {
    assert.match(check("description: Runs review (Claude Code: `/code-review`).")[0], /contains ": "/);
  });
  test("flags # inside an unquoted flow list (the verify command bug)", () => {
    assert.match(check("argument-hint: [issue #, PR #]")[0], /starts a YAML comment/);
  });
  test("accepts quoted values and plain values", () => {
    assert.deepEqual(check('description: "Runs review (Claude Code: x)."\nargument-hint: "[issue #]"\nname: a'), []);
    assert.deepEqual(check("description: plain text with a - dash\nargument-hint: [issue number]"), []);
  });
});

describe("validateSkillFrontmatter", () => {
  test("accepts the documented optional keys", () => {
    const { errors, err } = collect();
    validateSkillFrontmatter("s", { name: "s", description: "d", context: "fork", agent: "Explore", "argument-hint": "[x]", "disable-model-invocation": "true", effort: "high" }, err);
    assert.deepEqual(errors, []);
  });
  test("flags a misspelled key instead of ignoring it silently", () => {
    const { errors, err } = collect();
    validateSkillFrontmatter("s", { name: "s", "disable-model-invokation": "true" }, err);
    assert.match(errors[0], /unknown frontmatter key `disable-model-invokation`/);
  });
  test("flags non-boolean flags, a bad context and agent without fork", () => {
    const { errors, err } = collect();
    validateSkillFrontmatter("s", { "disable-model-invocation": "yes", context: "inline", agent: "x", effort: "huge" }, err);
    assert.equal(errors.length, 4);
  });
});

describe("validateAgents", () => {
  const agent = (extra = "") => `---\nname: reviewer\ndescription: Reviews a diff for correctness bugs and reports ranked findings.\n${extra}---\n\nBody.\n`;
  test("accepts a well-formed agent and returns its name", () => {
    write("agents/reviewer.md", agent("tools: Read, Grep\nmodel: haiku\n"));
    const { errors, err } = collect();
    assert.deepEqual(validateAgents(dir, "p", err), ["reviewer"]);
    assert.deepEqual(errors, []);
  });
  test("rejects fields Claude Code ignores for plugin agents, a name/file mismatch and a bad model", () => {
    write("agents/reviewer.md", agent("permissionMode: bypassPermissions\nmodel: gpt-4\n").replace("name: reviewer", "name: other"));
    const { errors, err } = collect();
    validateAgents(dir, "p", err);
    const text = errors.join("\n");
    assert.match(text, /!= filename/);
    assert.match(text, /permissionMode` is ignored for plugin-shipped agents/);
    assert.match(text, /unknown `model`/);
  });
  test("is silent when there is no agents directory", () => {
    const { errors, err } = collect();
    assert.deepEqual(validateAgents(dir, "p", err), []);
    assert.deepEqual(errors, []);
  });
});

describe("validateEvals", () => {
  const skills = new Set(["route", "work"]);
  const goodCase = (name, grader) => {
    write(`evals/${name}/prompt.md`, "---\nmax_turns: 5\n---\n\nDo the thing.\n");
    write(`evals/${name}/graders/g.md`, grader);
  };
  test("accepts a case whose Skill grader matches an existing skill", () => {
    goodCase("ok", '---\ntype: tool_used\ntool: Skill\ninput_match: "route|work"\nmin: 1\n---\n');
    const { errors, err } = collect();
    validateEvals(dir, "p", skills, err);
    assert.deepEqual(errors, []);
  });
  test("flags a grader that matches no skill (renamed or removed skill)", () => {
    goodCase("dead", '---\ntype: tool_used\ntool: Skill\ninput_match: "grillz"\nmin: 1\n---\n');
    const { errors, err } = collect();
    validateEvals(dir, "p", skills, err);
    assert.match(errors[0], /matches no skill/);
  });
  test("a negative case (max: 0) may match nothing", () => {
    goodCase("neg", '---\ntype: tool_used\ntool: Skill\ninput_match: "gone"\nmax: 0\n---\n');
    const { errors, err } = collect();
    validateEvals(dir, "p", skills, err);
    assert.deepEqual(errors, []);
  });
  test("flags an unknown case key, an unknown grader type and a case with no grader", () => {
    write("evals/a/prompt.md", "---\nmax_turn: 5\n---\n\nx\n");
    write("evals/a/graders/g.md", "---\ntype: vibes\n---\n");
    write("evals/b/prompt.md", "---\nmax_turns: 5\n---\n\nx\n");
    const { errors, err } = collect();
    validateEvals(dir, "p", skills, err);
    const text = errors.join("\n");
    assert.match(text, /unknown case key `max_turn`/);
    assert.match(text, /`type` must be one of/);
    assert.match(text, /needs at least one grader/);
  });
});

describe("validateHookEvents", () => {
  test("accepts real events and flags a typo that would never fire", () => {
    const { errors, err } = collect();
    validateHookEvents({ hooks: { PreToolUse: [], SessionStart: [] } }, "h", err);
    assert.deepEqual(errors, []);
    validateHookEvents({ hooks: { PostToolUs: [] } }, "h", err);
    assert.match(errors[0], /unknown hook event `PostToolUs`/);
  });
});

describe("the shipped plugin", () => {
  test("SessionStart re-injects the workflow rules after /clear and compaction, not only on startup", () => {
    const hooks = JSON.parse(readFileSync(join(PLUGIN, "hooks", "hooks.json"), "utf8"));
    const matcher = hooks.hooks.SessionStart.map((g) => g.matcher).join("|");
    for (const source of ["startup", "resume", "clear", "compact"]) {
      assert.match(matcher, new RegExp(`\\b${source}\\b`), `SessionStart must cover ${source}`);
    }
  });
  test("ships the reviewer, researcher and test-runner agents", () => {
    const { errors, err } = collect();
    const names = validateAgents(PLUGIN, "team-skills", err);
    assert.deepEqual(errors, []);
    for (const n of ["code-reviewer", "researcher", "test-runner"]) assert.ok(names.includes(n), `missing agent ${n}`);
  });
  test("has trigger evals, including a negative case", () => {
    const { errors, err } = collect();
    const skillNames = new Set(readdirNames(join(PLUGIN, "skills")));
    validateEvals(PLUGIN, "team-skills", skillNames, err);
    assert.deepEqual(errors, []);
    assert.ok(readdirNames(join(PLUGIN, "evals")).includes("question-stays-direct"));
  });
});

function readdirNames(p) {
  return readdirSync(p);
}
