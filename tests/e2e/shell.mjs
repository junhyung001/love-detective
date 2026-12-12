import assert from "node:assert/strict";
import { once } from "node:events";
import { chromium } from "playwright";
import { preview } from "vite";
import { readFileSync } from "node:fs";

const server = await preview({
  root: "frontend",
  configFile: false,
  envDir: false,
  preview: { host: "127.0.0.1", port: 14173, strictPort: true },
});
let browser;
try {
  const base = "http://127.0.0.1:14173";
  browser = await chromium.launch();
  const contexts = await Promise.all(
    [360, 1280].map((width) =>
      browser.newContext({ viewport: { width, height: 800 } }),
    ),
  );
  const errors = [];
  for (const context of contexts) {
    await context.route("**/*", (route) => {
      if (new URL(route.request().url()).origin === base)
        return route.continue();
      errors.push("unexpected external request");
      return route.abort();
    });
    const page = await context.newPage();
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto(base);
    await page
      .getByRole("heading", { name: "바람탐정" })
      .waitFor({ timeout: 5000 });
    assert(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
    assert(
      await page.getByText("게임과 서버 연동은 개발 예정입니다.").isVisible(),
    );
  }
  const sample = readFileSync("tests/fixtures/pixel.webp").toString("base64");
  const pixel = await contexts[0].pages()[0].evaluate(async (encoded) => {
    const photo = new Image();
    photo.src = "data:image/webp;base64," + encoded;
    await photo.decode();
    return photo.naturalWidth;
  }, sample);
  assert.equal(pixel, 1);
  assert.deepEqual(errors, []);
  console.log(
    "Two isolated browser contexts (360 and 1280), shell only + test WebP OK",
  );
} finally {
  await browser?.close();
  server.httpServer.close();
  await once(server.httpServer, "close");
}
