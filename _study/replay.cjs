#!/usr/bin/env node
// 보관본으로 사이트를 인터넷 없이 다시 띄운다 — 창이 하나 열리고, 녹화 때 오간 응답만으로 원본이 그대로 돈다.
// 녹화에 없는 요청(분석·광고·사용자 입력에 따른 API 등)은 막힌다.
//
//   node _study/replay.cjs <slug> [--mobile]

const path = require("path");
const fs = require("fs");
const { execSync } = require("child_process");
const { chromium } = require(path.join(execSync("npm root -g").toString().trim(), "playwright"));

const slug = process.argv[2];
const mobile = process.argv.includes("--mobile");
const dir = path.join(__dirname, "archive", slug || "");
const meta = slug && fs.existsSync(path.join(dir, "meta.json")) ? JSON.parse(fs.readFileSync(path.join(dir, "meta.json"), "utf8")) : null;
if (!meta) {
  console.error("사용: node _study/replay.cjs <slug> [--mobile] — 받은 곳은 _study/archive/ 폴더 이름");
  process.exit(1);
}

(async () => {
  const browser = await chromium.launch({ headless: false, args: ["--use-angle=metal", "--enable-gpu", "--ignore-gpu-blocklist"] });
  const ctx = await browser.newContext(
    mobile ? { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true } : { viewport: { width: 1440, height: 900 } }
  );
  await ctx.routeFromHAR(path.join(dir, mobile ? "mobile.har.zip" : "desktop.har.zip"), { notFound: "abort" });
  const page = await ctx.newPage();
  await page.goto(meta.url);
  console.log(`${meta.slug} 보관본(${meta.at.slice(0, 10)})을 띄웠다 — 창을 닫으면 끝난다`);
  page.on("close", () => browser.close().then(() => process.exit(0)));
})();
