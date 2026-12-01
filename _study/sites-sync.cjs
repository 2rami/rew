#!/usr/bin/env node
// 분해 카드·접촉 인화·보관본을 `sites` 보관함 모양으로 묶어 보관함 자리(REW_SITES_DEST)로 민다.
// 보관함은 미니 한 곳에 두고, 다른 기기는 sites 명령이 ssh 로 꺼내 온다(서랍과 같은 길).
//   node _study/sites-sync.cjs [--dry]

const fs = require("fs");
const path = require("path");
const { execFileSync } = require("child_process");
if (!process.env.REW_SITES_DEST && !process.argv.includes("--dry")) { console.log("REW_SITES_DEST 가 없다 — 보관함 밀기 건너뜀(보관본은 _study/archive 에 그대로 있다)"); process.exit(0); }

const here = __dirname;
const root = path.resolve(here, "..");
const stage = path.join(require("os").tmpdir(), "sites-stage");
const queue = JSON.parse(fs.readFileSync(path.join(root, "teardowns/queue.json"), "utf8"));

// 학생이 다시 잰 폴더(<slug>-2, -3)가 있으면 가장 나중 것의 인화를 쓴다
const sheetDir = (slug) => {
  const all = fs.readdirSync(path.join(here, "teardown")).filter((d) => d === slug || new RegExp(`^${slug}-\\d+$`).test(d));
  const n = (d) => +(d.match(/-(\d+)$/)?.[1] ?? 1) || 1;
  return all.sort((a, b) => n(b) - n(a)).find((d) => fs.existsSync(path.join(here, "teardown", d, "sheet-1440.jpg")));
};

fs.rmSync(stage, { recursive: true, force: true });
for (const d of ["cards", "sheets", "archive"]) fs.mkdirSync(path.join(stage, d), { recursive: true });

const sites = queue.map((q) => {
  const cardFile = path.join(root, "teardowns/cards", `${q.slug}.json`);
  const card = fs.existsSync(cardFile) ? JSON.parse(fs.readFileSync(cardFile, "utf8")) : { slug: q.slug, url: q.url, status: "missing" };
  fs.writeFileSync(path.join(stage, "cards", `${q.slug}.json`), JSON.stringify(card, null, 1));
  const sd = sheetDir(q.slug);
  if (sd) {
    fs.mkdirSync(path.join(stage, "sheets", q.slug), { recursive: true });
    for (const f of ["sheet-1440.jpg", "sheet-390.jpg"]) {
      const from = path.join(here, "teardown", sd, f);
      if (fs.existsSync(from)) fs.copyFileSync(from, path.join(stage, "sheets", q.slug, f));
    }
  }
  const ad = path.join(here, "archive", q.slug);
  const archived = fs.existsSync(path.join(ad, "desktop.har.zip"));
  return { ...card, url: q.url, source: card.source ?? q.source, archived };
});

fs.writeFileSync(path.join(stage, "catalog.json"), JSON.stringify({ at: new Date().toISOString(), sites }));
fs.copyFileSync(path.join(root, "teardowns/SIGNATURES.md"), path.join(stage, "SIGNATURES.md"));
fs.copyFileSync(path.join(root, "teardowns/REPORT.md"), path.join(stage, "REPORT.md"));
console.log(`묶음: 사이트 ${sites.length} · 보관본 ${sites.filter((s) => s.archived).length} · 인화 ${fs.readdirSync(path.join(stage, "sheets")).length}`);

if (process.argv.includes("--dry")) process.exit(0);
// 미니에서 돌면 자기 자신으로 ssh 를 열 수 없으니 제자리에 둔다
const dest = process.env.REW_SITES_DEST.replace(/\/?$/, "/");
execFileSync("rsync", ["-a", `${stage}/`, dest], { stdio: "inherit" });
// 보관본은 크니 묶음에 복사하지 않고 원래 자리에서 바로 민다
execFileSync("rsync", ["-a", `${path.join(here, "archive")}/`, `${dest}archive/`], { stdio: "inherit" });
console.log(`→ ${dest}`);
