#!/usr/bin/env node
/**
 * Validates the marketplace repo before anything ships to the team:
 *  - .claude-plugin/marketplace.json parses + required fields + plugin sources exist
 *  - marketplace plugin entries agree with the plugin's own plugin.json name
 *  - each plugin has a valid .claude-plugin/plugin.json (name, version, description)
 *  - every skills/<name>/SKILL.md has YAML frontmatter with `name` and a
 *    non-trivial `description`, and `name` matches its directory
 *  - skills that reference another skill reference one that EXISTS (a command
 *    Claude Code provides itself counts only inside a `(Claude Code: ...)` note)
 *  - skills, commands and references stay tool-neutral (see neutral-wording.mjs)
 *  - skills that reference a bundled file (`./x` or `../x`) reference one that EXISTS
 *  - hooks.json (if present) parses, names real events, and referenced scripts exist
 *  - optional skill frontmatter, shipped agents and eval suites are well formed
 *    (see plugin-components.mjs)
 *  - repo-level skills are linked into .agents/skills for Codex, and relative
 *    links in README, CONTRIBUTING and docs/ resolve (see repo-docs.mjs)
 *  - the copy-in Codex hook template (examples/codex) references existing files
 *    (see codex-template.mjs)
 *  - Codex and Cursor manifests (when present) are well formed and agree with
 *    the Claude plugin on name and version (see tool-manifests.mjs)
 *
 * `validate(root)` is exported for tests; running the file executes it against
 * the repo root and exits non-zero with a readable error list on any failure.
 */

import { readFileSync, existsSync, readdirSync, statSync } from "node:fs";
import { join, dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { validatePluginManifests, validateMarketplaces } from "./tool-manifests.mjs";
import { validateAgentSkillLinks, validateDocContextWording, validateDocLinks } from "./repo-docs.mjs";
import { validateCodexTemplate } from "./codex-template.mjs";
import {
  parseFlatFrontmatter,
  validateAgents,
  validateEvals,
  validateHookEvents,
  validateFrontmatterYaml,
  validateSkillFrontmatter,
} from "./plugin-components.mjs";
import {
  CLAUDE_PROVIDED_COMMANDS,
  inNote,
  noteSpans,
  onAttributionLine,
  validateNeutralWording,
} from "./neutral-wording.mjs";


const MIN_DESCRIPTION = 40;
// Claude Code truncates very long skill descriptions in the skill listing.
const MAX_DESCRIPTION = 1024;
const SKILL_NAME = /^[a-z0-9]+(-[a-z0-9]+)*$/;

/** Reads every `<dir>/<name>/SKILL.md`, reporting missing ones. */
function collectSkills(skillsDir, labelPrefix, err) {
  const skills = [];
  if (!existsSync(skillsDir)) return skills;
  for (const entry of readdirSync(skillsDir)) {
    const dir = join(skillsDir, entry);
    if (!statSync(dir).isDirectory()) continue;
    const skillPath = join(dir, "SKILL.md");
    const sLabel = `${labelPrefix}/${entry}`;
    if (!existsSync(skillPath)) {
      err(`${sLabel}: missing SKILL.md`);
      continue;
    }
    skills.push({ entry, dir, sLabel, raw: readFileSync(skillPath, "utf8") });
  }
  return skills;
}

/** Frontmatter, cross-referenced skills, and bundled file references. */
function validateSkills(skills, known, err, parseFrontmatter, realNames) {
  for (const { entry, dir, sLabel, raw } of skills) {
    const fm = parseFrontmatter(raw, sLabel);
    if (!fm.name) err(`${sLabel}: frontmatter missing \`name\``);
    else if (fm.name !== entry) {
      err(`${sLabel}: frontmatter name \`${fm.name}\` != directory \`${entry}\``);
    } else if (!SKILL_NAME.test(fm.name)) {
      err(`${sLabel}: name \`${fm.name}\` must be lowercase kebab-case`);
    }

    if (!fm.description) err(`${sLabel}: frontmatter missing \`description\``);
    else if (fm.description.length < MIN_DESCRIPTION) {
      err(`${sLabel}: description too short to be a useful trigger (<${MIN_DESCRIPTION} chars)`);
    } else if (fm.description.length > MAX_DESCRIPTION) {
      err(`${sLabel}: description too long (>${MAX_DESCRIPTION} chars) — it is loaded eagerly`);
    }

    validateSkillFrontmatter(sLabel, parseFlatFrontmatter(raw) ?? {}, err);
    validateFrontmatterYaml(sLabel, raw, err);

    const body = raw.replace(/^---\r?\n[\s\S]*?\r?\n---/, "");

    // cross-referenced skills must exist: "`x` skill" / "skill `x`"
    const refs = new Map();
    const note = (m, ref) => {
      if (!refs.has(ref)) refs.set(ref, []);
      refs.get(ref).push(m.index);
    };
    for (const m of body.matchAll(/`\/?([a-z][a-z0-9-]{2,})`\s+skill\b/g)) note(m, m[1]);
    for (const m of body.matchAll(/\bskills?\s+`\/?([a-z][a-z0-9-]{2,})`/g)) note(m, m[1]);
    const spans = noteSpans(body);
    for (const [ref, indexes] of refs) {
      if (ref === entry || realNames.has(ref)) continue;
      if (!known.has(ref)) {
        err(`${sLabel}: references skill \`${ref}\`, which does not exist`);
      } else if (!indexes.every((i) => inNote(spans, i) || onAttributionLine(body, i))) {
        err(
          `${sLabel}: references \`${ref}\`, a Claude-provided command, outside a ` +
            "`(Claude Code: ...)` note"
        );
      }
    }

    // explicitly relative file references must resolve
    for (const m of body.matchAll(/`(\.{1,2}\/[^`\s]+)`/g)) {
      if (!existsSync(resolve(dir, m[1]))) {
        err(`${sLabel}: references bundled file \`${m[1]}\`, which does not exist`);
      }
    }
  }
}

export function validate(root) {
  const errors = [];
  const err = (msg) => errors.push(msg);
  const allSkills = [];

  const readJson = (path, label) => {
    try {
      return JSON.parse(readFileSync(path, "utf8"));
    } catch (e) {
      err(`${label}: cannot parse ${path}: ${e.message}`);
      return null;
    }
  };

  // --- marketplace.json ----------------------------------------------------
  const mpPath = join(root, ".claude-plugin", "marketplace.json");
  if (!existsSync(mpPath)) err("missing .claude-plugin/marketplace.json");
  const marketplace = existsSync(mpPath) ? readJson(mpPath, "marketplace") : null;

  const pluginDirs = [];
  if (marketplace) {
    if (!marketplace.name) err("marketplace.json: missing `name`");
    if (!marketplace.owner?.name) err("marketplace.json: missing `owner.name`");
    else if (/your org|your name|todo|placeholder/i.test(marketplace.owner.name)) {
      err(`marketplace.json: \`owner.name\` is still a placeholder ("${marketplace.owner.name}")`);
    }
    if (!Array.isArray(marketplace.plugins) || marketplace.plugins.length === 0) {
      err("marketplace.json: `plugins` must be a non-empty array");
    } else {
      for (const p of marketplace.plugins) {
        if (!p.name) err("marketplace.json: plugin entry missing `name`");
        if (!p.source) {
          err(`marketplace.json: plugin ${p.name ?? "?"} missing \`source\``);
        } else if (typeof p.source === "string") {
          const dir = join(root, p.source);
          if (!existsSync(dir)) err(`marketplace.json: source ${p.source} does not exist`);
          else pluginDirs.push({ dir, declaredName: p.name });
        }
      }
    }
  }

  // --- each plugin ---------------------------------------------------------
  const parseFrontmatter = (raw, label) => {
    const m = raw.match(/^---\r?\n([\s\S]*?)\r?\n---/);
    if (!m) {
      err(`${label}: missing YAML frontmatter block`);
      return {};
    }
    const fields = {};
    for (const line of m[1].split(/\r?\n/)) {
      const kv = line.match(/^(\w[\w-]*):\s*(.*)$/);
      if (kv) fields[kv[1]] = kv[2].trim();
    }
    return fields;
  };

  const knownPlugins = [];
  for (const { dir: pluginDir, declaredName } of pluginDirs) {
    const label = pluginDir.replace(root + "/", "");
    const manifestPath = join(pluginDir, ".claude-plugin", "plugin.json");
    if (!existsSync(manifestPath)) {
      err(`${label}: missing .claude-plugin/plugin.json`);
    } else {
      const manifest = readJson(manifestPath, label);
      if (manifest) {
        for (const field of ["name", "version", "description"]) {
          if (!manifest[field]) err(`${label}/plugin.json: missing \`${field}\``);
        }
        if (manifest.name && declaredName && manifest.name !== declaredName) {
          err(
            `marketplace.json lists plugin \`${declaredName}\` but ${label}/plugin.json ` +
              `declares \`${manifest.name}\` — the names must match`
          );
        }
        if (manifest.version && !/^\d+\.\d+\.\d+/.test(manifest.version)) {
          err(`${label}/plugin.json: \`version\` must be semver, got \`${manifest.version}\``);
        }
        if (manifest.name && manifest.version) {
          knownPlugins.push({ dir: pluginDir, name: manifest.name, version: manifest.version });
          validatePluginManifests({ root, pluginDir, claude: manifest, err });
        }
      }
    }

    const skills = collectSkills(join(pluginDir, "skills"), `${label}/skills`, err);
    allSkills.push(...skills);
    const known = new Set([...skills.map((s) => s.entry), ...CLAUDE_PROVIDED_COMMANDS]);
    validateSkills(skills, known, err, parseFrontmatter, new Set(skills.map((x) => x.entry)));
    validateNeutralWording({ pluginDir, label, err });

    // commands — thin entry points, but a broken one is invisible until a
    // developer types it, so hold them to the same bar as skills
    const commandsDir = join(pluginDir, "commands");
    if (existsSync(commandsDir)) {
      for (const file of readdirSync(commandsDir)) {
        if (!file.endsWith(".md")) continue;
        const cLabel = `${label}/commands/${file}`;
        const raw = readFileSync(join(commandsDir, file), "utf8");
        const fm = parseFrontmatter(raw, cLabel);
        if (!fm.description) err(`${cLabel}: frontmatter missing \`description\``);
        validateFrontmatterYaml(cLabel, raw, err);
        const body = raw.replace(/^---\r?\n[\s\S]*?\r?\n---/, "");
        for (const m of body.matchAll(/`\/?([a-z][a-z0-9-]{2,})`\s+skill\b/g)) {
          if (!known.has(m[1])) {
            err(`${cLabel}: references skill \`${m[1]}\`, which does not exist`);
          }
        }
      }
    }

    validateAgents(pluginDir, label, err);
    validateEvals(pluginDir, label, new Set(skills.map((x) => x.entry)), err);

    // hooks
    const hooksPath = join(pluginDir, "hooks", "hooks.json");
    if (existsSync(hooksPath)) {
      const hooks = readJson(hooksPath, `${label}/hooks`);
      validateHookEvents(hooks, `${label}/hooks`, err);
      const commands = JSON.stringify(hooks ?? {}).match(/\$\{CLAUDE_PLUGIN_ROOT\}[^"\\]*/g) ?? [];
      for (const c of commands) {
        const rel = c.replace("${CLAUDE_PLUGIN_ROOT}", "");
        if (!existsSync(join(pluginDir, rel))) {
          err(`${label}/hooks: referenced script ${rel} does not exist`);
        }
      }
    }
  }

  // --- Codex and Cursor marketplaces ---------------------------------------
  validateMarketplaces({
    root,
    plugins: knownPlugins,
    claudeMarketplaceName: marketplace?.name,
    err,
  });

  // --- repo-level skills (.claude/skills) ---------------------------------
  // Not shipped to anyone, but they run in every session opened on this repo,
  // so they are held to the same bar as the ones we distribute.
  const repoSkills = collectSkills(join(root, ".claude", "skills"), ".claude/skills", err);
  if (repoSkills.length) {
    const known = new Set([
      ...repoSkills.map((s) => s.entry),
      ...allSkills.map((s) => s.entry),
      ...CLAUDE_PROVIDED_COMMANDS,
    ]);
    validateSkills(
      repoSkills,
      known,
      err,
      parseFrontmatter,
      new Set([...repoSkills, ...allSkills].map((x) => x.entry))
    );
  }

  validateAgentSkillLinks(root, err);
  validateCodexTemplate(root, err);
  validateDocLinks(root, err);
  validateDocContextWording(root, err);

  return errors;
}

// --- CLI -------------------------------------------------------------------
const isMain = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) {
  const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
  const errors = validate(root);
  if (errors.length) {
    console.error(`✗ validation failed (${errors.length} error${errors.length > 1 ? "s" : ""}):`);
    for (const e of errors) console.error(`  - ${e}`);
    process.exit(1);
  }
  console.log("✓ marketplace, plugins, skills, and hooks all valid");
}
