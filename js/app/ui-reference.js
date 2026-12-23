window.App = window.App || {};

/**
 * Сторінка «Теорія»: Python (Junior, Middle) і веб (Junior).
 *   #/reference                 — усі теми курсу, який дивились востаннє
 *   #/reference/py  |  /web     — усі теми Python або веб
 *   #/reference/vars/box        — одна сторінка теми Python (одна думка)
 *   #/reference/web/page/pair   — одна сторінка теми вебу
 *   …/sheet|errors|words        — шпаргалка, помилки, словничок
 *
 * Зміст: js/app/reference-data.js і reference-web-data.js (генеруються, див. tools/theory).
 */
window.App.uiReference = (function () {
  "use strict";

  function create(deps) {
    const {
      $, setActiveView, viewReference, renderSidebarHome, escapeHtml: esc,
      goto, state, canOpenModule, listTasks, explainPythonError
    } = deps;

    const art = window.App.theoryArt;
    const runner = window.App.miniRunner;
    const EMPTY = { topics: [], errors: [], words: [] };
    const COURSES = {
      py: {
        key: "py", id: "python_basics", mode: "python", file: "main.py", name: "Python", icon: "ri-terminal-box-line", data: () => window.App.theoryData || EMPTY,
        find: "Що шукаєш? Наприклад: input", retry: ["текст", "цикл", "if"], sheet: "Усі команди на одній сторінці",
        errors: ["Що означає помилка", "Прочитай, знайди, виправ", "Помилка — це підказка: Python каже, де йому незрозуміло. Спершу подивись на номер рядка, а тоді шукай тут назву."],
        words: "Команди Python — це звичайні англійські слова. Знаєш переклад — легше запам’ятати."
      },
      web: {
        key: "web", id: "web_basics", mode: "htmlmixed", file: "index.html", name: "Веб", icon: "ri-html5-line", data: () => window.App.theoryWebData || EMPTY,
        find: "Що шукаєш? Наприклад: рамка", retry: ["картинка", "колір", "href"], sheet: "HTML і CSS коротко",
        errors: ["Чому виглядає не так", "Подивись на сторінку, знайди причину", "Браузер не пише про помилки, а просто малює неправильно. Знайди тут, що бачиш на сторінці, і дізнайся чому."],
        words: "Теги й властивості — це англійські слова. Знаєш слово — не забудеш команду."
      }
    };
    let course = COURSES.py;
    const isWeb = () => course.key === "web";
    const data = () => course.data();
    const tools = () => [
      { id: "sheet", title: "Шпаргалка", text: course.sheet, icon: "ri-file-list-3-line" },
      { id: "errors", title: course.errors[0], text: course.errors[1], icon: "ri-bug-line" },
      { id: "words", title: "Словничок", text: "Як читати англійські слова", icon: "ri-translate-2" }
    ];
    const plural = (n, one, few, many) => `${n} ${n % 10 === 1 && n % 100 !== 11 ? one : n % 10 > 1 && n % 10 < 5 && (n % 100 < 10 || n % 100 > 20) ? few : many}`;

    let root = null;
    let here = { topic: null, index: 0 };

    // ───────── Що вже прочитано (дрібна зручність, лише в цьому браузері) ─────────

    const LAST = "stratium_theory_last";
    const who = () => `${isWeb() ? "web_" : ""}${state?.user?.role || "x"}_${state?.user?.name || "guest"}`;
    const load = (k) => { try { return localStorage.getItem(k); } catch { return null; } };
    const save = (k, v) => { try { localStorage.setItem(k, v); } catch {} };
    const seen = () => { try { return JSON.parse(load(`stratium_theory_${who()}`) || "{}"); } catch { return {}; } };
    function markSeen(id) {
      save(`stratium_theory_at_${who()}`, id);
      const s = seen();
      if (!s[id]) { s[id] = 1; save(`stratium_theory_${who()}`, JSON.stringify(s)); }
    }
    const readCount = (t, s) => t.cards.filter((c) => s[`${t.id}/${c.id}`]).length;

    // ───────── Вимова англійських слів ─────────

    const canSay = "speechSynthesis" in window && typeof SpeechSynthesisUtterance === "function";
    function sayWord(text) {
      const u = new SpeechSynthesisUtterance(text.replace(/\(.*?\)/g, "").trim());
      u.lang = "en-US"; u.rate = 0.8;
      const v = speechSynthesis.getVoices().find((x) => /^en/i.test(x.lang));
      if (v) u.voice = v;
      speechSynthesis.cancel(); speechSynthesis.speak(u);
    }
    const sayBtn = (en) => canSay ? `<button type="button" class="th-voice" data-say="${esc(en)}" aria-label="Послухати ${esc(en)}"><i class="ri-volume-up-fill"></i></button>` : "";

    // ───────── Код: підсвітка ─────────

    const modeOf = (code) => !isWeb() ? course.mode
      : /<[a-z!/]/i.test(code) ? "htmlmixed"
      : /[{}]/.test(code) ? "css"
      : /^\s*[a-z-]+\s*:/.test(code) ? { name: "css", inline: true } : "htmlmixed";
    // Імена кольорів CodeMirror позначає як keyword, а коди з решіткою — як atom
    const isColor = (text, style) => (/^#[0-9a-f]{3,8}$/i.test(text) && /\batom\b/.test(style || "") || /^[a-z]{3,}$/i.test(text) && /\bkeyword\b/.test(style || "")) && !!window.CSS?.supports?.("color", text);

    /** → масив рядків з підсвіткою (код читається цілим, тому тег може тягнутися на кілька рядків) */
    function hlLines(code) {
      if (!window.CodeMirror?.runMode) return code.split("\n").map(esc);
      const out = [""];
      window.CodeMirror.runMode(code, modeOf(code), (text, style) => {
        text.split("\n").forEach((part, i) => {
          if (i) out.push("");
          if (!part) return;
          const word = style ? `<span class="${style.split(" ").map((s) => `cm-${s}`).join(" ")}">${esc(part)}</span>` : esc(part);
          out[out.length - 1] += isWeb() && isColor(part, style) ? `<span class="th-color"><b class="th-dot" style="background:${esc(part)}"></b>${word}</span>` : word;
        });
      });
      return out;
    }
    const hl = (code) => hlLines(code).join("\n") || "&nbsp;";
    const pre = (code) => `<pre class="th-pre">${hl(code)}</pre>`;
    const lines = (code, cls = () => "") => hlLines(code)
      .map((l, i) => `<div class="th-line ${cls(i + 1)}" data-line="${i + 1}"><i>${i + 1}</i><span>${l || "&nbsp;"}</span></div>`).join("");
    /** Вивід: ⟦так⟧ позначено те, що ввела людина */
    const screenText = (t) => esc(t).replace(/⟦(.*?)⟧/g, '<b class="th-typed">$1</b>');

    /** Кольоровий квадратик біля кожного кольору в редакторі: клац — і відкриється палітра */
    function colorDots(cm) {
      const ctx = document.createElement("canvas").getContext("2d");
      const hex = (c) => { ctx.fillStyle = "#000"; ctx.fillStyle = c; return ctx.fillStyle; };
      let marks = [], busy = false;
      const draw = () => {
        if (busy) return;
        marks.forEach((m) => m.clear()); marks = [];
        for (let line = 0; line < cm.lineCount(); line++) cm.getLineTokens(line).forEach((t) => {
          if (!isColor(t.string, t.type)) return;
          const i = document.createElement("input");
          let end = t.end;
          i.type = "color"; i.value = hex(t.string); i.className = "th-dot"; i.title = "Обрати інший колір"; i.tabIndex = -1;
          i.oninput = () => { busy = true; cm.replaceRange(i.value, { line, ch: t.start }, { line, ch: end }); end = t.start + i.value.length; };
          i.onchange = () => { busy = false; draw(); };
          marks.push(cm.setBookmark({ line, ch: t.start }, { widget: i }));
        });
      };
      cm.on("change", draw);
      draw();
    }

    // ───────── Намальована сторінка (веб) ─────────

    // Приклад може мати css окремо від html: дитина бачить лише CSS, а сторінка малюється повна
    const pageOf = (o) => o.css == null ? o.code : `<style>${o.wrap ? `${o.wrap} { ${o.css} }` : o.css}</style>${o.html}`;
    const codeOf = (o) => o.css == null ? o.code : o.css;

    /** Малює код учня в окремій «пісочниці»: стилі порталу туди не потрапляють і звідти не виходять, скрипти вилучено */
    function drawPage(host, code, { onLink, onSend } = {}) {
      const doc = new DOMParser().parseFromString(code, "text/html");
      doc.querySelectorAll("script,iframe,frame,object,embed,link,meta,base").forEach((e) => e.remove());
      doc.querySelectorAll("*").forEach((e) => [...e.attributes].forEach((a) => {
        if (/^on/i.test(a.name) || /^\s*javascript:/i.test(a.value)) e.removeAttribute(a.name);
      }));
      const shadow = host.shadowRoot || host.attachShadow({ mode: "open" });
      const sheet = document.createElement("div");
      sheet.style.cssText = `all:initial;display:block;flex:1 0 auto;width:100%;box-sizing:border-box;position:relative;contain:paint;overflow-wrap:break-word;color:#000;font:16px "Times New Roman",Times,serif;zoom:${host.dataset.small ? 1 : 1.125}`;
      // Справжні <html>, <head> і <body>: тоді селектори body чи h1 працюють, як на звичайній сторінці
      sheet.append(document.importNode(doc.documentElement, true));
      shadow.replaceChildren(sheet);
      const body = sheet.querySelector("body"), bg = body && getComputedStyle(body);
      if (bg && (bg.backgroundImage !== "none" || !/^(transparent|rgba\(0, 0, 0, 0\))$/.test(bg.backgroundColor))) {
        // Браузер фарбує фоном body все вікно, а не лише сам body
        ["backgroundColor", "backgroundImage", "backgroundSize", "backgroundRepeat", "backgroundPosition"].forEach((k) => { sheet.style[k] = bg[k]; });
        body.style.background = "none";
      }
      sheet.addEventListener("submit", (e) => {
        e.preventDefault();
        onSend?.([...new FormData(e.target)], !!e.target.querySelector("[name]"));
      });
      sheet.addEventListener("click", (e) => {
        const a = e.target.closest?.("a");
        if (!a) return;
        e.preventDefault();
        const href = (a.getAttribute("href") || "").trim();
        if (href.startsWith("#")) {
          const to = href.length > 1 && [...sheet.querySelectorAll("[id]")].find((x) => x.id === href.slice(1));
          if (to) {
            const box = sheet.getBoundingClientRect(), k = box.width / host.clientWidth || 1;   // старі браузери міряють zoom інакше
            host.scrollTo({ top: (to.getBoundingClientRect().top - box.top) / k - 6, behavior: "smooth" });
            to.animate?.([{ background: "#fde047" }, { background: "transparent" }], 1400);
          }
        } else if (href && onLink) onLink(href, a.target === "_blank");
      });
      return doc.title.trim();
    }

    /** Маленький браузер з вкладкою: показує сторінку, а також що станеться після кліку на посилання чи кнопку форми */
    function browser(el, { scroll = false } = {}) {
      el.classList.add("th-browser");
      el.innerHTML = `<div class="th-tabs"></div><div class="th-paper ${scroll ? "scroll" : ""}"${scroll > 1 ? ` style="max-height:${scroll}px"` : ""}></div><div class="th-away" hidden></div><p class="th-sent" aria-live="polite" hidden></p>`;
      const [tabs, paper, away, sent] = el.children;
      let title = "", other = null, watch = 0;
      const paint = () => {
        const mine = esc(title || "Без назви"), to = other && esc(other.name);
        tabs.innerHTML = !other ? `<span class="on">${mine}</span>`
          : other.tab ? `<button type="button" data-home>${mine}</button><span class="on">${to}</span>` : `<span class="on">${to}</span>`;
        paper.hidden = !!other; away.hidden = !other; sent.hidden = true;
        if (other) {
          away.innerHTML = other.ok
            ? `<b>Тут відкрився сайт ${to}</b><p>${other.tab ? "Він у новій вкладці. Твоя сторінка чекає в сусідній." : "Він став на місце твоєї сторінки. Її більше не видно!"}</p>
               <div class="th-bar"><button type="button" class="th-btn main" data-home><span>${other.tab ? "До моєї вкладки" : "Повернутися"}</span></button><a href="${esc(other.href)}" target="_blank" rel="noopener noreferrer">Відкрити справжній сайт</a></div>`
            : `<b>Не знайдено: ${to}</b><p>Браузер шукав такий файл на твоєму сайті. Якщо це інший сайт, почни адресу з https://</p>
               <div class="th-bar"><button type="button" class="th-btn main" data-home><span>Повернутися</span></button></div>`;
        }
        el.querySelectorAll("[data-home]").forEach((b) => { b.onclick = () => { other = null; paint(); }; });
      };
      const onLink = (href, tab) => {
        let url = null;
        try { url = /^https?:\/\//i.test(href) ? new URL(href) : null; } catch {}
        other = { ok: !!url, name: url ? url.host.replace(/^www\./, "") : href, href: url ? url.href : "", tab };
        paint();
      };
      const onSend = (list, named) => {
        sent.hidden = false;
        sent.innerHTML = list.length ? `<b>Сервер отримав би:</b> ${list.map(([k, v]) => `<code>${esc(k)} = ${esc(String(v) || "порожньо")}</code>`).join(" ")}`
          : named ? "<b>Сервер отримав би порожню відповідь.</b>"
          : `<b>Сервер нічого не отримав би:</b> у полів немає <code>name</code>.${here.topic?.cards[here.index]?.id === "send" ? "" : " Навіщо воно, дізнаєшся на сторінці «Що станеться після кнопки»."}`;
      };
      return (code) => {
        const was = title;
        title = drawPage(paper, code, { onLink, onSend });
        other = null; paint();
        if (was && was !== title) { tabs.classList.add("new"); clearTimeout(watch); watch = setTimeout(() => tabs.classList.remove("new"), 900); }
      };
    }

    // ───────── Блоки ─────────

    let live = {};   // дані інтерактивних блоків поточної сторінки
    const keep = (kind, d) => { const id = `b${Object.keys(live).length}`; live[id] = d; return `data-kind="${kind}" data-b="${id}"`; };

    const paper = (code) => `<div class="th-paper" data-small="1" ${keep("paper", code)}></div>`;
    const chips = (list, cls = "") => `<div class="th-chips ${cls}">${list.map((t, i) => `<button type="button" data-i="${i}">${esc(t)}</button>`).join("")}</div>`;
    const slider = ([k, label, from, to, step, at]) => `<label class="th-slider"><code>${esc(label)}</code><input type="range" data-k="${k}" min="${from}" max="${to}" step="${step || 1}" value="${at}" aria-label="${esc(label)}"><output></output></label>`;
    const stepHead = `<div class="th-talk">${art.bit("idle")}<div><span class="th-count"></span><p class="th-say" aria-live="polite"></p></div>
      <button type="button" class="th-btn" data-step="-1" aria-label="Крок назад"><i class="ri-arrow-left-line"></i></button><button type="button" class="th-btn main" data-step="1"></button></div>`;
    const screenBox = (cap) => `<div class="th-screen"><small>${cap}</small><pre></pre></div>`;
    const tryIt = (t) => t ? `<p class="th-ask"><i class="ri-pencil-fill"></i><span><b>Спробуй.</b> ${esc(t)}</span></p>` : "";

    const BLOCKS = {
      rule: (x) => `<div class="th-rule"><p>${x}</p></div>`,
      tip: (x) => `<div class="th-tip">${art.bit("happy")}<p>${x}</p></div>`,
      // Довгий код і пояснення поруч не вміщаються — тоді пояснення стає під кодом
      table: (rows, plain) => `<table class="th-table ${plain !== true && rows.some(([c]) => c.length > 19) ? "stack" : ""}"><tbody>${rows.map(([a, b]) => `<tr><td><code>${esc(a)}</code></td><td>${esc(b)}</td></tr>`).join("")}</tbody></table>`,
      parts: (ps) => `<div class="th-parts">${ps.map(([c, l]) => `<div><code>${esc(c)}</code><span>${esc(l)}</span></div>`).join("")}</div>`,
      zones: ({ code, marks }) => {
        const ls = hlLines(code);
        return `<div class="th-zones">${marks.map(([a, b, l], i) => `<div class="z${i % 5}"><pre class="th-pre">${ls.slice(a - 1, b).join("\n")}</pre><span>${esc(l)}</span></div>`).join("")}</div>`;
      },
      vs: (vs, look) => `<div class="th-vs ${vs.length === 1 ? "one" : ""} ${!look && vs.some((v) => codeOf(v).split("\n").some((l) => l.length > 25)) ? "long" : ""}">${vs.map((v) => `
        <section class="th-win ${v.ok === true ? "good" : v.ok === false ? "bad" : ""}">
          <h4>${v.ok === true ? '<i class="ri-check-line"></i>' : v.ok === false ? '<i class="ri-close-line"></i>' : ""}<span>${esc(v.t)}</span></h4>
          ${look === true ? "" : pre(codeOf(v))}
          ${isWeb() ? paper(pageOf(v)) : v.out ? `<pre class="th-out">${screenText(v.out)}</pre>` : ""}
          ${v.err ? `<p class="th-err">${esc(errorName(v.err))}</p>` : ""}
          ${v.note ? `<p>${esc(v.note)}</p>` : ""}
        </section>`).join("")}</div>`,
      look: (vs) => BLOCKS.vs(vs, true),
      run: (r) => `
        <div class="th-run th-win" ${keep("run", r)}>
          <div class="th-head"><b class="th-file">${course.file}</b>
            <button type="button" class="th-btn" data-back hidden><i class="ri-arrow-go-back-line"></i><span>Як було</span></button>
            <button type="button" class="th-btn main" data-go><i class="ri-play-fill"></i><span>Запустити</span></button></div>
          <div class="th-edit"><textarea spellcheck="false" aria-label="Код прикладу">${esc(r.code)}</textarea></div>
          <div class="th-screen"><small>${r.sample ? "На екрані буде, наприклад:" : "На екрані буде:"}</small><pre>${screenText(r.out || "")}</pre></div>
          ${tryIt(r.ask)}
        </div>`,
      trace: (t) => `
        <div class="th-trace th-win" ${keep("trace", t)}>${stepHead}
          <div class="th-trace__top"><div class="th-code">${lines(t.code)}</div><div class="th-boxes"></div></div>
          ${screenBox("На екрані:")}
        </div>`,
      flow: (f) => `
        <div class="th-flow th-win" ${keep("flow", f)}>
          <div class="th-sliders">${slider(["v", f.v, f.from, f.to, f.step, f.at])}</div>
          <div class="th-code"></div>
          ${screenBox("На екрані:")}
        </div>`,
      pick: (p) => `
        <div class="th-pick th-win" ${keep("pick", p)}>
          <div class="th-ques"><h4>${esc(p.q)}</h4>${chips(p.opts.map((o) => o[0]))}</div>
          <div data-out></div>
        </div>`,
      judge: (j) => `
        <div class="th-pick th-card" ${keep("judge", j)}>
          <h4>${esc(j.q)}</h4>${chips(j.items.map((o) => o[0]), j.yes ? "words" : "mono")}
          <p class="th-why" aria-live="polite"></p>
        </div>`,
      jars: (j) => `
        <div class="th-pick th-card" ${keep("jars", j)}>
          <h4>${esc(j.q)}</h4>${chips(j.items.map((o) => o[0]), "mono")}
          <div class="th-jars">${[["int", "цілі"], ["float", "дроби"], ["str", "текст"], ["bool", "так або ні"]].map(([a, b]) => `<div><div></div><code>${a}</code><span>${b}</span></div>`).join("")}</div>
          <p class="th-why" aria-live="polite"></p>
        </div>`,
      html: (h) => `
        <div class="th-run th-html th-win ${h.code.split("\n").length > 9 ? "flip" : ""}" ${keep("html", h)}>
          <div class="th-head slim"><b class="th-file">${course.file}</b><button type="button" class="th-btn" data-back hidden><i class="ri-arrow-go-back-line"></i><span>Як було</span></button></div>
          <div class="th-edit"><textarea spellcheck="false" aria-label="Код сторінки">${esc(h.code)}</textarea></div>
          <div data-page></div>
          ${tryIt(h.ask)}
        </div>`,
      build: (b) => `<div class="th-trace th-build th-win" ${keep("build", b)}>${stepHead}<div class="th-code"></div><div data-page></div></div>`,
      nest: (n) => `<div class="th-pick th-nests th-card" ${keep("nest", n)}><div data-tree></div><p class="th-why" aria-live="polite">Натисни на будь-яку коробку.</p></div>`,
      turn: (t) => {
        const vars = t.vars || [["v", t.v, t.from, t.to, t.step, t.at]];
        return `<div class="th-flow th-win ${codeOf(t).split("\n").length > 4 ? "flip" : ""}" ${keep("turn", { ...t, vars })}><div class="th-sliders">${vars.map(slider).join("")}</div><div data-out></div><div class="th-paper"></div></div>`;
      },
      toggle: (t) => `<div class="th-win" ${keep("toggle", t)}><div class="th-ques">${chips(t.labels, "duo")}</div><div data-out></div><div class="th-paper"></div></div>`,
      match: (m) => `
        <div class="th-pick th-win" ${keep("match", m)}>
          <div class="th-ques"><h4>${esc(m.q)}</h4>${chips(m.opts.map((o) => o[0]), "mono")}</div>
          <div class="th-code"></div><div class="th-paper"></div><p class="th-foot-note" aria-live="polite"></p>
        </div>`,
      tablegen: (d) => `<div class="th-win" ${keep("tablegen", { ...d })}></div>`,
      palette: (p) => `
        <div class="th-win" ${keep("palette", p)}>
          <div data-out></div><div class="th-paper"></div>
          <div class="th-pal">${p.map(([n, ua], i) => `<button type="button" data-i="${i}"><i style="background:${n}"></i><b>${n}</b><span>${esc(ua)}</span></button>`).join("")}</div>
        </div>`,
      mix: (d) => `
        <div class="th-win" ${keep("mix", d)}>
          <div class="th-lamps">${["r", "g", "b"].map((k) => `<i data-lamp="${k}"></i>`).join("")}<b></b></div>
          <div class="th-sliders rgb">${slider(["r", "червона", 0, 255, 5, d.r])}${slider(["g", "зелена", 0, 255, 5, d.g])}${slider(["b", "синя", 0, 255, 5, d.b])}</div>
          <div data-out></div>
        </div>`,
      hex: (d) => `
        <div class="th-win" ${keep("hex", d)}>
          <div class="th-ques th-hex"><input type="color" value="${d.at}" aria-label="Обрати колір"><h4>Клацни на квадрат і обери колір</h4></div>
          <div data-parts></div><div data-out></div><div class="th-paper"></div>
        </div>`,
      boxmodel: (d) => `
        <div class="th-win" ${keep("boxmodel", d)}>
          <div class="th-bm"><span>сусід</span><div data-l="m"><div data-l="b"><div data-l="p"><div>вміст</div></div></div></div><span>сусід</span></div>
          <div class="th-sliders bm">${slider(["m", "margin", 0, 40, 2, d.m])}${slider(["b", "border", 0, 20, 1, d.b])}${slider(["p", "padding", 0, 40, 2, d.p])}</div>
          <div data-out></div>
        </div>`,
      site: (d) => `
        <div class="th-win th-site" ${keep("site", d)}>
          <div class="th-ques"><h4>${esc(d.q)}</h4><div class="th-chips dots">${d.colors.map((c, i) => `<button type="button" data-i="${i}" style="--dot:${c}">${c}</button>`).join("")}</div></div>
          <div data-out></div>
          <div class="th-minis">${["Головна", "Новини", "Контакти"].map((t, i) => `<div><u></u><h5>${t}</h5>${"<i></i>".repeat(3 - i % 2)}<b></b></div>`).join("")}</div>
          <p class="th-foot-note">Один рядок у style.css — і змінились усі три сторінки.</p>
        </div>`,
      todo: (list) => `<div class="th-card th-todo" ${keep("todo", list)}>${list.map((t) => `<label><input type="checkbox"><span>${esc(t)}</span></label>`).join("")}<p class="th-why" aria-live="polite"></p></div>`,
      divide: (d) => `<div class="th-pick th-card" ${keep("divide", { ...d })}></div>`,
      compare: (d) => `<div class="th-pick th-card" ${keep("compare", { ...d })}></div>`,
      range: (d) => `<div class="th-pick th-card" ${keep("range", { ...d })}></div>`,
      ends: (d) => `<div class="th-pick th-card" ${keep("ends", { ...d })}></div>`,
      letters: (d) => `<div class="th-pick th-card" ${keep("letters", { ...d })}></div>`,
      switches: (d) => `<div class="th-pick th-card" ${keep("switches", { ...d })}></div>`,
      dice: () => `<div class="th-pick th-card th-dice" ${keep("dice", {})}><div class="th-die"></div><div><button type="button" class="th-btn main"><i class="ri-dice-line"></i><span>Кинути</span></button><p class="th-why">Клацни і подивись, що випаде.</p></div></div>`,
      chance: (d) => `<div class="th-pick th-card" ${keep("chance", { ...d })}></div>`
    };

    const block = (b) => typeof b === "string" ? `<p>${b}</p>` : Object.keys(b).map((k) => BLOCKS[k] ? BLOCKS[k](b[k]) : "").join("");
    const errorName = (id) => {
      const e = data().errors.find((x) => x.id === id);
      return e ? `${id}. ${e.ua}.` : id;
    };

    const stepper = (k, v, label) => `<div class="th-stepper"><span>${label}</span><button type="button" data-d="${k}:-1" aria-label="${label}: менше">−</button><b>${v}</b><button type="button" data-d="${k}:1" aria-label="${label}: більше">+</button></div>`;
    /** Модель з лічильниками −/+: перемальовується при кожній зміні */
    function model(el, d, limits, draw) {
      const paint = (focusKey) => {
        el.innerHTML = draw(d);
        el.querySelectorAll("[data-src]").forEach((p) => drawPage(p, p.dataset.src));
        if (focusKey) el.querySelector(`[data-d="${focusKey}"]`)?.focus();
      };
      el.addEventListener("click", (e) => {
        const b = e.target.closest("[data-d]");
        if (!b) return;
        const [k, s] = b.dataset.d.split(":");
        let v = d[k] + Number(s);
        if (k === "s" && v === 0) v += Number(s);   // крок 0 не буває
        d[k] = Math.min(limits[k][1], Math.max(limits[k][0], v));
        paint(b.dataset.d);
      });
      paint();
    }
    /** Кнопки «обери одне»: set(i) — що зробити; перша обрана одразу */
    function choose(el, set, first = 0) {
      const bs = [...el.querySelectorAll("[data-i]")];
      const go = (i) => { bs.forEach((b, k) => b.setAttribute("aria-pressed", k === i)); set(i); };
      bs.forEach((b, i) => { b.onclick = () => go(i); });
      go(first);
    }
    /** Повзунки: paint отримує {ключ: значення} */
    function sliders(el, paint) {
      const rs = [...el.querySelectorAll('input[type="range"]')];
      const go = () => {
        const v = {};
        rs.forEach((r) => {
          v[r.dataset.k] = r.value;
          r.parentElement.querySelector("output").textContent = r.value;
          r.style.setProperty("--p", `${((r.value - r.min) / (r.max - r.min)) * 100}%`);
        });
        paint(v);
      };
      rs.forEach((r) => { r.oninput = go; });
      go();
    }
    /** «Крок» і «Назад»: paint(n), де 0 — ще не почали */
    function stepping(el, last, paint) {
      const cnt = el.querySelector(".th-count"), next = el.querySelector('[data-step="1"]'), prev = el.querySelector('[data-step="-1"]');
      let n = 0;
      const go = (to) => {
        n = to; paint(n);
        cnt.textContent = n ? `Крок ${n} з ${last}` : `Кроків: ${last}`;
        next.innerHTML = n === last ? `<i class="ri-restart-line"></i><span>Спочатку</span>` : `<span>Крок</span><i class="ri-arrow-right-line"></i>`;
        prev.disabled = !n;
      };
      const step = (to) => {
        go(to);
        const code = el.querySelector(".th-code"), on = code.querySelector(".on, .now");
        if (on) code.scrollTop += on.getBoundingClientRect().top - code.getBoundingClientRect().top - code.clientHeight / 2 + 20;
        reveal(el);
      };
      next.onclick = () => step(n === last ? 0 : n + 1);
      prev.onclick = () => step(Math.max(0, n - 1));
      go(0);
    }

    /** Результат має бути видно повністю, а не за нижніми кнопками (але й верх блока не ховаємо) */
    function reveal(box) {
      const foot = root.querySelector(".th-foot")?.getBoundingClientRect().top ?? viewReference.getBoundingClientRect().bottom;
      const over = box.getBoundingClientRect().bottom + 14 - foot;
      if (over > 0) viewReference.scrollTop += over;
    }

    const LIVE = {
      paper: (el, code) => drawPage(el, code),

      html(el, h) {
        const ta = el.querySelector("textarea"), back = el.querySelector("[data-back]");
        const show = browser(el.querySelector("[data-page]"), { scroll: h.scroll });
        const cm = window.CodeMirror?.fromTextArea?.(ta, {
          mode: "htmlmixed", indentUnit: 2, viewportMargin: Infinity, lineWrapping: true, lineNumbers: h.code.includes("\n"), autoCloseBrackets: true,
          autoCloseTags: { whenOpening: true, whenClosing: true, indentTags: ["ul", "ol"] },
          extraKeys: { Tab: (c) => c.somethingSelected() ? c.indentSelection("add") : c.replaceSelection("  "), Esc: (c) => c.getInputField().blur() }
        });
        const get = () => cm ? cm.getValue() : ta.value;
        const paint = () => { show(get()); back.hidden = get() === h.code; };
        cm ? cm.on("change", paint) : (ta.oninput = paint);
        back.onclick = () => { cm ? cm.setValue(h.code) : (ta.value = h.code); paint(); };
        paint();
        if (cm) { colorDots(cm); setTimeout(() => cm.refresh(), 0); }
      },

      build(el, b) {
        const code = el.querySelector(".th-code"), say = el.querySelector(".th-say");
        const show = browser(el.querySelector("[data-page]"));
        stepping(el, b.say.length, (n) => {
          const vis = b.lines.filter((l) => l[0] <= n), text = vis.map((l) => l[1]).join("\n");
          code.innerHTML = n ? lines(text, (i) => vis[i - 1][0] === n ? "on" : "") : `<div class="th-line"><span class="th-soft">${b.html ? "Стилів ще немає" : "Поки порожньо"}</span></div>`;
          show(b.html ? `<style>${text}</style>${b.html}` : text);
          say.textContent = n ? b.say[n - 1] : b.html ? "Сторінка вже є, стилів ще немає. Натисни «Крок»." : "Чистий аркуш. Натисни «Крок».";
        });
      },

      nest(el, d) {
        const doc = new DOMParser().parseFromString(d.code, "text/html");
        const top = /<html/i.test(d.code) ? [doc.documentElement] : /<body/i.test(d.code) ? [doc.body] : [...doc.body.children];
        const box = (e) => {
          const t = e.tagName.toLowerCase();
          const kids = [...e.childNodes].map((k) => k.nodeType === 1 ? box(k) : k.nodeType === 3 && k.data.trim() ? `<em>${esc(k.data.trim())}</em>` : "").join("");
          return `<div class="th-nest" data-t="${t}" tabindex="0" role="button" aria-label="Тег ${t}"><code>&lt;${t}&gt;</code>${kids}</div>`;
        };
        el.querySelector("[data-tree]").innerHTML = top.map(box).join("");
        const why = el.querySelector(".th-why"), all = [...el.querySelectorAll(".th-nest")];
        const pickBox = (b) => {
          all.forEach((x) => x.classList.toggle("on", x === b));
          why.innerHTML = `<b>&lt;${b.dataset.t}&gt;</b> ${esc(d.say[b.dataset.t] || "")}`;
        };
        all.forEach((b) => {
          b.onclick = (e) => { e.stopPropagation(); pickBox(b); };
          b.onkeydown = (e) => { if (e.target === b && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); pickBox(b); } };
        });
      },

      turn(el, t) {
        const out = el.querySelector("[data-out]"), pg = el.querySelector(".th-paper");
        sliders(el, (v) => {
          const put = (s) => s && Object.keys(v).reduce((x, k) => x.split(`{${k}}`).join(v[k]), s);
          const now = { code: put(t.code), css: put(t.css), html: t.html };
          out.innerHTML = pre(codeOf(now)); drawPage(pg, pageOf(now));
        });
      },

      toggle(el, t) {
        const out = el.querySelector("[data-out]"), pg = el.querySelector(".th-paper");
        choose(el, (i) => { out.innerHTML = t.show && i ? pre(t.css) : ""; drawPage(pg, i ? pageOf(t) : t.html); });
      },

      match(el, m) {
        const code = el.querySelector(".th-code"), pg = el.querySelector(".th-paper"), why = el.querySelector(".th-foot-note");
        // Кожен тег пам’ятає свій рядок, щоб підсвітити і елемент на сторінці, і його код
        const src = m.html.split("\n").map((l, i) => l.replace(/<([a-z][a-z0-9]*)/gi, `<$1 data-l="${i + 1}"`)).join("\n");
        choose(el, (i) => {
          const [sel, say] = m.opts[i], on = new Set();
          drawPage(pg, src);
          const hits = [...pg.shadowRoot.querySelectorAll(sel)];
          hits.forEach((h) => {
            const from = Number(h.dataset.l), n = h.outerHTML.split("\n").length;
            for (let k = 0; k < n; k++) on.add(from + k);
            h.style.cssText = "outline:3px solid #f97316;outline-offset:2px;background:#ffedd5";
          });
          code.innerHTML = lines(m.html, (n) => on.has(n) ? "on" : "off");
          why.innerHTML = `<b>Знайдено: ${hits.length}.</b> ${esc(say)}`;
        });
      },

      tablegen(el, d) {
        const W = [["Аня", "13", "малює"], ["Марко", "14", "плаває"], ["Софія", "13", "співає"], ["Тимур", "14", "грає"]];
        model(el, d, { r: [1, 4], c: [1, 3] }, ({ r, c }) => {
          const code = `<table border="1">\n${W.slice(0, r).map((w) => `  <tr> ${w.slice(0, c).map((x) => `<td>${x}</td>`).join(" ")} </tr>`).join("\n")}\n</table>`;
          return `<div class="th-ques"><h4>Додавай рядки й клітинки</h4><div class="th-steps">${stepper("r", r, "Рядків")}${stepper("c", c, "Клітинок")}</div></div>${pre(code)}<div class="th-paper" data-src="${esc(code)}"></div>
            <p class="th-foot-note">Рядків <b>tr</b>: ${r}. У кожному клітинок <b>td</b>: ${c}.</p>`;
        });
      },

      palette(el, p) {
        const out = el.querySelector("[data-out]"), pg = el.querySelector(".th-paper");
        choose(el, (i) => {
          const c = p[i][0];
          out.innerHTML = pre(`h1 { color: ${c}; }\nh2 { background: ${c}; }`);
          drawPage(pg, `<style>h1 { color: ${c}; margin: 0 } h2 { background: ${c}; margin: 6px 0 }</style><h1>Привіт!</h1><h2>&nbsp;</h2>`);
        }, 1);
      },

      mix(el) {
        const out = el.querySelector("[data-out]"), res = el.querySelector(".th-lamps b");
        sliders(el, ({ r, g, b }) => {
          const c = `rgb(${r}, ${g}, ${b})`;
          Object.entries({ r: `255 0 0`, g: `0 220 0`, b: `40 80 255` }).forEach(([k, x]) => { el.querySelector(`[data-lamp="${k}"]`).style.background = `rgb(${x} / ${{ r, g, b }[k] / 255})`; });
          res.style.background = c;
          out.innerHTML = pre(`background: ${c};`);
        });
      },

      hex(el) {
        const i = el.querySelector("input"), parts = el.querySelector("[data-parts]"), out = el.querySelector("[data-out]"), pg = el.querySelector(".th-paper");
        const paint = () => {
          const v = i.value, n = (k) => parseInt(v.slice(k, k + 2), 16);
          parts.innerHTML = BLOCKS.parts([["#", "код"], [v.slice(1, 3), `червона: ${n(1)}`], [v.slice(3, 5), `зелена: ${n(3)}`], [v.slice(5, 7), `синя: ${n(5)}`]]);
          out.innerHTML = pre(`h1 { color: ${v}; }`);
          drawPage(pg, `<h1 style="color:${v};margin:0">Мій колір</h1>`);
        };
        i.oninput = paint; paint();
      },

      boxmodel(el) {
        const L = (k) => el.querySelector(`[data-l="${k}"]`), out = el.querySelector("[data-out]");
        sliders(el, ({ m, b, p }) => {
          L("m").style.padding = `${m}px`; L("b").style.padding = `${b}px`; L("p").style.padding = `${p}px`;
          out.innerHTML = pre(`margin: ${m}px;\nborder: ${b}px solid orange;\npadding: ${p}px;`);
        });
      },

      site(el, d) {
        const out = el.querySelector("[data-out]"), box = el.querySelector(".th-minis");
        choose(el, (i) => { box.style.setProperty("--dot", d.colors[i]); out.innerHTML = pre(`/* style.css */\nh1, a { color: ${d.colors[i]}; }`); });
      },

      todo(el, list) {
        const why = el.querySelector(".th-why"), all = [...el.querySelectorAll("input")];
        const paint = () => {
          const n = all.filter((x) => x.checked).length;
          why.innerHTML = n === list.length ? "<b>Готово!</b> Можна показувати всім." : `Зроблено ${n} з ${list.length}.`;
          return n === list.length;
        };
        all.forEach((x) => { x.onchange = () => { if (paint()) party(); }; });
        paint();
      },

      run(el, r) {
        const ta = el.querySelector("textarea");
        const go = el.querySelector("[data-go]"), back = el.querySelector("[data-back]");
        const cap = el.querySelector("small"), scr = el.querySelector(".th-screen pre"), box = el.querySelector(".th-screen");
        const idle = `<i class="ri-play-fill"></i><span>Запустити</span>`;
        let running = false, errLine = null;
        const cm = window.CodeMirror?.fromTextArea?.(ta, {
          mode: "python", indentUnit: 4, viewportMargin: Infinity, lineNumbers: r.code.includes("\n"), autoCloseBrackets: true,
          extraKeys: { "Ctrl-Enter": () => play(), Tab: (c) => c.somethingSelected() ? c.indentSelection("add") : c.replaceSelection("    "), Esc: () => go.focus() }
        });
        const get = () => cm ? cm.getValue() : ta.value;
        cm?.on("change", () => {
          back.hidden = get() === r.code;
          if (errLine !== null) { cm.removeLineClass(errLine, "background", "th-badline"); errLine = null; }
        });
        const done = () => { running = false; go.innerHTML = idle; };
        async function play() {
          if (running) { runner.stop(); return; }
          running = true;
          go.innerHTML = `<i class="ri-stop-fill"></i><span>Зупинити</span>`;
          box.classList.add("on"); box.classList.remove("fail");
          cap.textContent = "На екрані:";
          scr.replaceChildren();
          reveal(box);
          setTimeout(() => reveal(box), 80);   // сусідній приклад міг дописати «Зупинено» й посунути цей
          const put = (t, cls) => { const s = document.createElement(cls ? "b" : "span"); if (cls) s.className = cls; s.textContent = t; scr.append(s); scr.scrollTop = scr.scrollHeight; };
          const res = await runner.run(get(), {
            out: (t) => put(t),
            input: (prompt, answer) => {
              put(prompt);
              const i = document.createElement("input");
              i.type = "text"; i.autocomplete = "off"; i.placeholder = "пиши тут"; i.setAttribute("aria-label", prompt || "Введи відповідь");
              scr.append(i); i.focus({ preventScroll: true }); reveal(box);
              i.onkeydown = (e) => {
                if (e.key !== "Enter") return;
                e.preventDefault(); const v = i.value; i.remove(); put(v, "th-typed"); put("\n"); answer(v);
              };
            }
          });
          if (!el.isConnected) return;
          done();
          scr.querySelector("input")?.remove();
          if (res.stopped) { put("\nЗупинено.", "th-soft"); return; }
          if (!res.ok) {
            box.classList.add("fail");
            const x = res.error === "NoPython"
              ? { short: "Python ще не завантажився.", tip: "Перевір інтернет і онови сторінку." }
              : explainPythonError(res.error);
            const p = document.createElement("p");
            p.className = "th-oops";
            p.textContent = `${res.line ? `Рядок ${res.line}. ` : ""}${x.short} ${x.tip}`;
            scr.append(p);
            if (cm && res.line) { errLine = res.line - 1; cm.addLineClass(errLine, "background", "th-badline"); }
          } else if (!scr.textContent) put("Програма нічого не показала.", "th-soft");
          reveal(box);
        }
        go.onclick = play;
        back.onclick = () => { runner.stop(); cm ? cm.setValue(r.code) : (ta.value = r.code); };
        setTimeout(() => cm?.refresh(), 0);
      },

      trace(el, t) {
        const code = el.querySelector(".th-code"), boxes = el.querySelector(".th-boxes"), scr = el.querySelector(".th-screen pre"), say = el.querySelector(".th-say");
        boxes.hidden = !t.steps.some((s) => Object.keys(s[1]).length);
        stepping(el, t.steps.length, (n) => {
          const s = n ? t.steps[n - 1] : null, before = n > 1 ? t.steps[n - 2][1] : {};
          code.querySelectorAll(".th-line").forEach((l) => l.classList.toggle("now", !!s && Number(l.dataset.line) === s[0]));
          boxes.innerHTML = s && Object.keys(s[1]).length
            ? Object.entries(s[1]).map(([k, v]) => `<div class="th-box ${before[k] !== v ? "new" : ""}"><span>${esc(k)}</span><b>${esc(v)}</b></div>`).join("")
            : `<p>Коробок ще немає</p>`;
          scr.innerHTML = s ? screenText(s[2]) + (s[4] ? '<b class="th-wait"></b>' : "") : "";
          say.textContent = s ? s[3] : "Програма ще не почалась. Натисни «Крок».";
        });
      },

      flow(el, f) {
        const code = el.querySelector(".th-code"), scr = el.querySelector(".th-screen pre");
        sliders(el, ({ v }) => {
          const [on, out] = f.runs[v] || [[], ""];
          code.innerHTML = lines(f.code.replace("{v}", v), (i) => on.includes(i) ? "on" : "off");
          scr.textContent = out || " ";
        });
      },

      pick(el, p) {
        const out = el.querySelector("[data-out]");
        choose(el, (i) => {
          const o = p.html ? { css: p.opts[i][1], html: p.html } : { code: p.opts[i][1] };
          out.innerHTML = `${pre(codeOf(o))}${isWeb() ? '<div class="th-paper"></div>' : `<div class="th-screen"><small>На екрані:</small><pre>${screenText(p.opts[i][2])}</pre></div>`}`;
          if (isWeb()) drawPage(out.querySelector(".th-paper"), pageOf(o));
        });
      },

      judge(el, j) {
        const why = el.querySelector(".th-why");
        why.textContent = " ";
        el.querySelectorAll("[data-i]").forEach((b) => {
          b.onclick = () => {
            const [, ok, text] = j.items[b.dataset.i];
            b.className = ok ? "yes" : j.yes ? "alt" : "no";
            const word = ok ? (j.yes || "Можна.") : (j.no || "Не можна.");
            why.innerHTML = `<b>${esc(word)}${/[.!?]$/.test(word) ? "" : ":"}</b> ${esc(text)}`;
          };
        });
      },

      jars(el, j) {
        const why = el.querySelector(".th-why"), js = [...el.querySelectorAll(".th-jars > div")];
        why.textContent = " ";
        el.querySelectorAll("[data-i]").forEach((b) => {
          b.onclick = () => {
            const [v, k, text] = j.items[b.dataset.i];
            b.disabled = true;
            js.forEach((x, i) => x.classList.toggle("hit", i === k));
            const chip = document.createElement("code"); chip.textContent = v; js[k].firstElementChild.append(chip);
            why.textContent = text;
          };
        });
      },

      divide(el, d) {
        model(el, d, { a: [1, 24], b: [1, 6] }, ({ a, b }) => {
          const q = Math.floor(a / b), r = a % b, candy = (n) => "<i></i>".repeat(n);
          return `<div class="th-steps">${stepper("a", a, "Цукерок")}${stepper("b", b, "Друзів")}</div>
            <div class="th-share">${Array.from({ length: b }, () => `<div><svg viewBox="0 0 30 30" aria-hidden="true"><circle cx="15" cy="15" r="14"/><path d="M10 11v3M20 11v3M9 18q6 6 12 0"/></svg><p>${candy(q)}</p></div>`).join("")}<div class="rest"><span>Лишилось</span><p>${candy(r) || "нічого"}</p></div></div>
            <table class="th-table"><tbody>
              <tr><td><code>${a} / ${b}</code></td><td><b>${Number.isInteger(a / b) ? `${a / b}.0` : Number((a / b).toFixed(2))}</b> точна відповідь</td></tr>
              <tr><td><code>${a} // ${b}</code></td><td><b>${q}</b> кожному</td></tr>
              <tr><td><code>${a} % ${b}</code></td><td><b>${r}</b> лишилось</td></tr></tbody></table>`;
        });
      },

      compare(el, d) {
        const S = [[">", "більше за", (a, b) => a > b], ["<", "менше за", (a, b) => a < b], [">=", "більше або рівно", (a, b) => a >= b], ["<=", "менше або рівно", (a, b) => a <= b], ["==", "однакові", (a, b) => a === b], ["!=", "різні", (a, b) => a !== b]];
        model(el, d, { a: [0, 10], b: [0, 10] }, ({ a, b }) => `<h4>Зміни числа. Де правда, а де ні?</h4><div class="th-steps">${stepper("a", a, "Перше")}${stepper("b", b, "Друге")}</div>
          <table class="th-table th-truth"><tbody>${S.map(([s, t, f]) => `<tr><td><code>${a} ${esc(s)} ${b}</code></td><td>${t}</td><td><b class="${f(a, b) ? "yes" : "no"}">${f(a, b) ? "True" : "False"}</b></td></tr>`).join("")}</tbody></table>`);
      },

      range(el, d) {
        model(el, d, { a: [-2, 12], b: [-2, 12], s: [-3, 3] }, ({ a, b, s }) => {
          const xs = []; for (let x = a; s > 0 ? x < b : x > b; x += s) xs.push(x);
          const lo = Math.min(a, b, ...xs), hi = Math.max(a, b, ...xs), cells = [];
          for (let x = lo; x <= hi; x++) cells.push(`<b class="${xs.includes(x) ? "in" : x === b ? "stop" : ""}">${x}</b>`);
          return `<h4>Покрути числа й подивись, що вийде</h4><div class="th-steps">${stepper("a", a, "Старт")}${stepper("b", b, "Стоп")}${stepper("s", s, "Крок")}</div>
            <pre class="th-pre big">${hl(`range(${a}, ${b}${s === 1 ? "" : `, ${s}`})`)}</pre>
            <div class="th-nums">${(s > 0 ? cells : cells.reverse()).join("")}</div>
            <p class="th-why">${xs.length ? `Вийшло чисел: ${xs.length}. Стоп ${b} не входить.` : "Порожньо! З таким кроком до стопу не дійти."}</p>`;
        });
      },

      ends(el, d) {
        model(el, d, { a: [0, 6], b: [2, 9] }, (m) => {
          if (m.b <= m.a) m.b = m.a + 1;
          const { a, b } = m, row = (f) => { let h = ""; for (let x = a; x <= b; x++) h += `<b class="${f(x) ? "in" : "stop"}">${x}</b>`; return h; };
          return `<div class="th-steps">${stepper("a", a, "Від")}${stepper("b", b, "До")}</div>
            ${pre(`range(${a}, ${b})`)}<div class="th-nums">${row((x) => x < b)}</div>
            ${pre(`random.randint(${a}, ${b})`)}<div class="th-nums">${row(() => true)}</div>
            <p class="th-why">У range останнє число ${b} не входить. У randint — входить.</p>`;
        });
      },

      /** Слово-потяг: i — одна літера, a і b — зріз */
      letters(el, d) {
        const ch = [...d.word], n = ch.length, one = d.i != null;
        model(el, d, { i: [-n, n - 1], a: [0, n], b: [0, n] }, (m) => {
          if (!one && m.b < m.a) m.b = m.a;
          const { i, a, b } = m, at = i < 0 ? n + i : i, on = (k) => one ? k === at : k >= a && k < b;
          const code = one ? `word[${i}]` : `word[${a}:${b}]`, res = one ? ch[at] : ch.slice(a, b).join("");
          return `<h4>${one ? "Обери номер літери" : "Обери початок і кінець"}</h4><div class="th-steps">${one ? stepper("i", i, "Номер") : stepper("a", a, "Від") + stepper("b", b, "До")}</div>
            <div class="th-train">${ch.map((c, k) => `<div class="${on(k) ? "in" : ""}"><i>${k}</i><b>${esc(c)}</b><i>${one ? k - n : "&nbsp;"}</i></div>`).join("")}</div>
            <pre class="th-pre big">${hl(`${code} == "${res}"`)}</pre>
            <p class="th-why">${one ? (i < 0 ? "Мінус — рахуємо з кінця." : i === 0 ? "Нуль — це перша літера." : `Номер ${i} — це літера «${ch[at]}».`) : b > a ? `Літер: ${b - a}. Номер ${b} не входить.` : "Порожньо: кінець не далі за початок."}</p>`;
        });
      },

      /** Два вимикачі й лампочка: коли спрацює and, а коли or */
      switches(el, d) {
        const on = { a: true, b: false }, f = (a, b) => d.op === "and" ? a && b : a || b, word = (x) => x ? "True" : "False";
        const paint = () => {
          const ok = f(on.a, on.b), all = [[true, true], [true, false], [false, true], [false, false]];
          el.innerHTML = `<h4>Поклацай вимикачі</h4><div class="th-sw">${["a", "b"].map((k) => `<button type="button" data-sw="${k}" aria-pressed="${on[k]}"><u></u><span>${esc(d[k])}</span></button>`).join(`<code>${d.op}</code>`)}</div>
            <p class="th-lamp ${ok ? "on" : ""}" aria-live="polite">${esc(ok ? d.yes : d.no)}</p>
            <pre class="th-pre">${hl(`${d.names[0]} = ${word(on.a)}\n${d.names[1]} = ${word(on.b)}\nif ${d.names[0]} ${d.op} ${d.names[1]}:\n    print("${d.yes}")\nelse:\n    print("${d.no}")`)}</pre>
            <table class="th-table th-truth"><tbody>${all.map(([a, b]) => `<tr class="${a === on.a && b === on.b ? "cur" : ""}"><td><code>${word(a)} ${d.op} ${word(b)}</code></td><td></td><td><b class="${f(a, b) ? "yes" : "no"}">${word(f(a, b))}</b></td></tr>`).join("")}</tbody></table>`;
          el.querySelectorAll("[data-sw]").forEach((b) => { b.onclick = () => { const k = b.dataset.sw; on[k] = !on[k]; paint(); el.querySelector(`[data-sw="${k}"]`).focus(); }; });
        };
        paint();
      },

      dice(el) {
        const P = [[], [4], [0, 8], [0, 4, 8], [0, 2, 6, 8], [0, 2, 4, 6, 8], [0, 2, 3, 5, 6, 8]];
        const die = el.querySelector(".th-die"), why = el.querySelector(".th-why"), past = [];
        const show = (n) => { die.innerHTML = Array.from({ length: 9 }, (_, i) => `<i class="${P[n].includes(i) ? "p" : ""}"></i>`).join(""); };
        show(5);
        el.querySelector("button").onclick = () => {
          const n = 1 + Math.floor(Math.random() * 6);
          show(n); past.unshift(n);
          die.classList.remove("roll"); void die.offsetWidth; die.classList.add("roll");
          why.innerHTML = `Випало <b>${n}</b>. ${past.length > 1 ? `До цього: ${past.slice(1, 9).join(", ")}.` : "Кинь ще!"}`;
        };
      },

      chance(el, d) {
        let hit = 0, all = 0, last = 0;
        el.innerHTML = `${slider(["p", "шанс зі 100", 5, 95, 5, d.p])}<div class="th-grid"></div><div class="th-bar"><button type="button" class="th-btn main"><i class="ri-sword-line"></i><span>Вдарити</span></button><p class="th-why" aria-live="polite"></p></div>`;
        const g = el.querySelector(".th-grid"), why = el.querySelector(".th-why");
        const cells = () => { g.innerHTML = Array.from({ length: 100 }, (_, i) => `<i class="${i < d.p ? "in" : ""} ${i + 1 === last ? "hit" : ""}"></i>`).join(""); };
        sliders(el, ({ p }) => { d.p = Number(p); hit = all = last = 0; why.textContent = "Зафарбовані клітинки — це влучні числа."; cells(); });
        el.querySelector("button").onclick = () => {
          last = 1 + Math.floor(Math.random() * 100); all++;
          const ok = last <= d.p; if (ok) hit++;
          why.innerHTML = `Випало <b>${last}</b>. ${ok ? "Потужний удар!" : "Звичайний удар."} Пощастило ${hit} з ${all}.`;
          cells();
        };
      }
    };

    function bindBlocks() {
      root.querySelectorAll("[data-b]").forEach((el) => LIVE[el.dataset.kind]?.(el, live[el.dataset.b]));
    }

    /** Конфеті: лише коли все правильно і людина не вимкнула анімації */
    function party() {
      if (typeof window.confetti === "function" && !window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) window.confetti({ particleCount: 110, spread: 80, origin: { y: 0.6 } });
    }

    // ───────── Перевір себе ─────────

    function bindQuiz(topic, card) {
      const el = root.querySelector("[data-quiz]");
      if (!el) return;
      const qs = card.quiz, got = [];
      const marks = (wait) => `<div class="th-marks" aria-hidden="true">${qs.map((_, i) => `<i class="${got[i] === true ? "yes" : got[i] === false ? "no" : i === got.length && !wait ? "now" : ""}">${got[i] === true ? '<span class="ri-check-line"></span>' : got[i] === false ? '<span class="ri-close-line"></span>' : i + 1}</i>`).join("")}</div>`;
      const ask = () => {
        const n = got.length;
        if (n === qs.length) return finish();
        const q = qs[n];
        el.innerHTML = `${marks()}<p class="th-count">Запитання ${n + 1} з ${qs.length}</p><h2>${esc(q.q)}</h2>${q.code ? pre(q.code) : ""}
          <div class="th-answers">${q.a.map((a, i) => `<button type="button" data-a="${i}">${/^<|="/.test(a) || (/[a-z(]/i.test(a) && !/[а-яіїєґ]/i.test(a)) ? `<code>${esc(a)}</code>` : esc(a)}</button>`).join("")}</div>
          <div class="th-verdict" aria-live="polite"></div>`;
        el.querySelectorAll("[data-a]").forEach((b) => {
          b.onclick = () => {
            const ok = Number(b.dataset.a) === q.ok, page = isWeb() && q.code && !q.norun;
            got.push(ok);
            el.querySelector(".th-marks").outerHTML = marks(true);
            el.querySelectorAll("[data-a]").forEach((x) => { x.disabled = true; if (Number(x.dataset.a) === q.ok) x.classList.add("yes"); });
            if (!ok) b.classList.add("no");
            el.querySelector(".th-verdict").innerHTML = `${art.bit(ok ? "happy" : "think")}<p><b>${ok ? "Правильно!" : "Не зовсім."}</b> ${esc(q.why)}</p><button type="button" class="th-btn main"><span>${n + 1 === qs.length ? "Підсумок" : "Далі"}</span><i class="ri-arrow-right-line"></i></button>${page ? '<div class="th-paper"></div>' : ""}`;
            if (page) drawPage(el.querySelector(".th-paper"), q.code);
            const nx = el.querySelector(".th-verdict button"); nx.onclick = ask; nx.focus({ preventScroll: true });
            nx.scrollIntoView({ block: "nearest" });
          };
        });
      };
      const finish = () => {
        const good = got.filter(Boolean).length, all = good === qs.length, ts = tasksOf(topic);
        el.innerHTML = `<div class="th-finish">${art.bit(all ? "happy" : "idle")}<div>${marks()}<h2>${good} з ${qs.length}</h2>
          <p>${all ? "Чудово! Тему зрозуміло. Час писати свій код." : "Добра спроба. Погортай сторінки теми ще раз — і повертайся."}</p>
          ${!ts.length ? '<p class="th-why">Завдання до цієї теми ще готуються. Поки що міняй приклади на її сторінках.</p>' : moduleOpen(topic) ? "" : '<p class="th-why">Завдання цієї теми відкриються, коли завершиш попередній модуль.</p>'}
          <div class="th-bar">${moduleOpen(topic) ? `<button type="button" class="th-btn main" data-practice><span>До завдань</span><i class="ri-arrow-right-line"></i></button>` : ""}
          <button type="button" class="th-btn" data-again><i class="ri-restart-line"></i><span>Ще раз</span></button></div></div></div>`;
        if (all) party();
        el.querySelector("[data-again]").onclick = () => { got.length = 0; ask(); };
        const p = el.querySelector("[data-practice]");
        if (p) p.onclick = () => practice(topic);
      };
      ask();
    }

    const tasksOf = (topic) => { try { return listTasks(course.id, topic.module) || []; } catch { return []; } };
    function moduleOpen(topic) {
      try { return tasksOf(topic).length > 0 && canOpenModule(course.id, topic.module); } catch { return false; }
    }
    function practice(topic) {
      const ts = tasksOf(topic);
      const t = ts.find((x) => !x.done) || ts[0];
      if (t) goto(`/lesson/${course.id}/${topic.module}/${t.taskId}`);
    }

    // ───────── Пошук ─────────

    const norm = (s) => String(s || "").toLowerCase().replace(/[’ʼ`´]/g, "'").replace(/<[^>]+>/g, " ").replace(/&lt;/g, "<").replace(/&gt;/g, ">");
    const indexes = {};
    function search(q) {
      let index = indexes[course.key];
      if (!index) {
        index = indexes[course.key] = [];
        data().topics.forEach((t) => t.cards.forEach((c) => {
          if (c.quiz) return;
          const text = (c.left || []).map((b) => typeof b === "string" ? b : b.rule || b.tip || (b.table || []).flat().join(" ")).join(" ");
          index.push({ to: `${t.id}/${c.id}`, title: c.title, sub: t.title, rgb: t.rgb, a: norm(`${c.title} ${c.find || ""} ${(c.words || []).map((w) => `${w.en} ${w.ua}`).join(" ")}`), b: norm(text) });
        }));
        data().errors.forEach((e) => index.push({ to: "errors", title: isWeb() ? e.ua : e.id, sub: course.errors[0], rgb: "239 68 68", a: norm(`${e.id} ${e.ua} помилка`), b: norm(e.why) }));
      }
      // Українські закінчення не важать: «картинка» знайде й «картинки».
      // Короткі слова («не», «в») пропускаємо, а короткі команди (br, if, =) — ні.
      const words = norm(q).split(/\s+/).filter(Boolean);
      const parts = words.filter((w) => w.length > 2 || !/^[а-яіїєґ']+$/.test(w)).map((w) => /[а-яіїєґ]/.test(w) && w.length > 4 ? w.slice(0, Math.max(4, w.length - 2)) : w);
      return index.map((x) => {
        const s = parts.map((p) => x.a.includes(p) ? 3 : x.b.includes(p) ? 1 : 0);
        return { x, r: s.reduce((m, n) => m + n, 0), hit: s.filter(Boolean).length };
      }).filter((o) => o.hit && o.hit >= parts.length / 2)
        .sort((m, n) => n.hit - m.hit || n.r - m.r).slice(0, 9).map((o) => o.x);
    }

    // ───────── Екрани ─────────

    const toolsHtml = (span) => `<div class="th-tools"${span ? ` style="--span:${span}"` : ""}>${tools().map((t) => `<button type="button" data-to="${t.id}"><i class="${t.icon}"></i><span><b>${t.title}</b><small>${t.text}</small></span></button>`).join("")}</div>`;

    function tileHtml(t, s) {
      const r = readCount(t, s), n = t.cards.length;
      return `<button type="button" class="th-tile" style="--c:${t.rgb}" data-to="${t.id}">
        <span class="th-art">${art.scene(t.id)}${r === n ? '<span class="th-star" title="Прочитано"><i class="ri-star-fill"></i></span>' : ""}</span>
        ${r && r < n ? `<span class="th-line-p"><i style="width:${(r / n) * 100}%"></i></span>` : ""}
        <span class="th-tile__b"><b>${esc(t.title)}</b><code>${esc(t.cmd)}</code><small>${r && r < n ? `${r} з ${n}` : plural(n, "сторінка", "сторінки", "сторінок")}</small></span></button>`;
    }

    function homeHtml() {
      const s = seen(), ts = data().topics, groups = data().groups || [[]];
      const at = (load(`stratium_theory_at_${who()}`) || "").split("/"), topic = ts.find((t) => t.id === at[0]) || ts[0];
      const card = topic?.cards.find((c) => c.id === at[1]) || topic?.cards[0];
      return `
        <div class="th-home">
          <header class="th-hero"><div class="th-in">
            <div class="th-hero__t">
              <div class="th-name"><h1>Теорія</h1><div class="th-switch" role="group" aria-label="Курс">${Object.values(COURSES).map((c) => `<button type="button" data-course="${c.key}" aria-pressed="${c === course}"><i class="${c.icon}"></i><span>${c.name}</span></button>`).join("")}</div></div>
              <div class="th-hero__r">
                <label class="th-find"><i class="ri-search-line"></i><input id="theorySearch" type="search" placeholder="${course.find}" autocomplete="off" aria-label="Пошук у теорії"></label>
                ${card ? `<button type="button" class="th-cont" data-to="${topic.id}/${card.id}"><i class="ri-play-circle-fill"></i><span><small>${at[1] ? "Продовжити" : "Почати"}</small><b>${esc(card.quiz ? `${topic.title}: ${card.title.toLowerCase()}` : card.title)}</b></span></button>` : ""}
              </div>
            </div>
            <span class="th-hero__a">${art.reader()}</span>
          </div></header>
          <div class="th-in">
            <div id="theoryFound" hidden></div>
            <div id="theoryAll">${groups.map(([id, name, what], k) => {
              const g = ts.filter((t) => !id || t.group === id), fill = k === groups.length - 1 && g.length % 4;
              return `${name ? `<h2 class="th-group"><b>${name}</b> ${what}</h2>` : ""}<div class="th-tiles">${g.map((t) => tileHtml(t, s)).join("")}${fill ? toolsHtml(4 - fill) : ""}</div>${k === groups.length - 1 && !fill ? toolsHtml() : ""}`;
            }).join("")}</div>
          </div>
        </div>`;
    }

    const MOODS = ["happy", "idle", "think"];
    function cardHtml(topic, i) {
      const c = topic.cards[i], n = topic.cards.length, prev = topic.cards[i - 1], next = topic.cards[i + 1], nextTopic = data().topics[data().topics.indexOf(topic) + 1];
      const words = (c.words || []).map((w) => `<span class="th-word">${sayBtn(w.en)}<span><b>${esc(w.en)}</b> <i>${esc(w.say)}</i><small>${esc(w.ua)}</small></span></span>`).join("");
      const pic = i === 0 ? art.scene(topic.id, true) : art.sign(c.quiz ? "?" : topic.keys?.[i] || topic.cmd, MOODS[i % 3]);
      return `
        <article class="th-page" style="--c:${topic.rgb}">
          <header class="th-band"><div class="th-in">
            <div class="th-band__t">
              <nav class="th-dots" aria-label="Сторінки теми">${topic.cards.map((x, k) => `<button type="button" data-to="${topic.id}/${x.id}" class="${k === i ? "now" : k < i ? "past" : ""}" title="${esc(x.title)}" aria-label="${k + 1}. ${esc(x.title)}"></button>`).join("")}<span>${i + 1} з ${n}</span></nav>
              <h1>${esc(c.title)}</h1>
            </div>
            <span class="th-band__a ${i === 0 ? "scene" : ""}">${pic}</span>
          </div></header>
          <div class="th-in th-body">
            ${c.quiz ? '<div class="th-quiz" data-quiz></div>' : `<div class="th-cols ${c.wide ? "wide" : ""}"><div class="th-left">${words ? `<div class="th-words">${words}</div>` : ""}${c.left.map(block).join("")}</div><div class="th-right">${c.right.map(block).join("")}</div></div>`}
          </div>
          <footer class="th-foot"><div class="th-in">
            <button type="button" class="th-btn" data-to="${prev ? `${topic.id}/${prev.id}` : ""}" title="${prev ? esc(prev.title) : ""}"><i class="ri-arrow-left-line"></i><span>${prev ? "Назад" : "Усі теми"}</span></button>
            ${next || nextTopic
              ? `<button type="button" class="th-next" data-to="${next ? `${topic.id}/${next.id}` : nextTopic.id}" style="--c:${next ? topic.rgb : nextTopic.rgb}"><span><small>${next ? "Далі" : "Наступна тема"}</small><b>${esc((next || nextTopic).title)}</b></span><i class="ri-arrow-right-line"></i></button>`
              : `<button type="button" class="th-next" data-to=""><span><small>Кінець</small><b>До всіх тем</b></span><i class="ri-arrow-right-line"></i></button>`}
          </div></footer>
        </article>`;
    }

    const toolPage = (cls, title, text, body, extra = "") => `<div class="th-home ${cls}">
      <header class="th-hero small"><div class="th-in"><div class="th-hero__t"><button type="button" class="th-back" data-to=""><i class="ri-arrow-left-line"></i><span>Усі теми</span></button><h1>${title}</h1><p>${text}</p></div>${extra}</div></header>
      <div class="th-in">${body}</div></div>`;
    const inGroups = (draw) => (data().groups || [[]]).map(([id, name, what]) => {
      const html = draw(id);
      return html ? `${name ? `<h2 class="th-group"><b>${name}</b> ${what}</h2>` : ""}${html}` : "";
    }).join("");

    const SCREENS = {
      sheet: () => toolPage("th-sheet", "Шпаргалка", "Забув, як пишеться? Глянь сюди. Клацни на назву теми, щоб прочитати пояснення.",
        inGroups((id) => `<div class="th-sheet__g">${data().topics.filter((t) => !id || t.group === id).map((t) => `<section style="--c:${t.rgb}"><h3><button type="button" data-to="${t.id}">${esc(t.title)}</button></h3>${BLOCKS.table(t.sheet, true)}</section>`).join("")}</div>`),
        `<button type="button" class="th-btn" data-print><i class="ri-printer-line"></i><span>Роздрукувати</span></button>`),
      errors: () => toolPage("", course.errors[0], course.errors[2],
        `<div class="th-errors">${data().errors.map((e) => `<section><h2>${esc(e.ua)}</h2><code class="th-ename">${esc(e.id)}</code><p>${esc(e.why)}</p>
          ${BLOCKS.vs([{ t: "Було", ok: false, code: e.bad }, { t: "Стало", ok: true, code: e.good }])}<h4>Що перевірити</h4><ul>${e.look.map((l) => `<li>${esc(l)}</li>`).join("")}</ul></section>`).join("")}</div>`),
      words: () => {
        const of = (to) => data().topics.find((t) => t.id === (to || "").split("/")[0]);
        return toolPage("", "Словничок", course.words, inGroups((id) => {
          const list = data().words.filter((w) => !id || (of(w[3])?.group || data().groups[0][0]) === id);
          return `<div class="th-dict">${list.map(([en, say, ua, to]) => `<div>${sayBtn(en)}<${to ? `button type="button" data-to="${to}"` : "p"} class="th-dict__w"><b>${esc(en)}</b><i>${esc(say)}</i><span>${esc(ua)}</span></${to ? "button" : "p"}></div>`).join("")}</div>`;
        }));
      }
    };

    function sidebarTopic(topic, i) {
      const sb = $("sidebarContent");
      if (!sb) return;
      const s = seen();
      sb.innerHTML = `
        <button class="menu-btn" data-to=""><i class="ri-arrow-left-line"></i> Усі теми</button>
        <div class="th-side" style="--c:${topic.rgb}">
          <b class="th-side__t">${esc(topic.title)}</b>
          ${topic.cards.map((c, k) => `<button type="button" data-to="${topic.id}/${c.id}" class="${k === i ? "now" : ""} ${s[`${topic.id}/${c.id}`] ? "seen" : ""}"${k === i ? ' aria-current="page"' : ""}><i>${s[`${topic.id}/${c.id}`] && k !== i ? '<span class="ri-check-line"></span>' : k + 1}</i><span>${esc(c.title)}</span></button>`).join("")}
        </div>
        <button class="menu-btn" data-home><i class="ri-home-4-line"></i> Головна</button>`;
      sb.querySelectorAll("[data-to]").forEach((b) => { b.onclick = () => open(b.dataset.to); });
      sb.querySelector("[data-home]").onclick = () => goto("/home");
      sb.querySelector(".now")?.scrollIntoView({ block: "nearest" });
    }

    /** Адреса всередині поточного курсу; сторінки Python лишилися без префікса */
    const open = (to) => goto(`/reference/${isWeb() ? "web" : to ? "" : "py"}${isWeb() && to ? "/" : ""}${to || ""}`);

    /** @param {string[]} [path] частини адреси після /reference */
    function renderReference(path = []) {
      if (!viewReference) return;
      root = $("referenceApp");
      if (!root) return;
      runner.stop();
      live = {};
      setActiveView(viewReference);

      let key = path[0] === "web" || path[0] === "py" ? path[0] : path.length ? "py" : "";
      if (path[0] === key) path = path.slice(1);
      course = COURSES[key || load(LAST)] || COURSES.py;
      save(LAST, course.key);

      const topic = data().topics.find((t) => t.id === path[0]);
      const tool = !topic && SCREENS[path[0]] ? path[0] : null;
      const crumbs = $("breadcrumbs");
      const crumb = topic ? topic.title : tool ? tools().find((t) => t.id === tool).title : "";
      if (crumbs) crumbs.innerHTML = `<span style="color: var(--text-dim);"><i class="ri-book-open-line"></i> Теорія / ${course.name}${crumb ? ` / ${esc(crumb)}` : ""}</span>`;

      root.classList.toggle("th-is-web", isWeb());
      if (topic) {
        const i = Math.max(0, topic.cards.findIndex((c) => c.id === path[1]));
        here = { topic, index: i };
        markSeen(`${topic.id}/${topic.cards[i].id}`);
        root.innerHTML = cardHtml(topic, i);
        sidebarTopic(topic, i);
        bindBlocks();
        if (topic.cards[i].quiz) bindQuiz(topic, topic.cards[i]);
      } else {
        here = { topic: null, index: 0 };
        root.innerHTML = tool ? SCREENS[tool]() : homeHtml();
        renderSidebarHome();
        bindBlocks();
        bindSearch();
      }
      viewReference.scrollTop = 0;
      root.querySelectorAll("[data-to]").forEach((b) => { b.onclick = () => open(b.dataset.to); });
      root.querySelectorAll("[data-say]").forEach((b) => { b.onclick = () => sayWord(b.dataset.say); });
      root.querySelectorAll("[data-course]").forEach((b) => { b.onclick = () => goto(`/reference/${b.dataset.course}`); });
      const pr = root.querySelector("[data-print]");
      if (pr) pr.onclick = () => window.print();
    }

    function bindSearch() {
      const i = $("theorySearch");
      if (!i) return;
      const found = $("theoryFound"), all = $("theoryAll");
      i.oninput = () => {
        const q = i.value.trim();
        found.hidden = !q; all.hidden = !!q;
        if (!q) return;
        const res = search(q);
        found.innerHTML = res.length
          ? `<div class="th-results">${res.map((r) => `<button type="button" data-to="${r.to}" style="--c:${r.rgb}"><b>${esc(r.title)}</b><small>${esc(r.sub)}</small></button>`).join("")}</div>`
          : `<div class="th-tip">${art.bit("think")}<p>Нічого не знайшов. Спробуй коротше слово: ${course.retry.map((w) => `<b>${w}</b>`).join(", ")}.</p></div>`;
        found.querySelectorAll("[data-to]").forEach((b) => { b.onclick = () => open(b.dataset.to); });
      };
      i.onkeydown = (e) => { if (e.key === "Enter") found.querySelector("[data-to]")?.click(); };
    }

    // Стрілки ← → гортають сторінки (зручно біля проєктора), але не тоді, коли людина пише в полі
    document.addEventListener("keydown", (e) => {
      if (!here.topic || !viewReference?.classList.contains("active") || e.ctrlKey || e.altKey || e.metaKey) return;
      if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
      if ((e.composedPath?.()[0] || e.target).closest?.("input, textarea, select, .CodeMirror")) return;
      const k = here.index + (e.key === "ArrowRight" ? 1 : -1);
      const c = here.topic.cards[k];
      if (c) open(`${here.topic.id}/${c.id}`);
    });

    return { renderReference, stop: () => { here = { topic: null, index: 0 }; runner.stop(); } };
  }

  return { create };
})();
