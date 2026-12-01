#!/usr/bin/env node
// 시안을 원본 사이트 사진으로 보이려고 보관함의 first.jpg(1440×900)를 960 폭으로 줄여 library/catalog/orig/<slug>.jpg 에 둔다.
// 우리 사본 thumb 은 회색 자리·자리표시 글·움직임 메모뿐이라 사람이 그 곳의 느낌을 못 본다.
// 남의 사이트 화면이라 API 서버 로만 내주고 친구용 꾸러미(pack-library)에는 넣지 않는다.
//   node tools/library-orig-shots.cjs [--force]
const fs = require("fs");
const path = require("path");
const os = require("os");
const { execFileSync } = require("child_process");

const root = path.resolve(__dirname, "..");
const out = path.join(root, "library", "catalog", "orig");
// 맥북 정본은 _study/archive, 미니는 sites-sync 가 민 ~/rew-data/sites/archive 에 보관본이 있다
const archives = [path.join(root, "_study", "archive"), path.join(os.homedir(), "rew-data", "sites", "archive")];
const force = process.argv.includes("--force");
const sites = JSON.parse(fs.readFileSync(path.join(root, "library", "catalog", "sites.json"), "utf8"));

fs.mkdirSync(out, { recursive: true });
let made = 0, kept = 0;
const missing = [];
for (const { slug } of sites) {
  const src = archives.map((a) => path.join(a, slug, "first.jpg")).find((f) => fs.existsSync(f));
  if (!src) { missing.push(slug); continue; }
  const dest = path.join(out, `${slug}.jpg`);
  if (!force && fs.existsSync(dest) && fs.statSync(dest).mtimeMs >= fs.statSync(src).mtimeMs) { kept++; continue; }
  execFileSync("sips", ["-Z", "960", "-s", "format", "jpeg", "-s", "formatOptions", "72", src, "--out", dest], { stdio: "ignore" });
  made++;
}
console.log(`원본 첫 화면 ${made}장 새로 · ${kept}장 그대로 · 보관본 없음 ${missing.length}${missing.length ? ` (${missing.slice(0, 8).join(", ")}${missing.length > 8 ? " …" : ""})` : ""} → ${path.relative(root, out)}`);
