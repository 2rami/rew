#!/usr/bin/env node
// 스크롤 캡처로는 호버·클릭으로만 나오는 모습(메뉴·서랍·탭·아코디언·장바구니·커서·마우스 따라오기)이 안 잡힌다.
// 페이지의 눌리는 것을 전부 훑어 호버 전후와 클릭 결과를 한 장으로 찍는다 — 원본과 사본에 같은 순서로 돌려 나란히 본다.
//
//   node tools/interact.cjs https://example.com/about --out /tmp/<slug>-about-orig-1
//   node tools/interact.cjs library/<slug>/about.html --out /tmp/<slug>-about-mine-1 [--width 390] [--max-hover 30] [--max-click 10] [--wait 2500]
//
// 결과: <out>/interact-<폭>.jpg (호버 전후 쌍·클릭 결과·마우스 위치별 첫 화면), <out>/interact.json
// 실제 사이트에 무언가 보내지 않도록 GET 이 아닌 요청은 막고, 제출·구매·로그인 버튼과 다른 페이지로 가는 링크는 누르지 않는다.

const path = require("path");
const fs = require("fs");
const { execSync } = require("child_process");
const { chromium } = require(path.join(execSync("npm root -g").toString().trim(), "playwright"));

const argv = process.argv.slice(2);
const opt = (n, d) => (argv.includes(`--${n}`) ? argv[argv.indexOf(`--${n}`) + 1] : d);
const target = argv[0];
if (!target || target.startsWith("--")) {
  console.error("사용: node tools/interact.cjs <경로|주소> --out 폴더 [--width 1440] [--max-hover 30] [--max-click 10] [--wait 2500]");
  process.exit(1);
}
const url = /^https?:/.test(target) ? target : "file://" + path.resolve(target);
const out = path.resolve(opt("out", "/tmp/wf-interact"));
const W = Number(opt("width", "1440"));
const H = W <= 500 ? 844 : 900;
const touch = W <= 500;
const maxHover = touch ? 0 : Number(opt("max-hover", "30"));
const maxClick = Number(opt("max-click", "10"));
const firstWait = Number(opt("wait", "2500"));
const UA = touch
  ? "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1"
  : "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Safari/537.36";

const { INVENTORY } = require("./inventory.cjs");

async function open(browser) {
  const ctx = await browser.newContext({ viewport: { width: W, height: H }, userAgent: UA, isMobile: touch, hasTouch: touch });
  await ctx.route("**/*", (r) => (r.request().method() === "GET" ? r.continue() : r.abort()));
  const page = await ctx.newPage();
  page.setDefaultTimeout(15000);
  await page.goto(url, { waitUntil: "load", timeout: 60000 });
  await page.waitForTimeout(firstWait);
  return { ctx, page };
}

const sel = (it) => `[data-wfi="${it.id}"]`;

async function intoView(page, it) {
  await page.evaluate((s) => document.querySelector(s)?.scrollIntoView({ block: "center" }), sel(it));
  await page.waitForTimeout(700);
  return page.evaluate((s) => {
    const r = document.querySelector(s)?.getBoundingClientRect();
    return r && { x: r.x, y: r.y, w: r.width, h: r.height };
  }, sel(it));
}

const clipOf = (r, pad = 48) => {
  const x = Math.max(0, Math.floor(r.x - pad)), y = Math.max(0, Math.floor(r.y - pad));
  const w = Math.min(W - x, Math.ceil(r.w + pad * 2)), h = Math.min(H - y, Math.ceil(Math.min(r.h, 420) + pad * 2));
  return w > 8 && h > 8 ? { x, y, width: w, height: h } : null;
};

(async () => {
  fs.mkdirSync(out, { recursive: true });
  const browser = await chromium.launch({ channel: process.env.PW_CHANNEL || undefined, args: ["--hide-scrollbars"] });
  let { ctx, page } = await open(browser);
  const items = await page.evaluate(INVENTORY);
  const report = { url, width: W, found: items.length, hover: [], click: [], sweep: [] };
  const b64 = (buf) => buf.toString("base64");

  // 마우스 따라오기·시차·커스텀 커서 — 첫 화면에서 마우스만 옮겨 찍는다
  if (!touch) {
    for (const [label, fx, fy] of [["가운데", 0.5, 0.5], ["왼쪽 끝", 0.03, 0.5], ["오른쪽 끝", 0.97, 0.5], ["위 왼쪽", 0.1, 0.1], ["아래 오른쪽", 0.9, 0.9]]) {
      await page.mouse.move(W * fx, H * fy, { steps: 12 });
      await page.waitForTimeout(900);
      report.sweep.push({ label, img: b64(await page.screenshot({ type: "jpeg", quality: 60 })) });
    }
  }

  for (const it of items.slice(0, maxHover)) {
    const r = await intoView(page, it).catch(() => null);
    const clip = r && clipOf(r);
    if (!clip) continue;
    // 판정은 요소 자리만 — 둘레까지 넣으면 뒤에서 도는 배경 때문에 다 「움직임」으로 나온다
    const tight = clipOf(r, 2);
    const shot = (c) => page.screenshot({ type: "png", clip: c }).catch(() => null);
    await page.mouse.move(2, 2);
    await page.waitForTimeout(500);
    const a = await shot(clip), t1 = await shot(tight);
    await page.waitForTimeout(500);
    const t2 = await shot(tight);
    await page.mouse.move(r.x + r.w / 2, r.y + r.h / 2, { steps: 6 });
    await page.waitForTimeout(800);
    const b = await shot(clip), t3 = await shot(tight);
    if (!a || !b || !t1 || !t3) continue;
    const moving = !!t2 && !t1.equals(t2);
    report.hover.push({ ...it, changed: !t1.equals(t3), moving, before: b64(a), after: b64(b) });
  }

  const toggles = items.filter((it) => it.toggle).sort((p, q) => Number(q.fixed) - Number(p.fixed)).slice(0, maxClick);
  for (const it of toggles) {
    await ctx.close();
    ({ ctx, page } = await open(browser));
    await page.evaluate(INVENTORY);
    const r = await intoView(page, it).catch(() => null);
    if (!r) continue;
    const before = page.url();
    await page.locator(sel(it)).first().click({ timeout: 5000, noWaitAfter: true }).catch(() => null);
    await page.waitForTimeout(1400);
    const moved = page.url().split("#")[0] !== before.split("#")[0];
    report.click.push({ ...it, moved, img: b64(await page.screenshot({ type: "jpeg", quality: 62 }).catch(() => Buffer.alloc(0))) });
  }
  await ctx.close();

  const esc = (s) => String(s).replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c]);
  const name = (it) => esc(`${it.tag}${it.cls ? "." + it.cls : ""}${it.text ? ` 「${it.text}」` : ""}`);
  const mark = (h) => (h.moving ? "늘 움직이는 자리 — 판정 못 함" : h.changed ? "호버로 바뀜" : "변화 없음");
  const html = `<style>body{margin:0;padding:16px;background:#f3f3f1;font:13px/1.4 -apple-system,"Apple SD Gothic Neo",sans-serif;color:#161616}
h2{margin:20px 0 8px;font-size:15px}.g{display:grid;gap:10px}.pair{background:#fff;padding:6px}.pair img{max-width:100%;border:1px solid #ddd;display:block}
.two{display:grid;grid-template-columns:1fr 1fr;gap:4px}.c{color:#c22}.n{color:#888}.shot img{width:100%;display:block;border:1px solid #ddd}</style>
<h2>${esc(url)} · ${W}px · 눌리는 꼴 ${items.length}개</h2>
${report.sweep.length ? `<h2>마우스 위치별 첫 화면</h2><div class="g" style="grid-template-columns:repeat(5,1fr)">${report.sweep.map((s) => `<div class="shot">${s.label}<img src="data:image/jpeg;base64,${s.img}"></div>`).join("")}</div>` : ""}
${report.hover.length ? `<h2>호버 전 → 후</h2><div class="g" style="grid-template-columns:repeat(3,1fr)">${report.hover.map((h) => `<div class="pair"><div class="${h.changed && !h.moving ? "c" : "n"}">${name(h)} · ${mark(h)}</div><div class="two"><img src="data:image/png;base64,${h.before}"><img src="data:image/png;base64,${h.after}"></div></div>`).join("")}</div>` : ""}
${report.click.length ? `<h2>${touch ? "탭" : "클릭"}한 뒤</h2><div class="g" style="grid-template-columns:repeat(${touch ? 5 : 3},1fr)">${report.click.map((c) => `<div class="shot">${name(c)}${c.moved ? " · 다른 페이지로 감" : ""}<img src="data:image/jpeg;base64,${c.img}"></div>`).join("")}</div>` : ""}`;
  const sheet = await browser.newPage({ viewport: { width: 1600, height: 900 } });
  await sheet.setContent(html);
  await sheet.waitForTimeout(300);
  const file = path.join(out, `interact-${W}.jpg`);
  await sheet.screenshot({ path: file, type: "jpeg", quality: 70, fullPage: true });
  await browser.close();

  const strip = ({ before, after, img, ...rest }) => rest;
  fs.writeFileSync(path.join(out, "interact.json"), JSON.stringify({ ...report, hover: report.hover.map(strip), click: report.click.map(strip), sweep: report.sweep.map(strip) }, null, 1));
  const changed = report.hover.filter((h) => h.changed && !h.moving).length;
  console.log(`${file}\n눌리는 꼴 ${items.length} · 호버 ${report.hover.length}(바뀜 ${changed}) · 클릭 ${report.click.length}`);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
