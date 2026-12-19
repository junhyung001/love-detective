import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import {
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

function fixture(t) {
  const cwd = mkdtempSync(join(tmpdir(), "love-policy-"));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const env = {
    ...process.env,
    GIT_CONFIG_GLOBAL: "/dev/null",
    GIT_CONFIG_NOSYSTEM: "1",
    GITHUB_EVENT_PATH: join(cwd, "event.json"),
    MAKEFLAGS: "",
  };
  const opts = { cwd, env, encoding: "utf8", stdio: "pipe" };
  const git = (...args) => execFileSync("git", args, opts).trim();
  const check = (...args) =>
    execFileSync(
      process.execPath,
      ["harness/scripts/commits.mjs", ...args],
      opts,
    );
  const rejected = (command, args, pattern) => {
    const res = spawnSync(command, args, opts);
    assert.notEqual(res.status, 0);
    assert.match(res.stderr, pattern);
  };
  const fails = (pattern, ...args) =>
    rejected(
      process.execPath,
      ["harness/scripts/commits.mjs", ...args],
      pattern,
    );
  const ref = (name) =>
    git("update-ref", "refs/remotes/origin/" + name, "HEAD");
  const commit = (name, msg) => {
    writeFileSync(join(cwd, name), name);
    git("add", "--", name);
    git("commit", "-qm", msg);
  };
  const hooks = () => execFileSync("make", ["hooks"], opts);
  git("init", "-q", "--initial-branch=main");
  git("config", "user.name", "Fixture");
  git("config", "user.email", "fixture@example.test");
  for (const dir of ["harness/scripts", "harness/hooks"])
    mkdirSync(join(cwd, dir), { recursive: true });
  for (const name of [
    "Makefile",
    "harness/scripts/issue.mjs",
    "harness/scripts/commits.mjs",
    "harness/hooks/commit-msg",
  ])
    copyFileSync(name, join(cwd, name));
  commit("base", "legacy history without an issue number");
  ref("main");
  ref("develop");
  return { cwd, env, git, ref, commit, check, fails, hooks, rejected };
}

test("commit-msg blocks direct work and wrong issues without overwriting custom hooks", (t) => {
  const { git, cwd, hooks, rejected, check } = fixture(t);
  hooks();
  hooks();
  const args = ["commit", "--allow-empty", "-m"];
  rejected("git", [...args, "chore: direct (#3)"], /task branch/);
  git("switch", "-qc", "feat/3-new-session");
  for (const bad of ["feat: wrong (#4)", "fixup! correction", "Merge fake"])
    rejected("git", [...args, bad], /Use type/);
  git(
    ...args,
    "feat(session): 세션 발급 (#3)",
    "-m",
    "본문은 자유롭게 작성한다.",
  );
  assert.match(check(), /Git checks OK/);
  const hook = join(cwd, ".git/hooks/commit-msg");
  writeFileSync(hook, "custom");
  rejected("make", ["hooks"], /Existing commit-msg/);
  assert.equal(readFileSync(hook, "utf8"), "custom");
  git("config", "core.hooksPath", "other");
  rejected("make", ["hooks"], /Existing core.hooksPath/);
});

test("PR range uses the event head, skips old history and rejects a bad intermediate commit", (t) => {
  const { git, env, commit, check, fails } = fixture(t);
  const ref = "fix/8-stale-session";
  git("switch", "-qc", ref);
  commit("valid", "fix: session 갱신 (#8)");
  const pr = {
    base: { ref: "develop", sha: git("rev-parse", "origin/develop") },
    head: { ref, sha: git("rev-parse", "HEAD") },
    title: "fix: 세션 갱신 (#8)",
    body: "Closes #8",
  };
  const event = () =>
    writeFileSync(env.GITHUB_EVENT_PATH, JSON.stringify({ pull_request: pr }));
  event();
  commit("wrong", "test: 다른 이슈 (#9)");
  commit("last", "test: 세션 검증 (#8)");
  assert.match(check("--pr"), /Git checks OK/);
  fails(/Use type/);
  pr.head.sha = git("rev-parse", "HEAD");
  event();
  git("switch", "-q", "--detach", "origin/main");
  fails(/Use type/, "--pr");
});

test("release promotion, isolated hotfix and sync preserve history across two releases", (t) => {
  const { git, ref, commit, check, fails, hooks, rejected } = fixture(t);
  git("switch", "-qc", "feat/10-session");
  commit("session", "feat: session (#10)");
  git("switch", "-qc", "develop", "origin/develop");
  git(
    "merge",
    "-q",
    "--no-ff",
    "feat/10-session",
    "-m",
    "Merge the full reviewed change",
  );
  ref("develop");
  git("switch", "-qc", "release/11-v0-1-0", "feat/10-session");
  fails(/first-parent/);
  git("merge", "-q", "--ff-only", "origin/develop");
  assert.match(check(), /→ main/);
  git("switch", "-q", "main");
  git("merge", "-q", "--no-ff", "release/11-v0-1-0", "-m", "Merge release #11");
  ref("main");
  git("switch", "-qc", "feat/12-lobby", "origin/develop");
  commit("lobby", "feat: lobby (#12)");
  ref("develop");
  git("switch", "-qc", "release/13-v0-2-0");
  assert.match(check(), /→ main/);
  commit("unreviewed", "chore: unreviewed patch (#13)");
  fails(/origin\/develop/);
  git("switch", "-qc", "hotfix/14-cookie", "origin/main");
  commit("cookie", "fix: cookie (#14)");
  assert.match(check(), /→ main/);
  git("switch", "-qc", "hotfix/15-wrong");
  git(
    "merge",
    "-q",
    "--no-ff",
    "origin/develop",
    "-m",
    "Merge unreleased work",
  );
  fails(/unreleased/);
  git("switch", "-q", "hotfix/14-cookie");
  ref("main");
  git("switch", "-qc", "release/16-v0-2-1", "origin/develop");
  fails(/Sync outstanding/);
  git("switch", "-qc", "sync/17-cookie");
  fails(/include origin\/main/);
  hooks();
  rejected(
    "git",
    ["commit", "--allow-empty", "-m", "chore: unrelated (#17)"],
    /task branch/,
  );
  git("merge", "-q", "--no-ff", "origin/main", "-m", "Merge the approved fix");
  assert.match(check(), /→ develop/);
  ref("develop");
  git("switch", "-qc", "release/18-v0-2-2");
  assert.match(check(), /→ main/);
});
