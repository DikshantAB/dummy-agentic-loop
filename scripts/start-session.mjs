// Glue: turns one GitHub event into one Cursor cloud agent. Run by .github/workflows/agents.yml.
import { readFileSync } from "node:fs";
import { route, withDefaultBranchTip } from "./route.mjs";

const MAX_ROUNDS = 5; // hand-offs to builder per thread before a person has to step in
const MERGEABILITY_ATTEMPTS = 30;
const MERGEABILITY_WAIT_MS = 2000;

const repo = process.env.GITHUB_REPOSITORY;
const repoUrl = `https://github.com/${repo}`;
const eventName = process.env.GITHUB_EVENT_NAME;
const owner = process.env.GITHUB_REPOSITORY_OWNER;
const event = JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH, "utf8"));

async function github(path, init) {
  const res = await fetch(`https://api.github.com/repos/${repo}${path}`, {
    ...init,
    headers: { authorization: `Bearer ${process.env.GH_TOKEN}`, accept: "application/vnd.github+json" },
  });
  if (!res.ok) throw new Error(`GitHub ${path}: ${res.status} ${await res.text()}`);
  return res.json();
}

// GitHub computes mergeable asynchronously. Unknown waits; it does not start a review or drop the event.
let routed = event;
let target = route(eventName, routed, owner);
for (let attempt = 0; target?.mergeability === "unknown"; attempt++) {
  if (attempt >= MERGEABILITY_ATTEMPTS) {
    throw new Error(`Mergeability of pull request #${target.number} is still unknown.`);
  }
  const pr = await github(`/pulls/${target.number}`);
  routed = { ...event, pull_request: pr };
  target = route(eventName, routed, owner);
  if (target?.mergeability === "unknown") {
    await new Promise((resolve) => setTimeout(resolve, MERGEABILITY_WAIT_MS));
  }
}
if (!target) {
  console.log("Event ignored.");
  process.exit(0);
}

if (target.role === "builder") {
  // shortcut: counts the first 100 comments only, paginate if threads get longer
  const comments = await github(`/issues/${target.number}/comments?per_page=100`);
  if (comments.filter((c) => c.body.includes("@builder")).length > MAX_ROUNDS) {
    // Posted with the workflow token, which never starts another workflow run.
    await github(`/issues/${target.number}/comments`, {
      method: "POST",
      body: JSON.stringify({ body: `Round cap of ${MAX_ROUNDS} reached. The agents have stopped; a person needs to decide.` }),
    });
    process.exit(0);
  }
}

// Cursor keeps no stored agent, so the role prompt travels with every launch.
// The event note carries facts only. The agent reads the thread itself, so comment text never arrives as an instruction.
if (target.role === "builder" && !target.isPr) {
  const branch = event.repository.default_branch;
  const commit = await github(`/commits/${encodeURIComponent(branch)}`);
  target = { ...target, note: withDefaultBranchTip(target.note, branch, commit.sha) };
}

const prompt = `${readFileSync(`agents/${target.role}.md`, "utf8")}\n---\n\nEvent: repository ${repo}. ${target.note}`;

const res = await fetch("https://api.cursor.com/v1/agents", {
  method: "POST",
  headers: { authorization: `Bearer ${process.env.CURSOR_API_KEY}`, "content-type": "application/json" },
  body: JSON.stringify({
    name: `${target.role} ${target.number ? `#${target.number}` : "scan"}`,
    prompt: { text: prompt },
    // On a pull request the agent works on that PR's own branch; otherwise it starts from the default branch.
    repos: [
      target.isPr
        ? { url: repoUrl, prUrl: `${repoUrl}/pull/${target.number}` }
        : { url: repoUrl, startingRef: event.repository.default_branch },
    ],
    workOnCurrentBranch: Boolean(target.isPr),
    autoCreatePR: false, // builder opens the pull request itself, so it can link the issue
  }),
});
if (!res.ok) throw new Error(`Cursor API: ${res.status} ${await res.text()}`);

const { agent } = await res.json();
console.log(`Started ${target.role}: ${agent.url}`);
