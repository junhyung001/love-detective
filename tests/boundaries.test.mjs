import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { publicTree } from "../harness/scripts/guard.mjs";
import { validatePack } from "../harness/scripts/content.mjs";

test("reject fixture hints, embedded solutions and copied files in public tree", () => {
  const tmp = mkdtempSync(join(tmpdir(), "love-public-"));
  try {
    writeFileSync(join(tmp, "index.html"), "<main></main>");
    publicTree(tmp);
    for (const value of [
      "SYNTHETIC_LOCKED_01",
      '{"correctAnswerId":"a"}',
      '{"keyClueIds":[]}',
      'let x={correctAnswerId:"a"}',
    ]) {
      writeFileSync(join(tmp, "app.js"), value);
      assert.throws(() => publicTree(tmp));
    }
    writeFileSync(join(tmp, "app.js"), "");
    writeFileSync(join(tmp, "case.json"), "{}");
    assert.throws(() => publicTree(tmp));
  } finally {
    rmSync(tmp, { recursive: true });
  }
});

test("release rejects empty or duplicated review records", async () => {
  const tmp = mkdtempSync(join(tmpdir(), "love-approvals-"));
  try {
    const file = join(tmp, "approvals.json");
    writeFileSync(file, "[]");
    await assert.rejects(validatePack(tmp, 30), /insufficient/);
    writeFileSync(
      file,
      JSON.stringify(Array(30).fill({ caseId: "case-0010" })),
    );
    await assert.rejects(validatePack(tmp, 30), /duplicate/);
  } finally {
    rmSync(tmp, { recursive: true });
  }
});
