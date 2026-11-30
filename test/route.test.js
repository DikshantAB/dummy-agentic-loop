import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { route, withDefaultBranchTip } from "../scripts/route.mjs";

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

const progress = (pull_request, login = "owner", body = "**[builder]**\n\nPushed the branch.\n") => ({
  comment: { id: 1, body, user: { login } },
  issue: { number: 7, pull_request: {} },
  pull_request,
});

test("unknown mergeability is its own result", () => {
  const sha = { head: { sha: "abc123" } };
  for (const pull_request of [
    { mergeable: null, ...sha },
    { mergeable_state: "unknown", ...sha },
    { mergeable: null, mergeable_state: "unknown", ...sha },
  ]) {
    assert.deepEqual(route("issue_comment", progress(pull_request), "owner"), {
      mergeability: "unknown",
      number: 7,
      isPr: true,
    });
  }
  assert.deepEqual(route("issue_comment", progress(undefined), "owner"), {
    mergeability: "unknown",
    number: 7,
    isPr: true,
  });
});

test("a conflicting pull request starts steward and names the pull request and head commit", () => {
  const sha = "9314bcca41a2f03ffd616ecafac63869eb16d86f";
  for (const pull_request of [
    { mergeable: false, head: { sha } },
    { mergeable_state: "dirty", head: { sha } },
    { mergeable: false, mergeable_state: "dirty", head: { sha } },
  ]) {
    const result = route("issue_comment", progress(pull_request), "owner");
    assert.equal(result.role, "steward");
    assert.equal(result.number, 7);
    assert.equal(result.isPr, true);
    assert.match(result.note, /pull request #7/i);
    assert.match(result.note, new RegExp(sha));
    assert.match(result.note, /CI did not run because the pull request conflicts/);
  }
});

test("a mergeable pull request starts no one", () => {
  const head = { head: { sha: "abc123" } };
  assert.equal(route("issue_comment", progress({ mergeable: true, ...head }), "owner"), null);
  for (const mergeable_state of ["clean", "unstable", "blocked", "behind"]) {
    assert.equal(route("issue_comment", progress({ mergeable: true, mergeable_state, ...head }), "owner"), null);
    assert.equal(route("issue_comment", progress({ mergeable_state, ...head }), "owner"), null);
  }
});

test("a builder progress comment from anyone else is ignored", () => {
  assert.equal(
    route(
      "issue_comment",
      progress({ mergeable: false, mergeable_state: "dirty", head: { sha: "abc123" } }, "stranger"),
      "owner",
    ),
    null,
  );
});

test("comments that are not a hand-off or a builder progress comment on a pull request are ignored", () => {
  assert.equal(route("issue_comment", comment("**[builder]**\n\nPushed the branch.\n"), "owner"), null);
  assert.equal(route("issue_comment", comment("shipped it", "owner", {}), "owner"), null);
});

test("an issue run names the default branch tip", () => {
  assert.equal(
    withDefaultBranchTip("Comment 1 on issue #5 hands work to you.", "main", "aebebc61d49725c4a6701daa86a81f6fb895869a"),
    "Comment 1 on issue #5 hands work to you. Default branch main is at aebebc61d49725c4a6701daa86a81f6fb895869a.",
  );
});

test("builder fetches the commit named in the event note before editing", () => {
  const prompt = readFileSync(new URL("../agents/builder.md", import.meta.url), "utf8");
  assert.match(prompt, /Default branch <name> is at <sha>\./);
  assert.match(prompt, /fetch and create the working branch from that commit before editing/);
});

test("the agents job lets a builder progress comment reach the script", () => {
  const yaml = readFileSync(new URL("../.github/workflows/agents.yml", import.meta.url), "utf8");
  assert.match(yaml, /startsWith\(github\.event\.comment\.body, '\*\*\[builder\]\*\*'\)/);
  assert.match(yaml, /github\.event\.issue\.pull_request/);
  assert.doesNotMatch(yaml, /pull_request_target/);
  assert.match(yaml, /uses: actions\/checkout@v4/);
});
