#!/bin/sh
# 사이트 라이브러리를 받아 ~/site-library 에 풀고 클로드 코드·코덱스 스킬로 건다. 다시 치면 새 판으로 바꾼다.
#   curl -fsSL https://gsap-study-drqp.debimarlene.com/install.sh | sh
set -eu
URL="${SITE_LIBRARY_URL:-https://gsap-study-drqp.debimarlene.com/library.zip}"
DEST="${SITE_LIBRARY_DIR:-$HOME/site-library}"
for c in curl unzip node; do command -v "$c" >/dev/null || { echo "$c 가 필요하다"; exit 1; }; done
TMP=$(mktemp -d)
trap 'rm -rf "$TMP"' EXIT
echo "받는 중: $URL"
curl -fsSL "$URL" -o "$TMP/l.zip"
unzip -q "$TMP/l.zip" -d "$TMP"
[ -f "$TMP/site-library/library/USE.md" ] || { echo "받은 파일이 사이트 라이브러리가 아니다"; exit 1; }
if [ -e "$DEST" ]; then
  # 남의 폴더를 지우지 않게 — 우리 꾸러미일 때만 새 판으로 바꾼다
  [ -f "$DEST/library/USE.md" ] || { echo "$DEST 가 이미 있고 사이트 라이브러리가 아니다 — SITE_LIBRARY_DIR=<다른 경로> 를 앞에 붙여 다시"; exit 1; }
  rm -rf "${DEST:?}"
fi
mv "$TMP/site-library" "$DEST"
sh "$DEST/library/install.sh"
echo "끝 — $DEST · 아무 폴더에서 에이전트에게 「○○ 홈페이지 만들어줘」"
