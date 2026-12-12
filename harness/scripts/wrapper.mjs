import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";

const path = "backend/gradle/wrapper/gradle-wrapper.";
const jar = createHash("sha256")
  .update(readFileSync(path + "jar"))
  .digest("hex");
assert.equal(
  jar,
  "497c8c2a7e5031f6aa847f88104aa80a93532ec32ee17bdb8d1d2f67a194a9c7",
  "Gradle Wrapper integrity",
);
const config = readFileSync(path + "properties", "utf8");
assert(
  config.includes(
    "distributionSha256Sum=bafc141b619ad6350fd975fc903156dd5c151998cc8b058e8c1044ab5f7b031f",
  ),
);
assert(
  config.includes("services.gradle.org/distributions/gradle-9.5.1-bin.zip"),
);
console.log("Gradle 9.5.1 wrapper checksum and distribution pin OK");
