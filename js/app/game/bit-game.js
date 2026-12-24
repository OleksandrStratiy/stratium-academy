window.App = window.App || {};

/**
 * bit-game.js — сторінка рівня гри «Пригоди Біта».
 *
 * Ліворуч карта, праворуч програма: блоки (їх натискають або перетягують),
 * а під ними той самий код мовою Python. У світі «Пишу на Python» замість блоків — редактор.
 *
 * window.App.bitGame.open(host, options) — див. renderGame() у app.js
 */
window.App.bitGame = (function () {
  "use strict";

  const core = window.App.bitCore, stageApi = window.App.bitStage;
  const $$ = (root, s) => [...root.querySelectorAll(s)];
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  const BLOCKS = {
    forward: { icon: "ri-arrow-up-line", text: "Крок уперед", kind: "go" },
    left: { icon: "ri-arrow-go-back-line", text: "Ліворуч", kind: "go" },
    right: { icon: "ri-arrow-go-forward-line", text: "Праворуч", kind: "go" },
    take: { icon: "ri-vip-diamond-line", text: "Взяти", kind: "take" },
    paint: { icon: "ri-brush-line", text: "Фарбуй", kind: "paint" },
    repeat: { icon: "ri-repeat-2-line", text: "Повтори", kind: "loop" },
    until: { icon: "ri-flag-line", text: "Поки не прапорець", kind: "loop" },
    if: { icon: "ri-question-line", text: "Якщо", kind: "if" },
    ifelse: { icon: "ri-git-branch-line", text: "Якщо … інакше", kind: "if" }
  };
  const CHIPS = {
    forward: ["forward()"], left: ["left()"], right: ["right()"], take: ["take()"], paint: ['paint("red")'],
    repeat: ["for i in range(3):", 1], until: ["while not finish():", 1], if: ["if crystal():", 1], ifelse: ["if path():", 2], def: ["def go():", 1]
  };
  const COLOR_UA = { red: "червона", yellow: "жовта", blue: "блакитна", green: "зелена", black: "чорна" };

  const FAILS = {
    fall: () => "Ой! Там порожньо, і я впав. Порахуй кроки ще раз.",
    bump: () => "Бум! Попереду перешкода. Її треба обійти.",
    miss: () => "Тут немає кристала. Брати можна лише там, де він лежить.",
    long: () => "Я ходжу по колу й не можу зупинитися. Перевір, що стоїть у повторенні.",
    crystals: (r) => r.left === 1 ? "Майже! Лишився ще один кристал." : `Ще лишилися кристали: ${r.left}.`,
    flag: () => "Програма закінчилась, а я ще не на прапорці.",
    paint: () => "Малюнок ще не збігається. Подивись, де лишилися кружечки.",
    extra: () => "Є зайві пофарбовані клітинки. Фарбуй лише ті, що з кружечком.",
    free: (r) => `Гарно виходить! Пофарбуй ще ${r.left}, і рівень зараховано.`
  };

  let current = null; // відкритий рівень: щоб зупинити його, коли учень іде зі сторінки

  // =========================================================
  // PYTHON: ті самі команди справжньою мовою
  // =========================================================
  async function runPython(world, code) {
    let line = 0, why = null;
    const names = ["forward", "left", "right", "take", "paint", ...Object.keys(core.CONDS)];
    const before = {};
    const guard = (f) => { if (why) throw new Error("stop"); try { return f(); } catch (e) { if (e instanceof core.Stop) why = e.why; throw e; } };
    const none = Sk.builtin.none.none$;
    names.forEach((n) => {
      before[n] = Sk.builtins[n];
      Sk.builtins[n] = new Sk.builtin.func((arg) => guard(() => {
        if (n in core.CONDS) return world.commands.check(line, n) ? Sk.builtin.bool.true$ : Sk.builtin.bool.false$;
        if (n === "paint") {
          const color = arg === undefined ? "" : Sk.ffi.remapToJs(arg);
          if (!stageApi.PAINT[color]) throw new Sk.builtin.ValueError(`Немає фарби «${color}»`);
          world.commands.paint(line, color); return none;
        }
        world.commands[n](line); return none;
      }));
    });
    Sk.configure({
      output: () => {}, read: (x) => { if (Sk.builtinFiles?.files[x] === undefined) throw `File not found: '${x}'`; return Sk.builtinFiles.files[x]; },
      execLimit: 3000, yieldLimit: 100, __future__: Sk.python3, debugging: true, breakpoints: (_, l) => { line = l; return false; }
    });
    try {
      await Sk.misceval.asyncToPromise(() => Sk.importMainWithBody("<stdin>", false, code, true));
      return {};
    } catch (e) {
      if (why) return { why, src: line };
      const text = String(e);
      if (/TimeLimit/.test(text)) return { why: "long", src: line };
      return { error: text, line: Number(/on line (\d+)/.exec(text)?.[1]) || null };
    } finally {
      names.forEach((n) => { if (before[n] === undefined) delete Sk.builtins[n]; else Sk.builtins[n] = before[n]; });
      Sk.configure({ output: () => {}, debugging: false, __future__: Sk.python3 });
    }
  }

  /** Помилка, яку Python мовчки пропустив би: forward без дужок */
  function forgotBrackets(code) {
    const lines = code.split("\n");
    const i = lines.findIndex((l) => /^\s*(forward|left|right|take)\s*(#.*)?$/.test(l));
    return i < 0 ? null : { line: i + 1, name: /\w+/.exec(lines[i])[0] };
  }

  // =========================================================
  // СТОРІНКА РІВНЯ
  // =========================================================
  /**
   * @param {HTMLElement} host
   * @param {object} o  level, theme, number, levels[{id,title,stars,done,locked,now}], code, saved, stars,
   *                    sound(), goTo(id), back(), next(), save(code), win(code, stars), fail(), canSkip(), skip(), explain(err)
   */
  function open(host, o) {
    close();
    const L = o.level, isCode = !!L.code;
    let program = [], undo = [], caret = null, ids = 0, cm = null;
    let running = null, paused = null, mapIndex = 0, fast = false, alive = true, dirty = false;

    host.innerHTML = `
      <div class="bg-page ${isCode ? "is-code" : ""}">
        <section class="bg-left">
          <header class="bg-head">
            <button type="button" class="bg-round" data-a="back" title="До світів" aria-label="До світів"><i class="ri-arrow-left-line"></i></button>
            <h2>${esc(L.title)}</h2>
            <nav class="bg-levels" aria-label="Рівні">${o.levels.map((x, i) => `<button type="button" data-level="${esc(x.id)}" class="${x.now ? "now" : ""} ${x.done ? "done" : ""}" ${x.locked ? "disabled" : ""} title="${esc(x.title)}" aria-label="Рівень ${i + 1}: ${esc(x.title)}${x.stars ? `, зірок ${x.stars}` : ""}"><b>${i + 1}</b><span>${[1, 2, 3].map((k) => `<i class="${k <= x.stars ? "on" : ""}"></i>`).join("")}</span></button>`).join("")}</nav>
          </header>
          <div class="bg-stage ${L.maps.length > 1 ? "many" : ""}"><div class="bg-scene"></div>
            ${L.maps.length > 1 ? `<div class="bg-maps" role="group" aria-label="Карти рівня">${L.maps.map((_, i) => `<button type="button" data-map="${i}">Карта ${i + 1}</button>`).join("")}</div>` : ""}
          </div>
          <div class="bg-say" role="status" aria-live="polite">
            <svg viewBox="0 0 100 78" aria-hidden="true">${stageApi.robot(1, "idle")}</svg>
            <p></p>
            <button type="button" class="bg-hint" data-a="hint"><i class="ri-lightbulb-line"></i> Підказка</button>
          </div>
          <div class="bg-controls">
            <button type="button" class="bg-run" data-a="run" title="Ctrl + Enter"></button>
            <button type="button" class="bg-btn" data-a="step" title="Виконати одну команду"><i class="ri-skip-forward-line"></i> Крок</button>
            <button type="button" class="bg-btn" data-a="fast" aria-pressed="false" title="Швидкість"><i class="ri-speed-line"></i> <span>×1</span></button>
            <button type="button" class="bg-btn bg-skip" data-a="skip" hidden>Пропустити рівень</button>
          </div>
        </section>

        <section class="bg-right">
          <div class="bg-palette" aria-label="${isCode ? "Команди" : "Блоки"}"></div>
          <div class="bg-bar"><b>${isCode ? "Твій код" : "Програма"}</b><span class="bg-count"></span>
            <button type="button" class="bg-round" data-a="undo" title="Скасувати (Ctrl + Z)" aria-label="Скасувати"><i class="ri-arrow-go-back-line"></i></button>
            <button type="button" class="bg-round" data-a="clear" title="Почати спочатку" aria-label="Почати спочатку"><i class="ri-delete-bin-6-line"></i></button></div>
          ${isCode ? `<div class="bg-editor"></div>` : `<div class="bg-program" tabindex="0" aria-label="Програма"></div>
          <details class="bg-python"><summary><i class="ri-code-s-slash-line"></i> Те саме мовою Python</summary><pre></pre></details>`}
        </section>
        <div class="bg-win" hidden></div>
      </div>`;

    const q = (s) => host.querySelector(s);
    const say = (text, tone = "") => { q(".bg-say p").textContent = text; q(".bg-say").className = `bg-say ${tone}`; q(".bg-say svg").innerHTML = stageApi.robot(1, tone === "bad" ? "dizzy" : tone === "good" ? "happy" : "idle"); };
    const stage = stageApi.create(q(".bg-scene"), L, o.theme);

    // ---------- звуки ----------
    let audio = null;
    const NOTES = { move: 330, turn: 262, take: 784, paint: 523, look: 440, bump: 130, fall: 110, miss: 150 };
    function beep(k) {
      if (!o.sound()) return;
      try {
        audio = audio || new (window.AudioContext || window.webkitAudioContext)();
        const osc = audio.createOscillator(), g = audio.createGain(), t = audio.currentTime;
        osc.type = "triangle"; osc.frequency.setValueAtTime(NOTES[k], t); if (k === "take") osc.frequency.setValueAtTime(1175, t + .07); if (k === "fall") osc.frequency.exponentialRampToValueAtTime(45, t + .4);
        g.gain.setValueAtTime(.09, t); g.gain.exponentialRampToValueAtTime(.001, t + (k === "fall" ? .45 : .14));
        osc.connect(g).connect(audio.destination); osc.start(t); osc.stop(t + .5);
      } catch {}
    }

    /** Гортає лише список блоків. На телефоні гортається вся сторінка — там карту з очей не забираємо */
    const reveal = (n) => { if (n && window.innerWidth > 980) n.scrollIntoView({ block: "nearest" }); };

    // ---------- програма з блоків ----------
    const isBox = (x) => !!x.b;
    const tag = (list) => { list.forEach((x) => { x.id = ++ids; if (x.b) tag(x.b); if (x.e) tag(x.e); }); return list; };
    const make = (t) => {
      const x = { t, id: ++ids };
      if (t === "repeat") x.n = 3;
      if (t === "paint") x.c = lastColor;
      if (t === "if") x.c = condList()[0];
      if (t === "ifelse") { x.c = "path"; x.e = []; }
      if (t === "repeat" || t === "until" || t === "if" || t === "ifelse") x.b = [];
      return x;
    };
    // Умови, які справді трапляються на цій карті
    const condList = () => {
      const all = L.maps.join("").includes("*") ? ["crystal"] : [];
      if (L.blocks.includes("ifelse") || !all.length) all.push("path");
      if (L.blocks.includes("left")) all.push("path_left");
      if (L.blocks.includes("right")) all.push("path_right");
      return all;
    };
    const wantColors = () => { const s = [...new Set(L.maps.join("").split("").map((c) => core.COLORS[c]).filter(Boolean))]; return L.free ? Object.values(core.COLORS) : s; };
    let lastColor = wantColors()[0] || "red";

    /** Усі місця в дереві: [список, батько] */
    function lists(list = program, out = [], parent = null) {
      out.push([list, parent]);
      list.forEach((x) => { if (x.b) lists(x.b, out, x); if (x.e) lists(x.e, out, x); });
      return out;
    }
    const find = (id) => { for (const [list] of lists()) { const i = list.findIndex((x) => x.id === id); if (i >= 0) return { list, i, x: list[i] }; } return null; };
    const inside = (x, list) => lists(x.b || [], []).concat(x.e ? lists(x.e, []) : []).some(([l]) => l === list);

    function change(f) {
      halt(true);
      undo.push(core.toPython(program)); if (undo.length > 60) undo.shift();
      f(); draw(); keep();
    }
    const keep = () => { dirty = true; o.save(isCode ? cm.getValue() : core.toPython(program)); };
    function load(code) { program = tag(core.fromPython(code) || []); caret = { list: program, i: program.length }; }

    function insert(x, list, i) { list.splice(i, 0, x); caret = isBox(x) && !x.b.length ? { list: x.b, i: 0 } : { list, i: i + 1 }; }
    function add(t) { change(() => insert(make(t), caret.list, caret.i)); reveal(q(".bg-caret")); }
    function remove(id) { const f = find(id); if (!f) return; change(() => { f.list.splice(f.i, 1); caret = { list: f.list, i: f.i }; }); }

    function blockHtml(x, inPalette) {
      const d = BLOCKS[x.t], extra = inPalette ? "" : {
        repeat: `<span class="bg-num"><button type="button" data-num="-1" aria-label="Менше">−</button><output>${x.n}</output><button type="button" data-num="1" aria-label="Більше">+</button></span><em>${x.n % 10 === 1 && x.n !== 11 ? "раз" : [2, 3, 4].includes(x.n % 10) && !(x.n > 11 && x.n < 15) ? "рази" : "разів"}</em>`,
        paint: `<button type="button" class="bg-dot" data-color style="--c:${stageApi.PAINT[x.c]}" aria-label="Фарба: ${COLOR_UA[x.c]}. Змінити" title="${COLOR_UA[x.c]}"></button>`,
        if: condSelect(x), ifelse: condSelect(x)
      }[x.t] || "";
      const name = x.t === "ifelse" && !inPalette ? "Якщо" : d.text;
      return `<i class="${d.icon}"></i><span>${name}</span>${extra}`;
    }
    const condSelect = (x) => { const l = condList(); if (!l.includes(x.c)) l.unshift(x.c); return `<select data-cond aria-label="Умова">${l.map((c) => `<option value="${c}" ${c === x.c ? "selected" : ""}>${core.CONDS[c]}</option>`).join("")}</select>`; };

    function listHtml(list, key) {
      const mark = (i) => caret && caret.list === list && caret.i === i ? `<div class="bg-caret"></div>` : "";
      return `<div class="bg-list ${list.length ? "" : "empty"}" data-list="${key}">${list.map((x, i) => mark(i) + itemHtml(x)).join("")}${mark(list.length)}${list.length ? "" : `<div class="bg-empty">${key === "root" ? "Натисни на блок угорі або перетягни його сюди" : "сюди"}</div>`}</div>`;
    }
    function itemHtml(x) {
      const k = BLOCKS[x.t].kind, del = `<button type="button" class="bg-x" data-del aria-label="Прибрати блок">×</button>`;
      if (!isBox(x)) return `<div class="bg-block k-${k}" data-id="${x.id}">${blockHtml(x)}${del}</div>`;
      return `<div class="bg-box k-${k}" data-id="${x.id}"><div class="bg-block k-${k}" data-head>${blockHtml(x)}${del}</div>${listHtml(x.b, `${x.id}b`)}${x.e ? `<div class="bg-else">інакше</div>${listHtml(x.e, `${x.id}e`)}` : ""}<div class="bg-foot" data-foot title="Далі після цього блока"></div></div>`;
    }
    const listOf = (key) => { if (key === "root") return program; const f = find(parseInt(key, 10)); return key.endsWith("e") ? f.x.e : f.x.b; };

    function draw() {
      if (isCode) { q(".bg-count").innerHTML = count(core.countLines(cm.getValue())); return; }
      const box = q(".bg-program"), top = box.scrollTop;
      box.innerHTML = listHtml(program, "root") + (program.length ? `<button type="button" class="bg-tail" data-tail>Далі — сюди</button>` : "");
      box.scrollTop = top;
      q(".bg-count").innerHTML = count(core.countBlocks(program));
      q('[data-a="undo"]').disabled = !undo.length;
      q(".bg-python pre").innerHTML = core.toLines(program).map((l) => `<span data-src="${l.src ?? ""}">${paintCode(l.text)}</span>`).join("") || `<span class="none"># тут з’явиться код</span>`;
    }
    const count = (n) => L.free ? "" : `${isCode ? "рядків" : "блоків"} <b class="${n > L.par ? "over" : ""}">${n}</b>, на 3 зірки ${L.par}`;
    const paintCode = (s) => esc(s).replace(/\b(for|in|while|not|if|else|pass|def)\b/g, "<b>$1</b>").replace(/(\d+)/g, "<u>$1</u>").replace(/&quot;(\w+)&quot;/g, '<s>"$1"</s>');

    // ---------- палітра ----------
    q(".bg-palette").innerHTML = isCode
      ? L.blocks.map((t) => `<button type="button" class="bg-chip" data-chip="${t}">${esc(CHIPS[t][0])}</button>`).join("")
      : L.blocks.map((t) => `<button type="button" class="bg-block k-${BLOCKS[t].kind}" data-new="${t}">${blockHtml({ t }, true)}</button>`).join("");

    if (isCode) {
      cm = window.CodeMirror(q(".bg-editor"), { value: o.code ?? L.starter ?? "", mode: "python", lineNumbers: true, indentUnit: 4, tabSize: 4, autoCloseBrackets: true, matchBrackets: true, styleActiveLine: true, theme: document.documentElement.dataset.theme === "light" ? "default" : "dracula", lineWrapping: true,
        extraKeys: { "Ctrl-Enter": () => run(), "Cmd-Enter": () => run(), Tab: (c) => c.somethingSelected() ? c.indentSelection("add") : c.replaceSelection("    "), "Shift-Tab": (c) => c.indentSelection("subtract") } });
      cm.on("change", (_, ch) => { if (ch.origin === "setValue") return; halt(true); draw(); keep(); });
      setTimeout(() => { if (alive) { cm.refresh(); cm.setCursor(cm.lineCount(), 0); if (window.innerWidth > 980) cm.focus(); } }, 30);
      q('[data-a="undo"]').onclick = () => { cm.undo(); cm.focus(); };
    } else {
      load(o.code || "");
      const py = q(".bg-python");
      try { py.open = (localStorage.getItem("bit_python") ?? (o.world > 1 ? "1" : "0")) === "1"; } catch { py.open = o.world > 1; }
      py.addEventListener("toggle", () => { try { localStorage.setItem("bit_python", py.open ? "1" : "0"); } catch {} });
      q('[data-a="undo"]').onclick = back;
    }
    function back() { if (!undo.length) return; halt(true); load(undo.pop()); draw(); keep(); }

    /** Кнопка-команда в редакторі: новий рядок з правильним відступом */
    function chip(t) {
      const [text, body] = CHIPS[t], at = cm.getCursor().line, line = cm.getLine(at);
      let pad = /^ */.exec(line)[0]; if (/:\s*$/.test(line)) pad += "    ";
      const put = [pad + text]; if (body) put.push(pad + "    "); if (body === 2) put.push(pad + "else:", pad + "    ");
      const blank = !line.trim();
      if (blank) cm.replaceRange(put.join("\n"), { line: at, ch: 0 }, { line: at, ch: line.length }); else cm.replaceRange("\n" + put.join("\n"), { line: at, ch: line.length });
      const row = at + (blank ? 0 : 1) + (body ? 1 : 0); cm.setCursor(row, cm.getLine(row).length); cm.focus();
    }

    // ---------- перетягування ----------
    let drag = null;
    function gaps(x, y) { // найближче місце для блока під пальцем
      const area = q(".bg-program").getBoundingClientRect();
      if (x < area.left - 20 || x > area.right + 20 || y < area.top - 24 || y > area.bottom + 24) return null;
      let best = null;
      $$(q(".bg-program"), ".bg-list").forEach((n) => {
        const r = n.getBoundingClientRect(), list = listOf(n.dataset.list), root = n.dataset.list === "root";
        if (drag.x && (drag.x.b === list || drag.x.e === list || inside(drag.x, list))) return;
        if (!root && (y < r.top - 6 || y > r.bottom + 6 || x < r.left - 14)) return;
        if (best && r.width >= best.w && !root) return;
        const kids = [...n.children].filter((k) => k.dataset.id); let i = kids.length;
        for (let k = 0; k < kids.length; k++) { const b = kids[k].getBoundingClientRect(); if (y < b.top + b.height / 2) { i = k; break; } }
        const edge = kids[i]?.getBoundingClientRect().top ?? (kids.length ? kids[kids.length - 1].getBoundingClientRect().bottom + 4 : r.top + 8);
        best = { list, i, w: r.width, left: r.left, y: edge };
      });
      return best;
    }
    function dragStart(e) {
      const d = drag; d.on = true; halt(true);
      d.ghost = d.node.cloneNode(true); d.ghost.classList.add("bg-ghost"); d.ghost.style.width = `${Math.min(d.node.offsetWidth, 300)}px`; document.body.append(d.ghost);
      d.line = document.createElement("div"); d.line.className = "bg-drop"; document.body.append(d.line);
      d.node.classList.add("bg-lift"); host.classList.add("bg-dragging"); dragMove(e);
    }
    function dragMove(e) {
      const d = drag; d.ghost.style.transform = `translate(${e.clientX - d.dx}px, ${e.clientY - d.dy}px) rotate(1.5deg)`;
      d.to = gaps(e.clientX, e.clientY); d.line.hidden = !d.to;
      if (d.to) d.line.style.cssText = `left:${d.to.left + 4}px;top:${d.to.y - 4}px;width:${Math.max(60, d.to.w - 8)}px`;
      host.classList.toggle("bg-trash", !d.to && !!d.x);
      const box = q(".bg-program"), r = box.getBoundingClientRect(); if (e.clientY > r.bottom - 30) box.scrollTop += 8; else if (e.clientY < r.top + 30) box.scrollTop -= 8;
    }
    function dragEnd(ok) {
      const d = drag; drag = null; clearTimeout(d?.timer); if (!d?.on) return;
      d.ghost.remove(); d.line.remove(); d.node.classList.remove("bg-lift"); host.classList.remove("bg-dragging", "bg-trash");
      noClick = performance.now();
      if (!ok) return;
      if (!d.x) { if (d.to) change(() => insert(make(d.t), d.to.list, d.to.i)); return; }
      const from = find(d.x.id);
      if (!d.to) return change(() => { from.list.splice(from.i, 1); caret = { list: from.list, i: from.i }; });
      if (from.list === d.to.list && (d.to.i === from.i || d.to.i === from.i + 1)) return;
      change(() => { from.list.splice(from.i, 1); const i = from.list === d.to.list && d.to.i > from.i ? d.to.i - 1 : d.to.i; d.to.list.splice(i, 0, d.x); caret = { list: d.to.list, i: i + 1 }; });
    }
    let noClick = 0;
    const down = (e) => {
      if (e.button || isCode || e.target.closest(".bg-num, select, .bg-x, .bg-dot")) return;
      const fresh = e.target.closest("[data-new]"), node = fresh || e.target.closest(".bg-program [data-id]"); if (!node) return;
      const r = node.getBoundingClientRect();
      drag = { node, t: fresh?.dataset.new, x: fresh ? null : find(+node.dataset.id)?.x, dx: e.clientX - r.left, dy: Math.min(e.clientY - r.top, 24), sx: e.clientX, sy: e.clientY, touch: e.pointerType === "touch", pid: e.pointerId };
      if (drag.touch) drag.timer = setTimeout(() => { if (drag && !drag.on) { navigator.vibrate?.(15); dragStart({ clientX: drag.sx, clientY: drag.sy }); } }, 230);
    };
    const move = (e) => {
      if (!drag || e.pointerId !== drag.pid) return;
      if (drag.on) return dragMove(e);
      if (Math.hypot(e.clientX - drag.sx, e.clientY - drag.sy) < 7) return;
      if (drag.touch) { clearTimeout(drag.timer); drag = null; } else dragStart(e); // пальцем: провів одразу — це гортання
    };
    const up = () => drag && dragEnd(true), cancel = () => drag && dragEnd(false);
    const noScroll = (e) => { if (drag?.on) e.preventDefault(); };
    const noMenu = (e) => { if (drag?.touch) e.preventDefault(); };

    // ---------- запуск ----------
    const show = (i) => { mapIndex = i; stage.reset(i); $$(host, "[data-map]").forEach((b, k) => b.classList.toggle("on", k === i)); };
    const light = (src, cls = "now") => {
      $$(host, ".bg-now, .bg-bad").forEach((n) => n.classList.remove("bg-now", "bg-bad"));
      if (isCode) { if (cm._bgLine !== undefined) { cm.removeLineClass(cm._bgLine, "background"); cm._bgLine = undefined; } if (src) { cm._bgLine = src - 1; cm.addLineClass(src - 1, "background", cls === "now" ? "bg-line-now" : "bg-line-bad"); } return; }
      if (!src) return;
      const n = q(`.bg-program [data-id="${src}"]`); n?.classList.add(`bg-${cls}`); reveal(n);
      const l = $$(host, ".bg-python pre span").filter((s) => s.dataset.src === String(src)); l[0]?.classList.add(`bg-${cls}`);
    };
    function buttons() {
      const b = q(".bg-run"), on = running && !paused;
      b.classList.toggle("stop", !!on); b.innerHTML = on ? `<i class="ri-stop-fill"></i> Стоп` : paused ? `<i class="ri-play-fill"></i> Далі` : `<i class="ri-play-fill"></i> Пуск`;
    }
    /** Зупинити й повернути Біта на старт */
    function halt(quiet) { if (!running && quiet) { if (host.classList.contains("bg-after")) { host.classList.remove("bg-after"); light(null); show(mapIndex); } return; } running = null; paused?.(false); paused = null; stage.stopAnim(); light(null); show(mapIndex); buttons(); host.classList.remove("bg-after"); }

    async function run(step = false) {
      if (paused) { const go = paused; stepping = step; paused = null; buttons(); return go(true); }
      if (running) return step ? (stepping = true) : halt();
      const code = isCode ? cm.getValue() : core.toPython(program), my = running = {};
      if (isCode ? !core.countLines(code) : !program.length) { running = null; return say(isCode ? "Напиши хоч одну команду, і я рушу." : "Програма порожня. Додай хоч один блок, і я рушу.", "bad"); }
      const lost = isCode && forgotBrackets(code);
      if (lost) { running = null; light(lost.line, "bad"); host.classList.add("bg-after"); return say(`У рядку ${lost.line} після ${lost.name} бракує дужок. Правильно: ${lost.name}()`, "bad"); }
      stepping = step; host.classList.remove("bg-after"); q(".bg-win").hidden = true; buttons();
      say(step ? "Натискай «Крок» і дивись, що робить кожна команда." : L.desc);
      if (window.innerWidth <= 980) q(".bg-stage").scrollIntoView({ block: "start", behavior: "smooth" });

      for (let m = 0; m < L.maps.length; m++) {
        const world = core.createWorld(L, m); let end = {};
        if (isCode) end = await runPython(world, code); else try { core.runBlocks(world, program); } catch (e) { if (!(e instanceof core.Stop)) throw e; end = { why: e.why }; }
        if (running !== my) return;
        show(m); light(null);
        if (end.error) return finish(my, explain(end), end.line);
        const ev = end.why === "long" ? world.events.slice(0, 16) : world.events;
        for (const [k, e] of ev.entries()) {
          light(e.src);
          if (stepping && (k || m)) { await new Promise((ok) => { paused = ok; buttons(); }); if (running !== my) return; }
          beep(e.k); await stage.play(e);
          if (running !== my) return;
          await new Promise((ok) => setTimeout(ok, fast ? 15 : 70));
          if (running !== my) return;
        }
        const res = end.why ? { ok: false, why: end.why } : world.result();
        if (!res.ok) { if (!end.why) stage.sad(); return finish(my, (L.maps.length > 1 ? `Карта ${m + 1}. ` : "") + FAILS[res.why](res), end.why ? ev[ev.length - 1]?.src : null); }
        if (m < L.maps.length - 1) { beep("take"); say(`Карту ${m + 1} пройдено! Та сама програма йде на карту ${m + 2}.`, "good"); await new Promise((ok) => setTimeout(ok, fast ? 250 : 650)); if (running !== my) return; }
      }
      running = null; light(null); buttons(); host.classList.add("bg-after");
      const n = isCode ? core.countLines(code) : core.countBlocks(program), got = core.stars(L, n);
      const reward = o.win(code, got); say("Ура! Ми впоралися!", "good");
      await stage.dance(); if (alive) victory(got, n, reward, code);
    }
    let stepping = false;
    function finish(my, text, src) {
      if (running !== my) return;
      running = null; paused = null; buttons(); light(src, "bad"); host.classList.add("bg-after"); say(text, "bad");
      o.fail(); q(".bg-skip").hidden = !o.canSkip();
    }
    function explain(end) {
      const name = /name '(\w+)' is not defined/.exec(end.error)?.[1];
      if (/Немає фарби/.test(end.error)) return `Такої фарби немає. Є: ${Object.keys(COLOR_UA).map((c) => `"${c}"`).join(", ")}.`;
      if (name) return `У рядку ${end.line} незнайома команда «${name}». Перевір кожну літеру: Python розрізняє навіть великі й малі.`;
      const f = o.explain(end.error); return `${end.line ? `Рядок ${end.line}. ` : ""}${f.short}. ${f.tip || f.help || ""}`.replace("..", ".");
    }

    function victory(got, n, reward, code) {
      const w = q(".bg-win"), last = o.levels[o.levels.length - 1].now;
      w.innerHTML = `<div class="bg-card" role="dialog" aria-modal="true" aria-label="Рівень пройдено">
        <div class="bg-stars">${[1, 2, 3].map((k) => `<svg viewBox="0 0 48 46" class="${k <= got ? "on" : ""}" style="--d:${k * .16}s"><path d="M24 1l6.7 14.3 15.3 1.9-11.3 10.7 2.9 15.3L24 35.7l-13.6 7.5 2.9-15.3L2 17.2l15.3-1.9z"/></svg>`).join("")}</div>
        <h3>${last ? "Світ пройдено!" : got === 3 ? "Ідеально!" : "Рівень пройдено!"}</h3>
        <p>${got < 3 ? `У програмі ${n} ${isCode ? "рядків" : "блоків"}. Спробуй вкластися в ${L.par}: шукай, що повторюється.` : isCode ? "Це справжній код на Python, і написав його ти." : "Коротше вже нікуди."}</p>
        ${reward ? `<div class="bg-xp">+${reward} XP</div>` : ""}
        ${!isCode && o.world > 1 ? `<div class="bg-mine"><small>Твоя програма мовою Python</small><pre>${code.split("\n").slice(0, 9).map(paintCode).join("\n")}${code.split("\n").length > 9 ? "\n…" : ""}</pre></div>` : ""}
        <button type="button" class="bg-run" data-a="next">${last ? "До світів" : "Далі"} <i class="ri-arrow-right-line"></i></button>
        <button type="button" class="bg-btn" data-a="again">${got < 3 ? "Зробити коротше" : "Лишитися тут"}</button></div>`;
      w.hidden = false; w.querySelector('[data-a="next"]').focus({ preventScroll: true });
    }

    // ---------- події ----------
    const click = (e) => {
      if (performance.now() - noClick < 80 && e.target.closest(".bg-palette, .bg-program")) return;
      const b = e.target.closest("button, [data-id], [data-foot], .bg-list, [data-tail]"); if (!b) return;
      const a = b.dataset.a;
      if (a === "run") return run(false);
      if (a === "step") return run(true);
      if (a === "fast") { fast = !fast; stage.setSpeed(fast ? 2.6 : 1); b.setAttribute("aria-pressed", fast); b.querySelector("span").textContent = fast ? "×3" : "×1"; return; }
      if (a === "hint") return say(L.hint, "tip");
      if (a === "back") return o.back();
      if (a === "next") return o.next();
      if (a === "again") { q(".bg-win").hidden = true; halt(true); return say(L.desc); }
      if (a === "skip") return o.skip();
      if (a === "clear") { if (isCode) { cm.setValue(L.starter || ""); halt(true); draw(); keep(); return cm.focus(); } if (program.length) change(() => { program = []; caret = { list: program, i: 0 }; }); return; }
      if (b.dataset.level) return o.goTo(b.dataset.level);
      if (b.dataset.map) { halt(); return show(+b.dataset.map); }
      if (b.dataset.chip) return chip(b.dataset.chip);
      if (b.dataset.new) return add(b.dataset.new);
      if (isCode || !e.target.closest(".bg-program")) return;
      const id = +e.target.closest("[data-id]")?.dataset.id;
      if ("del" in b.dataset) return remove(id);
      if (b.dataset.num) return change(() => { const x = find(id).x; x.n = Math.max(2, Math.min(20, x.n + Number(b.dataset.num))); });
      if ("color" in b.dataset) return change(() => { const x = find(id).x, l = wantColors(); x.c = lastColor = l[(l.indexOf(x.c) + 1) % l.length]; });
      if (e.target.closest("select")) return;
      if (e.target.closest("[data-tail]")) caret = { list: program, i: program.length };
      else if (e.target.closest("[data-foot]")) { const f = find(id); caret = { list: f.list, i: f.i + 1 }; }
      else if (e.target.closest("[data-head]")) { const x = find(id).x; caret = { list: x.b, i: x.b.length }; }
      else if (e.target.closest(".bg-block")) { const f = find(id); caret = { list: f.list, i: f.i + 1 }; }
      else { const l = listOf(e.target.closest(".bg-list").dataset.list); caret = { list: l, i: l.length }; }
      draw();
    };
    const pick = (e) => { if (e.target.matches("[data-cond]")) { const id = +e.target.closest("[data-id]").dataset.id, v = e.target.value; change(() => { find(id).x.c = v; }); } };
    const key = (e) => {
      if (e.key === "Escape" && !q(".bg-win").hidden) { q('[data-a="again"]').click(); return; }
      if (isCode || e.target.closest?.("select, input, textarea")) return;
      const ctrl = e.ctrlKey || e.metaKey;
      if (ctrl && e.key === "Enter") { e.preventDefault(); run(false); }
      else if (ctrl && e.code === "KeyZ") { e.preventDefault(); back(); }
      else if (e.key === "Backspace" || e.key === "Delete") { if (caret.i > 0) { e.preventDefault(); remove(caret.list[caret.i - 1].id); } }
    };
    host.addEventListener("click", click); host.addEventListener("change", pick); host.addEventListener("pointerdown", down); host.addEventListener("contextmenu", noMenu);
    document.addEventListener("pointermove", move); document.addEventListener("pointerup", up); document.addEventListener("pointercancel", cancel); document.addEventListener("touchmove", noScroll, { passive: false }); document.addEventListener("keydown", key);

    show(0); draw(); buttons(); say(L.desc); q(".bg-skip").hidden = !o.canSkip();
    current = () => {
      alive = false; running = null; paused = null; stage.stopAnim(); cancel();
      host.removeEventListener("click", click); host.removeEventListener("change", pick); host.removeEventListener("pointerdown", down); host.removeEventListener("contextmenu", noMenu);
      document.removeEventListener("pointermove", move); document.removeEventListener("pointerup", up); document.removeEventListener("pointercancel", cancel); document.removeEventListener("touchmove", noScroll); document.removeEventListener("keydown", key);
      host.classList.remove("bg-after", "bg-dragging", "bg-trash"); host.innerHTML = "";
    };
  }

  function close() { current?.(); current = null; }

  return { open, close };
})();
