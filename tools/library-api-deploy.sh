#!/bin/sh
# 라이브러리 API 를 REW_API_HOST 에 올린다 — 꾸러미 모양(library/·_shared/·zips/)으로 밀고, 사이트마다 zip 을 굽고, 컨테이너를 다시 띄운다.
#   sh tools/library-api-deploy.sh            (REW_API_HOST=<ssh 호스트>, 건너뛸 땐 비워 둔다)
# 정본 작업 사본에서만 돌린다 — rsync --delete 라 다른 기계의 옛 사본에서 돌리면 정본에서 지은 곳이 API 에서 지워진다.
set -eu
ROOT=$(cd "$(dirname "$0")/.." && pwd)
# 지휘가 게이트를 넘길 때마다 부르고 주기 올리기도 따로 돈다 — 둘이 겹치면 docker rm/run 이 부딪혀 한쪽이 죽는다. 75 = 다른 올리기가 도는 중
L=$ROOT/_study/.library-api-deploy.lock
if ! mkdir "$L" 2>/dev/null; then
  kill -0 "$(cat "$L/pid" 2>/dev/null || echo none)" 2>/dev/null && { echo "다른 올리기가 도는 중"; exit 75; }
  rm -rf "${L:?}"; mkdir "$L"
fi
echo $$ > "$L/pid"
trap 'rm -rf "${L:?}"' EXIT
HOST=${REW_API_HOST:-}
[ -n "$HOST" ] || { echo "REW_API_HOST 가 없다 — API 올리기 건너뜀"; exit 0; }
SSH=${REW_API_SSH:-ssh}
DEST=site-library
node "$ROOT/tools/library-catalog.cjs" >/dev/null
# 시안에 보이는 원본 첫 화면 사진 — 새로 들어온 곳만 굽는다(sips 가 있는 맥에서만)
command -v sips >/dev/null && node "$ROOT/tools/library-orig-shots.cjs" >/dev/null
$SSH "$HOST" "mkdir -p $DEST"
rsync -a --delete -e "$SSH" --exclude .DS_Store --exclude /README.md "$ROOT/library/" "$HOST:$DEST/library/"
rsync -a --delete -e "$SSH" --exclude .DS_Store "$ROOT/_shared/" "$HOST:$DEST/_shared/"
node "$ROOT/tools/pack-library.cjs" "$ROOT/_study/site-library.zip" >/dev/null
rsync -a -e "$SSH" "$ROOT/_study/site-library.zip" "$HOST:$DEST/site-library.zip"
$SSH "$HOST" "cd $DEST && mkdir -p zips && mv site-library.zip zips/ \
  && (cd library && for d in */; do s=\${d%/}; case \$s in _*|catalog|skill) continue;; esac; \
      [ -f ../zips/\$s.zip ] && [ -z \"\$(find \$s -newer ../zips/\$s.zip -print -quit)\" ] && continue; \
      rm -f ../zips/\$s.zip; zip -qr ../zips/\$s.zip \$s; done) \
  && rm -f zips/_shared.zip && zip -qr zips/_shared.zip _shared \
  && (docker rm -f site-library >/dev/null 2>&1 || true) \
  && docker run -d --name site-library --network host --restart unless-stopped -e PORT=8195 -v \$HOME/$DEST:/srv:ro node:22-alpine node /srv/library/serve.mjs >/dev/null \
  && sleep 2 && curl -s -o /dev/null -w 'api %{http_code}\n' http://127.0.0.1:8195/"
