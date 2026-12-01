#!/usr/bin/env node
// 분해 카드를 모아 축별 빈도·움직임 값 분포·대표 장면 목록을 낸다.
//   node tools/aggregate.cjs            → teardowns/REPORT.md, teardowns/stats.json
//   node tools/aggregate.cjs --check a b → 그 카드들의 형식만 검사(학생이 쓰고 나서 돌린다)

const fs = require("fs");
const path = require("path");

const root = path.resolve(__dirname, "..");
const dir = path.join(root, "teardowns", "cards");
const AXES = {
  grid: ["여백형", "신문 다단", "사이드노트", "목차형", "사진 주도", "비대칭 분할"],
  hero: ["큰 제목 하나", "이미지 하나", "목차", "제목과 이미지를 둘로 나눔"],
  boundary: ["큰 워드마크", "꽉 찬 이미지", "가는 선 + 작은 대문자 라벨", "여백만"],
  image: ["꽉 찬 띠", "칸에 맞춤", "여백으로 삐져나감", "작은 이미지 줄 세우기", "본문 옆 붙박이"],
  signature: ["거대한 제목", "거대한 인용", "같은 꼴의 행 반복", "이미지 모음", "한 줄 목록"],
  density: ["시원하게", "중간", "빽빽하게"],
  corner: ["좌상단 정체성 라벨 + 우상단 버튼", "상단 한 줄 내비", "왼쪽 세로 라벨", "없음"],
};
const TRIGGERS = ["load", "scroll-enter", "scroll-scrub", "pin-scrub", "hover", "click", "cursor", "loop", "drag", "key"];
const HOW = ["read", "measured", "guess"];

function check(card) {
  const bad = [];
  for (const k of ["slug", "url", "status"]) if (!card[k]) bad.push(`${k} 없음`);
  if (card.status !== "ok") return bad;
  for (const k of ["kind", "tech", "type", "color", "layout", "motion", "signatures"]) if (card[k] == null) bad.push(`${k} 없음`);
  for (const [axis, cands] of Object.entries(AXES)) {
    const v = card.layout?.[axis];
    if (!v) bad.push(`layout.${axis} 없음`);
    else if (!cands.includes(v) && !String(v).startsWith("기타:")) bad.push(`layout.${axis}="${v}" — 후보 말이 아니면 "기타: …"`);
  }
  for (const [i, m] of (card.motion?.items || []).entries()) {
    if (!TRIGGERS.includes(m.trigger)) bad.push(`motion.items[${i}].trigger="${m.trigger}"`);
    if (!HOW.includes(m.how)) bad.push(`motion.items[${i}].how="${m.how}"`);
  }
  if (!Array.isArray(card.signatures) || !card.signatures.length) bad.push("signatures 비어 있음");
  return bad;
}

const load = (f) => {
  try {
    return JSON.parse(fs.readFileSync(f, "utf8"));
  } catch (e) {
    return { __error: e.message };
  }
};

const argv = process.argv.slice(2);
if (argv[0] === "--check") {
  const files = argv.slice(1).map((s) => (s.endsWith(".json") ? s : path.join(dir, `${s}.json`)));
  let fail = 0;
  for (const f of files) {
    const c = load(f);
    const bad = c.__error ? [`JSON 깨짐: ${c.__error}`] : check(c);
    console.log(`${bad.length ? "고칠 것" : "통과"}  ${path.basename(f)}${bad.length ? "\n  - " + bad.join("\n  - ") : ""}`);
    fail += bad.length ? 1 : 0;
  }
  process.exit(fail ? 1 : 0);
}

const cards = fs.readdirSync(dir).filter((f) => f.endsWith(".json")).map((f) => load(path.join(dir, f)));
const ok = cards.filter((c) => !c.__error && c.status === "ok" && !check(c).length);
// 한 사이트가 같은 값을 여러 번 써도 한 번만 센다 — 비율이 「몇 % 사이트가 쓰나」가 되게
const tally = (arr) => {
  const m = new Map();
  for (const x of arr.flatMap((v) => (Array.isArray(v) ? [...new Set(v)] : [v])).filter((v) => v != null && v !== "")) m.set(x, (m.get(x) || 0) + 1);
  return [...m.entries()].sort((a, b) => b[1] - a[1]);
};
const pct = (n) => `${Math.round((n / ok.length) * 100)}%`;
const median = (xs) => {
  const s = xs.filter((x) => typeof x === "number" && !Number.isNaN(x)).sort((a, b) => a - b);
  return s.length ? s[Math.floor(s.length / 2)] : null;
};
const normEase = (e) => {
  const m = String(e).match(/cubic-bezier\(([^)]+)\)/) || String(e).match(/^([-\d.]+,[-\d.]+,[-\d.]+,[-\d.]+)$/);
  if (m) return "cubic-bezier(" + m[1].split(",").map((x) => +(+x).toFixed(2)).join(",") + ")";
  return String(e).replace(/\.easeOut$/, ".out").replace(/\.easeInOut$/, ".inOut");
};
const bucket = (s) => (s < 0.2 ? "<0.2s" : s < 0.4 ? "0.2–0.4s" : s < 0.7 ? "0.4–0.7s" : s < 1.1 ? "0.7–1.1s" : s < 2 ? "1.1–2s" : "2s+");

const clusterFile = path.join(root, "teardowns", "clusters.json");
const clusters = fs.existsSync(clusterFile) ? JSON.parse(fs.readFileSync(clusterFile, "utf8")) : {};
// 학생마다 다른 말로 적은 「기타」를 clusters.json 의 새 후보 이름으로 모은다
const axisValue = (c, a) => {
  const v = c.layout?.[a];
  if (!String(v).startsWith("기타:")) return v;
  const hit = Object.entries(clusters[a] || {}).find(([, slugs]) => slugs.includes(c.slug));
  return hit ? `새: ${hit[0]}` : v;
};

const stats = {
  total: cards.length,
  ok: ok.length,
  unreachable: cards.filter((c) => c.status === "unreachable").map((c) => c.slug),
  invalid: cards.filter((c) => c.__error || (c.status === "ok" && check(c).length)).map((c) => c.slug || "?"),
  kind: tally(ok.map((c) => c.kind)),
  scheme: tally(ok.map((c) => c.color?.scheme)),
  stack: tally(ok.map((c) => c.tech?.stack || [])),
  libs: tally(ok.map((c) => c.tech?.libs || [])),
  webgl: ok.filter((c) => c.tech?.webgl).length,
  layout: Object.fromEntries(Object.keys(AXES).map((a) => [a, tally(ok.map((c) => axisValue(c, a)))])),
  sections_median: median(ok.map((c) => c.layout?.sections)),
  display_ratio_median: median(ok.map((c) => c.type?.display_ratio)),
  fonts: tally(ok.map((c) => (c.type?.fonts || []).map((f) => f.family))).slice(0, 30),
  smooth_scroll: tally(ok.map((c) => c.motion?.smooth_scroll?.lib || "없음")),
  lerp: tally(ok.map((c) => c.motion?.smooth_scroll?.lerp)),
  loader: ok.filter((c) => c.motion?.loader?.has).length,
  eases: tally(ok.map((c) => (c.motion?.eases || []).map(normEase))).slice(0, 25),
  durations: tally(ok.map((c) => (c.motion?.durations_s || []).map(bucket))),
  staggers: tally(ok.map((c) => (c.motion?.staggers_s || []).map((s) => +(+s).toFixed(2)))).slice(0, 15),
  triggers: tally(ok.map((c) => (c.motion?.items || []).map((m) => m.trigger))),
  pinned: ok.filter((c) => (c.motion?.items || []).some((m) => m.pin)).length,
  signatures: ok.flatMap((c) => (c.signatures || []).map((s) => ({ slug: c.slug, url: c.url, kind: c.kind, ...s }))),
  others: Object.fromEntries(Object.keys(AXES).map((a) => [a, ok.filter((c) => String(axisValue(c, a)).startsWith("기타:")).map((c) => `${c.layout[a].slice(3).trim()} (${c.slug})`)])),
};
fs.writeFileSync(path.join(root, "teardowns", "stats.json"), JSON.stringify(stats, null, 2));

const table = (rows, head = "값") => `| ${head} | 수 | 비율 |\n|---|---|---|\n` + rows.map(([v, n]) => `| ${v} | ${n} | ${pct(n)} |`).join("\n");
const md = [
  `# 분해 카드 모음 — ${ok.length}곳`,
  "",
  `카드 ${stats.total}장 중 쓸 수 있는 것 ${ok.length}장. 못 연 곳 ${stats.unreachable.length}, 형식 고칠 것 ${stats.invalid.length}.`,
  "",
  "## 레이아웃 축",
  ...Object.keys(AXES).flatMap((a) => [`### ${a}`, table(stats.layout[a].filter(([v]) => !String(v).startsWith("기타:"))), stats.others[a].length ? `\n한 곳뿐인 기타: ${stats.others[a].join(" · ")}` : "", ""]),
  `섹션 수 가운데값 ${stats.sections_median} · 가장 큰 글자 / 본문 비율 가운데값 ${stats.display_ratio_median}`,
  "",
  "## 종류·색·기술",
  table(stats.kind, "종류"),
  "",
  table(stats.scheme, "밝기"),
  "",
  table(stats.stack, "만든 틀"),
  "",
  table(stats.libs, "라이브러리"),
  "",
  `WebGL 쓰는 곳 ${stats.webgl} (${pct(stats.webgl)}) · 로더 있는 곳 ${stats.loader} (${pct(stats.loader)}) · 화면 고정 움직임 있는 곳 ${stats.pinned} (${pct(stats.pinned)})`,
  "",
  "## 서체",
  table(stats.fonts, "서체"),
  "",
  "## 움직임",
  table(stats.smooth_scroll, "부드러운 스크롤"),
  "",
  table(stats.lerp, "lerp"),
  "",
  table(stats.eases, "가속 곡선"),
  "",
  table(stats.durations, "길이"),
  "",
  table(stats.staggers, "시차 간격(s)"),
  "",
  table(stats.triggers, "계기"),
  "",
  "## 대표 장면",
  "",
  ...stats.signatures.map((s) => `- **${s.name}** — ${s.desc} · ${s.section || ""} · [${s.slug}](${s.url})`),
  "",
].join("\n");
fs.writeFileSync(path.join(root, "teardowns", "REPORT.md"), md);
console.log(`카드 ${stats.total} · 쓸 수 있음 ${ok.length} · 못 연 곳 ${stats.unreachable.length} · 고칠 것 ${stats.invalid.length}${stats.invalid.length ? " (" + stats.invalid.join(", ") + ")" : ""}`);
