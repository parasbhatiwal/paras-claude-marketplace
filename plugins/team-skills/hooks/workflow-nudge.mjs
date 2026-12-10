/**
 * The standing instruction that makes the v2 workflow start by itself.
 *
 * Skills are chosen by the model reading their descriptions, which is a
 * judgment call that a casual prompt ("add a CSV export button") can miss — and
 * a missed `work` means code written before anyone was grilled. A SessionStart
 * line is read every session, so the entry point is stated here once instead of
 * hoped for.
 *
 * Scoped to task requests on purpose: a question answered through a seven-stage
 * flow would teach people to route around the plugin.
 */
export const WORKFLOW_NUDGE =
  "Team workflow: when the user hands over a task - a feature, a bug, a GitHub " +
  "issue, or a plain requirement to build or change - do not start by writing " +
  "code. Invoke the `route` skill (or `work` directly when it is clearly a task " +
  "to build): it grills the requirement first, then hands off to autonomous " +
  "`deliver`. Plain questions, explanations and read-only exploration do not " +
  "need it; answer those directly.";

/** Join the standing nudge with any freshness notice, nudge last. */
export const withWorkflowNudge = (notice) =>
  notice ? `${notice}\n\n${WORKFLOW_NUDGE}` : WORKFLOW_NUDGE;

/**
 * The standing rule that keeps the main thread free to talk.
 *
 * A long task run inline blocks the conversation: the user cannot ask a
 * question, redirect, or add context until it finishes. Delegating to a
 * background subagent costs nothing in capability and returns the thread
 * immediately. Stated here once per session, for every project, instead of
 * hoped for in each skill.
 */
export const BACKGROUND_RULE =
  "Background-first: keep the main thread available to chat. Delegate every " +
  "task that can run on its own - implementing, running tests or builds, " +
  "research, code review, multi-file exploration, anything longer than a " +
  "quick answer - to a background subagent (run_in_background), then tell the " +
  "user in one line what was started and carry on the conversation. Do " +
  "inline only what is instant (a short answer, one small read or edit) or " +
  "what needs the user's decision right now. When a background subagent " +
  "finishes, report its result briefly; never block waiting on one or poll it.";

/** Append the background rule to any context, or stand alone when there is none. */
export const withBackgroundRule = (context) =>
  context ? `${context}\n\n${BACKGROUND_RULE}` : BACKGROUND_RULE;
