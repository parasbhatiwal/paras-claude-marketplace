/**
 * Tells a user at session start that a newer `team-skills` is available.
 *
 * A change reaches teammates only once `stable` moves to a new plugin version,
 * and Claude Code gives no loud signal when that happens. This compares the
 * version installed here against the version on `stable` and says so, once per
 * session, until they update.
 *
 * Pure rules: the network, clock and cache are injected so every branch is
 * testable without a real request. `session-context.mjs` supplies the real ones.
 * Every failure is silent: a notice must never cost a session its start.
 */

export const LATEST_URL =
  "https://raw.githubusercontent.com/parasbhatiwal/paras-claude-marketplace/stable/plugins/team-skills/.claude-plugin/plugin.json";
export const CHANGELOG_URL =
  "https://github.com/parasbhatiwal/paras-claude-marketplace/blob/stable/CHANGELOG.md";

export const FETCH_TIMEOUT_MS = 2000;
export const CACHE_TTL_MS = 6 * 60 * 60 * 1000;
/** A failed lookup is remembered briefly so an offline machine is not slowed every session. */
export const FAILURE_TTL_MS = 60 * 60 * 1000;

const SEMVER = /^(\d+)\.(\d+)\.(\d+)$/;

const parse = (v) => {
  const m = typeof v === "string" ? SEMVER.exec(v) : null;
  return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : null;
};

/** True only when `latest` is strictly newer; anything unparseable is never newer. */
export const isNewer = (latest, installed) => {
  const a = parse(latest);
  const b = parse(installed);
  if (!a || !b) return false;
  for (let i = 0; i < 3; i++) if (a[i] !== b[i]) return a[i] > b[i];
  return false;
};

/** Opt-outs: explicit flag, or a cloud run where nobody can act on the notice. */
export const isDisabled = (env) =>
  env.TEAM_SKIP_UPDATE_CHECK === "1" || env.TEAM_AUTONOMOUS === "1";

export const renderUpdateNotice = ({ installed, latest }) => {
  const steps =
    "/plugin marketplace update parasbhatiwal, then /plugin update team-skills@parasbhatiwal, then /reload-plugins";
  return {
    userMessage:
      `team-skills ${latest} is available (you have ${installed}). Update: ${steps}. ` +
      `What changed: ${CHANGELOG_URL}`,
    modelContext:
      `A newer team-skills plugin is available (${installed} -> ${latest}). ` +
      `Mention this once, in your first reply, and give the update steps: ${steps}.`,
  };
};

const fresh = (entry, now) =>
  entry &&
  Number.isFinite(entry.checkedAt) &&
  now - entry.checkedAt >= 0 &&
  now - entry.checkedAt < (entry.latest ? CACHE_TTL_MS : FAILURE_TTL_MS);

/**
 * @returns {Promise<null | {userMessage: string, modelContext: string}>}
 * `fetchLatest()` resolves to a version string or rejects; `readCache()` returns
 * the stored `{checkedAt, latest}` or null; `writeCache(entry)` stores it.
 */
export const checkForUpdate = async ({
  installed,
  env,
  now,
  fetchLatest,
  readCache,
  writeCache,
}) => {
  try {
    if (isDisabled(env) || !parse(installed)) return null;

    let entry = readCache();
    if (!fresh(entry, now)) {
      let latest = null;
      try {
        const got = await fetchLatest();
        latest = parse(got) ? got : null; // never place unvalidated text in a message
      } catch {
        latest = null;
      }
      entry = { checkedAt: now, latest };
      try {
        writeCache(entry);
      } catch {
        // an unwritable cache only costs a refetch
      }
    }
    return entry.latest && isNewer(entry.latest, installed)
      ? renderUpdateNotice({ installed, latest: entry.latest })
      : null;
  } catch {
    return null;
  }
};
