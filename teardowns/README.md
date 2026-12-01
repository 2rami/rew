# 분해 카드 — 잘 만든 사이트 100곳에서 공통점과 대표 장면 찾기

사이트 하나를 클론하지 않고 「사실」만 재서 카드 한 장으로 남긴다. 100장을 모아 레이아웃 축의 빈도, 자주 쓰는 움직임 값,
사이트마다 하나씩 있는 대표 장면을 뽑아 web-design 스킬(레이아웃 표·테마·서랍)에 넣는다.

- 대상 목록: `queue.json` (slug·url·source·hint·batch)
- 카드: `cards/<slug>.json` — 사이트마다 한 장
- 자동 측정·접촉 인화: `node tools/teardown.cjs <url> --out _study/teardown/<slug>` → `measure.json`, `sheet-1440.jpg`, `sheet-390.jpg`
  (`_study/` 는 깃에 안 올라간다 — 남의 화면 스크린샷이라서)
- 모아 보기: `node tools/aggregate.cjs` → `REPORT.md`, `stats.json`

## 카드 한 장 쓰는 법

1. `tools/teardown.cjs` 를 돌린다. 로더가 길면 `--wait 8000`. 실패하면 한 번 더, 그래도 안 되면 카드에 `"status": "unreachable"` 과 까닭만 적고 넘어간다.
2. `sheet-1440.jpg`·`sheet-390.jpg` 를 직접 보고 레이아웃 축을 고른다. 판단이 안 서는 장면은 `--steps 20` 으로 더 촘촘히 찍거나,
   움직임을 눈으로 봐야 하면 kc(카사크롬) `new_window` 로 자기 창을 열어 보고 닫는다.
3. `measure.json` 에서 기술·서체·글자 크기·움직임 문자열을 옮겨 적고, 움직임마다 무엇이 계기인지 판단한다.
   수치는 번들 문자열에서 읽은 것만 `read`, 화면으로 짐작한 것은 `guess` 로 구분한다.
4. 한 곳에 10분 안쪽. 완벽하게 재는 게 아니라 100곳을 같은 잣대로 고르게 재는 게 목적이다.

## 카드 형식

```json
{
  "slug": "kelvin-8b-com",
  "url": "https://kelvin.8b.com/",
  "source": "GSAP Showcase",
  "status": "ok",
  "name": "Kelvin",
  "kind": "행사",
  "lang": "en",
  "tech": { "stack": ["next"], "libs": ["gsap", "ScrollTrigger", "lenis"], "webgl": false },
  "type": {
    "fonts": [{ "family": "Hubot Sans", "role": "본문·워드마크" }, { "family": "Kalnia", "role": "제목" }],
    "scale_px": [245, 138, 64, 36, 18, 14, 12],
    "display_ratio": 17.5,
    "case": "제목 대문자 / 섞음 / 소문자"
  },
  "color": { "scheme": "light", "bg": "#f1ede6", "ink": "#121016", "accents": 2, "note": "무지개 그라디언트는 큰 글자에만" },
  "layout": {
    "grid": "비대칭 분할",
    "hero": "큰 제목 하나",
    "boundary": "큰 워드마크",
    "image": "칸에 맞춤",
    "signature": "거대한 제목",
    "density": "시원하게",
    "corner": "상단 한 줄 내비",
    "sections": 10,
    "doc_height": { "1440": 17000, "390": 17968 }
  },
  "motion": {
    "smooth_scroll": { "lib": "lenis", "lerp": 0.085 },
    "loader": { "has": false, "ms": 0 },
    "eases": ["cubic-bezier(0.2,0.7,0.2,1)", "power2.inOut"],
    "durations_s": [0.6, 0.9, 1.2],
    "staggers_s": [0.076],
    "items": [
      { "what": "히어로 큰 글자가 스크롤에 녹아내림", "trigger": "scroll-scrub", "duration": null, "ease": "none", "pin": false, "how": "read" },
      { "what": "연사 카드 6장 더미에서 나눠 놓기", "trigger": "pin-scrub", "duration": null, "ease": "power2.inOut", "pin": true, "how": "read" }
    ]
  },
  "signatures": [
    { "name": "녹아내리는 워드마크", "desc": "SplitText 글자를 마스크 안에서 아래로 늘이며 다음 섹션에 거꾸로 비친 그림자가 자란다", "section": "히어로" }
  ],
  "why": "",
  "time_min": 8
}
```

### 칸 설명

- `kind`: 포트폴리오 / 에이전시 / 제품 / 행사 / 회사 / 채용 / 브랜드 / 가게 / 교육 / 공공 / 기념 / 기타
- `layout` 의 일곱 축은 web-design 레이아웃 표(references/layout.md)의 후보 말을 그대로 쓴다. 맞는 게 없으면 `"기타: <짧은 말>"` — 새 후보가 될 수 있으니 꼭 적는다.

| 축 | 후보 |
|---|---|
| grid | 여백형 / 신문 다단 / 사이드노트 / 목차형 / 사진 주도 / 비대칭 분할 |
| hero | 큰 제목 하나 / 이미지 하나 / 목차 / 제목과 이미지를 둘로 나눔 |
| boundary | 큰 워드마크 / 꽉 찬 이미지 / 가는 선 + 작은 대문자 라벨 / 여백만 |
| image | 꽉 찬 띠 / 칸에 맞춤 / 여백으로 삐져나감 / 작은 이미지 줄 세우기 / 본문 옆 붙박이 |
| signature | 거대한 제목 / 거대한 인용 / 같은 꼴의 행 반복 / 이미지 모음 / 한 줄 목록 |
| density | 시원하게 / 중간 / 빽빽하게 |
| corner | 좌상단 정체성 라벨 + 우상단 버튼 / 상단 한 줄 내비 / 왼쪽 세로 라벨 / 없음 |

- `motion.items[].trigger`: `load`(처음 한 번) / `scroll-enter`(보이면 한 번) / `scroll-scrub`(스크롤에 묶임) / `pin-scrub`(화면 고정 + 스크롤) /
  `hover` / `click` / `cursor`(마우스 따라감) / `loop`(계속 반복) / `drag` / `key`(키보드 조작)
- `motion.items[].how`: `read`(번들·CSS 문자열에서 읽음) / `measured`(실행하며 잼) / `guess`(화면으로 짐작)
- `signatures`: 이 사이트를 기억나게 하는 장면 하나에서 셋. 다른 사이트에도 흔한 것(글자 아래에서 올라오기 등)은 넣지 않는다.
- `why`: 비워 둔다 — 사람이 나중에 「왜 좋은지」를 적는 칸이다.
- 원본의 글·이미지·코드는 카드에 넣지 않는다. 이름·주소와 잰 값만.
