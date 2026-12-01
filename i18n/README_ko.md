<div align="center">

# rew

**어떤 웹사이트든 뜯어서 다시 짓는다.**

섹션마다 레이아웃, 스크롤 연출, 호버와 커서 반응을 원본과 숫자로 견주며 코드로 다시 짓고, 세 화면 폭에서 검사한다.

[English](../README.md) | 한국어

<img src="../docs/assets/demo.gif" width="900" alt="왼쪽은 원본 사이트, 오른쪽은 같은 스크롤 일정으로 돌린 rew 사본. 원본의 글과 사진 자리는 자리표시다.">

왼쪽이 원본, 오른쪽이 같은 일정으로 스크롤한 사본이다. [전체 영상](../docs/assets/demo.mp4)

</div>

## 바로 쓰기

rew 는 코딩 에이전트용이다. Claude Code·Codex 등 명령을 돌릴 수 있는 에이전트에게 이렇게 말한다:

```text
https://github.com/2rami/rew 를 설치하고 https://example.com 을 다시 지어 줘
```

직접 깔려면 한 줄:

```bash
curl -fsSL https://raw.githubusercontent.com/2rami/rew/main/install.sh | sh
```

`~/.rew` 에 레포를 받고, 없으면 Playwright 를 깔고, GSAP 을 받고, `rew` 명령과 에이전트 스킬을 Claude Code·Codex 에 건다. 그다음:

```bash
rew add https://example.com      # 첫 페이지와 하위 페이지 최대 16장을 분해·녹화
rew build example-com            # 헤드리스 에이전트가 다시 짓고 게이트가 다 통과할 때까지 고친다
rew check example-com            # 게이트를 언제든 직접 돌린다
```

에이전트 플러그인으로:

```bash
# Claude Code
claude plugin marketplace add 2rami/rew
claude plugin install rew@rew

# Codex
codex plugin marketplace add 2rami/rew
codex plugin add rew@rew
```

## 무엇이 나오나

사이트 하나를 넣으면:

- **페이지별로 다시 지은 사본.** 첫 페이지와 하위 페이지를 종류마다 한 장씩, 최대 16장(소개, 작업 목록, 작업 상세, 소식, 채용, 문의 등). 글은 같은 길이의 자리표시로, 사진과 영상은 같은 크기와 재생 방식의 자리표시로 바뀐다.
- **원본 박자에 맞춘 움직임.** 스크롤에 묶인 타임라인, 고정, 글자 쪼개기, 마키, 로더, 페이지 넘김, 커서 따라오기, 캔버스와 WebGL 반응. 곡선, 길이, 지연, 엇갈림을 눈이 아니라 숫자로 견준다.
- **`theme.css` 한 장.** 색과 서체는 여기에만 둔다. 이 파일 하나로 옷을 갈아입히고, 린터가 이를 지킨다.
- **다시 쓰는 움직임 부품.** 남길 만한 효과는 시연과 옵션을 붙여 `library/_fx/<이름>/` 로 뽑는다.
- **솔직한 `meta.json`.** 무엇을 맞췄고 무엇을 근사했는지와 그 이유(`gaps`), 충실도, 걸린 시간.

## 첫 실행

맥 미니 한 대에서 에이전트를 많을 때 여섯까지 굴려 6주(2026-10-22 ~ 12-01):

| | |
|---|---:|
| 다시 짓고 검사를 통과한 사이트 | **1,193** |
| 페이지 | **5,198** |
| 다시 쓰는 움직임 부품 | **2,565** |
| 에이전트 실행 | **1,614** |
| 짓지 못한 사이트 | 16 (원본이 닫혔거나 막음) |

후보는 Web Design Clip, Awwwards, CSS Design Awards, Land-book, recent.design 에서 모았다.

## 어떻게 도나

<img src="../docs/assets/flow.svg" width="900" alt="rew 흐름: 주소, 분해, 보관, 에이전트가 다시 짓기, 390·834·1440 폭 검사(걸린 줄은 에이전트에게 돌아감), 라이브러리. 지휘가 에이전트 여럿을 굴린다.">

1. **모으기.** `_study/grow.py` 가 디자인 갤러리에서 후보를 모으고, 분해가 열리는 곳만 남긴다.
2. **분해.** `tools/teardown.cjs` 가 사람 눈이 필요 없는 것(기술, 서체, 글자 크기 단계, 색, 움직임 수치)을 재고 1440·390 폭 스크롤 인화를 뜬다. 결과는 사이트마다 카드 한 장.
3. **보관.** `_study/archive.cjs` 가 첫 페이지와 하위 페이지 최대 16장을 스크롤하며 오간 응답을 전부 HAR 로 남긴다. `_study/replay.cjs` 로 인터넷 없이 다시 띄우니, 짓는 도중 원본이 바뀌거나 사라져도 괜찮다.
4. **다시 짓기.** 에이전트 하나가 한두 곳을 맡아 [`_study/library-brief.md`](../_study/library-brief.md) 대로 짓는다. 카드와 인화를 읽고, 페이지별로 짓고, 부품을 뽑고, 못 한 것을 적는다.
5. **검사.** 에이전트가 끝났다고 알리면 검사가 돈다. 페이지마다 390·834·1440 폭 `motion-probe --gate --full`, 커서가 움직일 때만 생기는 반응은 `cursor-sweep --gate`, 옷 규칙은 `library-lint`, 새 부품은 `library-fx-check`. 걸린 줄은 고칠 목록으로 에이전트에게 돌아가고, 다 통과해야 닫힌다.
6. **지휘.** `rew run --agents N` 이 대기열을 헤드리스 에이전트 N명으로 굴린다. 첫 실행을 지은 함대 지휘 `_study/library-run.py` 는 사용 한도에 걸리면 멈추지 않고 기다리고, 닫힌 에이전트의 곳을 다음 에이전트에게 넘기고, 보고를 잊은 에이전트를 재촉하고, 끝난 곳을 라이브러리 API 로 올린다 — 만든 사람의 터미널 kasaterm 으로 에이전트를 굴린다.

자세한 것은 [docs/how-it-works.md](../docs/how-it-works.md).

## 움직임 재기

같은 스크린샷이어도 움직임은 전혀 다를 수 있다. 그래서 rew 는 움직임을 시간에 따라 기록하고 숫자로 견준다.

```bash
node tools/motion-probe.cjs https://example.com/ --to example/index           # 원본
node tools/motion-probe.cjs library/example/index.html --to example/index     # 사본
node tools/motion-probe.cjs --compare example/index --width 1440              # 견준 표와 곡선 겹친 그림
```

| 도구 | 잡는 것 |
|---|---|
| `tools/motion-probe.cjs` | 스크롤 움직임은 스크롤 자리로, 커서 움직임은 커서와의 거리로: 곡선, 길이, 지연, 엇갈림 |
| `tools/cursor-sweep.cjs` | 커서가 움직이는 동안에만 생기는 반응: 입자 끌림, 물결, 꼬리 |
| `tools/interact.cjs` | 페이지의 호버·클릭 상태 전부를 전후로 한 장에 |
| `tools/compare.cjs` | 여러 페이지를 같은 스크롤 일정으로 나란히 돌린 영상 |
| `tools/library-lint.cjs` | `theme.css` 밖으로 샌 색과 서체 |

재는 도구는 GET 요청만 내보내서, 재는 사이트에 아무것도 제출하지 않는다.

## 명령

| 명령 | 하는 일 |
|---|---|
| `rew add <url> [--note "..."]` | 사이트를 분해·녹화하고 대기열에 넣는다 |
| `rew show <slug>` | 카드, 접촉 인화, 하위 페이지 목록 |
| `rew pull <slug>` | 보관한 원본(HTML·CSS·JS·서체)을 풀어 읽게 한다 |
| `rew replay <slug>` | 보관본을 인터넷 없이 띄운다 |
| `rew brief <slug>` | 에이전트가 따르는 짓기 지시서 |
| `rew check <slug> [--measure]` | 게이트. 0 으로 끝나면 끝 |
| `rew build <slug> [--agent claude\|codex]` | 헤드리스로 짓고 최대 세 번 고친다 |
| `rew run [--agents 2]` | 대기열 전부를 N명씩 짓는다 |
| `rew grow [--batch 11]` | 디자인 갤러리에서 후보를 모은다 |

## 필요한 것

- Node 20 이상
- Python 3.9 이상
- `rew build` 용 Claude Code 또는 Codex
- `compare.cjs` 영상용 ffmpeg

설치 스크립트가 부르는 `rew setup` 이 Playwright 가 없으면 전역으로 깔고, Playwright 브라우저가 없으면 설치된 구글 크롬을 쓰고, 파이썬에 Pillow 가 없으면 작은 venv 를 만들고, GSAP 을 `_shared/vendor/gsap/` 에 받는다.

## 책임 있게 쓰기

rew 는 잘 만든 사이트가 어떻게 지어졌는지(레이아웃, 리듬, 움직임) 공부하려고 쓴다. 원본 보관본은 내 기계에만 두고 커밋하지 않는다. 다시 지은 사본은 원본의 구조, 비율, 박자를 따르니 어디에 보이기 전에 남은 원본 이름을 찾아 지우고, 내놓기 전에 내용과 자산을 우리 것으로 바꾼다. 재는 사이트의 약관을 지킨다.

## 라이선스

[MIT](../LICENSE). 서드파티 코드는 각자의 라이선스를 따른다.
