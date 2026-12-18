import assert from "node:assert/strict";
import { spawn, execFileSync } from "node:child_process";
import { once } from "node:events";
import { createServer } from "node:net";
import { setTimeout as delay } from "node:timers/promises";
import { createServer as vite } from "vite";

const mode = process.argv[2];
assert(["dev", "integration", "load"].includes(mode));
const host = "127.0.0.1",
  port = 18080;
const url = `http://${host}:${port}/actuator/`;
// Do not count someone else's running instance or target any external service.
const check = createServer();
check.listen(port, host);
await once(check, "listening");
await new Promise((resolve) => check.close(resolve));
const password = execFileSync(
  process.execPath,
  ["harness/scripts/env.mjs", "--read"],
  { encoding: "utf8" },
);
const java =
  process.platform === "darwin"
    ? execFileSync("/usr/libexec/java_home", ["-v", "21"], {
        encoding: "utf8",
      }).trim() + "/bin/java"
    : process.env.JAVA_HOME
      ? process.env.JAVA_HOME + "/bin/java"
      : "java";
const app = spawn(
  java,
  [
    "-jar",
    "backend/build/libs/harness.jar",
    "--spring.config.location=classpath:/application.yaml",
  ],
  {
    env: {
      PATH: process.env.PATH,
      HOME: process.env.HOME,
      LOVE_LOCAL_PASSWORD: password,
    },
    stdio: ["ignore", mode === "dev" ? "inherit" : "pipe", "inherit"],
  },
);
let tail = "",
  stop = false,
  ui,
  load;
app.stdout?.on("data", (chunk) => {
  tail = (tail + chunk.toString()).slice(-3000);
});
function shutdown() {
  stop = true;
  if (load?.exitCode === null) load.kill();
  if (app.exitCode === null) app.kill();
}
for (const signal of ["SIGTERM", "SIGINT"])
  process.once(signal, () => {
    if (mode === "dev" && ui) process.exitCode = 0;
    else process.exitCode = 130;
    shutdown();
  });
try {
  let ready = false;
  for (let i = 0; i < 100 && !stop; i++) {
    assert(app.exitCode === null, "Unexpected Spring exit");
    const result = await fetch(url + "health", {
      signal: AbortSignal.timeout(1500),
      redirect: "error",
    }).catch(() => null);
    if (result?.ok && (await result.json()).status === "UP") {
      ready = true;
      break;
    }
    await delay(500);
  }
  assert(ready, "Local Spring health did not reach UP");
  const scrape = await fetch(url + "prometheus", {
    redirect: "error",
    signal: AbortSignal.timeout(5000),
  });
  assert(
    scrape.ok && (await scrape.text()).includes("jvm_memory_used_bytes"),
    "Missing Micrometer scrape",
  );
  console.log("Local JAR /actuator/health UP and JVM metrics OK");
  if (mode === "dev") {
    ui = await vite({
      root: "frontend",
      configFile: false,
      envDir: false,
      server: { host, port: 5173, strictPort: true },
    });
    await ui.listen();
    ui.printUrls();
    await once(app, "exit");
    if (!stop) throw Error("Spring stopped");
  }
  if (mode === "load") {
    load = spawn(
      "k6",
      ["run", "--no-usage-report", "tests/performance/health.js"],
      {
        stdio: "inherit",
        env: {
          PATH: process.env.PATH,
          HOME: process.env.HOME,
          K6_NO_USAGE_REPORT: "true",
        },
      },
    );
    const [code] = await once(load, "close");
    assert.equal(code, 0);
  }
} catch (error) {
  if (!stop) {
    console.error(tail.replaceAll(password, "[redacted]"));
    throw error;
  }
  process.exitCode = 130;
} finally {
  shutdown();
  await ui?.close();
}
