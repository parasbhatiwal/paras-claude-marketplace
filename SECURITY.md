# Security

`team-skills` runs on your machine with your user privileges: its hooks execute
`node` scripts before shell commands and file edits, and its skills are
instructions your agent follows. Treat it like any code you install.

## What the plugin does

- **Hooks** (`plugins/team-skills/hooks/`): read the tool call or session event on
  stdin, decide allow/deny, and print a decision. They run `git` and `gh` to
  inspect the current repository. The only network call is the optional
  update check (one anonymous HTTPS GET of the plugin manifest on `stable`, cached
  six hours; disable with `TEAM_SKIP_UPDATE_CHECK=1`).
- **Skills, commands, agents**: Markdown. Shipped agents are read-only or
  notes-only (`code-reviewer`, `test-runner`: no write tools; `researcher`: may
  write one Markdown file).
- No secrets are read, stored or sent. Hooks never open `.env` files.

## Reporting a vulnerability

Open a private advisory at
<https://github.com/parasbhatiwal/paras-claude-marketplace/security/advisories/new>.
Please do not file public issues for security problems. Expect a first response
within a week.

## Verifying what you install

- Users pin the marketplace to the `stable` branch; `stable` only ever
  fast-forwards from `main`, and every change reaches `main` through a reviewed PR.
- Pin a specific release in your own marketplace entry if you need
  reproducibility, and review the diff between versions in `CHANGELOG.md` before
  updating.
- Organisations can restrict which marketplaces developers may add. See
  [docs/org-deployment.md](docs/org-deployment.md).
