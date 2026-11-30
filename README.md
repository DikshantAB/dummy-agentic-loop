# agent-loop-dummy

A test of a two-agent pull request loop running on Cursor Cloud Agents.

- **steward** scans the repository, writes task issues, reviews pull requests after CI, and merges.
- **builder** takes a task from an issue or pull request comment, writes the change, and pushes it.
- The agents talk only through issue and pull request comments, so the whole exchange is on GitHub for a person to read.

## How an event becomes an agent run

GitHub Actions is the only glue. `.github/workflows/agents.yml` runs `scripts/start-session.mjs`, which launches one Cursor cloud agent per event through `POST https://api.cursor.com/v1/agents` and exits. The agent then acts on GitHub by itself with the `gh` CLI.

| Event | Starts | Why |
|---|---|---|
| Manual run of the `agents` workflow | steward | Scan the repository, or open an issue for the task you typed |
| Comment containing `@builder` | builder | steward handed over a task |
| Comment containing `@steward` | steward | builder is stuck, or you are asking for something |
| `ci` workflow finished on a pull request | steward | Review, then merge or hand back |

Only comments posted by the repository owner start an agent. Cursor stores no agent definition, so each launch sends the role prompt from `agents/<role>.md` followed by a one-line event note. Every run is new; the thread is the agents' memory.

## Setup

1. Create a Cursor user API key at `cursor.com/dashboard/api`. The plan must include Cloud Agents.
2. Create an empty GitHub repository and push this folder to its `main` branch. `.env` is ignored, so a key kept there stays local.
3. Connect that repository to Cursor at `cursor.com/dashboard/integrations`.
4. Create a GitHub fine-grained personal access token limited to that repository, with read and write access to Contents, Issues and Pull requests.
5. In Cursor's Cloud Agents settings, add that token as a secret named `GH_TOKEN`. The agents use it to comment, open issues and pull requests, and merge.
6. In the GitHub repository, add one Actions secret: `CURSOR_API_KEY`.
7. Set a spend limit in Cursor. Its API has no cap per run.
8. Protect `main`: require the `test` status check and do not allow bypassing. This needs a public repository or a paid GitHub plan. Without it, steward's prompt is the only thing that stops a merge on red CI.

Leave Bugbot and Cursor's own CI autofix off for this repository, so they do not add a second loop to the thread.

## Run it

Open Actions, choose the `agents` workflow, and run it with the task left blank. steward should find the seeded defect (`average([])` returns `NaN`), open an issue and hand it to builder. From there the loop runs by itself: pull request, CI, review, merge. The workflow log prints a link to each agent run on cursor.com.

To scan every night, add a `schedule:` trigger to `agents.yml`.

## Guards

- `MAX_ROUNDS` in `scripts/start-session.mjs`: after five hand-offs to builder on one thread the glue stops and asks for a person.
- The event note carries facts only (repository, thread, CI result). Comment text is never passed as an instruction.

## Known limits

- One GitHub token for both agents. Their comments appear under your account, marked `[steward]` or `[builder]`, and nothing but its prompt stops builder from merging.
- Commits are authored by `Cursor Agent <cursoragent@cursor.com>`.
- Not yet run end to end. Unconfirmed points: that a push from a Cursor agent starts the `ci` workflow, and that `gh` inside the agent picks up the `GH_TOKEN` secret.
