#!/usr/bin/env node
// 라이브러리를 다른 사람·다른 에이전트가 받아 쓰는 꾸러미 zip 으로 묶는다. 목록부터 다시 굽는다.
//   node tools/pack-library.cjs <out.zip>

const fs = require("fs");
const os = require("os");
const path = require("path");
const { execFileSync } = require("child_process");

const root = path.resolve(__dirname, "..");
const out = path.resolve(process.argv[2] || "site-library.zip");
execFileSync("node", [path.join(__dirname, "library-catalog.cjs")], { stdio: "inherit" });

const stage = fs.mkdtempSync(path.join(os.tmpdir(), "site-library-pack-"));
const dest = path.join(stage, "site-library");
const skip = (src) => path.basename(src) === ".DS_Store" || src === path.join(root, "library", "README.md") || src === path.join(root, "library", "catalog", "orig");
// library/README.md 는 라이브러리를 짓는 학생용 규칙이라 받는 쪽에는 USE.md 만 간다
// catalog/orig 는 남의 사이트 첫 화면 사진이라 API 서버 로만 내주고 바깥 꾸러미에는 넣지 않는다
fs.cpSync(path.join(root, "library"), path.join(dest, "library"), { recursive: true, filter: (src) => !skip(src) });
fs.cpSync(path.join(root, "_shared"), path.join(dest, "_shared"), { recursive: true, filter: (src) => !skip(src) });

const sites = JSON.parse(fs.readFileSync(path.join(root, "library/catalog/sites.json"), "utf8")).length;
fs.writeFileSync(path.join(dest, "AGENTS.md"), `# 사이트 라이브러리

웹사이트·랜딩·홈페이지를 만들 때는 \`library/USE.md\` 를 처음부터 끝까지 읽고 따른다. 고르기 도구는 \`node library/pick.mjs\` 다.
`);
fs.writeFileSync(path.join(dest, "CLAUDE.md"), "@AGENTS.md\n");
fs.writeFileSync(path.join(dest, "README.md"), `# 사이트 라이브러리

잘 만든 사이트 ${sites}곳(GSAP Showcase·Web Design Clip 에서 고름)을 하위 페이지까지 다시 짠 코드 모음이다. 레이아웃·스크롤 움직임·호버는 원본과 같고,
글은 「여기에 …」, 사진은 무슨 사진이 들어갈지 적힌 회색 자리다. AI 에이전트가 사이트를 만들 때 여기서 장마다 다른 사이트의 섹션을 골라
한 테마·한 문법으로 다시 지어 잇는다(섹션 조립). 한 곳을 통째로 복사해 쓸 수도 있다.

## 설치

1. 원하는 곳에 푼다(예: \`~/site-library\`).
2. \`sh ~/site-library/library/install.sh\` — 클로드 코드(\`~/.claude\`)·코덱스(\`~/.codex\`)에 \`site-library\` 스킬이 걸린다. 폴더를 옮기면 다시 실행한다.
3. 그 밖의 에이전트(Cursor 등)는 일할 프로젝트의 \`AGENTS.md\` 에 한 줄 넣는다: 「사이트를 만들 땐 <푼 곳>/library/USE.md 를 읽고 따른다」.

## 쓰기

아무 프로젝트 폴더에서 에이전트에게 「○○ 카페 홈페이지 만들어줘」처럼 말하면 된다. 「저 사이트처럼」이라고 하면 그 한 곳을 통째로 쓴다.

- 썸네일 목록: https://gsap-study-drqp.debimarlene.com/kit.html#library (파일로는 \`library/catalog/CATALOG.md\`)
- 견본: \`library/_examples/assembly-0\`·\`assembly-1\` 의 \`index.html\` 을 더블클릭 — 무작위로 뽑은 섹션 여섯 개를 다시 지어 이은 판
- 사이트 하나: \`library/<slug>/index.html\` 더블클릭

## 들어 있는 것

\`\`\`
library/USE.md          에이전트가 따르는 규칙(섹션 조립·한 벌 복사)
library/pick.mjs        사이트·섹션 거르고 뽑기(node 만 있으면 돈다)
library/catalog/        사이트·섹션 목록
library/<slug>/         사이트 한 벌(페이지 html·theme.css·shared·meta.json·thumb.jpg)
library/_vendor/        lenis·three 같은 라이브러리
library/_examples/      조립 견본
_shared/                공용 css·GSAP
\`\`\`
`);

fs.rmSync(out, { force: true });
execFileSync("zip", ["-qr", out, "site-library"], { cwd: stage });
fs.rmSync(stage, { recursive: true, force: true });
console.log(`${out} — ${(fs.statSync(out).size / 1e6).toFixed(1)}MB`);
