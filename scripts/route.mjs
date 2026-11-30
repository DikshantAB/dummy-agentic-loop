// Decides which agent a GitHub event starts, and on which thread. Returns null to ignore the event.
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
    if (!role) return null;
    const isPr = Boolean(ev.issue.pull_request);
    return {
      role,
      number: ev.issue.number,
      isPr,
      note: `Comment ${ev.comment.id} on ${isPr ? "pull request" : "issue"} #${ev.issue.number} hands work to you.`,
    };
  }

  return null;
}
