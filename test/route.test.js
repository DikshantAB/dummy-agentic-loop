import assert from "node:assert/strict";
import { test } from "node:test";
import { route } from "../scripts/route.mjs";

const comment = (body, login = "owner", pull_request) => ({
  comment: { id: 1, body, user: { login } },
  issue: { number: 7, pull_request },
});

test("manual run scans, or carries the person's task", () => {
  assert.equal(route("workflow_dispatch", { inputs: {} }, "owner").note, "Scan the repository.");
  assert.match(route("workflow_dispatch", { inputs: { task: "add subtract()" } }, "owner").note, /add subtract\(\)/);
});

test("comment hand-offs go to the named agent", () => {
  assert.equal(route("issue_comment", comment("spec\n@builder do it"), "owner").role, "builder");
  assert.equal(route("issue_comment", comment("stuck\n@steward help", "owner", {}), "owner").isPr, true);
});

test("comments from anyone else, or without a hand-off, are ignored", () => {
  assert.equal(route("issue_comment", comment("@builder do it", "stranger"), "owner"), null);
  assert.equal(route("issue_comment", comment("looks good"), "owner"), null);
});

test("finished CI on a pull request goes to steward", () => {
  const run = { event: "pull_request", conclusion: "failure", head_branch: "agent/issue-7", head_sha: "abc", pull_requests: [{ number: 9 }] };
  assert.deepEqual(
    { role: "steward", number: 9, isPr: true },
    (({ role, number, isPr }) => ({ role, number, isPr }))(route("workflow_run", { workflow_run: run }, "owner")),
  );
  assert.equal(route("workflow_run", { workflow_run: { ...run, event: "push" } }, "owner"), null);
});
