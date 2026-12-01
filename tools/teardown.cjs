#!/usr/bin/env node
// 사이트 하나에서 손으로 안 봐도 되는 것(기술·서체·글자 크기·색·움직임 수치 문자열)을 자동으로 재고,
// 사람이(학생이) 레이아웃 축을 판단할 수 있게 스크롤 단계 접촉 인화를 뜬다. 분해 카드의 measured 칸 재료.
//
//   node tools/teardown.cjs https://example.com --out _study/teardown/<slug> [--wait 4000] [--steps 10] [--click "Enter"]
//
// 결과: <out>/measure.json, <out>/sheet-1440.jpg, <out>/sheet-390.jpg

const path = require("path");
const fs = require("fs");
const { execSync, execFileSync } = require("child_process");

const { chromium } = require(path.join(execSync("npm root -g").toString().trim(), "playwright"));

const argv = process.argv.slice(2);
const opt = (name, fallback) => {
  const i = argv.indexOf(`--${name}`);
  return i === -1 ? fallback : argv[i + 1];
};
const url = argv[0];
if (!url || url.startsWith("--")) {
  console.error("사용: node tools/teardown.cjs <주소> --out 폴더 [--wait 4000] [--steps 10] [--click '선택자 또는 글자']");
  process.exit(1);
}
const out = path.resolve(opt("out", "/tmp/teardown"));
const firstWait = Number(opt("wait", "4000"));
const steps = Number(opt("steps", "10"));
const clickFirst = opt("click", null);
fs.mkdirSync(out, { recursive: true });

const LIBS = {
  gsap: /\bgsap\b|GreenSock/,
  ScrollTrigger: /ScrollTrigger/,
  ScrollSmoother: /ScrollSmoother\.create|smoothTouch\s*:/,
  SplitText: /SplitText/,
  Flip: /Flip\.(?:from|getState|to)\b|FlipPlugin/,
  lenis: /\blenis\b|Lenis/,
  locomotive: /LocomotiveScroll|locomotive-scroll/,
  three: /THREE\.[A-Z]|three\.module|three\/build|WebGLRenderer/,
  ogl: /from\s*["']ogl["']|\bogl\/src/,
  pixi: /PIXI\.[A-Z]|pixi\.js|pixijs/,
  swiper: /new Swiper\b|swiper-wrapper/,
  barba: /@barba|barba\.init/,
  framerMotion: /framer-motion|motion\/react/,
  lottie: /lottie/,
  rive: /@rive-app|rive\.wasm/,
};
const STACKS = {
  next: /_next\/static/,
  nuxt: /_nuxt\//,
  astro: /\/_astro\//,
  webflow: /webflow/,
  wordpress: /wp-content|wp-includes/,
  framer: /framerusercontent|framer\.com\/m\//,
  shopify: /cdn\.shopify/,
  studio: /studio\.design/,
  vite: /__vite__|\/assets\/index-[\w-]+\.js/,
};

// 압축돼도 살아남는 움직임 문자열만 센다 — 위치·맥락은 학생이 필요할 때 번들을 직접 본다
const PATTERNS = {
  cubicBezier: /cubic-bezier\(\s*([-\d.]+)\s*,\s*([-\d.]+)\s*,\s*([-\d.]+)\s*,\s*([-\d.]+)\s*\)/g,
  gsapEase: /ease\s*:\s*["'`]((?:power[0-4]|expo|circ|back|sine|quad|cubic|quart|quint|strong|elastic|bounce|none|linear|steps)(?:\.(?:in|out|inOut))?(?:\([^)]*\))?)["'`]/g,
  stStart: /start\s*:\s*["'`]((?:top|bottom|center|left|right|\d+%?|[+-]=\d+)[^"'`]{0,24})["'`]/g,
  stEnd: /end\s*:\s*["'`]((?:top|bottom|center|left|right|\d+%?|[+-]=\d+)[^"'`]{0,24})["'`]/g,
  scrub: /scrub\s*:\s*(!0|true|[\d.]+)/g,
  duration: /duration\s*:\s*([\d.]+)/g,
  stagger: /stagger\s*:\s*([\d.]+)/g,
  lerp: /lerp\s*:\s*([\d.]+)/g,
  cssTransition: /transition(?:-duration)?\s*:\s*([^;}"']{0,80})/g,
};

const UA = (w) =>
  w <= 500
    ? "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1"
    : "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Safari/537.36";
const count = (map, key) => map.set(key, (map.get(key) || 0) + 1);
const top = (map, n = 15) => [...map.entries()].sort((a, b) => b[1] - a[1]).slice(0, n).map(([v, c]) => ({ v, c }));

(async () => {
  // 소프트웨어 WebGL 은 큰 캔버스 사이트에서 스크린샷이 멈춘다 — 실제 GPU 를 쓰게 한다
  const browser = await chromium.launch({ channel: process.env.PW_CHANNEL || undefined, args: ["--hide-scrollbars", "--use-angle=metal", "--enable-gpu", "--ignore-gpu-blocklist"] });
  const bodies = [];
  const requests = { total: 0, js: 0, css: 0, font: 0, image: 0, media: 0 };
  const result = { url, at: new Date().toISOString(), widths: {} };

  for (const w of [1440, 390]) {
    const h = w <= 500 ? 844 : 900;
    // 방화벽이 HeadlessChrome 이 든 UA 를 403 으로 막는 사이트가 있다
    const page = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 1, userAgent: UA(w) });
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message.slice(0, 160)));
    if (w === 1440) {
      page.on("response", async (res) => {
        const type = res.request().resourceType();
        requests.total++;
        if (type === "script") requests.js++;
        else if (type === "stylesheet") requests.css++;
        else if (type === "font") requests.font++;
        else if (type === "image") requests.image++;
        else if (type === "media") requests.media++;
        if (type === "script" || type === "stylesheet" || type === "document") {
          try { bodies.push(await res.text()); } catch {}
        }
      });
    }

    // 첫 문서의 HTTP 상태 — 방화벽 403·점검 안내처럼 원래 사이트 대신 다른 장이 뜬 것을 sites add 가 가려낸다
    const res = await page.goto(url, { waitUntil: "load", timeout: 90000 }).catch((e) => void errors.push("goto: " + e.message.slice(0, 120)));
    await page.waitForTimeout(firstWait);
    // 입장 버튼·사운드 선택 화면이 첫 화면을 막는 사이트 — CSS 선택자나 보이는 글자로 한 번 눌러 들어간다
    if (clickFirst) {
      const css = /^[.#\[]|^[a-z]+[.#\[:]/.test(clickFirst);
      const el = css ? page.locator(clickFirst).first() : page.getByText(clickFirst, { exact: false }).first();
      await el.click({ timeout: 8000 }).catch((e) => errors.push("click: " + e.message.slice(0, 80)));
      await page.waitForTimeout(firstWait);
    }

    const dom = await page.evaluate(() => {
      const fams = new Map();
      const sizes = new Map();
      const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      let n;
      while ((n = walker.nextNode())) {
        const t = n.textContent.trim();
        if (!t || !n.parentElement) continue;
        const cs = getComputedStyle(n.parentElement);
        if (cs.visibility === "hidden" || cs.display === "none") continue;
        const fam = cs.fontFamily.split(",")[0].replace(/["']/g, "").trim();
        fams.set(fam, (fams.get(fam) || 0) + t.length);
        const px = Math.round(parseFloat(cs.fontSize));
        sizes.set(px, (sizes.get(px) || 0) + t.length);
      }
      const total = [...fams.values()].reduce((a, b) => a + b, 0) || 1;
      const bodyCs = getComputedStyle(document.body);
      const htmlCs = getComputedStyle(document.documentElement);
      return {
        title: document.title,
        lang: document.documentElement.lang,
        // 창 스크롤을 막고 안쪽 상자나 Lenis 래퍼가 스크롤되는 사이트는 그쪽 높이가 진짜 문서 길이다
        docHeight: Math.max(
          document.documentElement.scrollHeight,
          window.lenis?.limit ? window.lenis.limit + innerHeight : 0,
          ...[...document.querySelectorAll("body *")]
            .filter((el) => el.clientHeight >= innerHeight * 0.8 && el.scrollHeight > el.clientHeight + 50 && /auto|scroll/.test(getComputedStyle(el).overflowY))
            .map((el) => el.scrollHeight)
        ),
        fonts: [...fams.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6).map(([f, c]) => ({ family: f, share: +(c / total).toFixed(2) })),
        fontSizes: [...sizes.entries()].sort((a, b) => b[0] - a[0]).filter(([, c]) => c > 3).slice(0, 12).map(([px, c]) => ({ px, chars: c })),
        bg: bodyCs.backgroundColor !== "rgba(0, 0, 0, 0)" ? bodyCs.backgroundColor : htmlCs.backgroundColor,
        ink: bodyCs.color,
        sections: document.querySelectorAll("main > section, body > section, main > div > section, [class*=section]").length,
        canvases: [...document.querySelectorAll("canvas")].filter((c) => c.width * c.height > 40000).length,
        videos: document.querySelectorAll("video").length,
        cssAnimations: document.getAnimations().length,
        globals: { gsap: !!window.gsap, ScrollTrigger: !!window.ScrollTrigger, lenis: !!window.lenis || !!window.Lenis, THREE: !!window.THREE, PIXI: !!window.PIXI },
      };
    }).catch((e) => ({ error: e.message.slice(0, 160) }));

    const shots = [];
    const docH = dom.docHeight || h;
    for (let k = 0; k <= steps; k++) {
      const y = Math.round(((docH - h) * k) / steps);
      await page.mouse.move(w / 2, h / 2);
      const before = await page.evaluate(() => scrollY).catch(() => 0);
      await page.evaluate((y) => scrollTo(0, y), y).catch(() => {});
      // 창이 아니라 안쪽 상자가 스크롤되는 사이트는 scrollTo 가 안 먹으니 휠로 민다
      if (k > 0 && (await page.evaluate(() => scrollY).catch(() => 0)) === before) await page.mouse.wheel(0, (docH - h) / steps).catch(() => {});
      await page.waitForTimeout(1000);
      const f = path.join(out, `.s-${w}-${String(k).padStart(2, "0")}.jpg`);
      await page.screenshot({ path: f, type: "jpeg", quality: 60, timeout: 15000 }).catch(() => {});
      if (fs.existsSync(f)) shots.push(f);
    }
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth).catch(() => null);
    result.widths[w] = { ...dom, status: res ? res.status() : null, horizontalOverflow: overflow, errors };
    execFileSync("python3", ["-I", "-c", SHEET, JSON.stringify({ shots, out: path.join(out, `sheet-${w}.jpg`), w })]);
    shots.forEach((f) => fs.rmSync(f, { force: true }));
    await page.close();
  }
  await browser.close();

  const all = bodies.join("\n");
  result.requests = requests;
  result.bundleBytes = all.length;
  result.libs = Object.keys(LIBS).filter((k) => LIBS[k].test(all));
  result.stack = Object.keys(STACKS).filter((k) => STACKS[k].test(all));
  result.strings = {};
  for (const [k, re] of Object.entries(PATTERNS)) {
    const m = new Map();
    for (const x of all.matchAll(re)) count(m, k === "cubicBezier" ? x.slice(1, 5).map(Number).join(",") : x[1].trim());
    result.strings[k] = top(m);
  }
  fs.writeFileSync(path.join(out, "measure.json"), JSON.stringify(result, null, 2));
  console.log(JSON.stringify({ out, libs: result.libs, stack: result.stack, docHeight: [result.widths[1440]?.docHeight, result.widths[390]?.docHeight] }));
})().catch((e) => {
  console.error(e);
  process.exit(1);
});

const SHEET = String.raw`
import json, sys
from PIL import Image
a = json.loads(sys.argv[1])
ims = [Image.open(f).convert("RGB") for f in a["shots"]]
if ims:
    cols = 6 if a["w"] >= 1000 else 11
    tw = 400 if a["w"] >= 1000 else 180
    th = round(ims[0].height * tw / ims[0].width)
    rows = (len(ims) + cols - 1) // cols
    s = Image.new("RGB", (cols * (tw + 6), rows * (th + 6)), (255, 255, 255))
    for i, im in enumerate(ims):
        s.paste(im.resize((tw, th)), ((i % cols) * (tw + 6), (i // cols) * (th + 6)))
    s.save(a["out"], quality=70)
`;
