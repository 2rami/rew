#!/usr/bin/env node
// 커서가 「움직이는 동안」에만 생기는 그림 반응을 원본과 사본에서 재 견준다 — 캔버스·WebGL 입자 끌림, 화면 물결, 마우스 따라오는 그림, 커서 꼬리.
// interact.cjs 는 커서를 멈춰 놓고 찍고 motion-probe --cursor 는 DOM 계산 스타일만 읽어서, 지나간 뒤 1초 안에 사라지는 그림 반응은 둘 다 못 본다
// (emotion-agency 입자 구름 끌림·화면 물결이 그렇게 빠졌다).
//
//   node tools/cursor-sweep.cjs <원본 주소> --to <slug>/<page>                    원본 → _study/cursor/<slug>/<page>-<폭>/orig.json
//   node tools/cursor-sweep.cjs library/<slug>/<page>.html --to <slug>/<page>     사본 → …/mine.json (로컬 파일은 이 도구가 http 로 띄워 연다)
//   node tools/cursor-sweep.cjs --compare <slug>/<page> [--width 1440]            견준 표 compare.json · 반응 지도를 나란히 그린 compare.jpg
//   node tools/cursor-sweep.cjs --gate <slug>                                     걸린 줄을 한 줄에 하나 — 종료 0 통과 · 1 걸림 · 2 결과 없음
//     (사본이 고칠 수 없는 차이는 <page>-<폭>/accept.json 에 [{ "match": "걸린 줄 토막", "why": "이유" }])
//
// 옵션: --click <css>(재기 전에 누를 입장 단추, 사본에도 같은 뜻의 단추) --wait 6000(처음 기다림) --scroll <css>(그 장을 화면 가운데 두고 잰다)
//       --lines 0.35,0.6(쓸 높이, 화면 비) --width 1440. 폰 폭은 재지 않는다 — 커서가 없다.
// 재는 법: 줄마다 두 번 — 커서를 왼쪽 끝에 두고 2.5초 가라앉힌 뒤 4초 가만히 녹화(쓸기 창 길이 안에서 저절로 바뀌는 양 = 바닥) → 페이지 안에서 rAF 마다
//   pointermove·mousemove(+over·out)를 쏘아 5%→95%→5% 를 편도 700ms 로 쓴다 → 2.4초 더 녹화. 화면을 24×15 칸으로 나눠
//   칸마다 「쓸기 직전 그림과 다른 화소 비율」 최댓값에서 바닥을 뺀 것이 커서 탓 반응. 가라앉음은 반응 칸의 200ms 사이 바뀜이 가만 때 수준으로 돌아온 때 —
//   늘 움직이는 장면(반딧불·회전)에서는 흔들려 게이트에는 쓰지 않는다. 길이는 compare.jpg 와 녹화로 눈으로 맞춘다.
// 합성 이벤트라 CSS :hover 는 안 걸리고(호버는 interact·motion-probe 몫), e.isTrusted 를 보는 사이트는 반응이 안 나온다 — 그럴 땐 gaps 에 적는다.
// 실제 사이트에 무언가 보내지 않도록 GET 이 아닌 요청은 막는다. 맥미니에서는 PW_CHANNEL=chrome.
const fs = require("fs"), path = require("path"), http = require("http");
const { execSync } = require("child_process");

const root = path.resolve(__dirname, "..");
const argv = process.argv.slice(2);
const opt = (n, d) => (argv.includes(`--${n}`) ? argv[argv.indexOf(`--${n}`) + 1] : d);
const OUT = path.join(root, "_study/cursor");
// 가만히 4초 — 몇 초마다 넘어가는 슬라이드·영상이 바닥에 잡히게(1.2초였을 때 넘김이 쓸기 창에만 걸려 화면 전체가 「반응」으로 잡혔다)
const COLS = 24, ROWS = 15, LEG = 700, AFTER = 2400, IDLE = 4000, SETTLE = 2500;
const TRACKERS = /(^|\.)(googletagmanager\.com|google-analytics\.com|analytics\.google\.com|doubleclick\.net|googleadservices\.com|googlesyndication\.com|facebook\.net|facebook\.com|clarity\.ms|hotjar\.com|bat\.bing\.com|yimg\.jp|line-scdn\.net|ads-twitter\.com|licdn\.com|tiktok\.com|criteo\.(com|net)|adsrvr\.org|yahoo\.co\.jp)$/;
// 이보다 작으면 반응으로 치지 않는다 — 칸 화소의 8% 가 바닥보다 더 바뀌어야 한 칸
const CELL_MIN = 0.08;
// 원본 반응 칸이 이보다 적으면 「커서에 반응하는 화면」으로 보지 않는다(화면 2%)
const AREA_MIN = 0.02;

function serve(dir) {
  const MIME = { ".html": "text/html; charset=utf-8", ".css": "text/css", ".js": "text/javascript", ".mjs": "text/javascript", ".cjs": "text/javascript", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp", ".gif": "image/gif", ".woff2": "font/woff2", ".woff": "font/woff", ".ttf": "font/ttf", ".mp4": "video/mp4", ".webm": "video/webm", ".wasm": "application/wasm", ".glb": "model/gltf-binary" };
  return new Promise((res) => {
    const s = http.createServer((q, r) => {
      let f = path.join(dir, decodeURIComponent(new URL(q.url, "http://x").pathname));
      if (!f.startsWith(dir)) return r.writeHead(403), r.end();
      if (fs.existsSync(f) && fs.statSync(f).isDirectory()) f = path.join(f, "index.html");
      fs.readFile(f, (e, b) => (e ? (r.writeHead(404), r.end()) : (r.writeHead(200, { "content-type": MIME[path.extname(f).toLowerCase()] || "application/octet-stream" }), r.end(b))));
    });
    s.listen(0, "127.0.0.1", () => res(s));
  });
}

const chromium = () => require(path.join(execSync("npm root -g").toString().trim(), "playwright")).chromium;
const launch = () => chromium().launch({ channel: process.env.PW_CHANNEL || undefined, args: ["--hide-scrollbars", "--use-angle=metal", "--enable-gpu", "--ignore-gpu-blocklist", "--mute-audio"] });

// 페이지 안에서 쓸기 — rAF 마다 커서 자리를 시간으로 정해 기계가 바빠도 속도가 같다
const SWEEP = ({ y, leg, W }) => new Promise((done) => {
  let last = null;
  const fire = (x) => {
    const el = document.elementFromPoint(x, y) || document.body;
    const o = { clientX: x, clientY: y, screenX: x, screenY: y, bubbles: true, cancelable: true, composed: true, view: window };
    if (el !== last) {
      if (last) { last.dispatchEvent(new PointerEvent("pointerout", { ...o, pointerType: "mouse", pointerId: 1, isPrimary: true, relatedTarget: el })); last.dispatchEvent(new MouseEvent("mouseout", { ...o, relatedTarget: el })); }
      el.dispatchEvent(new PointerEvent("pointerover", { ...o, pointerType: "mouse", pointerId: 1, isPrimary: true, relatedTarget: last }));
      el.dispatchEvent(new MouseEvent("mouseover", { ...o, relatedTarget: last }));
      last = el;
    }
    el.dispatchEvent(new PointerEvent("pointermove", { ...o, pointerType: "mouse", pointerId: 1, isPrimary: true }));
    el.dispatchEvent(new MouseEvent("mousemove", o));
  };
  const t0 = performance.now(), w0 = Date.now();
  const step = () => {
    const k = Math.min((performance.now() - t0) / (leg * 2), 1), u = k < 0.5 ? k * 2 : 2 - k * 2;
    fire(W * (0.05 + 0.9 * u));
    if (k < 1) requestAnimationFrame(step); else done({ start: w0, end: w0 + (performance.now() - t0) });
  };
  step();
});

// 스크린캐스트는 다시 그린 것이 있을 때만 프레임을 보낸다 — 커서에 반응 없는 정지 화면은 가만 4초에 0~1장이라 분석이 빈손이 되어
// 「프레임이 모자라다」로 걸렸다(kopetzki-law·blurred-tv·extrafazant-nl). 왼쪽 아래 200px 판을 컴포지터로 늘 돌려 프레임을 흘린다 —
// 크롬은 60px 이하 손상으로는 프레임을 보내지 않았고, 불투명도 0.02 검정은 화소 차이가 채널 합 15 이하라 견주기 문턱(60)에 닿지 않는다
const BEAT = () => {
  if (window.top !== window) return;
  const go = () => {
    const d = document.createElement("div");
    d.style.cssText = "position:fixed;left:0;bottom:0;width:200px;height:200px;z-index:2147483647;pointer-events:none;background:#000;opacity:.02;will-change:transform";
    document.documentElement.appendChild(d);
    d.animate([{ transform: "rotate(0deg)" }, { transform: "rotate(360deg)" }], { duration: 1000, iterations: Infinity });
  };
  document.readyState === "loading" ? addEventListener("DOMContentLoaded", go) : go();
};

// 프레임 풀기·견주기는 브라우저가 한다(jpeg 를 node 에서 풀 라이브러리 없이) — 재기가 끝난 뒤 빈 페이지에서
const ANALYZE = async ({ frames, idle, sweep, COLS, ROWS }) => {
  const W = COLS * 10, H = ROWS * 10, cv = new OffscreenCanvas(W, H), cx = cv.getContext("2d", { willReadFrequently: true });
  const px = async (f) => { const b = await (await fetch(f.src)).blob(); const im = await createImageBitmap(b); cx.drawImage(im, 0, 0, W, H); return cx.getImageData(0, 0, W, H).data; };
  const cache = new Map();
  const get = async (f) => { if (!cache.has(f.t)) cache.set(f.t, await px(f)); return cache.get(f.t); };
  const diff = (a, b) => {
    const out = new Float32Array(COLS * ROWS);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const i = (y * W + x) * 4;
      if (Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]) > 60) out[((y / 10) | 0) * COLS + ((x / 10) | 0)] += 0.01;
    }
    return out;
  };
  const near = (t) => frames.reduce((b, f) => (Math.abs(f.t - t) < Math.abs(b.t - t) ? f : b), frames[0]);
  const inIdle = frames.filter((f) => f.t >= idle[0] && f.t <= idle[1]);
  const after = frames.filter((f) => f.t >= sweep[0] && f.t <= sweep[1] + 2400);
  if (inIdle.length < 3 || after.length < 5) return null;
  // 바닥: 가만히 있는 동안 처음 그림에서 바뀌는 양(칸별 최대) — 쓸기 창 길이만큼 떨어진 짝이 없으면 있는 만큼
  // 바닥: 가만히 있는 동안 쓸기 창 길이(쓸기 + 300ms) 안으로 떨어진 두 그림 사이에 저절로 바뀌는 양(칸별 최대)
  const span = sweep[1] - sweep[0] + 300, floor = new Float32Array(COLS * ROWS);
  const pick = inIdle.filter((f, i) => i % Math.max(1, Math.round(inIdle.length / 28)) === 0);
  for (let i = 0; i < pick.length; i++) for (let j = i + 1; j < pick.length && pick[j].t - pick[i].t <= span; j++) {
    const d = diff(await get(pick[i]), await get(pick[j]));
    for (let k = 0; k < d.length; k++) floor[k] = Math.max(floor[k], d[k]);
  }
  const ref = await get(inIdle[inIdle.length - 1]);
  const peak = new Float32Array(COLS * ROWS);
  const sweepEnd = sweep[1] + 300;
  for (const f of after.filter((f) => f.t <= sweepEnd)) { const d = diff(ref, await get(f)); for (let k = 0; k < d.length; k++) peak[k] = Math.max(peak[k], d[k]); }
  const excess = Array.from(peak, (v, k) => Math.max(0, v - floor[k] * 1.3 - 0.02));
  const hot = excess.map((v) => v >= 0.08);
  const area = hot.filter(Boolean).length / hot.length;
  const strength = area ? excess.filter((v, k) => hot[k]).reduce((s, v) => s + v, 0) / hot.filter(Boolean).length : 0;
  // 가라앉음: 반응 칸에서 200ms 사이에 바뀌는 양이 가만 때(같은 간격) 수준으로 돌아온 첫 때
  const act = async (f) => { const g = near(f.t - 200); if (g === f) return 0; const d = diff(await get(g), await get(f)); let s = 0; hot.forEach((h, k) => { if (h) s += d[k]; }); return s; };
  let calm = 0, n = 0;
  for (const f of inIdle.filter((f) => f.t >= idle[0] + 200)) { calm = Math.max(calm, await act(f)); n++; }
  let settle = null;
  if (area) for (const f of after.filter((f) => f.t > sweep[1])) { if ((await act(f)) <= calm * 1.3 + 0.05 * hot.filter(Boolean).length) { settle = Math.round(f.t - sweep[1]); break; } }
  return { area: +area.toFixed(3), strength: +strength.toFixed(3), settle, map: excess.map((v) => +v.toFixed(2)), mid: near((sweep[0] + sweep[1]) / 2).src, frames: after.length };
};

async function record(target) {
  const W = Number(opt("width", "1440")), H = 900;
  if (W <= 500) { console.error("폰 폭은 커서가 없어 재지 않는다"); process.exit(2); }
  const to = opt("to");
  if (!to) { console.error("--to <slug>/<page> 가 필요하다"); process.exit(2); }
  const mine = !/^https?:/.test(target);
  let server = null, url = target;
  if (mine) {
    const file = path.resolve(target);
    server = await serve(root);
    url = `http://127.0.0.1:${server.address().port}/${path.relative(root, file).split(path.sep).map(encodeURIComponent).join("/")}`;
  }
  const lines = opt("lines", "0.35,0.6").split(",").map(Number);
  const browser = await launch();
  const ctx = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
  await ctx.addInitScript(BEAT);
  await ctx.route("**/*", (r) => (r.request().method() === "GET" && !TRACKERS.test(new URL(r.request().url()).hostname) ? r.continue() : r.abort()));
  const page = await ctx.newPage();
  page.setDefaultTimeout(20000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e).slice(0, 200)));
  await page.goto(url, { waitUntil: "load", timeout: 90000 });
  await page.mouse.move(W * 0.05, H * lines[0]);
  if (opt("click")) {
    const b = page.locator(opt("click")).first();
    await b.waitFor({ state: "visible", timeout: 60000 });
    await page.waitForTimeout(800);
    await b.click({ force: true });
  }
  await page.waitForTimeout(Number(opt("wait", "6000")));
  if (opt("scroll")) {
    await page.evaluate((s) => document.querySelector(s)?.scrollIntoView({ block: "center", behavior: "instant" }), opt("scroll"));
    for (let k = 0, y = -1; k < 25; k++) { const now = await page.evaluate(() => scrollY); if (now === y) break; y = now; await page.waitForTimeout(150); }
  }
  const cdp = await ctx.newCDPSession(page);
  const frames = [];
  cdp.on("Page.screencastFrame", (f) => {
    frames.push({ t: f.metadata.timestamp * 1000, src: "data:image/jpeg;base64," + f.data });
    cdp.send("Page.screencastFrameAck", { sessionId: f.sessionId }).catch(() => {});
  });
  const out = { url: target, served: url, width: W, height: H, at: new Date().toISOString(), args: argv, lines: [], errors };
  const marks = [];
  await cdp.send("Page.startScreencast", { format: "jpeg", quality: 70, maxWidth: 720, maxHeight: 450, everyNthFrame: 1 });
  // 줄마다 두 번 쓴다 — 몇 초마다 넘어가는 슬라이드가 한 번의 쓸기 창에 걸리면 화면 전체가 「반응」으로 잡힌다(sen-tenkawa 98%).
  // 커서 반응은 두 번 다 나오고 넘김은 두 번 같은 때 걸리기 어렵다 — 두 판의 칸별 작은 값을 쓴다
  for (const y of lines) for (let rep = 0; rep < 2; rep++) {
    await page.mouse.move(W * 0.05, H * y);
    await page.waitForTimeout(SETTLE);
    const i0 = Date.now();
    await page.waitForTimeout(IDLE);
    const i1 = Date.now();
    const s = await page.evaluate(SWEEP, { y: H * y, leg: LEG, W });
    await page.waitForTimeout(AFTER);
    marks.push({ y, rep, idle: [i0, i1], sweep: [s.start, s.end] });
  }
  await cdp.send("Page.stopScreencast").catch(() => {});
  await page.close();
  server && server.close();
  const lab = await ctx.newPage();
  const got = [];
  for (const m of marks) got.push({ ...m, r: await lab.evaluate(ANALYZE, { frames: frames.filter((f) => f.t >= m.idle[0] - 300 && f.t <= m.sweep[1] + AFTER + 300), idle: m.idle, sweep: m.sweep, COLS, ROWS }) });
  for (const y of lines) {
    const two = got.filter((g) => g.y === y).map((g) => g.r);
    if (two.length < 2 || two.some((r) => !r)) { out.lines.push({ y, error: "프레임이 모자라다(기계가 바빠 녹화가 끊김) — 다시 잰다" }); continue; }
    const map = two[0].map.map((v, k) => Math.min(v, two[1].map[k]));
    const hot = map.filter((v) => v >= CELL_MIN);
    const dir = path.join(OUT, to.split("/")[0], `${to.split("/")[1]}-${W}`);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, `${mine ? "mine" : "orig"}-y${Math.round(y * 100)}.jpg`), Buffer.from(two[0].mid.split(",")[1], "base64"));
    const settles = two.map((r) => r.settle).filter((v) => v != null);
    out.lines.push({ y, area: +(hot.length / map.length).toFixed(3), strength: hot.length ? +(hot.reduce((s, v) => s + v, 0) / hot.length).toFixed(3) : 0, settle: settles.length ? Math.max(...settles) : null, map, frames: two[0].frames + two[1].frames, each: two.map((r) => r.area) });
  }
  await browser.close();
  const dir = path.join(OUT, to.split("/")[0], `${to.split("/")[1]}-${W}`);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, `${mine ? "mine" : "orig"}.json`), JSON.stringify(out));
  for (const l of out.lines) console.log(l.error ? `y ${l.y}: ${l.error}` : `y ${l.y}: 반응 칸 ${(l.area * 100).toFixed(1)}%(두 번 ${l.each.map((v) => (v * 100).toFixed(1)).join("·")}) · 세기 ${l.strength} · 가라앉음 ${l.settle == null ? "-" : l.settle + "ms"}`);
  if (errors.length) console.log(`페이지 오류 ${errors.length}: ${errors[0]}`);
}

function judge(dir) {
  const read = (n) => { try { return JSON.parse(fs.readFileSync(path.join(dir, n), "utf8")); } catch { return null; } };
  const o = read("orig.json"), m = read("mine.json");
  if (!o || !m) return null;
  const bad = [], rows = [];
  for (const a of o.lines) {
    const b = m.lines.find((l) => l.y === a.y);
    const y = `y ${Math.round(a.y * 100)}%`;
    if (a.error || !b || b.error) { bad.push(`${y} · 다시 재기 · ${a.error || b?.error || "사본에 같은 줄 없음"}`); continue; }
    rows.push({ y: a.y, orig: { area: a.area, strength: a.strength, settle: a.settle }, mine: { area: b.area, strength: b.strength, settle: b.settle } });
    const hotA = a.map.map((v) => v >= CELL_MIN), hotB = b.map.map((v) => v >= CELL_MIN);
    // 원본 반응 칸 중 사본도 (한 칸 둘레 안에서) 반응한 몫
    const near = (k) => { const r = (k / COLS) | 0, c = k % COLS; for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) { const rr = r + dr, cc = c + dc; if (rr >= 0 && rr < ROWS && cc >= 0 && cc < COLS && hotB[rr * COLS + cc]) return true; } return false; };
    const nA = hotA.filter(Boolean).length, cover = nA ? hotA.reduce((s, h, k) => s + (h && near(k) ? 1 : 0), 0) / nA : 1;
    if (a.area >= AREA_MIN && b.area < a.area * 0.4) bad.push(`${y} · 커서 반응 빠짐 · 원본 반응 칸 ${(a.area * 100).toFixed(1)}% → 사본 ${(b.area * 100).toFixed(1)}%`);
    else if (a.area >= AREA_MIN && cover < 0.4) bad.push(`${y} · 다른 자리에서 반응 · 원본 반응 칸의 ${Math.round(cover * 100)}% 만 사본도 반응`);
    if (b.area >= AREA_MIN && b.area > a.area * 2.5 + 0.02) bad.push(`${y} · 사본이 더 넓게 반응 · 원본 ${(a.area * 100).toFixed(1)}% → 사본 ${(b.area * 100).toFixed(1)}%`);
  }
  const accept = read("accept.json") || [];
  const kept = [], taken = [];
  for (const l of bad) { const a = accept.find((x) => l.includes(x.match)); (a ? taken : kept).push(a ? `받아들임 · ${l} · ${a.why}` : l); }
  return { rows, bad: kept, accepted: taken };
}

async function compare(to) {
  const W = Number(opt("width", "1440"));
  const dir = path.join(OUT, to.split("/")[0], `${to.split("/")[1]}-${W}`);
  const j = judge(dir);
  if (!j) { console.error(`${dir} 에 orig.json·mine.json 이 다 없다`); process.exit(2); }
  fs.writeFileSync(path.join(dir, "compare.json"), JSON.stringify(j, null, 1));
  for (const r of j.rows) console.log(`y ${Math.round(r.y * 100)}%: 원본 반응 ${(r.orig.area * 100).toFixed(1)}%·세기 ${r.orig.strength}·가라앉음 ${r.orig.settle ?? "-"}ms | 사본 ${(r.mine.area * 100).toFixed(1)}%·${r.mine.strength}·${r.mine.settle ?? "-"}ms`);
  for (const l of [...j.bad, ...j.accepted]) console.log(l);
  if (argv.includes("--no-image")) return;
  // 쓸기 한가운데 그림 위에 반응 칸을 빨갛게 — 원본 | 사본, 줄마다 한 줄
  const o = JSON.parse(fs.readFileSync(path.join(dir, "orig.json"))), m = JSON.parse(fs.readFileSync(path.join(dir, "mine.json")));
  const pics = o.lines.filter((l) => !l.error).map((l) => {
    const b = m.lines.find((x) => x.y === l.y && !x.error);
    const img = (tag) => { const f = path.join(dir, `${tag}-y${Math.round(l.y * 100)}.jpg`); return fs.existsSync(f) ? "data:image/jpeg;base64," + fs.readFileSync(f).toString("base64") : null; };
    return { y: l.y, a: { src: img("orig"), map: l.map }, b: b && { src: img("mine"), map: b.map } };
  });
  const browser = await launch();
  const lab = await (await browser.newContext()).newPage();
  const data = await lab.evaluate(async ({ pics, COLS, ROWS, CELL_MIN }) => {
    const w = 720, h = 450, cv = new OffscreenCanvas(w * 2 + 10, (h + 10) * pics.length), cx = cv.getContext("2d");
    cx.fillStyle = "#fff"; cx.fillRect(0, 0, cv.width, cv.height);
    for (const [i, p] of pics.entries()) for (const [j, s] of [p.a, p.b].entries()) {
      if (!s || !s.src) continue;
      const im = await createImageBitmap(await (await fetch(s.src)).blob());
      const x0 = j * (w + 10), y0 = i * (h + 10);
      cx.drawImage(im, x0, y0, w, h);
      s.map.forEach((v, k) => { if (v < CELL_MIN) return; cx.fillStyle = `rgba(255,0,60,${Math.min(0.55, v)})`; cx.fillRect(x0 + (k % COLS) * (w / COLS), y0 + ((k / COLS) | 0) * (h / ROWS), w / COLS, h / ROWS); });
      cx.strokeStyle = "#00e"; cx.beginPath(); cx.moveTo(x0, y0 + p.y * h); cx.lineTo(x0 + w, y0 + p.y * h); cx.stroke();
    }
    const b = await cv.convertToBlob({ type: "image/jpeg", quality: 0.75 });
    return new Promise((ok) => { const r = new FileReader(); r.onload = () => ok(r.result); r.readAsDataURL(b); });
  }, { pics, COLS, ROWS, CELL_MIN });
  await browser.close();
  fs.writeFileSync(path.join(dir, "compare.jpg"), Buffer.from(data.split(",")[1], "base64"));
  console.log(path.join(dir, "compare.jpg"));
}

function gate(slug) {
  const base = path.join(OUT, slug);
  const dirs = fs.existsSync(base) ? fs.readdirSync(base).filter((d) => fs.statSync(path.join(base, d)).isDirectory()) : [];
  let any = false, fail = false;
  for (const d of dirs) {
    const j = judge(path.join(base, d));
    if (!j) continue;
    any = true;
    for (const l of j.bad) { console.log(`${d} · ${l}`); fail = true; }
    for (const l of j.accepted) console.log(`${d} · ${l}`);
  }
  if (!any) { console.log(`${slug}: 커서 쓸기 결과 없음 — node tools/cursor-sweep.cjs <원본> --to ${slug}/index 와 사본을 잰다`); process.exit(2); }
  process.exit(fail ? 1 : 0);
}

(async () => {
  if (argv[0] === "--compare") return compare(argv[1]);
  if (argv[0] === "--gate") return gate(argv[1]);
  if (!argv[0] || argv[0].startsWith("--")) { console.log(fs.readFileSync(__filename, "utf8").split("\n").filter((l) => l.startsWith("//")).map((l) => l.slice(3)).join("\n")); process.exit(2); }
  await record(argv[0]);
})().catch((e) => { console.error(e); process.exit(1); });
