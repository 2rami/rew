#!/usr/bin/env node
// 분해한 사이트를 오프라인 보관본으로 녹화한다 — 끝까지 스크롤하는 동안 오간 응답 전부를 HAR(zip)로 남겨,
// 원본이 바뀌거나 사라져도 replay.cjs 로 그대로 다시 띄운다. 남의 사이트 원본이라 깃·공개 묶음 밖(_study/archive)에만 둔다.
//
//   node _study/archive.cjs                 # queue.json 의 ok 카드 전부, 이미 받은 곳은 건너뜀
//   node _study/archive.cjs <slug> …        # 몇 곳만
//   --jobs 4 (동시에 몇 곳) --force (다시 받기) --pages (첫 페이지는 두고 하위 페이지만 다시 받기)
//   첫 페이지(데스크톱·폰) 다음에 메뉴·푸터 링크를 따라 하위 페이지를 꼴마다 한 장씩 녹화한다 — 메뉴·푸터의 갈래마다 하나(최대 9), 그 아래 갈래가 있는 목록마다 상세 하나, 모두 16장까지(pages.har.zip, pages.json, pages/<n>.jpg).
//   PW_CHANNEL=chrome 이면 Playwright 전용 브라우저 대신 설치된 크롬을 쓴다(맥미니는 전용 헤드리스를 못 받았다).

const path = require("path");
const fs = require("fs");
const { execSync } = require("child_process");
const { chromium } = require(path.join(execSync("npm root -g").toString().trim(), "playwright"));

const root = path.resolve(__dirname, "..");
const outRoot = path.join(__dirname, "archive");
const argv = process.argv.slice(2);
const opt = (n, d) => (argv.includes(`--${n}`) ? argv[argv.indexOf(`--${n}`) + 1] : d);
const jobs = Number(opt("jobs", "4"));
const force = argv.includes("--force");
const repages = argv.includes("--pages");
const only = argv.filter((a, i) => !a.startsWith("--") && !["--jobs"].includes(argv[i - 1]));

const queue = JSON.parse(fs.readFileSync(path.join(root, "teardowns/queue.json"), "utf8")).filter((q) => {
  const f = path.join(root, "teardowns/cards", `${q.slug}.json`);
  const card = fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, "utf8")) : {};
  return card.status === "ok" && (!only.length || only.includes(q.slug));
});

const UA = {
  1440: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Safari/537.36",
  390: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1",
};

async function record(browser, q, w) {
  const dir = path.join(outRoot, q.slug);
  const har = path.join(dir, `${w === 390 ? "mobile" : "desktop"}.har.zip`);
  const h = w === 390 ? 844 : 900;
  const ctx = await browser.newContext({
    viewport: { width: w, height: h },
    userAgent: UA[w],
    isMobile: w === 390,
    hasTouch: w === 390,
    recordHar: { path: har, content: "attach", mode: "full" },
  });
  const page = await ctx.newPage();
  page.setDefaultTimeout(20000);
  try {
    await page.goto(q.url, { waitUntil: "load", timeout: 90000 });
    await page.waitForTimeout(5000);
    // 지연 로딩 그림·영상·조각 스크립트까지 받으려고 끝까지 천천히 내려갔다가 위로 올라온다
    const docH = await page.evaluate(() => Math.max(document.documentElement.scrollHeight, window.lenis?.limit ? window.lenis.limit + innerHeight : 0)).catch(() => h);
    await page.mouse.move(w / 2, h / 2);
    for (let y = 0; y < docH; y += h * 0.6) {
      await page.mouse.wheel(0, h * 0.6).catch(() => {});
      await page.waitForTimeout(450);
    }
    await page.waitForTimeout(2500);
    if (w === 1440) {
      fs.writeFileSync(path.join(dir, "dom.html"), await page.content());
      await page.evaluate(() => scrollTo(0, 0)).catch(() => {});
      await page.waitForTimeout(800);
      await page.screenshot({ path: path.join(dir, "first.jpg"), type: "jpeg", quality: 70, timeout: 15000 }).catch(() => {});
    }
  } finally {
    await ctx.close();
  }
  return fs.statSync(har).size;
}

// 하위 페이지 고르기 — 같은 도메인, 메뉴·푸터에 걸린 링크를 먼저, 종류(소개·상품·작업·소식·채용·룩북·사업)마다 하나씩
const TYPES = [
  ["about", /about|company|story|history|concept|philosophy|vision|who-we|brand|会社|企業|私たち|について|ブランド/i],
  ["product", /product|shop|store|collection|item|goods|menu|商品|ショップ|オンライン/i],
  ["works", /work|project|case|portfolio|showcase|実績|事例/i],
  ["news", /news|journal|blog|topics|magazine|column|notes|お知らせ|ニュース|コラム/i],
  ["recruit", /recruit|career|job|join|hiring|採用/i],
  ["lookbook", /lookbook|look-book|gallery|campaign/i],
  ["service", /service|business|solution|feature|事業|サービス/i],
  ["contact", /contact|inquiry|お問い合わせ/i],
];
const typeOf = (l) => (TYPES.find(([, re]) => re.test(l.url) || re.test(l.text)) || ["page"])[0];
// 꼴마다 한 장 — 11-18 까지는 종류마다 하나·상세는 사이트 전체에 하나뿐이라, 종류 이름이 안 맞는 목록(mimeyoi /figures)의 상세가 통째로 빠졌다
const NAV_MAX = 9, PAGES_MAX = 16;
const LANG = /^[a-z]{2}(-[a-z]{2,4})?$/i;
// 언어 갈래(/en·/fr·/ja-jp)는 떼고 본다 — 떼지 않으면 모든 링크가 한 갈래로 묶인다
const segs = (u) => { const s = new URL(u).pathname.split("/").filter(Boolean); return s.length && LANG.test(s[0]) ? s.slice(1) : s; };
const langOf = (u) => { const s = new URL(u).pathname.split("/").filter(Boolean)[0] || ""; return LANG.test(s) ? s.toLowerCase() : ""; };

const linksOf = (page, base) =>
  page.evaluate((base) => {
    const u0 = new URL(base), host = (h) => h.replace(/^www\./, ""), out = new Map();
    const bad = /\.(pdf|jpe?g|png|gif|svg|zip|mp4|webp)$|login|signin|sign-in|account|cart|checkout|privacy|policy|terms|cookie|legal|sitemap|wp-admin|feed|rss/i;
    const self = u0.origin + u0.pathname.replace(/\/+$/, "");
    for (const a of document.querySelectorAll("a[href]")) {
      let u; try { u = new URL(a.href, base); } catch { continue; }
      if (!/^https?:$/.test(u.protocol) || host(u.host) !== host(u0.host) || bad.test(u.pathname)) continue;
      const key = u.origin + u.pathname.replace(/\/+$/, "");
      if (key === self || key === u0.origin) continue;
      const score = (a.closest("header, nav, [class*=nav], [class*=menu], [class*=header]") ? 3 : 0) + (a.closest("footer") ? 1 : 0);
      const text = (a.innerText || a.getAttribute("aria-label") || "").trim().replace(/\s+/g, " ").slice(0, 40);
      const depth = u.pathname.split("/").filter(Boolean).length;
      const prev = out.get(key);
      if (!prev || prev.score < score) out.set(key, { url: key, text, depth, score });
    }
    return [...out.values()];
  }, base).catch(() => []);

// 한 페이지를 끝까지 내려가며 8단계를 찍고, 같은 브라우저에서 격자 한 장으로 붙인다(맥미니엔 PIL 이 없어도 되게)
async function sheet(page, file) {
  const h = 900, shots = [];
  const docH = await page.evaluate(() => Math.max(document.documentElement.scrollHeight, window.lenis?.limit ? window.lenis.limit + innerHeight : 0)).catch(() => h);
  await page.mouse.move(720, 450);
  let pos = 0;
  for (let k = 0; k < 8; k++) {
    const y = Math.round(((docH - h) * k) / 7);
    await page.mouse.wheel(0, y - pos).catch(() => {}); pos = y;
    await page.waitForTimeout(900);
    const b = await page.screenshot({ type: "jpeg", quality: 55, timeout: 15000 }).catch(() => null);
    if (b) shots.push(b.toString("base64"));
  }
  const ctx = page.context(), p2 = await ctx.newPage();
  await p2.setViewportSize({ width: 1640, height: 520 });
  await p2.setContent(`<body style="margin:0;background:#fff;display:grid;grid-template-columns:repeat(4,400px);gap:8px;padding:8px">${shots.map((s) => `<img style="width:400px" src="data:image/jpeg;base64,${s}">`).join("")}</body>`);
  await p2.screenshot({ path: file, type: "jpeg", quality: 70, fullPage: true });
  await p2.close();
  return docH;
}

async function recordPages(browser, q) {
  const dir = path.join(outRoot, q.slug);
  // 새 장은 옆에 받아 두고 다 끝나야 바꿔 끼운다 — 중간에 끊겨도 받아 둔 장·HAR 이 그대로 남게
  const pj = path.join(dir, "pages.json"), shots = path.join(dir, "pages.new"), har = path.join(dir, "pages.new.har.zip");
  fs.rmSync(shots, { recursive: true, force: true });
  fs.mkdirSync(shots, { recursive: true });
  // 다시 받을 때는 앞에 받은 장을 먼저 다시 받는다 — 라이브러리가 이미 그 장으로 지어져 있어, 새 HAR 에도 남아야 원본을 다시 풀 수 있다
  const prev = fs.existsSync(pj) ? JSON.parse(fs.readFileSync(pj, "utf8")).pages || [] : [];
  // 하위 페이지 영상·소리는 HAR 에 담지 않는다(화면엔 그대로 튼다) — 꼴마다 열여섯 장까지 넓히자 보관함이 하루 12G 씩 불어 디스크가 바닥났고, 짓기는 원본 영상을 쓰지 않는다
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, userAgent: UA[1440], recordHar: { path: har, content: "attach", mode: "full", urlFilter: /^(?!.*\.(mp4|webm|mov|m4v|ts|m3u8|mp3|m4a|ogg|wav)(?:[?#]|$))/i } });
  const page = await ctx.newPage();
  page.setDefaultTimeout(20000);
  const done = [];
  const visit = async (l) => {
    await page.goto(l.url, { waitUntil: "load", timeout: 60000 }).catch(() => null);
    await page.waitForTimeout(2500);
    const n = done.length + 1, title = await page.title().catch(() => "");
    const docH = await sheet(page, path.join(shots, `${n}.jpg`));
    done.push({ n, url: l.url, type: l.type, text: l.text, title, docHeight: docH });
  };
  const depthOf = (u) => new URL(u).pathname.split("/").filter(Boolean).length;
  try {
    await page.goto(q.url, { waitUntil: "load", timeout: 90000 });
    await page.waitForTimeout(3000);
    const home = page.url(), lang = langOf(home);
    const links = (await linksOf(page, home)).filter((l) => langOf(l.url) === lang).map((l) => ({ ...l, type: typeOf(l), branch: segs(l.url)[0] || "" }))
      .sort((a, b) => b.score - a.score || a.depth - b.depth);
    const old = prev.map((p) => ({ url: p.url, type: p.type, text: p.text, depth: depthOf(p.url), branch: segs(p.url)[0] || "" }));
    const oldLists = old.filter((p) => p.type !== "detail"), oldDetails = old.filter((p) => p.type === "detail");
    // 메뉴·푸터의 서로 다른 갈래마다 하나 — 종류가 다른 것부터, 메뉴 링크가 모자라면 본문 링크로 셋까지
    const pick = [...oldLists], branches = new Set(oldLists.map((p) => p.branch)), types = new Set(oldLists.map((p) => p.type));
    const take = (l) => { branches.add(l.branch); types.add(l.type); pick.push(l); };
    const room = () => pick.length < Math.max(NAV_MAX, oldLists.length);
    for (const l of links) if (l.score >= 1 && !branches.has(l.branch) && !types.has(l.type) && room()) take(l);
    for (const l of links) if (l.score >= 1 && !branches.has(l.branch) && room()) take(l);
    for (const l of links) if (!branches.has(l.branch) && pick.length < 3) take(l);
    const details = [...oldDetails];
    const hasDetail = (b) => details.some((d) => (segs(d.url)[0] || "") === b);
    for (const l of pick) {
      await visit(l);
      // 그 아래 갈래가 있으면 목록이다 — 목록마다 상세 하나, 메뉴보다 본문 카드 링크를 먼저
      const base = new URL(l.url).pathname.replace(/\/+$/, "");
      const deeper = (await linksOf(page, l.url)).filter((d) => d.depth > l.depth && new URL(d.url).pathname.startsWith(base + "/")).sort((a, b) => a.score - b.score || a.depth - b.depth);
      if (deeper.length && !hasDetail(l.branch)) details.push({ ...deeper[0], type: "detail" });
    }
    // 첫 페이지에만 걸린 상세 — 목록 페이지가 메뉴에 없거나 목록이 링크를 늦게 그리는 곳
    let homeOnly = 0;
    for (const l of links) if (homeOnly < 3 && segs(l.url).length >= 2 && !hasDetail(l.branch)) { details.push({ ...l, type: "detail" }); homeOnly++; }
    for (const d of details) if (done.length < Math.max(PAGES_MAX, prev.length)) await visit(d);
  } catch (e) {
    await ctx.close().catch(() => {});
    fs.rmSync(shots, { recursive: true, force: true });
    fs.rmSync(har, { force: true });
    throw e;
  }
  await ctx.close();
  fs.rmSync(path.join(dir, "pages"), { recursive: true, force: true });
  fs.renameSync(shots, path.join(dir, "pages"));
  fs.renameSync(har, path.join(dir, "pages.har.zip"));
  fs.writeFileSync(pj, JSON.stringify({ slug: q.slug, url: q.url, at: new Date().toISOString(), pages: done }, null, 1));
  return done.length;
}

(async () => {
  fs.mkdirSync(outRoot, { recursive: true });
  const browser = await chromium.launch({ channel: process.env.PW_CHANNEL || undefined, args: ["--hide-scrollbars", "--use-angle=metal", "--enable-gpu", "--ignore-gpu-blocklist"] });
  // meta.json 은 데스크톱·폰 둘 다 끝나야, pages.json 은 하위 페이지까지 끝나야 쓴다 — 중간에 끊긴 곳은 다시 받는다
  const has = (q, f) => fs.existsSync(path.join(outRoot, q.slug, f));
  const todo = queue.filter((q) => force || repages || !has(q, "meta.json") || !has(q, "pages.json"));
  console.log(`받을 곳 ${todo.length} / 대상 ${queue.length}`);
  let done = 0;
  const work = async () => {
    while (todo.length) {
      const q = todo.shift();
      fs.mkdirSync(path.join(outRoot, q.slug), { recursive: true });
      const t0 = Date.now();
      try {
        let line = "";
        if (force || !has(q, "meta.json")) {
          const d = await record(browser, q, 1440);
          const m = await record(browser, q, 390).catch(() => 0);
          fs.writeFileSync(path.join(outRoot, q.slug, "meta.json"), JSON.stringify({ slug: q.slug, url: q.url, at: new Date().toISOString(), desktopBytes: d, mobileBytes: m }, null, 1));
          line += `첫 페이지 ${(d / 1e6).toFixed(1)}MB + ${(m / 1e6).toFixed(1)}MB · `;
        }
        const n = await recordPages(browser, q);
        console.log(`${++done}. ${q.slug} — ${line}하위 ${n}장 · ${Math.round((Date.now() - t0) / 1000)}s`);
      } catch (e) {
        console.log(`${++done}. ${q.slug} — 실패: ${e.message.split("\n")[0].slice(0, 120)}`);
      }
    }
  };
  await Promise.all([...Array(jobs)].map(work));
  await browser.close();
})();
