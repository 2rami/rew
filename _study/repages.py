#!/usr/bin/env python3
# 보관함 하위 페이지를 꼴마다 한 장으로 다시 녹화하고(archive.cjs --pages), 이미 지은 곳에 빠진 꼴이 생기면 백필 줄 맨 앞에 「빠진 페이지」로 넣는다.
# 11-18 까지 녹화는 종류마다 한 장·상세는 사이트에 한 장뿐이라, 종류 이름이 안 맞는 목록의 상세(mimeyoi /figures/<이름>)가 라이브러리에 통째로 없었다.
#
#   python3 _study/repages.py [--worker 0/2] [--sync-every 20] [slug …]
#
# 차례: 아직 안 지은 곳(곧 짓는다) → 지은 곳. 한 곳마다 browser-slot 자리를 잡는다. 끝낸 곳은 _study/repages-done.txt 에 남아 다시 돌리면 이어 간다.
# 하는 중(working)인 곳은 끝날 때까지 미뤘다가 다음 바퀴에 다시 본다.
import fcntl, importlib.util, json, os, subprocess, sys, time
from contextlib import contextmanager
from pathlib import Path
from urllib.parse import urlparse

HERE = Path(__file__).resolve().parent
sys.argv, argv = [sys.argv[0]], sys.argv[1:]
spec = importlib.util.spec_from_file_location("lr", HERE / "library-run.py")
lr = importlib.util.module_from_spec(spec)
spec.loader.exec_module(lr)
os.chdir(lr.ROOT)

DONE, LOG, LOCKF = HERE / "repages-done.txt", HERE / "repages.log", HERE / ".repages.lock"
opt = lambda n, d: argv[argv.index(f"--{n}") + 1] if f"--{n}" in argv else d
wi, wn = map(int, opt("worker", "0/1").split("/"))
SYNC_EVERY = int(opt("sync-every", "20"))
only = [a for i, a in enumerate(argv) if not a.startswith("--") and (i == 0 or not argv[i - 1].startswith("--"))]


def log(msg):
    with LOG.open("a") as f:
        f.write(f"{time.strftime('%m-%d %H:%M')} [{wi}/{wn}] {msg}\n")


@contextmanager
def locked():
    with open(LOCKF, "w") as f:
        fcntl.flock(f, fcntl.LOCK_EX)
        yield


def segs(url):
    s = [x for x in urlparse(url).path.split("/") if x]
    return s[1:] if s and len(s[0]) in (2, 5) and s[0][:2].isalpha() and (len(s[0]) == 2 or s[0][2] == "-") else s


def key(url):
    s = segs(url)
    return (s[0] if s else "", "상세" if len(s) >= 2 else "목록")


def missing(slug):
    """녹화된 장 가운데 라이브러리에 같은 꼴(같은 갈래·같은 깊이)이 없는 장"""
    meta = lr.read(lr.LIB / slug / "meta.json", {})
    have = {key(p["from"]) for p in meta.get("pages", []) if p.get("from")} | {("", "목록")}
    out, seen = [], set()
    for p in lr.read(lr.ARCHIVE / slug / "pages.json", {}).get("pages", []):
        k = key(p["url"])
        if k not in have and k not in seen:
            seen.add(k)
            out.append(p)
    return out


def note_of(pages):
    return f"빠진 페이지 {len(pages)}장 — 보관함 녹화를 꼴마다 한 장으로 넓혀 새로 잡혔다. 첫 판처럼 새로 짓는다(이미 있는 장은 그대로, 이미 지은 장과 같은 꼴이면 짓지 않고 meta gaps 에 「같은 꼴: <그 장>」 한 줄): " + " · ".join(f"{p.get('type')} {p['url']}" for p in pages)


def enqueue(slug, pages):
    """백필 줄에 넣는다 — 하는 중이면 False(나중에 다시)"""
    with locked():
        u = lr.read(lr.UPGRADE, [])
        e = next((x for x in u if x["slug"] == slug), None)
        if e and e.get("status") == "working":
            return False
        if e and "빠진 페이지" in (e.get("note") or ""):
            return True
        if e and e.get("status") == "wait":
            e["note"] = f"{e.get('note', '')} · {note_of(pages)}"
        else:
            if e:
                u.remove(e)
            e = {"slug": slug, "status": "wait", "job": "redo", "note": note_of(pages), "was": e and {k: e.get(k) for k in ("job", "status", "note")}}
            # 빠진 장 짓기가 다듬기보다 먼저 — 앞서 넣은 빠진 페이지 줄 뒤, 나머지 기다림 앞.
            # 사람이 바로 해 달라고 한 줄(pin)은 그보다 앞에 둔다 — 여기서 1분마다 앞에 끼워 plumegame 게임 본편이 넣은 지 네 시간 만에 33번째로 밀렸다
            at = next((i for i, x in enumerate(u) if x.get("status") == "wait" and not x.get("pin") and not (x.get("note") or "").startswith("빠진 페이지")), len(u))
            u.insert(at, e)
            # 앞 작업이 남긴 빈 자리가 있으면 지휘 todo 가 이 곳을 건너뛴다 — 11-18 에 다시 넣은 167곳이 그렇게 엿새를 묵었다
            lr.release("backfill", [slug])
        lr.write(lr.UPGRADE, u)
    return True


def mark_done(slug):
    with locked(), DONE.open("a") as f:
        f.write(slug + "\n")


def todo():
    done = set(DONE.read_text().split()) if DONE.exists() else set()
    ok = []
    for f in sorted(lr.CARDS.glob("*.json")):
        c = lr.read(f, {})
        if c.get("status") == "ok" and (lr.ARCHIVE / f.stem / "pages.json").exists():
            ok.append(f.stem)
    order = [q["slug"] for q in lr.read(lr.QUEUE, [])]
    pos = {s: i for i, s in enumerate(order)}
    ok = [s for s in ok if s not in done and (not only or s in only)]
    ok.sort(key=lambda s: ((lr.LIB / s / "meta.json").exists(), pos.get(s, 1 << 30), s))
    return [s for i, s in enumerate(ok) if i % wn == wi]


def sync():
    r = lr.run(["node", "_study/sites-sync.cjs"], timeout=3600)
    log(f"보관함 밀기 — {(r.stdout + r.stderr).strip()[-120:]}")


def main():
    later, n = [], 0
    for slug in todo():
        before = len(lr.read(lr.ARCHIVE / slug / "pages.json", {}).get("pages", []))
        t0 = time.time()
        r = lr.run([*lr.SLOT, "node", "_study/archive.cjs", "--pages", slug], timeout=3600)
        after = len(lr.read(lr.ARCHIVE / slug / "pages.json", {}).get("pages", []))
        tail = (r.stdout + r.stderr).strip().splitlines()[-1:] or [""]
        if r.returncode or "실패" in tail[0]:
            log(f"{slug} 녹화 실패 — {tail[0][:160]}")
            continue
        line = f"{slug} 하위 {before}→{after}장 · {round(time.time() - t0)}s"
        if (lr.LIB / slug / "meta.json").exists() and (miss := missing(slug)):
            if enqueue(slug, miss):
                line += f" · 빠진 페이지 {len(miss)}장 백필로"
            else:
                later.append(slug)
                line += f" · 빠진 페이지 {len(miss)}장 — 하는 중이라 나중에"
        log(line)
        if slug not in later:
            mark_done(slug)
        n += 1
        if n % SYNC_EVERY == 0:
            sync()
    # 하는 중이던 곳 — 끝나 닫힐 때까지 기다렸다가 넣는다
    while later:
        time.sleep(600)
        for slug in list(later):
            miss = missing(slug)
            if not miss or enqueue(slug, miss):
                log(f"{slug} 빠진 페이지 백필로(미뤘던 것)")
                mark_done(slug)
                later.remove(slug)
    sync()
    log("끝")


if __name__ == "__main__":
    main()
