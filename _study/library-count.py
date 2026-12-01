#!/usr/bin/env python3
# 학생 done 은 폰 알림 본문이 된다 — 긴 보고 대신 「라이브러리 지은 수/지을 수 있는 수」 한 줄만 울리게 한다(사람 11-30 요청).
# 지을 수 있는 수에서 카드가 죽었거나 보관함 녹화가 없는 곳(사이트가 닫힘·막힘)은 뺀다 — 그곳들은 끝내 안 채워진다.
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
LIB, ARCHIVE, CARDS = ROOT / "library", ROOT / "_study/archive", ROOT / "teardowns/cards"


def ok(slug):
    try:
        return json.loads((CARDS / f"{slug}.json").read_text()).get("status") == "ok" and (ARCHIVE / slug / "pages.json").exists()
    except (OSError, ValueError):
        return False


# 짓는 중인 곳도 meta.json 을 먼저 쓴다 — 게이트를 넘기 전이라 아직 지은 수에 넣지 않는다
try:
    busy = {s for v in json.loads((ROOT / "_study/library-run.state.json").read_text()).values() if not v.get("closed") for s in v.get("slugs", [])}
except (OSError, ValueError):
    busy = set()
built = {p.parent.name for p in LIB.glob("*/meta.json")} - busy
left = [e["slug"] for e in json.loads((ROOT / "teardowns/queue.json").read_text()) if e["slug"] not in built and ok(e["slug"])]
print(f"라이브러리 {len(built)}/{len(built) + len(left)}")
