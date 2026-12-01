사이트 라이브러리 — 분해한 사이트를 「사이트 한 벌」 템플릿으로 다시 짠다. **지휘가 맡긴 곳**(보통 두 곳)을 한다. 컨텍스트가 60% 를 넘어도 맡은 곳을 다 끝내고 보고한다 — 둘째 곳은 첫 곳의 그림·로그를 다시 읽지 말고 새로 시작하듯 한다.

작업 폴더: rew 레포 루트(`rew where`). 규칙 정본은 `library/README.md` — 처음부터 끝까지 읽고 그대로 따른다.

1. 잡기: 이 지시서 머리에 「지휘가 맡긴 곳」이 있으면 그 곳들만 한다 — `library/<slug>` 는 지휘가 이미 mkdir 해 두었으니 잡기는 건너뛴다. 머리가 없을 때만 `teardowns/queue.json` 순서대로 카드 status 가 ok 이고 `_study/archive/<slug>/pages.json` 이 있는 곳을 `mkdir library/<slug>` 로 잡는다(실패하면 다음 곳).
1-1. 카드(`teardowns/cards/<slug>.json`)에 `"auto": true` 가 있으면 분해 칸이 비어 있는 것이다 — 짓기 전에 `rew show <slug>` 인화를 보고 `name`·`kind`·`layout` 일곱 축·`motion.items`·`signatures` 를 `teardowns/README.md` 꼴대로 채우고 `auto` 를 지운다(10분 안쪽).
2. 재료: `rew show <slug>` (카드 + 첫 페이지 인화 + 하위 페이지 목록·인화 — 그림은 전부 Read 로 직접 본다), `rew pull <slug> --dir /tmp/lib-src-<slug>`.
3. 짓기: 첫 페이지 + 녹화된 하위 페이지 전부(같은 꼴은 하나씩), 메뉴·푸터·로딩·페이지 넘김은 shared.css·shared.js 로. 사진 자리 라벨엔 무슨 사진인지(피사체·빛·구도). 섹션마다 data-slot.
   근사로 끝내지 않는다 — 원본이 쓰는 오픈소스 라이브러리(barba·swup·swiper·lottie-web·three·ogl …)는 같은 것을 `library/_vendor/` 에, WebGL·셰이더·3D 는 우리 셰이더로 같은 효과까지, 영상·Lottie 는 같은 재생 동작으로(README 「짓는 법」). 원본 자산·사이트 코드는 복사하지 않는다.
3-1. 움직임 부품: 이 사이트의 대표 움직임을 `library/_fx/<이름>/` 부품으로도 뽑는다(README 「움직임 부품 뽑기」, 형식 `library/_fx/README.md`). 같은 일을 하는 부품이 있으면 그 fx.json 출처에 보태고 다른 곡선·길이는 옵션으로. `node tools/library-lint.cjs --fx` 0, `sh tools/browser-slot.sh node tools/library-fx-check.cjs <새로 만들거나 고친 부품…>` 0. meta.json `fx` 에 부품 이름.
4. 확인 — 페이지마다 원본과 나란히, 맨 아래 푸터까지:
   스크롤: `node tools/compare.cjs --out /tmp/lib-<slug>-<page>-cmp-1 --page "원본=<원본 주소>" --page "사본=library/<slug>/<page>.html" --steps 8` (+ `--width 390`·`--width 834` 한 번씩)
   호버·클릭: `node tools/interact.cjs <원본 주소> --out /tmp/lib-<slug>-<page>-int-orig-1` 와 사본에 같은 것(+ `--width 390`·`--width 834` — 햄버거 메뉴·접이식 푸터·두 단 배치)
   그림을 Read 해서 다르면 고치고 -2 로 다시. 원본에 있는 호버·클릭 상태(메뉴·서랍·탭·아코디언·커서·마우스 따라오기)는 사본에도 같은 모양·수치로.
   움직임·화면 모양 수치: `node tools/motion-probe.cjs --site <slug>` 가 페이지마다 폰 390·태블릿 834·데스크톱 1440 으로 원본·사본을 다 잰다(로더·호버·클릭·넘김·스크롤 연출·휠 굴림 세기·드래그·문서 높이·가로 넘침·머리줄 — README 「확인」). `node tools/motion-probe.cjs --gate <slug> --full` 에서 막는 줄 — 데스크톱(1440) 로더·호버·클릭·넘김, 세 폭의 화면 모양(문서 높이·가로 넘침·머리줄), 안 잰 칸 — 이 0 이어야 끝이다. 스크롤·휠·드래그·폰·태블릿 손 반응 줄은 막지 않지만 할 수 있는 만큼 줄이고, 남은 수를 보고와 meta gaps 에 적는다.
   커서 반응: 원본이 캔버스·WebGL·마우스 따라오는 그림을 커서로 움직이면(`python3 _study/cursor-scan.py <slug>`), 커서를 쓸며 잰다 —
   `node tools/cursor-sweep.cjs <원본 주소> --to <slug>/<page>` 와 사본, `--compare` 의 compare.jpg 를 보고 맞춘다(README 「확인」). 원본에 반응이 없어도 index 는 한 번 잰다 — `node tools/cursor-sweep.cjs --gate <slug>` 가 0 이어야 끝이다.
5. 옷(색·서체)은 `theme.css` 한 곳에만 값으로 둔다 — 다른 css·html·js 에는 변수만, 전용 변수도 `--kf-*` 에서 만든다(README 「짓는 법」 첫 줄). `node tools/library-lint.cjs <slug>` 가 색 0·글꼴 0·전용 변수 0 이 아니면 끝이 아니다.
   `rew check <slug>` 가 lint·부품 검사를 다시 돌린다.
6. meta.json·thumb.jpg 까지 쓰면 그 곳은 끝. `pages` 마다 정해진 `type`(README) 과 용도 한 줄 `use`(무엇을 보여 주고 어디에 쓰는 페이지인가)를 꼭 적는다.

측정·대조는 이 레포의 헤드리스 도구로 한다. 원본 주소가 안 열리면 `rew replay` 는 창을 띄우니 쓰지 말고 meta gaps 에 적는다.
브라우저를 여럿 띄우면 메모리가 빠듯하다. 브라우저 잡(compare·interact·shot·fx-check·motion-probe 한 번)은 전부 `sh tools/browser-slot.sh <명령…>` 으로 감싸 자리가 날 때 돌린다 — 감싸지 않고 띄우지 않는다. `motion-probe --site` 만은 잴 때마다 스스로 자리를 잡으니 감싸지 않는다. 자리는 명령 하나에 한 번 잡는다 — 묶음 스크립트를 통째로 감싸지 않고, 뒤에서 줄(queue1·queue2…)을 여럿 세우지 않는다(한 학생에 줄 하나). 메모리 여유가 25% 아래면 자리가 남아도 기다린다. 홈 폴더 전체를 뒤지는 find 는 쓰지 않는다(three.js 는 `library/_vendor/three@0.174.0`). 띄운 시험 서버·브라우저는 다 쓰면 바로 거둔다.
파일 고치기는 Edit 도구로 한다. 파이썬으로 고쳐야 하면 `python3 - <<'EOF'` 처럼 명령 안에 heredoc 으로 넣지 말고, `/tmp/lib-<slug>-fix/` 에 .py 파일로 써서 `python3 -I /tmp/lib-<slug>-fix/<이름>.py` 로 돌린다 — heredoc 안의 따옴표·`$` 때문에 셸이 다르게 읽을 수 있다고 보고 생략 모드에서도 안전 확인 창이 뜨고, 아무도 누르지 않으니 1~2분 뒤 그 명령이 막힌다.
커밋하지 않는다. library/<slug>/ 밖(_shared·tools·templates·scenes·다른 학생 폴더·보관본)은 건드리지 않는다 — 예외는 새 부품 `library/_fx/<새 이름>/`·새 라이브러리 `library/_vendor/<이름>@<판>/`, 그리고 남의 부품엔 fx.json 출처 보태기·옵션 더하기만. 지우는 건 /tmp 의 내 출력 폴더만.
한 곳에 180분을 넘기면 거기까지 하고 meta 의 gaps 에 못 한 것과 이유를 적는다. 묻고 싶은 게 생겨도 기다리지 말고 README 와 견본으로 판단해 진행하고, 판단한 것은 gaps 에 적는다.

끝나면 `rew check <slug>` 를 한 번 더 돌려 0 으로 끝나는지 보고, 자세한 보고 한 줄(`<slug> 페이지 n장 fidelity · 부품 n(새 n) · 못 한 것`)을 `_study/library-reports.log` 끝에 날짜·시각을 붙여 덧붙인다. 마지막 답도 그 한 줄로 끝낸다.
