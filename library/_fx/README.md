# 움직임 부품 — 사이트 코드 밖으로 뽑아 둔 손 반응과 스크롤 연출

라이브러리 사이트의 움직임은 그 사이트의 장치·옷과 엉켜 있어서, 섹션째 가져가지 않는 화면(앱·런처·대시보드)에서는 옮기다 빠진다.
그래서 움직임 하나를 부품 하나로 뽑아 둔다. 쓰는 쪽은 `node library/pick.mjs fx -p 카드` 로 고르고 자기 요소에 `data-fx="<이름>"` 만 붙인다.

## 부품 한 개 = 폴더 한 개

```
library/_fx/fx-core.js      공용 바탕 — 부품 js 보다 먼저 부른다
library/_fx/<이름>/
  fx.json     무엇·언제·어디에 맞나·수치·출처
  fx.css      [data-fx~="<이름>"] 로만 건다. 색·글꼴은 --kf-* 변수만
  fx.js       (있으면) 일반 <script> 로 부른다. 모듈·빌드 없음
  demo.html   옷 없는 기본 테마에서 이 부품만 보여 주는 한 장 — 버튼·카드·목록 줄 같은 흔한 부품에 붙여서
```

## 붙이는 약속

```html
<section data-fx-scroller>                                    <!-- 앱 안 스크롤 판이면 표시. 없으면 창 스크롤 -->
  <article data-fx="card-lift pin-stack" data-fx-card-lift="tilt: -2; lift: 8" style="--fx-tilt: -2deg">
    <span data-fx-part="handle">…</span>                     <!-- 부품이 찾는 자식 -->
  </article>
</section>
```

- `data-fx` — 붙일 부품 이름을 띄어 써서 여럿.
- 옵션 — `data-fx-<부품 이름>="키: 값; 키: 값"`. 부품 이름으로 나눠서 한 요소에 부품이 여럿이어도 섞이지 않는다.
  CSS 만 쓰는 부품은 속성을 못 읽으니 수치는 `--fx-<키>` 변수(`style` 이나 쓰는 쪽 css)로 받는다.
  변수로는 갈래를 못 나누니 꼴(빛·조용 같은 갈래)은 `look: <꼴>` 로 받고 css 는 `[data-fx-<부품>*="look: <꼴>"]` 로 고른다 — 그래서 `키: 값` 은 쌍점 뒤 한 칸으로 쓴다.
- 자식 표시 — `data-fx-part="<역할>"` 하나만. 역할에 딸린 값(화면 칸 이름 등)은 `data-key` 같은 다른 속성에 둔다 — 같은 요소에 `data-fx-part` 가 두 번이면 앞의 것만 읽힌다.
  `data-fx-` 다음에 부품 이름이 아닌 말을 쓰지 않는다(옵션과 헷갈린다). `[data-fx-soft]` 처럼 따로 지은 이름을 css 가 보면 use 예대로 단 요소에는 안 걸린다 — 검사 도구가 「속성 이름」으로 잡는다.
- `data-fx-scroller` — 창이 아니라 안쪽 판이 스크롤되면 그 판에. 스크롤 부품은 받은 `scroller` 를 ScrollTrigger 에 넘긴다.

`fx.js`:

```js
(() => {
  kfFx.register("card-lift", (el, { options, reduce, hover, scroller }) => {
    if (reduce) return;
    const tilt = Number(options.tilt ?? -1.5), ease = kfFx.ease(options.ease || "0.25,1,0.5,1", "power3.out");
    const on = () => gsap.to(el, { y: -6, rotate: tilt, duration: 0.4, ease });
    const out = () => gsap.to(el, { y: 0, rotate: 0, duration: 0.4, ease });
    el.addEventListener("pointerenter", on);
    el.addEventListener("pointerleave", out);
    return () => { el.removeEventListener("pointerenter", on); el.removeEventListener("pointerleave", out); gsap.set(el, { clearProps: "transform" }); };
  });
})();
```

- 파일 전체를 `(() => { … })();` 로 감싼다. 쓰는 쪽은 부품 여럿을 한 파일로 묶어 싣는다. 맨 위에 `const` 하나만 있어도 둘째 부품부터 「already been declared」로 통째로 안 돈다. 따로 `<script>` 로 실어도 전역 범위가 같아 똑같다. 검사 도구가 「전역 이름」으로 잡는다.
- 원본 곡선은 `kfFx.ease("0.16,1,0.3,1", "expo.out")` 로 쓴다. CustomEase 가 있으면 수치 그대로, 없으면 둘째 인자의 GSAP 곡선이다. 부품마다 변환 함수를 복사해 두지 않는다.
- 돌려주는 함수는 떼기다 — 요소가 빠지거나 `data-fx` 에서 이름이 지워지면 `fx-core.js` 가 부른다. ScrollTrigger·ticker·창 리스너를 만들었으면 반드시 돌려준다.
  고정 부품은 떼기에서 `revert` 만 하면 된다. 이미 빠진 요소를 ScrollTrigger 가 pin-spacer 자리로 도로 넣으면 `fx-core.js` 가 다시 뺀다. 떼기에서 빠진 요소의 모양을 지우다 GSAP 가 잠깐 문서에 붙였다 떼는 것도 `fx-core.js` 가 새 요소로 보지 않는다.
- `fx-core.js` 가 `[data-fx]` 를 훑어 요소마다 한 번 붙이고, 나중에 들어온 요소와 나중에 바뀐 `data-fx` 에도 다시 건다. 부품이 직접 `querySelectorAll` 로 훑지 않는다.
  처음 훑기는 DOMContentLoaded 뒤, 이미 지났으면 지금 도는 스크립트가 끝난 뒤다. 그래서 부품을 페이지 스크립트와 한 파일로 묶어 defer 로 실어도 `html.js` 같은 표시가 달린 다음에 붙는다. 숨은 판에서 크기를 0 으로 재지 않으니 부품이 따로 기다리지 않는다.
- `reduce` 면 최종 상태만 두고 돌아간다. `hover` 가 거짓(터치 기기)이면 손 반응을 누름으로 바꾸거나 끈다.

## fx.json

```json
{
  "kind": "손",
  "trigger": "hover",
  "fits": ["카드", "목록 줄", "사진"],
  "what": "카드가 6px 들리며 -1.5° 기울고 그림자가 깊어진다",
  "ease": "power3.out",
  "duration": 0.4,
  "needs": ["gsap"],
  "options": { "tilt": "기울기(도), 기본 -1.5" },
  "use": "<article data-fx=\"card-lift\" data-fx-card-lift=\"tilt: -2\">",
  "from": [{ "slug": "worksruthi-com", "where": "list.html .wr-card" }]
}
```

- `kind` — `손`(사람의 손에 반응) 또는 `스크롤`(스크롤·불러오기·저절로).
- `trigger` — 하나면 글자, 겹치면 배열(`["loop", "click"]`). 손: `hover`·`click`·`cursor`·`drag`·`focus`·`state`(상태가 바뀔 때). 스크롤: `scroll-enter`·`scroll-scrub`·`pin-scrub`·`load`·`loop`.
- `fits` — 붙이기 좋은 부품: 버튼·링크·카드·목록 줄·사진·제목·글·입력칸·메뉴·상태 표시·장(섹션)·페이지.
- `duration` — 하나면 숫자(초), 여럿이면 `{ "들어옴": 0.6, "나감": 0.3 }`, 박자로 도는 것은 `{ "bpm": 120 }`.
- `pin` — 화면 고정 부품만: `"sticky"`(고정만 하면 될 때 — 안쪽 스크롤 판에서도 안 깨진다) 또는 `"scrolltrigger"`(고정하는 동안 타임라인이 돌아 자리 띄움이 필요할 때).
- `needs` — `gsap`·`ScrollTrigger`·`SplitText`·`lenis` 처럼 먼저 불러야 하는 것(`_shared/vendor/`·`_vendor/`).
- 곡선·길이는 원본 수치 그대로. GSAP 이름(`power3.out`)이면 그대로 적는다. 원본과 일부러 다르게 한 것은 `"note"` 에.

## 짓는 규칙

- 새로 만들기 전에 `node library/pick.mjs fx -q <말>` 로 같은 움직임이 있나 찾는다. 있으면 `from` 에 출처만 더한다. 이름은 하는 일을 영어 소문자·하이픈으로(`card-lift`·`text-roll`·`pin-stack`·`cursor-label`).
- 원본 사이트 코드에서 그 움직임만 떼어 일반화한다 — 사이트 클래스 이름·장치(그 사이트 그림·글)에 기대지 않고 `[data-fx~="<이름>"]` 과 `data-fx-part` 자식만 본다.
- 옷은 변수로만 — `node tools/library-lint.cjs --fx <이름>` 이 0. 크기는 요소 크기에 비례하거나 옵션으로.
- 사람을 기다리게 하는 부품(로더·페이지 넘김 덮개·막·여닫기)은 길이를 옵션(`dur`·`each`·`delay` 등)으로 연다. 기본은 원본 수치다. 앱처럼 자주 넘기는 화면은 「화면을 넘길 때마다 기다리게 하지 않는다」에 걸려 줄여 써야 하는데, 수치가 박혀 있으면 부품을 못 쓰고 손으로 다시 짠다.
- 0 이 뜻 있는 수 옵션(기울기·밀림·길이·간격·지연·속도)은 `+(options.x ?? 기본)` 으로 읽는다. `+options.x || 기본` 은 `"0"` 을 숫자 0 으로 바꾼 뒤 거짓으로 보아 기본값을 쓴다 — 쓰는 쪽이 `tilt: 0` 으로 똑바로 세우거나 `dur: 0` 으로 바로 넘기지 못한다. 0 이면 판이 깨지는 수(bpm·칸 크기·개수·되풀이 간격)만 `||` 로 둔다.
- 그림자도 옷이다 — `var(--kf-shadow-soft)`·`var(--kf-shadow-lift)` 로만 쓴다. 그림자를 끈 옷(`none`)도 있다. 검사 도구는 부품의 그림자 색도 센다.
- 부품이 쓰는 `--kf-*` 는 `_shared/kf-defaults.css` 에 기본값이 있다. kf-defaults 없이 옷만 싣는 쪽(앱)은 `--kf-contrast-*` 처럼 옷에 없는 값을 직접 채워야 하니, 표준 밖 변수를 새로 쓰면 kf-defaults 에도 기본값을 넣는다.
- 폰을 막지 않는다 — `hover` 가 거짓이면 터치를 가로채지 않는다(`touchstart`·`touchmove` 의 `preventDefault` 금지). 끌기·물리 부품 위에서 밀어도 페이지가 내려가야 한다. 끌기가 그 부품의 일 자체(그리기·지도 끌기)라 막아야 하면 `fx.json` 의 `note` 에 적고, 판이 화면 높이를 다 덮지 않게 쓰라고 적는다.
- 띄어쓰기를 `&nbsp;` 로 바꾸지 않는다. 글자를 쪼갤 때는 낱말을 `display:inline-block` 덩어리로 감싸고 사이 공백은 그대로 둔다 — 한국어(`word-break: keep-all`) 여러 줄 제목이 낱말 가운데서 끊긴다.
- 키보드 초점 표시를 지우지 않는다. `:focus-visible` 의 `outline: none` 은 그 자리에 `--kf-accent` 테두리 같은 다른 표시가 있을 때만.
- 크기를 재는 부품은 붙일 때·창 크기 바뀔 때만 재지 않는다. 글꼴·그림·다른 부품(pin-spacer)으로 높이가 늦게 바뀌니 `ResizeObserver` 로 다시 잰다.
- 프레임 사이 시간(`now − last`)은 0 이하가 나올 수 있다. 첫 프레임은 `last = now` 로 시작하고 `Math.max(1, …)` 로 막는다.
- 자식이 없어도 조용히 — 앱은 목록이 비거나 선택 자식(안내 글·덮개·선)을 빼고 붙인다. 선택 자식은 있을 때만 GSAP 에 넘긴다(빈 대상은 「target not found」 경고). 꼭 있어야 할 자식·글자가 없으면 아무것도 걸지 않고 돌아간다(null 읽기 오류 금지).
  `node tools/library-fx-check.cjs <이름>` 이 시연 그대로·빈 요소로 열어 경고·오류를 모은다. 둘 다 0 이어야 한다.
- 스크롤 연출은 `gsap.matchMedia()` 로 감싸고, 손 반응의 CSS 는 `@media (prefers-reduced-motion: reduce)` 에서 transition 을 끈다.
- `demo.html` 은 `../../../_shared/wire.css`·`kf-defaults.css`·`../fx-core.js` 를 부르고 옷 없이 선다. 열면 무엇을 해 보면 되는지 한 줄(「카드 위로 마우스를 올려 보세요」).
  늦게 들어온 요소에도 걸리는지 보게 요소 하나를 1초 뒤에 더하고, 하나를 지워 떼기가 도는지도 본다.
- 다 지으면 `node tools/library-catalog.cjs` 로 `catalog/fx.json` 에 실린다.
