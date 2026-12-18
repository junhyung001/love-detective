import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join, dirname, resolve } from "node:path";
import assert from "node:assert/strict";
import { read, yaml } from "./schema.mjs";

export function publicTree(root) {
  function walk(dir) {
    for (const item of readdirSync(dir, { withFileTypes: true })) {
      const name = join(dir, item.name);
      assert(!item.isSymbolicLink(), "link in public output");
      if (item.isDirectory()) {
        walk(name);
        continue;
      }
      assert(
        item.isFile() && /\.(html|js|css|svg|png|webp|ico|woff2)$/.test(name),
        "unexpected public file: " + name,
      );
      const source = readFileSync(name).toString();
      assert(
        !/SYNTHETIC_(LOCKED|PRIVATE)|LOVE_LOCAL_PASSWORD|GEMINI_API_KEY|generativelanguage\.googleapis\.com|__Host-love=|(?:keyClueIds|keyFactIds|correctAnswerId|aliases|facts|sanitizedQuestion)["']?\s*:|type["']?\s*:\s*["']KEY_EVIDENCE["']/.test(
          source,
        ),
        "sensitive marker in " + name,
      );
    }
  }
  assert(existsSync(join(root, "index.html")));
  walk(root);
}
export function localRecord(file) {
  return /(^|\/)(?:\.tmp\/|[^/]*\.log$)|^harness\/(?:status|log)(?:\.|\/|$)/i.test(
    file,
  );
}
function checkSources() {
  const files = execFileSync(
    "git",
    ["ls-files", "--cached", "--others", "--exclude-standard", "-z"],
    { encoding: "utf8" },
  )
    .split("\0")
    .filter(Boolean);
  for (const file of files) {
    assert(!localRecord(file), "keep private activity out of Git");
    assert(
      !/(^|\/)(PROJECT_CONTEXT\.md|\.env(?!\.example$).*|.*\.(pem|key|p12)|private\/.*)$/.test(
        file,
      ),
      "private file: " + file,
    );
    if (file.startsWith("content/"))
      assert(
        ["content/AGENTS.md", "content/PIPELINE.md"].includes(file),
        "private content",
      );
    assert(
      !/(^|\/)(approvals\.json|case-\d+(?:-v\d+)?\.(?:json|webp))$/.test(file),
      "private pack file: " + file,
    );
    if (!existsSync(file) || /\.(jar|webp)$/.test(file)) continue;
    const source = read(file);
    assert(
      !/-----BEGIN (?:OPENSSH |RSA |EC )?PRIVATE KEY-----|AKIA[A-Z0-9]{16}|gh[pousr]_[A-Za-z0-9]{36}|AIza[A-Za-z0-9_-]{35}/.test(
        source,
      ),
      "credential marker: " + file,
    );
    if (file.startsWith("frontend/"))
      assert(
        !/tests\/fixtures|\.\.\/content\/|PRIVATE_EXPLANATION|SYNTHETIC_LOCKED|GEMINI_API_KEY|generativelanguage\.googleapis\.com|import\.meta\.env\.VITE_.*(?:SECRET|PASSWORD|API_KEY)/.test(
          source,
        ),
        "private dependency in " + file,
      );
    if (file.endsWith(".md"))
      for (const [, target] of source.matchAll(/\]\(([^)\s]+)\)/g)) {
        if (/^(https?:|#)/.test(target)) continue;
        const dest = resolve(dirname(file), target.split("#")[0]);
        assert(
          dest.startsWith(process.cwd() + "/") && existsSync(dest),
          `broken link ${file} -> ${target}`,
        );
      }
  }
  const config = yaml("compose.yaml");
  for (const service of Object.values(config.services)) {
    assert(
      service.ports.every((p) => p.startsWith("127.0.0.1:")),
      "Docker must be loopback only",
    );
    assert(service.healthcheck);
  }
  const workflow = yaml(".github/workflows/ci.yml");
  assert.deepEqual(workflow.permissions, { contents: "read", issues: "read" });
  assert(!workflow.on.pull_request_target);
  for (const job of Object.values(workflow.jobs))
    for (const step of job.steps) {
      if (step.uses) assert(/^actions\/[a-z-]+@[a-f0-9]{40}$/.test(step.uses));
    }
  console.log("Tracked files, document links and local/CI constraints OK");
}
if (process.argv[2] === "source") checkSources();
if (process.argv[2] === "dist") {
  publicTree("frontend/dist");
  console.log("Public bundle marker check OK");
}
