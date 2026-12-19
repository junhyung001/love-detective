import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import {
  appendFileSync,
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  observation,
  observe,
  verification,
} from "../harness/scripts/activity.mjs";
import { localRecord } from "../harness/scripts/guard.mjs";

const issue = {
  number: 1,
  state: "open",
  body: "private-content\n상태 VERIFY · 소유자 확인",
  created_at: "2026-12-12T00:00:00Z",
};
const pr = {
  number: 2,
  head: {
    repo: { full_name: "junhyung001/love-detective" },
    ref: "chore/1-harness",
    sha: "a".repeat(40),
  },
  base: { ref: "develop" },
  title: "chore: 개발 하네스 정리 (#1)",
  body: "Closes #1\nprivate-content",
  state: "open",
  created_at: "2026-12-13T00:00:00Z",
};
const current = { head: pr.head.sha, tree: "b".repeat(64), issue: 1 };

test("status uses only the matching earlier issue and PR, without copying bodies", async () => {
  const paths = [];
  const row = await observe(1, pr.head.ref, async (path) => {
    paths.push(path);
    return path === "issues/1" ? issue : [pr];
  });
  assert.deepEqual(row, {
    kind: "issue",
    issue: 1,
    phase: "VERIFY",
    state: "open",
    pr: 2,
    prState: "open",
    base: "develop",
    head: pr.head.sha,
  });
  assert.equal(paths.length, 2);
  assert.doesNotMatch(paths[1], /base=/);
  assert.match(paths[1], /^pulls\?.*head=junhyung001%3Achore%2F1-harness/);
  assert.throws(() => observation(1, { ...issue, pull_request: {} }, []));
  assert.throws(() => observation(2, issue, []));
  assert.equal(observation(1, issue, []).pr, null);
  assert.equal(
    observation(1, { ...issue, body: "상태 READY\n상태 DONE" }, [pr]).phase,
    "UNKNOWN",
  );
  assert.equal(
    observation(1, issue, [{ ...pr, body: "Closes #9" }]).phase,
    "CHECK_REQUIRED",
  );
  assert.equal(
    observation(1, issue, [
      { ...pr, head: { ...pr.head, repo: { full_name: "other/fork" } } },
    ]).pr,
    null,
  );
});

test("a live PR, closed unmerged PR or missing evidence cannot produce DONE", () => {
  const done = { ...issue, state: "closed", body: "상태 DONE" };
  const merged = { ...pr, state: "closed", merged_at: "2026-12-15T00:00:00Z" };
  for (const rows of [[], [pr], [{ ...pr, state: "closed" }], [pr, merged]]) {
    assert.equal(observation(1, done, rows).phase, "CHECK_REQUIRED");
  }
  assert.equal(
    observation(1, { ...done, state: "open" }, [merged]).phase,
    "CHECK_REQUIRED",
  );
  assert.equal(observation(1, done, [merged]).phase, "DONE");
  assert.equal(
    observation(1, { ...done, body: "상태 REVIEW" }, [merged]).phase,
    "REVIEW",
  );
});

test("a new verification supersedes old runs without transferring credit across versions", () => {
  const start = { ...current, kind: "STARTED", run: "first" };
  const end = { ...start, kind: "PASS" };
  assert.equal(verification([], current), "NOT_RUN");
  assert.equal(verification([start, end], current), "PASS");
  for (const change of [{ head: "c".repeat(40) }, { tree: "d".repeat(64) }]) {
    assert.match(
      verification([start, end], { ...current, ...change }),
      /^STALE/,
    );
  }
  assert.equal(verification([start, end], { ...current, issue: 3 }), "NOT_RUN");
  assert.match(
    verification([start, { ...start, run: "second" }, end], current),
    /미종료/,
  );
  assert.match(
    verification([start, { ...end, kind: "CHANGED" }], current),
    /^STALE/,
  );
});

test("journal and log files are private even when force-staged", () => {
  for (const name of [
    ".tmp/harness/events.jsonl",
    "harness/status.json",
    "harness/LOG.md",
    "debug.log",
  ])
    assert(localRecord(name));
  for (const name of [
    "harness/scripts/activity.mjs",
    "harness/WORKFLOW.md",
    "docs/AUDIT.md",
  ])
    assert(!localRecord(name));
});

test("isolated verify records only outcomes and failure stage, with no output or secrets", () => {
  const dir = mkdtempSync(join(tmpdir(), "love-journal-"));
  const opts = {
    cwd: dir,
    encoding: "utf8",
    env: {
      PATH: process.env.PATH,
      HOME: dir,
      OFFLINE: "1",
      GIT_CONFIG_NOSYSTEM: "1",
    },
  };
  const git = (...args) => execFileSync("git", args, opts);
  const activity = (...args) =>
    execFileSync(
      process.execPath,
      ["harness/scripts/activity.mjs", ...args],
      opts,
    );
  const verify = () => spawnSync("bash", ["harness/scripts/verify.sh"], opts);
  const file = join(dir, ".tmp/harness/events.jsonl");
  try {
    // Disposable fixture repository with no remote. No writes to the real worktree.
    git("init", "-q", "--initial-branch=chore/1-test");
    mkdirSync(join(dir, "harness/scripts"), { recursive: true });
    for (const name of ["activity.mjs", "issue.mjs", "verify.sh"])
      copyFileSync(
        "harness/scripts/" + name,
        join(dir, "harness/scripts", name),
      );
    copyFileSync(".gitignore", join(dir, ".gitignore"));
    writeFileSync(
      join(dir, "Makefile"),
      "lint validate-content question-audit test build integration e2e:\n\t@echo PRIVATE_TEST_OUTPUT\n",
    );
    git("add", "--", ".gitignore", "Makefile", "harness");
    git(
      "-c",
      "user.name=Fixture",
      "-c",
      "user.email=fixture@example.test",
      "commit",
      "-q",
      "-m",
      "test fixture (#1)",
    );
    assert.match(activity("status"), /NOT_RUN/);
    const pass = verify();
    assert.equal(pass.status, 0, pass.stderr);
    assert.match(activity("status"), /검증 · PASS/);
    assert.equal(git("status", "--porcelain"), "");
    writeFileSync(join(dir, "extra.txt"), "PRIVATE_SAMPLE");
    assert.match(activity("status"), /STALE/);
    writeFileSync(
      join(dir, "Makefile"),
      "lint validate-content question-audit test build integration e2e:\n\t@echo change >> extra.txt\n",
    );
    const changed = verify();
    assert.notEqual(changed.status, 0);
    assert.doesNotMatch(changed.stdout, /Harness verified/);
    assert.match(activity("status"), /STALE/);
    assert.match(activity("log"), /verify CHANGED/);
    writeFileSync(join(dir, "Makefile"), "lint:\n\t@false\n");
    assert.notEqual(verify().status, 0);
    assert.match(activity("status"), /FAIL \(lint\)/);
    const log = activity("log");
    assert.match(log, /verify PASS/);
    assert.match(log, /verify FAIL \(lint\)/);
    assert.doesNotMatch(
      readFileSync(file, "utf8"),
      /PRIVATE_|extra\.txt|example\.test/,
    );
    appendFileSync(file, "INVALID_PRIVATE_INPUT\n");
    const broken = spawnSync(
      process.execPath,
      ["harness/scripts/activity.mjs", "status"],
      opts,
    );
    assert.notEqual(broken.status, 0);
    assert.doesNotMatch(broken.stderr + broken.stdout, /INVALID_PRIVATE_INPUT/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("status distinguishes main hotfixes, develop work, invalid targets and the historical bootstrap", () => {
  const main = { ref: "main" };
  const hotfix = {
    ...pr,
    base: main,
    head: { ...pr.head, ref: "hotfix/1-session" },
  };
  assert.equal(observation(1, issue, [hotfix]).base, "main");
  assert.equal(observation(1, issue, [hotfix]).phase, "VERIFY");
  for (const base of [main, { ref: "devlop" }])
    assert.equal(
      observation(1, issue, [{ ...pr, base }]).phase,
      "CHECK_REQUIRED",
    );
  assert.equal(observation(1, issue, [pr, hotfix]).phase, "CHECK_REQUIRED");
  const old = {
    ...pr,
    title: "Initial review",
    base: main,
    state: "closed",
    merged_at: "2026-12-18",
    head: {
      ...pr.head,
      ref: "chore/1-development-harness",
      sha: "c".repeat(40),
    },
  };
  assert.equal(observation(1, issue, [old]).phase, "VERIFY");
  assert.equal(
    observation(1, issue, [{ ...old, body: "Closes #99" }]).phase,
    "CHECK_REQUIRED",
  );
  assert.equal(
    observation(1, issue, [{ ...old, number: 5 }]).phase,
    "CHECK_REQUIRED",
  );
});
