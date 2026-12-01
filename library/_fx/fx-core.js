// 움직임 부품의 공용 바탕 — 부품은 「요소 하나에 어떻게 붙나」만 적고, 훑기·늦게 붙은 요소에 다시 걸기·옵션 읽기·떼기는 여기서 한 번에 한다.
// 앱 화면은 목록을 제자리에서 새로 고치므로 처음 한 번 훑고 끝내면 새로 들어온 카드에는 움직임이 안 걸리고, 빠진 카드의 ScrollTrigger·리스너는 남는다.
(() => {
  if (window.kfFx) return;
  const made = new Map();
  const live = new WeakMap();
  const tracked = new Set();
  const reduce = matchMedia("(prefers-reduced-motion: reduce)");
  const hover = matchMedia("(hover: hover) and (pointer: fine)");

  // 한 요소에 부품이 여럿이면 옵션이 섞이니 부품 이름으로 나눈다 — data-fx-card-lift="tilt: -2; lift: 8"
  const optionsOf = (el, name) => {
    const o = {};
    for (const part of (el.getAttribute(`data-fx-${name}`) || "").split(";")) {
      const i = part.indexOf(":");
      if (i > 0) o[part.slice(0, i).trim()] = part.slice(i + 1).trim();
    }
    return o;
  };

  function attach(el) {
    let has = live.get(el);
    if (!has) live.set(el, (has = new Map()));
    const want = new Set((el.getAttribute("data-fx") || "").split(/\s+/).filter(Boolean));
    for (const [name, off] of has) if (!want.has(name)) { off?.(); has.delete(name); }
    for (const name of want) {
      const fn = made.get(name);
      if (!fn || has.has(name)) continue;
      const scroller = el.closest("[data-fx-scroller]");
      const off = fn(el, { options: optionsOf(el, name), reduce: reduce.matches, hover: hover.matches, scroller: scroller || undefined });
      has.set(name, typeof off === "function" ? off : null);
      tracked.add(el);
    }
  }

  function detach(el) {
    const has = live.get(el);
    if (!has) return;
    const gone = !el.isConnected;
    for (const off of has.values()) off?.();
    live.delete(el);
    tracked.delete(el);
    // 고정(pin)을 되돌리면 ScrollTrigger 가 요소를 pin-spacer 자리에 도로 넣는다 — 앱이 이미 뺀 요소라 다시 뺀다
    if (gone && el.isConnected) el.remove();
  }

  function scan(root = document) {
    if (root.matches?.("[data-fx]")) attach(root);
    root.querySelectorAll?.("[data-fx]").forEach(attach);
  }

  // 처음 훑기는 페이지 스크립트가 다 돈 뒤에 — defer 묶음은 돌 때 이미 readyState 가 interactive 라, 바로 훑으면 같은 묶음 뒤쪽이
  // html.js 를 달기 전에 붙어 [data-js] 처럼 숨은 판에서 크기를 0 으로 잰다. 그 사이 늘 interactive 이니 DOMContentLoaded 가 났는지는 탐색 기록으로 본다
  let started = false, queued = false;
  const parsed = () => {
    const nav = performance.getEntriesByType?.("navigation")[0];
    return nav ? nav.domContentLoadedEventStart > 0 : document.readyState !== "loading";
  };
  function scanSoon() {
    if (queued) return;
    queued = true;
    const go = () => { queued = false; started = true; scan(); };
    if (parsed()) queueMicrotask(go);
    else document.addEventListener("DOMContentLoaded", go, { once: true });
  }

  window.kfFx = {
    register(name, fn) {
      made.set(name, fn);
      scanSoon();
    },
    scan,
    // 원본 곡선을 수치 그대로 — "0.16,1,0.3,1" 은 CustomEase 로, GSAP 이름(power3.out)은 그대로. CustomEase 를 안 실은 쪽은 가까운 GSAP 곡선(fallback)
    ease(curve, fallback) {
      if (!String(curve).includes(",")) return curve;
      if (!window.CustomEase) return fallback;
      const name = `fx-${curve}`;
      return CustomEase.get(name) || CustomEase.create(name, curve);
    },
  };
  scanSoon();
  // 이미 빠진 노드는 건너뛴다 — GSAP 는 떼어 낸 요소를 재려고 문서에 잠깐 붙였다 떼는데, 그걸 새로 들어온 요소로 보고 붙이면 떼기·붙이기가 끝없이 돈다
  new MutationObserver((ms) => {
    // 파서가 넣는 요소도 여기로 온다 — 처음 훑기 전에 붙이면 위에서 미룬 보람이 없다
    if (!started) return;
    for (const m of ms) {
      if (m.type === "attributes" && m.target.isConnected) attach(m.target);
      m.addedNodes.forEach((n) => n.nodeType === 1 && n.isConnected && scan(n));
    }
    for (const el of tracked) if (!el.isConnected) detach(el);
  }).observe(document.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ["data-fx"] });
})();
