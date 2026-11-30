// Decides which agent a GitHub event starts, and on which thread. Returns null to ignore the event.
const MERGEABLE_STATES = ["clean", "unstable", "blocked", "behind"];

export function withDefaultBranchTip(note, branch, sha) {
  return `${note} Default branch ${branch} is at ${sha}.`;
}

// A builder progress comment starts with the builder marker and does not hand work to either agent.
function builderProgress(ev) {
  const body = ev.comment.body;
  return (
    Boolean(ev.issue.pull_request) &&
    body.startsWith("**[builder]**") &&
    !body.includes("@builder") &&
    !body.includes("@steward")
  );
}

// Unknown wins when it overlaps another signal: a null or unknown field is not a review and not an ignore.
function fromProgress(ev) {
  const number = ev.issue.number;
  const unknown = { mergeability: "unknown", number, isPr: true };
  const pr = ev.pull_request;
  if (!pr) return unknown;
  const state = pr.mergeable_state;
  if (pr.mergeable === null || state === "unknown") return unknown;
  if (pr.mergeable === false || state === "dirty") {
    return {
      role: "steward",
      number,
      isPr: true,
      note: `Pull request #${number} at commit ${pr.head?.sha} conflicts. CI did not run because the pull request conflicts.`,
    };
  }
  if (pr.mergeable === true || MERGEABLE_STATES.includes(state)) return null;
  return null;
}

export function route(name, ev, owner) {
  if (name === "workflow_dispatch" || name === "schedule") {
    const task = ev.inputs?.task;
    return { role: "steward", note: task ? `Task from a person: ${task}` : "Scan the repository." };
  }

  if (name === "workflow_run") {
    const run = ev.workflow_run;
    const pr = run.pull_requests?.[0];
    if (run.event !== "pull_request" || !pr) return null;
    return {
      role: "steward",
      number: pr.number,
      isPr: true,
      note: `CI finished with conclusion "${run.conclusion}" on pull request #${pr.number} at commit ${run.head_sha}.`,
    };
  }

  if (name === "issue_comment") {
    // Both agents comment with the owner's token, so the owner is the only author allowed to start an agent.
    if (ev.comment.user.login !== owner) return null;
    const body = ev.comment.body;
    const role = body.includes("@builder") ? "builder" : body.includes("@steward") ? "steward" : null;
    if (role) {
      const isPr = Boolean(ev.issue.pull_request);
      return {
        role,
        number: ev.issue.number,
        isPr,
        note: `Comment ${ev.comment.id} on ${isPr ? "pull request" : "issue"} #${ev.issue.number} hands work to you.`,
      };
    }
    if (builderProgress(ev)) return fromProgress(ev);
    return null;
  }

  return null;
}
