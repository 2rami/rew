#!/usr/bin/env node
// 라이브러리 97곳의 사이트·섹션 목록을 library/catalog/ 에 굽는다 — 꺼내 쓰는 에이전트가 HTML 수백 장을 열지 않고 고르게.
//   node tools/library-catalog.cjs

const fs = require("fs");
const path = require("path");
const { execFileSync } = require("child_process");

const root = path.resolve(__dirname, "..");
const lib = path.join(root, "library");
const out = path.join(lib, "catalog");

// 이름표는 학생마다 자유롭게 지어서 낱말로 역할을 가른다. 앞 줄이 먼저 걸린다.
const ROLES = [
  ["틀", /^(header|nav|menu|mobile|drawer|loader|preloader|cookie|cursor|progress|transition|page-transition|overlay|modal|sound|toggle|grain|frame|chrome|splash|opening-gate|joystick|touch|controls|hud|readout|transport|strip|side-nav|category|pagination|filter|sort|tabs|breadcrumb|search)/i, /(머리줄|메뉴|로더|로딩|쿠키|커서|페이지 넘김)/],
  ["끝", /^footer|footer$/i, /푸터/],
  ["첫 화면", /^(hero|kv|mv|top|opening|intro-hero|main-visual|first|page-head|page-title|page-hero|sub-hero|case-hero|detail-head|article-head)/i, /(히어로|첫 화면|오프닝)/],
  ["경계·띠", /(marquee|ticker|boundary|divider|band|interlude|wordmark|scroll-text|bg-words|breather|ribbon|next)/i, /(마키|흐르는 띠|경계|막간)/],
  ["질문", /(faq|qna|question)/i, /(질문|FAQ)/],
  ["문의", /(contact|cta|inquiry|reserve|booking|apply|subscribe|newsletter)/i, /(문의|연락|예약|신청)/],
  ["고객·후기", /(logo|client|partner|award|testimonial|review|voice|feedback)/i, /(로고|고객|협력|추천사|후기)/],
  ["채용·사람", /(recruit|career|job|member|team|people|staff|crew|founder|ceo|interview|profile-card|character)/i, /(채용|사람|팀|구성원|인터뷰)/],
  ["소식", /(news|blog|journal|topic|article|event|press|update)/i, /(소식|뉴스|블로그|공지)/],
  ["작업·사례", /(work|project|case|portfolio|showcase|gallery|lookbook|archive|collection|index-list|reel)/i, /(작업|사례|프로젝트|포트폴리오|갤러리|룩북)/],
  ["서비스·상품", /(service|feature|business|product|solution|lineup|menu-list|pricing|plan|spec|step|process|flow|how|shop|store|goods|item|strength|key-point)/i, /(서비스|기능|사업|제품|상품|가격|단계|과정|강점)/],
  ["일정", /(schedule|timetable|time-table|program|agenda|lineup-day|day-?\d|session|calendar)/i, /(일정|시간표|프로그램|순서표)/],
  ["숫자·연혁", /(number|stat|count|history|timeline|year|chronicle|milestone|impact)/i, /(숫자|연혁|연표|역사)/],
  ["정보·오시는 길", /(company|profile|access|map|location|address|hours|outline|overview|data|table|info|shop-info|store-info)/i, /(회사 개요|오시는 길|지도|영업시간|위치|주소)/],
  ["사진·그림", /(image|photo|polaroid|visual|picture|media|movie|video|illust|showreel)/i, /(사진|그림|영상)/],
  ["소개", /(about|intro|message|statement|manifesto|vision|mission|philosophy|concept|story|value|brand|quote|content|split)/i, /(소개|메시지|철학|비전|이야기)/],
];
const roleOf = (slot, note) => (ROLES.find(([, re, ko]) => re.test(slot) || (note && ko.test(note.split(/[:：]/)[0]))) || ["기타"])[0];

// 같은 태그 이름의 여닫음만 세어 요소 끝을 찾는다 — 라이브러리 HTML 은 손으로 짠 정돈된 마크업이라 이것으로 충분하다.
function elementEnd(src, start, tag) {
  const re = new RegExp(`<(/?)${tag}\\b[^>]*?(/?)>`, "gi");
  re.lastIndex = start;
  let depth = 0, m;
  while ((m = re.exec(src))) {
    if (m[2]) { if (depth === 0) return re.lastIndex; continue; }
    depth += m[1] ? -1 : 1;
    if (depth === 0) return re.lastIndex;
  }
  return src.length;
}

const lineAt = (src, i) => src.slice(0, i).split("\n").length;
const clean = (s) => s.replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim();

function themeOf(dir) {
  const f = path.join(dir, "theme.css");
  if (!fs.existsSync(f)) return {};
  const css = fs.readFileSync(f, "utf8");
  const v = (n) => (css.match(new RegExp(`--kf-${n}\\s*:\\s*([^;]+);`)) || [])[1]?.trim();
  const bg = v("bg");
  let light;
  const hex = bg && bg.match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i);
  if (hex) {
    const h = hex[1].length === 3 ? [...hex[1]].map((c) => c + c).join("") : hex[1];
    const [r, g, b] = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
    light = 0.2126 * r + 0.7152 * g + 0.0722 * b > 140;
  }
  return { bg, ink: v("ink"), accent: v("accent"), font: (v("font-display") || v("font-sans") || "").split(",")[0].replace(/["']/g, ""), mode: light === undefined ? undefined : light ? "light" : "dark" };
}

// 사이트마다 크기 단위가 다르다(rem = 화면 폭 비례 · 10px · 기본 16px) — 섹션을 옮길 때 다시 재야 하는 값이라 적어 둔다
function unitOf(dir) {
  const decl = ["theme.css", "shared.css", "index.css"].map((f) => path.join(dir, f)).filter(fs.existsSync)
    .flatMap((f) => [...fs.readFileSync(f, "utf8").matchAll(/(?:^|[\s,}])html\s*\{[^}]*?font-size\s*:\s*([^;}]+)/gm)].map((m) => m[1].trim()));
  if (!decl.length) return "px·clamp (1rem = 16px)";
  return decl.slice(0, 2).map((d) => `1rem = ${d.replace(/^calc\((.*)\)$/, "$1").replace("62.5%", "10px")}`).join(" → 폰 ");
}

// 섹션 조립은 장마다 사이트가 달라 박자가 섞이면 어색하다 — 분해 카드의 움직임 수치로 박자·곡선·스크롤 감김 세 축을 매겨 같은 무드끼리 고르게 한다
const SNAP = /expo|power4|quart|quint|circ/i, BOUNCE = /back|elastic|bounce/i, SOFT = /^(ease|ease-in|ease-out|ease-in-out|sine.*|power1.*)$/i;
function curveOf(e) {
  const s = String(e).trim();
  // linear·none 은 scrub·마키에 쓰는 곡선이라 손맛을 가르지 않는다
  if (/^(linear|none|steps)/i.test(s)) return null;
  const b = s.match(/cubic-bezier\(\s*([-\d.]+)\s*,\s*([-\d.]+)\s*,\s*([-\d.]+)\s*,\s*([-\d.]+)/i);
  if (b) {
    const [x1, y1, x2, y2] = b.slice(1).map(Number);
    if (y1 < 0 || y1 > 1 || y2 < 0 || y2 > 1) return "튐";
    if ((x1 <= 0.3 && y1 >= 0.8) || (x1 >= 0.6 && y1 <= 0.2 && x2 <= 0.3 && y2 >= 0.8)) return "날카로움";
    if (x1 >= 0.25 && x1 <= 0.45 && y1 <= 0.15 && x2 >= 0.2 && y2 === 1) return "부드러움";
    return "보통";
  }
  if (BOUNCE.test(s)) return "튐";
  if (SNAP.test(s)) return "날카로움";
  if (SOFT.test(s)) return "부드러움";
  return "보통";
}
function moodOf(slug) {
  let m;
  try { m = JSON.parse(fs.readFileSync(path.join(root, "teardowns/cards", `${slug}.json`), "utf8")).motion || {}; } catch { return undefined; }
  const durs = (m.durations_s || []).filter((x) => typeof x === "number" && x > 0).sort((a, b) => a - b);
  const dur = durs.length ? durs[Math.floor(durs.length / 2)] : undefined;
  const votes = (m.eases || []).map((e) => [e, curveOf(e)]).filter(([, c]) => c);
  const tally = votes.reduce((a, [, c]) => ((a[c] = (a[c] || 0) + 1), a), {});
  const curve = Object.entries(tally).sort((a, b) => b[1] - a[1])[0]?.[0];
  const ss = typeof m.smooth_scroll === "object" && m.smooth_scroll ? m.smooth_scroll : {};
  const lib = /lenis|smoother|locomotive|custom|luxy|asscroll|virtual/i.test(String(ss.lib || "")) ? String(ss.lib) : null;
  const heavy = (typeof ss.lerp === "number" && ss.lerp > 0 && ss.lerp <= 0.07) || (typeof ss.duration === "number" && ss.duration >= 1.6);
  if (dur === undefined && !curve) return undefined;
  return {
    tempo: dur === undefined ? undefined : dur < 0.5 ? "빠름" : dur <= 0.9 ? "보통" : "느림",
    curve, scroll: lib ? (heavy ? "묵직" : "미끄러짐") : "바로",
    dur, ease: votes.find(([, c]) => c === curve)?.[0], smooth: lib ? [lib, ss.lerp ?? ss.duration].filter((x) => x !== undefined).join(" ") : undefined,
  };
}
const moodLabel = (m) => (m ? [m.tempo, m.curve, m.scroll].filter(Boolean).join("·") : "");

// 원본이 남의 페이지 안에 끼워 보이기를 막는지(X-Frame-Options·frame-ancestors) — 고르기판이 원본을 바로 띄울지 우리 사본을 띄울지 가른다. 보관본이 없는 기계면 모른다
function frameOf(slug) {
  const zip = path.join(root, "_study/archive", slug, "desktop.har.zip");
  if (!fs.existsSync(zip)) return undefined;
  try {
    const har = JSON.parse(execFileSync("unzip", ["-p", zip, "*.har"], { maxBuffer: 1 << 30 }));
    const doc = har.log.entries.find((e) => e.response.status === 200 && (e.response.content?.mimeType || "").startsWith("text/html"));
    if (!doc) return undefined;
    const h = Object.fromEntries(doc.response.headers.map((x) => [x.name.toLowerCase(), x.value]));
    const fa = (h["content-security-policy"] || "").split(";").map((p) => p.trim()).find((p) => p.startsWith("frame-ancestors"));
    return !h["x-frame-options"] && (!fa || /\s\*(\s|$)/.test(fa));
  } catch {
    return undefined;
  }
}

const sites = [], sections = [];
for (const slug of fs.readdirSync(lib).sort()) {
  const dir = path.join(lib, slug);
  if (slug.startsWith("_") || !fs.existsSync(path.join(dir, "meta.json"))) continue;
  const meta = JSON.parse(fs.readFileSync(path.join(dir, "meta.json"), "utf8"));
  const theme = themeOf(dir);
  sites.push({ slug, title: meta.title, kind: meta.kind, good_for: meta.good_for, fidelity: meta.fidelity, url: meta.url, pages: (meta.pages || []).map((p) => ({ file: p.file, type: p.type, use: p.use })), libs: meta.libs, theme, unit: unitOf(dir), gaps: meta.gaps, frame: frameOf(slug), mood: moodOf(slug), ...(meta.borrowed?.length ? { borrowed: meta.borrowed.map((b) => b.file) } : {}) });
  for (const page of (meta.pages?.length ? meta.pages : [{ file: "index.html", type: "home" }])) {
    const file = path.join(dir, page.file);
    if (!fs.existsSync(file)) continue;
    const src = fs.readFileSync(file, "utf8");
    const opened = [];
    for (const m of src.matchAll(/<(\w+)\b([^>]*?)\bdata-slot="([^"]+)"([^>]*)>/g)) {
      const [whole, tag, a1, slot, a2] = m;
      const start = m.index, end = elementEnd(src, start, tag);
      const parent = opened.filter((o) => o.start < start && start < o.end).pop();
      opened.push({ start, end, slot });
      const body = src.slice(start, end);
      const comment = (src.slice(Math.max(0, start - 600), start).match(/<!--\s*([\s\S]*?)\s*-->\s*$/) || [])[1];
      const notes = [...body.matchAll(/class="wf-note"[^>]*>([\s\S]*?)<\/\w+>/g)].map((x) => clean(x[1]));
      const photos = [...body.matchAll(/data-label="([^"]+)"/g)].map((x) => x[1]);
      const attrs = a1 + a2;
      const n = (re) => (body.match(re) || []).length;
      const shape = [["제목", /<h[1-3]\b/g], ["사진", /data-label="/g], ["목록", /<li\b/g], ["버튼", /<(button|a)\b[^>]*class="[^"]*(btn|button)/g], ["캔버스", /<canvas\b/g]].map(([k, re]) => [k, n(re)]).filter(([, c]) => c).map(([k, c]) => `${k} ${c}`).join(" · ");
      const desc = [comment && clean(comment), notes[0] && `움직임: ${notes[0]}`, photos.length && `사진: ${photos.slice(0, 2).join(" / ")}`, shape && `꼴: ${shape}`].filter(Boolean).join(" · ");
      sections.push({
        slug, page: page.file, page_type: page.type, slot,
        role: roleOf(slot, comment),
        parent: parent?.slot,
        dark: /data-head="dark"|\b(is-)?dark\b/.test(attrs) || undefined,
        lines: [lineAt(src, start), lineAt(src, end)],
        desc: desc || undefined,
        shot: fs.existsSync(path.join(out, "shots", slug, `${page.file.replace(/\.html$/, "")}__${slot}.jpg`)) ? `catalog/shots/${slug}/${page.file.replace(/\.html$/, "")}__${slot}.jpg` : undefined,
      });
    }
  }
}

// 페이지 그림은 따로 찍지 않고 그 페이지 첫 섹션(틀 제외)의 그림을 쓴다
for (const site of sites) for (const pg of site.pages) pg.shot = sections.find((s) => s.slug === site.slug && s.page === pg.file && !s.parent && s.role !== "틀" && s.shot)?.shot;

// 움직임 부품 — 섹션째 가져가지 않아도 반응·스크롤 연출만 골라 붙이게 사이트 코드 밖으로 뽑아 둔 것(library/_fx/README.md)
const fxDir = path.join(lib, "_fx");
// 학생 하나가 fx.json 을 깨뜨리면 목록 전체가 안 구워져 섹션 그림·보관함·API 갱신이 다 멈춘다 — 그 부품만 빼고 알린다
const fx = fs.existsSync(fxDir)
  ? fs.readdirSync(fxDir).filter((n) => fs.existsSync(path.join(fxDir, n, "fx.json"))).sort().flatMap((n) => {
      try {
        return [{ ...JSON.parse(fs.readFileSync(path.join(fxDir, n, "fx.json"), "utf8")), name: n }];
      } catch (e) {
        console.error(`fx.json 깨짐 — 목록에서 뺌: _fx/${n} (${e.message})`);
        return [];
      }
    })
  : [];

fs.mkdirSync(out, { recursive: true });
fs.writeFileSync(path.join(out, "sites.json"), JSON.stringify(sites, null, 1));
fs.writeFileSync(path.join(out, "sections.json"), JSON.stringify(sections, null, 1));
fs.writeFileSync(path.join(out, "fx.json"), JSON.stringify(fx, null, 1));

const count = (xs, key) => Object.entries(xs.reduce((a, x) => ((a[x[key] ?? "?"] = (a[x[key] ?? "?"] || 0) + 1), a), {})).sort((a, b) => b[1] - a[1]);
const top = sections.filter((s) => !s.parent);
const md = [
  "# 라이브러리 목록",
  "",
  `사이트 ${sites.length}곳 · 페이지 ${new Set(sections.map((s) => s.slug + s.page)).size}장 · 섹션 ${top.length}개(안에 든 것까지 ${sections.length}). \`node library/pick.mjs\` 로 거르고 뽑는다. 이 파일은 \`tools/library-catalog.cjs\` 가 굽는다.`,
  "",
  "## 역할별 섹션 수",
  "",
  count(top, "role").map(([k, v]) => `${k} ${v}`).join(" · "),
  "",
  "## 움직임 무드별 사이트 수",
  "",
  "박자(길이 가운데값: 빠름 0.5초 아래 · 보통 0.9초까지 · 느림)·곡선(날카로움 · 보통 · 부드러움 · 튐)·스크롤(바로 · 미끄러짐 · 묵직). 섹션 조립은 같은 무드 사이트에서 고르거나 뼈대 무드로 다시 맞춘다(USE.md 5).",
  "",
  count(sites.map((s) => ({ m: moodLabel(s.mood) || "모름" })), "m").map(([k, v]) => `${k} ${v}`).join(" · "),
  "",
  "## 사이트",
  "",
  ...count(sites, "kind").flatMap(([kind]) => [
    `### ${kind}`,
    "",
    "| slug | 원본 | 무엇 | 쓰기 좋은 곳 | 움직임 | 밝기·강조색·서체 | 크기 단위 | 판정 |",
    "|---|---|---|---|---|---|---|---|",
    ...sites.filter((s) => s.kind === kind).map((s) => `| ${s.slug} | ${s.url || ""} | ${s.title} | ${s.good_for} | ${moodLabel(s.mood)} | ${[s.theme.mode, s.theme.accent, s.theme.font].filter(Boolean).join(" · ")} | ${s.unit} | ${s.fidelity} |`),
    "",
  ]),
].join("\n");
fs.writeFileSync(path.join(out, "CATALOG.md"), md);
console.log(`catalog — 사이트 ${sites.length} · 섹션 ${sections.length}(맨 위 ${top.length}) · 움직임 부품 ${fx.length} · 설명 있는 섹션 ${sections.filter((s) => s.desc).length} · 그림 있는 섹션 ${sections.filter((s) => s.shot).length}`);
console.log(count(top, "role").map(([k, v]) => `${k} ${v}`).join(" · "));
