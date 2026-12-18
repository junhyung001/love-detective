// Offline measurements only. Never submit a question, mutate a game or load credentials.
import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";
import { json } from "./schema.mjs";

const positive = (n) => Number.isSafeInteger(n) && n > 0;
const fact = (id) =>
  id === null || (/^fact-[0-9]{4}$/.test(id) && typeof id === "string");

// A blind set is labeled separately from the question dictionary.
// Null expected means no valid fact. Null local means the cache abstained.
export function evaluate(rows) {
  assert(Array.isArray(rows) && rows.length, "missing evaluation records");
  const ids = new Set(),
    cases = new Set();
  let answerable = 0,
    correct = 0,
    falseHits = 0,
    misses = 0,
    abstained = 0;
  for (const row of rows) {
    assert(
      row &&
        typeof row === "object" &&
        Object.keys(row).sort().join(",") ===
          "caseId,expected,local,sample,version",
      "use only caseId, version, sample, expected, local",
    );
    const { caseId, version, sample, expected, local } = row;
    assert(
      typeof caseId === "string" &&
        /^case-[0-9]{4}$/.test(caseId) &&
        positive(version) &&
        positive(sample) &&
        fact(expected) &&
        fact(local),
      "invalid evaluation data",
    );
    const key = [caseId, version, sample].join("/");
    assert(!ids.has(key), "duplicate evaluation record");
    ids.add(key);
    cases.add(caseId + "/" + version);
    if (expected !== null) answerable++;
    if (local === null) {
      if (expected === null) abstained++;
      else misses++;
    } else if (expected === local) correct++;
    else falseHits++;
  }
  assert(answerable, "need at least one answerable sample");
  return {
    cases: cases.size,
    samples: rows.length,
    answerable,
    correct,
    misses,
    abstained,
    falseHits,
    coverage: correct / answerable,
    precision: correct + falseHits > 0 ? correct / (correct + falseHits) : null,
  };
}

// Capacity scenario, NOT capacity measured on the game or an external provider.
// Use attempts (not accepted turns) and observed peak minute, never a round duration.
export function estimate({ peak, daily, tokens, hitPercent }) {
  assert(
    [peak, daily, tokens].every(positive) && daily >= peak,
    "invalid volumes",
  );
  assert(
    Number.isFinite(hitPercent) && hitPercent >= 0 && hitPercent <= 100,
    "invalid hit percent",
  );
  const misses = (attempts) => Math.ceil((attempts * (100 - hitPercent)) / 100);
  const rpm = misses(peak),
    tpm = rpm * tokens,
    rpd = misses(daily);
  assert([rpm, tpm, rpd].every(Number.isSafeInteger), "unsafe counts");
  // Reference only. Confirm current project limits before activation, see COST.md.
  return {
    rpm,
    tpm,
    rpd,
    atOrAboveReference: {
      rpm: rpm >= 200,
      tpm: tpm >= 50000,
      rpd: rpd >= 10000,
    },
  };
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const { SAMPLES, PEAK, DAILY, TOKENS, HIT } = process.env;
  try {
    const summary = evaluate(
      json(SAMPLES || "tests/fixtures/cache-evaluation.json"),
    );
    console.log(
      SAMPLES ? "Offline labels only" : "Synthetic labels only",
      summary,
    );
    const input = {
      peak: Number(PEAK || 400),
      daily: Number(DAILY || 20000),
      tokens: Number(TOKENS || 1000),
    };
    for (const hitPercent of HIT ? [Number(HIT)] : [80, 90, 95]) {
      console.log(
        "Hypothetical, no API calls",
        { ...input, hitPercent },
        estimate({ ...input, hitPercent }),
      );
    }
    if (summary.falseHits) throw Error("false cache hits");
  } catch {
    console.error(
      "Question audit failed. Check the input counts, schema, duplicate samples and false hits.",
    );
    process.exitCode = 1;
  }
}
