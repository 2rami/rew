#!/usr/bin/env node
// 브라우저로만 열리는 갤러리(Cloudflare 403·무한 스크롤 SPA)에서 소개된 사이트 주소를 모은다 — grow.py 가 부른다.
//   node _study/gallery-list.cjs <landbook|recent> [--want 60] [--skip host,host…]
// 한 줄에 하나씩 {"url": …} JSON 을 찍는다. 이미 아는 곳(--skip)은 세지 않는다.
const path = require("path");
const { execSync } = require("child_process");
const { chromium } = require(path.join(execSync("npm root -g").toString().trim(), "playwright"));
const SRC = {
  landbook: { start: "https://land-book.com/design/portfolio", home: "land-book.com", detail: /\/websites\/\d+/ },
  recent: { start: "https://recent.design/websites", home: "recent.design" },
};
const arg = (n, d) => (process.argv.includes(`--${n}`) ? process.argv[process.argv.indexOf(`--${n}`) + 1] : d);
const name = process.argv[2], src = SRC[name];
if (!src) { console.error("갤러리: landbook | recent"); process.exit(2); }
const want = Number(arg("want", "60"));
const skip = new Set(String(arg("skip", "")).split(",").filter(Boolean));
const host = (u) => { try { return new URL(u).hostname.replace(/^www\./, ""); } catch { return ""; } };
const NOT_SITE = /(twitter|x\.com|facebook|instagram|linkedin|pinterest|dribbble|behance|youtube|vimeo|google|apple|tiktok|figma|framer\.com\/marketplace|framer\.link|webflow\.com\/templates|try\.webflow|carbonads|buysellads|stripe|paypal|cloudflare)/;
(async () => {
  const browser = await chromium.launch({ channel: process.env.PW_CHANNEL || undefined, headless: true });
  const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 }, userAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0 Safari/537.36" })).newPage();
  const found = new Map();
  const harvest = async () => {
    for (const h of await page.$$eval("a[href]", (as) => as.map((a) => a.href))) {
      const k = host(h);
      if (!k || k.endsWith(src.home) || NOT_SITE.test(k) || skip.has(k) || found.has(k)) continue;
      found.set(k, h.split("?")[0].split("#")[0]);
    }
  };
  try {
    await page.goto(src.start, { waitUntil: "domcontentloaded", timeout: 60000 });
    await page.waitForTimeout(4000);
    let still = 0;
    for (let i = 0; i < 80 && found.size < want && still < 4; i++) {
      const before = found.size;
      await harvest();
      // 카드가 상세 페이지로만 이어지면(바깥 주소가 목록에 없으면) 상세를 열어 바깥 주소를 꺼낸다
      if (src.detail && found.size === before) {
        const details = [...new Set(await page.$$eval("a[href]", (as) => as.map((a) => a.href)))].filter((h) => src.detail.test(h)).slice(0, want);
        for (const d of details) {
          if (found.size >= want) break;
          const p2 = await page.context().newPage();
          try {
            await p2.goto(d, { waitUntil: "domcontentloaded", timeout: 45000 });
            await p2.waitForTimeout(1500);
            for (const h of await p2.$$eval("a[href]", (as) => as.map((a) => a.href))) {
              const k = host(h);
              if (k && !k.endsWith(src.home) && !NOT_SITE.test(k) && !skip.has(k) && !found.has(k)) { found.set(k, h.split("?")[0].split("#")[0]); break; }
            }
          } catch {} finally { await p2.close(); }
        }
      }
      still = found.size === before ? still + 1 : 0;
      await page.mouse.wheel(0, 4000);
      await page.waitForTimeout(1500);
    }
  } finally {
    await browser.close();
  }
  for (const url of [...found.values()].slice(0, want)) console.log(JSON.stringify({ url }));
})().catch((e) => { console.error(String(e).slice(0, 300)); process.exit(1); });
