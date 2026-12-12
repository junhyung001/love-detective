import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { lstatSync, readFileSync, readdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { check, compiler, json } from "./schema.mjs";

const validate = compiler().compile(json("docs/contracts/case.schema.json"));
const unique = (values) =>
  assert.equal(new Set(values).size, values.length, "duplicate value");
const digest = (data) => createHash("sha256").update(data).digest("hex");

export function validateCase(c) {
  check(validate, c);
  assert.equal(
    c.imageUrl,
    `/cases/${c.caseId}-v${c.version}.webp`,
    "image path mismatch",
  );
  unique(c.answers.map((a) => a.answerId));
  unique(c.answers.map((a) => a.text.trim().normalize()));
  unique(c.clues.map((a) => a.clueId));
  assert(
    c.answers.some((a) => a.answerId === c.solution.correctAnswerId),
    "invalid answer",
  );
  const keys = c.clues
    .filter((x) => x.type === "KEY_EVIDENCE")
    .map((x) => x.clueId);
  assert(
    c.solution.keyClueIds.every((id) => keys.includes(id)),
    "incorrect key references",
  );
  assert(keys.length <= c.maxTurns);
  for (const [index, circle] of c.clues.entries()) {
    const { x, y, radius: r } = circle;
    assert(
      x >= r && y >= r && x + r <= 1 && y + r <= 1,
      "circle outside photo",
    );
    for (const other of c.clues.slice(0, index)) {
      assert(
        Math.hypot(x - other.x, y - other.y) > r + other.radius + 1e-10,
        "overlapping or touching circles",
      );
    }
  }
}

// Keep private files off the network. Inspect structure first, decode in an offline page for a real pack.
export function webp(bytes) {
  assert(
    bytes.length >= 26 && bytes.length <= 2 * 1024 * 1024,
    "invalid image length",
  );
  assert.equal(bytes.toString("ascii", 0, 4), "RIFF");
  assert.equal(bytes.readUInt32LE(4) + 8, bytes.length);
  assert.equal(bytes.toString("ascii", 8, 12), "WEBP");
  let frames = 0,
    offset = 12;
  while (offset < bytes.length) {
    const tag = bytes.toString("ascii", offset, offset + 4);
    assert(
      ["VP8 ", "VP8L", "VP8X", "ALPH"].includes(tag),
      "metadata or animation forbidden",
    );
    const size = bytes.readUInt32LE(offset + 4);
    assert(size > 0 && offset + 8 + size <= bytes.length, "invalid chunk");
    if (["VP8 ", "VP8L"].includes(tag)) frames++;
    offset += 8 + size + (size % 2);
  }
  assert.equal(offset, bytes.length);
  assert.equal(frames, 1);
}

function file(path) {
  assert(lstatSync(path).isFile(), "only regular files");
  return readFileSync(path);
}

export async function validatePack(root, min = 1) {
  assert(root, "set PACK to a private directory");
  const dir = resolve(root);
  assert(
    lstatSync(dir).isDirectory(),
    "pack root must be a directory, not a link",
  );
  const entries = JSON.parse(file(join(dir, "approvals.json")));
  assert(
    Array.isArray(entries) && entries.length >= min,
    "insufficient approved cases",
  );
  unique(entries.map((entry) => entry.caseId));
  const allowed = new Set(["approvals.json"]);
  const { chromium } = await import("playwright");
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ offline: true });
    for (const entry of entries) {
      assert.deepEqual(Object.keys(entry).sort(), [
        "approved",
        "caseId",
        "imageSha256",
        "jsonSha256",
      ]);
      assert(
        entry.approved === true &&
          /^case-[0-9]{4}$/.test(entry.caseId) &&
          entry.caseId !== "case-0000",
        "approval missing or fixture",
      );
      const name = entry.caseId + ".json";
      const bytes = file(join(dir, name));
      assert.equal(
        digest(bytes),
        entry.jsonSha256,
        "review invalidated by JSON change",
      );
      const data = JSON.parse(bytes);
      validateCase(data);
      assert(
        data.category !== "SYNTHETIC" && !bytes.includes("SYNTHETIC_"),
        "test content cannot be approved",
      );
      assert.equal(entry.caseId, data.caseId);
      const image = data.imageUrl.slice("/cases/".length);
      const photo = file(join(dir, image));
      assert.equal(
        digest(photo),
        entry.imageSha256,
        "review invalidated by image change",
      );
      webp(photo);
      const square = await page.evaluate(async (encoded) => {
        const img = new Image();
        img.src = "data:image/webp;base64," + encoded;
        await img.decode();
        return (
          img.naturalWidth === img.naturalHeight &&
          img.naturalWidth >= 720 &&
          img.naturalWidth <= 4096
        );
      }, photo.toString("base64"));
      assert(square, "need square WebP from 720 to 4096 pixels");
      allowed.add(name);
      allowed.add(image);
    }
    assert(
      readdirSync(dir).every((name) => allowed.has(name)),
      "unexpected pack files",
    );
  } finally {
    await browser.close();
  }
  console.log(
    `Validated ${entries.length} private records. Manual provenance check still required.`,
  );
}
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  if (process.argv[2] === "--draft") {
    validateCase(JSON.parse(file(process.argv[3])));
    console.log(
      "Draft structure and references OK. Photo and approval not checked.",
    );
  } else if (process.argv[2] === "--pack")
    await validatePack(
      process.env.PACK,
      process.argv.includes("--release") ? 30 : 1,
    );
  else {
    validateCase(json("tests/fixtures/case.json"));
    webp(file("tests/fixtures/pixel.webp"));
    console.log("Synthetic case and WebP container OK (not publishable)");
  }
}
