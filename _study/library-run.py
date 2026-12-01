#!/usr/bin/env python3
# 맥미니에서 library 짓기 줄을 돌린다 — 일감을 학생에게 맡기고, 학생이 done 을 올리면 게이트를 거쳐 칸을 닫고 다음 학생을 세운다.
# 일감은 우선(sites add 로 들어온 곳) > 새로 짓기(teardowns/queue.json) > 백필(teardowns/upgrade.json, _study/library-upgrade-brief.md 가 있을 때만) 순.
# 맡길 곳은 지휘가 먼저 mkdir 로 잡아 지시서 머리에 적는다 — 둘이 같은 곳을 못 잡고, 게이트가 어느 곳을 볼지 안다.
# --target 은 상한이다. 메모리 여유 30%·디스크 여유 20G 이상일 때만 한 바퀴에 한 명씩 세우고, 돌던 학생은 끊지 않는다. 우선은 정원이 차 있어도 한 명 더.
# 디스크 여유가 모자라면 다 지은 곳의 /tmp 사본부터 치우고 다시 잰다.
# 학생 칸을 닫을 때마다 API 서버에 바로 민다(뒤에서, 겹치지 않게) — 다른 기기는 API 로 꺼내 쓴다.
# 새로 짓기와 백필이 둘 다 남아 있으면 정원(우선 학생 빼고)을 나눈다 — 백필 몫은 --upgrade-share(버림), 새로 짓기는 나머지. 한쪽이 비면 다른 쪽이 다 쓴다.
# 사람이 봐야 할 일(실패·막힘·승인 대기가 오래 감)이 생기면 기록을 남기고 멈춘다. 고친 뒤 다시 실행하면 이어 간다(맡긴 곳·게이트 횟수는 state 파일에).
# 지휘는 하나만 돈다 — 돌고 있는데 또 띄우면 앞 지휘가 칸을 그대로 두고 물러난다(sites add 가 --target 0 으로 띄운 것을 grow.py 가 이어받는 길).
#
#   python3 _study/library-run.py [--target 2] [--interval 90] [--upgrade-share 0.5]
#
# 기록: _study/library-run.log (사람이 읽는 줄), _study/library-run.jsonl (done 보고 원문과 게이트 결과)

import fcntl, json, os, re, shutil, subprocess, sys, time, traceback
from contextlib import contextmanager
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
sys.path.insert(0, str(HERE))
from grow import run  # noqa: E402

LIB, ARCHIVE, CARDS = ROOT / "library", HERE / "archive", ROOT / "teardowns/cards"
TMP = Path("/private/tmp")
QUEUE, UPGRADE = ROOT / "teardowns/queue.json", ROOT / "teardowns/upgrade.json"
LOG, DONE, STATE = HERE / "library-run.log", HERE / "library-run.jsonl", HERE / "library-run.state.json"
LOCK, CLAIMS = HERE / "library-run.lock", HERE / "upgrade-claims"
BRIEF, UPGRADE_BRIEF = HERE / "library-brief.md", HERE / "library-upgrade-brief.md"
# 3D 규칙(모델·텍스처·셰이더를 옮김)으로 맡긴 곳 — 대기열 칸 rule: "3d". 3D 장면을 세 폭으로 재는 헤드리스 브라우저가 메모리를 많이 먹어 한 번에 둘까지, 한 학생에 하나
BRIEF_3D, MAX_3D = HERE / "library-brief-3d.md", 2
PROBE, SWEEP = ROOT / "tools/motion-probe.cjs", ROOT / "tools/cursor-sweep.cjs"
DEPLOY, PUSH_LOG = ROOT / "tools/library-api-deploy.sh", HERE / "library-api-push.log"
SLOT = ("sh", "tools/browser-slot.sh")
MACHINE, ROOM = os.environ.get("REW_MACHINE") or os.uname().nodename.split(".")[0], "라이브러리"
arg = lambda n, d: sys.argv[sys.argv.index(f"--{n}") + 1] if f"--{n}" in sys.argv else d
TARGET, INTERVAL, SHARE = int(arg("target", "2")), int(arg("interval", "90")), float(arg("upgrade-share", "0.5"))
KINDS = {"priority": "우선", "new": "새로 짓기", "backfill": "백필"}
# 한 학생이 맡는 곳 수 — 우선은 사람이 기다리고 있어서 하나만
PER = {"priority": 1, "new": 2, "backfill": 2}
# 커서 백필은 원본 수치를 읽고 WebGL 반응을 새로 짜야 해서 한 곳에 한두 시간 — 한 학생에 한 곳
# 게이트 마저 넘기기는 두 번 고치고도 못 넘은 곳이라 걸린 줄이 수십~백여 줄 — 앞 학생은 둘을 맡다 컨텍스트를 다 썼다(alivio-rent-jp)
# 다시 짓기(redo)는 앞 학생이 받아들임·gaps 로 덮고 넘긴 원본 효과를 짓는 일 — 한 곳의 빠진 것이 여럿이라 하나씩
# 시범(pilot)은 새 규칙(원본 코드·서체를 옮김)으로 library/_pilot-<slug>/ 에 한 벌을 따로 지어 옛 사본과 견주는 일
JOB_PER = {"cursor": 1, "gate": 1, "redo": 1, "pilot": 1}
# 기준선 없이 걸린 줄 전부를 보고 커서 쓸기도 다시 보는 일 — 원래 걸려 있던 줄이나 덮어 둔 줄을 고치는 것이 일이다
FULL_GATE = ("gate", "redo", "pilot")
GATE_TRIES = 2
# 한 곳을 못 끝낸 failed 는 그 곳만 걸림으로 두고 넘어간다 — 잇따르면 도구가 깨졌을 수 있어 멈춘다
FAIL_STOP = 3
# 디스크 문턱은 학생들이 실제로 쓰는 자리(/tmp 사본 합 1~3G, 다 지은 곳은 sweep_tmp 가 치움)보다 넉넉하면 된다 —
# 30G 였을 때 맥미니의 다른 일(카사텀 미리보기 빌드·학생 대화 기록 등)이 늘어 여유가 24~28G 에 머물자 하루 가까이 아무도 못 세웠다
FREE_MIN, FREE_LOW, DISK_MIN_GB = 30, 15, 20
STUCK_MS = 15 * 60 * 1000
# 프롬프트에서 쉬는 것(백그라운드 작업 알림을 기다리는 중 포함)은 정상 — 그 밖의 대기 사유가 오래 가면 승인·질문으로 본다
RESTING = ("idle prompt", "mod idle")
IDLE_MS = 40 * 60 * 1000
NUDGE_MS = 10 * 60 * 1000
NUDGE = "보드에 done 기록이 안 보인다. 맡은 곳을 다 끝냈으면 kasaterm-cli done succeeded \"$(python3 -I _study/library-count.py)\" 로 한 번 더 올리고 다음 곳은 잡지 마. 아직이면 이어서 해."
HEAD = {
    "priority": "지휘가 맡긴 곳(우선 — 사람이 바로 지어 달라고 했다): {slugs}. library/<slug> 는 지휘가 이미 잡아 두었으니 아래 「잡기」는 건너뛰고 이 한 곳만 한다.",
    "new": "지휘가 맡긴 곳: {slugs}. library/<slug> 는 지휘가 이미 잡아 두었으니 아래 「잡기」는 건너뛰고 이 곳들만 한다.",
    "backfill": "지휘가 맡긴 곳(백필): {slugs}. 아래 지시서대로 이 곳들만 손본다.",
}
GATE_NOTE = "done 을 올리면 지휘가 닫기 전에 게이트(library-lint <slug>·--fx, 새 부품 fx-check, motion-probe --gate <slug> --full(폰 390·태블릿 834·데스크톱 1440 세 폭 × 페이지마다 --site 로 다 잰 결과), 새로 짓기·커서 백필은 cursor-sweep --gate <slug>)를 돌린다. 걸리면 걸린 줄이 tell 로 오니 고치고 done 을 다시 올린다. 원본이 사라졌으면(주차·404) teardowns/cards/<slug>.json 을 status unreachable + reason 으로 바꾸고 succeeded 로 올린다 — 게이트가 그곳은 건너뛴다."
RESUME = "앞 학생의 칸이 끊겨(사용 한도·앱 재시작) 이 곳들을 넘겨받는다. library/<slug> 에 이미 지은 것과 gaps 기록부터 읽고 남은 것만 이어서 한다 — 처음부터 다시 짓지 않는다.\n\n"
FIX = "게이트 걸림({n}/{of}) — 아래를 고치고 kasaterm-cli done succeeded \"$(python3 -I _study/library-count.py)\" 를 다시 올려라(마지막 답도 그 한 줄만). 다른 곳은 잡지 마.\n\n"
ENTRY = re.compile(r"[\w.-]+-\d+ · ")


def log(msg):
    line = f"{time.strftime('%m-%d %H:%M')} {msg}"
    print(line, flush=True)
    with LOG.open("a") as f:
        f.write(line + "\n")


def sh(*cmd, inp=None):
    return subprocess.run(cmd, input=inp, capture_output=True, text=True, timeout=300)


def read(path, default):
    try:
        return json.loads(path.read_text())
    except FileNotFoundError:
        return default


def write(path, obj, indent=1):
    # 학생·grow.py·sites 가 같은 파일을 읽으니 반쯤 쓴 것을 보지 않게 바꿔 끼운다
    tmp = path.with_name(f".{path.name}.{os.getpid()}")
    tmp.write_text(json.dumps(obj, ensure_ascii=False, indent=indent))
    os.replace(tmp, path)


@contextmanager
def queue_lock():
    # grow.py·intake.py 와 같은 잠금 — 잡은 뒤 다시 읽은 위에 보탠다
    with open(QUEUE.with_suffix(".lock"), "w") as f:
        fcntl.flock(f, fcntl.LOCK_EX)
        yield


def queue():
    """대기열과, 우선 곳을 맨 앞에 되돌렸는지. 카드에 priority 가 있는(sites add 로 들어온) 곳이 우선 표시째 대기열에 없으면 맨 앞에 넣는다 —
    처음 읽은 대기열을 몇 시간 뒤 통째로 쓰는 grow.py(10-29 잠금 이전 판)가 지운 것을 되돌린다."""
    pri = {}
    for f in CARDS.glob("*.json"):
        c = read(f, {})
        if c.get("priority") and c.get("status") == "ok":
            pri[c["slug"]] = c
    missing = lambda q: [s for s in pri if s not in {e["slug"] for e in q if e.get("priority")}]
    q = read(QUEUE, [])
    if not missing(q):
        return q, False
    with queue_lock():
        q = read(QUEUE, [])
        want, old = missing(q), {e["slug"]: e for e in q}
        front = [{**old.get(s, {}), "slug": s, "url": pri[s]["url"], "source": pri[s].get("source", "sites add"), "priority": True, "note": pri[s].get("note", "")} for s in want]
        q = front + [e for e in q if e["slug"] not in want]
        write(QUEUE, q)
    return q, bool(want)


def todo(q):
    """아직 아무도 안 잡은 곳 — 종류별로 맡길 차례대로"""
    def ready(slug):
        return read(CARDS / f"{slug}.json", {}).get("status") == "ok" and (ARCHIVE / slug / "pages.json").exists() and not (LIB / slug).exists()

    back = [u["slug"] for u in read(UPGRADE, []) if u.get("status") == "wait" and not (CLAIMS / u["slug"]).exists()] if UPGRADE_BRIEF.exists() else []
    return {
        "priority": [e["slug"] for e in q if e.get("priority") and ready(e["slug"])],
        "new": [e["slug"] for e in q if not e.get("priority") and ready(e["slug"])],
        "backfill": back,
    }


def rule3d(q):
    return {e["slug"] for e in q if e.get("rule") == "3d"}


def job_of(slug):
    return next((u.get("job", "type") for u in read(UPGRADE, []) if u["slug"] == slug), "type")


def claim(kind, slugs, three=frozenset()):
    # 학생이 mkdir 로 잡던 자리를 지휘가 먼저 잡는다 — 이미 있으면 누가 잡은 것이니 다음 곳
    base = CLAIMS if kind == "backfill" else LIB
    base.mkdir(exist_ok=True)
    per = PER[kind]
    if kind == "new" and slugs:
        # 3D 곳은 지시서가 달라 보통 곳과 한 학생에게 섞지 않는다
        slugs = [s for s in slugs if (s in three) == (slugs[0] in three)]
        per = 1 if slugs[0] in three else per
    if kind == "backfill" and slugs:
        # 한 학생에게는 같은 일(서체·커서 …)만 — 지시서가 일마다 다르다
        jobs = {u["slug"]: u.get("job", "type") for u in read(UPGRADE, [])}
        job = jobs.get(slugs[0], "type")
        slugs, per = [s for s in slugs if jobs.get(s, "type") == job], JOB_PER.get(job, per)
    got = []
    for s in slugs:
        if len(got) == per:
            break
        try:
            (base / s).mkdir()
        except FileExistsError:
            continue
        got.append(s)
    return got


def release(kind, slugs):
    for s in slugs:
        try:
            # 빈 자리만 푼다 — 학생이 뭘 썼으면 그대로 둔다
            ((CLAIMS if kind == "backfill" else LIB) / s).rmdir()
        except OSError:
            pass


def mark(slugs, status, who=None):
    u = read(UPGRADE, [])
    for e in u:
        if e["slug"] in slugs:
            e.update(status=status, who=who)
    write(UPGRADE, u)


def brief(kind, slugs, q):
    head = HEAD[kind].format(slugs=", ".join(slugs))
    notes = [f"- {e['slug']}: {e['note']}" for e in (read(UPGRADE, []) if kind == "backfill" else q) if e["slug"] in slugs and e.get("note")]
    if notes:
        head += "\n요구(꼭 맞출 페이지·호버·장면 — 이것부터 맞춘다):\n" + "\n".join(notes)
    body = BRIEF.read_text()
    if kind == "backfill":
        own = HERE / f"library-upgrade-brief-{job_of(slugs[0])}.md"
        body = (own if own.exists() else UPGRADE_BRIEF).read_text()
    elif set(slugs) & rule3d(q):
        body = BRIEF_3D.read_text() + body
    return f"{head}\n{GATE_NOTE}\n\n{body}"


def fx_stamp():
    # 다른 학생이 부품 폴더에 쓰고 지우는 사이에 훑으면 목록에 있던 파일이 stat 전에 사라진다
    def mtime(f):
        try:
            return f.stat().st_mtime if f.is_file() else 0
        except OSError:
            return 0
    fx = LIB / "_fx"
    return {d.name: max((mtime(f) for f in d.rglob("*")), default=0) for d in (fx.iterdir() if fx.exists() else []) if d.is_dir()}


def gate(st):
    """맡긴 곳이 끝 조건을 지켰나 — 걸린 것마다 머리 줄 + 출력(빈 목록이면 통과)"""
    bad = []

    def check(label, *cmd, timeout=900):
        r = run(list(cmd), timeout=timeout)
        if r.returncode:
            # 받아들임 줄은 고칠 것이 아니다 — 이유가 길어 끝 1500자를 다 차지하자 걸린 줄이 잘려 학생이 빈 요청을 받았다(mampei-co-jp).
            # 요소 글에 든 줄바꿈으로 한 줄이 여러 줄로 찍히니(tanakahome-jp 「TOP⏎HOME」) 다음 페이지 머리 줄까지를 한 덩이로 뺀다
            keep, drop = [], False
            for l in (r.stdout + r.stderr).strip().splitlines():
                if l.startswith("받아들임"):
                    drop = True
                elif ENTRY.match(l) or l.startswith("["):
                    drop = False
                if not drop:
                    keep.append(l)
            out = "\n".join(keep)
            if len(out) > 2500:
                out = out[:2500].rsplit("\n", 1)[0] + f"\n… {out[2500:].count(chr(10)) + 1}줄 더 — 위 명령을 직접 돌려 전부 본다"
            bad.append(f"[{label}] {' '.join(cmd)}\n{out}")

    # 마리의 도구가 아직 없거나 --gate 를 모르는 판이면 그 칸만 건너뛴다(종료 코드 0 통과 · 1 걸림 · 2 결과 없음)
    probe = PROBE.exists() and "--gate" in PROBE.read_text()
    if not probe:
        log(f"probe 없음 — {', '.join(st['slugs'])} 의 motion-probe 칸은 건너뜀")
    for s in st["slugs"]:
        # 원본이 주차 페이지로 바뀐 곳(genius-design)은 지을 디자인이 없다 — 그 곳 때문에 다 지은 짝까지 failed 로 닫혔다
        card = read(CARDS / f"{s}.json", {})
        if card.get("status") == "unreachable":
            log(f"게이트 건너뜀 {s} — 카드가 unreachable: {str(card.get('reason'))[:120]}")
            # 지휘가 잡아 둔 빈 폴더가 남으면 라이브러리에 meta 없는 곳으로 섞인다 — 비었을 때만 치운다
            try:
                (LIB / s).rmdir()
            except OSError:
                pass
            continue
        if not (LIB / s / "meta.json").exists():
            bad.append(f"[끝] library/{s}/meta.json 이 없다")
        check("lint", "node", "tools/library-lint.cjs", s)
        if probe and "base" in st:
            # 서체만 고치는 백필이 처음 지을 때부터 걸려 있던 움직임 줄 탓에 두 번 걸리고 failed 로 끝나 22곳이 멈췄다 — 새로 생긴 줄만 센다
            code, now_fails = probe_fails(s)
            new = sorted(now_fails - set(st["base"].get(s, [])))
            if code == 2 or new:
                bad.append(f"[motion-probe] node tools/motion-probe.cjs --gate {s} — 백필 뒤 새로 걸린 줄\n" + ("\n".join(new) or "비교 결과 없음"))
        elif probe and st.get("kind") == "backfill" and job_of(s) == "redo" and st.get("full"):
            # 옛 규칙으로 손으로 짠 사본은 세 폭을 다 재면 구조 차이로 수백~천여 줄이 걸려(ottoobjects 1680·millemannwines 401) 0 은 못 닿는다 —
            # 학생이 처음 다 잰 걸림(기준선)보다 걸린 수가 늘었거나 아직 안 잰 칸이 있으면 건다. 줄마다 견주지 않고 수로 본다 —
            # 빠진 장치를 지으면 새 요소끼리 짝이 지어져 처음 보는 줄이 생긴다(pda-archi-en 789→663 으로 줄었는데 「새 줄 108」로 걸렸다)
            code, now_fails = probe_fails(s, full=True)
            basef = HERE / "probe" / s / "baseline.txt"
            if not basef.exists():
                bad.append(f"[motion-probe] 기준선 없음 — 세 폭을 처음 다 잰 직후(고치기 전) node tools/motion-probe.cjs --gate {s} --full > _study/probe/{s}/baseline.txt 를 남겨야 늘어난 줄을 가린다")
            else:
                base = fail_keys(basef.read_text())
                cover = sorted(k for k in now_fails if " · 재기 " in k)
                # 녹화를 꼴마다 한 장으로 넓혀 새로 짓는 장은 기준선이 없다 — 그 장은 새로 짓는 곳과 같은 선(막는 줄 0)으로, 수는 원래 있던 장만 센다
                p0 = set(st.get("pages0", {}).get(s, []))
                page = lambda k: (m := re.match(r"([\w.-]+)-\d+ · ", k)) and m.group(1)
                old = {k for k in now_fails if not p0 or page(k) in p0}
                new_hard = sorted(k for k in now_fails - old if blocks(k))
                if code == 2 or cover or len(old) > len(base) or new_hard:
                    bad.append(f"[motion-probe] node tools/motion-probe.cjs --gate {s} --full — 걸림 기준선 {len(base)} → 지금 {len(old)}" + (f", 안 잰 칸 {len(cover)}" if cover else "") + (f", 새 장 막는 줄 {len(new_hard)}" if new_hard else "") + "\n" + ("\n".join(cover or new_hard[:40] or sorted(old - base)[:40]) or "비교 결과 없음"))
        elif probe and st.get("full") and (st.get("kind") != "backfill" or job_of(s) == "gate"):
            # 게이트 마저 넘기기도 같은 선으로 본다. 옛 규칙으로 처음 짓는 곳은 세 폭·스크롤·휠·드래그까지 다 재면 백~이백 줄이 남아 두 번 고쳐도 0 에 못 닿는다(jibie 137·willstyle 218·souvenir 99) —
            # 다 재게는 하되 막는 것은 데스크톱 손 반응·세 폭의 화면 모양·안 잰 칸만. 나머지 수는 기록에 남겨 새 규칙으로 다시 지을 곳을 고르는 데 쓴다
            r = run(["node", str(PROBE), "--gate", s, "--full"], timeout=600)
            # 세 폭이 다 통과하면 「<slug>: a · b · c 모두 통과」 한 줄만 찍혀 걸린 줄처럼 보인다(future-human-de 가 통과하고도 두 번 돌려보내졌다)
            ents = fail_entries(r.stdout) if r.returncode == 1 else []
            hard = [e for e in ents if blocks(e)]
            if r.returncode == 2 or hard:
                out = "\n".join(hard)
                if len(out) > 2500:
                    out = out[:2500].rsplit("\n", 1)[0] + f"\n… {len(hard)}줄 중 앞부분 — 위 명령을 직접 돌려 전부 본다"
                bad.append(f"[motion-probe] node tools/motion-probe.cjs --gate {s} --full — 막는 줄(데스크톱 로더·호버·클릭·넘김, 세 폭 화면 모양, 안 잰 칸)\n" + (out or "비교 결과 없음"))
            elif ents:
                log(f"게이트 참고 — {s}: 막지 않는 줄 {len(ents)}(스크롤·휠·드래그·폰·태블릿 손 반응)")
        elif probe:
            check("motion-probe", *SLOT, "node", "tools/motion-probe.cjs", "--gate", s, *(["--full"] if st.get("full") else []), timeout=3600)
        # 커서가 움직이는 동안만 생기는 그림 반응(입자 끌림·화면 물결)은 위 둘로 못 본다 — 새로 짓는 곳과 커서 백필은 쓸기 비교를 통과해야 한다.
        # 저장된 결과만 읽어 브라우저 자리가 필요 없다(결과가 없으면 2 로 걸려 재라는 줄이 간다)
        if SWEEP.exists() and (st.get("kind") != "backfill" or job_of(s) in ("cursor", *FULL_GATE)):
            check("cursor-sweep", "node", "tools/cursor-sweep.cjs", "--gate", s)
    # 학생이 일하는 동안 생기거나 바뀐 부품만 본다(같은 때 일한 다른 학생 것이 섞일 수는 있다) — 전체를 보면 남이 깬 부품 때문에 모두가 걸린다
    now, before = fx_stamp(), st.get("fx", {})
    # 바뀐 부품 가운데 출처(fx.json from)에 맡은 곳이 든 것만 — 같은 때 다른 학생이 짓던 부품이 걸려 커서 백필 두 곳(aave·soliciabrown)이 제 일은 다 하고도 게이트에 멈췄다
    def mine(name):
        try:
            return bool({f.get("slug") for f in json.loads((LIB / "_fx" / name / "fx.json").read_text()).get("from", [])} & set(st["slugs"]))
        except (OSError, ValueError, AttributeError):
            # fx.json 을 아직 안 쓴 짓는 중 부품은 맡은 곳 페이지가 쓰는지로 가른다 — 모두 내 것으로 치자 다른 학생(twomuch-studio)이
            # 짓던 pulse-blink-hover 의 lint 가 세이아 게이트에 걸렸다
            hit = re.compile(rf"(?<![\w-]){re.escape(name)}(?![\w-])")
            return any(hit.search(p.read_text(errors="ignore")) for s in st["slugs"] for p in (LIB / s).glob("*.html"))
    parts = sorted(n for n in now if before.get(n) != now[n] and mine(n))
    if parts:
        check("fx lint", "node", "tools/library-lint.cjs", "--fx", *parts)
        check("fx-check", *SLOT, "node", "tools/library-fx-check.cjs", *parts, timeout=3600)
    return bad


def probe_fails(slug, full=False):
    """motion-probe --gate 의 (종료 코드, 걸린 줄 자리 집합). 저장된 비교만 읽어 브라우저 자리가 필요 없다.
    값은 잴 때마다 흔들리고, 「채용」→「Careers」처럼 백필이 바꾼 글과 그 탓에 밀린 좌표가 이름표에 들어 있어 셋 다 빼고 맞춘다"""
    r = run(["node", str(PROBE), "--gate", slug, *(["--full"] if full else [])], timeout=300)
    return r.returncode, fail_keys(r.stdout) if r.returncode == 1 else set()


def fail_entries(text):
    # 요소 글에 줄바꿈이 든 이름표(「About us⏎About us」)는 한 항목이 두 줄로 찍힌다 — 다음 항목 머리까지를 한 덩이로 묶어야
    # 받아들임 항목의 둘째 줄이 걸린 줄로 잘못 세어지지 않는다(foodnia-co-jp 가 지울 수 없는 한 줄로 막혔다)
    entries = []
    for l in text.splitlines():
        if not entries or ENTRY.match(l) or l.startswith("받아들임"):
            entries.append(l)
        else:
            entries[-1] += "⏎" + l
    return [e for e in entries if " · " in e and not e.startswith("받아들임")]


def fail_keys(text):
    return {norm_fail(e) for e in fail_entries(text)}


BLOCKING_DESKTOP = ("로더", "호버 들어감", "호버 나감", "클릭", "페이지 넘김")


def blocks(entry):
    """옛 규칙으로 처음 짓는 곳의 게이트를 막는 줄인가 — 데스크톱 손 반응·세 폭의 화면 모양·안 잰 칸"""
    m = re.match(r"[\w.-]+-(\d+) · (.*)", entry)
    if not m:
        return True
    width, rest = m.groups()
    return rest.startswith(("재기", "화면 모양")) or (width == "1440" and rest.startswith(BLOCKING_DESKTOP))


def norm_fail(line):
    return re.sub(r"@-?\d+,-?\d+", "@", re.sub(r"「[^」]*」", "「」", line.rsplit(" · ", 1)[0]))


def headroom():
    """새 학생을 세울 여유 — (세워도 되나, 메모리 여유 %, 디스크 여유 G)"""
    m = re.search(r"free percentage:\s*(\d+)%", sh("memory_pressure").stdout)
    free = int(m.group(1)) if m else 0
    disk = shutil.disk_usage(ROOT).free // 2**30
    return free >= FREE_MIN and disk >= DISK_MIN_GB, free, disk


def sweep_tmp(state):
    """다 지은 곳의 /tmp 사본(학생이 풀어 둔 원본·측정 사본)을 치운다 — 몇백 곳이면 십몇 G 가 쌓여 디스크 여유를 막는다. 치운 개수"""
    done = {p.name for p in LIB.iterdir() if (p / "meta.json").exists()}
    # 백필은 다 지은 곳을 다시 손본다 — 지금 맡겨 둔 곳은 다 지었어도 남긴다. 닫힌 학생 것까지 남기자 한 번 맡긴 곳은 영영 안 치워져 /tmp 가 6G 쌓였다
    busy = {s for v in state.values() if not v.get("closed") for s in v.get("slugs", [])}
    mine = lambda n, s: n in (f"lib-{s}", f"{s}-har") or n.startswith((f"lib-src-{s}", f"lib-{s}-"))
    k = 0
    for p in TMP.iterdir():
        if p.is_symlink() or not p.is_dir() or any(mine(p.name, s) for s in busy) or not any(mine(p.name, s) for s in done):
            continue
        shutil.rmtree(p, ignore_errors=True)
        k += 1
    return k


def board():
    r = sh("kasaterm-cli", "board", "--all")
    return [p for p in json.loads(r.stdout)["result"]["panes"] if p.get("machine_label") == MACHINE]


def panes(state=None):
    # 앱이 재시작하며 칸마다 「이어서 해」를 넣을 때 칸 제목도 그 글로 덮는다(0.2.222, 「재시작 뒤 이어서」). 제목만 보면 일하던 학생이
    # 「칸이 사라진 학생」이 되어 같은 곳을 새 학생에게 또 맡겼다(11-13 tbwahakuhodo·dentsu) — 세울 때 적어 둔 세션 ID 로도 찾고 제목을 되돌린다
    by_sid = {v["sid"]: k for k, v in (state or {}).items() if isinstance(v, dict) and v.get("sid") and not v.get("closed")}
    out = []
    for p in board():
        t, k = str(p.get("title") or ""), by_sid.get(p["address"].get("session_id"))
        if k and t != k:
            sh("kasaterm-cli", "rename-window", f"{p['address']['surface_id']}@{MACHINE}", k)
            log(f"제목 되돌림 {p['address']['surface_id']}: 「{t}」 → {k}")
            p["title"] = t = k
        if t.startswith("library-"):
            out.append(p)
    return out


def in_room(p):
    return str(p.get("room_label") or "").startswith(ROOM)


def stray_helpers(state):
    """학생이 일을 나누려고 직접 부른 도우미는 지휘 목록에 없어 학생 칸을 닫아도 남는다 — 11-14 이로하가 부른 히나·마키가
    일을 다 끝내고도 15시간 넘게 메모리를 쥐고 있어 새 학생을 못 세웠다. 부른 세션이 어느 기기 판에도 없고 쉬는 도우미만 고른다"""
    allp = json.loads(sh("kasaterm-cli", "board", "--all").stdout)["result"]["panes"]
    live = {p["address"].get("session_id") for p in allp}
    mine = {v.get("sid") for v in state.values() if isinstance(v, dict)}
    return [p for p in allp if p.get("machine_label") == MACHINE and in_room(p) and p.get("spawned_by")
            and p["spawned_by"] not in live and p["address"].get("session_id") not in mine
            and not str(p.get("title") or "").startswith("library-") and p.get("status") in ("idle", "waiting")]


def usage_limit(sid):
    """학생 화면에 사용 한도 알림이 떠 있으면 풀리는 때 글(없으면 빈 글), 아니면 None"""
    t = sh("kasaterm-cli", "peek", f"{sid}@{MACHINE}").stdout
    if not re.search(r"hit your [\w-]+ limit|Usage limit reached", t):
        return None
    m = re.search(r"resets (?:at )?(\d{1,2}(?::\d\d)?\s*[ap]m)", t)
    return m.group(1) if m else ""


def tell(sid, text):
    t = sh("kasaterm-cli", "tell", f"{sid}@{MACHINE}", "--stdin", inp=text)
    return t.stdout.strip().splitlines()[0][:80] if t.stdout.strip() else t.stderr.strip()[:80]


def room_anchor():
    # 학생이 다 닫혀도 방에 남은 칸(빈 셸 포함)에 기댄다. 방이 없으면 연다 — 맥미니 0.2.143 CLI 는 summon --new-room 을 몰라서 window-new 로 연다
    p = next((p for p in board() if in_room(p)), None)
    if p:
        return p
    r = sh("kasaterm-cli", "window-new", "--on", MACHINE, "--cwd", str(ROOT))
    addr = json.loads(r.stdout)["result"]["address"]
    sh("kasaterm-cli", "rename-window", "--room", addr["surface_id"], ROOM)
    return {"address": addr}


def summon(name, anchor, text):
    # 기기만 주면 그 기기에서 마지막으로 보던 방에 들어간다 — 라이브러리 방 칸의 전체 주소 옆에 세운다
    anchor = anchor or room_anchor()
    # 기본 --cmd auto 는 사용량이 낮은 쪽을 고른다. 지시서는 Claude 도구(Edit·생략 모드)에 맞춰 있고, Codex 로 뜬 학생은
    # 모델 오류로 첫 턴에 서고 칸 제목을 대화 이름으로 바꿔 지휘가 이름으로 못 찾는다(11-11 그렇게 섰다)
    r = sh("kasaterm-cli", "summon", "--cmd", "claude", "--beside", json.dumps(anchor["address"]), "--cwd", str(ROOT), "--name", name, "--json", "--stdin", inp=text)
    try:
        j = json.loads(r.stdout.strip().splitlines()[-1])
    except Exception:
        return None, f"소환 실패 — {(r.stdout + r.stderr).strip()[:200]}"
    for _ in range(3):
        new = next((p for p in panes() if p.get("title") == name), None)
        if new and in_room(new):
            j["sid"] = new["address"].get("session_id")
            return j, None
        if new and anchor:
            sh("kasaterm-cli", "move", f"{new['address']['surface_id']}@{MACHINE}", f"{anchor['address']['surface_id']}@{MACHINE}")
        time.sleep(10)
    return j, f"{name} 이 라이브러리 방에 안 섰다 — 「{new and new.get('room_label')}」"


def record(p, st, bad):
    with DONE.open("a") as f:
        f.write(json.dumps({"pane": p["address"]["surface_id"], "who": p.get("character"), "title": p.get("title"), "kind": st.get("kind"), "slugs": st.get("slugs"),
                            "outcome": p["done_outcome"], "summary": p.get("done_summary"), "at": p.get("done_at_ms"), "gate": bad}, ensure_ascii=False) + "\n")


def close_out(name, st, bad, who):
    st["closed"] = True
    slugs = st.get("slugs")
    if not slugs:
        log(f"게이트 건너뜀 — {who} 는 맡긴 곳 기록이 없다(이 지휘가 세운 학생이 아님)")
    elif bad:
        log(f"게이트 걸림 — {who} {', '.join(slugs)}: " + " · ".join(b.splitlines()[0][:80] for b in bad))
    else:
        log(f"게이트 통과 — {who} {', '.join(slugs)}")
    if st.get("kind") == "backfill":
        mark(slugs, "gate" if bad else "done", name)
    if slugs:
        push["want"] = True


push = {"want": False, "proc": None, "failed": False}


def push_api():
    """맡긴 곳이 닫히면 API 서버 에 바로 민다 — 다른 기기의 에이전트는 API 로 꺼내 쓰는데, 주기 올리기만으로는 고친 곳이 반나절 늦게 보였다"""
    p = push["proc"]
    if p and p.poll() is None:
        return
    if p:
        push["proc"] = None
        if p.returncode:
            push["want"] = True
            if p.returncode != 75 and not push["failed"]:
                log(f"API 올리기 실패(코드 {p.returncode}) — 다음 바퀴에 다시, {PUSH_LOG.name} 를 본다")
            push["failed"] = p.returncode != 75
        elif push["failed"]:
            push["failed"] = False
            log("API 올리기 다시 됨")
    if push["want"]:
        push["want"] = False
        with PUSH_LOG.open("a") as f:
            f.write(f"{time.strftime('%m-%d %H:%M')} 올리기\n")
            f.flush()
            push["proc"] = subprocess.Popen(["sh", str(DEPLOY)], cwd=ROOT, stdout=f, stderr=subprocess.STDOUT, stdin=subprocess.DEVNULL, start_new_session=True)


def runner_pid():
    """살아 있는 지휘의 pid — 없으면 None"""
    try:
        pid = int((LOCK / "pid").read_text())
        os.kill(pid, 0)
    except (FileNotFoundError, ValueError, ProcessLookupError):
        return None
    except PermissionError:
        pass
    return pid


def take_lock():
    # pid 를 넣은 폴더를 통째로 이름 바꿔 놓는다 — mkdir 뒤 pid 를 쓰기 전 빈 잠금을 남이 죽은 것으로 보고 치우지 않게
    asked = False
    while True:
        mine = HERE / f".library-run.lock.{os.getpid()}"
        mine.mkdir(exist_ok=True)
        (mine / "pid").write_text(str(os.getpid()))
        try:
            os.rename(mine, LOCK)
            return
        except OSError:
            shutil.rmtree(mine, ignore_errors=True)
        pid = runner_pid()
        if pid is None:
            shutil.rmtree(LOCK, ignore_errors=True)
        elif not asked:
            (LOCK / "takeover").write_text(str(os.getpid()))
            log(f"앞 지휘(pid {pid})에게 물러나 달라 했다 — 칸은 이어받는다")
            asked = True
        time.sleep(5)


def drop_lock():
    if runner_pid() == os.getpid():
        shutil.rmtree(LOCK, ignore_errors=True)


def main():
    state, waiting_since, nudged, said, n = read(STATE, {}), {}, {}, None, int(time.time()) % 100000
    limited = {}
    fails = 0
    save = lambda: write(STATE, state)
    log(f"시작 — 상한 {TARGET}명 · 백필 몫 {SHARE}")
    while True:
        if (LOCK / "takeover").exists():
            save()
            log("다음 지휘가 이어받는다 — 칸은 그대로 두고 물러남")
            return 0
        # 카사텀 판이 잠깐 안 받는 일이 있다(디스크가 차서 5분 넘게 멈춤) — 그 한 번 때문에 짓기를 세우지 않고 다음 바퀴에 다시 읽는다
        try:
            ps = panes(state)
        except (subprocess.TimeoutExpired, ValueError, KeyError) as e:
            log(f"판 읽기 실패 — {type(e).__name__}, 다음 바퀴에")
            time.sleep(INTERVAL)
            continue
        now = time.time() * 1000
        active, finished = [], []
        hold = False
        for p in ps:
            sid, name = p["address"]["surface_id"], p.get("title")
            who, st = f"{p.get('character')}({sid})", state.setdefault(name, {})
            resting = p.get("status") == "idle" or p.get("status_reason") in RESTING
            if p.get("done_outcome") and resting:
                key = [sid, p.get("done_at_ms")]
                if st.get("done") != key:
                    st["done"] = key
                    log(f"{who} {p['done_outcome']} — {str(p.get('done_summary'))[:160]}")
                    if p["done_outcome"] != "succeeded":
                        record(p, st, None)
                        fails = fails + 1 if p["done_outcome"] == "failed" else FAIL_STOP
                        if fails >= FAIL_STOP:
                            save()
                            log(f"멈춤: {who} 가 {p['done_outcome']}" + (f"(failed {fails}번 잇따름)" if p["done_outcome"] == "failed" else "") + " — 사람이 볼 것")
                            return 2
                        close_out(name, st, [f"학생이 failed 로 보고 — {str(p.get('done_summary'))[:200]}"], who)
                        st["closed"] = True
                        save()
                        finished.append(p)
                        continue
                    fails = 0
                    try:
                        bad = gate(st) if st.get("slugs") else []
                    except Exception as e:
                        # 게이트 도중 예외 하나에 지휘가 통째로 꺼져(11-16 13:49, baked-design 게이트 중) 닫기·세우기가 다 멈췄다 — 이 학생만 다음 바퀴에 다시 본다
                        log(f"게이트 오류 — {who}: {type(e).__name__}: {str(e)[:200]}, 다음 바퀴에 다시")
                        traceback.print_exc()
                        st.pop("done", None)
                        active.append(p)
                        continue
                    record(p, st, bad)
                    if bad and st.get("tries", 0) < GATE_TRIES:
                        st["tries"], st["told"] = st.get("tries", 0) + 1, now
                        r = tell(sid, FIX.format(n=st["tries"], of=GATE_TRIES) + "\n\n".join(bad)[:4000])
                        log(f"게이트 걸림 {st['tries']}/{GATE_TRIES} {who} — 고치라고 보냄: {r}")
                        save()
                        active.append(p)
                        continue
                    close_out(name, st, bad, who)
                elif st.get("told") and not st.get("closed"):
                    # 고치라고 했는데 done 이 그대로다 — 아직 말을 못 읽었다(고치기 시작하면 판에서 done 이 지워진다)
                    if now - st["told"] < IDLE_MS:
                        active.append(p)
                        continue
                    close_out(name, st, [f"고치라는 말 뒤 {IDLE_MS // 60000}분째 새 보고가 없다"], who)
                st["closed"] = True
                save()
                finished.append(p)
                continue
            # 브라우저 대조 잡은 줄을 서서 한 번에 두 시간 가까이 걸리기도 한다 — 뒤에서 도는 게 있으면 프롬프트에 서 있어도 일하는 중
            if p.get("status") != "working" and not p.get("background"):
                t0 = waiting_since.setdefault(sid, now)
                limit = IDLE_MS if resting else STUCK_MS
                # done 뒤에 백그라운드 작업 알림이 새 턴을 열면 보드의 done 이 지워진다 — 쉴 때마다 다시 올리게 한다(한 학생이 하루에 여러 번 겪는다)
                k = nudged.get(sid, 0)
                # 한도에 걸려 쉬는 학생은 done 을 못 올린다 — 11-16 팀 5시간 한도 때 넷에게 재촉 셋씩이 쌓여 한도가 풀린 뒤 읽힐 뻔했다
                if resting and k < 3 and now - t0 > NUDGE_MS * (k + 1) and usage_limit(sid) is None:
                    nudged[sid] = k + 1
                    log(f"재촉 {k + 1}/3 {who}: {tell(sid, NUDGE)}")
                if now - t0 > limit and (lim := usage_limit(sid)) is not None:
                    # 사용 한도는 풀리면 학생이 저절로 이어 간다 — 멈추면 키우기 루프까지 빠져 한도가 풀려도 아무도 다시 안 띄운다(하루 두 번 그렇게 섰다).
                    # 같은 계정을 쓰는 새 학생도 바로 막히니 그동안 새로 세우지 않는다
                    if limited.get(sid) != lim:
                        limited[sid] = lim
                        log(f"사용 한도 — {who} 가 {lim or '풀릴 때'}까지 쉰다. 멈추지 않고 기다리며 그동안 새로 세우지 않음")
                    hold = True
                    active.append(p)
                    continue
                if now - t0 > limit:
                    save()
                    log(f"멈춤: {who} 가 {limit // 60000}분째 「{p.get('status')} · {p.get('status_reason')}」 — done 없이 쉬거나 승인·질문 대기, 사람이 볼 것")
                    return 3
            else:
                waiting_since.pop(sid, None)
                nudged.pop(sid, None)
                limited.pop(sid, None)
            active.append(p)
        on = {p.get("title") for p in ps}
        for k in [k for k, v in state.items() if v.get("closed") and k not in on]:
            del state[k]
        # 칸이 사라진 학생(사용 한도·앱 재시작으로 닫힘)의 곳은 잡힌 채라 todo 에 다시 안 나온다 — 새 학생이 먼저 이어 짓는다
        orphans = [k for k, v in state.items() if not v.get("closed") and v.get("slugs") and k not in on]

        q, moved = queue()
        if moved:
            r = run(["node", "_study/sites-sync.cjs"], timeout=3600)
            log(f"sites add 로 들어온 곳이 대기열에서 빠져 있어 맨 앞에 되돌리고 보관함을 다시 밀었다 — {(r.stdout + r.stderr).strip()[-120:]}")
        work = todo(q)
        three = rule3d(q)
        if sum(bool(three & set(state.get(p.get("title"), {}).get("slugs", []))) for p in active) >= MAX_3D:
            work["new"] = [s for s in work["new"] if s not in three]
        if not active and not finished and not work["priority"] and not (TARGET and (work["new"] or work["backfill"])):
            save()
            log("할 일이 없다 — 끝")
            return 0
        busy = {k: sum(state.get(p.get("title"), {}).get("kind") == k for p in active) for k in KINDS}
        # 새로 짓기는 바퀴가 돌며 며칠씩 안 마른다 — 둘 다 남았으면 우선 학생을 뺀 정원을 나눠 백필이 굶지 않게
        base = max(TARGET - busy["priority"], 0)
        back_cap = int(base * SHARE) if work["new"] and work["backfill"] else base
        new_cap = base - back_cap if work["new"] and work["backfill"] else base
        room = len(active) < TARGET and not hold
        # 우선은 이미 정원 밖으로 세운 우선 학생이 없으면 정원이 차 있어도 세운다
        can = {"priority": room or not busy["priority"], "new": room and busy["new"] < new_cap, "backfill": room and busy["backfill"] < back_cap}
        orphan = orphans[0] if orphans and room else None
        kind = state[orphan]["kind"] if orphan else next((k for k in KINDS if work[k] and can[k]), None)
        if kind:
            ok, free, disk = headroom()
            if disk < DISK_MIN_GB and (k := sweep_tmp(state)):
                ok, free, after = headroom()
                log(f"디스크 여유 {disk}G — 다 지은 곳의 /tmp 사본 {k}개를 치워 {after}G")
                disk = after
            level = "ok" if ok else "low" if free < FREE_LOW else "disk" if disk < DISK_MIN_GB else "tight"
            if level != said and level != "ok":
                log(f"세우기 {'멈춤' if level == 'low' else '대기'} — 메모리 여유 {free}%(세움 {FREE_MIN}% 이상) · 디스크 여유 {disk}G(세움 {DISK_MIN_GB}G 이상), 돌던 학생은 그대로")
            said = level
            # 한 바퀴에 한 명만 — 막 세운 학생이 메모리를 쓰기 시작한 뒤에 다음을 잰다
            slugs = (state[orphan]["slugs"] if orphan else claim(kind, work[kind], three)) if ok else []
            if slugs:
                n += 1
                name = f"library-{n}"
                # 이어 짓는 학생의 게이트도 앞 학생이 시작한 뒤 바뀐 부품을 다 보게 그때 도장을 물려받는다
                state[name] = {"kind": kind, "slugs": slugs, "at": now, "fx": state[orphan]["fx"] if orphan else fx_stamp()}
                # 세 폭·전체 재기 게이트는 11-16 부터 세운 학생에게만 — 그 전에 세운 학생은 1440 만 재라는 지시를 받았다(이어 짓는 학생은 앞 학생 것을 따른다)
                state[name]["full"] = state[orphan].get("full", False) if orphan else (kind != "backfill" or job_of(slugs[0]) in FULL_GATE)
                if kind == "backfill" and PROBE.exists() and job_of(slugs[0]) not in FULL_GATE:
                    state[name]["base"] = state[orphan].get("base", {}) if orphan else {s: sorted(probe_fails(s)[1]) for s in slugs}
                if kind == "backfill":
                    state[name]["pages0"] = state[orphan].get("pages0", {}) if orphan else {s: [Path(p["file"]).stem for p in read(LIB / s / "meta.json", {}).get("pages", []) if p.get("file")] for s in slugs}
                if kind == "backfill":
                    mark(slugs, "working", name)
                save()
                anchor = next((p for p in active + finished if in_room(p)), None)
                j, err = summon(name, anchor, (RESUME if orphan else "") + brief(kind, slugs, q))
                if err:
                    # 세우지도 못했으면 잡은 자리를 푼다 — 다른 방에라도 섰으면 그 학생이 하고 있으니 둔다. 이어 짓던 곳은 다음 바퀴에 다시 맡긴다
                    if j is None:
                        if not orphan:
                            release(kind, slugs)
                            if kind == "backfill":
                                mark(slugs, "wait")
                        state.pop(name)
                    save()
                    log(f"멈춤: {err}")
                    return 4
                state[name]["sid"] = j.get("sid")
                if orphan:
                    state.pop(orphan)
                save()
                log(f"세움 {name} → {j.get('character')}({j.get('surface')}) · {'이어 짓기 ' + orphan if orphan else KINDS[kind]} {', '.join(slugs)} · 메모리 여유 {free}%")
        # 끝난 칸은 새 학생을 세운 뒤에 닫는다 — 먼저 닫으면 방이 비어 기댈 칸이 없어진다
        for p in finished:
            c = sh("kasaterm-cli", "close", f"{p['address']['surface_id']}@{MACHINE}")
            log(f"닫음 {p['address']['surface_id']}: {(c.stdout or c.stderr).strip()[:120]}")
        try:
            strays = stray_helpers(state)
        except (subprocess.TimeoutExpired, ValueError, KeyError):
            strays = []
        for p in strays:
            c = sh("kasaterm-cli", "close", f"{p['address']['surface_id']}@{MACHINE}")
            log(f"닫음 도우미 {p['address']['surface_id']} {p.get('character')}「{p.get('title')}」 — 부른 학생 칸이 없다: {(c.stdout or c.stderr).strip()[:80]}")
        push_api()
        time.sleep(INTERVAL)


if __name__ == "__main__":
    take_lock()
    try:
        sys.exit(main())
    finally:
        drop_lock()
