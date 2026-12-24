window.App = window.App || {};

/**
 * web-runner.js — курс веб-розробки: живий перегляд сторінки і перевірка за вмістом.
 *
 * Сторінка учня рендериться в ізольованому iframe без права запускати скрипти
 * (sandbox="allow-same-origin"), тож вона не може дістатися до порталу,
 * а перевірка може читати її DOM і обчислені стилі.
 *
 * Типи тестів (поле type):
 *   domExists  {selector}                     — елемент є на сторінці
 *   domCount   {selector, min?, max?}         — скільки таких елементів
 *   domText    {selector, value, mode?}       — текст елемента: equals (типово) | contains
 *   domAttr    {selector, attr, value?, pattern?} — атрибут є / дорівнює / за шаблоном
 *   cssProp    {selector, prop, value|pattern, all?, not?} — обчислений стиль (колір можна писати як red чи #f00);
 *                                               all — у всіх таких елементів, not — навпаки, має відрізнятися
 *   cssNum     {selector, prop, min?, max?}   — розмір у px у межах
 *   cssRule    {selector, prop?, pattern?}    — у <style> є правило з таким селектором (і властивістю)
 *   contrast   {selector, min?}               — текст видно на своєму фоні (типово 3; елементи без власного тексту пропускаємо)
 *   ownClass   {min?, except?}               — учень сам вигадав клас: є правило в CSS і мітка щонайменше на min елементах
 *   tableGrid  {selector?, rows?, minRows?, cols?} — у кожному рядку таблиці однаково клітинок (з colspan і rowspan)
 *   title      {value}                        — заголовок вкладки
 *   noText     {value}                        — цього тексту НЕ видно на сторінці
 *   codeRegex  {pattern, flags?, min?, max?}  — шаблон у самому коді
 *   imgLoaded  {selector}                     — картинка справді завантажилась (шлях правильний)
 *   anchors    {min}                          — посилання-якорі href="#id", для яких на сторінці є елемент з таким id
 */
window.App.webRunner = (function () {
  "use strict";

  let webMode = false;
  let lang = "py";
  let changeHandler = null;
  let previewTimer = null;
  let dotsOn = false, dotsDraw = null;

  const norm = (s) => String(s ?? "").replace(/\u00A0/g, " ").replace(/\s+/g, " ").trim();

  function render(code, { visible = null } = {}) {
    return new Promise((resolve) => {
      const frame = visible || document.createElement("iframe");
      if (!visible) {
        frame.setAttribute("sandbox", "allow-same-origin");
        frame.style.cssText = "position:fixed; left:-10000px; top:0; width:1024px; height:700px; border:0;";
        document.body.appendChild(frame);
      }
      let done = false;
      const finish = () => {
        if (done) return;
        done = true;
        resolve({ frame, doc: frame.contentDocument, win: frame.contentWindow, cleanup: () => { if (!visible) frame.remove(); } });
      };
      frame.onload = finish;
      frame.srcdoc = String(code ?? "");
      setTimeout(finish, 1500);
    });
  }

  /** Перетворює «red» або «#f00» на те, як браузер повертає обчислений стиль */
  function computedOf(doc, win, prop, value) {
    const probe = doc.createElement("div");
    probe.style.setProperty(prop, value);
    (doc.body || doc.documentElement).appendChild(probe);
    const v = win.getComputedStyle(probe).getPropertyValue(prop);
    probe.remove();
    return v;
  }

  const rgbList = (s) => [...String(s).matchAll(/rgba?\(([^)]+)\)/g)].map((m) => m[1].split(/[\s,/]+/).filter(Boolean).map(Number));
  function luminance([r, g, b]) {
    const [x, y, z] = [r, g, b].map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
    return 0.2126 * x + 0.7152 * y + 0.0722 * z;
  }
  /** Контраст тексту з тим фоном, на якому він справді стоїть; у градієнта беремо найгірший колір */
  function contrastOf(win, el) {
    const text = luminance(rgbList(win.getComputedStyle(el).color)[0]);
    let backs = null;
    for (let e = el; e && !backs; e = e.parentElement) {
      const st = win.getComputedStyle(e), grad = rgbList(st.backgroundImage), c = rgbList(st.backgroundColor)[0];
      if (grad.length) backs = grad;
      else if (c && (c[3] ?? 1) > 0.5) backs = [c];
    }
    return Math.min(...(backs || [[255, 255, 255]]).map((b) => {
      const l = luminance(b);
      return (Math.max(l, text) + 0.05) / (Math.min(l, text) + 0.05);
    }));
  }

  const sameSelector = (s) => s.replace(/\s+/g, " ").replace(/\s*([,>])\s*/g, "$1").trim();
  /** Правила з <style>, у переліку селекторів яких є всі названі */
  function rulesFor(doc, selector) {
    const want = sameSelector(selector).split(",");
    return [...doc.styleSheets].flatMap((sh) => [...sh.cssRules]).filter((r) => r.selectorText && want.every((w) => sameSelector(r.selectorText).split(",").includes(w)));
  }

  /** Скільки клітинок займає кожен рядок, з урахуванням colspan і rowspan */
  function gridOf(table) {
    const down = [];
    return [...table.rows].map((row) => {
      let n = down.shift() || 0;
      [...row.cells].forEach((c) => {
        n += c.colSpan;
        for (let k = 0; k < c.rowSpan - 1; k++) down[k] = (down[k] || 0) + c.colSpan;
      });
      return n;
    });
  }

  function regexCount(code, pattern, flags) {
    try { return (String(code).match(new RegExp(pattern, flags.includes("g") ? flags : flags + "g")) || []).length; }
    catch { return 0; }
  }

  async function run(task, code) {
    const { doc, win, cleanup } = await render(code);
    const results = [];

    for (const t of task.tests || []) {
      const name = t.name || t.type;
      const el = t.selector ? doc.querySelector(t.selector) : null;
      const r = { name, pass: false, reason: "OK", want: "", got: "" };

      try {
        switch (t.type) {
          case "domExists":
            r.pass = !!el;
            if (!r.pass) r.reason = `На сторінці не знайдено ${t.selector}`;
            break;

          case "domCount": {
            const n = doc.querySelectorAll(t.selector).length;
            const min = t.min ?? 1, max = t.max ?? Infinity;
            r.pass = n >= min && n <= max;
            r.want = max === Infinity ? `щонайменше ${min}` : (min === max ? `${min}` : `від ${min} до ${max}`);
            r.got = String(n);
            if (!r.pass) r.reason = `Кількість ${t.selector} не та`;
            break;
          }

          case "domText": {
            if (!el) { r.reason = `На сторінці не знайдено ${t.selector}`; break; }
            const got = norm(el.textContent), want = norm(t.value);
            r.pass = t.mode === "contains" ? got.toLowerCase().includes(want.toLowerCase()) : got === want;
            r.want = want; r.got = got;
            if (!r.pass) r.reason = "Текст не збігається";
            break;
          }

          case "domAttr": {
            if (!el) { r.reason = `На сторінці не знайдено ${t.selector}`; break; }
            const v = el.getAttribute(t.attr);
            if (t.pattern) r.pass = v != null && new RegExp(t.pattern, t.flags || "").test(v);
            else if (t.value != null) r.pass = v === t.value;
            else r.pass = v != null && v !== "";
            r.want = t.value ?? (t.pattern ? `/${t.pattern}/` : `атрибут ${t.attr}`);
            r.got = v ?? "(немає)";
            if (!r.pass) r.reason = `Атрибут ${t.attr} не той`;
            break;
          }

          case "cssProp": {
            if (!el) { r.reason = `На сторінці не знайдено ${t.selector}`; break; }
            const els = t.all ? [...doc.querySelectorAll(t.selector)] : [el];
            const want = t.pattern ? "" : computedOf(doc, win, t.prop, t.value).trim();
            const fits = (e) => {
              const v = win.getComputedStyle(e).getPropertyValue(t.prop).trim();
              return (t.pattern ? new RegExp(t.pattern, "i").test(v) : v === want) !== !!t.not;
            };
            const wrong = els.find((e) => !fits(e));
            r.pass = !wrong;
            if (wrong) {
              r.want = t.want || (t.pattern ? "" : `${t.prop}: ${t.not ? "інше значення" : t.value}`);
              r.got = `${t.prop}: ${win.getComputedStyle(wrong).getPropertyValue(t.prop).trim()}`;
              r.reason = t.not ? "Тут стиль мав лишитися іншим" : `Стиль елемента ${t.selector} не той`;
            }
            break;
          }

          case "cssNum": {
            if (!el) { r.reason = `На сторінці не знайдено ${t.selector}`; break; }
            const n = parseFloat(win.getComputedStyle(el).getPropertyValue(t.prop)) || 0;
            const min = t.min ?? -Infinity, max = t.max ?? Infinity;
            r.pass = n >= min && n <= max;
            r.want = `${t.prop}: ${max === Infinity ? `щонайменше ${min}px` : min === -Infinity ? `щонайбільше ${max}px` : `від ${min}px до ${max}px`}`;
            r.got = `${Math.round(n * 10) / 10}px`;
            if (!r.pass) r.reason = "Розмір не той";
            break;
          }

          case "cssRule": {
            const rules = rulesFor(doc, t.selector);
            const vals = t.prop ? rules.map((x) => x.style.getPropertyValue(t.prop).trim()).filter(Boolean) : rules;
            r.pass = vals.length > 0 && (!t.pattern || vals.some((v) => new RegExp(t.pattern, "i").test(v)));
            r.want = `${t.selector} { ${t.prop ? `${t.prop}: …;` : "…"} }`;
            if (!r.pass) r.reason = !rules.length ? `У <style> немає правила для ${t.selector}` : !vals.length ? `У правилі для ${t.selector} немає ${t.prop}` : `Значення ${t.prop} не те`;
            break;
          }

          case "contrast": {
            if (!el) { r.reason = `На сторінці не знайдено ${t.selector}`; break; }
            const ownText = (e) => [...e.childNodes].some((n) => n.nodeType === 3 && norm(n.data));
            const bad = [...doc.querySelectorAll(t.selector)].find((e) => ownText(e) && contrastOf(win, e) < (t.min ?? 3));
            r.pass = !bad;
            if (bad) r.reason = `Текст «${norm(bad.textContent).slice(0, 30)}» погано видно: колір літер і фон надто схожі`;
            break;
          }

          case "ownClass": {
            const names = [...new Set([...doc.styleSheets].flatMap((sh) => [...sh.cssRules]).filter((x) => x.selectorText && x.style?.length)
              .flatMap((x) => (x.selectorText.match(/\.[^\s.#:,>+~[()]+/g) || []).map((c) => c.slice(1))))].filter((c) => c !== t.except);
            const used = names.map((c) => [c, doc.getElementsByClassName(c).length]).sort((a, b) => b[1] - a[1])[0];
            r.pass = !!used && used[1] >= (t.min ?? 1);
            if (!used) r.reason = "У стилях немає правила для класу. Клас пишуть із крапкою: .назва { … }";
            else if (!r.pass) r.reason = used[1] ? `Клас ${used[0]} стоїть лише на ${used[1]}, а треба на ${t.min}` : `Правило .${used[0]} є, а жоден тег не має class="${used[0]}"`;
            break;
          }

          case "tableGrid": {
            const table = doc.querySelector(t.selector || "table");
            if (!table) { r.reason = "На сторінці немає таблиці <table>"; break; }
            const grid = gridOf(table), cols = t.cols ?? grid[0] ?? 0, k = grid.findIndex((n) => n !== cols);
            r.got = `рядків ${grid.length}, клітинок у них: ${grid.join(", ") || 0}`;
            if (!grid.length || !cols) r.reason = "Таблиця порожня";
            else if (k >= 0) r.reason = `У рядку ${k + 1} клітинок ${grid[k]}, а треба ${cols}`;
            else if (t.rows != null && grid.length !== t.rows) r.reason = `Рядків має бути ${t.rows}`;
            else if (grid.length < (t.minRows ?? 1)) r.reason = `Рядків має бути щонайменше ${t.minRows}`;
            else { r.pass = true; r.got = ""; }
            break;
          }

          case "title":
            r.got = norm(doc.title); r.want = norm(t.value);
            r.pass = r.got === r.want;
            if (!r.pass) r.reason = "Заголовок вкладки не той";
            break;

          case "noText": {
            const text = norm(doc.body?.innerText ?? doc.body?.textContent ?? "");
            r.pass = !text.toLowerCase().includes(norm(t.value).toLowerCase());
            r.want = `без «${t.value}»`;
            if (!r.pass) r.reason = "Цей текст не має бути видно на сторінці";
            break;
          }

          case "codeRegex": {
            const flags = t.flags || "i";
            const n = regexCount(code, t.pattern, flags);
            const min = t.min ?? 1, max = t.max ?? Infinity;
            r.pass = n >= min && n <= max;
            if (!r.pass) r.reason = n < min ? "У коді бракує потрібного фрагмента" : "У коді є зайве";
            break;
          }

          case "imgLoaded":
            if (!el) { r.reason = `На сторінці не знайдено ${t.selector}`; break; }
            r.pass = el.complete && el.naturalWidth > 0;
            r.got = el.getAttribute("src") || "(немає src)";
            if (!r.pass) r.reason = "Картинка не завантажилась — перевір шлях у src";
            break;

          case "anchors": {
            const ok = [...doc.querySelectorAll('a[href^="#"]')]
              .filter((a) => { const id = decodeURIComponent(a.getAttribute("href").slice(1)); return id && doc.getElementById(id); });
            const min = t.min ?? 1;
            r.pass = ok.length >= min;
            r.want = `щонайменше ${min}`; r.got = String(ok.length);
            if (!r.pass) r.reason = "Бракує посилань #id, які ведуть на існуючий id";
            break;
          }

          default:
            r.pass = true;
        }
      } catch (e) {
        r.pass = false; r.reason = `Перевірку не вдалося виконати: ${e.message}`;
      }

      results.push(r);
    }

    // CSS не каже про помилки — підказуємо самі, але лише коли щось не зійшлося
    if (doc && results.some((x) => !x.pass)) {
      try {
        (window.App.cssLint?.check(String(code), doc) || []).slice(0, 2).reverse()
          .forEach((e) => results.unshift({ name: `Рядок ${e.line} не працює`, pass: false, reason: e.text, want: "", got: "" }));
      } catch (e) { console.warn("css-lint:", e); }
    }

    results.sort((a, b) => a.pass - b.pass); // що не так — нагорі звіту
    cleanup();
    return { allPass: results.every((x) => x.pass), results, exec: { ok: true, stdout: "" } };
  }

  // ===========================
  // Урок: перегляд сторінки замість терміналу
  // ===========================
  function ensureStyles() {
    if (document.getElementById("webRunnerStyles")) return;
    const st = document.createElement("style");
    st.id = "webRunnerStyles";
    st.textContent = `
      #webPreview, #webSample { display:none; width:100%; border:0; background:#fff; }
      .web-expected { width:100%; height:170px; border:1px solid var(--border); border-radius:10px; background:#fff; }
      .cm-color-dot { width:13px; height:13px; margin:0 5px 0 0; padding:0; border:1.5px solid var(--text); border-radius:3px; background:none; vertical-align:-1px; cursor:pointer; -webkit-appearance:none; appearance:none; }
      .cm-color-dot::-webkit-color-swatch-wrapper { padding:0; }
      .cm-color-dot::-webkit-color-swatch { border:0; border-radius:1px; }
      #lessonContent a { color:var(--text); font-weight:700; text-underline-offset:3px; }
      .web-expected-label { font-size:11px; color:var(--text-dim); margin:4px 0 6px; }
    `;
    document.head.appendChild(st);
  }

  /**
   * Посилання всередині перегляду: якорі (#id) гортають сторінку,
   * зовнішні адреси відкриваються в новій вкладці — а не підміняють сам перегляд.
   */
  function wireLinks(frame) {
    if (frame.dataset.linksWired) return;
    frame.dataset.linksWired = "1";
    frame.addEventListener("load", () => {
      const doc = frame.contentDocument;
      if (!doc) return;
      doc.addEventListener("click", (e) => {
        const a = e.target.closest?.("a[href]");
        if (!a) return;
        e.preventDefault();
        const href = a.getAttribute("href").trim();
        if (href.startsWith("#")) {
          const id = decodeURIComponent(href.slice(1));
          const target = id ? doc.getElementById(id) : null;
          if (target) target.scrollIntoView({ behavior: "smooth", block: "start" });
          else if (!id || id === "top") doc.scrollingElement?.scrollTo({ top: 0, behavior: "smooth" });
        } else if (/^https?:\/\//i.test(href)) {
          window.open(href, "_blank", "noopener");
        }
      });
    });
  }

  function previewFrame() {
    let frame = document.getElementById("webPreview");
    if (!frame) {
      const terminal = document.getElementById("terminal");
      if (!terminal) return null;
      frame = document.createElement("iframe");
      frame.id = "webPreview";
      frame.setAttribute("sandbox", "allow-same-origin");
      frame.title = "Перегляд сторінки";
      terminal.parentElement.insertBefore(frame, terminal);
    }
    wireLinks(frame);
    return frame;
  }

  function previewTab() {
    let tab = document.getElementById("tabPreview");
    const tabReport = document.getElementById("tabReport");
    if (!tab && tabReport) {
      tab = document.createElement("button");
      tab.type = "button";
      tab.id = "tabPreview";
      tab.className = "term-tab";
      tab.innerHTML = `<i class="ri-window-line"></i> Сторінка`;
      tabReport.parentElement.insertBefore(tab, tabReport);
    }
    return tab;
  }

  /** «Зразок» — на тому ж місці, що й сторінка учня: перемкнув туди-сюди й видно різницю */
  function sampleTab(html, switchTab) {
    let tab = document.getElementById("tabSample"), frame = document.getElementById("webSample");
    const report = document.getElementById("tabReport");
    if (!tab && report) {
      tab = document.createElement("button");
      tab.type = "button";
      tab.id = "tabSample";
      tab.className = "term-tab";
      tab.innerHTML = `<i class="ri-image-line"></i> Зразок`;
      report.before(tab);
      frame = document.createElement("iframe");
      frame.id = "webSample";
      frame.setAttribute("sandbox", "allow-same-origin");
      frame.title = "Зразок сторінки";
      document.getElementById("terminal").before(frame);
      wireLinks(frame);
      tab.onclick = () => switchTab("sample");
    }
    if (tab) tab.style.display = html ? "" : "none";
    if (frame) { frame.style.display = "none"; frame.srcdoc = html || ""; }
  }

  function showPreview(code) {
    const frame = previewFrame();
    if (frame) frame.srcdoc = String(code ?? "");
  }

  /**
   * Налаштовує урок під курс: для вебу — редактор HTML і живий перегляд, для Python і C++ — термінал.
   * @param {{lang:"py"|"web"|"cpp"|"arduino", task:object, cm:object, ensureTabs:Function, switchTab:Function}} ctx
   */
  const SKELETON_LINES = [
    "<!DOCTYPE html>",
    '<html lang="uk">',
    "<head>",
    '  <meta charset="UTF-8">',
    "  <title></title>",
    "</head>",
    "<body>",
    "  ",
    "</body>",
    "</html>"
  ];

  const CPP_LINES = ["#include <iostream>", "using namespace std;", "", "int main() {", "    ", "    return 0;", "}"];
  const SKETCH_LINES = ["void setup() {", "  ", "}", "", "void loop() {", "  ", "}"];

  /**
   * Скорочення як у VS Code (Emmet): «!» + Tab → скелет сторінки, програми C++ або скетча Arduino.
   * @returns {boolean} true, якщо скорочення спрацювало
   */
  function expandAbbr(cm) {
    if ((!webMode && lang !== "cpp" && lang !== "arduino") || cm.somethingSelected()) return false;
    const cur = cm.getCursor();
    const line = cm.getLine(cur.line);
    if (line.trim() !== "!" || cur.ch !== line.length) return false;
    cm.replaceRange((webMode ? SKELETON_LINES : lang === "arduino" ? SKETCH_LINES : CPP_LINES).join("\n"), { line: cur.line, ch: 0 }, { line: cur.line, ch: line.length });
    cm.setCursor(lang === "arduino" ? { line: cur.line + 1, ch: 2 } : { line: cur.line + 4, ch: webMode ? 9 : 4 }); // всередину <title></title>, main() або setup()
    return true;
  }

  /** Курсор — у порожнє місце, яке чекає на код: у стилях або в тілі сторінки. */
  function focusBody(cm) {
    const lines = cm.getValue().split("\n");
    if (!webMode) { // C++: порожній рядок усередині main(), Arduino: перший порожній рядок із готовим відступом
      const sketch = lang === "arduino", m = sketch ? 0 : lines.findIndex((l) => /\bmain\s*\(/.test(l)), e = lines.findIndex((l, i) => i > m && !l.trim() && (!sketch || l));
      if (m >= 0 && e > 0) cm.setSelection({ line: e, ch: lines[e].length }, undefined, { scroll: false });
      return;
    }
    const k = ["style", "body"].map((tag) => lines.findIndex((l, i) => new RegExp(`<${tag}[^>]*>\\s*$`, "i").test(l) && !lines[i + 1]?.trim() && new RegExp(`^\\s*</${tag}>`, "i").test(lines[i + 2] || ""))).find((i) => i >= 0);
    if (k === undefined) return;
    cm.setSelection({ line: k + 1, ch: lines[k + 1].length }, undefined, { scroll: false }); // без прокрутки: спершу учень читає пояснення
  }

  /** Готова сторінка з підписом; висота — під вміст, щоб не обрізати картинки */
  function showSample(box, html, label) {
    box.innerHTML = `<iframe class="web-expected" sandbox="allow-same-origin" title="Зразок"></iframe><div class="web-expected-label">${label}</div>`;
    const frame = box.querySelector("iframe");
    wireLinks(frame);
    frame.addEventListener("load", () => {
      const h = frame.contentDocument?.documentElement?.scrollHeight || 0;
      if (h) frame.style.height = `${Math.min(Math.max(h + 8, 120), 420)}px`;
    });
    frame.srcdoc = html;
  }

  function mountLesson({ lang: courseLang, task, cm, ensureTabs, switchTab }) {
    ensureStyles();
    const wasWeb = webMode, isWeb = courseLang === "web", isSketch = courseLang === "arduino", isCpp = courseLang === "cpp" || isSketch;
    lang = courseLang;
    webMode = isWeb;

    cm.setOption("mode", isWeb ? "htmlmixed" : isCpp ? "text/x-c++src" : "python");
    // Закривний тег дописуємо одразу; на окремі рядки розносимо лише «контейнери»,
    // а заголовки, абзаци й пункти лишаються в одному рядку: <h2>|</h2>
    cm.setOption("autoCloseTags", isWeb ? {
      whenOpening: true,
      whenClosing: true,
      indentTags: ["html", "head", "body", "ul", "ol", "table", "tr", "div", "nav", "header", "main", "section", "footer", "form", "select", "style"]
    } : false);
    cm.setOption("indentUnit", isWeb || isSketch ? 2 : 4);

    if (isWeb || isCpp) focusBody(cm);

    const fileLabel = document.querySelector(".editor-head > span");
    if (fileLabel) fileLabel.textContent = isWeb ? "index.html" : isSketch ? "sketch.ino" : isCpp ? "main.cpp" : "main.py";

    if (changeHandler) { cm.off("change", changeHandler); changeHandler = null; }
    dotsOn = !!isWeb && !["predict", "parsons"].includes(task.format);
    if (!dotsDraw) dotsDraw = window.App.colorDots?.attach(cm, { enabled: () => dotsOn, className: "cm-color-dot" });
    dotsDraw?.();

    ensureTabs();
    const tabTerminal = document.getElementById("tabTerminal");
    const tab = previewTab();
    if (tabTerminal) tabTerminal.style.display = isWeb || isSketch ? "none" : ""; // в Arduino текст друкує монітор порту поруч із платою
    if (tab) {
      tab.style.display = isWeb ? "" : "none";
      tab.onclick = () => switchTab("preview");
    }

    sampleTab(isWeb && task.format !== "predict" ? task.expectedHtml : "", switchTab);

    // Зразок «як має виглядати» — справжня сторінка замість тексту
    const pre = document.getElementById("lessonExpected");
    let sample = document.getElementById("webExpected");
    if (pre) {
      if (isWeb && task.expectedHtml) {
        if (!sample) {
          sample = document.createElement("div");
          sample.id = "webExpected";
          pre.parentElement.insertBefore(sample, pre);
        }
        showSample(sample, task.expectedHtml, "Так має виглядати сторінка (зразок)");
        sample.style.display = "";
        pre.style.display = "none";
      } else {
        if (sample) sample.style.display = "none";
        pre.style.display = "";
      }
    }

    if (!isWeb) {
      const frame = document.getElementById("webPreview");
      if (frame) frame.style.display = "none";
      if (wasWeb) switchTab("terminal");
      return;
    }

    showPreview(cm.getValue());
    switchTab("preview");

    changeHandler = () => {
      clearTimeout(previewTimer);
      previewTimer = setTimeout(() => showPreview(cm.getValue()), 300);
    };
    cm.on("change", changeHandler);
  }

  return { run, render, mountLesson, showPreview, showSample, expandAbbr, isWebMode: () => webMode };
})();
