#!/bin/sh
# 맥미니에서 브라우저 잡(shot·compare·interact·motion-probe·teardown·archive·fx-check)이 한꺼번에 몰리면 메모리가 바닥난다.
# 자리 BROWSER_SLOTS 개(기본 3)를 mkdir 잠금으로 나눠 쓴다 — 자리가 비고 메모리 여유가 BROWSER_MIN_FREE %(기본 25) 이상일 때 명령을 돌린다.
#   sh tools/browser-slot.sh <명령…>      예) sh tools/browser-slot.sh node tools/shot.cjs library/x/index.html --out /tmp/x-1
# 자리는 명령 하나에 한 번 잡는다 — 묶음 스크립트를 통째로 감싸면 다른 학생이 한 시간 넘게 줄을 선다.
N=${BROWSER_SLOTS:-3}
MIN_FREE=${BROWSER_MIN_FREE:-25}
# ssh 로 불린 쪽은 TMPDIR 이 비어 /tmp 를 보고 학생은 /var/folders/…/T 를 봐서 자리가 둘로 갈린다 — 사용자 임시 폴더로 못 박는다
ROOT=$(getconf DARWIN_USER_TEMP_DIR 2>/dev/null || echo /tmp)
said=""; saidmem=""
# 자리를 놓자마자 다음 잡을 띄우는 묶음(motion-probe --site)이 5초마다 보는 대기자를 몇 시간씩 앞지른다 — 번호표를 뽑아 먼저 온 쪽부터 잡는다
Q="${ROOT%/}/gsap-browser-queue"
mkdir -p "$Q"
t="$Q/$(printf '%010d-%07d' "$(date +%s)" $$)"
: > "$t"
trap 'rm -f "$t"' EXIT
trap 'rm -f "$t"; exit 143' INT TERM
ahead() {
  n=0
  for f in "$Q"/*; do
    [ -e "$f" ] || continue
    [ "$f" \< "$t" ] || continue
    kill -0 "$(expr "${f##*/}" : '.*-0*\([0-9][0-9]*\)$')" 2>/dev/null || { rm -f "$f"; continue; }
    n=$((n+1))
  done
  echo $n
}
free_slots() {
  n=0; j=1
  while [ $j -le $N ]; do
    s="${ROOT%/}/gsap-browser-slot-$j"
    if [ ! -d "$s" ]; then n=$((n+1))
    else p=$(cat "$s/pid" 2>/dev/null); [ -n "$p" ] && ! kill -0 "$p" 2>/dev/null && { rm -rf "${s:?}"; n=$((n+1)); }
    fi
    j=$((j+1))
  done
  echo $n
}
while :; do
  # 크롬 하나가 무거운 사이트에선 1~3G 를 먹는다 — 자리가 남아도 메모리가 모자라면 띄우지 않고 기다린다
  free=$(sysctl -n kern.memorystatus_level 2>/dev/null || echo 100)
  if [ "$free" -lt "$MIN_FREE" ]; then
    [ -z "$saidmem" ] && { echo "메모리 여유 $free% — $MIN_FREE% 될 때까지 대기"; saidmem=1; }
    sleep 10; continue
  fi
  if [ "$(ahead)" -ge "$(free_slots)" ]; then
    [ -z "$said" ] && { echo "브라우저 자리 대기 — $N 자리 다 씀(앞 번호 먼저)"; said=1; }
    sleep 2; continue
  fi
  i=1
  while [ $i -le $N ]; do
    d="${ROOT%/}/gsap-browser-slot-$i"
    if mkdir "$d" 2>/dev/null; then
      echo $$ > "$d/pid"
      rm -f "$t"
      trap 'rm -rf "${d:?}"' EXIT INT TERM
      "$@"
      exit $?
    fi
    pid=$(cat "$d/pid" 2>/dev/null)
    # 잡은 쪽이 죽었으면 자리를 푼다
    if [ -n "$pid" ] && ! kill -0 "$pid" 2>/dev/null; then rm -rf "${d:?}"; continue; fi
    i=$((i+1))
  done
  [ -z "$said" ] && { echo "브라우저 자리 대기 — $N 자리 다 씀"; said=1; }
  sleep 5
done
