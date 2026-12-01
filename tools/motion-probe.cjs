#!/usr/bin/env node
// 움직임을 시간(스크롤 움직임은 스크롤 자리, 커서 움직임은 커서와의 거리)으로 재서 원본과 사본을 숫자로 견준다.
// interact.cjs 의 전후 그림으로는 곡선·길이·지연이 달라도 끝 모양만 같으면 못 잡는다.
//
//   node tools/motion-probe.cjs https://example.com/ --to <slug>/index              원본 → _study/probe/<slug>/index-1440/orig.json
//   node tools/motion-probe.cjs library/<slug>/index.html --to <slug>/index         사본 → …/mine.json (로컬 파일은 이 도구가 http 로 띄워 연다)
//   node tools/motion-probe.cjs --compare <slug>/index [--width 1440] [--no-image] 견준 표 compare.json · 곡선을 겹친 그림 compare.jpg(--no-image 면 브라우저 없이 표만)
//   node tools/motion-probe.cjs --gate <slug>                                       걸린 줄을 한 줄에 하나 찍는다 — 종료 0 통과 · 1 걸림 · 2 결과 없음
//     (사본이 고칠 수 없는 내용 탓 차이는 <page>-<폭>/accept.json 에 [{ "match": "걸린 줄 토막", "why": "이유" }] — 「받아들임」으로 따로 찍고 세지 않는다)
//
// 재는 것: --only load,hover,click,nav(기본) — 스크롤과 커서는 자리를 짚어야 짝이 맞아서 따로 켠다
//   --scroll <css|page>  그 장을 위에서 아래로 지나며 scrub·pin 값    --cursor <css>  그 안에서 커서 거리에 따라 바뀌는 값(굵기 호버·자석)
//   --nav <css>  누를 안쪽 링크(기본: 첫 화면의 다른 페이지 링크)      --hover <css>  호버·클릭 후보를 그 안으로 좁힌다
//   --width 390 · --wait 3000 · --max-hover 16 · --max-click 6 · --repeat 3(넘김을 여러 번 재 가운데 값) · --out <폴더>(--to 대신)
//   폭으로 기기를 정한다 — 390 폰 · 834 태블릿(둘 다 손가락이라 호버 없음) · 1440 데스크톱
//   --full  모두 잰다: 위 넷 + 페이지 전체 스크롤 + 휠 굴림(부드러운 스크롤 세기) + 드래그(끌어 넘기는 판) + 화면 모양(문서 높이·가로 넘침·머리줄)
//
//   node tools/motion-probe.cjs --site <slug> [--widths 390,834,1440] [--pages index,about] [--mine-only] [--fresh]
//     meta.json pages 마다 세 폭으로 원본·사본을 --full 로 재고(잴 때마다 browser-slot 자리를 따로 잡는다) 견준다. 이미 --full 로 잰 원본은 건너뛴다(--fresh 면 다시)
//   node tools/motion-probe.cjs --gate <slug> --full   세 폭 × 페이지마다 --full 결과가 다 있어야 통과(없으면 「결과 없음」 줄)
// 실제 사이트에 무언가 보내지 않도록 GET 이 아닌 요청은 막는다. 맥미니에서는 PW_CHANNEL=chrome.

const path = require("path");
const fs = require("fs");
const http = require("http");
const zlib = require("zlib");
const { execSync } = require("child_process");
const { INVENTORY } = require("./inventory.cjs");

const root = path.resolve(__dirname, "..");
const probeRoot = path.join(root, "_study", "probe");
const argv = process.argv.slice(2);
const opt = (n, d) => (argv.includes(`--${n}`) ? argv[argv.indexOf(`--${n}`) + 1] : d);

// 분석·광고 요청 — 사이트 움직임과 상관없고 원본만 무겁게 한다
const TRACKERS = /(^|\.)(googletagmanager\.com|google-analytics\.com|analytics\.google\.com|doubleclick\.net|googleadservices\.com|googlesyndication\.com|facebook\.net|facebook\.com|clarity\.ms|hotjar\.com|bat\.bing\.com|yimg\.jp|line-scdn\.net|omni-databank\.com|flvcdn\.net|ebis\.ne\.jp|ads-twitter\.com|licdn\.com|tiktok\.com|criteo\.(com|net)|adsrvr\.org|yahoo\.co\.jp)$/;
// 기록 꼴이 바뀌면 올린다 — 원본과 사본을 다른 판으로 재면 같은 움직임도 다르게 나온다
const VERSION = 12;
// --full 기록은 재는 것이 달라 판을 따로 둔다 — 원본은 --full, 사본은 예전 꼴이면 견줄 수 없다
const FULL_VERSION = 13;
const WIDTHS = [390, 834, 1440];
const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1";
const IPAD = "Mozilla/5.0 (iPad; CPU OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1";
const MAC = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Safari/537.36";
// 태블릿은 첫 화면 높이가 데스크톱과 다르고 손가락이라 호버가 없다 — 폰 꼴로 재면 태블릿 배치(두 단·서랍 메뉴)를 못 본다
const device = (W) => (W <= 500 ? { H: 844, touch: true, ua: IPHONE } : W <= 1100 ? { H: 1194, touch: true, ua: IPAD } : { H: 900, touch: false, ua: MAC });
// 처음 정한 기준 — 지연·길이 ±10%(최소 40ms), 끝값 ±5%(성분마다 바닥값), 곡선 평균 차 0.05, 스크롤 자리 ±10%(최소 0.05 화면)
const TOL = { time: 0.1, timeMin: 40, end: 0.05, curve: 0.05, curveScreen: 0.15, scroll: 0.1, scrollMin: 0.05, dist: 0.1, distMin: 24 };
const COLORS = ["color", "background-color", "border-top-color", "fill", "stroke", "text-decoration-color"];
const PROPS = ["transform", "translate", "rotate", "scale", "opacity", "visibility", ...COLORS, "clip-path", "width", "height", "filter", "font-variation-settings", "stroke-dashoffset", "letter-spacing", "background-position"];
// 이보다 작게 바뀌면 움직임으로 치지 않고, 끝값 ±5% 가 이보다 좁으면 이것을 쓴다
const FLOOR = (k) =>
  k === "translate" ? 2 : k === "scale" ? 0.02 : k === "rotate" ? 1 : k === "opacity" ? 0.02 : COLORS.includes(k) ? 6
    : k.startsWith("fvs:") ? 5 : k === "clip-path" ? 1 : k === "filter" ? 0.5 : k === "letter-spacing" ? 0.3 : k === "canvas" ? 6 : 2;
const KO = { tool: "도구", "hover-in": "호버 들어감", "hover-out": "호버 나감", click: "클릭", nav: "페이지 넘김", load: "로더", scroll: "스크롤", cursor: "커서 거리", wheel: "휠 굴림", drag: "드래그", layout: "화면 모양", cover: "재기" };

// ───────── 값 풀기: 계산 스타일 글자 → 성분 벡터 ─────────
const nums = (s) => (String(s).match(/-?\d*\.?\d+(?:e[-+]?\d+)?/gi) || []).map(Number);
function oklab(L, a, b, A = 1) {
  if (L > 1.5) L /= 100;
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3, m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3, s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  const lin = [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s];
  const g = (x) => 255 * (x <= 0.0031308 ? 12.92 * x : 1.055 * Math.pow(Math.max(x, 0), 1 / 2.4) - 0.055);
  return [...lin.map(g), A * 255];
}
// 투명도로 곱한 값으로 둔다 — 투명(0,0,0,0)에서 반투명으로 가는 것과 불투명 색끼리 바뀌는 것을 rgb 숫자가 아니라 화면에 칠해지는 양으로 견주게
function rgba(s) {
  s = String(s).trim();
  const n = nums(s);
  if (!s || s === "transparent" || s === "none") return [0, 0, 0, 0];
  let c;
  if (/^color\(srgb/.test(s)) c = [n[0] * 255, n[1] * 255, n[2] * 255, (n[3] ?? 1) * 255];
  else if (/^oklch\(/.test(s)) { const h = ((n[2] || 0) * Math.PI) / 180; c = oklab(n[0], n[1] * Math.cos(h), n[1] * Math.sin(h), n[3] ?? 1); }
  else if (/^oklab\(/.test(s)) c = oklab(n[0], n[1], n[2], n[3] ?? 1);
  else c = n.length >= 3 ? [n[0], n[1], n[2], (n[3] ?? 1) * 255] : [0, 0, 0, 0];
  const a = c[3] / 255;
  return [c[0] * a, c[1] * a, c[2] * a, c[3]];
}
// transform 과 따로 쓴 translate·rotate·scale 을 한 기하로 합친다 — 원본과 사본이 다른 쪽을 써도 같은 움직임으로 보게
function geom(tr, tl, ro, sc, w, h) {
  let [a, b, c, d, e, f] = [1, 0, 0, 1, 0, 0];
  const m = nums(tr);
  if (/^matrix3d/.test(tr)) [a, b, c, d, e, f] = [m[0], m[1], m[4], m[5], m[12], m[13]];
  else if (/^matrix/.test(tr)) [a, b, c, d, e, f] = m;
  const pct = (v, size) => (/%$/.test(v) ? (parseFloat(v) / 100) * size : parseFloat(v) || 0);
  const tp = tl && tl !== "none" ? tl.split(/\s+/) : [];
  const sp = sc && sc !== "none" ? nums(sc) : [];
  const rot = ro && ro !== "none" ? nums(ro).slice(-1)[0] || 0 : 0;
  // scaleX(0)(접힌 밑줄)은 첫 열이 0 이라 둘째 열로 푼다 — 그냥 나누면 scale(0,1) 이 (1,0) 으로 읽혀 transform 으로 쓴 쪽과 scale 로 쓴 쪽이 달라 보인다
  const kx = Math.hypot(a, b), ky = kx ? (a * d - b * c) / kx : Math.hypot(c, d);
  return {
    translate: [e + pct(tp[0] || "0", w), f + pct(tp[1] || "0", h)],
    scale: [kx * (sp[0] ?? 1), ky * (sp[1] ?? sp[0] ?? 1)],
    rotate: [((kx ? Math.atan2(b, a) : ky ? Math.atan2(-c, d) : 0) * 180) / Math.PI + rot],
  };
}
function vectors(v) {
  const P = Object.fromEntries(PROPS.map((p, i) => [p, v[i]]));
  const w = v[PROPS.length], h = v[PROPS.length + 1];
  const out = geom(P.transform, P.translate, P.rotate, P.scale, w, h);
  // visibility:hidden 은 화면에서 opacity 0 과 같다 — 원본과 사본이 다른 쪽으로 숨겨도 같은 움직임으로 보게
  out.opacity = [P.visibility === "hidden" ? 0 : +P.opacity];
  for (const c of COLORS) out[c] = rgba(P[c]);
  out["clip-path"] = P["clip-path"] === "none" ? [] : nums(P["clip-path"]);
  out.width = [parseFloat(P.width) || w];
  out.height = [parseFloat(P.height) || h];
  out.filter = P.filter === "none" ? [] : nums(P.filter);
  for (const [, ax, n] of String(P["font-variation-settings"]).matchAll(/["'](\w{4})["']\s+(-?[\d.]+)/g)) out[`fvs:${ax}`] = [+n];
  out.dash = [parseFloat(P["stroke-dashoffset"]) || 0];
  out["letter-spacing"] = [parseFloat(P["letter-spacing"]) || 0];
  // 눈금 띠·흐르는 무늬처럼 바탕 그림만 미는 스크롤 연출
  out["background-position"] = nums(P["background-position"]).slice(0, 2);
  return out;
}
const padTo = (v, n) => (v.length >= n ? v : v.concat(Array(n - v.length).fill(0)));
const sub = (a, b) => { const n = Math.max(a.length, b.length); a = padTo(a, n); b = padTo(b, n); return a.map((x, i) => x - b[i]); };
const dot = (a, b) => a.reduce((s, x, i) => s + x * (b[i] || 0), 0);
const big = (d, k) => d.some((x) => Math.abs(x) >= FLOOR(k));
const r2 = (x) => (Math.abs(x) >= 100 ? Math.round(x) : Math.round(x * 100) / 100);

// ───────── 한 줄(요소 하나·성분 하나)의 지연·길이·끝값·곡선 ─────────
// 진행률은 시작값→끝값 방향으로 잰다(넘쳤다 돌아오는 back 곡선은 1 을 넘는다). 갔다가 돌아오는 것은 가장 멀리 간 자리를 끝으로 본다.
function summarize(ts, vs, t0, key) {
  let i0 = 0;
  for (let i = 0; i < ts.length; i++) if (ts[i] <= t0) i0 = i;
  const v0 = vs[i0], vE = vs[vs.length - 1];
  let peak = vE, far = 0;
  for (let i = i0; i < vs.length; i++) { const d = Math.hypot(...sub(vs[i], v0)); if (d > far) (far = d), (peak = vs[i]); }
  if (!big(sub(peak, v0), key)) return null;
  const pulse = Math.hypot(...sub(vE, v0)) < far * 0.25;
  const d = sub(pulse ? peak : vE, v0), L2 = dot(d, d) || 1;
  const p = vs.map((v) => dot(sub(v, v0), d) / L2);
  let start = null, end = null;
  for (let i = i0 + 1; i < ts.length; i++) if (start == null && Math.abs(p[i]) > 0.02) start = ts[i];
  if (start == null) return null;
  if (pulse) { for (let i = ts.length - 1; i > i0; i--) if (Math.abs(p[i]) > 0.02) { end = ts[Math.min(i + 1, ts.length - 1)]; break; } }
  else { end = ts[ts.length - 1]; for (let i = ts.length - 1; i > i0; i--) { if (Math.abs(p[i] - 1) > 0.02) break; end = ts[i]; } }
  const dur = Math.max(0, end - start);
  // 기록은 바뀐 프레임만 남으니 사이 값은 앞 값을 그대로 쓴다
  const at = (t) => { let v = p[i0]; for (let i = i0; i < ts.length && ts[i] <= t; i++) v = p[i]; return v; };
  const curve = Array.from({ length: 10 }, (_, k) => r2(dur ? at(start + ((k + 0.5) / 10) * dur) : 1));
  const series = [];
  const step = Math.max(1, Math.ceil((ts.length - i0) / 80));
  for (let i = i0; i < ts.length; i += step) series.push([Math.round(ts[i] - t0), r2(p[i])]);
  series.push([Math.round(ts[ts.length - 1] - t0), r2(p[p.length - 1])]);
  return { delay: Math.round(start - t0), dur: Math.round(dur), from: v0.map(r2), to: (pulse ? peak : vE).map(r2), delta: d.map(r2), curve, pulse, series };
}

// 바뀐 프레임 기록 → 성분마다 가장 크게 움직인 요소 하나(대표)와 엇갈림(가장 이른·늦은 시작 차)
// byFrom: 쉬는 값이 다른 묶음(굵은 제목 글자 700 과 가는 낱말 300)을 따로 본다 — 합치면 배치에 따라 대표가 이쪽저쪽으로 바뀐다
function tracks(rec, byFrom = false) {
  const per = new Map();
  for (const [t, i, v] of rec.log) {
    if (!per.has(i)) per.set(i, []);
    per.get(i).push([t, vectors(v)]);
  }
  const byKey = {};
  for (const [i, rows] of per) {
    if (rec.base[i]) rows.unshift([rec.armAt, vectors(rec.base[i])]);
    const keys = new Set(rows.flatMap(([, o]) => Object.keys(o)));
    const sums = {};
    for (const key of keys) {
      const ts = rows.map(([t]) => t), vs = rows.map(([, o]) => o[key] || []);
      sums[key] = summarize(ts, vs, rec.t0, key);
    }
    // 글꼴 굵기·자간이 바뀌면 글자 폭도 따라 바뀐다 — 그건 움직임이 아니라 결과라 뺀다(사본 글꼴이 달라 늘 걸린다)
    const typo = Object.keys(sums).some((k) => sums[k] && (k.startsWith("fvs:") || k === "letter-spacing"));
    for (const [key, s] of Object.entries(sums)) {
      if (!s || (typo && (key === "width" || key === "height"))) continue;
      const size = Math.hypot(...s.delta) / FLOOR(key);
      const k = byFrom ? `${key}@${s.from.map((x) => Math.round(x / FLOOR(key)) * FLOOR(key)).join(",")}` : key;
      (byKey[k] ||= []).push({ ...s, size, el: rec.els[i] });
    }
  }
  const out = [];
  for (const [key, list] of Object.entries(byKey)) {
    list.sort((a, b) => b.size - a.size || a.delay - b.delay);
    // 크기가 거의 같으면(판과 그 위 쪽지가 둘 다 5px 뜸) 대상에 가까운 요소를 대표로 — 지연 몇 ms 차로 고르면 원본·사본이 다른 요소를 대표로 뽑는다
    const near = { self: 0, child: 1, parent: 2, other: 3 };
    const main = list.filter((x) => x.size >= list[0].size * 0.95).sort((a, b) => near[a.el.rel] - near[b.el.rel] || a.delay - b.delay)[0], delays = list.filter((x) => x.size > main.size * 0.5).map((x) => x.delay);
    out.push({ key, n: list.length, spread: Math.max(...delays) - Math.min(...delays), ...main, size: undefined });
  }
  return out;
}

// ───────── 화면 화소 ─────────
function png(buf) {
  let p = 8, w, h, ct;
  const idat = [];
  while (p < buf.length) {
    const len = buf.readUInt32BE(p), type = buf.toString("ascii", p + 4, p + 8), data = buf.subarray(p + 8, p + 8 + len);
    if (type === "IHDR") { w = data.readUInt32BE(0); h = data.readUInt32BE(4); ct = data[9]; if (data[8] !== 8 || data[12]) throw new Error("png: 8비트·비월 없음만 읽는다"); }
    else if (type === "IDAT") idat.push(data);
    else if (type === "IEND") break;
    p += 12 + len;
  }
  const bpp = { 0: 1, 2: 3, 4: 2, 6: 4 }[ct], raw = zlib.inflateSync(Buffer.concat(idat)), stride = w * bpp, px = Buffer.alloc(h * stride);
  for (let y = 0; y < h; y++) {
    const f = raw[y * (stride + 1)], src = y * (stride + 1) + 1, row = y * stride, up = row - stride;
    for (let x = 0; x < stride; x++) {
      const a = x >= bpp ? px[row + x - bpp] : 0, b = y ? px[up + x] : 0, c = x >= bpp && y ? px[up + x - bpp] : 0;
      let v = raw[src + x];
      if (f === 1) v += a;
      else if (f === 2) v += b;
      else if (f === 3) v += (a + b) >> 1;
      else if (f === 4) { const pa = Math.abs(b - c), pb = Math.abs(a - c), pc = Math.abs(a + b - 2 * c); v += pa <= pb && pa <= pc ? a : pb <= pc ? b : c; }
      px[row + x] = v & 255;
    }
  }
  return { w, h, bpp, px };
}
function lum(img, gw, gh) {
  const g = new Float32Array(gw * gh), n = new Float32Array(gw * gh);
  for (let y = 0; y < img.h; y++) {
    const gy = Math.min(gh - 1, Math.floor((y * gh) / img.h));
    for (let x = 0; x < img.w; x++) {
      const i = (y * img.w + x) * img.bpp, k = gy * gw + Math.min(gw - 1, Math.floor((x * gw) / img.w));
      g[k] += img.bpp >= 3 ? 0.299 * img.px[i] + 0.587 * img.px[i + 1] + 0.114 * img.px[i + 2] : img.px[i];
      n[k]++;
    }
  }
  for (let k = 0; k < g.length; k++) g[k] /= n[k] || 1;
  return g;
}
const diff = (a, b) => { let s = 0; for (let i = 0; i < a.length; i++) s += Math.abs(a[i] - b[i]); return s / a.length / 255; };
// 두 장 사이에 화면 내용이 가로·세로로 몇 칸 밀렸나 — 겹치는 곳의 차가 가장 작은 밀림을 찾고 이웃 셋으로 칸 아래까지 다듬는다
function shift(a, b, gw, gh) {
  const best = (dx, dy) => { let s = 0, n = 0; for (let y = Math.max(0, -dy); y < Math.min(gh, gh - dy); y++) for (let x = Math.max(0, -dx); x < Math.min(gw, gw - dx); x++) { s += Math.abs(a[(y + dy) * gw + x + dx] - b[y * gw + x]); n++; } return n ? s / n : 1e9; };
  // 빈 판끼리(아직 아무것도 안 그린 캔버스)는 어느 밀림이나 차가 같다 — 밀리지 않은 것으로 본다
  const flat = (g) => { let lo = Infinity, hi = -Infinity; for (const v of g) (lo = Math.min(lo, v)), (hi = Math.max(hi, v)); return hi - lo < 1; };
  if (flat(a) && flat(b)) return [0, 0];
  // 차가 같으면 0 에 가까운 밀림을 고른다(가운데부터 바깥으로 본다)
  const find = (range, f) => {
    let m = 0, mv = Infinity;
    const vals = {};
    for (let k = 0; k <= 2 * range; k++) { const s = k % 2 ? (k + 1) / 2 : -k / 2; vals[s] = f(s); if (vals[s] < mv) (mv = vals[s]), (m = s); }
    const l = vals[m - 1], r = vals[m + 1];
    return l != null && r != null && l + r - 2 * mv > 0 ? m + (l - r) / (2 * (l + r - 2 * mv)) : m;
  };
  const dx = find(Math.floor(gw / 3), (s) => best(s, 0));
  const dy = find(Math.floor(gh / 3), (s) => best(Math.round(dx), s));
  return [-dx, -dy];
}
// 장면 필름 — CDP 스크린캐스트로 바뀐 프레임만 시간과 함께 받는다(로더·페이지 넘김처럼 볼 대상이 정해지지 않은 움직임)
async function film(page) {
  const cdp = await page.context().newCDPSession(page), frames = [];
  cdp.on("Page.screencastFrame", ({ data, metadata, sessionId }) => {
    cdp.send("Page.screencastFrameAck", { sessionId }).catch(() => {});
    try { frames.push({ t: metadata.timestamp * 1000, g: lum(png(Buffer.from(data, "base64")), 64, 40) }); } catch {}
  });
  await cdp.send("Page.startScreencast", { format: "png", maxWidth: 320, maxHeight: 240, everyNthFrame: 1 });
  return { frames, stop: () => cdp.send("Page.stopScreencast").catch(() => {}).then(() => cdp.detach().catch(() => {})) };
}
// 화면 화소로 잰 넘김·로더. 시작·끝은 처음 화면·끝 화면과의 거리로 잡는다 — 가장 큰 프레임 변화에 견주면
// 대비가 엷은 자리표시 화면은 서서히 끝나는 꼬리가 문턱 밑으로 일찍 잘려 원본보다 짧게 나온다.
// 곡선은 프레임 사이 변화량을 쌓은 것이다(늘 도는 배경의 평소 변화량은 뺀다).
function activity(frames, t0, base) {
  const fs_ = frames.filter((f) => f.t >= t0 - 1);
  if (fs_.length < 3) return null;
  const pre = frames.filter((f) => f.t < t0 - 1);
  const F0 = (pre[pre.length - 1] || fs_[0]).g, Fe = fs_[fs_.length - 1].g;
  const d0 = fs_.map((f) => diff(f.g, F0)), de = fs_.map((f) => diff(f.g, Fe));
  const m0 = Math.max(...d0), me = Math.max(...de), noise = base * 3;
  if (m0 < 0.002) return null;
  const si = d0.findIndex((d) => d > Math.max(0.02 * m0, noise));
  // 가장 큰 변화도 늘 도는 배경의 흔들림 안쪽이면 움직임이 없는 것이다(eladiodieste 상세 390 이 여기서 죽었다)
  if (si < 0) return null;
  let ei = fs_.length - 1;
  for (let i = fs_.length - 1; i > si; i--) { if (de[i] > Math.max(0.02 * me, noise)) break; ei = i; }
  const acts = [];
  for (let i = 1; i < fs_.length; i++) acts.push([fs_[i].t, Math.max(0, diff(fs_[i].g, fs_[i - 1].g) - base * 1.5)]);
  // 끝 화면과의 거리가 끝까지 안 줄면(마키·영상이 늘 돌면) 프레임 변화가 평소로 떨어진 때를 끝으로 본다
  if (ei >= fs_.length - 2) {
    const thr = Math.max(0.0004, 0.05 * Math.max(0, ...acts.map(([, a]) => a)));
    const live = acts.filter(([t, a]) => a > thr && t >= fs_[si].t);
    if (live.length) ei = fs_.findIndex((f) => f.t === live[live.length - 1][0]);
  }
  const start = fs_[si].t, end = fs_[ei].t, dur = end - start;
  const span = acts.filter(([t]) => t > start && t <= end), total = span.reduce((sum, [, a]) => sum + a, 0) || 1;
  let c = 0;
  const cum = span.map(([t, a]) => [t, (c += a) / total]);
  const at = (t) => { let v = 0; for (const [tt, cc] of cum) if (tt <= t) v = cc; return v; };
  // 빠졌다 들어오는 넘김은 가운데 멈춤(바뀌지 않는 프레임)을 찾아 셋으로 나눈다 — 멈춤은 다음 페이지를 받아 붙이는 환경 몫이라 따로 적는다
  let phases = null;
  if (span.length > 4) {
    let best = null, runStart = null, prevT = start;
    for (const [t, a] of span) {
      // 화면이 안 바뀌면 스크린캐스트는 프레임을 아예 안 보낸다 — 프레임 사이 빈 시간도 멈춤이다
      if (t - prevT >= 80 && (!best || t - prevT > best[1] - best[0])) best = [prevT, t];
      const still = a < Math.max(0.0004, 0.01 * Math.max(...span.map(([, x]) => x)));
      if (still && runStart == null) runStart = prevT;
      if (!still && runStart != null) { if (!best || t - runStart > best[1] - best[0]) best = [runStart, t]; runStart = null; }
      prevT = t;
    }
    if (best && best[1] - best[0] >= 80 && best[0] > start && best[1] < end) phases = { out: Math.round(best[0] - start), hold: Math.round(best[1] - best[0]), in: Math.round(end - best[1]) };
  }
  return {
    phases,
    delay: Math.round(start - t0), dur: Math.round(dur), to: [r2(total * 100)], delta: [r2(total * 100)],
    curve: Array.from({ length: 10 }, (_, k) => r2(dur ? at(start + ((k + 0.5) / 10) * dur) : 1)),
    series: [[Math.round(start - t0), 0], ...cum.map(([t, cc]) => [Math.round(t - t0), r2(cc)])],
  };
}

// ───────── 페이지 안 기록기 ─────────
// 이벤트 뒤 rAF 마다 대상·자손·바뀐 요소의 계산 스타일을 읽어 바뀐 것만 남긴다. 시각은 이벤트의 timeStamp 와 같은 performance 시계다.
const SAMPLER = (PROPS) => {
  if (window.__mp) return;
  const mp = (window.__mp = { els: [], last: [], base: [], log: [], skip: new Set(), on: false, collect: false, seen: new Set(), css: [] });
  mp.read = (i) => {
    const { el, ps } = mp.els[i], cs = getComputedStyle(el, ps || null);
    return PROPS.map((p) => cs.getPropertyValue(p)).concat(el.offsetWidth || 0, el.offsetHeight || 0);
  };
  mp.add = (el, ps = "", rel = "other") => {
    if (!(el instanceof Element) || mp.skip.has(el) || mp.els.length >= 300) return;
    // 재는 중에 새로 잡힌 요소도 대상과의 관계로 매긴다 — 대상을 감싼 폼의 빛처럼 조상인데 「밖」으로 적히면 대표 고르기가 흔들린다
    const tg = mp.target;
    if (rel === "other" && tg && tg !== el) rel = el.contains(tg) ? "parent" : tg.contains(el) ? "child" : "other";
    if (mp.els.some((e) => e.el === el && e.ps === ps)) return;
    if (ps) { const c = getComputedStyle(el, ps).content; if (!c || c === "none" || c === "normal") return; }
    const r = el.getBoundingClientRect(), cl = (e) => (e && typeof e.className === "string" ? e.className.trim().split(/\s+/).slice(0, 2).join(".") : "");
    const tag = el.tagName.toLowerCase(), cls = cl(el), up = el.parentElement;
    // 모양 이름 — 몇 초마다 새로 끼우는 요소도 같은 이름이라, 손대지 않을 때 바뀐 것을 다음 판에서도 알아본다
    const sig = `${up ? up.tagName.toLowerCase() + "." + cl(up) : ""}>${tag}.${cls}${ps}`;
    mp.els.push({ el, ps, rel, tag, cls, sig, w: Math.round(r.width), h: Math.round(r.height) });
    const v = mp.read(mp.els.length - 1);
    mp.last.push(v.join("|"));
    mp.base.push(mp.on ? null : v);
    if (mp.on) mp.log.push([performance.now(), mp.els.length - 1, v]);
  };
  mp.reset = () => { mp.els = []; mp.last = []; mp.base = []; };
  // 바뀔 때마다 새로 만드는 요소(칸마다 다시 쓰는 제목 글자)가 칸을 채워 뒤에 바뀌는 요소가 못 들어오지 않게, 빠진 요소를 덜어 낸다
  mp.prune = () => { const keep = mp.els.map((e, i) => (e.el.isConnected ? i : -1)).filter((i) => i >= 0); mp.els = keep.map((i) => mp.els[i]); mp.last = keep.map((i) => mp.last[i]); mp.base = keep.map((i) => mp.base[i]); };
  mp.watch = (root) => {
    mp.reset();
    if (!root) return;
    for (const ps of ["", "::before", "::after"]) mp.add(root, ps, "self");
    [...root.querySelectorAll("*")].slice(0, 60).forEach((el) => { mp.add(el, "", "child"); mp.add(el, "::before", "child"); mp.add(el, "::after", "child"); });
    if (root.parentElement) mp.add(root.parentElement, "", "parent");
  };
  // 쉬는 창에서 스스로 바뀐 요소는 뺀다. 다만 값이 그대로인데 매 프레임 style 을 다시 쓰는 것(멈춰 선 커서 판)은 뺄 것이 아니다 —
  // 그런 판은 짠 방식(바뀔 때만 쓰나·늘 쓰나)에 따라 원본·사본 한쪽만 빠져 같은 움직임이 「있음 ↔ 없음」으로 갈린다
  mp.snap = (el) => { const cs = getComputedStyle(el); return PROPS.map((p) => cs.getPropertyValue(p)).join("|"); };
  mp.restSeen = new Map();
  // 지수 감속으로 따라오는 커서는 1px 아래로 끝없이 움직인다 — 그 꼬리는 바뀐 것으로 치지 않는다(바로 멈추는 사본 커서와 갈리지 않게)
  const num = (s) => (s.match(/-?\d*\.?\d+(?:e[-+]?\d+)?/gi) || []).map(Number);
  const moved = (a, b) => { const x = num(a), y = num(b); return x.length !== y.length || x.some((v, i) => Math.abs(v - y[i]) > (Math.max(Math.abs(v), Math.abs(y[i])) > 2 ? 1 : 0.02)); };
  mp.endRest = () => {
    mp.rest = false;
    for (const [el, r] of mp.restSeen) if (r.n === 1 || moved(mp.snap(el), r.v)) mp.skip.add(el);
    mp.restSeen.clear();
  };
  new MutationObserver((list) => {
    for (const m of list) {
      if (mp.rest) { const r = mp.restSeen.get(m.target); if (r) r.n++; else mp.restSeen.set(m.target, { n: 1, v: mp.snap(m.target) }); }
      else if (mp.collect) mp.add(m.target);
    }
  }).observe(document.documentElement, { subtree: true, attributes: true, attributeFilter: ["style", "class"] });
  const anims = () => {
    for (const a of document.getAnimations()) {
      if (mp.seen.has(a)) continue;
      mp.seen.add(a);
      const ef = a.effect, tg = ef && ef.target;
      if (!tg || mp.rest || !mp.collect) continue;
      const tm = ef.getTiming();
      if (tm.iterations === Infinity) continue;
      mp.add(tg, ef.pseudoElement || "");
      mp.css.push({ prop: a.transitionProperty || a.animationName || "", duration: tm.duration, delay: tm.delay, easing: tm.easing, tag: tg.tagName.toLowerCase(), ps: ef.pseudoElement || "" });
    }
  };
  mp.tick = (t) => {
    if (!mp.on) return;
    mp.frames.push(t);
    mp.scrolled = Math.max(mp.scrolled, Math.abs(scrollY - mp.y0));
    if (mp.scrollAt == null && mp.scrolled > 2) mp.scrollAt = t;
    anims();
    for (let i = 0; i < mp.els.length; i++) {
      // 문서에서 빠진 요소(바뀔 때마다 새로 만드는 글자 등)는 빈 값을 내 움직임으로 잘못 보인다
      if (!mp.els[i].el.isConnected) continue;
      const v = mp.read(i), s = v.join("|");
      if (s !== mp.last[i]) { mp.log.push([t, i, v]); mp.last[i] = s; mp.lastChange = t; }
    }
    requestAnimationFrame(mp.tick);
  };
  mp.arm = (want, target, collect = true) => {
    anims();
    mp.log = []; mp.css = []; mp.frames = []; mp.t0 = null; mp.want = want; mp.target = target; mp.armAt = performance.now(); mp.lastChange = mp.armAt;
    mp.y0 = scrollY; mp.scrolled = 0; mp.scrollAt = null;
    mp.base = mp.els.map((_, i) => mp.read(i));
    mp.last = mp.base.map((v) => v.join("|"));
    mp.collect = collect; mp.on = true;
    requestAnimationFrame(mp.tick);
  };
  const hit = (e) => {
    if (!mp.on || mp.t0 != null || !mp.want.includes(e.type)) return;
    const tg = mp.target;
    if (tg && e.type === "pointerover" && !tg.contains(e.target)) return;
    if (tg && e.type === "pointerout" && (!tg.contains(e.target) || tg.contains(e.relatedTarget))) return;
    mp.t0 = e.timeStamp;
  };
  for (const ty of ["pointerover", "pointerout", "click", "pointerdown"]) addEventListener(ty, hit, true);
  mp.harvest = () => {
    mp.on = false; mp.collect = false;
    // 재는 동안 프레임이 끊겼나 — 기계가 바쁘면 rAF 가 수백 ms 멈춰 지연·곡선이 그만큼 틀어진다
    const from = mp.t0 ?? mp.armAt, upto = (mp.lastChange ?? from) + 100, fr = mp.frames.filter((t) => t >= from - 20 && t <= upto);
    const gap = fr.slice(1).reduce((m, t, i) => Math.max(m, t - fr[i]), 0);
    return { t0: from, armAt: mp.armAt, log: mp.log, base: mp.base, css: mp.css, gap: Math.round(gap), scrolled: mp.scrolled > innerHeight * 0.25, scrollAt: mp.scrollAt, els: mp.els.map(({ el, ...d }) => d) };
  };
};

// ───────── 기록 ─────────
async function record(target) {
  const { chromium } = require(path.join(execSync("npm root -g").toString().trim(), "playwright"));
  const W = Number(opt("width", "1440")), { H, touch, ua: UA } = device(W);
  const full = argv.includes("--full");
  const only = full ? ["load", "hover", "click", "nav", "scroll", "wheel", "drag", "layout"] : opt("only", "load,hover,click,nav").split(",");
  if (opt("scroll") && !only.includes("scroll")) only.push("scroll");
  if (opt("cursor")) only.push("cursor");
  const firstWait = Number(opt("wait", "3000"));
  let server = null, url = target;
  if (!/^https?:/.test(target)) {
    const file = path.resolve(target), base = file.startsWith(root + path.sep) ? root : path.dirname(path.dirname(file));
    server = await serve(base);
    url = `http://127.0.0.1:${server.address().port}/${path.relative(base, file).split(path.sep).map(encodeURIComponent).join("/")}`;
  }
  const browser = await chromium.launch({ channel: process.env.PW_CHANNEL || undefined, args: ["--hide-scrollbars", "--use-angle=metal", "--enable-gpu", "--ignore-gpu-blocklist"] });
  const open = async (withFilm) => {
    const ctx = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 1, userAgent: UA, isMobile: touch, hasTouch: touch });
    // 원본은 분석·광고 스크립트로 주 스레드가 바빠 호버·넘김 지연이 사본보다 늘어진다 — 사이트 움직임과 상관없는 그 요청은 막는다
    await ctx.route("**/*", (r) => (r.request().method() === "GET" && !TRACKERS.test(new URL(r.request().url()).hostname) ? r.continue() : r.abort()));
    // WebGL 은 그린 뒤 버퍼를 비워 캔버스를 읽으면 빈 판이다 — 남기게 해서 스크롤 재기가 화면 캡처(뒤 페이지가 섞임) 대신 캔버스 그림만 읽게
    await ctx.addInitScript(() => {
      const get = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (type, opts) { return get.call(this, type, /webgl/.test(type) ? { ...(opts || {}), preserveDrawingBuffer: true } : opts); };
    });
    const page = await ctx.newPage();
    page.setDefaultTimeout(15000);
    const f = withFilm ? await film(page) : null;
    const t0 = Date.now();
    await page.goto(url, { waitUntil: "load", timeout: 60000 });
    await page.waitForTimeout(firstWait);
    await page.evaluate(SAMPLER, PROPS);
    return { ctx, page, film: f, t0 };
  };
  // 옵션을 같이 남긴다 — 판을 올려 다시 잴 때 기다림·대상 옵션이 같아야 원본과 사본이 같은 조건이 된다
  const out = { v: full ? FULL_VERSION : VERSION, full, url: target, served: url, width: W, height: H, at: new Date().toISOString(), kinds: only, args: argv.slice(1), items: [] };
  const note = (s) => process.stderr.write(s + "\n");
  // 이벤트가 끝나고 값이 멈출 때까지(최소 min, 최대 max) 기다린다
  const settle = async (page, min, max) => {
    const s = Date.now();
    await page.waitForTimeout(min);
    while (Date.now() - s < max) {
      const quiet = await page.evaluate(() => performance.now() - window.__mp.lastChange);
      if (quiet > 450) break;
      await page.waitForTimeout(150);
    }
  };
  const far = (r) => away(r, W, H);
  const restWindow = async (page, ms) => { await page.evaluate(() => (window.__mp.rest = true)); await page.waitForTimeout(ms); await page.evaluate(() => window.__mp.endRest()); };
  const intoView = async (page, sel) => {
    await page.evaluate((s) => document.querySelector(s)?.scrollIntoView({ block: "center", behavior: "instant" }), sel);
    await page.waitForTimeout(800);
    // 부드러운 스크롤(lenis·scroll-behavior)이 아직 미끄러지는 중에 커서가 닿으면 시작이 늦게 잡히고 스크롤 연출이 섞인다 — 자리가 멈출 때까지 더 기다린다
    for (let k = 0, y = -1; k < 25; k++) { const now = await page.evaluate(() => scrollY); if (now === y) break; y = now; await page.waitForTimeout(120); }
    return page.evaluate((s) => { const r = document.querySelector(s)?.getBoundingClientRect(); return r && r.width > 0 && { x: r.x, y: r.y, w: r.width, h: r.height }; }, sel);
  };
  const pick = (items) => { const s = opt("hover"); return s ? items.filter((it) => it.inScope) : items; };
  const scopeMark = (page) => page.evaluate((s) => { if (!s) return; document.querySelectorAll("[data-wfi]").forEach((el) => el.closest(s) && el.setAttribute("data-wfi-in", "")); }, opt("hover"));
  const inventory = async (page) => {
    const items = await page.evaluate(INVENTORY);
    await scopeMark(page);
    const inScope = new Set(await page.evaluate(() => [...document.querySelectorAll("[data-wfi-in]")].map((e) => e.dataset.wfi)));
    return items.map((it) => ({ ...it, inScope: inScope.has(it.id) }));
  };
  // 손대지 않아도 스스로 바뀌는 것(몇 초마다 갈리는 시연 판·돌아가는 목록)을 먼저 본다 — 호버·클릭 동안 마침 바뀐 것을 손 반응으로 세지 않게.
  // 값이 실제로 바뀐 것만 센다: 커서 판처럼 매 프레임 같은 값을 다시 쓰는 것은 바뀐 게 아니다
  const learnAmbient = async (page, ms) => {
    await page.evaluate(() => { window.__mp.reset(); window.__mp.arm([], null, true); });
    await page.waitForTimeout(ms);
    return page.evaluate(() => {
      const r = window.__mp.harvest(), n = new Map();
      for (const [, i] of r.log) n.set(i, (n.get(i) || 0) + 1);
      return [...new Set([...n].filter(([, c]) => c > 1).map(([i]) => r.els[i].sig))];
    });
  };
  let ambient = new Set();
  // 저절로 바뀌는 것은 대상 자신만 남기고 뺀다 — 시간으로 도는 소개가 칸 안 글을 채우는 것처럼 대상 안쪽도 저절로 바뀐다.
  // 누름이 부른 스크롤에 끌려 바뀐 대상 밖(other) 요소(고정 장·스크롤 연출 — 스크롤 재기 몫)도 뺀다
  const own = (rec) => ({ ...rec, log: rec.log.filter(([, i]) => { const e = rec.els[i]; return !((e.rel !== "self" && ambient.has(e.sig)) || (e.rel === "other" && rec.scrolled)); }) });
  // 누름이 화면을 굴리면 대상 자신도 스크롤 자리를 따라 바뀐다(스크롤 안내가 물러나고 채움이 차오름) — 스크롤이 움직이기 전에 시작한 손 반응만 누름 몫이다
  const clickTracks = (rec) => {
    const tr = tracks(own(rec));
    // 스크롤 연출은 구른 그 프레임이나 한두 프레임 뒤에 따라 시작한다 — 스크롤보다 한 프레임 넘게 앞선 것만 남긴다
    return rec.scrolled && rec.scrollAt != null ? tr.filter((t) => t.delay < rec.scrollAt - rec.t0 - 17) : tr;
  };
  const desc = (it) => ({ tag: it.tag, cls: it.cls, text: it.text, x: Math.round(it.x), y: Math.round(it.y), w: Math.round(it.w), h: Math.round(it.h), fixed: it.fixed, href: it.href });

  try {
    // 따로 연 판에서 배운다 — 재는 판에서 배우면 그만큼 늦게 재어 소개가 끝나 넘어가는 곳(시간으로 도는 첫 화면)은 다른 장면을 잰다
    if (only.includes("hover") || only.includes("click")) {
      const l = await open(false);
      ambient = new Set(await learnAmbient(l.page, 8000));
      await l.ctx.close();
    }
    let { ctx, page, film: f, t0 } = await open(only.includes("load"));
    if (f) {
      await f.stop();
      const firstPaint = f.frames.find((fr) => fr.t >= t0 && diff(fr.g, f.frames[0].g) > 0.01) || f.frames[0];
      const tail = f.frames.filter((fr) => fr.t > f.frames[f.frames.length - 1].t - 1200);
      const base = tail.length > 2 ? tail.slice(1).reduce((s, fr, i) => s + diff(fr.g, tail[i].g), 0) / (tail.length - 1) : 0;
      const a = firstPaint && activity(f.frames, firstPaint.t, base);
      out.items.push({ kind: "load", target: { tag: "page" }, tracks: a ? [{ key: "screen", n: 1, spread: 0, ...a, delay: 0 }] : [] });
      note(`로더 ${a ? `${a.dur}ms` : "움직임 없음"}`);
    }
    if (only.includes("layout")) {
      const layout = await page.evaluate(LAYOUT);
      out.items.push({ kind: "layout", target: { tag: "page" }, layout, tracks: [] });
      note(`화면 모양 문서 ${layout.docH}화면 · 가로 넘침 ${layout.overflowX}px · 머리줄 ${layout.header}px`);
    }
    const items = pick(await inventory(page));

    if (only.includes("hover") && !touch) {
      const list = items.slice(0, Number(opt("max-hover", "16")));
      for (const it of list) {
        const sel = `[data-wfi="${it.id}"]`;
        const r = await intoView(page, sel).catch(() => null);
        if (!r) continue;
        const off = far(r);
        // 한 번에 옮긴다 — 여러 걸음으로 끌면 가는 길에 스친 다른 요소의 호버가 이 대상의 움직임으로 섞인다(원본·사본 배치가 달라 스치는 것도 다르다)
        await page.mouse.move(...off, { steps: 1 });
        await page.waitForTimeout(700);
        await restWindow(page, 500);
        // 프레임이 50ms 넘게 끊긴 판은 버리고 두 번까지 다시 잰다
        let rec = {};
        for (let tries = 0; tries < 3; tries++) {
          rec = {};
          for (const [kind, want, to] of [["hover-in", ["pointerover"], [r.x + r.w / 2, r.y + r.h / 2]], ["hover-out", ["pointerout"], off]]) {
            await page.evaluate(([s, w]) => { const el = document.querySelector(s); window.__mp.watch(el); window.__mp.arm(w, el); }, [sel, want]);
            await page.mouse.move(...to, { steps: 1 });
            await settle(page, 900, 3200);
            rec[kind] = await page.evaluate(() => window.__mp.harvest());
          }
          if (rec["hover-in"].gap <= 50 && rec["hover-out"].gap <= 50) break;
          await page.waitForTimeout(700);
        }
        for (const kind of ["hover-in", "hover-out"]) out.items.push({ kind, target: desc(it), tracks: tracks(own(rec[kind])), css: rec[kind].css });
      }
      note(`호버 ${list.length}곳`);
    }
    await ctx.close();

    if (only.includes("click")) {
      const toggles = items.filter((it) => it.toggle).sort((p, q) => Number(q.fixed) - Number(p.fixed)).slice(0, Number(opt("max-click", "6")));
      for (const it of toggles) {
        ({ ctx, page } = await open(false));
        await inventory(page);
        const sel = `[data-wfi="${it.id}"]`;
        const r = await intoView(page, sel).catch(() => null);
        if (!r) { await ctx.close(); continue; }
        const at = [r.x + r.w / 2, r.y + r.h / 2];
        // 사람처럼 손을 먼저 올리고 호버가 다 선 뒤에 누른다 — 올리자마자 누르면 누르는 순간 호버 전환이 몇 % 섰느냐(커서 판이 단추를 감쌌나)로 값이 판마다 갈린다
        if (!touch) {
          await page.evaluate((s) => { const el = document.querySelector(s); window.__mp.watch(el); window.__mp.arm([], el, false); }, sel);
          await page.mouse.move(...at, { steps: 1 });
          await settle(page, 600, 3200);
          await page.evaluate(() => window.__mp.harvest());
        }
        await restWindow(page, 500);
        const before = page.url();
        await page.evaluate((s) => { const el = document.querySelector(s); window.__mp.watch(el); window.__mp.arm(["pointerdown", "click"], el); }, sel);
        if (touch) await page.mouse.click(...at);
        // 사람 손처럼 잠깐 누르고 뗀다 — 바로 떼면 :active(눌림 축소)가 한 프레임에 걸리느냐로 있다·없다가 갈린다. 시각은 누른 때부터 센다
        else { await page.mouse.down(); await page.waitForTimeout(80); await page.mouse.up(); }
        await settle(page, 1000, 4500).catch(() => {});
        if (page.url().split("#")[0] === before.split("#")[0]) {
          const rec = await page.evaluate(() => window.__mp.harvest()).catch(() => null);
          if (rec) out.items.push({ kind: "click", target: desc(it), scrollAt: rec.scrolled && rec.scrollAt != null ? Math.round(rec.scrollAt - rec.t0) : undefined, tracks: clickTracks(rec), css: rec.css });
        }
        await ctx.close();
      }
      note(`클릭 ${toggles.length}곳`);
    }

    if (only.includes("nav")) {
      // 넘김은 기계가 바쁘면 프레임이 빠지고 원본은 다음 페이지를 네트워크로 받는다 — 여러 번 재 길이가 가운데인 판을 쓴다
      const runs = [];
      for (let n = 0; n < Math.max(1, Number(opt("repeat", "1"))); n++) {
        ({ ctx, page } = await open(false));
        const it = await page.evaluate((s) => {
          const key = (u) => u.origin + u.pathname.replace(/\/(index\.html)?$/, "") + u.search;
          const here = key(location);
          const ok = (a) => { const u = new URL(a.href, location.href); const r = a.getBoundingClientRect(); return u.origin === location.origin && key(u) !== here && !a.target && r.width > 4 && r.height > 4 && r.top >= 0 && r.bottom <= innerHeight && getComputedStyle(a).visibility !== "hidden"; };
          const a = s ? document.querySelector(s) : [...document.querySelectorAll("a[href]")].find(ok);
          if (!a) return null;
          a.scrollIntoView({ block: "nearest" });
          const r = a.getBoundingClientRect();
          return { tag: "a", text: (a.innerText || "").trim().slice(0, 32), href: a.getAttribute("href"), x: r.x, y: r.y, w: r.width, h: r.height };
        }, opt("nav"));
        if (!it) { note("페이지 넘김: 누를 안쪽 링크가 없다"); await ctx.close(); break; }
        // 사람처럼 링크 위에 잠깐 머문다 — 바르바 같은 곳은 그동안 다음 페이지를 미리 받는다
        await page.mouse.move(it.x + it.w / 2, it.y + it.h / 2, { steps: 4 });
        await page.waitForTimeout(1200);
        const f2 = await film(page);
        await page.waitForTimeout(900);
        const pre = f2.frames.slice(-12);
        const base = pre.length > 2 ? pre.slice(1).reduce((s, fr, i) => s + diff(fr.g, pre[i].g), 0) / (pre.length - 1) : 0;
        const before = page.url();
        let clickAt = Date.now(), commitAt = null;
        page.on("framenavigated", (fr) => fr === page.mainFrame() && commitAt == null && (commitAt = Date.now()));
        await page.mouse.click(it.x + it.w / 2, it.y + it.h / 2);
        const s = Date.now();
        while (Date.now() - s < 8000) {
          await page.waitForTimeout(200);
          const last = f2.frames[f2.frames.length - 1];
          const moved = page.url() !== before;
          const lastLive = [...f2.frames].reverse().find((fr, i, arr) => arr[i + 1] && diff(fr.g, arr[i + 1].g) > base * 1.5 + 0.002);
          if (moved && Date.now() - s > 1200 && (!lastLive || Date.now() - lastLive.t > 1200 || (last && Date.now() - last.t > 1200))) break;
        }
        await f2.stop();
        const a = activity(f2.frames, clickAt, base);
        runs.push({ it, to: page.url(), commit: commitAt && commitAt - clickAt, a, frames: f2.frames.length });
        await ctx.close();
      }
      // 프레임이 가장 덜 빠진 판을 쓴다 — 기계가 바쁘면 넘김이 끊겨 길게 재진다
      const done = runs.filter((r) => r.a).sort((p, q) => q.frames - p.frames || p.a.dur - q.a.dur);
      const mid = done[0] || runs[0];
      if (mid) {
        out.items.push({ kind: "nav", target: desc(mid.it), to: mid.to, commit: mid.commit, runs: runs.map((r) => r.a && { delay: r.a.delay, dur: r.a.dur, frames: r.frames }), tracks: mid.a ? [{ key: "screen", n: 1, spread: 0, ...mid.a }] : [] });
        note(`페이지 넘김 ${runs.map((r) => (r.a ? `${r.a.delay}+${r.a.dur}ms` : "변화 없음")).join(" · ")} → ${mid.to}`);
      }
    }

    if (only.includes("scroll")) {
      ({ ctx, page } = await open(false));
      out.items.push(...(await probeScroll(page, opt("scroll") || "page", W, H, note)));
      await ctx.close();
    }

    // 손가락 폭은 브라우저가 굴림을 맡아 사이트가 세기를 바꾸지 않는다(lenis 도 터치는 기본으로 놓아 둔다) — 휠은 데스크톱만
    if (only.includes("wheel") && !touch) {
      ({ ctx, page } = await open(false));
      const w = await probeWheel(page, W, H, note);
      if (w) out.items.push(w);
      await ctx.close();
    }

    if (only.includes("drag")) {
      ({ ctx, page } = await open(false));
      const cands = await page.evaluate(DRAGS);
      await ctx.close();
      for (const it of cands) {
        ({ ctx, page } = await open(false));
        await page.evaluate(DRAGS);
        const sel = `[data-mpdrag="${it.id}"]`;
        const r = await intoView(page, sel).catch(() => null);
        if (!r) { await ctx.close(); continue; }
        const y = r.y + r.h / 2, x0 = r.x + r.w * 0.7, x1 = x0 - Math.min(300, r.w * 0.4);
        // 손을 먼저 올려 호버가 다 선 뒤에 잡는다 — 잡는 순간의 호버 전환이 끌기 몫으로 섞이지 않게
        if (!touch) { await page.mouse.move(x0, y, { steps: 1 }); await settle(page, 600, 2400); }
        await restWindow(page, 500);
        const before = page.url();
        await page.evaluate((s) => { const el = document.querySelector(s); window.__mp.watch(el); window.__mp.arm(["pointerdown"], el); }, sel);
        await swipe(page, x0, y, x1, y, touch);
        await settle(page, 1000, 4500).catch(() => {});
        if (page.url().split("#")[0] === before.split("#")[0]) {
          const rec = await page.evaluate(() => window.__mp.harvest()).catch(() => null);
          if (rec) out.items.push({ kind: "drag", target: desc(it), tracks: clickTracks(rec), css: rec.css });
        }
        await ctx.close();
      }
      note(`드래그 ${cands.length}곳`);
    }

    if (only.includes("cursor") && !touch) {
      ({ ctx, page } = await open(false));
      const c = await probeCursor(page, opt("cursor"), W, H, settle);
      if (c) out.items.push(c);
      note(`커서 거리 ${c ? c.groups.length + "묶음" : "대상 없음"}`);
      await ctx.close();
    }
  } finally {
    await browser.close().catch(() => {});
    server?.close();
  }
  return out;
}

// 스크롤: 한 번 훑어 스크롤에 따라 바뀌는 요소·캔버스를 찾고, 다시 처음부터 한 칸씩 내려가 값이 멈춘 뒤 읽는다
async function probeScroll(page, sel, W, H, note) {
  const info = await page.evaluate((sel) => {
    let sc = document.scrollingElement, room = sc.scrollHeight - innerHeight;
    for (const el of document.querySelectorAll("body *")) {
      const cs = getComputedStyle(el);
      if (!/(auto|scroll)/.test(cs.overflowY) || el.clientHeight < innerHeight * 0.6) continue;
      if (el.scrollHeight - el.clientHeight > room + 50) (sc = el), (room = el.scrollHeight - el.clientHeight);
    }
    window.__mpSc = sc;
    window.__mpPos = () => (sc === document.scrollingElement ? scrollY : sc.scrollTop);
    window.__mpTo = (y) => (sc === document.scrollingElement ? scrollTo(0, y) : (sc.scrollTop = y));
    const sec = sel && sel !== "page" ? document.querySelector(sel) : null;
    if (sel && sel !== "page" && !sec) return null;
    const top = sec ? sec.getBoundingClientRect().top + window.__mpPos() : 0, bottom = sec ? top + sec.offsetHeight : room + innerHeight;
    window.__mpSec = sec;
    return { room, from: Math.max(0, top - innerHeight), to: Math.min(room, bottom), top };
  }, sel);
  if (!info) return note(`스크롤: ${sel} 없음`), [];
  // react-three-fiber 처럼 커서가 한 번도 안 움직이면 화면 가운데를 커서로 보는 곳이 있다 — 두 쪽 다 구석에 커서를 둔 채 잰다
  await page.mouse.move(3, 3, { steps: 2 });
  const step = Math.round(H / (sel && sel !== "page" ? 8 : 4));
  const ys = [];
  for (let y = info.from; y < info.to; y += step) ys.push(Math.round(y));
  ys.push(Math.round(info.to));
  const go = async (y, wait) => {
    await page.evaluate((y) => window.__mpTo(y), y);
    await page.waitForTimeout(wait);
  };
  // 훑기: 그 사이 style·class 가 바뀐 요소를 모은다. 가만히 있을 때도 바뀌는 것(마키·영상 칸)은 뺀다.
  await go(ys[0], 600);
  await page.evaluate(() => { window.__mp.rest = true; });
  await page.waitForTimeout(800);
  await page.evaluate(() => { window.__mp.endRest(); window.__mp.reset(); window.__mp.collect = true; });
  for (const y of ys) { await go(y, 120); await page.evaluate(() => window.__mp.prune()); }
  await page.waitForTimeout(600);
  // 장을 짚었으면 그 장 안의 것만 본다 — 앞뒤 장의 바탕색·머리줄 변화는 이 장의 움직임이 아니다
  await page.evaluate(() => { const mp = window.__mp, sec = window.__mpSec; mp.collect = false; if (!sec) return; const keep = mp.els.filter((e) => sec.contains(e.el)); mp.reset(); keep.forEach((e) => mp.add(e.el, e.ps)); });
  const canvases = await page.evaluate(() => {
    window.__mp.collect = false;
    return [...document.querySelectorAll("canvas")].map((c) => c.getBoundingClientRect()).filter((r) => r.width * r.height > innerWidth * innerHeight * 0.3).length;
  });
  await go(ys[0], 900);
  const rows = [];
  for (const y of ys) {
    await go(y, 160);
    let prev = null;
    for (let k = 0; k < 12; k++) {
      const s = await page.evaluate(() => window.__mp.els.map((_, i) => window.__mp.read(i).join("|")).join("#"));
      if (s === prev) break;
      prev = s;
      await page.waitForTimeout(110);
    }
    const snap = await page.evaluate(() => ({
      pos: window.__mpPos(),
      secTop: window.__mpSec ? window.__mpSec.getBoundingClientRect().top : 0,
      els: window.__mp.els.map((e, i) => { if (!e.el.isConnected) return null; const r = e.el.getBoundingClientRect(); return [r.top, r.left, r.width, r.height, window.__mp.read(i), e.el.textContent.length + ":" + e.el.textContent.slice(0, 24)]; }),
      cv: (() => {
        const c = [...document.querySelectorAll("canvas")].filter((c) => { const r = c.getBoundingClientRect(); return r.width * r.height > innerWidth * innerHeight * 0.3; })[0];
        if (!c) return null;
        const r = c.getBoundingClientRect(), t = document.createElement("canvas"), GW = 240, GH = 135;
        t.width = GW; t.height = GH;
        const g = t.getContext("2d");
        try { g.drawImage(c, 0, 0, GW, GH); } catch { return null; }
        const d = g.getImageData(0, 0, GW, GH).data, lum = new Array(GW * GH), mask = new Array(GW * GH);
        for (let i = 0; i < lum.length; i++) { lum[i] = Math.round(((0.299 * d[i * 4] + 0.587 * d[i * 4 + 1] + 0.114 * d[i * 4 + 2]) * d[i * 4 + 3]) / 255); mask[i] = d[i * 4 + 3] > 127 ? 255 : 0; }
        return { w: r.width, h: r.height, lum, mask };
      })(),
    }));
    if (snap.cv) {
      // 투명 바탕 위에 판을 그리는 캔버스는 칠해진 자리(가림)로 잰다 — 원본 사진과 사본 자리표시처럼 판 속이 달라도 판 모서리는 같다.
      // 밝기로 재면 속이 고른 자리표시 판은 맞는 밀림 둘레가 평평해 작게 잰다. 가림이 화면 전부거나 비면 밝기로 잰다
      const cover = snap.cv.mask.reduce((n, v) => n + (v ? 1 : 0), 0) / snap.cv.mask.length;
      snap.g = Float32Array.from(cover > 0.03 && cover < 0.97 ? snap.cv.mask : snap.cv.lum);
      snap.cvRect = { w: snap.cv.w, h: snap.cv.h };
      delete snap.cv;
    }
    rows.push(snap);
  }
  const els = await page.evaluate(() => window.__mp.els.map(({ el, ...d }) => d));
  const vh = H;
  const items = [];
  // 요소마다 스크롤 자리에 따른 성분 값 → 바뀌기 시작한 때 그 요소 윗변이 화면 몇 % 에 있었나(start)와 몇 화면 동안 바뀌었나(length)
  els.forEach((e, i) => {
    const pts = rows.map((r) => ({ y: r.pos, top: r.els[i]?.[0], left: r.els[i]?.[1], w: r.els[i]?.[2], h: r.els[i]?.[3], v: r.els[i] && vectors(r.els[i][4]), text: r.els[i]?.[5] })).filter((p) => p.v);
    if (pts.length < 3) return;
    const keys = new Set(pts.flatMap((p) => Object.keys(p.v)));
    // 칸마다 글이 바뀌어 생긴 폭·높이 변화는 움직임이 아니라 글 탓이다(사본 글은 자리표시라 늘 다르다)
    if (new Set(pts.map((p) => p.text)).size > 1) (keys.delete("width"), keys.delete("height"));
    const tr = [];
    for (const key of keys) {
      const ys2 = pts.map((p) => p.y), vs = pts.map((p) => p.v[key] || []);
      const s = summarize(ys2, vs, ys2[0] - 1, key);
      if (!s) continue;
      const ip = pts.findIndex((p) => p.y >= ys2[0] + s.delay);
      const startTop = (pts[Math.max(0, ip - 1)].top + (ys2[Math.max(0, ip - 1)] - ys2[0] - s.delay)) / vh;
      tr.push({ key, n: 1, spread: 0, start: r2(startTop), length: r2(s.dur / vh), delta: s.delta, to: s.to, curve: s.curve, pulse: s.pulse, series: s.series.map(([d, p]) => [r2(startTop - (d - s.delay) / vh), p]) });
    }
    // 고정: 문서가 내려가는데 화면 자리가 그대로인 구간(처음부터 끝까지 고정인 머리줄 같은 것은 뺀다)
    if (pts[0].h > vh * 0.4) {
      let a = null, b = null;
      for (let k = 1; k < pts.length; k++) if (Math.abs(pts[k].top - pts[k - 1].top) < 1 && pts[k].y > pts[k - 1].y) { if (a == null) a = k - 1; b = k; }
      if (a != null && !(a === 0 && b === pts.length - 1)) tr.push({ key: "pin", n: 1, spread: 0, start: r2(pts[a].top / vh), length: r2((pts[b].y - pts[a].y) / vh), delta: [r2((pts[b].y - pts[a].y) / vh)], to: [], curve: [], series: [] });
    }
    if (tr.length) items.push({ kind: "scroll", target: { tag: e.tag, cls: e.cls, x: Math.round(pts[0].left), w: Math.round(pts[0].w), h: Math.round(pts[0].h), ps: e.ps }, tracks: tr });
  });
  // 캔버스: 칸마다 앞 칸과 견준 화면 내용의 밀림을 쌓는다(WebGL 은 계산 스타일이 없어 화소로만 잰다)
  const cv = rows.filter((r) => r.g);
  if (cv.length > 3) {
    let acc = [0, 0];
    const steps = [];
    for (let k = 1; k < cv.length; k++) { const [dx, dy] = shift(cv[k - 1].g, cv[k].g, 240, 135); steps.push([(dx * cv[k].cvRect.w) / 240, (dy * cv[k].cvRect.h) / 135]); }
    // 휜 판이 가로로 흐르면 위·아래 모서리 모양이 바뀌어 세로 밀림이 조금씩 거짓으로 쌓인다 — 많이 움직인 축 하나만 쓴다
    const sx = steps.reduce((m, [dx]) => m + Math.abs(dx), 0), sy = steps.reduce((m, [, dy]) => m + Math.abs(dy), 0), axis = sx >= sy ? 0 : 1;
    const pts = [{ y: cv[0].pos, v: [0, 0], secTop: cv[0].secTop }];
    steps.forEach((d, k) => { acc[axis] += d[axis]; pts.push({ y: cv[k + 1].pos, v: acc.slice(), secTop: cv[k + 1].secTop }); });
    const ys2 = pts.map((p) => p.y), s = summarize(ys2, pts.map((p) => p.v), ys2[0] - 1, "canvas");
    if (s) {
      // 판이 화면 끝에 처음 들어오는 칸은 반쯤 보인 판 때문에 밀림이 잠깐 거꾸로 잡힌다 — 그 뒤로 계속 2% 를 넘는 첫 칸을 시작으로 본다
      const d = pts[pts.length - 1].v, L2 = d[0] * d[0] + d[1] * d[1] || 1, prog = pts.map((p) => (p.v[0] * d[0] + p.v[1] * d[1]) / L2);
      let keep = prog.length - 1;
      while (keep > 0 && prog[keep - 1] > 0.02) keep--;
      const endY = ys2[0] - 1 + s.delay + s.dur;
      s.delay = Math.max(s.delay, pts[keep].y - ys2[0] + 1);
      s.dur = Math.max(0, endY - (ys2[0] - 1 + s.delay));
      const ip = pts.findIndex((p) => p.y >= ys2[0] + s.delay), startTop = pts[Math.max(0, ip - 1)].secTop / vh;
      items.push({ kind: "scroll", target: { tag: "canvas", cls: "", x: 0, w: W, h: H }, tracks: [{ key: "canvas", n: 1, spread: 0, start: r2(startTop), length: r2(s.dur / vh), delta: s.delta, to: s.to, curve: s.curve, series: s.series.map(([d, p]) => [r2(startTop - (d - s.delay) / vh), p]) }] });
    }
  }
  note(`스크롤 ${ys.length}칸 · 움직이는 요소 ${items.length}${canvases ? ` · 캔버스 ${canvases}` : ""}`);
  items.forEach((it) => (it.step = r2(step / vh)));
  return items;
}

// 화면 모양 — 사본이 장을 빼먹으면 문서가 짧아지고(vs-goods-store about 7325 ↔ 10758) 폰에서 옆으로 밀리면 가로 넘침이 생긴다
const LAYOUT = () => {
  const sc = document.scrollingElement;
  // 부드러운 스크롤(locomotive·lenis 의 transform 판)은 문서 높이가 화면 하나로 잡힌다 — 가장 긴 판의 높이를 쓴다
  let h = sc.scrollHeight;
  for (const el of document.querySelectorAll("body > *, body > * > *, body > * > * > *")) {
    const cs = getComputedStyle(el);
    if (cs.display === "none" || cs.visibility === "hidden" || cs.position === "fixed") continue;
    h = Math.max(h, el.scrollHeight || 0);
  }
  const x0 = scrollX, y0 = scrollY;
  scrollTo(60, y0);
  const side = Math.round(scrollX);
  scrollTo(x0, y0);
  const head = [...document.querySelectorAll("body *")].find((el) => {
    const cs = getComputedStyle(el);
    if (!/fixed|sticky/.test(cs.position) || cs.visibility === "hidden" || Number(cs.opacity) === 0) return false;
    const r = el.getBoundingClientRect();
    return r.top <= 1 && r.bottom > 0 && r.width >= innerWidth * 0.8 && r.height >= 20 && r.height < innerHeight * 0.4;
  });
  return { docH: Math.round((h / innerHeight) * 100) / 100, overflowX: side, header: head ? Math.round(head.getBoundingClientRect().height) : 0 };
};

// 끌어 넘기는 판 — 슬라이더 이름표가 붙었거나 커서가 grab 인 넓은 판. 사본은 이름이 달라도 cursor: grab 이나 data-drag 로 잡힌다
const DRAGS = () => {
  const re = /(^|[\s_-])(swiper|splide|flickity|keen-slider|embla|glide|slick|owl-carousel|carousel|slider|draggable|drag)([\s_-]|$)/i;
  const out = [], picked = [];
  for (const el of document.querySelectorAll("body *")) {
    const cs = getComputedStyle(el);
    if (cs.display === "none" || cs.visibility === "hidden") continue;
    const r = el.getBoundingClientRect();
    if (r.width < innerWidth * 0.3 || r.height < 60) continue;
    const cls = typeof el.className === "string" ? el.className : "";
    if (!/grab/.test(cs.cursor) && !re.test(cls) && !el.hasAttribute("data-drag")) continue;
    if (picked.some((p) => p.contains(el) || el.contains(p))) continue;
    picked.push(el);
    el.setAttribute("data-mpdrag", String(out.length));
    out.push({ id: out.length, tag: el.tagName.toLowerCase(), cls: cls.trim().split(/\s+/).slice(0, 2).join("."), text: "", x: r.left, y: r.top + scrollY, w: r.width, h: r.height, fixed: false, href: "" });
    if (out.length >= 3) break;
  }
  return out;
};

// 사람 손처럼 열두 걸음에 나눠 끈다 — 한 번에 옮기면 관성·속도를 재는 판이 던짐을 못 느낀다. 손가락 폭은 터치로
async function swipe(page, x0, y0, x1, y1, touch) {
  const N = 12, at = (k) => [x0 + ((x1 - x0) * k) / N, y0 + ((y1 - y0) * k) / N];
  if (touch) {
    const cdp = await page.context().newCDPSession(page);
    const pt = ([x, y]) => [{ x: Math.round(x), y: Math.round(y), id: 1 }];
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: pt(at(0)) });
    for (let k = 1; k <= N; k++) { await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: pt(at(k)) }); await page.waitForTimeout(25); }
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await cdp.detach().catch(() => {});
    return;
  }
  await page.mouse.down();
  for (let k = 1; k <= N; k++) { await page.mouse.move(...at(k), { steps: 1 }); await page.waitForTimeout(25); }
  await page.mouse.up();
}

// 휠 굴림 — 맨 위에서 세 번(120px) 굴리고 문서와 같이 흐르는 요소가 얼마나·얼마 동안·어떤 곡선으로 따라오나(lenis lerp·duration·wheelMultiplier).
// scrollY 대신 요소 자리를 읽는다 — transform 으로 굴리는 판(locomotive)은 scrollY 가 늘 0 이다
async function probeWheel(page, W, H, note) {
  await page.evaluate(() => scrollTo(0, 0));
  await page.mouse.move(W / 2, H / 2, { steps: 1 });
  await page.waitForTimeout(900);
  const ok = await page.evaluate(() => {
    const pinned = (el) => { for (let e = el; e && e !== document.body; e = e.parentElement) if (/fixed|sticky/.test(getComputedStyle(e).position)) return true; return false; };
    let ref = null;
    for (const fy of [0.75, 0.6, 0.9, 0.45]) {
      ref = document.elementsFromPoint(innerWidth / 2, innerHeight * fy).find((el) => {
        if (el === document.body || el === document.documentElement || pinned(el)) return false;
        const r = el.getBoundingClientRect();
        return r.height >= 8 && r.height <= innerHeight * 3;
      });
      if (ref) break;
    }
    if (!ref) return false;
    const w = (window.__mpW = { top0: ref.getBoundingClientRect().top, s: [], on: true, t0: null });
    addEventListener("wheel", (e) => { if (w.t0 == null) w.t0 = e.timeStamp; }, { capture: true, passive: true });
    const tick = (t) => { if (!w.on) return; w.s.push([t, w.top0 - ref.getBoundingClientRect().top]); requestAnimationFrame(tick); };
    requestAnimationFrame(tick);
    return true;
  });
  if (!ok) return note("휠: 문서와 같이 흐르는 요소가 없다"), null;
  for (let k = 0; k < 3; k++) { await page.mouse.wheel(0, 120); await page.waitForTimeout(30); }
  await page.waitForTimeout(2500);
  const r = await page.evaluate(() => { const w = window.__mpW; w.on = false; return { t0: w.t0, s: w.s }; });
  if (r.t0 == null || r.s.length < 3) return note("휠: 굴림이 잡히지 않았다"), null;
  const s = summarize(r.s.map(([t]) => t), r.s.map(([, d]) => [d]), r.t0, "scroll-y");
  note(`휠 ${s ? `${s.delta[0]}px · ${s.dur}ms` : "안 움직임"}`);
  return { kind: "wheel", target: { tag: "page" }, tracks: s ? [{ key: "scroll-y", n: 1, spread: 0, ...s }] : [] };
}

// 커서를 비켜 둘 자리 — 원본과 사본의 대상이 몇 px 달라도 같은 모서리를 고르게 사분면으로 정한다(커서를 따라오는 판이 같은 방향에서 오게)
// 가운데 놓인 대상(화면 한가운데 큰 제목)은 몇 px 차로 사분면이 갈리니 경계를 60% 로 밀어 둔다
const away = (r, W, H) => [r.x + r.w / 2 < W * 0.6 ? W - 3 : 3, r.y + r.h / 2 < H * 0.6 ? H - 3 : 3];

// 커서 거리: 영역 위 여러 점에 커서를 두고 값이 멈춘 뒤, 요소 가운데와 커서 사이 거리에 따른 값(장)을 잰다. 멀리서 한가운데로 뛸 때의 시간 곡선도 함께.
async function probeCursor(page, sel, W, H, settle) {
  const r = await page.evaluate((s) => { const el = document.querySelector(s); if (!el) return null; el.scrollIntoView({ block: "center" }); return true; }, sel);
  if (!r) return null;
  await page.waitForTimeout(900);
  const box = await page.evaluate((s) => { const b = document.querySelector(s).getBoundingClientRect(); return { x: b.x, y: b.y, w: b.width, h: b.height }; }, sel);
  const off = away(box, W, H);
  await page.mouse.move(...off, { steps: 2 });
  await page.waitForTimeout(800);
  await page.evaluate(() => { window.__mp.rest = true; });
  await page.waitForTimeout(600);
  await page.evaluate(() => { window.__mp.endRest(); window.__mp.reset(); window.__mp.collect = true; });
  const cy = box.y + box.h / 2;
  for (let k = 0; k <= 12; k++) await page.mouse.move(box.x + (box.w * k) / 12, cy, { steps: 2 }), await page.waitForTimeout(60);
  await page.mouse.move(...off, { steps: 2 });
  await page.waitForTimeout(1200);
  // 영역 밖에서 같이 바뀐 것(커서를 따라다니는 판 등)은 커서 거리 움직임이 아니다
  await page.evaluate((s) => { const mp = window.__mp, area = document.querySelector(s); mp.collect = false; const keep = mp.els.filter((e) => area.contains(e.el)); mp.reset(); keep.forEach((e) => mp.add(e.el, e.ps, "child")); }, sel);
  const read = () => page.evaluate(() => window.__mp.els.map((e, i) => { const b = e.el.getBoundingClientRect(); return [b.left + b.width / 2, b.top + b.height / 2, window.__mp.read(i)]; }));
  const rest = (await read()).map(([x, y, v]) => vectors(v));
  if (!rest.length) return { kind: "cursor", target: { sel }, groups: [] };
  const samples = [];
  const xs = 9, rowsY = [box.y + box.h * 0.2, cy, box.y + box.h * 0.8];
  for (const y of rowsY) for (let k = 0; k < xs; k++) {
    const x = box.x + (box.w * (k + 0.5)) / xs;
    await page.mouse.move(x, y, { steps: 1 });
    await page.waitForTimeout(650);
    for (const [ex, ey, v] of await read()) samples.push({ d: Math.hypot(ex - x, ey - y), v: vectors(v) });
  }
  // 묶음 = 성분과 쉬는 값이 같은 요소들(굵은 제목 글자와 가는 세리프 낱말처럼 갈래가 다른 것)
  const groups = new Map();
  const keys = new Set(rest.flatMap((o) => Object.keys(o)));
  samples.forEach((s, i) => {
    const ri = i % rest.length;
    for (const key of keys) {
      const a = rest[ri][key], b = s.v[key];
      if (!a || !b) continue;
      const g = `${key}@${a.map((x) => Math.round(x / FLOOR(key)) * FLOOR(key)).join(",")}`;
      if (!groups.has(g)) groups.set(g, { key, rest: a, pts: [] });
      groups.get(g).pts.push([s.d, b]);
    }
  });
  const BIN = 40, NB = 15;
  const out = [];
  for (const [g, { key, rest: rv, pts }] of groups) {
    let peak = rv, far = 0;
    for (const [, v] of pts) { const dd = Math.hypot(...sub(v, rv)); if (dd > far) (far = dd), (peak = v); }
    if (!big(sub(peak, rv), key)) continue;
    const d = sub(peak, rv), L2 = dot(d, d);
    const bins = Array.from({ length: NB }, () => []);
    for (const [dist, v] of pts) { const b = Math.floor(dist / BIN); if (b < NB) bins[b].push(dot(sub(v, rv), d) / L2); }
    const field = bins.map((b) => (b.length ? r2(b.reduce((s, x) => s + x, 0) / b.length) : null));
    let radius = null;
    for (let b = NB - 1; b >= 0; b--) if (field[b] != null && field[b] > 0.02) { radius = (b + 1) * BIN; break; }
    // 거리로 바뀌는 묶음만 남긴다 — 커서를 따라다니는 판(값이 커서 자리를 따름)·글꼴 따라 바뀐 폭은 거리 장이 아니다
    const n = Math.round(pts.length / (xs * rowsY.length)), near0 = field.find((x) => x != null);
    if (n < 2 || key === "width" || key === "height" || !(near0 >= 0.5)) continue;
    out.push({ key, rest: rv.map(r2), near: peak.map(r2), radius, field, n });
  }
  // 시간 곡선: 멀리서 영역 한가운데로 뛸 때, 커서에 가장 가까운 요소
  let rec = null;
  for (let tries = 0; tries < 3 && !(rec && rec.gap <= 50); tries++) {
    await page.mouse.move(...off, { steps: 2 });
    await page.waitForTimeout(900);
    await page.evaluate(() => window.__mp.arm(["pointermove"], null, false));
    await page.mouse.move(box.x + box.w / 2, cy, { steps: 1 });
    await settle(page, 900, 2500);
    rec = await page.evaluate(() => window.__mp.harvest());
  }
  rec.t0 = rec.armAt;
  const time = tracks(rec, true);
  return { kind: "cursor", target: { sel, w: Math.round(box.w), h: Math.round(box.h) }, groups: out, tracks: time };
}

function serve(dir) {
  const MIME = { ".html": "text/html; charset=utf-8", ".css": "text/css", ".js": "text/javascript", ".mjs": "text/javascript", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp", ".gif": "image/gif", ".woff2": "font/woff2", ".woff": "font/woff", ".ttf": "font/ttf", ".mp4": "video/mp4", ".webm": "video/webm", ".wasm": "application/wasm", ".glb": "model/gltf-binary" };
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

// ───────── 견주기 ─────────
const timeOk = (a, b) => Math.abs(a - b) <= Math.max(TOL.time * Math.abs(a), TOL.timeMin);
// 스크롤은 한 칸씩 내려가며 재니 칸보다 가는 차는 가릴 수 없다 — 기준은 적어도 한 칸
let stepTol = 0;
const posOk = (a, b) => Math.abs(a - b) <= Math.max(TOL.scroll * Math.abs(a), TOL.scrollMin, stepTol + 1e-6);
const endOk = (a, b, key) => { const n = Math.max(a.length, b.length); a = padTo(a, n); b = padTo(b, n); return a.every((x, i) => Math.abs(x - b[i]) <= Math.max(TOL.end * Math.abs(x), FLOOR(key))); };
const curveGap = (a, b) => { const k = a.map((x, i) => (x != null && b[i] != null ? Math.abs(x - b[i]) : null)).filter((x) => x != null); return k.length ? r2(k.reduce((s, x) => s + x, 0) / k.length) : 0; };
const fmtV = (v) => (Array.isArray(v) ? (v.length === 1 ? String(v[0]) : `(${v.join(", ")})`) : String(v));

function checkTrack(kind, a, b) {
  const c = [];
  const add = (what, av, bv, ok, unit = "") => c.push({ what, a: av, b: bv, ok, unit });
  if (kind === "scroll") {
    if (a.key === "pin") { add("고정 시작", a.start, b.start, posOk(a.start, b.start), "화면"); add("고정 길이", a.length, b.length, posOk(a.length, b.length), "화면"); return c; }
    add("시작 자리", a.start, b.start, posOk(a.start, b.start), "화면");
    add("길이", a.length, b.length, posOk(a.length, b.length), "화면");
  } else {
    if (kind !== "load") add("지연", a.delay, b.delay, timeOk(a.delay, b.delay), "ms");
    // 로더는 쉬는 자리도 짠 것(최소 몇 초)이라 셋으로 나누지 않는다 — 가장 긴 멈춤이 판마다 다른 자리에 잡혀 빠짐·들어옴이 흔들린다
    if (kind === "load") add("길이", a.dur, b.dur, timeOk(a.dur, b.dur), "ms");
    else if (a.phases && b.phases) {
      add("빠짐", a.phases.out, b.phases.out, timeOk(a.phases.out, b.phases.out), "ms");
      add("들어옴", a.phases.in, b.phases.in, timeOk(a.phases.in, b.phases.in), "ms");
      c.push({ what: "멈춤(환경 몫 — 보지 않음)", a: a.phases.hold, b: b.phases.hold, ok: true, unit: "ms" });
    } else if (kind === "nav" && (a.phases || b.phases)) {
      // 넘김에서 한쪽만 멈춤이 있으면(원본은 다음 화면을 네트워크로 받고 사본은 바로 그린다) 멈춤을 뺀 길이끼리 본다
      const act = (t) => t.dur - (t.phases ? t.phases.hold : 0);
      add("길이(멈춤 뺌)", act(a), act(b), timeOk(act(a), act(b)), "ms");
    } else add("길이", a.dur, b.dur, timeOk(a.dur, b.dur), "ms");
  }
  // 커서 시간 곡선의 끝값은 커서에서 가장 가까운 요소까지의 거리(배치)로 정해진다 — 값 자체는 거리 장에서 본다
  if (a.key !== "screen" && kind !== "cursor") {
    // 갔다 돌아오는 움직임은 가장 멀리 간 프레임을 끝값으로 본다 — 그 프레임이 어디 걸리느냐로 흔들리니 크기의 10% 까지 본다
    const ok = a.pulse && b.pulse ? padTo(a.delta, b.delta.length).every((x, i) => Math.abs(x - (b.delta[i] || 0)) <= Math.max(0.1 * Math.max(...a.delta.map(Math.abs)), FLOOR(a.key))) : endOk(a.delta, b.delta, a.key.split("@")[0]);
    add("끝값", a.delta, b.delta, ok);
  }
  // 화면 화소 곡선은 내용(원본 사진과 사본 자리표시)에 따라 넘김 앞뒤 몫이 달라진다 — 길이·지연은 같게 보고 모양만 느슨하게
  const g = curveGap(a.curve, b.curve);
  // 셋으로 나눈 넘김은 멈춤 길이가 다르면 전체 곡선 모양도 달라진다 — 빠짐·들어옴 길이로 대신 본다
  // 둘 다 세 프레임도 안 되는 움직임(첫 그림 뒤 바로 끝나는 로더)은 곡선을 그릴 칸이 없어 0 과 1 로 갈린다 — 길이만 본다
  if ((kind === "load" || !(a.phases || b.phases)) && Math.max(a.dur ?? 0, b.dur ?? 0) >= 50) add("곡선", 0, g, g <= (a.key === "screen" ? TOL.curveScreen : TOL.curve), "평균 차");
  if (a.n > 1 && b.n > 1 && kind !== "scroll") add("엇갈림", a.spread, b.spread, timeOk(a.spread, b.spread), "ms");
  return c;
}

// 원본·사본 대상 짝짓기 — 사본 글은 자리표시라 글로는 못 맞춘다. 같은 폭에서 역할(a·button·그 밖)·자리·크기로.
function pairTargets(A, B, W, H) {
  const role = (t) => (t.tag === "a" ? "a" : t.tag === "button" ? "button" : "other");
  // 세로 차는 대상 키에 견준다 — 머리줄 위·아래 줄(22px·41px)처럼 가까운 줄을 글 폭 차보다 가볍게 보면 짝이 엇갈린다
  const cost = (a, b) => (role(a) !== role(b) ? 1 : 0) + (a.fixed !== b.fixed ? 0.5 : 0) + (Math.abs(a.x - b.x) / W) * 2
    + Math.min(1, Math.abs(a.y - b.y) / Math.max(24, a.h, b.h)) * 0.4 + (Math.abs(a.y - b.y) / H) * 0.15
    + Math.abs(Math.log((a.w + 4) / (b.w + 4))) * 0.3 + Math.abs(Math.log((a.h + 4) / (b.h + 4))) * 0.3;
  const cand = [];
  A.forEach((a, i) => B.forEach((b, j) => cand.push([cost(a, b), i, j])));
  cand.sort((p, q) => p[0] - q[0]);
  const ua = new Set(), ub = new Set(), pairs = [];
  for (const [c, i, j] of cand) if (c < 1 && !ua.has(i) && !ub.has(j)) ua.add(i), ub.add(j), pairs.push([i, j]);
  return pairs;
}

function compare(A, B) {
  const W = A.width, H = A.height, rows = [], unmatched = [];
  if ((A.v || 1) !== (B.v || 1)) rows.push({ kind: "tool", target: "기록 판", prop: "motion-probe", ok: false, checks: [{ what: "판이 다르다 — 둘 다 다시 잰다", a: A.v || 1, b: B.v || 1, ok: false }] });
  const name = (t) => (t.tag === "page" ? "페이지" : t.sel ? t.sel : `${t.tag}${t.cls ? "." + t.cls.split(".")[0] : ""}${t.text ? `「${String(t.text).slice(0, 14)}」` : ""}${t.x != null ? ` @${t.x},${t.y ?? ""}` : ""}`);
  const pushTracks = (kind, ta, tb, trA, trB) => {
    const ka = new Map(trA.map((t) => [t.key, t])), kb = new Map(trB.map((t) => [t.key, t]));
    for (const key of new Set([...ka.keys(), ...kb.keys()])) {
      const a = ka.get(key), b = kb.get(key);
      const checks = a && b ? checkTrack(kind, a, b) : [{ what: "움직임", a: a ? "있음" : "없음", b: b ? "있음" : "없음", ok: false }];
      rows.push({ kind, target: `${name(ta)} ↔ ${name(tb)}`, prop: key, ok: checks.every((c) => c.ok), checks, a: a && pick(a), b: b && pick(b) });
    }
  };
  const pick = (t) => ({ series: t.series, delay: t.delay, dur: t.dur, start: t.start, length: t.length, curve: t.curve, css: t.css, pulse: t.pulse, phases: t.phases });
  for (const kind of ["load", "nav", "wheel"]) {
    const a = A.items.find((i) => i.kind === kind), b = B.items.find((i) => i.kind === kind);
    // 넘김은 저절로 고른 링크가 서로 다른 자리(원본 머리줄 로그인 ↔ 사본 쿠키 막대 링크)면 견줄 수 없다 — --nav 로 같은 링크를 짚어 다시 잰다
    const apart = kind === "nav" && a && b && !pairTargets([a.target], [b.target], W, H).length;
    if (a && b && !apart) pushTracks(kind, a.target, b.target, a.tracks, b.tracks);
    else if (apart) unmatched.push({ side: "둘 다", kind, target: `${name(a.target)} ↔ ${name(b.target)} — 다른 링크(--nav 로 짚기)` });
    else if (a || b) unmatched.push({ side: a ? "원본" : "사본", kind, target: name((a || b).target) });
  }
  for (const kind of ["hover-in", "hover-out", "click", "drag"]) {
    const ia = A.items.filter((i) => i.kind === kind), ib = B.items.filter((i) => i.kind === kind);
    const pairs = pairTargets(ia.map((i) => i.target), ib.map((i) => i.target), W, H);
    const pa = new Set(pairs.map(([i]) => i)), pb = new Set(pairs.map(([, j]) => j));
    for (const [i, j] of pairs) if (ia[i].tracks.length || ib[j].tracks.length) pushTracks(kind, ia[i].target, ib[j].target, ia[i].tracks, ib[j].tracks);
    // 호버·클릭은 배치 탓에 짝을 못 지을 때가 많아 걸림으로 세지 않는다. 끄는 판은 몇 개뿐이라 짝이 없으면 사본에 그 판이 없는 것이다
    ia.forEach((it, i) => !pa.has(i) && it.tracks.length && (kind === "drag"
      ? rows.push({ kind, target: `${name(it.target)} — 사본에 끄는 판이 없다(같은 자리에 짓고 cursor: grab 이나 data-drag 를 단다)`, prop: "drag", ok: false, checks: [{ what: "움직임", a: "있음", b: "없음", ok: false }] })
      : unmatched.push({ side: "원본", kind, target: name(it.target) })));
    ib.forEach((it, j) => !pb.has(j) && it.tracks.length && unmatched.push({ side: "사본", kind, target: name(it.target) }));
  }
  const la = A.items.find((i) => i.kind === "layout"), lb = B.items.find((i) => i.kind === "layout");
  if (la && lb) {
    const a = la.layout, b = lb.layout;
    const checks = [
      { what: "문서 높이", a: a.docH, b: b.docH, ok: Math.abs(a.docH - b.docH) <= Math.max(0.15 * a.docH, 0.5), unit: "화면" },
      // 원본이 옆으로 밀리는 것은 원본 탓이다 — 사본은 밀리지 않아야 한다
      { what: "가로 넘침", a: a.overflowX, b: b.overflowX, ok: b.overflowX === 0, unit: "px" },
      { what: "머리줄 높이", a: a.header, b: b.header, ok: (!a.header && !b.header) || Math.abs(a.header - b.header) <= Math.max(0.1 * Math.max(a.header, b.header), 8), unit: "px" },
    ];
    rows.push({ kind: "layout", target: "페이지", prop: "모양", ok: checks.every((c) => c.ok), checks });
  }
  // 스크롤은 성분이 같고 시작 자리·가로 자리·크기가 가까운 것끼리
  stepTol = Math.max(0, ...A.items.concat(B.items).filter((i) => i.kind === "scroll").map((i) => i.step || 0));
  const sa = A.items.filter((i) => i.kind === "scroll").flatMap((i) => i.tracks.map((t) => ({ t, tg: i.target })));
  const sb = B.items.filter((i) => i.kind === "scroll").flatMap((i) => i.tracks.map((t) => ({ t, tg: i.target })));
  if (sa.length || sb.length) {
    const cand = [];
    sa.forEach((a, i) => sb.forEach((b, j) => {
      if (a.t.key !== b.t.key) return;
      cand.push([Math.abs(a.t.start - b.t.start) + Math.abs(a.tg.x - b.tg.x) / W + Math.abs(Math.log((a.tg.w + 4) / (b.tg.w + 4))) * 0.5 + Math.abs(Math.log((a.tg.h + 4) / (b.tg.h + 4))) * 0.5, i, j]);
    }));
    cand.sort((p, q) => p[0] - q[0]);
    const ua = new Set(), ub = new Set();
    for (const [c, i, j] of cand) if (c < 0.8 && !ua.has(i) && !ub.has(j)) {
      ua.add(i), ub.add(j);
      const checks = checkTrack("scroll", sa[i].t, sb[j].t);
      rows.push({ kind: "scroll", target: `${name(sa[i].tg)} ↔ ${name(sb[j].tg)}`, prop: sa[i].t.key, ok: checks.every((c) => c.ok), checks, a: pick(sa[i].t), b: pick(sb[j].t) });
    }
    // 짚은 장 안에서 짝이 없는 스크롤 움직임은 한쪽에만 있는 움직임이다 — 호버처럼 배치 탓으로 짝을 못 짓는 것과 달라 걸림으로 센다
    sa.forEach((a, i) => !ua.has(i) && rows.push({ kind: "scroll", target: name(a.tg), prop: a.t.key, ok: false, checks: [{ what: "움직임", a: "있음", b: "없음", ok: false }], a: pick(a.t) }));
    sb.forEach((b, j) => !ub.has(j) && rows.push({ kind: "scroll", target: name(b.tg), prop: b.t.key, ok: false, checks: [{ what: "움직임", a: "없음", b: "있음", ok: false }], b: pick(b.t) }));
  }
  // 커서 거리: 성분이 같고 쉬는 값이 가장 가까운 묶음끼리 — 가까울 때 값·닿는 거리·거리 곡선, 그리고 시간 곡선
  const ca = A.items.find((i) => i.kind === "cursor"), cb = B.items.find((i) => i.kind === "cursor");
  if (ca && cb) {
    const used = new Set();
    for (const ga of ca.groups) {
      const gb = cb.groups.filter((g) => g.key === ga.key && !used.has(g)).sort((p, q) => Math.hypot(...sub(p.rest, ga.rest)) - Math.hypot(...sub(q.rest, ga.rest)))[0];
      if (!gb) { rows.push({ kind: "cursor", target: `쉬는 값 ${fmtV(ga.rest)}`, prop: ga.key, ok: false, checks: [{ what: "움직임", a: "있음", b: "없음", ok: false }] }); continue; }
      used.add(gb);
      const dOk = ga.radius == null || gb.radius == null ? ga.radius === gb.radius : Math.abs(ga.radius - gb.radius) <= Math.max(TOL.dist * ga.radius, TOL.distMin);
      const g = curveGap(ga.field, gb.field);
      const checks = [
        { what: "쉬는 값", a: ga.rest, b: gb.rest, ok: endOk(ga.rest, gb.rest, ga.key) },
        { what: "가까울 때 값", a: ga.near, b: gb.near, ok: endOk(ga.near, gb.near, ga.key) },
        { what: "닿는 거리", a: ga.radius, b: gb.radius, ok: dOk, unit: "px" },
        { what: "거리 곡선", a: 0, b: g, ok: g <= TOL.curve, unit: "평균 차" },
      ];
      rows.push({ kind: "cursor", target: `쉬는 값 ${fmtV(ga.rest)} ↔ ${fmtV(gb.rest)}`, prop: ga.key, ok: checks.every((c) => c.ok), checks, a: { field: ga.field }, b: { field: gb.field } });
    }
    pushTracks("cursor", { sel: "시간 곡선 " + ca.target.sel }, { sel: cb.target.sel }, ca.tracks || [], cb.tracks || []);
  }
  const fail = rows.filter((r) => !r.ok).length;
  return { a: A.url, b: B.url, width: W, summary: { pass: rows.length - fail, fail, unmatched: unmatched.length }, rows, unmatched };
}

// 대상마다 원본(먹)·사본(주황) 곡선을 겹친 판 — 숫자 표만으로는 어느 쪽이 늦고 어디서 휘는지 안 보인다
function chartHtml(cmp, title) {
  const esc = (s) => String(s).replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c]);
  const panel = (r) => {
    const sa = r.a?.series || (r.a?.field || []).map((v, i) => v == null ? null : [i * 40 + 20, v]).filter(Boolean);
    const sb = r.b?.series || (r.b?.field || []).map((v, i) => v == null ? null : [i * 40 + 20, v]).filter(Boolean);
    const all = [...sa, ...sb];
    let svg = "";
    if (all.length) {
      const xs = all.map((p) => p[0]), ys = all.map((p) => p[1]);
      let x0 = Math.min(0, ...xs), x1 = Math.max(...xs);
      if (r.kind === "scroll") [x0, x1] = [Math.max(...xs), Math.min(...xs)];
      const y0 = Math.min(0, ...ys), y1 = Math.max(1, ...ys);
      const X = (x) => 8 + ((x - x0) / (x1 - x0 || 1)) * 304, Y = (y) => 112 - ((y - y0) / (y1 - y0 || 1)) * 100;
      const line = (s, c) => (s.length ? `<polyline fill="none" stroke="${c}" stroke-width="2" points="${s.map(([x, y]) => `${X(x).toFixed(1)},${Y(y).toFixed(1)}`).join(" ")}"/>` : "");
      const unit = r.kind === "scroll" ? "요소 윗변 자리(화면)" : r.kind === "cursor" && r.a?.field ? "커서 거리 px" : "ms";
      svg = `<svg width="320" height="132" viewBox="0 0 320 132"><rect x="8" y="12" width="304" height="100" fill="#f6f6f4"/><line x1="8" x2="312" y1="${Y(1)}" y2="${Y(1)}" stroke="#ccc" stroke-dasharray="3 3"/>${line(sa, "#161616")}${line(sb, "#e8590c")}<text x="8" y="128" font-size="10" fill="#888">${esc(r2(x0))}</text><text x="312" y="128" font-size="10" fill="#888" text-anchor="end">${esc(r2(x1))} ${unit}</text></svg>`;
    }
    const checks = r.checks.map((c) => `<div class="${c.ok ? "" : "bad"}">${esc(c.what)} ${esc(fmtV(c.a))} → ${esc(fmtV(c.b))}${c.unit ? " " + esc(c.unit) : ""}</div>`).join("");
    return `<div class="p ${r.ok ? "" : "fail"}"><b>${esc(KO[r.kind] || r.kind)} · ${esc(r.prop)}</b><div class="t">${esc(r.target)}</div>${svg}${checks}</div>`;
  };
  return `<style>body{margin:0;padding:16px;background:#fff;font:12px/1.35 -apple-system,"Apple SD Gothic Neo",sans-serif;color:#161616}h1{font-size:15px;margin:0 0 4px}
.g{display:grid;grid-template-columns:repeat(4,336px);gap:10px}.p{border:2px solid #cfe8cf;padding:6px}.p.fail{border-color:#f0a0a0}.t{color:#666;margin:2px 0 4px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.bad{color:#c22}
.k i{display:inline-block;width:18px;height:3px;vertical-align:middle;margin:0 4px 0 10px}</style>
<h1>${esc(title)} — 통과 ${cmp.summary.pass} · 걸림 ${cmp.summary.fail} · 짝 없음 ${cmp.summary.unmatched}</h1>
<div class="k">${esc(cmp.a)} <i style="background:#161616"></i>원본 <i style="background:#e8590c"></i>사본</div><br>
<div class="g">${[...cmp.rows].sort((p, q) => Number(p.ok) - Number(q.ok)).map(panel).join("")}</div>
${cmp.unmatched.length ? `<h1 style="margin-top:14px">짝 없음</h1>${cmp.unmatched.map((u) => `<div>${esc(u.side)} · ${esc(KO[u.kind] || u.kind)} · ${esc(u.target)}</div>`).join("")}` : ""}`;
}

async function shoot(html, file) {
  const { chromium } = require(path.join(execSync("npm root -g").toString().trim(), "playwright"));
  const browser = await chromium.launch({ channel: process.env.PW_CHANNEL || undefined });
  try {
    const page = await browser.newPage({ viewport: { width: 1420, height: 800 } });
    await page.setContent(html);
    await page.screenshot({ path: file, type: "jpeg", quality: 80, fullPage: true });
  } finally {
    await browser.close().catch(() => {});
  }
}

// 사본 페이지 목록과 그 원본 주소 — meta.json pages 의 file·from, 첫 페이지는 카드 주소
function sitePages(slug) {
  const meta = JSON.parse(fs.readFileSync(path.join(root, "library", slug, "meta.json"), "utf8"));
  let card = {};
  try { card = JSON.parse(fs.readFileSync(path.join(root, "teardowns", "cards", `${slug}.json`), "utf8")); } catch {}
  return (meta.pages || []).filter((p) => p && p.file).map((p) => {
    const name = p.file.replace(/\.html$/, "");
    return { name, file: path.join("library", slug, p.file), from: p.from || (name === "index" ? card.url || meta.url : null) };
  });
}

function coverage(slug) {
  const lines = [];
  let pages = [];
  try { pages = sitePages(slug); } catch { return [`${slug} · 재기 meta.json pages 를 못 읽음`]; }
  for (const p of pages) for (const w of WIDTHS) {
    const d = path.join(probeRoot, slug, `${p.name}-${w}`), v = (f) => { try { return JSON.parse(fs.readFileSync(path.join(d, f), "utf8")).v; } catch { return null; } };
    const how = `node tools/motion-probe.cjs --site ${slug} --pages ${p.name} --widths ${w}`;
    if (!fs.existsSync(path.join(d, "compare.json"))) lines.push(`${p.name}-${w} · 재기 결과 없음 — ${how}`);
    else if (v("orig.json") !== FULL_VERSION || v("mine.json") !== FULL_VERSION) lines.push(`${p.name}-${w} · 재기 --full 이 아님(원본 판 ${v("orig.json")} · 사본 판 ${v("mine.json")}) — ${how}`);
  }
  return lines;
}

// 한 사이트를 세 폭으로 다 잰다. 잴 때마다 자리를 따로 잡는다 — 묶음을 통째로 감싸면 다른 학생이 몇 시간 줄을 선다
function site(slug) {
  const { spawnSync } = require("child_process");
  if (!slug || !fs.existsSync(path.join(root, "library", slug, "meta.json"))) { console.error("사용: --site <slug> [--widths 390,834,1440] [--pages index,about] [--mine-only] [--fresh]"); process.exit(1); }
  const widths = opt("widths", WIDTHS.join(",")).split(",").map(Number), want = opt("pages") ? opt("pages").split(",") : null;
  const pages = sitePages(slug).filter((p) => !want || want.includes(p.name));
  // 앞서 그 페이지를 잴 때 짚은 대상(--nav·--hover·--click 문·--wait)을 그대로 쓴다 — 조건이 다르면 원본·사본 짝이 안 맞는다
  const prevArgs = (name) => {
    for (const w of [1440, ...widths]) {
      try {
        const a = JSON.parse(fs.readFileSync(path.join(probeRoot, slug, `${name}-${w}`, "orig.json"), "utf8")).args || [];
        const keep = [];
        for (let i = 0; i < a.length; i++) {
          if (["--to", "--width", "--out", "--only"].includes(a[i])) { i++; continue; }
          if (a[i] === "--full") continue;
          keep.push(a[i]);
        }
        return keep;
      } catch {}
    }
    return [];
  };
  const run = (target, name, w) => {
    const args = ["tools/browser-slot.sh", "node", "tools/motion-probe.cjs", target, "--to", `${slug}/${name}`, "--width", String(w), "--full", ...prevArgs(name)];
    console.log(`── ${name}-${w} ${/^https?:/.test(target) ? "원본" : "사본"}`);
    return spawnSync("sh", args, { cwd: root, stdio: "inherit" }).status === 0;
  };
  const summary = [];
  for (const p of pages) for (const w of widths) {
    const d = path.join(probeRoot, slug, `${p.name}-${w}`);
    let origV = null;
    try { origV = JSON.parse(fs.readFileSync(path.join(d, "orig.json"), "utf8")).v; } catch {}
    if (!argv.includes("--mine-only") && (argv.includes("--fresh") || origV !== FULL_VERSION)) {
      if (!p.from) { summary.push(`${p.name}-${w} · 원본 주소 없음(meta pages 의 from) — 건너뜀`); continue; }
      if (!run(p.from, p.name, w)) { summary.push(`${p.name}-${w} · 원본 재기 실패`); continue; }
    }
    if (!run(p.file, p.name, w)) { summary.push(`${p.name}-${w} · 사본 재기 실패`); continue; }
    const c = spawnSync("node", ["tools/motion-probe.cjs", "--compare", `${slug}/${p.name}`, "--width", String(w), "--no-image"], { cwd: root, encoding: "utf8" });
    summary.push(`${p.name}-${w} · ${(c.stdout || "").trim().split("\n").pop()}`);
  }
  console.log("\n" + summary.join("\n"));
  console.log(`\n게이트: node tools/motion-probe.cjs --gate ${slug} --full`);
}

const failLines = (cmp, label) =>
  cmp.rows.filter((r) => !r.ok).flatMap((r) => r.checks.filter((c) => !c.ok).map((c) => `${label} · ${KO[r.kind] || r.kind} ${r.target} · ${r.prop} ${c.what} · ${fmtV(c.a)}→${fmtV(c.b)}${c.unit ? " " + c.unit : ""}`));

(async () => {
  if (argv[0] === "--site") return site(argv[1]);
  if (argv[0] === "--gate") {
    const slug = argv[1], dir = path.join(probeRoot, slug || "");
    const found = slug && fs.existsSync(dir) ? fs.readdirSync(dir).filter((d) => fs.existsSync(path.join(dir, d, "compare.json"))) : [];
    if (!found.length) { console.log(`${slug}: motion-probe 비교 결과 없음 (${path.relative(root, dir)}/<page>-<폭>/compare.json)`); process.exit(2); }
    // 자리표시 글·글꼴처럼 사본이 고칠 수 없는 내용 탓 차이는 그 폴더의 accept.json 에 이유와 함께 적어 둔다 — [{ "match": "걸린 줄의 한 토막", "why": "이유" }]
    const readAcc = (f) => (fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, "utf8")) : []);
    const all = found.flatMap((d) => {
      const acc = readAcc(path.join(dir, d, "accept.json"));
      return failLines(JSON.parse(fs.readFileSync(path.join(dir, d, "compare.json"), "utf8")), d).map((l) => ({ l, ok: acc.find((a) => a.match && l.includes(a.match)) }));
    });
    // 전체 재기: 페이지마다 세 폭이 다 --full 로 재여 있어야 한다. 원본이 그 폭에서 안 열리는 것처럼 잴 수 없는 칸은 <slug>/accept.json 에 받아들인다
    if (argv.includes("--full")) {
      const siteAcc = readAcc(path.join(dir, "accept.json"));
      for (const l of coverage(slug)) all.push({ l, ok: siteAcc.find((a) => a.match && l.includes(a.match)) });
    }
    const lines = all.filter((x) => !x.ok).map((x) => x.l);
    lines.forEach((l) => console.log(l));
    all.filter((x) => x.ok).forEach((x) => console.log(`받아들임 · ${x.l} — ${x.ok.why}`));
    if (!lines.length) console.log(`${slug}: ${found.join(" · ")} 모두 통과`);
    // 파이프로 받을 때 process.exit 는 못 다 쓴 출력을 버린다 — 한글 한 글자 중간에서 잘려 받는 쪽(지휘)이 UnicodeDecodeError 로 섰다
    process.exitCode = lines.length ? 1 : 0;
    return;
  }
  if (argv[0] === "--compare") {
    let a = argv[1], b = argv[2], out = opt("out");
    if (a && !a.endsWith(".json")) {
      out = path.join(probeRoot, `${a}-${opt("width", "1440")}`);
      [a, b] = [path.join(out, "orig.json"), path.join(out, "mine.json")];
    }
    if (!a || !b || !fs.existsSync(a) || !fs.existsSync(b)) { console.error("사용: --compare <slug>/<page> [--width 1440] | --compare 원본.json 사본.json --out 폴더"); process.exit(1); }
    out = path.resolve(out || path.dirname(b));
    fs.mkdirSync(out, { recursive: true });
    const cmp = compare(JSON.parse(fs.readFileSync(a, "utf8")), JSON.parse(fs.readFileSync(b, "utf8")));
    // 게이트가 읽는 숫자는 브라우저 없이 먼저 남긴다 — 그림은 브라우저 자리가 나야 구워진다
    fs.writeFileSync(path.join(out, "compare.json"), JSON.stringify(cmp, null, 1));
    fs.writeFileSync(path.join(out, "compare.html"), chartHtml(cmp, path.basename(out)));
    failLines(cmp, path.basename(out)).forEach((l) => console.log(l));
    console.log(`통과 ${cmp.summary.pass} · 걸림 ${cmp.summary.fail} · 짝 없음 ${cmp.summary.unmatched}`);
    if (!argv.includes("--no-image")) {
      await shoot(chartHtml(cmp, path.basename(out)), path.join(out, "compare.jpg"));
      console.log(path.join(out, "compare.jpg"));
    }
    process.exitCode = cmp.summary.fail ? 1 : 0;
    return;
  }
  const target = argv[0];
  if (!target || target.startsWith("--")) { console.error("사용: node tools/motion-probe.cjs <경로|주소> --to <slug>/<page> | --out 폴더  ·  --compare …  ·  --gate <slug>"); process.exit(1); }
  const to = opt("to"), W = opt("width", "1440");
  const out = to ? path.join(probeRoot, `${to}-${W}`) : path.resolve(opt("out", "/tmp/motion-probe"));
  const file = path.join(out, to ? (/^https?:/.test(target) ? "orig.json" : "mine.json") : "probe.json");
  const res = await record(target);
  fs.mkdirSync(out, { recursive: true });
  fs.writeFileSync(file, JSON.stringify(res, null, 1));
  const moved = (k) => res.items.filter((i) => i.kind === k && (i.tracks?.length || i.groups?.length)).length;
  console.log(`${file}\n로더 ${moved("load")} · 호버 ${moved("hover-in")}/${res.items.filter((i) => i.kind === "hover-in").length} · 클릭 ${moved("click")} · 넘김 ${moved("nav")} · 스크롤 ${moved("scroll")} · 커서 ${moved("cursor")} (움직임 있는 것/잰 것)`);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
