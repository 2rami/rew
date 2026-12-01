# 사이트 라이브러리 — 분해한 사이트를 사이트 한 벌 템플릿으로 다시 짜 둔 것

`teardowns/` 의 사이트를 하나씩 「같은 레이아웃·움직임·리듬·색 톤, 내용은 우리 자리표시」로 다시 짜 둔다.
첫 페이지만이 아니라 하위 페이지(소개·목록·상세·룩북·채용 …)까지 같은 메뉴·푸터·스타일로 묶은 **사이트 한 벌**이다.
꺼내 쓸 때 가장 오래 걸리는 「다시 짜기」를 미리 해 두는 것이다. 템플릿(`templates/`)이 회색 초안이라면 여기는 원본의 톤까지 살린 판이다.

## 꺼내 쓰는 법

정본은 [USE.md](USE.md) — 섹션 조립(장마다 다른 사이트의 섹션을 한 문법으로 다시 지어 잇기)이 기본이고, 한 벌 복사도 거기 있다.
고르기 도구는 `node library/pick.mjs`, 목록은 `catalog/`(`node tools/library-catalog.cjs` 로 굽는다), 받는 쪽 꾸러미는 `node tools/pack-library.cjs <out.zip>`.

## 짜는 규칙 (학생용)

### 한 곳 잡기
- 대상은 `teardowns/queue.json` 순서대로, 카드(`teardowns/cards/<slug>.json`)의 `status` 가 `ok` 인 곳.
- `mkdir library/<slug>` 가 성공하면 내 것이다. 이미 있으면 남이 잡은 것이니 다음으로. (mkdir 은 동시에 둘이 쳐도 하나만 성공한다)
- 보관본에 `pages.json` 이 아직 없으면(`ls _study/archive/<slug>/pages.json`) 하위 페이지를 녹화하는 중이니 건너뛰고 다음으로. `pages: []` 면 한 페이지짜리 사이트다.
- 한 사람이 두 곳까지 한다(사이트 한 벌이라 한 곳이 크다). 두 곳을 끝내거나 컨텍스트가 60% 를 넘으면 멈추고 보고한다.

### 재료
- 카드: `rew show <slug>` — 레이아웃 7축·움직임 목록·곡선·길이·서체·대표 장면, 그리고 **녹화된 하위 페이지 목록**.
- 첫 페이지 인화: `_study/teardown/<slug>*/sheet-1440.jpg`·`sheet-390.jpg`. 하위 페이지 인화: 보관본의 `pages/<n>.jpg`(rew show 가 경로를 준다).
- 원본 코드: `rew pull <slug> --dir /tmp/lib-src` → `INDEX.md` 부터. 첫 페이지와 하위 페이지 응답이 다 풀린다.
- 실제 화면: 원본 주소를 `node tools/shot.cjs <url> --out /tmp/lib-<slug>-orig-1 --steps 12` 로. 사이트가 닫혔으면 `rew replay <slug>` 로 보관본을 띄운다.

### 무엇을 짓나 — 사이트 한 벌
- `index.html` 에 첫 페이지, 하위 페이지는 `about.html`·`list.html`·`detail.html`·`lookbook.html`·`recruit.html` 처럼 **종류 이름**으로(pages.json 의 type).
  보관본에 녹화된 하위 페이지는 전부 짓는다. 같은 꼴의 목록·상세는 하나씩만.
- 메뉴·푸터·로딩 화면·페이지 넘김·장바구니나 메뉴 서랍처럼 **여러 페이지에 걸친 것**은 `shared.css`·`shared.js` 하나로 묶어 모든 페이지가 쓴다.
- 페이지 사이를 오갈 때의 넘김(바르바 같은 전환·로더)도 원본대로. 메뉴 링크는 우리 페이지끼리 이어지게.

### 짓는 법
- **원본의 글·사진·로고·영상·서체 파일·코드는 쓰지 않는다.** 구조·비율·간격·색 값·움직임 수치만 옮겨 새로 짠다. 보관본의 그림 파일을 복사하지 않는다.
- `<head>` 순서: `../../_shared/wire.css` → `../../_shared/kf-defaults.css` → `theme.css` → `shared.css` → 그 페이지 css. 스크립트는 `../../_shared/vendor/gsap/*.min.js` 를 일반 `<script src>` 로, 마지막에 `../../_shared/wire.js`.
  Lenis·three 같은 다른 라이브러리가 필요하면 `library/_vendor/<이름>@<판>/` 에 npm 판을 넣는다 — 이미 있으면 그대로 쓴다.
- **원본이 쓰는 오픈소스 라이브러리는 근사하지 않고 같은 것을 쓴다** — 페이지 넘김(barba·swup·taxi)·슬라이더(swiper·splide·flickity·keen)·부드러운 스크롤(lenis·locomotive)·Lottie(lottie-web)·WebGL(three·ogl·pixi·curtains) 같은 것.
  일반 이동이나 손으로 짠 흉내로 바꾸면 손맛(관성·끌기·전환 순서)이 달라진다. 같은 판을 `library/_vendor/<이름>@<판>/` 에 npm 판으로 넣고 그 패키지의 LICENSE 를 같이 둔다.
  MIT·BSD·Apache·ISC·Unlicense 만 — 유료 라이선스이거나 그 사이트만의 코드(번들 안의 사이트 스크립트)는 쓰지 않고 같은 동작을 새로 짠다.
- **옷(색·서체)은 `theme.css` 한 곳에만 값으로 둔다.** 꺼내 쓰는 쪽은 레이아웃·움직임만 가져가고 옷은 자기 것(브랜드·`drawer theme`)으로 갈아입힌다.
  다른 css·html·js 에 색 값·글꼴 이름이 하나라도 박혀 있으면 갈아입혀도 원본 색이 남고, 쓰는 쪽이 그걸 찾다가 섹션째 덜어 낸다.
  - `theme.css` 는 통째로 바꿔 끼우는 옷 파일이다 — 표준 `--kf-*`(drawer theme 이 굽는 것과 `_shared/kf-defaults.css` 의 것)와 글꼴 불러오기만 둔다.
    원본의 톤을 그 값으로 적는다(바탕·면·선·글자·강조색, 서체, 모서리). 서체는 원본이 무료 서체면 같은 것, 유료면 가장 가까운 무료 서체. 모드별 블록(`[data-theme=dark]`)도 여기.
  - 표준으로 모자란 색은 `shared.css` 의 `:root` 에 전용 변수(`--site-*`)로 두고 값은 `--kf-*` 에서 만든다 — `color-mix(in oklab, var(--kf-accent) 40%, var(--kf-bg))`, 원본 값을 정확히 내야 하면 `oklch(from var(--kf-accent) calc(l * .8) c calc(h + 40))`. 그래야 옷을 갈면 같이 바뀌고, theme.css 를 바꿔 끼워도 사라지지 않는다.
  - 원본의 어두운 띠·필름 무대처럼 바탕과 반대로 칠한 면은 `--kf-contrast-bg`·`--kf-contrast-ink`(바탕과 반대인 무대 — 옷이 어두우면 밝은 판이 된다)로.
  - 장식 글꼴(손글씨·블랙레터)은 `theme.css` 에 `--kf-font-<쓰임>`(`--kf-font-hand`)으로 두고, 쓰는 곳은 `var(--kf-font-hand, var(--kf-font-display))` — 그 자리가 없는 옷으로 갈면 제목 글꼴로 떨어진다.
  - 캔버스·SVG 를 JS 로 칠하면 `getComputedStyle(document.documentElement).getPropertyValue("--kf-accent")` 로 변수를 읽는다. 그림자의 검정 반투명은 걸지 않는다.
  - 색 고르기 무지개·지도 범례처럼 색 자체가 내용인 줄은 그 줄에 `/* 옷 아님: 이유 */` 를 단다.
  - 끝내기 전에 `node tools/library-lint.cjs <slug>` 가 색 0·글꼴 0·옷 밖 변수 0 이어야 한다. 밝은 옷·어두운 옷(`drawer theme` 하나씩)으로 theme.css 를 바꿔 끼워 찍어 원본 색이 남은 곳이 없는지도 본다.
- 글은 한국어 자리표시(「여기에 제목」·「여기에 본문을 두 줄 넣습니다.」·「메뉴 1」·숫자 00)를 원본과 비슷한 글자 수·줄 수로.
  **단, 원본이 라틴 글자를 제목 서체로 쓴 자리 — 워드마크·로고 글자·큰 제목·장 이름(About·Works·FAQ)·메뉴·이름 줄 — 는 영문 자리표시**(`Studio Name`·`Selected Work`·`A big headline set across two lines`·`Client Name 01`)를 원본과 비슷한 글자 수로 둔다.
  한글을 넣으면 라틴 전용 제목 서체에 한글 글자가 없어 짝 한글 서체로 떨어지고, 원본의 획 대비·폭·기울임이 사라져 사본이 원본보다 밋밋해 보인다 — 짝 서체를 붙여 둔 곳도 그랬다. 무엇을 넣을 자리인지는 `data-label="브랜드 영문 이름"` 으로 적는다.
  원본이 한자·가나 제목이었던 자리와 본문·설명 문장은 한국어 그대로 두고, 제목 서체에 결이 맞는 한글 서체(명조↔세리프, 고딕↔산세리프, 굵기 맞춤)를 짝으로 불러온다.
- **사진 자리 라벨에 「무슨 사진인지」를 적는다** — `data-label="인물 착용 컷 · 파란 조명 · 가로 16:9"` 처럼 피사체·빛·구도를. 비율만 맞춘 회색 상자는
  꺼내 쓰는 쪽이 엉뚱한 사진(예: 착용 컷 자리에 상품 누끼)을 넣게 만든다 — 실제로 그래서 랜딩을 다시 짠 적이 있다.
- 원본이 그림으로 말하는 자리(일러스트·캐릭터·도형 그래픽·아이콘·패턴·배경 무늬)는 같은 자리·크기·느낌으로 SVG·캔버스로 새로 그린다 —
  `_study/zoccon-clone` 이 견본이다. 사진만 자리표시로 둔다.
- 섹션 최상위 요소마다 `data-slot="hero"`·`data-slot="card-list"`·`data-slot="boundary-marquee"` 처럼 자리 이름을 단다(카드의 장면 이름과 맞추면 좋다).
- 원본의 주요 움직임(로더·핀·scrub·글자 쪼개기·마키·커서·전환·마우스 따라오기)은 빠짐없이 같은 수치로. 반복 섹션은 하나로 줄여도 되지만 섹션 종류는 다 살린다.
- **WebGL·셰이더·3D 는 우리 셰이더·우리 도형으로 다시 짜서 같은 효과를 낸다** — 사진 왜곡·물결·입자·곡면 휘어짐·조명·카메라 움직임까지. CSS 3D 평면이나 정지 그림으로 대신하지 않는다.
  원본 셰이더 코드·모델 파일은 복사하지 않는다 — 원본을 재 보고(motion-probe·프레임 비교) 같은 수치가 나오게 새로 쓴다. 3D 모델 자리는 같은 크기·같은 실루엣 비율의 우리 기본 도형으로.
- **영상·Lottie 는 같은 자리·같은 크기·같은 재생 동작으로** — 자동 재생·반복·스크롤 연동·호버 재생을 원본대로 걸고, 내용만 우리 것(영상은 같은 비율·길이의 자리표시 영상, Lottie 는 같은 타이밍의 우리 SVG·Lottie 애니메이션)으로 둔다. 원본 영상·JSON 파일은 복사하지 않는다.
- 한 곳에 180분을 넘기지 않는다 — 못 한 것은 meta 의 gaps 에 이유와 함께 적는다. 「시간이 없어서」는 이유가 아니라 다음 사람이 이어 할 일로 적는다.
- 움직임은 `gsap.matchMedia()` 로 감싸고 `prefers-reduced-motion: reduce` 면 최종 상태. 390·834·1440 에서 가로 넘침 0, 콘솔 오류 0.

### 움직임 부품 뽑기 — 다음 사람이 그대로 꺼내 쓰게
- 이 사이트의 대표 움직임(손 반응·스크롤 연출·로더·페이지 넘김·커서)은 사이트 한 벌 안에 짓는 것과 별도로 `library/_fx/<이름>/` 부품으로도 뽑는다 — 형식·붙이는 약속은 `_fx/README.md`.
  섹션을 섞어 짓는 쪽은 사이트 코드에서 수치를 손으로 옮기지 않고 부품을 붙인다. 부품이 없으면 그 움직임은 섞을 때 사라지거나 근사가 된다.
- 이미 같은 일을 하는 부품이 있으면 새로 만들지 않고 그 부품의 `fx.json` 출처 목록에 이 사이트를 더한다. 곡선·길이만 다르면 옵션으로 받게 고친다(옵션 규칙은 `_fx/README.md`).
- `meta.json` 의 `fx` 에 이 사이트가 쓰는 부품 이름을 적는다. 끝내기 전에 `node tools/library-lint.cjs --fx` 0, `node tools/library-fx-check.cjs <새로 만들거나 고친 부품…>` 0.

### 확인 — 첫 페이지만 보고 끝내지 않는다
- **페이지마다** `node tools/shot.cjs library/<slug>/<page>.html --out /tmp/lib-<slug>-<page>-1 --steps 12` 로 찍어 원본 같은 페이지와 **맨 아래 푸터까지** 나란히 직접 본다.
- **호버·클릭도 페이지마다 원본과 대조한다** — 스크롤 캡처엔 안 잡힌다:
  `node tools/interact.cjs <원본 주소> --out /tmp/lib-<slug>-<page>-int-orig-1` 와 `node tools/interact.cjs library/<slug>/<page>.html --out /tmp/lib-<slug>-<page>-int-mine-1`
  (폰은 `--width 390` 으로 한 번 더 — 햄버거 메뉴·접이식 푸터가 여기서 나온다). `interact-<폭>.jpg` 를 둘 다 Read 해서
  ① 마우스 위치별 첫 화면(마우스 따라오기·시차·커스텀 커서) ② 호버 전→후(버튼 색·밑줄·드롭다운·카드 확대) ③ 클릭 뒤(메뉴·서랍·장바구니·탭·아코디언·모달)를
  원본에 있는 것은 사본에도 같은 모양·같은 수치로 있게 만든다. 원본 CSS 의 `:hover` 규칙과 transition 값은 `rew pull` 원본에서 grep 한다.
- **움직임과 화면 모양은 수치로 맞춘다 — 폰 390 · 태블릿 834 · 데스크톱 1440 세 폭 모두.** 그림이 같아도 곡선·길이·지연이 다를 수 있다.
  `node tools/motion-probe.cjs --site <slug>` 한 줄이 meta.json pages 마다 세 폭으로 원본·사본을 `--full` 로 잰다(잴 때마다 브라우저 자리를 따로 잡으니 browser-slot 으로 감싸지 않는다. 이미 --full 로 잰 원본은 건너뛴다).
  `--full` 이 재는 것: 로더 · 호버(데스크톱) · 클릭·탭 · 페이지 넘김 · 페이지 전체 스크롤 연출(scrub·pin·캔버스) · 휠 굴림 세기(부드러운 스크롤이 얼마나·얼마 동안 따라오나, 데스크톱) · 드래그(끌어 넘기는 판 — 사본 판은 `cursor: grab` 이나 `data-drag` 로 잡힌다) · 화면 모양(문서 높이·가로 넘침·머리줄 높이).
  고친 뒤 사본만 다시: `--site <slug> --mine-only [--pages about] [--widths 390]`. 한 페이지만 손으로 잴 때는 `sh tools/browser-slot.sh node tools/motion-probe.cjs <원본 주소|library/<slug>/<page>.html> --to <slug>/<page> --width <폭> --full`
  (넘김 링크는 `--nav <css>`, 굵기 호버·자석은 `--cursor <css>`, 넘김이 흔들리면 `--repeat 3` — 처음 잴 때 붙인 것은 --site 가 다음에도 그대로 붙인다).
  `node tools/motion-probe.cjs --compare <slug>/<page> --width <폭>` 로 곡선을 겹친 compare.jpg 를 보고 고친 뒤, `node tools/motion-probe.cjs --gate <slug> --full` 이 0 이어야 끝이다(짓기 줄도 done 뒤에 이걸 돌린다 — 세 폭 × 페이지마다 --full 결과가 없으면 그것도 걸린다).
  사본이 고칠 수 없는 내용 탓 차이(한글 자리표시라 글자 폭이 안 줄어든다, 원본이 열 때마다 무작위 등)만 `_study/probe/<slug>/<page>-<폭>/accept.json` 에 `[{ "match": "걸린 줄 토막", "why": "재서 확인한 이유" }]` 로 받아들인다 — 귀찮은 차이를 넣는 자리가 아니다. 원본이 그 폭에서 안 열려 잴 수 없는 칸은 `_study/probe/<slug>/accept.json` 에.
- **커서가 움직이는 동안의 그림 반응도 잰다** — interact 는 커서를 멈춰 놓고 찍고 motion-probe 는 DOM 값만 읽어, 캔버스·WebGL 이 커서에 끌리고 일렁였다가 1초 안에 가라앉는 반응은 둘 다 못 본다.
  `python3 _study/cursor-scan.py <slug>` 로 원본 번들에서 셰이더 마우스 uniform·커서 리스너 자리를 찾아 수치를 읽고, 페이지마다
  `node tools/cursor-sweep.cjs <원본 주소> --to <slug>/<page>` 와 `node tools/cursor-sweep.cjs library/<slug>/<page>.html --to <slug>/<page>`(입장 문은 `--click`, 아래 장은 `--scroll`, 쓸 높이는 `--lines`) →
  `node tools/cursor-sweep.cjs --compare <slug>/<page>` 의 compare.jpg(빨간 칸 = 커서 탓 반응)를 보고 맞춘 뒤 `node tools/cursor-sweep.cjs --gate <slug>` 가 0 이어야 끝이다.
  셰이더는 세계를 세울 때 미리 컴파일한다 — 첫 커서 움직임에 처음 컴파일하면 화면이 0.5초 멎는다.
- 손으로 움직여 본다: 마우스를 화면 끝에서 끝으로(마우스 따라오는 움직임이 과하지 않은지), 페이지 넘김.
  사람 눈으로만 보이는 버그(값이 쌓여 화면이 크게 휘청이는 것 등)는 스크린샷에 안 잡힌다 — 가능하면 kc new_window 로 원본과 번갈아 실제로 움직여 보고 닫는다.
- 출력 폴더는 지우지 말고 새 이름(-2). `node tools/shot.cjs library/<slug>/index.html --thumb library/<slug>/thumb.jpg` (로더가 길면 `--wait`).
- 맥미니에서는 `PW_CHANNEL=chrome` 을 붙인다(Playwright 전용 헤드리스가 없어 설치된 크롬을 쓴다).
- `meta.json`:

```json
{
  "slug": "digitalgrid-com",
  "url": "https://www.digitalgrid.com/",
  "title": "띠가 그려지는 회사 소개",
  "kind": "회사",
  "good_for": "회사 홈페이지·사업 소개",
  "pages": [
    { "file": "index.html", "type": "home", "use": "회사 첫 페이지 — 띠가 그려지는 첫 화면, 사업 셋, 소식, 문의로 이어짐" },
    { "file": "about.html", "type": "about", "use": "회사 소개 — 대표 인사·연혁 눈금·조직도, 회사 홈의 「회사 소개」 메뉴 자리", "from": "https://www.digitalgrid.com/about-us" }
  ],
  "slots": ["hero", "service-list", "boundary-wave", "news-list", "footer"],
  "libs": ["gsap", "ScrollTrigger", "lenis"],
  "fidelity": "높음 | 중간 | 낮음",
  "gaps": ["원본과 다르게 한 것·못 한 것"],
  "minutes": 90
}
```

- `pages` 의 `type` 은 정해진 말만 쓴다: `home`(첫 페이지)·`about`(소개)·`service`(서비스·사업)·`product`(상품·제품 목록)·`works`(작업·사례 목록)·`detail`(작업·사례·상품 한 건)·`news`(소식 목록)·`article`(소식·글 한 건)·`recruit`(채용)·`contact`(문의)·`lookbook`(룩북)·`page`(그 밖).
  녹화할 때 붙은 종류가 틀렸으면(사례 상세가 `about` 으로 잡히는 일이 있다) 페이지를 보고 고친다. `use` 에는 그 페이지가 **무엇을 보여 주고 어디에 쓰는지** 한 줄을 쓴다 — 꺼내 쓰는 쪽이 「상세 페이지가 필요해」에서 이 줄로 고른다.
- 커밋하지 않는다(오케스트레이터가 검수 뒤 한다). `_shared/`·`tools/`·`templates/`·`scenes/`·다른 학생의 `library/<slug>/` 는 건드리지 않는다.
