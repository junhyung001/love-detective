import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";
import { readFileSync } from "node:fs";

export function branchIssue(branch) {
  const parts =
    /^(feat|fix|docs|test|chore|refactor|hotfix)\/([1-9][0-9]*)-[a-z0-9]+(?:-[a-z0-9]+)*$/.exec(
      branch,
    );
  return parts?.[2];
}
export function issueNumber(pr) {
  assert.equal(pr.base.ref, "main");
  const id = branchIssue(pr.head.ref);
  assert(id, "Use type/123-slug branch");
  const links = [
    ...(pr.body ?? "").matchAll(/^Closes #([1-9][0-9]*)[ \t]*\r?$/gim),
  ];
  assert(
    links.length === 1 && links[0][1] === id,
    "Require one matching Closes #number line in PR",
  );
  return id;
}
export function checkIssue(pr, issue) {
  assert(
    !issue.pull_request && issue.number === Number(issueNumber(pr)),
    "Link an issue, not another PR",
  );
  assert(
    Date.parse(issue.created_at) < Date.parse(pr.created_at),
    "Issue must predate PR",
  );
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
  checkIssue(pr, await res.json());
  console.log("Existing earlier issue confirmed: #" + number);
}
