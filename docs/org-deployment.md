# Deploying team-skills across an organisation

Claude Code reads **managed settings** that developers cannot override. Use them
to install this plugin for everyone and to stop other marketplaces being added.
Check the field names against the
[Claude Code plugin docs](https://code.claude.com/docs/en/plugins/org) for your
version before rolling out; they were read on 2026-12-11.

## Managed settings file

| OS | Path |
|---|---|
| macOS | `/Library/Application Support/ClaudeCode/managed-settings.json` |
| Linux, WSL | `/etc/claude-code/managed-settings.json` |
| Windows | `C:\Program Files\ClaudeCode\managed-settings.json` |

Install the plugin for everyone and pin the marketplace to `stable`:

```json
{
  "extraKnownMarketplaces": {
    "parasbhatiwal": {
      "source": { "source": "github", "repo": "parasbhatiwal/paras-claude-marketplace", "ref": "stable" },
      "autoUpdate": true
    }
  },
  "enabledPlugins": {
    "team-skills@parasbhatiwal": true
  }
}
```

## Locking down other marketplaces (optional)

`strictKnownMarketplaces` is an allowlist of source objects; anything not listed
cannot be added. An empty list `[]` blocks every marketplace, including the
official one, so list what you need:

```json
{
  "strictKnownMarketplaces": [
    { "source": "github", "repo": "anthropics/claude-plugins-official" },
    { "source": "github", "repo": "parasbhatiwal/paras-claude-marketplace", "ref": "stable" }
  ]
}
```

For `github` and `git` entries the `repo`/`url`, `ref` and `path` must match
exactly or be absent on both sides, so keep the allowlist entry and the
`extraKnownMarketplaces` source identical.

## Environment variables

| Variable | Effect |
|---|---|
| `TEAM_SKIP_UPDATE_CHECK=1` | No update-notice network call (air-gapped networks) |
| `TEAM_AGENT_TRAILER_NAMES` | Comma list of agent names for commit trailers |
| `TEAM_SELF_MERGE_ALLOWLIST` | Who may self-merge |
