#!/usr/bin/env node
// 움직임 부품을 브라우저로 열어 콘솔 경고·오류를 모은다 — library-lint 는 글자만 보니 돌려 봐야 나오는 것을 여기서 잡는다.
// 시연(demo.html) 그대로 한 번, 자식이 하나도 없는 빈 요소로 한 번 연다. 쓰는 쪽(앱)은 목록이 비거나 선택 자식을 빼고 붙이기도 해서,
// 빈 대상을 GSAP 에 넘기는 「target not found」 경고나 null 읽기 오류가 시연에서는 안 보이고 앱에서 처음 나온다(2026-10-28 가재 런처).
//   node tools/library-fx-check.cjs [이름…]      (맥미니에서는 PW_CHANNEL=chrome) 걸리면 종료 코드 1

const fs = require("fs");
const os = require("os");
const path = require("path");
const { execSync } = require("child_process");
const { chromium } = require(path.join(execSync("npm root -g").toString().trim(), "playwright"));

const fxDir = path.resolve(__dirname, "..", "library", "_fx");
const only = process.argv.slice(2);
const names = (only.length ? only : fs.readdirSync(fxDir)).filter((n) => fs.existsSync(path.join(fxDir, n, "fx.json"))).sort();
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "library-fx-check-"));

// 시연이 부르는 css·외부 스크립트를 그대로(defer 같은 속성까지) 싣고 몸통만 빈 요소로 바꾼다
function emptyPage(name) {
  const dir = path.join(fxDir, name), html = fs.readFileSync(path.join(dir, "demo.html"), "utf8");
  const abs = (href) => "file://" + path.resolve(dir, href);
  const css = [...html.matchAll(/<link[^>]+href="([^"]+\.css)"[^>]*>/g)].map((m) => `<link rel="stylesheet" href="${abs(m[1])}">`).join("");
  const js = [...html.matchAll(/<script\b([^>]*)\bsrc="([^"]+)"([^>]*)><\/script>/g)].map((m) => `<script${m[1]}src="${abs(m[2])}"${m[3]}></script>`).join("");
  const file = path.join(tmp, `${name}.html`);
  fs.writeFileSync(file, `<!doctype html><html><head><meta charset="utf-8">${css}</head><body><div style="height:120vh"></div><div data-fx="${name}" style="min-height:60vh"></div><div style="height:250vh"></div>${js}</body></html>`);
  return "file://" + file;
}

(async () => {
  const browser = await chromium.launch({ channel: process.env.PW_CHANNEL || undefined });
  const rows = [];
  for (const name of names)
    for (const [kind, url] of [["시연", "file://" + path.join(fxDir, name, "demo.html")], ["빈 요소", emptyPage(name)]]) {
      const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
      const page = await ctx.newPage(), got = new Set();
      page.on("console", (m) => ["warning", "error"].includes(m.type()) && !/favicon|ERR_FILE_NOT_FOUND/.test(m.text()) && got.add(m.text().slice(0, 140)));
      page.on("pageerror", (e) => got.add(`오류 ${e.message.slice(0, 140)}`));
      try {
        await page.goto(url, { waitUntil: "load", timeout: 15000 });
        await page.waitForTimeout(400);
        await page.evaluate(async () => {
          for (let y = 0; y <= document.documentElement.scrollHeight; y += 400) { scrollTo(0, y); await new Promise((r) => setTimeout(r, 40)); }
        });
        await page.mouse.move(640, 400);
        await page.mouse.move(700, 450);
        await page.waitForTimeout(300);
        // 떼기에서 나는 것도 본다
        await page.evaluate(() => document.querySelectorAll("[data-fx]").forEach((e) => e.remove()));
        await page.waitForTimeout(200);
      } catch (e) {
        got.add(`열기 실패 ${e.message.slice(0, 140)}`);
      }
      if (got.size) rows.push({ name, kind, msgs: [...got] });
      await ctx.close();
    }
  await browser.close();
  fs.rmSync(tmp, { recursive: true, force: true });
  console.log(`${names.length}개 부품 — 걸린 부품 ${new Set(rows.map((r) => r.name)).size}`);
  for (const r of rows) console.log(`  ${r.name}\t${r.kind}\t${r.msgs.join(" | ")}`);
  process.exitCode = rows.length ? 1 : 0;
})();
