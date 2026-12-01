// interact.cjs 와 motion-probe.cjs 가 같은 눈으로 「눌리는 것」을 고르게 한 곳에 둔다 — 페이지 안에서 page.evaluate(INVENTORY) 로 돈다.
// 반복 카드·메뉴 줄은 같은 꼴 하나만 — 꼴은 태그+클래스로 가른다
const INVENTORY = () => {
  const risky = /submit|send|buy|purchase|checkout|add to (cart|bag)|login|log in|sign ?in|sign ?up|subscribe|購入|カートに入れる|送信|ログイン|登録|구매|결제|담기|로그인|가입|전송/i;
  const seen = new Set(), items = [];
  const all = document.querySelectorAll("body *");
  for (const el of all) {
    const cs = getComputedStyle(el);
    const native = el.matches("a[href], button, [role=button], [role=tab], [aria-expanded], [aria-controls], summary, [onclick]");
    if (!native && cs.cursor !== "pointer") continue;
    if (!native && el.parentElement && getComputedStyle(el.parentElement).cursor === "pointer") continue;
    const r = el.getBoundingClientRect();
    if (r.width < 6 || r.height < 6 || cs.visibility === "hidden" || cs.display === "none" || Number(cs.opacity) === 0) continue;
    const text = (el.innerText || el.getAttribute("aria-label") || el.getAttribute("title") || el.getAttribute("alt") || "").trim().replace(/\s+/g, " ").slice(0, 32);
    const cls = typeof el.className === "string" ? el.className.trim().split(/\s+/).slice(0, 3).join(".") : "";
    const key = `${el.tagName}.${cls}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const href = el.getAttribute("href");
    const inForm = !!el.closest("form") && !(el.tagName === "BUTTON" && el.getAttribute("type") === "button");
    const toggle =
      !risky.test(text) && !el.matches("[type=submit]") && !inForm &&
      (el.matches("button, [role=button], [role=tab], [aria-expanded], [aria-controls], summary, label") ||
        (el.tagName === "A" && (!href || /^#|^javascript:/i.test(href))) ||
        (!native && el.tagName !== "A"));
    const id = `wfi-${items.length}`;
    el.setAttribute("data-wfi", id);
    items.push({ id, tag: el.tagName.toLowerCase(), cls, text, toggle, href: href || "", x: r.left, y: r.top + scrollY, w: r.width, h: r.height, fixed: cs.position === "fixed" || cs.position === "sticky" });
  }
  return items;
};

module.exports = { INVENTORY };
