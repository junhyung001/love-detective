import { chromium } from "playwright";
import { createHash } from "node:crypto";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import assert from "node:assert/strict";
import {
  validatePack,
  webp,
  releaseMinimum,
} from "../../harness/scripts/content.mjs";
import { json } from "../../harness/scripts/schema.mjs";

// Blank image to exercise the decoder. No incident content or real approvals.
const browser = await chromium.launch();
let image;
try {
  const page = await browser.newPage({ offline: true });
  const encoded = await page.evaluate(() => {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 720;
    canvas.getContext("2d").fillRect(0, 0, 720, 720);
    return canvas.toDataURL("image/webp").split(",")[1];
  });
  // Some Chromium builds include a color profile. Test the raw frame in a
  // minimal RIFF container, separately from the forbidden-metadata fixture.
  const raw = Buffer.from(encoded, "base64");
  const tags = [];
  for (let i = 12; i < raw.length;) {
    const size = raw.readUInt32LE(i + 4);
    const end = i + 8 + size + (size % 2);
    const tag = raw.toString("ascii", i, i + 4);
    tags.push(tag);
    if (tag === "VP8 " || tag === "VP8L") {
      image = Buffer.concat([raw.subarray(0, 12), raw.subarray(i, end)]);
      image.writeUInt32LE(image.length - 8, 4);
    }
    i = end;
  }
  console.log("Chromium fixture chunks", tags);
  assert(image);
  webp(image);
  const withMetadata = Buffer.concat([
    image,
    Buffer.from("45584946020000000000", "hex"),
  ]);
  withMetadata.writeUInt32LE(withMetadata.length - 8, 4);
  assert.throws(() => webp(withMetadata), /metadata/);
} finally {
  await browser.close();
}

const root = mkdtempSync(join(tmpdir(), "love-structure-check-"));
const sha = (value) => createHash("sha256").update(value).digest("hex");
try {
  const fixture = json("tests/fixtures/case.json");
  const data = JSON.stringify(fixture)
    .replaceAll("case-0000", "case-9999")
    .replaceAll("SYNTHETIC", "QA_ONLY");
  const approval = {
    caseId: "case-9999",
    approved: true,
    jsonSha256: sha(data),
    imageSha256: sha(image),
  };
  const manifest = join(root, "approvals.json");
  const source = join(root, "case-9999.json");
  writeFileSync(manifest, JSON.stringify([approval]));
  writeFileSync(source, data);
  writeFileSync(join(root, "case-9999-v1.webp"), image);
  await validatePack(root);
  await assert.rejects(validatePack(root, releaseMinimum), /insufficient/);
  writeFileSync(source, data + " ");
  await assert.rejects(validatePack(root), /review invalidated/);
  writeFileSync(manifest, JSON.stringify([{ ...approval, approved: false }]));
  await assert.rejects(validatePack(root), /approval missing/);
  // Reuse a blank image only in this temporary, offline boundary test.
  const records = [approval];
  writeFileSync(source, data);
  for (let i = 1; i < releaseMinimum; i++) {
    const id = "case-" + String(9999 - i);
    const variant = data.replaceAll("case-9999", id);
    writeFileSync(join(root, id + ".json"), variant);
    writeFileSync(join(root, id + "-v1.webp"), image);
    records.push({ ...approval, caseId: id, jsonSha256: sha(variant) });
    writeFileSync(manifest, JSON.stringify(records));
    if (records.length === 9)
      await assert.rejects(validatePack(root, releaseMinimum), /insufficient/);
  }
  assert.equal(records.length, 10);
  await validatePack(root, releaseMinimum);
  console.log("Synthetic pack boundary: 9 rejected, 10 accepted");
  console.log(
    "Temporary QA record: offline image decode, change detection and approval gates OK",
  );
} finally {
  rmSync(root, { recursive: true });
}
