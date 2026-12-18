import assert from "node:assert/strict";
import { test } from "node:test";
import { execFileSync } from "node:child_process";
import { auditPlan } from "../harness/scripts/plan.mjs";
import { checkIssue } from "../harness/scripts/issue.mjs";
import { read, yaml } from "../harness/scripts/schema.mjs";

test("single earlier issue matching PR branch", () => {
  const pr = {
    base: { ref: "main" },
    head: { ref: "chore/1-development-harness" },
    body: "Closes #1\r\n\r\n## 결과",
    created_at: "2026-12-12T05:00:00Z",
  };
  const issue = { number: 1, created_at: "2026-12-12T04:00:00Z" };
  checkIssue(pr, issue);
  for (const change of [
    { head: { ref: "main" } },
    { body: "Closes #2" },
    { body: "" },
    { body: "Closes #1\nCloses #2" },
    { base: { ref: "dev" } },
  ])
    assert.throws(() => checkIssue({ ...pr, ...change }, issue));
  assert.throws(() => checkIssue(pr, { ...issue, pull_request: {} }));
  assert.throws(() => checkIssue(pr, { ...issue, created_at: pr.created_at }));
});

test("no missing or cyclic dependencies and every P0 reaches release", () => {
  const plan = yaml("harness/backlog.yaml");
  auditPlan(plan);
  for (const dep of ["PL-01", "BE-01", "ZZ-99"]) {
    const invalid = structuredClone(plan);
    invalid.tasks[0].needs = [dep];
    assert.throws(() => auditPlan(invalid));
  }
  const invalid = structuredClone(plan);
  invalid.tasks.find((t) => t.id === "RL-01").needs = ["CT-06"];
  assert.throws(() => auditPlan(invalid));
});

test("feature briefs use the approved Luna default and leave independent review and release decisions separate", () => {
  const brief = (task) =>
    execFileSync(process.execPath, ["harness/scripts/plan.mjs", "brief"], {
      env: { ...process.env, TASK: task },
      encoding: "utf8",
    });
  const plan = yaml("harness/backlog.yaml");
  assert.deepEqual(plan.implementation, {
    model: "gpt-6-luna",
    reasoningEffort: "medium",
  });
  assert.throws(
    () => auditPlan({ ...plan, implementation: undefined }),
    /missing implementation model/,
  );
  assert(read("AGENTS.md").includes("`gpt-6-luna`"));
  const role = read("harness/ROLES.md")
    .split("\n")
    .find((line) => line.startsWith("|서버·화면 기능 구현"));
  assert(role?.includes("`gpt-6-luna` medium"));
  for (const task of ["BE-04", "FE-01"])
    assert.match(brief(task), /기능 구현 모델 · gpt-6-luna \(medium\)/);
  for (const task of ["PL-01", "CT-01", "QA-01", "RL-01", "RL-02"])
    assert.doesNotMatch(brief(task), /기능 구현 모델/);
});
