#!/usr/bin/env node
// 목록 페이지를 정적 HTML 로 굽는다 — file:// 로 열면 fetch 로 meta.json 을 못 읽기 때문.
//   node tools/build-index.cjs

const fs = require("fs");
const path = require("path");

const root = path.resolve(__dirname, "..");
const dir = path.join(root, "templates");
const esc = (s = "") => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

const metas = fs
  .readdirSync(dir)
  .filter((d) => !d.startsWith("_") && fs.existsSync(path.join(dir, d, "meta.json")))
  .map((d) => ({ dir: d, ...JSON.parse(fs.readFileSync(path.join(dir, d, "meta.json"), "utf8")) }))
  .sort((a, b) => a.title.localeCompare(b.title, "ko"));

const sceneDir = path.join(root, "scenes");
const scenes = fs.existsSync(sceneDir)
  ? fs
      .readdirSync(sceneDir)
      .filter((d) => !d.startsWith("_") && fs.existsSync(path.join(sceneDir, d, "meta.json")))
      .map((d) => ({ dir: d, ...JSON.parse(fs.readFileSync(path.join(sceneDir, d, "meta.json"), "utf8")) }))
  : [];

const sceneCard = (m) => `
    <li class="card">
      <a class="card-link" href="scenes/${esc(m.dir)}/index.html">
        ${fs.existsSync(path.join(sceneDir, m.dir, "thumb.jpg"))
          ? `<img class="card-thumb" src="scenes/${esc(m.dir)}/thumb.jpg" alt="" loading="lazy">`
          : `<div class="card-thumb wf-img" data-label="미리보기 없음"></div>`}
        <p class="card-type">${esc(m.family)} · 난이도 ${esc(m.level)}</p>
        <h2 class="card-title">${esc(m.title)}</h2>
        <p class="card-for">${esc(m.desc)}</p>
      </a>
      <p class="card-meta">
        <span>${(m.gsap || []).map(esc).join(" · ")}</span>
        <span>${esc(m.good_for)}</span>
      </p>
    </li>`;

const card = (m) => `
    <li class="card">
      <a class="card-link" href="templates/${esc(m.dir)}/index.html">
        ${fs.existsSync(path.join(dir, m.dir, "thumb.jpg"))
          ? `<img class="card-thumb" src="templates/${esc(m.dir)}/thumb.jpg" alt="" loading="lazy">`
          : `<div class="card-thumb wf-img" data-label="미리보기 없음"></div>`}
        <p class="card-type">${esc(m.type)}</p>
        <h2 class="card-title">${esc(m.title)}</h2>
        <p class="card-for">${esc(m.good_for)}</p>
      </a>
      <ol class="card-sections">${(m.sections || []).map((s) => `<li>${esc(s)}</li>`).join("")}</ol>
      <p class="card-meta">
        <span>${(m.gsap || []).map(esc).join(" · ")}</span>
        <a href="${esc(m.source?.url)}" target="_blank" rel="noopener">원본 ${esc(m.source?.name)} ↗</a>
      </p>
    </li>`;

const html = `<!doctype html>
<html lang="ko">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>GSAP 와이어프레임 템플릿</title>
  <link rel="stylesheet" href="_shared/wire.css">
  <style>
    .top { padding: 72px clamp(20px, 4vw, 48px) 40px; display: grid; gap: 16px; border-bottom: 1px solid var(--wf-line); }
    .top h1 { font-size: clamp(36px, 6vw, 80px); letter-spacing: -0.03em; line-height: 1; }
    .top p { max-width: 60ch; color: var(--wf-sub); line-height: 1.6; }
    .grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 380px), 1fr)); gap: 1px; background: var(--wf-line); }
    .card { background: var(--wf-bg); padding: 20px; display: grid; gap: 10px; align-content: start; }
    .card-link { display: grid; gap: 8px; }
    .card-thumb { width: 100%; aspect-ratio: 16 / 10; object-fit: cover; object-position: top; border: 1px solid var(--wf-line); }
    .card-type { font: 500 11px/1 var(--wf-mono); color: var(--wf-accent); margin-top: 6px; }
    .card-title { font-size: 22px; letter-spacing: -0.02em; }
    .card-for { color: var(--wf-sub); font-size: 14px; line-height: 1.5; }
    .card-sections { counter-reset: s; display: grid; gap: 4px; font-size: 13px; color: var(--wf-sub); padding-top: 10px; border-top: 1px dashed var(--wf-line); }
    .card-sections li { counter-increment: s; }
    .card-sections li::before { content: counter(s, decimal-leading-zero) "  "; font-family: var(--wf-mono); color: var(--wf-ink); }
    .card-meta { display: flex; justify-content: space-between; gap: 12px; flex-wrap: wrap; font: 500 11px/1.4 var(--wf-mono); color: var(--wf-sub); }
    .card-meta a { text-decoration: underline; }
  </style>
</head>
<body>
  <header class="top">
    <h1>GSAP 와이어프레임 템플릿</h1>
    <p>잘 만든 사이트의 레이아웃과 움직임을 회색 초안으로 옮겨 둔 모음입니다. 폴더를 복사해 「여기에 …」 자리만 채우면 됩니다. 쓰는 법은 README.md 에 있습니다.</p>
  </header>
  <ul class="grid">${metas.map(card).join("")}
  </ul>
  ${scenes.length ? `<header class="top"><h1>대표 장면</h1><p>잘 만든 사이트 100곳을 분해해 여러 곳이 공통으로 쓰는 장면을 골라 한 장씩 다시 짰습니다. 페이지 안에 끼워 넣는 부품입니다. 색·서체·움직임은 --kf-* 변수라 kf 테마를 입힐 수 있습니다.</p></header>
  <ul class="grid">${scenes.map(sceneCard).join("")}
  </ul>` : ""}
</body>
</html>
`;

fs.writeFileSync(path.join(root, "index.html"), html);
console.log(`index.html — 템플릿 ${metas.length}개 · 장면 ${scenes.length}개`);
