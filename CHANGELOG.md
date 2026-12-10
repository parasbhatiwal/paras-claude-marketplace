# Changelog

Notable changes to the `team-skills` plugin. Format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/); versions are the
`version` field in `plugins/team-skills/.claude-plugin/plugin.json`.

**A version only reaches teammates once `stable` is fast-forwarded** — see
[How updates reach you](README.md#how-updates-reach-you).

## [3.0.0] — 2026-12-11

Major because the session hook now fires on more events and skills gain frontmatter that
only Claude Code reads. Nothing was removed or renamed; existing workflows keep working.

### Added

- **Subagents** (`agents/`): `code-reviewer` (read-only diff review), `researcher` (primary
  sources to a cited note) and `test-runner` (lint, typecheck and tests, one line each). The
  `review-changes`, `research` and `run-tests` skills point at them in a `(Claude Code: ...)` note.
- **Trigger evals** (`evals/`, run with `claude plugin eval`): six cases, including a
  negative one proving a plain question does not start the workflow. The first run found
  that `diagnose` did not fire on "returns 500 sometimes, find out why" (0 of 3); after the
  description change it fires 3 of 3. A weekly advisory workflow (`plugin-eval.yml`) runs them.
- **Validator checks** (`scripts/plugin-components.mjs`): unknown skill frontmatter keys,
  malformed agents (including fields Claude Code ignores for plugin agents), eval cases whose
  skill match no longer resolves, and unknown hook event names - each was previously a
  silent no-op. CI also runs `claude plugin validate --strict` (advisory).
- **`SECURITY.md`** and **`docs/org-deployment.md`**: what the hooks run, how to report a
  problem, and a managed-settings recipe (force-install, `strictKnownMarketplaces`).
- Manifest metadata: `displayName`, `homepage`, `repository`, `keywords`; marketplace `description`.

### Fixed

- **`review-changes` and `/verify` loaded with empty metadata.** Their frontmatter was invalid
  YAML (an unquoted `: ` in the skill description; a `#` inside an unquoted `[...]` in the
  command's `argument-hint`), so Claude Code dropped all of it silently. Both are quoted, and
  the validator now flags both shapes.

### Changed

- **SessionStart now also fires on `clear` and `compact`** (was `startup` and `resume`), so
  the workflow nudge, background-first rule and freshness notice survive `/clear` and
  context compaction instead of being lost mid-session.
- `principles-audit` runs in a forked context (`context: fork`) so a long read-only audit
  stays out of the main conversation. `argument-hint` added to `route`, `work`, `diagnose`,
  `research`, `release`, `triage`, `threat-model`, `ux-audit` and `principles-audit`.
- `diagnose` description now names symptom phrases ("find out why", "flaky", "got slower").

### Not done, on purpose

- `disable-model-invocation` on `push-branch`, `open-pr` and `release`: orchestrators invoke
  them through the Skill tool, so it would break the delivery chain.
- `engines`, `network.hosts`, `userConfig` and extra hook events (`Stop`, `PostToolUse`,
  `PreCompact`): their runtime behaviour could not be verified here, and a wrong guess
  blocks users. Tracked for a later release.

## [2.12.0] — 2026-12-10

### Added

- **Update notice at session start (Claude Code).** When `stable` carries a newer
  `team-skills` than the one installed, the session opens with a one-line message
  naming both versions and the three update commands, and the assistant mentions it
  once. It checks `stable`'s plugin manifest over HTTPS (anonymous, 2 second timeout,
  cached 6 hours) and stays silent when offline, equal or ahead. Opt out with
  `TEAM_SKIP_UPDATE_CHECK=1`; it is also off when `TEAM_AUTONOMOUS=1`. You only see
  it once you are on a version that includes it, so update to 2.12.0 manually once.
  Codex and Cursor are not covered yet (#58).

## [2.11.0] — 2026-11-22

### Added

- **The plugin manifests now declare the MIT license** (Claude, Codex and Cursor),
  matching the repository's `LICENSE`. The license is declared once in the Claude
  manifest and `validate` fails if the Codex or Cursor manifest differs or omits it.

## [2.10.0] — 2026-11-22

### Added

- **Guard hooks for Codex, as a copy-in project template** (`examples/codex`):
  a `hooks.json` plus a small launcher (`team-skills-hook.sh`) that finds the
  newest installed `team-skills` in the Codex plugin cache and runs the
  matching wrapper, failing open with a "guard inactive" warning if the plugin
  or `node` is missing. Wrappers: `codex-guard-git.mjs` (shell commands),
  `codex-guard-quality.mjs` (file edits including `apply_patch`, with the same
  explain, insist, concede-on-the-record escalation as Claude Code) and
  `codex-session-context.mjs` (a deliberate no-op: how a Codex SessionStart hook
  may add context is unconfirmed).
- `validate` checks that the template is well formed and references existing
  files.

### Changed

- The quality guard's override record is now written per tool by the shared
  ladder: Claude Code keeps `.claude/engineering-overrides.md`; **Cursor and
  Codex record in `.agents/engineering-overrides.md`** (same file name, header
  and format), so a Cursor or Codex repo does not grow a `.claude` folder.
  Existing Cursor users who already have a `.claude/engineering-overrides.md`
  from 2.9.0 keep that file; new overrides go to the `.agents` one.

**Read this honestly:** this is best effort and **not verified by the
maintainer** (nobody on the project can run Codex); payload fields come from
Codex's documentation. Codex asks you to review and trust each hook once, and
the trust bypass flag skips them, so they are not a hard boundary: git hooks
and CI remain the real wall. Claude Code's hooks are unchanged, and the Codex
plugin manifest still registers no hooks (the template is the delivery path).

## [2.9.0] — 2026-11-22

### Added

- Guard hooks for Cursor, **best effort and not verified by the maintainer**
  (nobody on the project can run Cursor; they are built from Cursor's
  documentation, not recorded payloads). `hooks/cursor-hooks.json` wires the git
  guard (shell commands), the quality guard (file writes, with the same
  escalation ladder as Claude Code) and the session context nudge
  (`sessionStart`, not run by Cursor cloud agents). The Cursor manifest now
  points at it, so Claude's `hooks/hooks.json` is still never loaded by Cursor.
  If Cursor also imports a project's `.claude/settings.json` hooks a guard may
  run twice; that is harmless because blocking is idempotent. The git hooks and
  CI remain the real wall. Codex hooks are still planned. Claude Code is unchanged.
- `validate` checks the Cursor manifest's hooks path exists, parses, has
  `version` and a `hooks` object of event arrays, that every entry is a
  `command` hook, and that every command references an existing script inside
  the plugin under `${CURSOR_PLUGIN_ROOT}`.

### Changed

- The quality guard's escalation ladder is now one shared module used by Claude
  Code and Cursor (and Codex next). Claude Code behaviour is unchanged. The
  ladder now counts only findings it blocks, records each override once per
  session, and treats `a.ts`, `./a.ts` and the absolute path as the same file.
- The Cursor git guard also runs on `preToolUse` for `Shell`, and the working
  directory falls back to the workspace roots (including `file://` URIs).

## [2.8.0] — 2026-11-22

### Added

- Internal groundwork for guard hooks on Cursor and Codex: a pure adapter module
  (`hooks/hook-adapters.mjs`) that turns each tool's hook payload into what the
  existing git and quality rules already take, and builds the block or
  fail-open response. **No hook is wired up for Cursor or Codex yet, so nothing
  changes for you in any tool in this release.** Claude Code's hook behavior is
  unchanged. Codex and Cursor payload handling is built from official
  documentation only: best effort, not verified by the maintainer.
- `guard-git` now builds its policy dependencies through a shared module
  (`hooks/policy-deps.mjs`) so the Cursor and Codex hooks can use exactly the
  same ones. Claude Code's behavior is unchanged and its tests are untouched.

## [2.7.0] — 2026-11-22

### Changed

- **"Workflow struggles" replaces the old friction section** in every PR the
  workflow produces. Each entry records a point where a skill, hook, gate or
  brief made the agent stall, go back or guess: kind, where, what happened,
  cost, workaround, suggested fix (or `None encountered`). Stages that open no
  PR post theirs as an issue comment that the final PR copies. Added to
  `open-pr`, `deliver`, `work`, `grill`, `spec-and-tickets`, `handoff-gate`,
  the PR description reference and the example pull request template; `retro`
  reads it as primary input.

## [2.6.0] — 2026-11-22

### Added

- **`AGENTS.md` is the project context file.** `project-context` now writes
  `AGENTS.md` (read by Claude Code, Codex and Cursor) and leaves `CLAUDE.md` as a
  one-line `@AGENTS.md` import. For a project that already has a `CLAUDE.md` it
  offers a migration, asks first, and moves the whole file, your own notes
  included, byte for byte. Nothing migrates until you say yes.
- The session nudge and the push reminder read the fingerprint from
  `AGENTS.md`, fall back to an unmigrated `CLAUDE.md`, and name the file they
  are talking about.
- `validate` keeps skills tool-neutral and checks that the context file is
  called `AGENTS.md` everywhere (skills, commands, references, README,
  CONTRIBUTING, docs).

### Changed

- Claude-only names (the built-in review commands, Claude in Chrome, the Claude
  trailer) are reworded neutrally in skills, with the Claude name in a
  `(Claude Code: ...)` note. `browser-verify` and `deliver` say "Claude Code
  only" up front.
- `examples/CLAUDE.md.template` is now `examples/AGENTS.md.template`.

### Notes

- **Update the plugin before refreshing context in a migrated project.** An
  older plugin version reads only `CLAUDE.md`, so in a migrated repo it sees the
  one-line import and calls the context "unmanaged"; refreshing from that older
  version would write into the wrong file. Run
  `/plugin update team-skills@parasbhatiwal` first.
- This repo's own context moved to `AGENTS.md` in this release.

## [2.5.0] — 2026-11-22

### Added

- **Codex and Cursor can install the plugin.** New manifests sit beside the
  Claude ones: a Codex plugin manifest and repo marketplace, and a Cursor plugin
  manifest and marketplace. Every manifest carries the same version, and
  `validate` fails on a mismatch or a missing required field.
- **Agent-neutral commit trailer.** The agent co-author trailer is recognised by
  name (Claude, Codex or Cursor, any address) instead of the Claude address, in
  the guard, the `commit-msg` hook and the CI template. Set
  `TEAM_AGENT_TRAILER_NAMES` to change the accepted names.
- **README "Works with" section**, per-tool install and invocation notes, a
  compatibility report issue form, and a reference of the Codex and Cursor
  contracts taken from official docs.
- **Advisory Codex CLI smoke test** in CI (not a required check).
- `validate` now also checks relative links in the top-level docs and that
  repo-level skills are linked into `.agents/skills` for Codex.

### Changed

- The version-bump check treats a change to any Codex or Cursor manifest as a
  plugin change.

### Notes

- Codex and Cursor support is best effort and not verified by the maintainer;
  hooks for them are not part of this release.

## [2.4.0] — 2026-11-16

### Changed

- **Sub-agents start with a fresh context window** across `review-changes`,
  `deliver`, `codebase-design`, `improve-architecture`, `research`, `grill`
  and `wayfinder`, so delegated work no longer inherits the parent's context.
- **`wayfinder`**: when working a ticket, resolve it by its `wayfinder:<type>`
  label rather than inferring the type from the body.

Adapted from upstream `skills` 1.3.2 (was 1.3.1).

## [2.3.0] — 2026-10-28

### Changed

- **Local runs now offer a manual browser test.** When delivery runs on the
  user's machine (attended; `TEAM_AUTONOMOUS` not set) and the change has a
  web UI, `deliver`, `feature-ticket` and `bug-ticket` ask one yes/no question
  after review: test it in Chrome (`browser-verify`) before it goes up? A FAIL
  goes back through implementation; the verdict lands in the PR's Human
  verification section. Cloud runs never ask and never run it, since nobody is
  there to answer and there is no browser; the PR notes it was not
  browser-tested. `browser-verify` itself stays available on demand.

## [2.2.0] — 2026-10-28

### Added

- **`browser-verify` skill + `/verify`**: manual testing in a real Chrome via
  Claude in Chrome. Point it at an issue, PR, branch or a plain description; it
  builds a Do/Expect plan from the brief, spec or PR checklist, confirms it
  with you, runs the right branch (in a worktree, leaving your tree alone),
  drives the browser while watching console and network, and reports
  PASS/FAIL/BLOCKED with evidence and a recording. Standalone: nothing in the
  delivery flow triggers it. It stops if there is no web UI or no Chrome tools,
  and never reports a pass it did not observe.
- `route` sends "test it in the browser" requests to it.

## [2.1.0] — 2026-10-28

Adapted from upstream `mattpocock/skills` 1.3.1.

### Changed

- **`setup-workflow`**: with no GitHub remote it now wires one up and verifies
  with `gh repo view`; offers to rename a legacy `CONTEXT.md` /
  `CONTEXT-MAP.md` to its `GLOSSARY` name.
- **GitHub operations reference**: closing an issue posts the comment first
  (`close --comment` silently drops it on closed issues); native
  `--blocked-by` flags, an open-blocker count query, and a fork target-repo
  check.

## [2.0.0] — 2026-10-28

Major: the plugin's primary flow is now **grill once, deliver without a
human**. Adapts Matt Pocock's skills (MIT; `THIRD_PARTY_NOTICES.md`).

### Added

- **`work` skill + `/work`**: the new entry point. Intake → grill → spec and
  tickets → handoff gate → hand over (cloud or local).
- **`intake`, `grill`, `spec-and-tickets`, `handoff-gate`, `deliver` skills.**
  `deliver` builds on one integration branch from main, one `--t<n>` branch
  and PR per subtask merged into it, and a single final PR to main.
- **Autonomous mode** (`TEAM_AUTONOMOUS=1`): the git guard lets an agent
  push feature/subtask branches and merge PRs *into* them, and blocks any push
  or merge to main/master and `gh pr merge --admin`. Fails closed when a PR's
  base cannot be resolved. `commit-changes`, `push-branch` and `open-pr` skip
  their ask-gate only in this mode, only under `deliver`.
- References: `workflow-labels.md`, `agent-brief.md`,
  `issue-tracker-github.md`, `autonomous-mode.md`.
- `/deliver` command.
- **`route` skill + `/go`**: the front door. Reads the request, the repo and
  issue labels; picks the right skill or flow (including resuming an
  interrupted `deliver`), announces why, and runs it.
- **Adapted AI Hero skills (MIT):** `triage` (+ `/triage`), `wayfinder`,
  `prototype`, `research`, `retro`, `codebase-design`, `improve-architecture`,
  `domain-modeling`, `handoff`, `wait-what`, `to-questionnaire`, `wizard`,
  `writing-for-agents`, plus `setup-workflow`.
- **Workflow nudge (SessionStart hook):** every session in a git repo is told
  to route task requests through `route`/`work` before writing code, scoped so
  plain questions are answered directly. The `project-context` skill and the
  `CLAUDE.md` template carry the same line, so the entry point is stated, not
  merely hoped for from skill-description matching.
- `references/code-smells.md` (Fowler smell baseline).

### Improved

- **`diagnose`**: feedback-loop-first (tight, red-capable, deterministic,
  fast), minimization, ranked falsifiable hypotheses, tagged instrumentation,
  seam-or-finding, cleanup — plus the existing root-cause, siblings, blast
  radius.
- **`implement`**: pre-agreed seams, vertical slices, no tautological tests,
  verify through the interface, mock only at system boundaries.
- **`review-changes`**: parallel Standards and Spec axes with the smell
  baseline, alongside `/code-review`, security routing and the principles pass.
- **`pr-description`**: smallest-visual summary, before/after evidence,
  one-way/two-way door and blast radius; autonomous PR sections.

### Changed

- **Breaking:** `/feature` and `/bug` now run `work` instead of
  `feature-ticket` / `bug-ticket`, which remain as the attended
  single-session path (name them directly).
- Stale-`CLAUDE.md` push reminder is skipped in autonomous mode; `deliver`
  refreshes it once at the end.

## [0.8.1] — 2026-08-16

### Fixed

- **`ux-audit`: four gaps found by dogfooding on a real project.**
  - Stage 1 now checks the project's decision log (`docs/adr/` or equivalent)
    for a prior visual/component-strategy decision before proposing one — a
    recorded ADR always wins over the skill's own defaults.
  - Stage 1 now reads a sample of existing UI tests to state upfront whether a
    visual-only pass is test-safe (asserts on `data-testid`/ARIA/text) or not
    (asserts on CSS classes/DOM structure).
  - Design-system changes (plan section 8) now call for visual tokens as
    runtime CSS custom properties, not compiled-in values, whenever the
    product is or will be multi-tenant/white-labeled.
  - New Stage 6 self-check before the plan is finalized: verify code samples
    against the target framework's actual semantics and re-read the plan
    end-to-end for internal contradictions, so a wrong snippet doesn't ship
    looking authoritative.

## [0.8.0] — 2026-08-15

### Added

- **`ux-audit` skill.** A read-only UX audit for existing products with a real
  UI surface: gates on whether a UI surface actually exists (refuses to
  fabricate screens or a design system for a CLI/library/API-only repo), audits
  the current UI with cited evidence, prioritizes P0–P3, and writes a
  screen-by-screen, file-level `docs/ui-ux-implementation-plan.md` that
  `feature-ticket` can execute. Explicitly refuses generic templates
  (sidebar+cards+charts) in favor of layouts derived from the actual user
  workflow.

## [0.7.0] — 2026-08-08

The 0.6.0 release wrote down rules that a build had proven the *prose* version
of `review-changes` still missed. Continuing to use those rules on a second,
parallel build (a school ERP plus its first frontend) surfaced a sharper
problem: prose is advice, and advice can always be told "just skip it" —
including by the person who wrote the request. Everything below moves what can
be moved from something Claude is asked to follow into something a hook
actually enforces, and closes four places where a rule existed but nothing
ever triggered it.

### Added

- **A code-quality guard that blocks the write, not just the commit.** A new
  `PreToolUse` hook on `Write`/`Edit`/`MultiEdit` refuses `any`, silenced
  linter/type checks, swallowed errors, untracked `TODO`s, disabled tests, and
  a gate being weakened — mechanically, before the file is written. Every rule
  carries an escape hatch (`// why: <reason>`) because a guard with no way
  through gets uninstalled and then protects nothing; writing the reason down
  is what turns a shortcut into a recorded decision.
- **The guard escalates instead of refusing forever.** First refusal explains
  the rule; second names what ignoring it tends to cost; a third attempt on the
  same rule in the same file is let through — and logged to
  `.claude/engineering-overrides.md` with a timestamp, so persistence can win
  but never silently. That file is itself a reading list: a cluster of
  overrides on one rule is evidence the rule may be wrong for the project, not
  only that the code is.
- **Built against real code before trusting it.** The first draft, run over a
  277-file production repository, produced 43 findings — mostly false
  positives: it read doc comments as offending code, and judged a config file's
  new text with no way to know whether a number had gone up or down. Rebuilt to
  ignore comment bodies for the rules that aren't about comments, and to compare
  a threshold against what it *replaced*, not what it now reads. Second run: 18
  findings, all real.
- **Pushing no longer outruns `CLAUDE.md`.** A `git push` when the context has
  drifted (stale fingerprint, or none at all) is blocked once per session with
  the specific reason and the fix — not on every subsequent push, which would
  make the rule the kind of obstacle that gets disabled. `feature-ticket` and
  `bug-ticket` now refresh context as part of the commit that changes what's
  true, rather than leaving it to be discovered later by this hook.
- **`review-changes` looks outside the diff.** Every existing check judges what
  changed, and duplication of a *rule* accumulates one clean diff at a time —
  no single diff among three ever looked like the offender. Found this way on
  the same build: eight services independently re-deriving "entity refusal →
  field-level validation error," and three screens independently re-deriving a
  loading/saving/error triple. The fix is extraction in the same round, not a
  note for later.
- **`adr`: silence is a decision too.** An ADR that names a framework and stays
  quiet on everything else reads, to the next person, as though the rest was
  decided the same deliberate way. The trigger is now explicit: the second or
  third instance of something in a category an ADR should own, with no ADR
  covering it, is the moment to write or amend one — wired into both
  `brainstorm` and `review-changes` step 6, since those are where the pattern
  is already being looked at.
- **`principles-audit` has stated triggers.** It existed and nothing ever fired
  it. Now named explicitly: a round number of shipped tickets, visible growth
  in `engineering-overrides.md`, a structural change to the project, before
  handing the codebase to someone who wasn't there for the decisions.
- **`engineering-principles`: a frontend reference.** Component extraction at
  the third caller (not the first, not never); server state and client state
  are different problems with different defaults, and neither is "reach for a
  global store"; accessibility made structural through shared primitives
  rather than remembered per screen. Written after watching a real frontend
  accumulate three copies of the same form-field wiring and reach for
  `useState` for data the server, not the client, owns.
- **Plain-language rule for every question a skill asks the user.**
  `brainstorm` now requires every tradeoff to be translatable into its
  real-world consequence before it is asked — "should the second clerk see an
  error or wait and retry" instead of "optimistic or pessimistic locking." If a
  tradeoff can't be phrased that way, it hasn't been understood well enough to
  ask about yet. `bootstrap-project`'s Stage 0 questions were rewritten under
  the same rule.
- **The PR's human-verification section asks two different questions of two
  different people.** It previously asked one signer to both "verify the
  behavior" and "read the full diff" — the second is not something a
  non-engineer driving a change can honestly check. Split into what anyone who
  used the feature can attest to, and a separately named code review that an
  engineer has to have actually done; a checked behavior box no longer stands
  in for one.

### Fixed

- **The guard's own pattern matching blocked writing tests about it.** A test
  fixture containing the literal text of a forbidden flag, inside a heredoc,
  read as the command itself. Command text is now distinguished from heredoc
  bodies being written as data — except where the heredoc *is* the thing being
  inspected (a commit message), which the trailer check still reads.

## [0.6.0] — 2026-08-04

Everything here comes from one long build: a multi-tenant school ERP taken from
a walking skeleton to fourteen migrations and ~1400 tests. The rules that
already existed held up well. These are the gaps the build found — most of them
places where a principle was written down but nothing ever *checked* it.

### Added

- **`review-changes` now checks cost at scale.** `operability.md` has said
  "never do slow work in a request handler" from the start, and a handler
  shipped that made one email call per absent child, sequentially, inside the
  request. The rule was not missing; the review step that would have caught it
  was. The check now asks you to walk the loop out loud with a realistic count.
- **`review-changes` now checks authorization blast radius.** Naming which
  roles hold a permission, and the widest damage a holder can do, catches the
  case where an action is gated on a related-sounding permission: school-wide
  parent messaging behind `attendance:mark`, which every teacher holds so they
  can mark their own class.
- **`testing.md`: never set up state the application could not produce.** An
  end-to-end test wrote past a `CHECK` constraint to force a scenario, and in
  doing so hid the fact that the real path could never reach it — the feature
  under test could reach no one at all. If the setup is impossible through the
  application, that is the finding.
- **`testing.md`: isolate database tests by construction.** Per-test
  transaction rollback rather than cleanup in a teardown hook. A cleanup hook
  in that project failed silently for 110 runs; the symptom, when it finally
  appeared, was a *different* test failing in a way that looked like a product
  bug. Shared databases also turn unique constraints into undeclared couplings
  between tests.
- **`testing.md`: commit a runnable scenario script when the real consumer does
  not exist yet.** The whole path — provision, authenticate, do the day's work,
  read it back — got walked by hand a dozen times during that build. Committing
  it makes each repetition free and gives the eventual UI a specification of
  the flow.
- **`project-rules`: the third occurrence of a bug class becomes a gate.** One
  driver-binding mistake was fixed three times, twice with a helper and a
  comment explaining it. A recurring mistake that keeps being fixed by hand is
  a missing rule, and every repetition is evidence somebody's memory is
  load-bearing.
- **`adr`: an accepted ADR is not an exemption from YAGNI.** "The architecture
  keeps X possible" is a reason not to close a door, not a reason to build the
  door, the frame and the hinges. Five extraction seams got built for a
  single-process product because an ADR permitted them. Also: revisit the log
  when its assumptions move, not only when a stated trigger fires.

### Changed

- **`testing.md` is franker about coverage ratchets.** Once the number is the
  target, the cheapest way to hit it is a test that runs a line and asserts
  nothing — and a 100% ratchet makes that pressure constant. Named the
  antipattern (constructing type-violating inputs to reach a defensive
  `throw`), and said what to do instead: usually delete the line, because a
  branch no caller can reach is dead code wearing a safety costume.

## [0.5.1] — 2026-07-31

### Security

- The shipped gitleaks config no longer allowlists whole file types. Markdown
  (`.md`), test files (`.test.` / `.spec.`) and `fixtures/` were excluded, so
  the scanner ignored the places secrets most often hide — connection strings
  pasted into ADRs and `CLAUDE.md`, and credentials hardcoded "just for the
  integration test". Measured against identical fixtures, the old config found
  1 of 4 planted secrets; the new one finds all 4.
- Documented and handled the config **filename**: gitleaks only auto-loads
  `.gitleaks.toml`. Every doc previously said to copy it to `gitleaks.toml`,
  which gitleaks silently ignores in favour of its defaults. The pre-commit
  hook now passes `--config` explicitly so either name works.

### Changed

- The release flow now lives in one place: `.claude/skills/ship-change/` is
  canonical, and the README links to it rather than repeating the version-bump
  and rollback detail.
- `bootstrap-project` now tells projects to commit the gitleaks config as
  `.gitleaks.toml`.

### Added

- This changelog.

## [0.5.0] — 2026-07-31

First release under the current workflow. Plugin went from a git-workflow
helper to the team's full engineering workflow, and stopped assuming
JavaScript.

### Added

- **`engineering-principles`** — the standards canon: no-patchwork doctrine,
  SOLID, DRY, the dependency rule, typed errors, with references for OWASP
  security, operability, API/data design, testing strategy and quality
  attributes. `brainstorm`, `implement` and `review-changes` defer to it.
- **`project-rules`** (`/rules`) — turns the canon into a project's enforced
  configuration, ratcheted, recording exceptions scoped/justified/dated.
- **`bootstrap-project`** (`/new-project`) and **`principles-audit`**
  (`/audit`) — greenfield and inherited-codebase paths.
- **`project-context`** (`/context`) — generates `CLAUDE.md` and keeps it
  honest with a fingerprint checked by a new `SessionStart` hook.
- **`adr`**, **`threat-model`**, **`release`**, **`dependency-upgrade`**.
- Commands: `/feature`, `/bug`, `/new-project`, `/audit`, `/rules`,
  `/context`, `/adr`, `/release`.
- A `node --test` suite (115 tests) covering the hooks, the shell templates and
  the validation scripts.
- `check-version-bump` in CI: a PR changing `skills/` or `hooks/` must move the
  plugin version, so teammates never receive new behaviour under an old one.

### Changed

- **Language-agnostic throughout.** Hooks, CI and skills resolve checks through
  a standard task interface (`make` → `just` → ecosystem detection) covering
  JS/TS, Python, Go, Rust, JVM, .NET, Ruby, PHP, Elixir, Swift and Dart,
  including each language's test-file naming.
- CI sets up only the toolchains whose manifests exist and reads coverage from
  Cobertura, so any ecosystem works.
- Marketplace pinning to `stable` made real via the `ref` field — previously
  recommended but not configured anywhere.

### Fixed

- **Break-glass was unusable**: the skill documented a `Justified-Exception:`
  trailer while the hook gated on a `JUSTIFIED_EXCEPTION` env var. The TDD gate
  moved to `commit-msg`, so the trailer is the whole mechanism.
- **CI scanned the wrong tree**: the coverage ratchet checked out the base
  branch and never returned, so the secret scan ran against the base rather
  than the PR. Base coverage now runs in a worktree, cached by base SHA.
- **`.mjs` files were exempt from the TDD gate**, letting an ESM-first project
  opt out entirely.
- Guard-hook holes: `gh pr merge` returned early so a compound command could
  slip a force-push past later checks; segment matching didn't stop at
  newlines; escaped-`\n` trailers collapsed into one match.
- PR labels were interpolated into a CI shell script body.

### Removed

- **`conventional-commits` and `pr-description` are no longer invocable
  skills.** They became references consumed by `commit-changes`, `open-pr` and
  `release`. Behaviour is unchanged; only direct invocation is gone.

## [0.2.0] and earlier

Initial marketplace: TDD-gated workflow skills, conventional commits, PR
descriptions, and the git guard hook. No changelog was kept.
