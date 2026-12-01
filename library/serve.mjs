#!/usr/bin/env node
// 라이브러리를 HTTP 로 내준다 — 에이전트가 꾸러미를 받지 않고 고르기·코드·그림·고르기판을 주소로 가져다 쓴다. 길은 pick.mjs 명령과 1:1 이다.
//   PORT=8195 node library/serve.mjs      (꾸러미 뿌리 = 이 파일의 한 단계 위: library/·_shared/·zips/)
// 사설망·VPN·루프백에서 온 요청만 받는다. 남의 사이트를 다시 짠 코드라 바깥에 그대로 열지 않는다.
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { run } from "./pick.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const PORT = Number(process.env.PORT || 8195);
const TYPES = { ".html": "text/html", ".css": "text/css", ".js": "text/javascript", ".mjs": "text/javascript", ".json": "application/json", ".md": "text/markdown",
  ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png", ".webp": "image/webp", ".svg": "image/svg+xml", ".gif": "image/gif",
  ".woff2": "font/woff2", ".woff": "font/woff", ".ttf": "font/ttf", ".zip": "application/zip", ".txt": "text/plain" };
const FLAGS = new Set(["light", "dark", "home", "any-mode", "any-mood"]);

const privateAddr = (a = "") => {
  const ip = a.replace(/^::ffff:/, "");
  if (ip === "::1" || ip.startsWith("127.") || ip.startsWith("10.") || ip.startsWith("192.168.")) return true;
  const [x, y] = ip.split(".").map(Number);
  return (x === 172 && y >= 16 && y <= 31) || (x === 100 && y >= 64 && y <= 127);
};

// ?k=회사&n=5&light=1 → -k 회사 -n 5 --light — CLI 와 같은 인자로 바꿔 pick.mjs 에 넘긴다
function toArgs(params, skip = []) {
  const args = [];
  for (const [k, v] of params) {
    if (skip.includes(k)) continue;
    if (FLAGS.has(k)) { if (v !== "0") args.push(`--${k}`); continue; }
    args.push(k.length === 1 ? `-${k}` : `--${k}`, v);
  }
  return args;
}

function send(res, code, body, type = "text/plain") {
  res.writeHead(code, { "content-type": `${type}; charset=utf-8`, "access-control-allow-origin": "*" });
  res.end(body);
}

function file(res, rel) {
  const abs = path.resolve(ROOT, rel);
  if (!abs.startsWith(ROOT + path.sep) || !fs.existsSync(abs) || fs.statSync(abs).isDirectory()) return send(res, 404, "없는 파일\n");
  // 학생이 고친 곳이 게이트를 넘을 때마다 바로 올라온다 — 한 시간 캐시면 브라우저가 옛 css·js 를 계속 쥐었다
  res.writeHead(200, { "content-type": TYPES[path.extname(abs).toLowerCase()] || "application/octet-stream", "access-control-allow-origin": "*", "cache-control": "no-cache", "last-modified": fs.statSync(abs).mtime.toUTCString() });
  fs.createReadStream(abs).pipe(res);
}

const HELP = (base) => `사이트 라이브러리 API — ${base}
규칙 정본: ${base}/USE.md (짓기 전에 처음부터 끝까지 읽는다)
사람이 보는 목록: ${base}/browse (원본 사진·원본 링크, 종류·무드로 거르기)
스킬로 걸기: curl -fsSL ${base}/install.sh | sh

GET /sites?k=종류&m=무드&q=말&light=1               사이트 목록(뼈대·테마 고르기) — 무드는 박자·곡선·스크롤, 예 m=느림·날카로움
GET /list/<역할>?k=&q=&n=12&seed=&home=1             역할의 섹션 후보
GET /set?base=slug&q=말&roles=소개,문의&alt=2&seed=N  한 장 분량 — 뼈대 + 역할마다 다른 사이트의 섹션
GET /pages?t=detail&k=종류&q=말                       하위 페이지(소개·목록·상세·채용 …) — 용도 한 줄과 그림
GET /show/<slug>/<slot>?page=index.html              섹션 HTML·크기 단위·같이 볼 css·js 줄
GET /fx?t=hover&p=카드&q=말&s=slug  ·  /fx/<이름>         움직임 부품(손 반응·스크롤 연출) — 파일은 /files/library/_fx/<이름>/…
GET /files/library/catalog/orig/<slug>.jpg           원본 첫 화면 사진 — 시안은 이 사진과 /sites 의 「원본」 주소로 채팅에 보인다
GET /files/library/<slug>/<파일>  ·  /files/_shared/<파일>   코드·그림 한 장씩
GET /zip/<slug>.zip  ·  /zip/_shared.zip              사이트 한 벌·공용 파일 통째로
GET /catalog/sites.json · /catalog/sections.json · /CATALOG.md
`;

http.createServer((req, res) => {
  if (!privateAddr(req.socket.remoteAddress)) return send(res, 403, "사내망에서만 쓴다\n");
  const u = new URL(req.url, "http://x");
  const base = `http://${req.headers.host}`;
  const parts = u.pathname.split("/").filter(Boolean).map(decodeURIComponent);
  try {
    if (!parts.length || parts[0] === "help") return send(res, 200, HELP(base) + "\n" + run([]));
    if (parts[0] === "USE.md") return file(res, "library/USE.md");
    // 사내 사람용 한 줄 설치 — 꾸러미를 받지 않고 이 서버를 가리키는 스킬 한 장만 건다
    if (parts[0] === "install.sh") {
      const skill = fs.readFileSync(path.join(ROOT, "library/skill/SKILL-api.md"), "utf8").replaceAll("{{API}}", base);
      return send(res, 200, `#!/bin/sh
# 사이트 라이브러리(API 서버 ${base})를 클로드 코드·코덱스 스킬로 건다. 다시 치면 새 판으로 바뀐다.
set -eu
done_any=
for home in "$HOME/.claude" "$HOME/.codex"; do
  [ -d "$home" ] || continue
  mkdir -p "$home/skills/site-library"
  cat > "$home/skills/site-library/SKILL.md" <<'SKILL_EOF'
${skill}SKILL_EOF
  echo "설치: $home/skills/site-library"
  done_any=1
done
[ -n "$done_any" ] || echo "~/.claude 도 ~/.codex 도 없다 — 다른 에이전트는 프로젝트 AGENTS.md 에 한 줄: 사이트를 만들 땐 ${base}/USE.md 를 읽고 따른다"
echo "끝 — 아무 폴더에서 에이전트에게 「○○ 홈페이지 만들어줘」"
`);
    }
    // 사람이 브라우저로 훑어보는 판 — 원본 사진·원본 링크·종류·무드로 거른다
    if (parts[0] === "browse") return file(res, "library/browse.html");
    if (parts[0] === "CATALOG.md") return file(res, "library/catalog/CATALOG.md");
    if (parts[0] === "catalog") return file(res, path.join("library/catalog", parts.slice(1).join("/")));
    if (parts[0] === "files") return file(res, parts.slice(1).join("/"));
    if (parts[0] === "zip") return file(res, path.join("zips", parts[1] || ""));
    if (parts[0] === "sites") return send(res, 200, run(["sites", ...toArgs(u.searchParams)]));
    if (parts[0] === "pages") return send(res, 200, run(["pages", ...toArgs(u.searchParams)]));
    if (parts[0] === "fx") return send(res, 200, run(["fx", ...(parts[1] ? [parts[1]] : []), ...toArgs(u.searchParams)]));
    if (parts[0] === "list") return send(res, 200, run(["list", parts[1] || "", ...toArgs(u.searchParams)]));
    if (parts[0] === "set") return send(res, 200, run(["set", ...toArgs(u.searchParams)]));
    if (parts[0] === "show") return send(res, 200, run(["show", parts[1] || "", parts[2] || "", u.searchParams.get("page") || ""].filter(Boolean)));
    // 옛 스킬을 깐 에이전트가 아직 판 주소를 만든다 — 404 대신 새 길을 알려 준다
    if (parts[0] === "board") return send(res, 410, `고르기판은 없앴다. 시안은 원본 사진(${base}/files/library/catalog/orig/<slug>.jpg)과 원본 주소(${base}/sites?q=<slug> 의 「원본」 줄)로 채팅에 보인다 — ${base}/USE.md 「묻지 않고 짓는다」\n`);
    send(res, 404, HELP(base));
  } catch (e) {
    send(res, 500, `${e.message}\n`);
  }
}).listen(PORT, () => console.log(`site-library api :${PORT} — ${ROOT}`));
