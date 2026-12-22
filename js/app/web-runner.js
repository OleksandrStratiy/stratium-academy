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
 *   cssProp    {selector, prop, value}        — обчислений стиль (колір можна писати як red чи #f00)
 *   title      {value}                        — заголовок вкладки
 *   noText     {value}                        — цього тексту НЕ видно на сторінці
 *   codeRegex  {pattern, flags?, min?, max?}  — шаблон у самому коді
 *   imgLoaded  {selector}                     — картинка справді завантажилась (шлях правильний)
 *   anchors    {min}                          — посилання-якорі href="#id", для яких на сторінці є елемент з таким id
 */
window.App.webRunner = (function () {
  "use strict";

  let webMode = false;
  let changeHandler = null;
  let previewTimer = null;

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
            const got = win.getComputedStyle(el).getPropertyValue(t.prop).trim();
            const want = computedOf(doc, win, t.prop, t.value).trim();
            r.pass = got === want;
            r.want = `${t.prop}: ${t.value}`; r.got = `${t.prop}: ${got}`;
            if (!r.pass) r.reason = "Стиль не той";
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
      #webPreview { display:none; width:100%; min-height:300px; height:340px; border:0; border-radius:10px; background:#fff; }
      .web-expected { width:100%; height:170px; border:1px solid var(--border); border-radius:10px; background:#fff; }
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

  function showPreview(code) {
    const frame = previewFrame();
    if (frame) frame.srcdoc = String(code ?? "");
  }

  /**
   * Налаштовує урок під курс: для вебу — редактор HTML і живий перегляд.
   * @param {{isWeb:boolean, task:object, cm:object, ensureTabs:Function, switchTab:Function}} ctx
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

  /**
   * Скорочення як у VS Code (Emmet): «!» + Tab → скелет сторінки.
   * @returns {boolean} true, якщо скорочення спрацювало
   */
  function expandAbbr(cm) {
    if (!webMode || cm.somethingSelected()) return false;
    const cur = cm.getCursor();
    const line = cm.getLine(cur.line);
    if (line.trim() !== "!" || cur.ch !== line.length) return false;
    cm.replaceRange(SKELETON_LINES.join("\n"), { line: cur.line, ch: 0 }, { line: cur.line, ch: line.length });
    cm.setCursor({ line: cur.line + 4, ch: 9 }); // всередину <title></title>
    return true;
  }

  /** Курсор — у порожнє тіло сторінки, щоб одразу писати вміст. */
  function focusBody(cm) {
    const lines = cm.getValue().split("\n");
    const open = lines.findIndex((l) => /<body[^>]*>\s*$/i.test(l));
    const close = lines.findIndex((l) => /^\s*<\/body>/i.test(l));
    if (open < 0 || close !== open + 2 || lines[open + 1].trim() !== "") return;
    cm.setCursor({ line: open + 1, ch: lines[open + 1].length });
  }

  function mountLesson({ isWeb, task, cm, ensureTabs, switchTab }) {
    ensureStyles();
    const wasWeb = webMode;
    webMode = !!isWeb;

    cm.setOption("mode", isWeb ? "htmlmixed" : "python");
    // Закривний тег дописуємо одразу; на окремі рядки розносимо лише «контейнери»,
    // а заголовки, абзаци й пункти лишаються в одному рядку: <h2>|</h2>
    cm.setOption("autoCloseTags", isWeb ? {
      whenOpening: true,
      whenClosing: true,
      indentTags: ["html", "head", "body", "ul", "ol", "table", "tr", "div", "nav", "header", "main", "section", "footer", "form", "select"]
    } : false);
    cm.setOption("indentUnit", isWeb ? 2 : 4);

    if (isWeb) focusBody(cm);

    const fileLabel = document.querySelector(".editor-head > span");
    if (fileLabel) fileLabel.textContent = isWeb ? "index.html" : "main.py";

    if (changeHandler) { cm.off("change", changeHandler); changeHandler = null; }

    ensureTabs();
    const tabTerminal = document.getElementById("tabTerminal");
    const tab = previewTab();
    if (tabTerminal) tabTerminal.style.display = isWeb ? "none" : "";
    if (tab) {
      tab.style.display = isWeb ? "" : "none";
      tab.onclick = () => switchTab("preview");
    }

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
        sample.innerHTML = `<iframe class="web-expected" sandbox="allow-same-origin" title="Зразок"></iframe><div class="web-expected-label">Так має виглядати сторінка (зразок)</div>`;
        const sampleFrame = sample.querySelector("iframe");
        wireLinks(sampleFrame);
        // Висота зразка — під його вміст, щоб не обрізати картинки
        sampleFrame.addEventListener("load", () => {
          const h = sampleFrame.contentDocument?.documentElement?.scrollHeight || 0;
          if (h) sampleFrame.style.height = `${Math.min(Math.max(h + 8, 120), 420)}px`;
        });
        sampleFrame.srcdoc = task.expectedHtml;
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

  return { run, render, mountLesson, showPreview, expandAbbr, isWebMode: () => webMode };
})();
