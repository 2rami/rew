#!/usr/bin/env python3
# 라이브러리를 늘린다 — 갤러리(Web Design Clip 분류·Awwwards·CSS Design Awards·Land-book·recent.design)에서 후보를 모아 자동 분해로 고르고,
# 대기열·카드·보관본까지 만든 뒤 library-run.py 로 넘긴다.
# 작업 사본에서 돈다. 단계마다 이미 된 것은 건너뛰어서, 멈췄다가 다시 돌려도 이어 간다.
#
#   python3 _study/grow.py --batch 11 [--scale 1.0] [--sources wdc,aww,cssda,landbook,recent] [--no-run]
#
# 기록: _study/grow.log

import json, re, subprocess, sys, time, urllib.request
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
LOG = HERE / "grow.log"
arg = lambda n, d: sys.argv[sys.argv.index(f"--{n}") + 1] if f"--{n}" in sys.argv else d
BATCH, SCALE = int(arg("batch", "11")), float(arg("scale", "1.0"))
SOURCES = arg("sources", "wdc,aww,cssda,landbook,recent").split(",")
UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/141 Safari/537.36"
# teardown.cjs 는 그림을 python3 -I 로 묶는데, -I 는 사용자 site-packages 를 안 봐서 시스템 파이썬에선 PIL 이 없다 — Pillow 를 깐 venv 를 앞에 둔다
#   python3 -m venv ~/.venvs/teardown && ~/.venvs/teardown/bin/pip install pillow
ENV = {"PW_CHANNEL": "chrome", "PATH": f"{Path.home()}/.venvs/teardown/bin:{Path.home()}/.local/bin:/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin"}

# 라이브러리에 적은 종류부터 채운다 — (분류, 종류, 고를 수). 후보는 고를 수의 두 배쯤 모아 움직임이 있는 곳을 남긴다
# 첫 바퀴(batch 11~22)로 가게·회사·브랜드가 찼다 — 둘째 바퀴는 얇은 종류와 아직 안 연 분류로 간다
PLAN = [
    ("hospital", "병원·클리닉", 8), ("hotel", "가게", 8), ("estate", "회사", 6), ("interior", "회사", 4),
    ("leisure", "시설", 5), ("travel", "시설", 4), ("local-info", "공공", 5), ("volunteer", "공공", 3),
    ("education", "교육", 6), ("recruit", "채용", 6), ("company", "회사", 8), ("financial", "회사", 4),
    ("internet", "제품", 4), ("web-service", "제품", 4), ("app", "제품", 3), ("auto", "제품", 3),
    ("game", "제품", 4), ("pet", "가게", 4), ("baby-kids", "브랜드", 4), ("stationery", "브랜드", 3),
    ("magazine", "기타", 3), ("art", "행사", 3), ("photo-illust", "포트폴리오", 3), ("design", "에이전시", 4),
    ("wedding", "행사", 3), ("music", "행사", 3), ("movie", "행사", 2),
]

# 분류가 없는 갤러리는 (키, 출처 이름, 종류 힌트, 한 바퀴에 고를 수). 종류는 학생이 카드를 채울 때 정한다
GALLERIES = [("aww", "Awwwards", "?", 30), ("cssda", "CSS Design Awards", "?", 20), ("landbook", "Land-book", "포트폴리오", 20), ("recent", "recent.design", "?", 20)]
NOT_SITE = re.compile(r"(awwwards|cssdesignawards|twitter|x\.com|facebook|instagram|linkedin|pinterest|dribbble|behance|youtube|vimeo|google|apple\.com|tiktok|github|figma|carbonads|buysellads|try\.webflow|framer\.link)")


def log(msg):
    line = f"{time.strftime('%m-%d %H:%M')} {msg}"
    print(line, flush=True)
    with LOG.open("a") as f:
        f.write(line + "\n")


def get(url):
    req = urllib.request.Request(url, headers={"User-Agent": UA})
    with urllib.request.urlopen(req, timeout=30) as r:
        return r.read().decode("utf-8", "replace")


def slugify(url):
    m = re.match(r"https?://(?:www\.)?([^/?#]+)(/[^?#]*)?", url)
    host, p = m.group(1), (m.group(2) or "").strip("/")
    return re.sub(r"[^a-z0-9]+", "-", f"{host}-{p}".lower()).strip("-")[:60]


def wait_mem(min_free=25):
    # 학생들 브라우저 잡과 같은 기준 — 여유가 모자라면 크롬을 더 띄우지 않고 기다린다(자리는 안 잡는다: 학생 줄 뒤에 서면 고르기가 몇 시간 밀린다)
    said = False
    while True:
        r = subprocess.run(["sysctl", "-n", "kern.memorystatus_level"], capture_output=True, text=True)
        free = int(r.stdout.strip() or 100)
        if free >= min_free:
            return
        if not said:
            log(f"메모리 여유 {free}% — {min_free}% 될 때까지 대기")
            said = True
        time.sleep(15)


def run(cmd, timeout=900):
    import os, signal
    # 시간이 넘으면 node 만이 아니라 그 아래 크롬까지 같이 거둔다 — 한 곳이 걸려도 지휘 스크립트는 살아서 다음으로 간다
    p = subprocess.Popen(cmd, cwd=ROOT, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True, errors="replace", env={**os.environ, **ENV}, start_new_session=True)
    try:
        out, err = p.communicate(timeout=timeout)
    except subprocess.TimeoutExpired:
        os.killpg(p.pid, signal.SIGKILL)
        out, err = p.communicate()
        return subprocess.CompletedProcess(cmd, 124, out, f"시간 초과 {timeout}s")
    return subprocess.CompletedProcess(cmd, p.returncode, out, err)


def host_of(url):
    m = re.match(r"https?://([^/?#]+)", url)
    return re.sub(r"^www\.", "", m.group(1).lower()) if m else ""


def gallery(key, known, need):
    # 목록 쪽에는 갤러리 안 상세 주소만 있다 — 상세를 열어 바깥 사이트 주소를 꺼낸다(브라우저로만 열리는 둘은 gallery-list.cjs 로)
    if key in ("landbook", "recent"):
        r = run(["node", "_study/gallery-list.cjs", key, "--want", str(need), "--skip", ",".join(sorted(known))], timeout=1800)
        if r.returncode:
            log(f"갤러리 {key} 못 읽음 — {r.stderr.strip()[-160:]}")
        return [json.loads(l)["url"] for l in r.stdout.splitlines() if l.startswith("{")]
    listing, entry, out = {
        "aww": ("https://www.awwwards.com/websites/?page={}", r'href="(/sites/[a-z0-9-]+)"', r'href="(https?://[^"]+)"[^>]*target="_blank"'),
        "cssda": ("https://www.cssdesignawards.com/website-gallery?page={}", r'href="(/sites/[a-z0-9-]+/\d+/)"', r'href="(https?://[^"]+)"[^>]*class="single-website__thumbnail'),
    }[key]
    base = re.match(r"https://[^/]+", listing).group(0)
    urls, seen, page = [], set(), 1
    while len(urls) < need and page <= 30:
        try:
            details = [d for d in dict.fromkeys(re.findall(entry, get(listing.format(page)))) if d not in seen]
        except Exception as e:
            log(f"갤러리 {key} {page}쪽 못 읽음 — {e}")
            break
        if not details:
            break
        for d in details:
            seen.add(d)
            try:
                found = [u for u in re.findall(out, get(base + d)) if not NOT_SITE.search(host_of(u))]
            except Exception:
                continue
            h = host_of(found[0]) if found else ""
            if h and h not in known:
                known.add(h)
                urls.append(found[0].split("#")[0])
                if len(urls) >= need:
                    break
            time.sleep(0.5)
        page += 1
    return urls


def collect(queue):
    known = {host_of(q["url"]) for q in queue}
    cands = []
    for key, name, kind, want in GALLERIES:
        if key not in SOURCES:
            continue
        got = [{"slug": slugify(u), "url": u, "cat": key, "kind": kind, "src": name} for u in gallery(key, known, int(want * SCALE * 2))]
        known.update(host_of(c["url"]) for c in got)
        cands += got
        log(f"후보 {name} {len(got)}곳")
    for cat, kind, want in PLAN if "wdc" in SOURCES else []:
        need, got, page = int(want * SCALE * 2), [], 1
        while len(got) < need and page <= 8:
            try:
                html = get(f"https://webdesignclip.com/category/{cat}/" + (f"page/{page}/" if page > 1 else ""))
            except Exception as e:
                log(f"분류 {cat} {page}쪽 못 읽음 — {e}")
                break
            for url in dict.fromkeys(re.findall(r'href="(https?://[^"]+)" aria-label="launch"', html)):
                host = re.sub(r"^www\.", "", re.match(r"https?://([^/]+)", url).group(1))
                if host in known:
                    continue
                known.add(host)
                got.append({"slug": slugify(url), "url": url, "cat": cat, "kind": kind, "src": "Web Design Clip"})
            page += 1
        cands += got[:need]
        log(f"후보 {cat}({kind}) {len(got[:need])}곳")
    return cands


def teardown(c):
    out = ROOT / "_study/teardown" / c["slug"]
    if (out / "measure.json").exists():
        m = json.loads((out / "measure.json").read_text())
        return {"libs": m.get("libs", []), "doc": (m.get("widths", {}).get("1440") or {}).get("docHeight") or 0}
    wait_mem()
    r = run(["node", "tools/teardown.cjs", c["url"], "--out", str(out)], timeout=240)
    line = next((l for l in reversed(r.stdout.strip().splitlines()) if l.startswith("{")), None)
    if r.returncode or not line:
        return None
    j = json.loads(line)
    return {"libs": j.get("libs", []), "doc": (j.get("docHeight") or [0])[0] or 0}


def score(t):
    libs = set(t["libs"])
    return 3 * ("gsap" in libs) + ("ScrollTrigger" in libs) + 2 * ("lenis" in libs) + ("three" in libs) + ("barba" in libs) + 0.5 * ("swiper" in libs) + (t["doc"] >= 3000)


def main():
    qf, cards = ROOT / "teardowns/queue.json", ROOT / "teardowns/cards"
    queue = json.loads(qf.read_text())
    mine = [q for q in queue if q.get("batch", 0) >= BATCH]
    if not mine:
        log(f"시작 — batch {BATCH}, 배율 {SCALE}")
        picked = []
        cands = collect(queue)
        for i, c in enumerate(cands, 1):
            t = teardown(c)
            if t:
                c["score"], c["libs"] = score(t), t["libs"]
            log(f"분해 {i}/{len(cands)} {c['slug']} — " + ("못 열림" if not t else f"점수 {c['score']} {t['libs']}"))
        for cat, kind, want in [(k, kd, w) for k, _, kd, w in GALLERIES] + PLAN:
            ok = sorted([c for c in cands if c["cat"] == cat and "score" in c], key=lambda c: -c["score"])
            picked += ok[: int(want * SCALE)]
        for c in picked:
            # 분해 칸은 학생이 짓기 전에 채운다(library-brief.md) — 여기서는 보관본·고르기에 필요한 것만
            card = {"slug": c["slug"], "url": c["url"], "source": c["src"], "status": "ok", "name": c["slug"], "kind": c["kind"],
                    "lang": "ja" if c["src"] == "Web Design Clip" else None, "tech": {"libs": c["libs"]}, "layout": {}, "motion": {}, "signatures": [], "why": "", "auto": True}
            (cards / f"{c['slug']}.json").write_text(json.dumps(card, ensure_ascii=False, indent=2))
        # 고르기는 몇 시간 걸리고 그동안 다른 grow·intake 가 대기열에 쓸 수 있다 — 잠그고 다시 읽은 위에 보탠다
        import fcntl
        with open(qf.with_suffix(".lock"), "w") as lock:
            fcntl.flock(lock, fcntl.LOCK_EX)
            queue = json.loads(qf.read_text())
            have = {q["slug"] for q in queue}
            fresh = [c for c in picked if c["slug"] not in have]
            queue += [{"slug": c["slug"], "url": c["url"], "source": c["src"], "hint": c["kind"], "batch": BATCH + n // 10} for n, c in enumerate(fresh)]
            qf.write_text(json.dumps(queue, ensure_ascii=False, indent=1))
        mine = [q for q in queue if q.get("batch", 0) >= BATCH]
        log(f"골랐다 {len(mine)}곳 — 대기열·카드에 넣음")
    todo = [q["slug"] for q in mine if not (ROOT / "_study/archive" / q["slug"] / "pages.json").exists()]
    log(f"보관본 녹화 {len(todo)}곳")
    for i, slug in enumerate(todo, 1):
        wait_mem()
        r = run(["node", "_study/archive.cjs", slug], timeout=900)
        last = r.stdout.strip().splitlines()[-1][:120] if r.stdout.strip() else r.stderr.strip()[-160:]
        log(f"보관본 {i}/{len(todo)} {slug} — {'건너뜀(' + last + ')' if r.returncode else last}")
    r = run(["node", "_study/sites-sync.cjs"], timeout=3600)
    log(f"보관함 밀기 — {(r.stdout or r.stderr).strip().splitlines()[-1][:160] if (r.stdout or r.stderr).strip() else r.returncode}")
    if "--no-run" in sys.argv:
        return 0
    log("다시 짓기 시작 — library-run.py --target 6")
    import os
    # ssh·nohup 으로 띄우면 카사텀 소켓 주소를 못 물려받는다 — 허브가 쓰는 감싸기(살아 있는 소켓을 골라 줌)를 PATH 앞에 둔다
    wrap = Path.home() / "rew-data/work/rew-hub/scripts/mini"
    env = {**os.environ, "PATH": f"{wrap}:{ENV['PATH']}"}
    return subprocess.call([sys.executable, str(HERE / "library-run.py"), "--target", "6", "--interval", "120"], cwd=ROOT, env=env)


if __name__ == "__main__":
    sys.exit(main())
