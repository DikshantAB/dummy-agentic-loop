// Glue: turns one GitHub event into one Cursor cloud agent. Run by .github/workflows/agents.yml.
import { readFileSync } from "node:fs";
import { route } from "./route.mjs";

const MAX_ROUNDS = 5; // hand-offs to builder per thread before a person has to step in

const repo = process.env.GITHUB_REPOSITORY;
const repoUrl = `https://github.com/${repo}`;
const event = JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH, "utf8"));
const target = route(process.env.GITHUB_EVENT_NAME, event, process.env.GITHUB_REPOSITORY_OWNER);
if (!target) {
  console.log("Event ignored.");
  process.exit(0);
}

async function github(path, init) {
  const res = await fetch(`https://api.github.com/repos/${repo}${path}`, {
    ...init,
    headers: { authorization: `Bearer ${process.env.GH_TOKEN}`, accept: "application/vnd.github+json" },
  });
  if (!res.ok) throw new Error(`GitHub ${path}: ${res.status} ${await res.text()}`);
  return res.json();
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
