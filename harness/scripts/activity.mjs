// Public issue/PR state is authoritative. This file records observations, never approvals.
import { execFileSync } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import {
  appendFileSync,
  existsSync,
  lstatSync,
  mkdirSync,
  readFileSync,
  readlinkSync,
} from "node:fs";
import { pathToFileURL } from "node:url";
import assert from "node:assert/strict";
import { branchIssue, checkIssue, checkIssueLink } from "./issue.mjs";

const repo = "junhyung001/love-detective";
const journal = ".tmp/harness/events.jsonl";
const git = (...args) =>
  execFileSync("git", args, {
    encoding: "utf8",
    maxBuffer: 8 * 1024 * 1024,
  }).trimEnd();
const phases = [
  "BACKLOG",
  "READY",
  "IN_PROGRESS",
  "VERIFY",
  "REVIEW",
  "BLOCKED",
  "DONE",
  "UNKNOWN",
  "CHECK_REQUIRED",
];
const stages = [
  "lint",
  "validate-content",
  "question-audit",
  "test",
  "build",
  "integration",
  "e2e",
];
const positive = (n) => Number.isSafeInteger(n) && n > 0;
const sha = (s) => typeof s === "string" && /^[a-f0-9]{40}$/.test(s);

export function snapshot() {
  const head = git("rev-parse", "HEAD");
  const branch = git("branch", "--show-current");
  const digest = createHash("sha256");
  // Include untracked source and file modes. Do not persist paths, diffs, or command output.
  for (const name of git(
    "ls-files",
    "--cached",
    "--others",
    "--exclude-standard",
    "-z",
  )
    .split("\0")
    .filter(Boolean)
    .sort()) {
    if (name.startsWith(".tmp/")) continue;
    const stat = lstatSync(name, { throwIfNoEntry: false });
    const data = !stat
      ? ""
      : stat.isSymbolicLink()
        ? readlinkSync(name)
        : stat.isFile()
          ? readFileSync(name)
          : "";
    digest.update(
      JSON.stringify([
        name,
        stat?.mode,
        createHash("sha256").update(data).digest("hex"),
      ]),
    );
  }
  return {
    head,
    tree: digest.digest("hex"),
    issue: Number(branchIssue(branch)) || null,
  };
}
export function sameVersion(record, current) {
  return (
    !!record &&
    record.issue === current.issue &&
    record.head === current.head &&
    record.tree === current.tree
  );
}

export function observation(number, issue, pulls) {
  assert(
    positive(number) &&
      issue.number === number &&
      !issue.pull_request &&
      ["open", "closed"].includes(issue.state),
  );
  const matches = [
    ...(issue.body ?? "").matchAll(/^상태[ \t]+([A-Z_]+)(?:[ \t].*)?\r?$/gm),
  ];
  let phase =
    matches.length === 1 && phases.includes(matches[0][1])
      ? matches[0][1]
      : "UNKNOWN";
  const candidates = pulls.filter(
    (p) =>
      p.head?.repo?.full_name === repo &&
      branchIssue(p.head?.ref) === String(number),
  );
  const pull = candidates[0];
  if (pull) {
    assert(
      positive(pull.number) &&
        sha(pull.head.sha) &&
        ["open", "closed"].includes(pull.state),
    );
    try {
      // Only the already merged bootstrap PR predates the two-branch rules.
      const bootstrap =
        number === 1 &&
        pull.number === 2 &&
        pull.state === "closed" &&
        pull.merged_at &&
        pull.base?.ref === "main" &&
        pull.head.ref === "chore/1-development-harness";
      if (bootstrap) checkIssueLink(pull, issue);
      else checkIssue(pull, issue);
    } catch {
      phase = "CHECK_REQUIRED";
    }
  }
  const prState =
    pull?.state === "closed" && pull.merged_at
      ? "merged"
      : (pull?.state ?? "unknown");
  if (
    candidates.length > 1 ||
    (phase === "DONE" && (issue.state !== "closed" || prState !== "merged"))
  )
    phase = "CHECK_REQUIRED";
  return {
    kind: "issue",
    issue: number,
    phase,
    state: issue.state,
    pr: pull?.number ?? null,
    prState,
    base: ["main", "develop"].includes(pull?.base?.ref) ? pull.base.ref : null,
    head: pull?.head.sha ?? null,
  };
}

async function github(path) {
  const res = await fetch("https://api.github.com/repos/" + repo + "/" + path, {
    headers: {
      "User-Agent": "love-detective-harness",
      Accept: "application/vnd.github+json",
    },
    redirect: "error",
    signal: AbortSignal.timeout(7000),
  });
  if (!res.ok) throw Error("GitHub unavailable");
  return res.json();
}
export async function observe(number, branch, request = github) {
  assert(positive(number));
  const params = new URLSearchParams({
    state: "all",
    per_page: "100",
  });
  if (branchIssue(branch) === String(number))
    params.set("head", repo.split("/")[0] + ":" + branch);
  const [issue, pulls] = await Promise.all([
    request("issues/" + number),
    request("pulls?" + params),
  ]);
  return observation(number, issue, pulls);
}

function validate(row) {
  assert(
    row &&
      typeof row.time === "string" &&
      new Date(row.time).toISOString() === row.time,
  );
  if (row.kind === "issue") {
    assert(
      positive(row.issue) &&
        phases.includes(row.phase) &&
        ["open", "closed"].includes(row.state),
    );
    assert(["open", "closed", "merged", "unknown"].includes(row.prState));
    assert(row.base == null || ["main", "develop"].includes(row.base));
    assert(
      row.pr === null ? row.head === null : positive(row.pr) && sha(row.head),
    );
  } else {
    assert(["STARTED", "PASS", "FAIL", "CHANGED"].includes(row.kind));
    assert(row.issue === null || positive(row.issue));
    assert(
      sha(row.head) &&
        /^[a-f0-9]{64}$/.test(row.tree) &&
        /^[a-f0-9-]{36}$/.test(row.run),
    );
    assert(row.stage === null || stages.includes(row.stage));
  }
  return row;
}
function checkPath() {
  for (const dir of [".tmp", ".tmp/harness"]) {
    const stat = lstatSync(dir, { throwIfNoEntry: false });
    if (stat) assert(stat.isDirectory());
  }
  const st = lstatSync(journal, { throwIfNoEntry: false });
  if (st) assert(st.isFile() && st.nlink === 1);
}
function history() {
  checkPath();
  if (!existsSync(journal)) return [];
  return readFileSync(journal, "utf8")
    .split("\n")
    .filter(Boolean)
    .map((s) => validate(JSON.parse(s)));
}
function append(event) {
  checkPath();
  mkdirSync(".tmp/harness", { recursive: true, mode: 0o700 });
  const row = validate({ ...event, time: new Date().toISOString() });
  appendFileSync(journal, JSON.stringify(row) + "\n", { mode: 0o600 });
  return row;
}
function describe(row) {
  const prefix = row.time + " " + (row.issue ? "#" + row.issue : "HEAD");
  if (row.kind === "issue")
    return (
      prefix +
      " " +
      row.state +
      " / " +
      row.phase +
      " / " +
      (row.pr
        ? "PR #" +
          row.pr +
          " " +
          row.prState +
          " " +
          row.head.slice(0, 12) +
          (row.base ? " → " + row.base : "")
        : "PR 미확인")
    );
  return (
    prefix +
    " " +
    row.head.slice(0, 12) +
    " verify " +
    row.kind +
    (row.stage ? " (" + row.stage + ")" : "")
  );
}

export function verification(rows, current) {
  const run = rows.findLast(
    (r) => r.kind === "STARTED" && r.issue === current.issue,
  );
  if (!run) return "NOT_RUN";
  const last = rows.findLast((r) => r.run === run.run);
  if (!sameVersion(run, current) || last.kind === "CHANGED")
    return "STALE · 커밋 또는 파일 변경";
  return last.kind === "STARTED"
    ? "미종료 · 실행 중 또는 중단"
    : last.kind + (last.stage ? " (" + last.stage + ")" : "");
}

async function main([mode, id, stage, code]) {
  const current = snapshot();
  if (mode === "begin") {
    const run = randomUUID();
    append({ ...current, kind: "STARTED", run, stage: null });
    console.log(run);
  } else if (mode === "end") {
    const start = history().findLast((r) => r.run === id);
    assert(
      start?.kind === "STARTED" && stages.includes(stage) && /^\d+$/.test(code),
    );
    assert(code !== "0" || stage === stages.at(-1));
    const kind =
      code !== "0" ? "FAIL" : sameVersion(start, current) ? "PASS" : "CHANGED";
    append({ ...start, kind, stage: kind === "PASS" ? null : stage });
    if (kind === "CHANGED") throw Error("source changed");
  } else if (mode === "log") {
    const number = process.env.ISSUE ? Number(process.env.ISSUE) : null;
    if (number !== null) assert(positive(number));
    const rows = history().filter((row) => !number || row.issue === number);
    console.log("로컬 관측·검증 기록 (UTC, 최근 20건)");
    console.log(rows.slice(-20).map(describe).join("\n") || "기록 없음");
    console.log("Git에 남은 하네스 변경 (현재 브랜치, 최근 5건)");
    console.log(
      git(
        "log",
        "-5",
        "--format=%cs %h %s",
        "--",
        "harness",
        "AGENTS.md",
        "Makefile",
        "docs/AUDIT.md",
        ".github",
      ) || "기록 없음",
    );
  } else {
    assert(mode === "status");
    const branch = git("branch", "--show-current");
    const number = process.env.ISSUE
      ? Number(process.env.ISSUE)
      : current.issue;
    const rows = history();
    console.log(
      (branch || "detached") +
        " " +
        current.head.slice(0, 12) +
        " " +
        (git("status", "--porcelain") ? "변경 있음" : "clean"),
    );
    console.log("현재 작업 트리 검증 · " + verification(rows, current));
    if (!number && !process.env.ISSUE)
      return console.log(
        "이슈 번호 없는 브랜치 · make status ISSUE=1 형식으로 지정하세요.",
      );
    assert(positive(number));
    let fresh;
    if (process.env.OFFLINE !== "1") {
      try {
        fresh = await observe(number, branch);
      } catch {
        console.log("GitHub 조회 불가 · 최신 상태 미확인");
      }
    }
    const row = fresh
      ? append(fresh)
      : rows.findLast((r) => r.kind === "issue" && r.issue === number);
    console.log(
      (fresh ? "GitHub · " : "로컬 마지막 확인 · ") +
        (row ? describe(row) : "#" + number + " UNKNOWN"),
    );
    if (row?.pr && row.head !== current.head)
      console.log("로컬 HEAD와 관측한 PR 커밋이 다릅니다.");
    console.log("https://github.com/" + repo + "/issues/" + number);
    if (row?.pr) console.log("https://github.com/" + repo + "/pull/" + row.pr);
  }
}
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  main(process.argv.slice(2)).catch(() => {
    console.error(
      "하네스 기록 확인 실패 · Git 상태, 이슈 번호, 로컬 이력 형식과 권한, 검증 중 파일 변경을 확인하세요.",
    );
    process.exitCode = 1;
  });
}
