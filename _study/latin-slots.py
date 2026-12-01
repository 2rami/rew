#!/usr/bin/env python3
"""라틴 전용 제목 서체 자리에 든 한글 자리글 찾기.

  python3 _study/latin-slots.py <slug…>   곳마다 남은 자리(파일·요소·글)
  python3 _study/latin-slots.py --list    걸린 곳 이름만(백필 대기열 만들기용)

라틴 전용 서체에 한글을 넣으면 짝 한글 서체로 떨어져 원본의 획 대비·폭·기울임이 사라진다 — README 「글은 …」 줄.
CSS 를 정규식으로 읽는 대충 검사다: 선택자 덩어리(태그·클래스·id)를 요소와 조상 순서로 맞추고, 가장 가까운 서체 지정(세기·순서)을 따른다.
남았다고 나와도 원본이 한자·가나였던 자리면 그대로 두는 게 맞다.
"""
import html.parser, json, pathlib, re, sys

HERE = pathlib.Path(__file__).resolve().parent
LIB = HERE.parent / "library"
# 구글 폰트 메타데이터에서 한·중·일 글자가 있는 서체(_study/cjk-families.json) + 기기에 깔린 한·일 서체
CJK = set(json.loads((HERE / "cjk-families.json").read_text()))
CJK_LOCAL = re.compile(r"Apple ?SD|AppleMyungjo|AppleGothic|Hiragino|Yu ?Gothic|Yu ?Mincho|Meiryo|Malgun|Pretendard|SUIT|Nanum|Spoqa|Wanted|Noto (Sans|Serif) (KR|JP|SC|TC|HK)|Gmarket|Paperlogy|MaruBuri", re.I)
HANGUL = re.compile(r"[가-힣]")
VAR = re.compile(r"--kf-font-([\w-]+)\s*:\s*([^;]+);")
RULE = re.compile(r"([^{}]+)\{([^{}]*)\}")
BODY = {"sans", "body", "text", "mono", "ui", "base"}
VOID = {"br", "img", "input", "meta", "link", "hr", "source", "wbr", "area", "col", "embed", "param", "track"}


def latin_vars(theme):
    """첫 서체가 한·중·일 글자를 못 그리는 제목·꾸밈용 --kf-font-* 이름들"""
    out = set()
    for name, val in VAR.findall(theme):
        first = val.split(",")[0].strip().strip("\"'")
        # 본문 서체(sans·mono)는 라틴 서체 뒤 한글 짝으로 떨어지는 게 원래 쓰임이다 — 제목·꾸밈 서체만 본다
        if name in BODY or first.startswith("var(") or first in ("serif", "sans-serif", "monospace", "system-ui", "inherit"):
            continue
        if first not in CJK and not CJK_LOCAL.search(first):
            out.add(name)
    return out


def part(text):
    """선택자 덩어리 하나 → (태그, 클래스 집합, id). 속성·가상 클래스는 버려 더 넓게 맞춘다"""
    text = re.sub(r"\[[^\]]*\]|::?[\w-]+(\([^)]*\))?", "", text)
    tag = re.match(r"^([a-z][a-z0-9]*)", text)
    ids = re.findall(r"#([\w-]+)", text)
    return tag.group(1) if tag else None, set(re.findall(r"\.([\w-]+)", text)), ids[0] if ids else None


def fits(p, el):
    tag, cls, id_ = p
    return (tag is None or tag == el[0]) and cls <= el[1] and (id_ is None or id_ == el[2])


def compounds(css, names):
    """서체를 정하는 규칙의 선택자 — (라틴인가, 끝 덩어리, 조상 덩어리들, 세기, 순서) 목록. 가장 가까운 지정이 이긴다"""
    latin = re.compile(r"var\(--kf-font-(" + "|".join(map(re.escape, names)) + r")\b")
    sets = re.compile(r"(?:^|;)\s*font(?:-family)?\s*:([^;]*)")
    out = []
    for i, (sel, body) in enumerate(RULE.findall(re.sub(r"/\*.*?\*/", "", css, flags=re.S))):
        m = sets.search(body)
        if not m or sel.strip().startswith("@") or m.group(1).strip() in ("inherit", "unset", "initial"):
            continue
        for one in sel.split(","):
            # ::after 의 서체는 그 요소 글에 안 간다 — 「.map::after」가 지도 칸 글 전부를 라틴으로 칠하던 오탐
            if re.search(r"::?(before|after|marker|placeholder|selection|backdrop)\b", one):
                continue
            # 「.a span」의 span 만 보면 모든 span 이 걸린다 — 조상 덩어리까지 맞춰야 학생이 계산 서체로 다시 재지 않는다
            bits = re.split(r"\s*([>+~])\s*|\s+", one.strip())
            chain, sib = [], False
            for b in reversed([b for b in bits if b]):
                if b in "+~":
                    sib = True  # 형제 덩어리는 조상이 아니라 건너뛴다
                elif sib:
                    sib = False
                elif b != ">":
                    chain.append(part(b))
            if not chain or not (chain[0][0] or chain[0][1] or chain[0][2]):
                continue
            weight = sum(100 * bool(d) + 10 * len(c) + bool(t) for t, c, d in chain)
            out.append((bool(latin.search(m.group(1))), chain[0], chain[1:], weight, i))
    return out


class Walk(html.parser.HTMLParser):
    def __init__(self, sels):
        super().__init__()
        self.sels, self.stack, self.hits = sels, [], []

    def above(self, ups):
        """조상 덩어리들이 안쪽부터 차례로 조상 줄에 있나 — 자식(>)도 후손으로 느슨하게 본다"""
        k = 0
        for el in reversed(self.stack):
            if k == len(ups):
                break
            if fits(ups[k], el):
                k += 1
        return k == len(ups)

    def handle_starttag(self, tag, attrs):
        if tag in VOID:
            return
        a = dict(attrs)
        el = (tag, set((a.get("class") or "").split()), a.get("id"))
        mine = [(w, o, lat) for lat, last, ups, w, o in self.sels if fits(last, el) and self.above(ups)]
        on = max(mine)[2] if mine else (self.stack[-1][3] if self.stack else False)
        self.stack.append((*el, on))

    def handle_endtag(self, tag):
        for i in range(len(self.stack) - 1, -1, -1):
            if self.stack[i][0] == tag:
                del self.stack[i:]
                return

    def handle_data(self, data):
        if HANGUL.search(data) and self.stack and self.stack[-1][3] and not any(t in ("script", "style") for t, *_ in self.stack):
            tag, cls, _, _ = self.stack[-1]
            cls = " ".join(sorted(cls))[:40]
            self.hits.append((f"{tag}.{cls}" if cls else tag, data.strip()[:30]))


def check(d):
    theme = (d / "theme.css").read_text(errors="ignore") if (d / "theme.css").exists() else ""
    names = latin_vars(theme)
    if not names:
        return None
    sels = compounds(" ".join(p.read_text(errors="ignore") for p in sorted(d.glob("*.css"))), names)
    hits = {}
    for h in sorted(d.glob("*.html")):
        w = Walk(sels)
        w.feed(h.read_text(errors="ignore"))
        if w.hits:
            hits[h.name] = w.hits
    return hits


def main(argv):
    if argv[:1] == ["--list"]:
        for d in sorted(LIB.iterdir()):
            if not d.name.startswith("_") and (d / "meta.json").exists() and check(d):
                print(d.name)
        return 0
    if not argv:
        print(__doc__.strip())
        return 2
    left = 0
    for slug in argv:
        hits = check(LIB / slug)
        if hits is None:
            print(f"{slug}: 라틴 전용 제목 서체 없음 — 할 것 없음")
            continue
        n = sum(len(v) for v in hits.values())
        left += n
        print(f"{slug}: 남은 자리 {n}")
        for f, rows in hits.items():
            for el, text in rows:
                print(f"  {f}  {el}  「{text}」")
    return 1 if left else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
