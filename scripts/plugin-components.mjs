/**
 * Validation for the plugin parts beyond `SKILL.md` bodies: optional skill
 * frontmatter, shipped subagents, eval suites, and hook event names.
 *
 * Claude Code silently ignores a frontmatter key or hook event it does not
 * know, so a typo (`disable-model-invokation`, `PostToolUs`) turns a guard off
 * with no error anywhere. These checks make the typo a CI failure instead.
 * Every function takes `err(msg)` and reports; none throws.
 */

import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

/** Flat `key: value` frontmatter, enough for the fields we validate. */
export function parseFlatFrontmatter(raw) {
  const m = raw.match(/^---\r?\n([\s\S]*?)\r?\n---/);
  if (!m) return null;
  const fields = {};
  for (const line of m[1].split(/\r?\n/)) {
    const kv = line.match(/^([A-Za-z_][\w-]*):\s*(.*)$/);
    if (kv) fields[kv[1]] = kv[2].trim().replace(/^(["'])(.*)\1$/, "$2");
  }
  return fields;
}

/**
 * The mistakes that make Claude Code drop ALL of a file's frontmatter without an
 * error: an unquoted value containing `: ` (a second mapping) or a `#` inside an
 * unquoted `[...]` (a comment that cuts the list short). This repo has no YAML
 * parser, so it flags those two shapes; `claude plugin validate` is the full check.
 */
export function validateFrontmatterYaml(label, raw, err) {
  const m = raw.match(/^---\r?\n([\s\S]*?)\r?\n---/);
  if (!m) return;
  for (const line of m[1].split(/\r?\n/)) {
    const kv = line.match(/^[A-Za-z_][\w-]*:\s+(.*)$/);
    if (!kv) continue;
    const value = kv[1].trim();
    if (!value || /^["'|>]/.test(value)) continue;
    if (value.includes(": ")) err(`${label}: frontmatter value contains ": " unquoted - wrap it in double quotes or the whole frontmatter is dropped`);
    else if (/^[[{]/.test(value) && value.includes("#")) err(`${label}: "#" inside an unquoted [...] value starts a YAML comment - wrap the value in double quotes`);
  }
}

// --- skills ------------------------------------------------------------------

/** Every frontmatter key Claude Code (and the open Agent Skills spec) reads. */
export const SKILL_KEYS = new Set([
  "name", "description", "when_to_use", "argument-hint", "arguments",
  "disable-model-invocation", "user-invocable", "allowed-tools", "disallowed-tools",
  "model", "effort", "context", "agent", "background", "hooks", "paths", "shell",
  "metadata", "license", "compatibility",
]);
const BOOLEAN_KEYS = ["disable-model-invocation", "user-invocable", "background"];
const EFFORTS = new Set(["low", "medium", "high", "xhigh", "max"]);

export function validateSkillFrontmatter(label, fm, err) {
  for (const key of Object.keys(fm)) {
    if (!SKILL_KEYS.has(key)) err(`${label}: unknown frontmatter key \`${key}\` (typo? it would be ignored silently)`);
  }
  for (const key of BOOLEAN_KEYS) {
    if (key in fm && !/^(true|false)$/.test(fm[key])) err(`${label}: \`${key}\` must be true or false`);
  }
  if ("context" in fm && fm.context !== "fork") err(`${label}: \`context\` must be \`fork\``);
  if ("agent" in fm && fm.context !== "fork") err(`${label}: \`agent\` only applies with \`context: fork\``);
  if ("effort" in fm && !EFFORTS.has(fm.effort)) err(`${label}: \`effort\` must be one of ${[...EFFORTS].join(", ")}`);
}

// --- agents ------------------------------------------------------------------

const AGENT_KEYS = new Set([
  "name", "description", "tools", "disallowedTools", "model", "maxTurns", "skills",
  "memory", "background", "effort", "isolation", "color",
]);
// Claude Code ignores these in plugin-shipped agents, for security.
const PLUGIN_IGNORED_AGENT_KEYS = ["hooks", "mcpServers", "permissionMode", "initialPrompt"];
const MODELS = /^(inherit|sonnet|opus|haiku|fable|claude-[a-z0-9.-]+)$/;

export function validateAgents(pluginDir, label, err) {
  const dir = join(pluginDir, "agents");
  if (!existsSync(dir)) return [];
  const names = [];
  for (const file of readdirSync(dir)) {
    if (!file.endsWith(".md")) continue;
    const aLabel = `${label}/agents/${file}`;
    const rawAgent = readFileSync(join(dir, file), "utf8");
    validateFrontmatterYaml(aLabel, rawAgent, err);
    const fm = parseFlatFrontmatter(rawAgent);
    if (!fm) {
      err(`${aLabel}: missing YAML frontmatter block`);
      continue;
    }
    const stem = file.replace(/\.md$/, "");
    if (!fm.name) err(`${aLabel}: frontmatter missing \`name\``);
    else if (fm.name !== stem) err(`${aLabel}: \`name\` \`${fm.name}\` != filename \`${stem}\``);
    else if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(fm.name)) err(`${aLabel}: \`name\` must be lowercase kebab-case`);
    else names.push(fm.name);
    if (!fm.description || fm.description.length < 40) err(`${aLabel}: \`description\` missing or too short to route on (<40 chars)`);
    if (fm.model && !MODELS.test(fm.model)) err(`${aLabel}: unknown \`model\` \`${fm.model}\``);
    for (const key of PLUGIN_IGNORED_AGENT_KEYS) {
      if (key in fm) err(`${aLabel}: \`${key}\` is ignored for plugin-shipped agents - remove it`);
    }
    for (const key of Object.keys(fm)) {
      if (!AGENT_KEYS.has(key) && !PLUGIN_IGNORED_AGENT_KEYS.includes(key)) err(`${aLabel}: unknown frontmatter key \`${key}\``);
    }
  }
  return names;
}

// --- evals -------------------------------------------------------------------

const CASE_KEYS = new Set([
  "name", "tags", "plugins", "runs", "model", "max_turns", "timeout_seconds",
  "allowed_tools", "disallowed_tools", "append_system_prompt", "env",
]);
const GRADER_TYPES = new Set(["regex", "tool_used", "tool_order", "file_exists", "llm", "baseline"]);

/**
 * Each case needs a prompt and a grader of a known type. A `tool_used: Skill`
 * grader must be able to match a skill that exists, or a rename leaves an eval
 * that can never pass (unless it asserts `max: 0`, a negative case).
 */
export function validateEvals(pluginDir, label, skillNames, err) {
  const dir = join(pluginDir, "evals");
  if (!existsSync(dir)) return;
  for (const entry of readdirSync(dir)) {
    const caseDir = join(dir, entry);
    if (!statSync(caseDir).isDirectory() || entry === "results" || entry === "mocks") continue;
    const cLabel = `${label}/evals/${entry}`;
    const prompt = join(caseDir, "prompt.md");
    if (!existsSync(prompt) && !existsSync(join(caseDir, "case.yaml"))) {
      err(`${cLabel}: a case needs prompt.md or case.yaml`);
      continue;
    }
    if (existsSync(prompt)) {
      const fm = parseFlatFrontmatter(readFileSync(prompt, "utf8")) ?? {};
      for (const key of Object.keys(fm)) {
        if (!CASE_KEYS.has(key)) err(`${cLabel}/prompt.md: unknown case key \`${key}\` (unknown keys are errors in the eval runner)`);
      }
    }
    const gradersDir = join(caseDir, "graders");
    const graders = existsSync(gradersDir) ? readdirSync(gradersDir).filter((f) => f.endsWith(".md")) : [];
    if (!graders.length && !existsSync(join(caseDir, "case.yaml"))) err(`${cLabel}: needs at least one grader in graders/`);
    for (const file of graders) {
      const gLabel = `${cLabel}/graders/${file}`;
      const fm = parseFlatFrontmatter(readFileSync(join(gradersDir, file), "utf8")) ?? {};
      if (!GRADER_TYPES.has(fm.type)) {
        err(`${gLabel}: \`type\` must be one of ${[...GRADER_TYPES].join(", ")}`);
        continue;
      }
      if (fm.type === "tool_used" && fm.tool === "Skill" && fm.input_match && fm.max !== "0") {
        let re;
        try {
          re = new RegExp(fm.input_match);
        } catch {
          err(`${gLabel}: \`input_match\` is not a valid regular expression`);
          continue;
        }
        if (![...skillNames].some((n) => re.test(n))) {
          err(`${gLabel}: \`input_match\` matches no skill in this plugin - was one renamed or removed?`);
        }
      }
    }
  }
}

// --- hooks -------------------------------------------------------------------

export const HOOK_EVENTS = new Set([
  "SessionStart", "Setup", "UserPromptSubmit", "UserPromptExpansion", "PreSkillShellCommand",
  "PreToolUse", "PermissionRequest", "PermissionDenied", "PostToolUse", "PostToolUseFailure",
  "PostToolBatch", "Notification", "MessageDisplay", "SubagentStart", "SubagentStop",
  "TaskCreated", "TaskCompleted", "Stop", "StopFailure", "Interrupt", "TeammateIdle",
  "InstructionsLoaded", "ConfigChange", "CwdChanged", "DirectoryAdded", "FileChanged",
  "WorktreeCreate", "WorktreeRemove", "PreCompact", "PostCompact", "PreModelSwitch",
  "PostModelSwitch", "Elicitation", "ElicitationResult", "SessionEnd",
]);

/** Event names in a Claude `hooks.json` must be real ones; an unknown one never fires. */
export function validateHookEvents(hooks, label, err) {
  for (const event of Object.keys(hooks?.hooks ?? {})) {
    if (!HOOK_EVENTS.has(event)) err(`${label}: unknown hook event \`${event}\` - it would never fire`);
  }
}
