#!/usr/bin/env node
// 라이브러리에서 사이트·섹션을 거르고 뽑는다. 의존 패키지 없이 node 만으로 돈다. 쓰는 순서는 USE.md.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const read = (f) => JSON.parse(fs.readFileSync(path.join(HERE, "catalog", f), "utf8"));
const sites = read("sites.json");
const allSections = read("sections.json");
const sections = allSections.filter((s) => !s.parent);
const siteOf = Object.fromEntries(sites.map((s) => [s.slug, s]));
const fxs = fs.existsSync(path.join(HERE, "catalog", "fx.json")) ? read("fx.json") : [];

// CLI 와 API 서버(serve.mjs)가 같이 쓴다 — 한 번 부를 때마다 인자와 출력을 새로 잡는다
let argv = [], said = [], usedSeed = 0;
const say = (...xs) => said.push(xs.join(" "));
const at = (name) => argv.findIndex((a) => a === `--${name}` || a === `-${name}`);
const opt = (name, d) => { const i = at(name); return i < 0 ? d : argv[i + 1]; };
// 「회사 정보」처럼 띄어 쓴 값을 따옴표 없이 주면 셸이 가른다 — 다음 옵션 앞까지 이어 붙여 받는다
const optRest = (name) => { const i = at(name); if (i < 0) return undefined; const rest = []; for (const a of argv.slice(i + 1)) { if (a.startsWith("-")) break; rest.push(a); } return rest.join(" "); };
const flag = (name) => argv.includes(`--${name}`);
const norm = (s) => String(s).replace(/[\s·]/g, "");
const roles = [...new Set(sections.map((s) => s.role))];
const roleArg = (a) => roles.find((r) => norm(r) === norm(a)) || roles.find((r) => norm(r).startsWith(norm(a))) || roles.find((r) => norm(r).includes(norm(a)));

// 같은 seed 면 같은 결과 — 역할마다 따로 섞어서 --roles 를 바꿔도 남은 역할의 후보는 그대로다
const rng = (key) => {
  let h = usedSeed ^ [...String(key)].reduce((a, c) => Math.imul(a ^ c.codePointAt(0), 16777619), 2166136261);
  return () => { h = (h + 0x6d2b79f5) | 0; let t = Math.imul(h ^ (h >>> 15), 1 | h); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
};
// 몇 줄짜리 제목 띠나 설명 없는 자투리보다 움직임·짜임이 있는 섹션이 앞에 오게 — 무작위는 그 안에서 섞는다
const score = (s) => {
  const span = s.lines[1] - s.lines[0];
  return (span < 5 ? -3 : Math.min(span, 40) / 10) + (/움직임|:/.test((s.desc || "").split(" · 꼴")[0]) ? 2 : 0) + (s.page === "index.html" ? 1 : 0) - (s.desc ? 0 : 2);
};
const ranked = (xs, key) => { const r = rng(key); return xs.map((s) => [score(s) + r() * 3, s]).sort((a, b) => b[0] - a[0]).map(([, s]) => s); };

// 목록의 글은 대부분 이름표(영문)와 짓는 사람 말이라 사람이 쓰는 낱말로는 잘 안 걸린다
const SYN = {
  카페: ["커피", "coffee", "cafe", "원두", "로스터"], 커피: ["coffee", "원두", "cafe"], 빵: ["bakery", "베이커리", "과자"], 음식: ["food", "식당", "레스토랑", "menu"],
  오시는: ["access", "map", "지도", "location", "주소"], 위치: ["access", "map", "location", "지도"], 지도: ["map", "access"], 영업: ["hours", "시간"],
  가게: ["shop", "store", "매장", "가게"], 매장: ["shop", "store", "가게"], 상품: ["product", "item", "goods", "shop"], 쇼핑: ["shop", "store", "cart", "상품"],
  채용: ["recruit", "career", "job"], 회사: ["company", "corporate", "about"], 포트폴리오: ["works", "project", "portfolio", "작업"], 작업: ["works", "project", "case"],
  행사: ["event", "festival", "축제", "전시"], 연혁: ["history", "timeline", "year", "연표"], 가격: ["pricing", "plan", "price", "요금"], 질문: ["faq", "question"],
  팀: ["team", "member", "people", "구성원"], 사진: ["photo", "gallery", "image", "사진"], 소식: ["news", "blog", "journal", "topics"],
  일정: ["schedule", "timetable", "program", "agenda", "day", "시간표"], 경품: ["prize", "award", "reward", "gift", "card"], 해커톤: ["event", "festival", "행사", "축제"], 축제: ["festival", "event", "행사"],
};
const words = (q) => q.split(/\s+/).filter(Boolean).flatMap((w) => [w, ...(Object.entries(SYN).find(([k]) => w.startsWith(k))?.[1] || [])]);
const matches = (text, q) => !q || words(q).some((w) => text.toLowerCase().includes(w.toLowerCase()));

const where = (s) => `library/${s.slug}/${s.page}:${s.lines[0]}-${s.lines[1]}`;
const themeLine = (t = {}) => [t.mode, t.accent, t.font].filter(Boolean).join(" · ");
const moodLabel = (m) => (m ? [m.tempo, m.curve, m.scroll].filter(Boolean).join("·") : "");
const moodLine = (m) => (m ? `움직임: ${moodLabel(m)}${[m.dur !== undefined && `길이 ${m.dur}s`, m.ease && `곡선 ${m.ease}`, m.smooth && `스크롤 ${m.smooth}`].filter(Boolean).map((x) => ` · ${x}`).join("")}` : "움직임: 모름");
// 섹션 조립에서 박자가 같아야 어색하지 않다 — 스크롤 감김은 페이지 하나에 하나라 뼈대 것을 쓰니 박자·곡선만 맞춘다
const sameMood = (a, b) => !!(a && b && a.tempo === b.tempo && a.curve === b.curve);
const line = (s) => `${s.slug} · ${s.slot}${s.page === "index.html" ? "" : ` (${s.page_type})`}${s.dark ? " · 어두움" : ""}${siteOf[s.slug]?.mood ? ` · ${moodLabel(siteOf[s.slug].mood)}` : ""}\n    ${s.desc || "설명 없음 — show 로 코드를 본다"}\n    ${where(s)}${s.shot ? `\n    그림: library/${s.shot}` : ""}`;

function filter(list) {
  const kind = opt("k"), q = optRest("q"), mood = optRest("m");
  return list.filter((s) => {
    const site = siteOf[s.slug] || s;
    if (kind && site.kind !== kind) return false;
    if (mood && !mood.split(/[·,\s]+/).filter(Boolean).every((w) => moodLabel(site.mood).split("·").includes(w))) return false;
    if (flag("light") && site.theme?.mode !== "light") return false;
    if (flag("dark") && site.theme?.mode !== "dark") return false;
    if (flag("home") && s.page && s.page !== "index.html") return false;
    return matches(`${s.slug} ${s.slot || ""} ${s.desc || ""} ${site.title} ${site.good_for} ${site.kind}`, q);
  });
}

function help() {
  const count = (xs, k) => Object.entries(xs.reduce((a, x) => ((a[x[k]] = (a[x[k]] || 0) + 1), a), {})).sort((a, b) => b[1] - a[1]).map(([a, b]) => `${a} ${b}`).join(" · ");
  say(`node library/pick.mjs <명령>

  sites [-k 종류] [-m 무드] [--light|--dark] [-q 말]             사이트 목록(뼈대·테마 고르기)
  list <역할> [-k 종류] [-m 무드] [--light|--dark] [--home] [-q 말] [-n 12] [--seed N]
                                                               역할의 섹션 후보(알찬 것 먼저, 그 안에서 무작위)
  set [--base slug | -k 종류 | -m 무드 | -q 말] [--roles 소개,서비스,…] [--alt 2] [--seed N] [--any-mode] [--any-mood]   (-k·-m·-q 는 뼈대 고르기에만)
                                                               한 장 분량: 뼈대 사이트(첫 화면·머리줄·푸터) + 역할마다 다른 사이트의 섹션(뼈대와 같은 무드 먼저)
  show <slug> <slot> [페이지.html]                              섹션 HTML, 크기 단위, 같이 볼 css·js 의 줄
  pages [-t detail] [-k 종류] [-q 말] [-n 20]                   하위 페이지(소개·목록·상세·채용 …) — 용도 한 줄과 그림
  fx [-t hover|click|cursor|drag|scroll-scrub|pin-scrub|…] [-p 카드] [-q 말] [-s slug]
                                                               움직임 부품(손 반응·스크롤 연출) — 내 부품에 data-fx 로 붙인다. -s 는 그 사이트의 움직임 전부
  fx <이름>                                                     그 부품의 곡선·길이·붙이는 법·파일·출처

무드는 박자(빠름·보통·느림)·곡선(날카로움·보통·부드러움·튐)·스크롤(바로·미끄러짐·묵직) 중 아무거나 — -m 느림·날카로움.
역할 이름은 띄어쓰기 없이 줄여도 된다(첫화면·서비스·정보·오시는). -q 는 「카페」「오시는 길」 같은 말도 비슷한 영문 이름표까지 찾는다.
종류: ${count(sites, "kind")}
무드: ${count(sites.map((s) => ({ m: moodLabel(s.mood) || "모름" })), "m")}
역할: ${count(sections, "role")}`);
}

// 시안은 원본 사진과 원본 주소로만 보인다 — 우리 사본 그림은 사람에게 내지 않는다
const origLine = (s) => `원본: ${s.url || "주소 없음"}${fs.existsSync(path.join(HERE, "catalog", "orig", `${s.slug}.jpg`)) ? ` · 원본 사진: library/catalog/orig/${s.slug}.jpg` : ""}`;

function cmdSites() {
  for (const s of filter(sites)) {
    say(`${s.slug} · ${s.kind} · ${themeLine(s.theme)} · 판정 ${s.fidelity}\n    ${s.title} — ${s.good_for}\n    단위: ${s.unit} · 페이지: ${s.pages.map((p) => `${p.file}(${p.type})`).join(" ")}\n    ${moodLine(s.mood)}\n    ${origLine(s)}`);
  }
}

// 하위 페이지 고르기 — 「상세가 필요해」에서 종류·용도 한 줄·그림으로 고른다
function cmdPages() {
  const t = opt("t");
  const rows = filter(sites).flatMap((s) => s.pages.filter((p) => p.type !== "home" && (!t || p.type === t)).map((p) => ({ s, p })));
  const n = Number(opt("n", 20));
  for (const { s, p } of rows.slice(0, n)) say(`${s.slug}@${p.file} · ${p.type} · ${s.kind}\n    ${p.use || "용도 한 줄 아직 없음 — 페이지를 열어 본다"}\n    library/${s.slug}/${p.file}${p.shot ? `\n    그림: library/${p.shot}` : ""}`);
  say(`— ${t || "하위"} 페이지 ${rows.length}장 중 ${Math.min(rows.length, n)}장 · 종류: ${[...new Set(sites.flatMap((s) => s.pages.map((p) => p.type)))].join(" · ")}`);
}

// 움직임 부품 — 섹션을 안 가져가는 화면(앱·런처)도 반응·스크롤 연출은 여기서 골라 자기 부품에 붙인다
function cmdFx() {
  const name = argv[1] && !argv[1].startsWith("-") ? argv[1] : null;
  if (name) {
    const f = fxs.find((x) => x.name === name);
    if (!f) return say(`없는 부품: ${name} — fx 로 목록을 본다`);
    const dir = `library/_fx/${f.name}`;
    const files = fs.existsSync(path.join(HERE, "_fx", f.name)) ? fs.readdirSync(path.join(HERE, "_fx", f.name)).filter((x) => x !== "fx.json") : [];
    return say(`${f.name} · ${f.kind} · ${[].concat(f.trigger).join("+")} · ${(f.fits || []).join("·")}
    ${f.what}
    곡선 ${f.ease || "-"} · 길이 ${typeof f.duration === "object" ? JSON.stringify(f.duration) : `${f.duration ?? "-"}s`}${f.pin ? ` · 고정 ${f.pin}` : ""}${f.needs?.length ? ` · 필요 ${f.needs.join(", ")}` : ""}
    붙이기: ${f.use || `data-fx="${f.name}"`}
    파일: ${files.map((x) => `${dir}/${x}`).join(" ")}
    출처: ${(f.from || []).map((s) => (typeof s === "string" ? s : `${s.slug}${s.where ? ` (${s.where})` : ""}`)).join(" · ")}`);
  }
  const t = opt("t"), p = optRest("p"), q = optRest("q"), s = opt("s");
  const xs = fxs.filter((f) => (!t || [].concat(f.trigger).includes(t) || f.kind === t) && (!p || (f.fits || []).some((x) => norm(x).includes(norm(p)))) && (!s || (f.from || []).some((x) => (x.slug || x) === s)) && matches(`${f.name} ${f.what} ${(f.fits || []).join(" ")}`, q));
  const n = Number(opt("n", 20));
  for (const f of xs.slice(0, n)) say(`${f.name} · ${f.kind} · ${[].concat(f.trigger).join("+")} · ${(f.fits || []).join("·")}\n    ${f.what}\n    시연: library/_fx/${f.name}/demo.html`);
  say(`— 부품 ${xs.length}개 중 ${Math.min(xs.length, n)}개 · 반응: ${[...new Set(fxs.flatMap((f) => [].concat(f.trigger)))].join(" · ") || "아직 없음"}`);
}

function cmdList() {
  const role = roleArg(argv[1] || "");
  if (!role || (argv[1] || "").startsWith("-")) return say(`역할을 준다: ${roles.join(" · ")}`);
  const xs = ranked(filter(sections.filter((s) => s.role === role)), role);
  const n = Number(opt("n", 12));
  for (const s of xs.slice(0, n)) say(line(s));
  say(`— ${role} ${xs.length}개 중 ${Math.min(xs.length, n)}개 · --seed ${usedSeed}`);
}

function cmdSet() {
  const asked = (optRest("roles") || "소개,서비스·상품,작업·사례,소식,문의,끝").split(",").map((x) => x.trim()).filter(Boolean);
  const unknown = asked.filter((a) => !roleArg(a));
  if (unknown.length) say(`모르는 역할 ${unknown.join(", ")} — 쓸 수 있는 역할: ${roles.join(" · ")}\n`);
  const order = asked.map(roleArg).filter(Boolean);
  const heroes = sections.filter((s) => s.role === "첫 화면" && s.page === "index.html");
  const base = opt("base") ? heroes.find((s) => s.slug === opt("base")) : ranked(filter(heroes), "base")[0];
  if (!base) return say("뼈대 사이트를 못 찾았다 — --base 의 slug 를 확인하거나 -k·-q 를 넓힌다");
  const site = siteOf[base.slug], mode = site.theme?.mode;
  const used = new Set([base.slug]);
  const alt = Number(opt("alt", 2));
  say(`뼈대(첫 화면·머리줄·푸터·테마): ${base.slug} — ${site.title} (${themeLine(site.theme)} · 단위 ${site.unit})\n    ${moodLine(site.mood)} — 모든 장의 길이·곡선을 이 박자로 맞춘다(USE.md 5)\n    ${origLine(site)}\n`);
  say(`[첫 화면]\n  ${line(base)}\n`);
  for (const role of order) {
    // 밝기가 다른 사이트의 섹션은 옮기면 자기 색 무대를 잃어 다시 칠할 품이 크다 — 기본은 뼈대와 같은 밝기에서 뽑는다
    // -k·-q 는 뼈대를 고르는 말이다 — 장마다의 후보까지 거르면 「커피」 같은 말에 걸리는 섹션이 없어 텅 빈다
    const ranks = ranked(sections.filter((s) => s.role === role && !used.has(s.slug) && (flag("any-mode") || !mode || siteOf[s.slug].theme?.mode === mode)), role);
    const pool = flag("any-mood") ? ranks : [...ranks.filter((s) => sameMood(siteOf[s.slug].mood, site.mood)), ...ranks.filter((s) => !sameMood(siteOf[s.slug].mood, site.mood))];
    // 푸터는 머리줄과 한 짝이라 뼈대 것을 먼저 두고 다른 사이트 것은 대안으로만
    const own = role === "끝" ? sections.find((s) => s.slug === base.slug && s.role === "끝" && s.page === "index.html") : null;
    const picks = own ? [own] : [];
    for (const s of pool) { if (picks.length > alt) break; if (!picks.some((p) => p.slug === s.slug)) picks.push(s); }
    if (!picks.length) { say(`[${role}] 후보 없음 — --any-mode 로 밝기 제한을 풀거나 -k 를 뺀다\n`); continue; }
    used.add(picks[0].slug);
    say(`[${role}]${own ? " — 뼈대 것" : ""}\n  ${line(picks[0])}`);
    for (const s of picks.slice(1)) say(`  대신: ${line(s)}`);
    say("");
  }
  say(`--seed ${usedSeed} — 같은 seed 면 역할마다 같은 후보가 나온다. 순서·길이는 USE.md 4 대로 다시 정한다.`);
}

// 섹션의 클래스 이름이 나오는 줄을 묶어 「어디부터 어디까지 보면 되나」로 준다
function linesFor(file, tokens) {
  const ls = fs.readFileSync(file, "utf8").split("\n");
  const hits = ls.map((l, i) => (tokens.some((t) => l.includes(t)) ? i + 1 : 0)).filter(Boolean);
  const spans = [];
  for (const h of hits) { const last = spans.at(-1); if (last && h - last[1] <= 6) last[1] = h; else spans.push([h, h]); }
  return spans.map(([a, b]) => (a === b ? `${a}` : `${a}-${b}`));
}

function cmdShow() {
  const [slug, slot, page] = argv.slice(1);
  const s = allSections.find((x) => x.slug === slug && x.slot === slot && (!page || x.page === page));
  if (!s) return say("그 섹션이 없다 — list 의 slug·slot 을 그대로 준다");
  const dir = path.join(HERE, slug);
  const html = fs.readFileSync(path.join(dir, s.page), "utf8").split("\n").slice(s.lines[0] - 1, s.lines[1]);
  const body = html.join("\n");
  const generic = /^(wf-|is-|js-|has-|u-|l-|c-|container|inner|wrap|row|col|grid|flex|sr-only|visually-hidden)/;
  const tokens = [...new Set([...body.matchAll(/class="([^"]+)"/g)].flatMap((m) => m[1].split(/\s+/)))].filter((c) => c.length > 2 && !generic.test(c)).slice(0, 12);
  const base = s.page.replace(/\.html$/, "");
  const files = ["theme.css", "shared.css", "shared.js", `${base}.css`, `${base}.js`].filter((f) => fs.existsSync(path.join(dir, f)));
  say(`${line(s)}\n크기 단위: ${siteOf[slug].unit} — 옮길 때 이 단위를 내 문법으로 환산한다`);
  say(`같이 볼 줄(클래스 ${tokens.slice(0, 6).join(" ")} …):`);
  for (const f of files) {
    const spans = linesFor(path.join(dir, f), [...tokens, `data-slot="${slot}"`, `[data-slot="${slot}"]`]);
    say(`  library/${slug}/${f}${spans.length ? `: ${spans.slice(0, 10).join(", ")}${spans.length > 10 ? " …" : ""}` : f.startsWith("shared") ? "" : " (이 섹션 줄 없음)"}`);
  }
  if (s.role === "틀" || s.role === "끝" || html.length < 4) say("  머리줄·메뉴·푸터·로더는 shared.js 가 그려 넣는 사이트가 많다 — HTML 이 비어 보이면 shared.js·shared.css 를 본다");
  const gaps = siteOf[slug].gaps || [];
  if (gaps.length) say(`사이트 사정: ${gaps.slice(0, 2).join(" / ")}`);
  say("");
  say(html.slice(0, 150).join("\n"));
  if (html.length > 150) say(`… (${html.length - 150}줄 더 — 파일에서 본다)`);
}

export function run(args) {
  argv = args; said = [];
  usedSeed = Number(opt("seed", Math.floor(Math.random() * 1e6)));
  ({ sites: cmdSites, pages: cmdPages, fx: cmdFx, list: cmdList, set: cmdSet, show: cmdShow }[argv[0]] || help)();
  return said.join("\n");
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) console.log(run(process.argv.slice(2)));
