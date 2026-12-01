#!/usr/bin/env node
// 라이브러리 사이트가 옷(색·서체)을 theme.css 한 곳에만 두었나 잰다 — 다른 곳에 박힌 색·글꼴은 옷을 갈아입혀도 원본 그대로 남아,
// 꺼내 쓰는 쪽이 색을 하나씩 찾다가 장치째 덜어 내게 된다(2026-10-28 가재 런처).
// theme.css 는 통째로 바꿔 끼우는 파일이라 표준 --kf-* 만 둔다. 거기 다른 변수가 있으면 바꿔 끼울 때 사라지거나 원본 값이 남는다.
//   node tools/library-lint.cjs                  전체 요약
//   node tools/library-lint.cjs <slug>…          그 곳의 줄 단위 목록, 걸리면 종료 코드 1
//   node tools/library-lint.cjs --fx [이름…]      움직임 부품(library/_fx)
//   node tools/library-lint.cjs --json

const fs = require("fs");
const path = require("path");

const root = path.resolve(__dirname, "..");
const lib = path.join(root, "library");
const args = process.argv.slice(2);
const json = args.includes("--json");
const fxMode = args.includes("--fx");
const only = args.filter((a) => !a.startsWith("--"));

// drawer theme 이 굽는 것 + _shared/kf-defaults.css 가 기본값을 주는 것. --kf-font-<쓰임> 은 장식 글꼴 자리라 더 둘 수 있다
const STANDARD = new Set(
  [...fs.readFileSync(path.join(root, "_shared/kf-defaults.css"), "utf8").matchAll(/(--kf-[\w-]+)\s*:/g)].map((m) => m[1]).concat(
    "--kf-bg --kf-surface --kf-raised --kf-line --kf-ink --kf-ink-soft --kf-dim --kf-accent --kf-accent-soft --kf-accent-text --kf-on-accent --kf-success --kf-warning --kf-danger --kf-shadow-soft --kf-shadow-lift --kf-tracking --kf-ease".split(" "),
  ),
);
const standardVar = (v) => STANDARD.has(v) || /^--kf-(font|weight)-[\w-]+$/.test(v);

const NAMED = "white|black|red|blue|green|yellow|orange|purple|pink|gray|grey|silver|navy|teal|maroon|olive|lime|aqua|fuchsia|brown|gold|beige|ivory|crimson|coral|salmon|tomato|indigo|violet|cyan|magenta|khaki|tan|wheat|snow|linen";
const COLOR = new RegExp(`#[0-9a-fA-F]{3,8}\\b|\\b(?:rgba?|hsla?|oklch|oklab|lab|lch|hwb)\\(\\s*[\\d.]|(?<=(?:^|[;{\\s])(?:color|background(?:-color)?|border(?:-[a-z]+)*-color|border|outline(?:-color)?|fill|stroke|stop-color|flood-color|caret-color|accent-color|text-decoration-color|column-rule-color)\\s*:[^;{}]*?)(?<![-\\w.#])(?:${NAMED})(?![-\\w])`, "gi");
// var(--x, #fff) 의 대체값은 변수가 있으면 안 쓰이니 걸지 않는다 — var(--x) 는 남겨야 font-family 가 비어 보이지 않는다
const FALLBACK = /var\(\s*--[\w-]+\s*,[^()]*(?:\([^()]*\))?[^()]*\)/g;
// 그림자의 검정·흰 반투명은 옷과 상관없이 쓰는 값이라 그 선언만 빼고 같은 줄의 다른 선언은 본다
const SHADOW = /(?:box-shadow|text-shadow)\s*:[^;{}]*|(?:boxShadow|textShadow)\s*:\s*(["'`])[^"'`]*\1|drop-shadow\([^()]*(?:\([^()]*\))?[^()]*\)/gi;
const FONT_CSS = /font-family\s*:\s*(?!\s*(?:var\(|(?:inherit|initial|unset|revert)\b))[^;}]+/gi;
const FONT_VAR = /(--[\w-]+)\s*:\s*([^;{}]*(?:["'][A-Z][^"']*["']|\b(?:serif|sans-serif|monospace|cursive)\b)[^;{}]*)/g;
const FONT_JS = /\b(?:fontFamily\s*[:=]\s*["'`](?!var\()|\.font\s*=\s*["'`][^"'`]*\d+px\s+["']?[A-Za-z])/g;
const DECL = /^\s*(--[\w-]+)\s*:/;

// 주석을 지워도 줄 번호가 그대로이게 줄바꿈은 남긴다
const blank = (s) => s.replace(/[^\n]/g, " ");
const stripComments = (t, js) => {
  t = t.replace(/\/\*[\s\S]*?\*\//g, blank);
  return js ? t.replace(/(^|[^:"'`\\])\/\/.*$/gm, (m, a) => a + blank(m.slice(a.length))) : t;
};

// html 은 style 블록·style 속성·색 속성(svg fill, data-bg 같은 JS 가 읽는 칠)만 남기고 나머지 글자는 지운다 — 줄 번호는 그대로
function cssOf(text) {
  let out = blank(text);
  const keep = (re) => {
    for (const m of text.matchAll(re)) out = out.slice(0, m.index) + m[0] + out.slice(m.index + m[0].length);
  };
  keep(/<style[^>]*>[\s\S]*?<\/style>/g);
  keep(/\sstyle="[^"]*"/g);
  keep(/\s(?:fill|stroke|stop-color|color|flood-color|data-[\w-]+)="(?:#[0-9a-fA-F]{3,8}|rgba?\([^"]+|hsla?\([^"]+)"/g);
  return out.replace(/<\/?style[^>]*>/g, blank);
}

function lintFile(file, raw, hits, label) {
  const name = label || path.basename(file);
  if (name.endsWith("theme.css")) {
    // 옷 파일 — 값은 자유, 다만 표준 밖 변수는 바꿔 끼울 때 사라지니 shared.css 로
    raw.split("\n").forEach((line, i) => {
      const m = line.match(DECL);
      if (m && !standardVar(m[1])) hits.push({ file: name, line: i + 1, kind: "옷 밖 변수", text: line.trim().slice(0, 110) });
    });
    return;
  }
  const js = name.endsWith(".js");
  const text = stripComments(name.endsWith(".html") ? cssOf(raw) : raw, js);
  const rawLines = raw.split("\n");
  text.split("\n").forEach((line, i) => {
    // 색 고르기 무지개·지도 범례처럼 색 자체가 내용인 줄은 짓는 사람이 이유를 달아 뺀다
    if (rawLines[i]?.includes("옷 아님")) return;
    // 부품은 옷을 입는 쪽이 그림자를 끈 옷(--kf-shadow-*: none)도 있으니 그림자도 변수로만 — 사이트만 그림자를 봐준다
    const clean = line.replace(FALLBACK, (m) => `${m.match(/var\(\s*--[\w-]+/)[0]})`).replace(fxMode ? /$^/ : SHADOW, "");
    for (const m of clean.matchAll(COLOR)) hits.push({ file: name, line: i + 1, kind: "색", text: `${m[0]}  ${line.trim().slice(0, 100)}` });
    if (js) {
      for (const m of clean.matchAll(FONT_JS)) hits.push({ file: name, line: i + 1, kind: "글꼴", text: line.trim().slice(0, 100) });
      return;
    }
    for (const m of clean.matchAll(FONT_CSS)) hits.push({ file: name, line: i + 1, kind: "글꼴", text: m[0].trim().slice(0, 100) });
    for (const m of clean.matchAll(FONT_VAR)) if (!/var\(--kf-font-/.test(m[2])) hits.push({ file: name, line: i + 1, kind: "글꼴", text: m[0].trim().slice(0, 100) });
  });
}

function lintDir(dir, prefix = "") {
  const hits = [];
  // 부품 fx.js 는 쓰는 쪽이 여럿을 한 파일로 묶는다 — 맨 위 const 하나가 둘째 부품부터 통째로 죽이니 전부 (() => { … })(); 안에
  const fxJs = path.join(dir, "fx.js");
  if (fxMode && fs.existsSync(fxJs) && !stripComments(fs.readFileSync(fxJs, "utf8"), true).trimStart().startsWith("(() => {"))
    hits.push({ file: "fx.js", line: 1, kind: "전역 이름", text: "(() => { … })(); 로 감싸지 않았다" });
  // 옵션은 data-fx-<부품 이름> 한 속성에 모인다 — fx.css 가 data-fx-soft 처럼 따로 지은 이름을 보면 use 예대로 단 요소에는 안 걸린다
  if (fxMode)
    for (const f of ["fx.css", "fx.js"].filter((f) => fs.existsSync(path.join(dir, f))))
      stripComments(fs.readFileSync(path.join(dir, f), "utf8"), f.endsWith(".js")).split("\n").forEach((line, i) => {
        for (const [a, n] of line.matchAll(/data-fx-([a-z][a-z-]*)/g))
          if (!["part", "scroller"].includes(n) && !fxNames.has(n)) hits.push({ file: f, line: i + 1, kind: "속성 이름", text: `${a} — 옵션은 data-fx-${path.basename(dir)}="키: 값" 으로` });
      });
  for (const f of fs.readdirSync(dir).filter((f) => /\.(css|html|js)$/.test(f))) lintFile(path.join(dir, f), fs.readFileSync(path.join(dir, f), "utf8"), hits, prefix + f);
  return hits;
}

const fxDir = path.join(lib, "_fx");
const fxNames = new Set(fs.existsSync(fxDir) ? fs.readdirSync(fxDir).filter((n) => fs.existsSync(path.join(fxDir, n, "fx.json"))) : []);
const targets = fxMode
  ? (only.length ? only : [...fxNames]).map((n) => ({ slug: `_fx/${n}`, dir: path.join(fxDir, n) }))
  : (only.length ? only : fs.readdirSync(lib)).filter((s) => fs.existsSync(path.join(lib, s, "meta.json"))).map((s) => ({ slug: s, dir: path.join(lib, s) }));

const result = targets.sort((a, b) => a.slug.localeCompare(b.slug)).map(({ slug, dir }) => {
  const hits = lintDir(dir);
  const count = (k) => hits.filter((h) => h.kind === k).length;
  return { slug, 색: count("색"), 글꼴: count("글꼴"), 옷밖변수: count("옷 밖 변수"), 전역: count("전역 이름"), 속성: count("속성 이름"), hits };
});
const line = (r) => `색 ${r.색} · 글꼴 ${r.글꼴} · 옷 밖 변수 ${r.옷밖변수}${fxMode ? ` · 전역 이름 ${r.전역} · 속성 이름 ${r.속성}` : ""}`;

if (json) {
  console.log(JSON.stringify(only.length ? result : result.map(({ hits, ...r }) => r), null, 1));
} else if (only.length) {
  for (const r of result) {
    console.log(`${r.slug} — ${line(r)}`);
    for (const h of r.hits) console.log(`  ${h.kind}\t${h.file}:${h.line}\t${h.text}`);
  }
} else {
  const clean = result.filter((r) => !r.hits.length);
  console.log(`${result.length}${fxMode ? "개 부품" : "곳"} — ${fxMode ? "걸린 데 없는 부품" : "옷이 theme.css 에만 있는 곳"} ${clean.length}`);
  console.log(line(result.reduce((a, r) => ({ 색: a.색 + r.색, 글꼴: a.글꼴 + r.글꼴, 옷밖변수: a.옷밖변수 + r.옷밖변수, 전역: a.전역 + r.전역, 속성: a.속성 + r.속성 }), { 색: 0, 글꼴: 0, 옷밖변수: 0, 전역: 0, 속성: 0 })));
  for (const r of [...result].sort((a, b) => b.hits.length - a.hits.length).slice(0, 10).filter((r) => r.hits.length)) console.log(`  ${r.slug}\t${line(r)}`);
}
process.exitCode = only.length && result.some((r) => r.hits.length) ? 1 : 0;
