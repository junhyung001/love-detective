import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";
import { read, yaml } from "./schema.mjs";
const checks = {
  Backend: "make test && make integration",
  Frontend: "make e2e",
  Content: "make check-pack PACK=/private/path",
  QA: "make verify",
  Reviewer: "read-only diff and evidence",
  Owner: "explicit human decision",
  Lead: "make lint && make contracts",
};

export function auditPlan({ tasks, roles, implementation }) {
  assert(
    implementation?.model && implementation.reasoningEffort,
    "missing implementation model or reasoning effort",
  );
  const prd = read("docs/product/PRD.md");
  const complete = new Map();
  for (const t of tasks) {
    assert(
      /^[A-Z]{2}-\d\d$/.test(t.id) && !complete.has(t.id),
      "bad or duplicate task",
    );
    assert(
      roles[t.role] && checks[t.role] && t.accept.length > 10 && t.title.trim(),
      "incomplete task " + t.id,
    );
    assert(prd.includes(`|${t.req}|`), "unknown requirement " + t.req);
    assert(["P0", "P1", "P2"].includes(t.priority));
    if (t.priority !== "P2") assert(t.day >= 18 && t.day <= 31 && t.hours > 0);
    if (t.priority === "P0") assert(t.day <= 24);
    assert(new Set(t.needs).size === t.needs.length);
    for (const dep of t.needs) {
      const parent = complete.get(dep);
      assert(parent, `missing dependency or cycle: ${dep} -> ${t.id}`);
      assert(
        (parent.day ?? 99) <= (t.day ?? 99) && parent.priority <= t.priority,
        "priority or schedule inversion " + t.id,
      );
    }
    complete.set(t.id, t);
  }
  const chain = new Set();
  function visit(id) {
    chain.add(id);
    for (const dep of complete.get(id).needs) if (!chain.has(dep)) visit(dep);
  }
  visit("RL-02");
  for (const t of tasks)
    if (t.priority === "P0") assert(chain.has(t.id), "unlinked P0: " + t.id);
  for (const id of prd.matchAll(/^\|([FN]\d+)\|/gm))
    assert(
      tasks.some((t) => t.req === id[1] && t.priority === "P0"),
      "missing P0 coverage: " + id[1],
    );
  return complete;
}
export function graph(tasks) {
  const lines = ["flowchart TD"];
  for (const t of tasks) {
    const id = t.id.replace("-", "_");
    lines.push(`  ${id}["${t.id} · ${t.title}"]`);
    for (const dep of t.needs)
      lines.push(`  ${dep.replace("-", "_")} --> ${id}`);
  }
  return lines.join("\n") + "\n";
}
if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const plan = yaml("harness/backlog.yaml");
  const tasks = auditPlan(plan);
  const mode = process.argv[2];
  if (mode === "graph") process.stdout.write(graph(plan.tasks));
  else if (mode === "brief") {
    const t = tasks.get(process.env.TASK);
    assert(t, "Use make brief TASK=BE-04 (plan ID)");
    console.log(
      [
        t.id + " " + t.title + " / " + t.priority + " / " + t.req,
        "먼저 GitHub 이슈 URL과 기준 SHA를 확인한다. 계획 ID는 이슈 번호가 아니다.",
        "make status와 make log로 이전 검증과 변경을 확인한다. 개인 기록은 커밋하지 않는다.",
        "일반 작업은 develop에서 분기해 develop으로 PR. release·hotfix는 main 대상, sync는 develop 대상이다.",
        "커밋·PR 제목은 type: 요약 (#이슈번호). git fetch origin 후 make git-check로 확인한다.",
        "의존 PR 병합 확인: " + (t.needs.join(", ") || "없음"),
        "담당: " + t.role + " / 허용 범위: " + plan.roles[t.role],
        ...(["Backend", "Frontend"].includes(t.role)
          ? [
              `기능 구현 모델 · ${plan.implementation.model} (${plan.implementation.reasoningEffort})`,
            ]
          : []),
        "필독: AGENTS.md, harness/WORKFLOW.md, docs/product/GAME_RULES.md, 대상 폴더 지침·계약",
        "수용 조건: " + t.accept,
        "기본 확인: " +
          checks[t.role] +
          " / 인수 시험은 docs/engineering/TESTING.md에서 추가한다.",
        "금지: 승인 없는 비용·배포·범위 변경. 차단 시 원인과 필요한 결정을 기록한다.",
        "인계: 이슈, SHA, diff, 실제 실행 명령·관찰값, 실패·미실행, 위험, 롤백, 소유자 검수 대기.",
      ].join("\n"),
    );
  } else {
    assert.equal(
      graph(plan.tasks),
      read("harness/dependencies.mmd"),
      "refresh via make graph",
    );
    console.log(
      `${tasks.size} tasks, ordered DAG, P0 scope and release dependencies OK`,
    );
    for (let day = 18; day <= 31; day++) {
      const dayTasks = plan.tasks.filter((t) => t.day === day);
      assert(dayTasks.length);
      console.log(
        `12/${day} ~${dayTasks.reduce((sum, t) => sum + t.hours, 0)}h ${dayTasks.map((t) => t.id).join(" ")}`,
      );
    }
  }
}
