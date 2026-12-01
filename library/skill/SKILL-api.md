---
name: site-library
description: "웹사이트·랜딩·홈페이지를 만들 때 처음부터 짜지 않고 사이트 라이브러리(API 서버)에서 꺼내 짓는다 — 잘 만든 사이트 수백 곳을 하위 페이지까지 다시 짠 코드(섹션 수천 개, 레이아웃·스크롤 움직임·호버 포함)에서 장마다 다른 사이트의 섹션을 골라 한 테마·한 문법·한 이음새로 다시 지어 잇거나, 한 곳을 통째로 복사해 글·사진만 채운다. 한국어 트리거: 사이트 만들어줘, 랜딩 페이지, 홈페이지, 회사 소개, 포트폴리오, 행사·채용 페이지, 브랜드 사이트, 저 사이트처럼. English: build a website, landing page, homepage, portfolio site, company site."
---

# 사이트 라이브러리 (API)

라이브러리는 API 서버에 있다: `{{API}}`(`library/serve.mjs`).

사이트를 짓기 전에 `curl -s {{API}}/USE.md` 를 처음부터 끝까지 읽고 그대로 따른다. 그 문서의 `node library/pick.mjs <명령>` 은 이 서버의 같은 이름 길이다(USE.md 「API 로 쓸 때」).
코드·그림은 `{{API}}/files/library/…`·`{{API}}/zip/<slug>.zip` 로 받아 사용자 프로젝트 폴더에 짓는다.
묻지 않고 첫 판까지 짓고 링크와 고른 레퍼런스(이름·원본 주소)로 알린다. 사용자가 「시안 보여 줘」처럼 고르고 싶다고 할 때만 레퍼런스 후보 셋을 원본 사이트 사진(`{{API}}/files/library/catalog/orig/<slug>.jpg`)과 원본 주소(`{{API}}/sites?q=<slug>` 의 「원본」 줄)로 채팅에 보이고 고르게 한다 — 고르는 판은 만들지 않는다(USE.md 「묻지 않고 짓는다」).
