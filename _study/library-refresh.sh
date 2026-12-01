#!/bin/zsh -l
# 새로 지은 곳을 쓰는 쪽 셋에 다 넣는다(맥미니):
#  섹션 그림 — USE.md 의 list·set 「그림:」 줄, 사람에게 고르기판으로 묻는 데 쓴다. 사이트마다 자리를 한 번씩 잡는다
#  sites 보관함 — 학생이 채운 카드가 밀려야 sites find 가 이름·레이아웃·움직임으로 찾는다
#  API 서버 — library-api-deploy 가 목록을 다시 굽고 올린다
# /tmp 에 두었다가 자정 정리에 지워져 판이 하루 가까이 멈춘 적이 있다 — 늘 도는 스크립트는 여기 둔다
cd "$(dirname "$0")/.." || exit 1
export PW_CHANNEL=chrome
node tools/library-catalog.cjs >/dev/null || exit 1
missing=$(python3 -I -c '
import json,os
d=json.load(open("library/catalog/sites.json")); d=d if isinstance(d,list) else d["sites"]
sec={s["slug"] for s in json.load(open("library/catalog/sections.json"))}
have=set(os.listdir("library/catalog/shots"))
print(" ".join(s["slug"] for s in d if s["slug"] in sec and s["slug"] not in have))')
k=0
for s in ${=missing}; do
  sh tools/browser-slot.sh node tools/library-shots.cjs "$s" >/dev/null 2>&1 && k=$((k+1))
done
node _study/sites-sync.cjs >/dev/null 2>&1 || echo "sites-sync 실패"
# 끊긴 크롬은 실행마다 만든 앱 복제본을 못 지운다. 크롬이 올라가면 옛 판을 쥔 복제본이 진짜 자리를 먹어
# 디스크 여유가 지휘 프로그램의 30G 문턱 밑으로 내려가고 학생을 못 세운 적이 있다 — 이미 지운 판의 복제본만 치운다
T=$(getconf DARWIN_USER_TEMP_DIR)
C="${T%/T/}/X/com.google.Chrome.code_sign_clone"
V="Contents/Frameworks/Google Chrome Framework.framework/Versions"
c=0
[ -n "$T" ] && for d in "$C"/code_sign_clone.*(N/); do
  ver=$(ls "$d/Google Chrome.app.bundle/$V" 2>/dev/null | grep -v Current | head -1)
  [ -n "$ver" ] && [ ! -d "/Applications/Google Chrome.app/$V/$ver" ] || continue
  pgrep -f "$ver" >/dev/null && continue
  n=${d:t}
  rm -rf "${C:?}/${n:?}" && c=$((c+1))
done
sh tools/library-api-deploy.sh >/dev/null 2>&1 || { echo "API 올리기 실패"; exit 1; }
echo "$(date '+%m-%d %H:%M') 갱신 — 사이트 $(ls -d library/*/meta.json | wc -l | tr -d ' ')곳 · 섹션 그림 새로 ${k}곳 · 보관함·API 다시 올림 · 옛 크롬 복제본 ${c}개 치움"
