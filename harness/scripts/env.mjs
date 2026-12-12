import { randomBytes } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";

if (process.argv.includes("--init")) {
  try {
    const password = randomBytes(24).toString("hex");
    writeFileSync(".env", `LOVE_LOCAL_PASSWORD=${password}\n`, {
      flag: "wx",
      mode: 0o600,
    });
  } catch (e) {
    if (e.code !== "EEXIST") throw e;
  }
}
const match = /^LOVE_LOCAL_PASSWORD=([a-f0-9]{48})\n?$/.exec(
  readFileSync(".env", "utf8"),
);
if (!match)
  throw Error(
    "Expected only a local 48 hex character LOVE_LOCAL_PASSWORD in .env. Keep production configuration elsewhere.",
  );
if (process.argv.includes("--read")) process.stdout.write(match[1]);
