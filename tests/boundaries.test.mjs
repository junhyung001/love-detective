import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { publicTree } from "../harness/scripts/guard.mjs";
import { validatePack, releaseMinimum } from "../harness/scripts/content.mjs";

test("reject fixture hints, embedded solutions and copied files in public tree", () => {
  const tmp = mkdtempSync(join(tmpdir(), "love-public-"));
  try {
    writeFileSync(join(tmp, "index.html"), "<main></main>");
    publicTree(tmp);
    for (const value of [
      "SYNTHETIC_LOCKED_01",
      '{"correctAnswerId":"a"}',
      '{"keyClueIds":[]}',
      '{"keyFactIds":[]}',
      '{"facts":[]}',
      '{"aliases":[]}',
      "GEMINI_API_KEY",
      '{"sanitizedQuestion":"x"}',
      "generativelanguage.googleapis.com",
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
    assert.equal(releaseMinimum, 10);
    writeFileSync(file, "[]");
    await assert.rejects(validatePack(tmp, releaseMinimum), /insufficient/);
    writeFileSync(
      file,
      JSON.stringify(Array(releaseMinimum).fill({ caseId: "case-0010" })),
    );
    await assert.rejects(validatePack(tmp, releaseMinimum), /duplicate/);
  } finally {
    rmSync(tmp, { recursive: true });
  }
});

test("private content CLI keeps invalid JSON fragments and paths out of diagnostics", () => {
  const dir = mkdtempSync(join(tmpdir(), "love-hidden-pack-"));
  const draft = join(dir, "approvals.json");
  try {
    writeFileSync(draft, "PRIVATE_MALFORMED_INPUT");
    for (const args of [
      ["--draft", draft],
      ["--pack", "--release"],
    ]) {
      const result = spawnSync(
        process.execPath,
        ["harness/scripts/content.mjs", ...args],
        { env: { PACK: dir }, encoding: "utf8" },
      );
      assert.equal(result.status, 1);
      assert.match(result.stderr, /Private content check failed/);
      assert.doesNotMatch(
        result.stderr + result.stdout,
        /PRIVATE_MALFORMED_INPUT|love-hidden-pack-/,
      );
    }
  } finally {
    rmSync(dir, { recursive: true });
  }
});
