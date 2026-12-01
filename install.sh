#!/bin/sh
# rew 한 줄 설치 — curl -fsSL https://raw.githubusercontent.com/2rami/rew/main/install.sh | sh
# REW_HOME 에 레포를 받고(있으면 당겨 오고) rew setup 으로 Playwright·Pillow·GSAP·에이전트 스킬·rew 명령을 건다.
set -eu
DIR=${REW_HOME:-$HOME/.rew}
command -v git >/dev/null || { echo "git 이 없다"; exit 1; }
command -v python3 >/dev/null || { echo "python3 이 없다"; exit 1; }
command -v node >/dev/null || { echo "Node 20 이상이 필요하다 — https://nodejs.org"; exit 1; }
if [ -d "$DIR/.git" ]; then
  git -C "$DIR" pull --ff-only -q
else
  git clone -q --depth 1 https://github.com/2rami/rew "$DIR"
fi
exec python3 "$DIR/bin/rew" setup
