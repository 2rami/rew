#!/usr/bin/env node
// 템플릿과 원본을 같은 조건으로 찍어 나란히 비교하려고 만든 헤드리스 캡처.
// 사람이 보는 크롬을 건드리지 않고, 백그라운드 탭처럼 rAF 가 멈추지도 않는다.
//
//   node tools/shot.cjs templates/<slug>/index.html --out /tmp/<slug>/mine
//   node tools/shot.cjs https://example.com --out /tmp/<slug>/orig --steps 12 --wheel
//   node tools/shot.cjs templates/<slug>/index.html --thumb templates/<slug>/thumb.jpg

const path = require("path");
const fs = require("fs");
const { execSync } = require("child_process");

const { chromium } = require(path.join(execSync("npm root -g").toString().trim(), "playwright"));

const args = process.argv.slice(2);
const opt = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i === -1 ? fallback : args[i + 1];
};
const flag = (name) => args.includes(`--${name}`);

const target = args[0];
if (!target || target.startsWith("--")) {
  console.error("사용: node tools/shot.cjs <경로|주소> [--out 폴더] [--widths 1440,390] [--steps 8] [--wait 2500] [--wheel] [--thumb 파일.jpg]");
  process.exit(1);
}
const url = /^https?:/.test(target) ? target : "file://" + path.resolve(target);
const out = opt("out", "/tmp/wf-shot");
const widths = opt("widths", "1440,390").split(",").map(Number);
const steps = Number(opt("steps", "8"));
const firstWait = Number(opt("wait", "2500"));
const thumb = opt("thumb", null);

(async () => {
  const browser = await chromium.launch({ channel: process.env.PW_CHANNEL || undefined, args: ["--hide-scrollbars"] });
  const report = [];

  for (const w of thumb ? [1440] : widths) {
    const h = w <= 500 ? 844 : 900;
    const page = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 1 });
    const errors = [];
    page.on("pageerror", (e) => errors.push("pageerror: " + e.message));
    page.on("console", (m) => m.type() === "error" && errors.push("console: " + m.text()));

    await page.goto(url, { waitUntil: "load", timeout: 60000 });
    await page.waitForTimeout(firstWait);

    if (thumb) {
      fs.mkdirSync(path.dirname(path.resolve(thumb)), { recursive: true });
      await page.screenshot({ path: thumb, type: "jpeg", quality: 72 });
      console.log("thumb", thumb);
      await page.close();
      break;
    }

    fs.mkdirSync(out, { recursive: true });
    const docH = await page.evaluate(() => document.documentElement.scrollHeight);
    for (let i = 0; i <= steps; i++) {
      const y = Math.round(((docH - h) * i) / steps);
      if (flag("wheel")) {
        const cur = await page.evaluate(() => scrollY);
        await page.mouse.move(w / 2, h / 2);
        await page.mouse.wheel(0, y - cur);
      } else {
        await page.evaluate((y) => scrollTo(0, y), y);
      }
      await page.waitForTimeout(900);
      await page.screenshot({ path: path.join(out, `${w}-${String(i).padStart(2, "0")}.jpg`), type: "jpeg", quality: 60 });
    }

    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    report.push({ width: w, docHeight: docH, horizontalOverflow: overflow, errors });
    await page.close();
  }

  await browser.close();
  if (report.length) console.log(JSON.stringify({ out, report }, null, 2));
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
