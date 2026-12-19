import assert from "node:assert/strict";
import { test } from "node:test";
import { execFileSync } from "node:child_process";
import { auditPlan } from "../harness/scripts/plan.mjs";
import {
  branchPolicy,
  checkIssue,
  checkTitle,
} from "../harness/scripts/issue.mjs";
import { read, yaml } from "../harness/scripts/schema.mjs";

test("single earlier issue matching PR branch", () => {
  const pr = {
    base: { ref: "develop" },
    title: "chore: 개발 하네스 정리 (#1)",
    head: { ref: "chore/1-development-harness" },
    body: "Closes #1\r\n\r\n## 결과",
    created_at: "2026-12-12T05:00:00Z",
  };
  const issue = { number: 1, created_at: "2026-12-12T04:00:00Z" };
  checkIssue(pr, issue);
  for (const change of [
    { head: { ref: "main" } },
    { head: { ref: "develop" } },
    { title: "chore: 개발 하네스 정리 (#2)" },
    { title: "개발 하네스 정리" },
    { base: { ref: "main" } },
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

test("branch types route ordinary work and sync to develop, release and hotfix to main", () => {
  const regular = [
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
  ];
  for (const type of [...regular, "release", "hotfix", "sync"]) {
    const ref = type + "/23-session-timeout";
    const base = type === "hotfix" || type === "release" ? "main" : "develop";
    assert.deepEqual(branchPolicy(ref), {
      type,
      id: "23",
      base,
      from: type === "hotfix" ? "main" : "develop",
    });
    const pr = {
      title: "chore: 세션 검증 (#23)",
      head: { ref },
      body: "Closes #23",
      created_at: "2026-12-18",
    };
    const issue = { number: 23, created_at: "2026-12-17" };
    checkIssue({ ...pr, base: { ref: base } }, issue);
    assert.throws(() =>
      checkIssue(
        { ...pr, base: { ref: base === "main" ? "develop" : "main" } },
        issue,
      ),
    );
    if (regular.includes(type))
      assert.equal(checkTitle(type + "(api): 세션 갱신 (#23)", "23"), type);
  }
  for (const name of [
    "feat/no-issue",
    "devlop",
    "feat/0-slug",
    "fix/03-test",
    "release/1-",
    "feature/2-abc",
    "sync/2-x--y",
    "hotfix/1-A",
    "feat/2-two/slugs",
  ])
    assert.equal(branchPolicy(name), undefined);
});

test("reject malformed, duplicated and unrelated issue suffixes on commit and PR titles", () => {
  for (const title of [
    "new: 구현 (#3)",
    "hotfix: 수정 (#3)",
    "Fix: 수정 (#3)",
    "feat:  (#3)",
    "fix:  제목 (#3)",
    "fix:제목 (#3)",
    "test: 점검",
    "ci: 점검 (#2)",
    "ci: 점검 (#3) (#3)",
    "fix(): check (#3)",
    "docs: 문서 (#03)",
    "docs: 문서 (#3) extra",
    "Merge something",
    "fix: --- (#3)",
  ]) {
    assert.throws(() => checkTitle(title, "3"), title);
  }
  assert.equal(checkTitle("fix: 턴 계산 오류 수정 (#3)", "3"), "fix");
});

test("CI checks both targets and the actual PR commit range before builds", () => {
  const ci = yaml(".github/workflows/ci.yml");
  for (const trigger of ["push", "pull_request"])
    assert.deepEqual(ci.on[trigger].branches.slice().sort(), [
      "develop",
      "main",
    ]);
  const steps = ci.jobs.verify.steps;
  const first = steps.find((step) =>
    step.uses?.startsWith("actions/checkout@"),
  );
  assert.equal(first.with["fetch-depth"], 0);
  for (const script of [
    "node harness/scripts/issue.mjs",
    "node harness/scripts/commits.mjs --pr",
  ]) {
    const i = steps.findIndex((step) => step.run === script);
    assert(i >= 0 && i < steps.findIndex((step) => step.run === "make setup"));
    assert.equal(steps[i].if, "github.event_name == 'pull_request'");
  }
});
