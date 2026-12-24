window.App = window.App || {};

/**
 * lesson-ui.js — сторінка завдання: ліворуч «Теорія → Завдання → Підказка»,
 * праворуч код і результат. Усе видно одразу, сторінку не треба прокручувати.
 *
 * Тут лише вигляд: вкладки, смужка кроків, бокова панель і розміри частин.
 * Перевірка, бали й збереження — в app.js.
 */
window.App.lessonUi = (function () {
  "use strict";

  const $ = (id) => document.getElementById(id);
  const STORE = "stratium_workspace"; // розміри панелей на цьому комп’ютері
  const seen = new Set();             // де учень уже натиснув «До завдання»
  let current = "";
  let ready = false;
  let size = { left: 0, term: 0, page: 0 }; // side: 1 — список завдань стоїть поруч, 0 — згорнутий, немає — учень ще не вибирав
  let two = false;                          // поруч із кодом є ще одне вікно: сторінка (веб) або гра (Pygame)

  function load() {
    try { size = { ...size, ...JSON.parse(localStorage.getItem(STORE) || "{}") }; } catch { /* приватний режим */ }
  }
  function store() {
    try { localStorage.setItem(STORE, JSON.stringify(size)); } catch { /* приватний режим */ }
  }

  /** @param {"theory"|"task"|"hint"} tab */
  function show(tab) {
    document.querySelectorAll("[data-ws-tab]").forEach((b) => b.setAttribute("aria-selected", String(b.dataset.wsTab === tab)));
    document.querySelectorAll("[data-ws-pane]").forEach((p) => { p.hidden = p.dataset.wsPane !== tab; });
    if (tab === "task") seen.add(current);
    if (tab === "hint") $("btnHint")?.classList.remove("has-new");
    const body = $("wsBody");
    if (body) body.scrollTop = 0;
  }

  const wide = () => matchMedia("(min-width: 981px)").matches;
  const sideBySide = () => $("ws")?.classList.contains("is-row");

  // ───── бокова панель зі списком завдань ─────

  /** Вужче панель не влізе поруч із завданням: там вона виїжджає поверх, як на телефоні */
  const canDock = () => document.body.classList.contains("lesson-mode") && matchMedia("(min-width: 1180px)").matches;

  /** Відкрита, доки учень її не згорне. Біля двох вікон (веб, Pygame) місця менше, тож там — лише на широкому екрані */
  const wantSide = () => size.side ?? Number(matchMedia(`(min-width: ${two ? 1600 : 1280}px)`).matches);

  function applySide() {
    const dock = canDock(), on = dock && !!wantSide(), btn = $("btnMobileMenu");
    document.body.classList.toggle("side-on", on);
    if (on) { document.querySelector(".sidebar")?.classList.remove("open"); document.querySelector(".sidebar-overlay")?.classList.remove("active"); }
    if (!btn) return;
    btn.title = !dock ? "Меню" : on ? "Згорнути бокову панель" : "Розгорнути бокову панель";
    btn.setAttribute("aria-label", btn.title);
    if (dock) btn.setAttribute("aria-expanded", String(on)); else btn.removeAttribute("aria-expanded");
    btn.querySelector("i").className = !dock ? "ri-menu-line" : on ? "ri-menu-fold-line" : "ri-menu-unfold-line";
  }

  /** Кнопка меню вгорі. @returns {boolean} false — панель треба показати поверх сторінки */
  function toggleSide() {
    if (!canDock()) return false;
    size.side = wantSide() ? 0 : 1;
    store();
    applySize();
    return true;
  }

  // ───── розміри ─────

  function applySize() {
    const ws = $("ws");
    if (!ws) return;
    applySide();
    const total = ws.clientWidth;
    ws.classList.toggle("is-row", two && total >= 1180);
    const left = size.left ? Math.min(Math.max(size.left, 300), Math.max(320, total - 460)) : 0;
    ws.style.setProperty("--ws-left", left ? `${left}px` : "");
    ws.style.setProperty("--ws-term", size.term ? `${size.term}%` : "");
    ws.style.setProperty("--ws-page", size.page ? `${size.page}%` : "");
    // Біт стоїть під лівою колонкою, між «Назад» і «Далі»
    const col = ws.querySelector(".ws-left")?.getBoundingClientRect(), root = document.documentElement.style;
    if (col) { root.setProperty("--ws-col", `${Math.round(col.width)}px`); root.setProperty("--ws-x", `${Math.round(col.left)}px`); }
    document.querySelector("#view-lesson .CodeMirror")?.CodeMirror?.refresh();
  }

  function drag(handle, move) {
    handle.addEventListener("pointerdown", (e) => {
      e.preventDefault();
      handle.setPointerCapture(e.pointerId);
      document.body.classList.add("ws-dragging"); // щоб перегляд сторінки не перехоплював мишку
      handle.classList.add("drag");
      const go = (ev) => { move(ev); applySize(); };
      const end = () => {
        handle.removeEventListener("pointermove", go);
        document.body.classList.remove("ws-dragging");
        handle.classList.remove("drag");
        store();
      };
      handle.addEventListener("pointermove", go);
      handle.addEventListener("pointerup", end, { once: true });
      handle.addEventListener("pointercancel", end, { once: true });
    });
  }

  function init() {
    if (ready || !$("ws")) return;
    ready = true;
    load();
    document.querySelectorAll("[data-ws-tab]").forEach((b) => b.addEventListener("click", () => show(b.dataset.wsTab)));
    $("btnToTask")?.addEventListener("click", () => show("task"));
    $("btnTaskList")?.addEventListener("click", () => $("btnMobileMenu")?.click());
    $("btnThemeTop")?.addEventListener("click", () => $("btnTheme")?.click());

    const left = document.querySelector('[data-ws-split="left"]');
    const term = document.querySelector('[data-ws-split="term"]');
    if (left) {
      drag(left, (e) => { size.left = Math.round(e.clientX - $("ws").querySelector(".ws-left").getBoundingClientRect().left); });
      left.addEventListener("dblclick", () => { size.left = 0; applySize(); store(); });
    }
    if (term) {
      drag(term, (e) => {
        const r = document.querySelector("#view-lesson .io-row").getBoundingClientRect();
        const part = sideBySide() ? (r.right - e.clientX) / r.width : (r.bottom - e.clientY) / r.height;
        size[sideBySide() ? "page" : "term"] = Math.round(Math.min(Math.max(part, 0.2), 0.75) * 100);
      });
      term.addEventListener("dblclick", () => { size.term = 0; size.page = 0; applySize(); store(); });
    }
    window.addEventListener("resize", () => { if (document.body.classList.contains("lesson-mode")) applySize(); else applySide(); });
    // Порожній редактор підказує, куди писати
    const cm = document.querySelector("#view-lesson .CodeMirror")?.CodeMirror;
    if (cm) { const mark = () => cm.getWrapperElement().classList.toggle("is-empty", !cm.getValue()); cm.on("change", mark); mark(); }
  }

  /** Смужка кроків: зелений — зроблено, з крапкою — обов’язкове */
  function steps(rows, activeId, onPick) {
    const box = $("wsSteps");
    if (!box) return;
    const i = rows.findIndex((r) => String(r.taskId) === String(activeId));
    $("wsCount").textContent = `${i + 1} з ${rows.length}`;
    box.replaceChildren(...rows.map((r, k) => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = ["ws-step", r.done && "done", r.debt && "debt", r.core && "core", k === i && "now", r.locked && "locked"].filter(Boolean).join(" ");
      b.title = `${k + 1}. ${r.title}${r.locked ? " — закрито вчителем" : r.done ? " — зроблено" : r.core ? " — обов’язкове" : " — додаткове"}`;
      b.setAttribute("aria-label", b.title);
      if (k === i) b.setAttribute("aria-current", "step");
      b.disabled = !!r.locked;
      b.onclick = () => onPick(r.taskId);
      return b;
    }));
  }

  /**
   * @param {{key:string, started:boolean, exam:boolean, web:boolean, hasHint:boolean, rows:object[], activeId:string, onPick:Function}} o
   */
  function open(o) {
    init();
    const ws = $("ws");
    if (!ws) return;
    two = !!o.web;
    ws.classList.toggle("is-web", two);
    steps(o.rows, o.activeId, o.onPick);
    $("btnHint").disabled = !o.hasHint && $("solutionBox")?.style.display === "none";
    if (current !== o.key) {
      current = o.key;
      $("btnHint").classList.remove("has-new");
      window.App.mascot?.hide();
      // Нове завдання починаємо з теорії; знайоме, підсумкове та боса — одразу з умови
      show(o.started || o.exam || seen.has(o.key) ? "task" : "theory");
    }
    applySize();
  }

  /** Після перевірки: з’явився зразок рішення — покажемо крапку на «Підказці» */
  function solutionReady() {
    $("btnHint").disabled = false;
    if (document.querySelector('[data-ws-tab="hint"]')?.getAttribute("aria-selected") !== "true") $("btnHint").classList.add("has-new");
  }

  /** Перший запуск просто з теорії: отже, учень уже виконує — показуємо умову */
  function running() {
    if (!seen.has(current)) show("task");
  }

  /** На телефоні результат нижче за код — підвозимо учня до нього */
  function toResult() {
    if (!wide()) document.querySelector("#view-lesson .term-card")?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  const esc = (s) => String(s ?? "").replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");

  /** Які символи двох рядків спільні. Зовсім різні рядки ділимо лише на спільний початок і кінець. */
  function common(x, y) {
    const a = [...x], b = [...y], A = new Set(), B = new Set();
    let p = 0; while (p < a.length && p < b.length && a[p] === b[p]) { A.add(p); B.add(p); p++; }
    let q = 0; while (q < a.length - p && q < b.length - p && a[a.length - 1 - q] === b[b.length - 1 - q]) { A.add(a.length - 1 - q); B.add(b.length - 1 - q); q++; }
    const m = a.length - p - q, n = b.length - p - q;
    if (!m || !n || m * n > 20000) return { a: A, b: B };
    const t = Array.from({ length: m + 1 }, () => new Uint16Array(n + 1));
    for (let i = m - 1; i >= 0; i--) for (let j = n - 1; j >= 0; j--) t[i][j] = a[p + i] === b[p + j] ? t[i + 1][j + 1] + 1 : Math.max(t[i + 1][j], t[i][j + 1]);
    if (t[0][0] < Math.max(m, n) * 0.4) return { a: A, b: B };
    for (let i = 0, j = 0; i < m && j < n;) {
      if (a[p + i] === b[p + j]) { A.add(p + i); B.add(p + j); i++; j++; }
      else if (t[i + 1][j] >= t[i][j + 1]) i++; else j++;
    }
    return { a: A, b: B };
  }

  /**
   * «Твоя програма» і «Має бути» поруч: відмінність підсвічено, пробіли в ній видно як ·
   */
  function compare(got, want) {
    const a = String(got ?? "").split("\n"), b = String(want ?? "").split("\n");
    const mark = (s, cls) => s ? `<mark class="${cls}">${esc(s).replace(/ /g, "·")}</mark>` : "";
    const left = [], right = [];
    for (let i = 0; i < Math.max(a.length, b.length); i++) {
      const x = a[i], y = b[i];
      if (x === y) { left.push(esc(x) || " "); right.push(esc(y) || " "); continue; }
      if (x === undefined) { left.push(`<i class="cmp-none">рядка немає</i>`); right.push(mark(y, "good") || `<i class="cmp-none">порожній рядок</i>`); continue; }
      if (y === undefined) { left.push(mark(x, "bad") || `<i class="cmp-none">порожній рядок</i>`); right.push(`<i class="cmp-none">тут уже кінець</i>`); continue; }
      const same = common(x, y);
      const side = (s, keep, cls) => {
        let out = "", run = "";
        [...s].forEach((ch, k) => {
          if (!keep.has(k)) { run += ch; return; }
          out += mark(run, cls) + esc(ch); run = "";
        });
        return out + mark(run, cls);
      };
      left.push(x ? side(x, same.a, "bad") : `<i class="cmp-none">порожньо</i>`);
      right.push(y ? side(y, same.b, "good") : `<i class="cmp-none">порожньо</i>`);
    }
    const col = (title, cls, lines) => `<div class="cmp-col ${cls}"><b>${title}</b><pre>${lines.join("\n")}</pre></div>`;
    return `<div class="cmp">${col("Твоя програма", "mine", left)}${col("Має бути", "want", right)}</div>`;
  }

  return { open, show, running, solutionReady, toResult, side: applySide, toggleSide, compare };
})();
