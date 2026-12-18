import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  validateCase,
  webp,
  dictionaryStats,
} from "../harness/scripts/content.mjs";
import { json } from "../harness/scripts/schema.mjs";

const fixture = () => json("tests/fixtures/case.json");
test("synthetic private case is internally consistent", () =>
  validateCase(fixture()));
for (const [reason, mutate] of Object.entries({
  duplicateFact: (c) => (c.facts[2].factId = c.facts[0].factId),
  duplicateAnswer: (c) => (c.answers[1].answerId = "a"),
  duplicateText: (c) => (c.answers[1].text = c.answers[0].text),
  badReference: (c) => (c.solution.keyFactIds[0] = c.facts[3].factId),
  extraKey: (c) => (c.facts[3].type = "KEY_EVIDENCE"),
  duplicateKey: (c) => (c.solution.keyFactIds[1] = c.solution.keyFactIds[0]),
  wrongPhoto: (c) => (c.imageUrl = "/cases/case-0001-v1.webp"),
  pathEscape: (c) => (c.imageUrl = "../secret.webp"),
  wrongTurnLimit: (c) => (c.maxTurns = 11),
  tooFewFacts: (c) => c.facts.splice(8),
  obsoleteCircle: (c) =>
    Object.assign(c.facts[1], { x: 0.5, y: 0.5, radius: 0.1 }),
  obsoleteClues: (c) => (c.clues = []),
  blankAlias: (c) => (c.facts[0].aliases[0] = "  "),
  noAliases: (c) => (c.facts[0].aliases = []),
  invalidFactId: (c) => (c.facts[0].factId = "clue-01"),
  invalidReply: (c) => (c.facts[2].reply = "UNKNOWN"),
  keyWithoutEvidence: (c) => (c.facts[0].reply = "IRRELEVANT"),
  missingKey: (c) => (c.facts[0].type = "SUPPORT"),
  duplicateQuestion: (c) => (c.facts[2].question = c.facts[0].question),
  aliasOfCanonical: (c) =>
    c.facts[0].aliases.push(c.facts[1].question.normalize("NFD")),
  duplicateWithinFact: (c) =>
    c.facts[1].aliases.push("  " + c.facts[1].aliases[0]),
  crossFactCollision: (c) =>
    c.facts[2].aliases.push(c.facts[0].aliases[0].replace(" ", "  ")),
  controlCharacters: (c) => (c.facts[2].question = "line\nfeed"),
  longQuestion: (c) => (c.facts[2].question = "가".repeat(161)),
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

test("nine facts are sufficient and content goals remain separate", () => {
  const example = fixture();
  example.facts.length = 9;
  validateCase(example);
  assert(!dictionaryStats(example).atTarget);
  const facts = Array.from({ length: 100 }, (_, i) => ({
    aliases: Array.from({ length: 10 }, (_, j) => "x-" + i + "-" + j),
  }));
  assert.deepEqual(dictionaryStats({ facts }), {
    questions: 100,
    aliases: 1000,
    atTarget: true,
  });
  facts[0].aliases.pop();
  facts[1].aliases.push("another");
  assert(!dictionaryStats({ facts }).atTarget);
});
