window.App = window.App || {};

/**
 * Сторінка «Теорія» (рівень Junior).
 *   #/reference                 — усі теми
 *   #/reference/vars/box        — одна сторінка теми (одна думка)
 *   #/reference/sheet|errors|words — шпаргалка, помилки, словничок
 *
 * Зміст лежить у js/app/reference-data.js (генерується з tools/theory/content.js).
 */
window.App.uiReference = (function () {
  "use strict";

  function create(deps) {
    const {
      $, setActiveView, viewReference, renderSidebarHome, escapeHtml: esc,
      goto, state, canOpenModule, listTasks, explainPythonError
    } = deps;

    const COURSE = "python_basics";
    const art = window.App.theoryArt;
    const runner = window.App.miniRunner;
    const data = () => window.App.theoryData || { topics: [], errors: [], words: [] };
    const TOOLS = [
      { id: "sheet", title: "Шпаргалка", text: "Усі команди на одній сторінці", icon: "ri-file-list-3-line" },
      { id: "errors", title: "Що означає помилка", text: "Прочитай, знайди, виправ", icon: "ri-bug-line" },
      { id: "words", title: "Словничок", text: "Як читати англійські слова", icon: "ri-translate-2" }
    ];

    let root = null;
    let here = { topic: null, index: 0 };

    // ───────── Прочитані сторінки (дрібна зручність, лише в цьому браузері) ─────────

    const seenKey = () => `stratium_theory_${state?.user?.role || "x"}_${state?.user?.name || "guest"}`;
    function seen() {
      try { return JSON.parse(localStorage.getItem(seenKey()) || "{}"); } catch { return {}; }
    }
    function markSeen(id) {
      const s = seen();
      if (s[id]) return;
      s[id] = 1;
      try { localStorage.setItem(seenKey(), JSON.stringify(s)); } catch {}
    }
    const readCount = (t, s) => t.cards.filter((c) => s[`${t.id}/${c.id}`]).length;

    // ───────── Код: підсвітка ─────────

    function hl(code) {
      const el = document.createElement("div");
      if (window.CodeMirror?.runMode) window.CodeMirror.runMode(code, "python", el);
      else el.textContent = code;
      return el.innerHTML || "&nbsp;";
    }
    const pre = (code) => `<pre class="th-pre">${hl(code)}</pre>`;
    const lines = (code, cls = () => "") => code.split("\n")
      .map((l, i) => `<div class="th-line ${cls(i + 1)}" data-line="${i + 1}"><i>${i + 1}</i><span>${hl(l)}</span></div>`).join("");
    /** Вивід: ⟦так⟧ позначено те, що ввела людина */
    const screenText = (t) => esc(t).replace(/⟦(.*?)⟧/g, '<b class="th-typed">$1</b>');

    // ───────── Блоки ─────────

    let live = {};   // дані інтерактивних блоків поточної сторінки
    const keep = (kind, d) => { const id = `b${Object.keys(live).length}`; live[id] = d; return `data-kind="${kind}" data-b="${id}"`; };

    const BLOCKS = {
      rule: (x) => `<div class="th-rule"><i class="ri-star-fill"></i><p>${x}</p></div>`,
      tip: (x) => `<div class="th-tip">${art.bit("happy")}<p>${x}</p></div>`,
      table: (rows) => `<table class="th-table"><tbody>${rows.map(([a, b]) => `<tr><td><code>${esc(a)}</code></td><td>${esc(b)}</td></tr>`).join("")}</tbody></table>`,
      parts: (ps) => `<div class="th-parts">${ps.map(([c, l]) => `<div><code>${esc(c)}</code><span>${esc(l)}</span></div>`).join("")}</div>`,
      zones: ({ code, marks }) => {
        const ls = code.split("\n");
        return `<div class="th-zones">${marks.map(([a, b, l], i) => `<div class="z${i % 5}"><pre class="th-pre">${hl(ls.slice(a - 1, b).join("\n"))}</pre><span>${esc(l)}</span></div>`).join("")}</div>`;
      },
      vs: (vs) => `<div class="th-vs ${vs.length === 1 ? "one" : ""} ${vs.some((v) => v.code.split("\n").some((l) => l.length > 25)) ? "long" : ""}">${vs.map((v) => `
        <div class="${v.ok === true ? "good" : v.ok === false ? "bad" : ""}">
          <h4>${v.ok === true ? '<i class="ri-check-line"></i>' : v.ok === false ? '<i class="ri-close-line"></i>' : ""}${esc(v.t)}</h4>
          ${pre(v.code)}
          ${v.out ? `<pre class="th-out">${screenText(v.out)}</pre>` : ""}
          ${v.err ? `<p class="th-err">${esc(errorName(v.err))}</p>` : ""}
          ${v.note ? `<p>${esc(v.note)}</p>` : ""}
        </div>`).join("")}</div>`,
      run: (r) => `
        <div class="th-run" ${keep("run", r)}>
          <div class="th-edit"><textarea spellcheck="false" aria-label="Код прикладу">${esc(r.code)}</textarea></div>
          <div class="th-bar">
            <button type="button" class="th-btn main" data-go><i class="ri-play-fill"></i><span>Запустити</span></button>
            <button type="button" class="th-btn" data-back hidden><i class="ri-arrow-go-back-line"></i><span>Як було</span></button>
          </div>
          <div class="th-screen"><small>${r.sample ? "На екрані буде, наприклад:" : "На екрані буде:"}</small><pre>${screenText(r.out || "")}</pre></div>
          ${r.ask ? `<p class="th-ask"><b>Спробуй.</b> ${esc(r.ask)}</p>` : ""}
        </div>`,
      trace: (t) => `
        <div class="th-trace" ${keep("trace", t)}>
          <div class="th-trace__top"><div class="th-code">${lines(t.code)}</div><div class="th-boxes"></div></div>
          <div class="th-screen"><small>На екрані:</small><pre></pre></div>
          <p class="th-say" aria-live="polite"></p>
          <div class="th-bar"><button type="button" class="th-btn main" data-step="1"></button><button type="button" class="th-btn" data-step="-1">Назад</button><span class="th-count"></span></div>
        </div>`,
      flow: (f) => `
        <div class="th-flow" ${keep("flow", f)}>
          <label><code>${esc(f.v)}</code><input type="range" min="${f.from}" max="${f.to}" step="${f.step || 1}" value="${f.at}" aria-label="Значення ${esc(f.v)}"><output></output></label>
          <div class="th-code"></div>
          <div class="th-screen"><small>На екрані:</small><pre></pre></div>
        </div>`,
      pick: (p) => `
        <div class="th-pick" ${keep("pick", p)}>
          <h4>${esc(p.q)}</h4>
          <div class="th-chips">${p.opts.map((o, i) => `<button type="button" data-i="${i}">${esc(o[0])}</button>`).join("")}</div>
          <div data-out></div>
        </div>`,
      judge: (j) => `
        <div class="th-pick" ${keep("judge", j)}>
          <h4>${esc(j.q)}</h4>
          <div class="th-chips ${j.yes ? "words" : "mono"}">${j.items.map((o, i) => `<button type="button" data-i="${i}">${esc(o[0])}</button>`).join("")}</div>
          <p class="th-why" aria-live="polite"></p>
        </div>`,
      jars: (j) => `
        <div class="th-pick" ${keep("jars", j)}>
          <h4>${esc(j.q)}</h4>
          <div class="th-chips mono">${j.items.map((o, i) => `<button type="button" data-i="${i}">${esc(o[0])}</button>`).join("")}</div>
          <div class="th-jars">${[["int", "цілі"], ["float", "дроби"], ["str", "текст"], ["bool", "так або ні"]].map(([a, b]) => `<div><div></div><code>${a}</code><span>${b}</span></div>`).join("")}</div>
          <p class="th-why" aria-live="polite"></p>
        </div>`,
      divide: (d) => `<div class="th-pick" ${keep("divide", { ...d })}></div>`,
      compare: (d) => `<div class="th-pick" ${keep("compare", { ...d })}></div>`,
      range: (d) => `<div class="th-pick" ${keep("range", { ...d })}></div>`,
      ends: (d) => `<div class="th-pick" ${keep("ends", { ...d })}></div>`,
      dice: () => `<div class="th-pick th-dice" ${keep("dice", {})}><div class="th-die"></div><div><button type="button" class="th-btn main"><i class="ri-dice-line"></i><span>Кинути</span></button><p class="th-why">Клацни і подивись, що випаде.</p></div></div>`,
      chance: (d) => `<div class="th-pick" ${keep("chance", { ...d })}></div>`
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

    const LIVE = {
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
        /** Екран прикладу має бути видно повністю, а не за нижніми кнопками */
        const reveal = () => {
          const foot = root.querySelector(".th-foot")?.getBoundingClientRect().top ?? viewReference.getBoundingClientRect().bottom;
          const over = box.getBoundingClientRect().bottom + 14 - foot;
          if (over > 0) viewReference.scrollTop += over;
        };
        async function play() {
          if (running) { runner.stop(); return; }
          running = true;
          go.innerHTML = `<i class="ri-stop-fill"></i><span>Зупинити</span>`;
          box.classList.add("on"); box.classList.remove("fail");
          cap.textContent = "На екрані:";
          scr.replaceChildren();
          reveal();
          const put = (t, cls) => { const s = document.createElement(cls ? "b" : "span"); if (cls) s.className = cls; s.textContent = t; scr.append(s); scr.scrollTop = scr.scrollHeight; };
          const res = await runner.run(get(), {
            out: (t) => put(t),
            input: (prompt, answer) => {
              put(prompt);
              const i = document.createElement("input");
              i.type = "text"; i.autocomplete = "off"; i.placeholder = "пиши тут"; i.setAttribute("aria-label", prompt || "Введи відповідь");
              scr.append(i); i.focus({ preventScroll: true }); reveal();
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
          reveal();
        }
        go.onclick = play;
        back.onclick = () => { runner.stop(); cm ? cm.setValue(r.code) : (ta.value = r.code); };
        setTimeout(() => cm?.refresh(), 0);
      },

      trace(el, t) {
        const code = el.querySelector(".th-code"), boxes = el.querySelector(".th-boxes"), scr = el.querySelector(".th-screen pre");
        const say = el.querySelector(".th-say"), cnt = el.querySelector(".th-count"), next = el.querySelector('[data-step="1"]'), prev = el.querySelector('[data-step="-1"]');
        const hasVars = t.steps.some((s) => Object.keys(s[1]).length);
        boxes.hidden = !hasVars;
        let n = 0;
        const paint = () => {
          const s = n ? t.steps[n - 1] : null, before = n > 1 ? t.steps[n - 2][1] : {};
          code.querySelectorAll(".th-line").forEach((l) => l.classList.toggle("now", !!s && Number(l.dataset.line) === s[0]));
          boxes.innerHTML = s && Object.keys(s[1]).length
            ? Object.entries(s[1]).map(([k, v]) => `<div class="th-box ${before[k] !== v ? "new" : ""}"><span>${esc(k)}</span><b>${esc(v)}</b></div>`).join("")
            : `<p>Коробок ще немає</p>`;
          scr.innerHTML = s ? screenText(s[2]) + (s[4] ? '<b class="th-wait"></b>' : "") : "";
          say.textContent = s ? s[3] : "Програма ще не почалась. Натисни «Крок».";
          cnt.textContent = n ? `Крок ${n} з ${t.steps.length}` : "";
          next.innerHTML = n === t.steps.length ? `<i class="ri-restart-line"></i><span>Спочатку</span>` : `<i class="ri-skip-forward-fill"></i><span>Крок</span>`;
          prev.disabled = !n;
        };
        next.onclick = () => { n = n === t.steps.length ? 0 : n + 1; paint(); };
        prev.onclick = () => { n = Math.max(0, n - 1); paint(); };
        paint();
      },

      flow(el, f) {
        const r = el.querySelector("input"), code = el.querySelector(".th-code"), scr = el.querySelector(".th-screen pre"), o = el.querySelector("output");
        const paint = () => {
          const [on, out] = f.runs[r.value] || [[], ""];
          o.textContent = r.value;
          code.innerHTML = lines(f.code.replace("{v}", r.value), (i) => on.includes(i) ? "on" : "off");
          scr.textContent = out || " ";
        };
        r.oninput = paint; paint();
      },

      pick(el, p) {
        const out = el.querySelector("[data-out]"), bs = [...el.querySelectorAll("[data-i]")];
        const set = (i) => {
          bs.forEach((b, k) => b.setAttribute("aria-pressed", k === i));
          out.innerHTML = `${pre(p.opts[i][1])}<div class="th-screen"><small>На екрані:</small><pre>${screenText(p.opts[i][2])}</pre></div>`;
        };
        bs.forEach((b, i) => { b.onclick = () => set(i); });
        set(0);
      },

      judge(el, j) {
        const why = el.querySelector(".th-why");
        why.textContent = " ";
        el.querySelectorAll("[data-i]").forEach((b) => {
          b.onclick = () => {
            const [, ok, text] = j.items[b.dataset.i];
            b.className = ok ? "yes" : j.yes ? "alt" : "no";
            why.innerHTML = `<b>${esc(ok ? (j.yes || "Можна.") : (j.no || "Не можна."))}</b> ${esc(text)}`;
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
        el.innerHTML = `<label class="th-slide">Шанс <input type="range" min="5" max="95" step="5" value="${d.p}" aria-label="Шанс"><output></output></label><div class="th-grid"></div><div class="th-bar"><button type="button" class="th-btn main"><i class="ri-sword-line"></i><span>Вдарити</span></button><p class="th-why" aria-live="polite">Зафарбовані клітинки — це влучні числа.</p></div>`;
        const r = el.querySelector("input"), g = el.querySelector(".th-grid"), why = el.querySelector(".th-why");
        const paint = () => {
          el.querySelector("output").textContent = `${d.p} зі 100`;
          g.innerHTML = Array.from({ length: 100 }, (_, i) => `<i class="${i < d.p ? "in" : ""} ${i + 1 === last ? "hit" : ""}"></i>`).join("");
        };
        r.oninput = () => { d.p = Number(r.value); hit = all = last = 0; why.textContent = "Зафарбовані клітинки — це влучні числа."; paint(); };
        el.querySelector("button").onclick = () => {
          last = 1 + Math.floor(Math.random() * 100); all++;
          const ok = last <= d.p; if (ok) hit++;
          why.innerHTML = `Випало <b>${last}</b>. ${ok ? "Потужний удар!" : "Звичайний удар."} Пощастило ${hit} з ${all}.`;
          paint();
        };
        paint();
      }
    };

    function bindBlocks() {
      root.querySelectorAll("[data-b]").forEach((el) => LIVE[el.dataset.kind]?.(el, live[el.dataset.b]));
    }

    // ───────── Перевір себе ─────────

    function quizHtml(topic) {
      return `<div class="th-quiz" data-quiz><div data-q></div></div>`.replace("data-quiz", `data-quiz="${topic.id}"`);
    }
    function bindQuiz(topic, card) {
      const el = root.querySelector("[data-quiz]");
      if (!el) return;
      const qs = card.quiz;
      let n = 0, good = 0;
      const ask = () => {
        if (n === qs.length) return finish();
        const q = qs[n];
        el.innerHTML = `<p class="th-count">Запитання ${n + 1} з ${qs.length}</p><h2>${esc(q.q)}</h2>${q.code ? pre(q.code) : ""}
          <div class="th-answers">${q.a.map((a, i) => `<button type="button" data-a="${i}">${/[a-z(]/i.test(a) && !/[а-яіїєґ]/i.test(a) ? `<code>${esc(a)}</code>` : esc(a)}</button>`).join("")}</div>
          <div class="th-verdict" aria-live="polite"></div>`;
        el.querySelectorAll("[data-a]").forEach((b) => {
          b.onclick = () => {
            const ok = Number(b.dataset.a) === q.ok;
            if (ok) good++;
            el.querySelectorAll("[data-a]").forEach((x) => { x.disabled = true; if (Number(x.dataset.a) === q.ok) x.classList.add("yes"); });
            if (!ok) b.classList.add("no");
            el.querySelector(".th-verdict").innerHTML = `${art.bit(ok ? "happy" : "think")}<p><b>${ok ? "Правильно!" : "Не зовсім."}</b> ${esc(q.why)}</p><button type="button" class="th-btn main"><span>${n + 1 === qs.length ? "Підсумок" : "Далі"}</span></button>`;
            const nx = el.querySelector(".th-verdict button"); nx.onclick = () => { n++; ask(); }; nx.focus({ preventScroll: true });
            nx.scrollIntoView({ block: "nearest" });
          };
        });
      };
      const finish = () => {
        const all = good === qs.length, open = moduleOpen(topic);
        el.innerHTML = `<div class="th-finish">${art.bit(all ? "happy" : "idle")}<div><h2>${good} з ${qs.length}</h2>
          <p>${all ? "Чудово! Тему зрозуміло. Час писати свій код." : "Добра спроба. Погортай сторінки теми ще раз — і повертайся."}</p>
          <div class="th-bar">${open ? `<button type="button" class="th-btn main" data-practice><span>До завдань</span><i class="ri-arrow-right-line"></i></button>` : `<p class="th-why">Завдання цієї теми відкриються, коли завершиш попередній модуль.</p>`}
          <button type="button" class="th-btn" data-again><i class="ri-restart-line"></i><span>Ще раз</span></button></div></div></div>`;
        el.querySelector("[data-again]").onclick = () => { n = good = 0; ask(); };
        const p = el.querySelector("[data-practice]");
        if (p) p.onclick = () => practice(topic);
      };
      ask();
    }

    function moduleOpen(topic) {
      try { return listTasks(COURSE, topic.module).length > 0 && canOpenModule(COURSE, topic.module); } catch { return false; }
    }
    function practice(topic) {
      const ts = listTasks(COURSE, topic.module);
      const t = ts.find((x) => !x.done) || ts[0];
      if (t) goto(`/lesson/${COURSE}/${topic.module}/${t.taskId}`);
    }

    // ───────── Пошук ─────────

    const norm = (s) => String(s || "").toLowerCase().replace(/[’ʼ`´]/g, "'").replace(/<[^>]+>/g, " ").replace(/&lt;/g, "<").replace(/&gt;/g, ">");
    let index = null;
    function search(q) {
      if (!index) {
        index = [];
        data().topics.forEach((t) => t.cards.forEach((c) => {
          if (c.quiz) return;
          const text = (c.left || []).map((b) => typeof b === "string" ? b : b.rule || b.tip || (b.table || []).flat().join(" ")).join(" ");
          index.push({ to: `${t.id}/${c.id}`, title: c.title, sub: t.title, rgb: t.rgb, a: norm(`${c.title} ${c.find || ""} ${(c.words || []).map((w) => `${w.en} ${w.ua}`).join(" ")}`), b: norm(text) });
        }));
        data().errors.forEach((e) => index.push({ to: "errors", title: e.id, sub: "Помилки", rgb: "239 68 68", a: norm(`${e.id} ${e.ua} помилка`), b: norm(e.why) }));
      }
      const parts = norm(q).split(/\s+/).filter(Boolean);
      return index.map((x) => ({ x, r: parts.reduce((s, p) => s + (x.a.includes(p) ? 3 : x.b.includes(p) ? 1 : -99), 0) }))
        .filter((o) => o.r > 0).sort((m, n) => n.r - m.r).slice(0, 9).map((o) => o.x);
    }

    // ───────── Екрани ─────────

    function homeHtml() {
      const s = seen();
      return `
        <div class="th-home">
          <header class="th-top">
            <div><h1>Теорія Python</h1><p>Усе з рівня Junior. Кожен приклад можна змінити й запустити.</p></div>
            <label class="th-find"><i class="ri-search-line"></i><input id="theorySearch" type="search" placeholder="Що шукаєш? Наприклад: input" autocomplete="off" aria-label="Пошук у теорії"></label>
          </header>
          <div id="theoryFound" hidden></div>
          <div id="theoryAll">
            <div class="th-tiles">${data().topics.map((t) => {
              const r = readCount(t, s), n = t.cards.length;
              return `<button type="button" class="th-tile" style="--c:${t.rgb}" data-to="${t.id}">
                <span class="th-art">${art.scene(t.id)}</span>
                <span class="th-tile__b"><b>${esc(t.title)}</b><code>${esc(t.cmd)}</code><small>${r ? (r === n ? "Прочитано" : `${r} з ${n}`) : `Сторінок: ${n}`}</small></span>
                <span class="th-line-p"><i style="width:${(r / n) * 100}%"></i></span></button>`;
            }).join("")}</div>
            <div class="th-tools">${TOOLS.map((t) => `<button type="button" data-to="${t.id}"><i class="${t.icon}"></i><span><b>${t.title}</b><small>${t.text}</small></span></button>`).join("")}</div>
          </div>
        </div>`;
    }

    function cardHtml(topic, i) {
      const c = topic.cards[i], n = topic.cards.length, nextTopic = data().topics[data().topics.indexOf(topic) + 1];
      const words = (c.words || []).map((w) => `<span class="th-word"><b>${esc(w.en)}</b><i>[${esc(w.say)}]</i> ${esc(w.ua)}</span>`).join("");
      return `
        <article class="th-page" style="--c:${topic.rgb}">
          <nav class="th-dots" aria-label="Сторінки теми">${topic.cards.map((x, k) => `<button type="button" data-to="${topic.id}/${x.id}" class="${k === i ? "now" : k < i ? "past" : ""}" title="${esc(x.title)}" aria-label="${k + 1}. ${esc(x.title)}"></button>`).join("")}<span>${i + 1} з ${n}</span></nav>
          <h1>${esc(c.title)}</h1>
          ${words ? `<p class="th-words">${words}</p>` : ""}
          ${c.quiz ? quizHtml(topic) : `<div class="th-cols"><div class="th-left">${c.left.map(block).join("")}</div><div class="th-right">${c.right.map(block).join("")}</div></div>`}
          <footer class="th-foot">
            <button type="button" class="th-btn" data-to="${i ? `${topic.id}/${topic.cards[i - 1].id}` : ""}"><i class="ri-arrow-left-line"></i><span>${i ? esc(topic.cards[i - 1].title) : "Усі теми"}</span></button>
            ${i + 1 < n
              ? `<button type="button" class="th-btn main" data-to="${topic.id}/${topic.cards[i + 1].id}"><span>${esc(topic.cards[i + 1].title)}</span><i class="ri-arrow-right-line"></i></button>`
              : nextTopic ? `<button type="button" class="th-btn main" data-to="${nextTopic.id}"><span>Далі: ${esc(nextTopic.title)}</span><i class="ri-arrow-right-line"></i></button>` : `<button type="button" class="th-btn main" data-to=""><span>Усі теми</span></button>`}
          </footer>
        </article>`;
    }

    const toolHead = (t, p, extra = "") => `<header class="th-top"><div><button type="button" class="th-btn" data-to=""><i class="ri-arrow-left-line"></i><span>Усі теми</span></button><h1>${t}</h1><p>${p}</p></div>${extra}</header>`;

    const SCREENS = {
      sheet: () => `<div class="th-home th-sheet">${toolHead("Шпаргалка", "Забув, як пишеться? Глянь сюди. Клацни на назву теми, щоб прочитати пояснення.", `<button type="button" class="th-btn main" data-print><i class="ri-printer-line"></i><span>Роздрукувати</span></button>`)}
        <div class="th-sheet__g">${data().topics.map((t) => `<section style="--c:${t.rgb}"><h2><button type="button" data-to="${t.id}">${esc(t.title)}</button></h2>${BLOCKS.table(t.sheet)}</section>`).join("")}</div></div>`,
      errors: () => `<div class="th-home">${toolHead("Що означає помилка", "Помилка — це підказка: Python каже, де йому незрозуміло. Спершу подивись на номер рядка, а тоді шукай тут назву.")}
        <div class="th-errors">${data().errors.map((e) => `<section><h2>${esc(e.ua)}</h2><code class="th-ename">${esc(e.id)}</code><p>${esc(e.why)}</p>
          ${BLOCKS.vs([{ t: "Було", ok: false, code: e.bad }, { t: "Стало", ok: true, code: e.good }])}<h4>Що перевірити</h4><ul>${e.look.map((l) => `<li>${esc(l)}</li>`).join("")}</ul></section>`).join("")}</div></div>`,
      words: () => `<div class="th-home">${toolHead("Словничок", "Команди Python — це звичайні англійські слова. Знаєш переклад — легше запам’ятати.")}
        <div class="th-dict">${data().words.map(([en, say, ua, to]) => `<${to ? `button type="button" data-to="${to}"` : "div"}><b>${esc(en)}</b><i>[${esc(say)}]</i><span>${esc(ua)}</span></${to ? "button" : "div"}>`).join("")}</div></div>`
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

    const open = (to) => goto(to ? `/reference/${to}` : "/reference");

    /** @param {string[]} [path] частини адреси після /reference */
    function renderReference(path = []) {
      if (!viewReference) return;
      root = $("referenceApp");
      if (!root) return;
      runner.stop();
      live = {};
      setActiveView(viewReference);

      const topic = data().topics.find((t) => t.id === path[0]);
      const tool = !topic && SCREENS[path[0]] ? path[0] : null;
      const crumbs = $("breadcrumbs");
      const crumb = topic ? topic.title : tool ? TOOLS.find((t) => t.id === tool).title : "";
      if (crumbs) crumbs.innerHTML = `<span style="color: var(--text-dim);"><i class="ri-book-open-line"></i> Теорія${crumb ? ` / ${esc(crumb)}` : ""}</span>`;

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
        bindSearch();
      }
      viewReference.scrollTop = 0;
      root.querySelectorAll("[data-to]").forEach((b) => { b.onclick = () => open(b.dataset.to); });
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
          : `<div class="th-tip">${art.bit("think")}<p>Нічого не знайшов. Спробуй коротше слово: <b>текст</b>, <b>цикл</b>, <b>if</b>.</p></div>`;
        found.querySelectorAll("[data-to]").forEach((b) => { b.onclick = () => open(b.dataset.to); });
      };
      i.onkeydown = (e) => { if (e.key === "Enter") found.querySelector("[data-to]")?.click(); };
    }

    // Стрілки ← → гортають сторінки (зручно біля проєктора)
    document.addEventListener("keydown", (e) => {
      if (!here.topic || !viewReference?.classList.contains("active") || e.ctrlKey || e.altKey || e.metaKey) return;
      if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
      if (e.target.closest?.("input, textarea, .CodeMirror")) return;
      const k = here.index + (e.key === "ArrowRight" ? 1 : -1);
      const c = here.topic.cards[k];
      if (c) open(`${here.topic.id}/${c.id}`);
    });

    return { renderReference, stop: () => { here = { topic: null, index: 0 }; runner.stop(); } };
  }

  return { create };
})();
