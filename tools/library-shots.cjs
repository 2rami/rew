#!/usr/bin/env node
// 라이브러리 섹션마다 미리보기 그림을 찍는다 — 사람에게 「A·B·C 중 어느 것」을 그림으로 묻기 위해서다.
// 움직임은 줄인 상태(최종 모습)로, 섹션 하나를 화면 폭 480px 로 찍는다. 이미 있는 그림은 건너뛴다.
//   node tools/library-shots.cjs [slug …]      (맥미니에서는 PW_CHANNEL=chrome)
//   node tools/library-shots.cjs --again <slug …>   이미 지은 곳의 글·모양을 고친 뒤 그 곳 그림을 새로 찍는다
// 출력: library/catalog/shots/<slug>/<페이지>__<slot>.jpg — 찍은 뒤 tools/library-catalog.cjs 를 다시 돌리면 목록에 걸린다.

const fs = require("fs");
const path = require("path");
const { execSync } = require("child_process");
const { chromium } = require(path.join(execSync("npm root -g").toString().trim(), "playwright"));

const root = path.resolve(__dirname, "..");
const lib = path.join(root, "library");
const outRoot = path.join(lib, "catalog", "shots");
const W = 1440, H = 900, SCALE = 1 / 3, MAX_H = H * 1.5;
const sections = JSON.parse(fs.readFileSync(path.join(lib, "catalog", "sections.json"), "utf8"))
  .filter((s) => !s.parent && s.role !== "틀");
const again = process.argv.includes("--again");
const only = process.argv.slice(2).filter((a) => a !== "--again");
if (again && !only.length) { console.error("--again 은 곳 이름을 같이 준다 — 전체를 다시 찍지 않는다"); process.exit(2); }
const bySite = sections.reduce((a, s) => ((a[s.slug] ||= []).push(s), a), {});

(async () => {
  const browser = await chromium.launch({ channel: process.env.PW_CHANNEL || undefined, args: ["--hide-scrollbars"] });
  const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: SCALE, reducedMotion: "reduce" });
  let shot = 0, skipped = 0, failed = 0;
  for (const [slug, list] of Object.entries(bySite)) {
    if (only.length && !only.includes(slug)) continue;
    const pages = [...new Set(list.map((s) => s.page))];
    for (const file of pages) {
      const todo = list.filter((s) => s.page === file).filter((s) => {
        const out = path.join(outRoot, slug, `${file.replace(/\.html$/, "")}__${s.slot}.jpg`);
        if (!again && fs.existsSync(out)) { skipped++; return false; }
        s.out = out; return true;
      });
      if (!todo.length) continue;
      try {
        await page.goto("file://" + path.join(lib, slug, file), { waitUntil: "load", timeout: 30000 });
        await page.waitForTimeout(2500);
        // 머리줄·로더·커서처럼 화면에 붙은 것은 섹션 그림을 가리니 숨긴다. 짓는 사람용 움직임 메모도 뺀다
        await page.evaluate(() => {
          document.documentElement.classList.add("wf-hide-notes");
          for (const el of document.querySelectorAll("body *")) {
            const p = getComputedStyle(el).position;
            if (p === "fixed" || p === "sticky") { if (!el.closest("[data-slot]") || el.matches("[data-slot]")) el.style.setProperty("visibility", "hidden", "important"); }
          }
        });
        for (const s of todo) {
          const box = await page.evaluate((slot) => {
            const el = document.querySelector(`[data-slot="${slot}"]`);
            if (!el) return null;
            el.style.setProperty("visibility", "visible", "important");
            const r = el.getBoundingClientRect();
            return { y: r.top + scrollY, h: r.height, w: r.width };
          }, s.slot);
          if (!box || box.h < 20 || box.w < 200) { failed++; continue; }
          await page.evaluate((y) => scrollTo(0, Math.max(0, y - 1)), box.y);
          await page.waitForTimeout(250);
          fs.mkdirSync(path.dirname(s.out), { recursive: true });
          await page.screenshot({ path: s.out, type: "jpeg", quality: 62, fullPage: true, clip: { x: 0, y: box.y, width: W, height: Math.min(box.h, MAX_H) } });
          shot++;
        }
      } catch (e) {
        failed += todo.length;
        console.error(`${slug}/${file}: ${e.message.split("\n")[0]}`);
      }
    }
    console.log(`${slug} — 찍음 ${shot} · 있음 ${skipped} · 못 찍음 ${failed}`);
  }
  await browser.close();
})();
