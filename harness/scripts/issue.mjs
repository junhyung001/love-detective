import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";
import { readFileSync } from "node:fs";

const types = new Set([
  "feat",
  "fix",
  "docs",
  "test",
  "refactor",
  "perf",
  "style",
  "build",
  "ci",
  "chore",
  "revert",
]);

export function branchPolicy(branch) {
  const parts = /^([a-z]+)\/([1-9][0-9]*)-[a-z0-9]+(?:-[a-z0-9]+)*$/.exec(
    branch,
  );
  if (!parts) return;
  const [, type, id] = parts;
  if (!types.has(type) && !["hotfix", "release", "sync"].includes(type)) return;
  const base = ["hotfix", "release"].includes(type) ? "main" : "develop";
  return { type, id, base, from: type === "hotfix" ? "main" : "develop" };
}

export function branchIssue(branch) {
  return branchPolicy(branch)?.id;
}

export function checkTitle(title, id) {
  const match =
    /^([a-z]+)(?:\([a-z0-9]+(?:-[a-z0-9]+)*\))?: (\S(?:.*\S)?) \(#([1-9][0-9]*)\)$/u.exec(
      title,
    );
  assert(
    match &&
      types.has(match[1]) &&
      /[\p{L}\p{N}]/u.test(match[2]) &&
      !/\(#[0-9]+\)/.test(match[2]) &&
      match[3] === id,
    "Use type: summary (#issue) or type(scope): summary (#issue) with the branch issue",
  );
  return match[1];
}

export function issueNumber(pr) {
  const route = branchPolicy(pr.head.ref);
  assert(route, "Use type/123-slug branch");
  assert(
    pr.base.ref === route.base,
    "Target " + route.base + " for this branch type",
  );
  checkTitle(pr.title, route.id);
  return route.id;
}

export function checkIssueLink(pr, issue) {
  const id = branchIssue(pr.head.ref);
  const links = [
    ...(pr.body ?? "").matchAll(/^Closes #([1-9][0-9]*)[ \t]*\r?$/gim),
  ];
  assert(
    links.length === 1 && links[0][1] === id,
    "Require one matching Closes #number line in PR",
  );
  assert(
    !issue.pull_request && issue.number === Number(id),
    "Link an issue, not another PR",
  );
  assert(
    Date.parse(issue.created_at) < Date.parse(pr.created_at),
    "Issue must predate PR",
  );
}
export function checkIssue(pr, issue) {
  issueNumber(pr);
  checkIssueLink(pr, issue);
}
if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { pull_request: pr } = JSON.parse(
    readFileSync(process.env.GITHUB_EVENT_PATH, "utf8"),
  );
  const number = issueNumber(pr);
  const res = await fetch(
    `https://api.github.com/repos/${process.env.GITHUB_REPOSITORY}/issues/${number}`,
    {
      headers: {
        Authorization: "Bearer " + process.env.GITHUB_TOKEN,
        Accept: "application/vnd.github+json",
      },
      redirect: "error",
      signal: AbortSignal.timeout(15000),
    },
  );
  assert(res.ok, "Cannot confirm GitHub issue: " + res.status);
  checkIssueLink(pr, await res.json());
  console.log("Existing earlier issue confirmed: #" + number);
}
