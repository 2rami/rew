#!/bin/sh
# 사이트 라이브러리를 클로드 코드·코덱스 스킬로 건다. 이 폴더를 옮기면 다시 실행한다.
set -eu
ROOT=$(cd "$(dirname "$0")/.." && pwd)
done_any=
for home in "$HOME/.claude" "$HOME/.codex"; do
  [ -d "$home" ] || continue
  dir="$home/skills/site-library"
  mkdir -p "$dir"
  sed "s#{{ROOT}}#$ROOT#g" "$ROOT/library/skill/SKILL.md" > "$dir/SKILL.md"
  echo "설치: $dir"
  done_any=1
done
[ -n "$done_any" ] || echo "~/.claude 도 ~/.codex 도 없다 — 다른 에이전트는 프로젝트 AGENTS.md 에 한 줄: 사이트를 만들 땐 $ROOT/library/USE.md 를 읽고 따른다"
