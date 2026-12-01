// 받아 쓰는 사람이 주석을 끄고 완성본처럼 볼 수 있게, 끄고 켠 상태는 다음에 열어도 남긴다.
(() => {
  const KEY = "wf-notes-hidden";
  const root = document.documentElement;
  if (localStorage.getItem(KEY) === "1") root.classList.add("wf-hide-notes");

  const toggle = () => {
    const hidden = root.classList.toggle("wf-hide-notes");
    localStorage.setItem(KEY, hidden ? "1" : "0");
  };

  addEventListener("keydown", (e) => {
    if (e.key.toLowerCase() !== "n" || e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.target.closest("input, textarea, [contenteditable]")) return;
    toggle();
  });

  addEventListener("DOMContentLoaded", () => {
    const bar = document.createElement("nav");
    bar.className = "wf-ui";
    bar.innerHTML = '<a href="../../index.html">목록</a><button type="button">주석 N</button>';
    bar.querySelector("button").addEventListener("click", toggle);
    document.body.append(bar);
  });
})();
