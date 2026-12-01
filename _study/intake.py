#!/usr/bin/env python3
# 라이브러리에 없는 사이트를 바로 짓게 맡긴다 — 분해(원래 사이트가 열리나)·카드·대기열 맨 앞·보관본·보관함 밀기 뒤 짓는 학생을 세운다.
# 지휘(library-run.py)가 돌고 있으면 다음 바퀴에 우선으로 맡긴다(정원이 차 있어도 한 명 더). 안 돌고 있으면 우선만 맡는 지휘(--target 0)를 띄운다.
# 맥북에서는 `sites add <주소> [--note …]` 가 ssh 로 이것을 부른다.
#
#   python3 _study/intake.py <주소> [--note "꼭 맞출 페이지·호버·장면"] [--no-run]
#
# 종료 코드: 0 맡김(이미 있음 포함) · 1 잘못 부름 · 3 안 열리는 곳(카드에 status unreachable 과 까닭을 남김)

import importlib.util, json, os, re, subprocess, sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
sys.path.insert(0, str(HERE))
from grow import ENV, run, slugify  # noqa: E402

spec = importlib.util.spec_from_file_location("library_run", HERE / "library-run.py")
lr = importlib.util.module_from_spec(spec)
spec.loader.exec_module(lr)

# 원래 사이트 대신 뜨는 안내 한 장(점검·일시 중지·방화벽)의 제목 — 문서가 짧고 움직임 라이브러리도 없을 때만 이걸로 가린다
NOTICE = re.compile(r"メンテナンス|一時停止|停止中|maintenance|forbidden|access denied|service unavailable|not found|점검|\b(?:403|404|500|502|503)\b", re.I)


def tail(r):
    out = ((r.stdout or "") + (r.stderr or "")).strip()
    return out.splitlines()[-1][:160] if out else f"종료 코드 {r.returncode}"


def opened(slug, url):
    """분해해서 원래 사이트가 열리나 본다 — (measure, 안 열린 까닭 또는 None)"""
    out = ROOT / "_study/teardown" / slug
    # 로더가 길면 --wait 8000, 그래도 안 되면 안 열리는 곳이다(teardowns/README.md)
    for wait in ("4000", "8000"):
        r = run([*lr.SLOT, "node", "tools/teardown.cjs", url, "--out", str(out), "--wait", wait], timeout=600)
        if not r.returncode and (out / "measure.json").exists():
            break
    else:
        return None, f"분해가 두 번 실패 — {tail(r)}"
    m = json.loads((out / "measure.json").read_text())
    w = m["widths"].get("1440") or {}
    if w.get("status") is None:
        return m, next((e for e in w.get("errors", []) if e.startswith("goto:")), "첫 문서 응답이 없다")
    if w["status"] >= 400:
        return m, f"첫 문서가 HTTP {w['status']}"
    if NOTICE.search(w.get("title") or "") and (w.get("docHeight") or 0) < 2000 and not m.get("libs"):
        return m, f"원래 사이트 대신 안내 한 장 — 제목 「{w['title']}」, 문서 높이 {w.get('docHeight')}px"
    return m, None


def main():
    a = sys.argv[1:]
    note = a[a.index("--note") + 1] if "--note" in a else ""
    url = next((x for i, x in enumerate(a) if not x.startswith("--") and (i == 0 or a[i - 1] != "--note")), "")
    if not re.match(r"https?://", url):
        print('사용: python3 _study/intake.py <주소> [--note "꼭 맞출 페이지·호버·장면"] [--no-run]')
        return 1
    slug = slugify(url)
    if (lr.LIB / slug).exists():
        print(f"{slug} — 이미 라이브러리에 있다(library/{slug}{'' if (lr.LIB / slug / 'meta.json').exists() else ', 짓는 중'})")
        return 0
    print(f"{slug} — 원래 사이트가 열리나 분해해 본다(1~4분)", flush=True)
    m, why = opened(slug, url)
    cf = lr.CARDS / f"{slug}.json"
    # 분해 칸(name·kind·layout·motion·signatures)은 짓는 학생이 채운다(library-brief.md 1-1)
    card = lr.read(cf, None) or {"slug": slug, "url": url, "source": "sites add", "name": slug, "kind": "", "layout": {}, "motion": {}, "signatures": [], "why": "", "auto": True}
    if m:
        w = m["widths"].get("1440") or {}
        card.update(lang=card.get("lang") or w.get("lang") or None, tech={**card.get("tech", {}), "libs": m.get("libs", []), "stack": m.get("stack", [])})
    if not why:
        card.update(status="ok", note=note, priority=True)
        card.pop("reason", None)
        lr.write(cf, card, indent=2)
        lr.queue()
        print("대기열 맨 앞에 넣었다 — 보관본을 녹화한다(하위 페이지까지 5~15분)", flush=True)
        r = run([*lr.SLOT, "node", "_study/archive.cjs", slug], timeout=1800)
        if not (lr.ARCHIVE / slug / "pages.json").exists():
            why = f"보관본 녹화 실패 — {tail(r)}"
    if why:
        card.update(status="unreachable", reason=why, priority=False)
        lr.write(cf, card, indent=2)
        print(f"안 열린다 — {why}\n카드에 status unreachable 로 남겼다: teardowns/cards/{slug}.json")
        return 3
    r = run(["node", "_study/sites-sync.cjs"], timeout=3600)
    print(f"보관함 밀기 — {tail(r)}", flush=True)
    if "--no-run" in a:
        print(f"{slug} — 녹화 끝. 다음: rew show {slug} → rew build {slug}")
        return 0
    pid = lr.runner_pid()
    if pid:
        print(f"지휘(pid {pid})가 다음 바퀴에 우선으로 세운다 — 정원이 차 있어도 한 명 더. 기록: _study/library-run.log")
        return 0
    # ssh 로 불리면 카사텀 소켓 주소를 못 물려받는다 — grow.py 와 같은 감싸기(살아 있는 소켓을 골라 줌)를 PATH 앞에 둔다
    wrap = Path.home() / "rew-data/work/rew-hub/scripts/mini"
    env = {**os.environ, "PATH": f"{wrap}:{ENV['PATH']}"}
    with (HERE / "library-run.out").open("a") as out:
        subprocess.Popen([sys.executable, str(HERE / "library-run.py"), "--target", "0", "--interval", "60"], cwd=ROOT, env=env,
                         stdin=subprocess.DEVNULL, stdout=out, stderr=subprocess.STDOUT, start_new_session=True)
    print("우선만 맡는 지휘를 띄웠다(--target 0) — 1분 안에 학생이 라이브러리 방에 선다. 기록: _study/library-run.log")
    return 0


if __name__ == "__main__":
    sys.exit(main())
