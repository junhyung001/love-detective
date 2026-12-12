import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { validateCase, webp } from "../harness/scripts/content.mjs";
import { json } from "../harness/scripts/schema.mjs";

const fixture = () => json("tests/fixtures/case.json");
test("synthetic private case is internally consistent", () =>
  validateCase(fixture()));
for (const [reason, mutate] of Object.entries({
  duplicateClue: (c) => (c.clues[2].clueId = "clue-01"),
  duplicateAnswer: (c) => (c.answers[1].answerId = "a"),
  duplicateText: (c) => (c.answers[1].text = c.answers[0].text),
  badReference: (c) => (c.solution.keyClueIds[0] = "clue-09"),
  extraKey: (c) => (c.clues[3].type = "KEY_EVIDENCE"),
  duplicateKey: (c) => (c.solution.keyClueIds[1] = "clue-01"),
  wrongPhoto: (c) => (c.imageUrl = "/cases/case-0001-v1.webp"),
  pathEscape: (c) => (c.imageUrl = "../secret.webp"),
  wrongTurnLimit: (c) => (c.maxTurns = 11),
  fewRegions: (c) => c.clues.pop(),
  negative: (c) => (c.clues[0].x = -1),
  outside: (c) => (c.clues[0].y = 0.99),
  overlap: (c) => (c.clues[0].x = 0.3),
  touching: (c) => (c.clues[0].x = 0.18),
  emptyHint: (c) => (c.clues[0].hint = "  "),
  unknown: (c) => (c.url = "external"),
}))
  test("reject " + reason, () => {
    const data = fixture();
    mutate(data);
    assert.throws(() => validateCase(data));
  });
test("reject malformed WebP and embedded metadata", () => {
  const sample = readFileSync("tests/fixtures/pixel.webp");
  webp(sample);
  assert.throws(() => webp(sample.subarray(0, 26)));
  sample.write("EXIF", 12);
  assert.throws(() => webp(sample));
});
