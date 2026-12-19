import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { branchPolicy, checkTitle, issueNumber } from "./issue.mjs";

const git = (...args) =>
  execFileSync("git", args, {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  }).trimEnd();
const ok = (...args) =>
  spawnSync("git", args, { stdio: "ignore" }).status === 0;
const remote = (name) =>
  git("rev-parse", "--verify", "refs/remotes/origin/" + name + "^{commit}");
const ancestor = (a, b) => ok("merge-base", "--is-ancestor", a, b);

function checkRange(route, base, head) {
  const { type, id } = route;
  // A release promotes an existing reviewed snapshot. No relabeling older work.
  if (type === "release") {
    assert(
      git("rev-list", "--first-parent", remote("develop"))
        .split("\n")
        .includes(head),
      "Release must point to a first-parent snapshot of origin/develop",
    );
    assert(
      ok("diff", "--quiet", head + "..." + base),
      "Sync outstanding main changes into develop first",
    );
    return;
  }
  assert(
    ancestor(base, head),
    "Merge the current PR target into the task branch first",
  );
  if (type === "sync") {
    const main = remote("main");
    assert(ancestor(main, head), "Sync must include origin/main");
    assert(
      git(
        "rev-list",
        "--no-merges",
        "--count",
        head,
        "^" + base,
        "^" + main,
      ) === "0",
      "Sync must not introduce unrelated commits",
    );
    return;
  }
  if (type === "hotfix") {
    const common = git("merge-base", "--all", head, remote("develop")).split(
      "\n",
    );
    assert(
      common.every((sha) => ancestor(sha, base)),
      "Hotfix must not contain unreleased develop changes",
    );
  }
  // Exclude the base history, including any already reviewed commits merged into the head.
  const records = git(
    "log",
    "--no-merges",
    "-z",
    "--format=%H%x00%B",
    base + ".." + head,
  ).split("\0");
  for (let i = 0; i + 1 < records.length; i += 2) {
    try {
      checkTitle(records[i + 1].split(/\r?\n/, 1)[0], id);
    } catch (error) {
      throw Error(records[i].slice(0, 12) + " · " + error.message);
    }
  }
}

function run(mode, file) {
  const pr =
    mode === "--pr"
      ? JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH, "utf8"))
          .pull_request
      : null;
  if (mode === "--pr") {
    issueNumber(pr);
    for (const sha of [pr.head.sha, pr.base.sha])
      assert(/^[a-f0-9]{40}$/.test(sha), "Invalid PR SHA");
  }
  const branch = pr ? pr.head.ref : git("branch", "--show-current");
  const route = branchPolicy(branch);
  assert(
    route,
    "Create an issue first and use a task branch such as feat/23-guest-session",
  );
  if (mode === "--message") {
    if (ok("rev-parse", "--verify", "--quiet", "MERGE_HEAD")) return;
    assert(
      !["sync", "release"].includes(route.type),
      "Use a task branch for new work",
    );
    checkTitle(readFileSync(file, "utf8").split(/\r?\n/, 1)[0], route.id);
    return;
  }
  assert(!mode || mode === "--pr", "Use make git-check on your task branch");
  const base = pr ? pr.base.sha : remote(route.base);
  const head = pr ? pr.head.sha : git("rev-parse", "HEAD");
  checkRange(route, base, head);
  console.log(
    "Git checks OK · #" +
      route.id +
      " · " +
      route.from +
      " → " +
      branch +
      " → " +
      route.base,
  );
}

try {
  run(process.argv[2], process.argv[3]);
} catch (error) {
  console.error(
    error instanceof assert.AssertionError ||
      error.message.match(/^[a-f0-9]{12} · /)
      ? error.message
      : "Cannot check Git history. Fetch the target refs and full history, then retry.",
  );
  process.exitCode = 1;
}
