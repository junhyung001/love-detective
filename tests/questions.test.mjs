import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { evaluate, estimate } from "../harness/scripts/questions.mjs";
import { json } from "../harness/scripts/schema.mjs";
import { normalized } from "../harness/scripts/content.mjs";

const labels = json("tests/fixtures/cache-evaluation.json");
test("normalization keeps time, actor, action and polarity distinct", () => {
  const original = "오늘 사진을 촬영했나요?";
  assert.equal(
    normalized("  오늘  사진을 촬영했나요? ".normalize("NFD")),
    original,
  );
  for (const other of [
    "어제 사진을 촬영했나요?",
    "오늘 사진을 전송했나요?",
    "오늘 사진을 촬영하지 않았나요?",
    "오늘 제가 사진을 촬영했나요?",
  ])
    assert.notEqual(normalized(other), normalized(original));
});
test("count only correct local mappings, abstentions never improve coverage", () => {
  assert.deepEqual(evaluate(labels), {
    cases: 1,
    samples: 4,
    answerable: 3,
    correct: 2,
    misses: 1,
    abstained: 1,
    falseHits: 0,
    coverage: 2 / 3,
    precision: 1,
  });
  const rows = structuredClone(labels);
  rows[0].local = rows[1].expected;
  rows[3].local = rows[0].expected;
  const bad = evaluate(rows);
  assert.equal(bad.falseHits, 2);
  assert.equal(bad.precision, 1 / 3);
  assert.equal(bad.coverage, 1 / 3);
  assert.equal(evaluate([rows[2]]).precision, null);
});
test("case versions isolated, no raw text or ambiguous sample identifiers", () => {
  const record = labels[0];
  for (const changed of [
    { sample: 0 },
    { version: 0 },
    { question: "private" },
    { local: "fact-9" },
    { expected: "" },
    { sample: 1.5 },
    { caseId: "bad" },
    { local: ["fact-1746"] },
  ])
    assert.throws(() => evaluate([{ ...record, ...changed }]));
  assert.throws(() => evaluate([record, record]));
  assert.throws(() => evaluate([labels[3]]));
  assert.equal(evaluate([record, { ...record, version: 2 }]).cases, 2);
});
test("reject false hits and malformed private data without printing its contents", () => {
  const dir = mkdtempSync(join(tmpdir(), "love-eval-"));
  try {
    const SAMPLES = join(dir, "labels.json");
    for (const body of [
      JSON.stringify([{ ...labels[0], local: "fact-1234" }]),
      "invalid-private-input",
    ]) {
      writeFileSync(SAMPLES, body);
      const r = spawnSync(process.execPath, ["harness/scripts/questions.mjs"], {
        env: { SAMPLES },
        encoding: "utf8",
      });
      assert.equal(r.status, 1);
      assert.doesNotMatch(
        r.stdout + r.stderr,
        /fact-1234|invalid-private-input/,
      );
    }
  } finally {
    rmSync(dir, { recursive: true });
  }
});
test("peak RPM, TPM and daily calls are independent of turn caps and game time", () => {
  const inputs = { peak: 400, daily: 20000, tokens: 1000, hitPercent: 95 };
  assert.deepEqual(estimate(inputs), {
    rpm: 20,
    tpm: 20000,
    rpd: 1000,
    atOrAboveReference: { rpm: false, tpm: false, rpd: false },
  });
  const limits = (other) =>
    estimate({ ...inputs, ...other }).atOrAboveReference;
  assert.deepEqual(limits({ hitPercent: 80 }), {
    rpm: false,
    tpm: true,
    rpd: false,
  });
  assert.deepEqual(limits({ peak: 4000, tokens: 100 }), {
    rpm: true,
    tpm: false,
    rpd: false,
  });
  assert.deepEqual(limits({ daily: 200000 }), {
    rpm: false,
    tpm: false,
    rpd: true,
  });
  assert.equal(estimate({ ...inputs, peak: 1 }).rpm, 1);
  assert.equal(estimate({ ...inputs, hitPercent: 100 }).rpd, 0);
  for (const changed of [
    { peak: -1 },
    { peak: 1.5 },
    { daily: 1 },
    { tokens: 0 },
    { hitPercent: 101 },
    { hitPercent: NaN },
  ])
    assert.throws(() => estimate({ ...inputs, ...changed }));
});
