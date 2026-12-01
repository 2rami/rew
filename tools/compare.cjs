#!/usr/bin/env node
// 여러 페이지를 같은 스크롤 일정으로 돌려 나란히 비교한다 — 움직임 차이는 정지 화면으로는 안 보여서 영상까지 만든다.
//
//   node tools/compare.cjs --out _study/compare-kelvin \
//     --page "원본=https://kelvin.8b.com/" \
//     --page "와이어프레임=templates/kelvin/index.html" \
//     --page "베낀 것=_study/kelvin-clone/index.html" \
//     [--width 1440] [--duration 40] [--wait 3000] [--steps 8]
//
// 결과: <out>/video-<폭>.mp4 (나란히 스크롤 영상), <out>/stills-<폭>.jpg (같은 지점 스크린샷 격자)

const path = require("path");
const fs = require("fs");
const os = require("os");
const { execSync, execFileSync } = require("child_process");

const { chromium } = require(path.join(execSync("npm root -g").toString().trim(), "playwright"));

const argv = process.argv.slice(2);
const opt = (name, fallback) => {
  const i = argv.indexOf(`--${name}`);
  return i === -1 ? fallback : argv[i + 1];
};
const pages = argv
  .flatMap((a, i) => (a === "--page" ? [argv[i + 1]] : []))
  .map((p) => {
    const [label, ...rest] = p.split("=");
    const target = rest.join("=");
    return { label, url: /^https?:/.test(target) ? target : "file://" + path.resolve(target) };
  });
if (pages.length < 2) {
  console.error('사용: node tools/compare.cjs --out 폴더 --page "이름=주소|경로" --page … [--width 1440] [--duration 40] [--wait 3000] [--steps 8]');
  process.exit(1);
}

const out = path.resolve(opt("out", "/tmp/wf-compare"));
const W = Number(opt("width", "1440"));
const H = W <= 500 ? 844 : 900;
const duration = Number(opt("duration", "40"));
const firstWait = Number(opt("wait", "3000"));
const steps = Number(opt("steps", "8"));
const scale = W >= 1000 ? 0.5 : 1;
const VW = Math.round((W * scale) / 2) * 2;
const VH = Math.round((H * scale) / 2) * 2;
const TICK = 50;
const work = fs.mkdtempSync(path.join(os.tmpdir(), "wf-compare-"));
fs.mkdirSync(out, { recursive: true });

// Lenis 같은 부드러운 스크롤은 휠 누적값을 목표로 삼으므로, 현재 scrollY 와의 차이가 아니라
// 매 틱의 목표 증가분만 보내야 모든 페이지가 같은 곳에 도착한다.
async function scrollTo(page, from, to, chunk = 120) {
  let pos = from;
  while (Math.abs(to - pos) > 0.5) {
    const d = Math.sign(to - pos) * Math.min(chunk, Math.abs(to - pos));
    await page.mouse.wheel(0, d);
    pos += d;
    await page.waitForTimeout(16);
  }
  return pos;
}

async function record(browser, p, i) {
  const ctx = await browser.newContext({
    viewport: { width: W, height: H },
    recordVideo: { dir: path.join(work, `v${i}`), size: { width: VW, height: VH } },
  });
  const t0 = Date.now();
  const page = await ctx.newPage();
  await page.goto(p.url, { waitUntil: "load", timeout: 60000 });
  await page.waitForTimeout(firstWait);
  await page.mouse.move(W / 2, H / 2);

  const tStart = Date.now();
  const ticks = Math.round((duration * 1000) / TICK);
  let sent = 0;
  for (let k = 1; k <= ticks; k++) {
    const docH = await page.evaluate(() => document.documentElement.scrollHeight);
    const target = (k / ticks) * Math.max(0, docH - H);
    await page.mouse.wheel(0, target - sent);
    sent = target;
    await page.waitForTimeout(TICK);
  }
  await page.waitForTimeout(1500);
  const video = page.video();
  await ctx.close();
  return { file: await video.path(), offset: (tStart - t0) / 1000 };
}

async function stills(browser, p, i) {
  const page = await browser.newPage({ viewport: { width: W, height: H } });
  await page.goto(p.url, { waitUntil: "load", timeout: 60000 });
  await page.waitForTimeout(firstWait);
  await page.mouse.move(W / 2, H / 2);
  const docH = await page.evaluate(() => document.documentElement.scrollHeight);
  const files = [];
  let pos = 0;
  for (let k = 0; k <= steps; k++) {
    pos = await scrollTo(page, pos, (k / steps) * Math.max(0, docH - H));
    await page.waitForTimeout(1400);
    const f = path.join(work, `s${i}-${k}.jpg`);
    await page.screenshot({ path: f, type: "jpeg", quality: 70 });
    files.push(f);
  }
  await page.close();
  return files;
}

(async () => {
  const browser = await chromium.launch({ channel: process.env.PW_CHANNEL || undefined, args: ["--hide-scrollbars"] });
  const videos = [];
  const shots = [];
  for (const [i, p] of pages.entries()) {
    console.log(`녹화 ${p.label}`);
    videos.push(await record(browser, p, i));
    console.log(`정지 화면 ${p.label}`);
    shots.push(await stills(browser, p, i));
  }
  await browser.close();

  const labels = pages.map((p) => p.label);
  execFileSync("python3", ["-I", "-c", COMPOSE, JSON.stringify({ work, out, labels, shots, VW, W })], { stdio: "inherit" });

  const inputs = videos.flatMap((v, i) => ["-ss", v.offset.toFixed(2), "-i", v.file, "-loop", "1", "-i", path.join(work, `label-${i}.png`)]);
  const parts = videos.map((_, i) => `[${i * 2}:v]setpts=PTS-STARTPTS[v${i}];[${i * 2 + 1}:v][v${i}]vstack[c${i}]`);
  const stack = `${videos.map((_, i) => `[c${i}]`).join("")}hstack=inputs=${videos.length}[o]`;
  const mp4 = path.join(out, `video-${W}.mp4`);
  execFileSync("ffmpeg", [
    "-y", "-loglevel", "error", ...inputs,
    "-filter_complex", `${parts.join(";")};${stack}`,
    "-map", "[o]", "-t", String(duration + 1.5), "-r", "30",
    "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "23", mp4,
  ]);
  console.log(`영상 ${mp4}`);
  console.log(`정지 화면 ${path.join(out, `stills-${W}.jpg`)}`);
  fs.rmSync(work, { recursive: true, force: true });
})().catch((e) => {
  console.error(e);
  process.exit(1);
});

// -I 는 사용자 site-packages 도 끊는다 — pillow 를 --user 로만 깐 기계(맥미니 시스템 파이썬)를 위해 그 자리만 되살린다
const COMPOSE = String.raw`
import json, site, sys
sys.path.append(site.getusersitepackages())
from PIL import Image, ImageDraw, ImageFont
a = json.loads(sys.argv[1])
font = ImageFont.truetype("/System/Library/Fonts/AppleSDGothicNeo.ttc", 20)
for i, label in enumerate(a["labels"]):
    im = Image.new("RGB", (a["VW"], 36), (22, 22, 22))
    ImageDraw.Draw(im).text((12, 6), label, font=font, fill=(243, 243, 241))
    im.save(f'{a["work"]}/label-{i}.png')

cols = len(a["shots"]); rows = len(a["shots"][0])
cw = 560 if a["W"] >= 1000 else 300
first = Image.open(a["shots"][0][0]); ch = round(first.height * cw / first.width)
gap = 10; head = 44
sheet = Image.new("RGB", (cols * cw + (cols - 1) * gap, head + rows * (ch + gap)), (243, 243, 241))
d = ImageDraw.Draw(sheet)
for c, label in enumerate(a["labels"]):
    d.text((c * (cw + gap) + 4, 10), label, font=font, fill=(22, 22, 22))
    for r, f in enumerate(a["shots"][c]):
        sheet.paste(Image.open(f).convert("RGB").resize((cw, ch)), (c * (cw + gap), head + r * (ch + gap)))
sheet.save(f'{a["out"]}/stills-{a["W"]}.jpg', quality=72)
`;
