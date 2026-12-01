#!/usr/bin/env python3
"""보관 번들에서 원본이 커서를 받는 자리 찾기 — 커서 백필 대기열 고르기와, 학생이 원본 수치를 찾아 읽을 곳 짚기.

  python3 _study/cursor-scan.py <slug…>   곳마다: 셰이더 마우스 uniform·mousemove/pointermove 리스너가 있는 원본 파일 주소와 줄 토막 위치
  python3 _study/cursor-scan.py --list    전체를 갈래로: A 원본 셰이더가 커서를 받음 · B 사이트 코드에 커서 리스너(+clientX) · - 없음
                                          (사본 쪽 리스너 수·uniform 도 같이 — A 인데 사본이 0 이면 거의 빠진 것)

정적 훑기라 B 는 묶음 번들 속 라이브러리 코드(메뉴·툴팁·슬라이더)까지 잡힌다 — 실제 반응은 tools/cursor-sweep.cjs 로 잰다.
원본 코드는 수치(반경·세기·감쇠·되돌아오는 곡선)를 읽는 데만 쓴다. 옮겨 적지 않는다.
"""
import json, pathlib, re, sys, zipfile

ROOT = pathlib.Path(__file__).resolve().parent.parent
LIB, ARC = ROOT / "library", ROOT / "_study/archive"
UNI = re.compile(r"uniform\s+(?:highp\s+|mediump\s+|lowp\s+)?\w+\s+(\w*(?:mouse|pointer|cursor)\w*)", re.I)
LIS = re.compile(r"""["'](?:mousemove|pointermove)["']|onmousemove|onpointermove""")
POS = re.compile(r"\.(?:clientX|pageX|offsetX)\b")
# 파일 이름·주소로 가를 수 있는 라이브러리·분석 스크립트 — 그 안의 리스너는 사이트 반응이 아니다
VENDOR = re.compile(r"gsap|scrolltrigger|lenis|swiper|jquery|three(\.module|\.min|@)|webflow\.|lottie|splide|barba|swup|locomotive|draggable|slick|flickity|keen-slider|typekit|analytics|gtag|googletagmanager|recaptcha|hubspot|cookie|onetrust|cookiebot|clarity|hotjar|facebook|fbevents|intercom|zendesk|youtube|vimeo|player\.|maps\.google|polyfill|sentry|newrelic|datadog", re.I)


def entries(slug):
    for name in ("desktop.har.zip", "pages.har.zip"):
        z = ARC / slug / name
        if not z.exists():
            continue
        try:
            zf = zipfile.ZipFile(z)
            har = json.loads(zf.read("har.har"))
        except Exception:
            continue
        for e in har.get("log", {}).get("entries", []):
            url, c = e["request"]["url"], e["response"].get("content", {})
            f, mime = c.get("_file"), c.get("mimeType", "")
            if not f or not ("javascript" in mime or "html" in mime or url.split("?")[0].endswith((".js", ".mjs", ".html"))):
                continue
            try:
                yield url, zf.read(f).decode("utf-8", "ignore")
            except KeyError:
                continue


def scan(slug):
    uni, lis, where, seen = set(), 0, [], set()
    for url, t in entries(slug):
        if url in seen:
            continue
        seen.add(url)
        u = set(UNI.findall(t))
        if u:
            uni |= u
            where.append(f"셰이더 {','.join(sorted(u))[:80]} · {url[:120]} · 첫 자리 {t.find(sorted(u)[0])}자")
        if VENDOR.search(url):
            continue
        hits = [m.start() for m in LIS.finditer(t) if POS.search(t, max(0, m.start() - 1500), m.end() + 1500)]
        if hits:
            lis += len(hits)
            where.append(f"리스너 {len(hits)} · {url[:120]} · 자리 {', '.join(map(str, hits[:5]))}자")
    return uni, lis, where


def mine(slug):
    lis, uni = 0, set()
    for p in (LIB / slug).glob("*.js"):
        t = p.read_text(errors="ignore")
        lis += len(LIS.findall(t))
        uni |= set(UNI.findall(t))
    return lis, uni


def main(argv):
    if argv[:1] == ["--list"]:
        print("slug\t갈래\t원본uniform\t원본리스너\t사본리스너\t사본uniform")
        for d in sorted(LIB.iterdir()):
            if d.name.startswith("_") or not (d / "meta.json").exists():
                continue
            if not (ARC / d.name).exists():
                print(f"{d.name}\t보관본없음\t\t0\t0\t")
                continue
            u, l, _ = scan(d.name)
            ml, mu = mine(d.name)
            print("\t".join(map(str, (d.name, "A" if u else "B" if l else "-", ",".join(sorted(u))[:80], l, ml, ",".join(sorted(mu))[:60]))))
        return 0
    if not argv:
        print(__doc__.strip())
        return 2
    for slug in argv:
        u, l, where = scan(slug)
        ml, mu = mine(slug)
        print(f"{slug}: 원본 셰이더 uniform {len(u)} · 리스너 {l} | 사본 리스너 {ml} · uniform {','.join(sorted(mu)) or '-'}")
        for w in where:
            print("  " + w)
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
