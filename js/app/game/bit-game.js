window.App = window.App || {};

/**
 * bit-game.js — сторінка рівня гри «Пригоди Біта».
 *
 * Ліворуч світ і Біт, праворуч програма. Блоки натискають, перетягують або
 * додають стрілками з клавіатури; біля кожного блока стоїть той самий рядок на Python.
 * У світі «Пишу на Python» замість блоків — редактор.
 *
 * window.App.bitGame.open(host, options) — див. renderGame() у app.js
 */
window.App.bitGame = (function () {
  "use strict";

  const core = window.App.bitCore, art = window.App.bitArt, stageApi = window.App.bitStage;
  const $$ = (root, s) => [...root.querySelectorAll(s)];
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const store = {
    get: (k) => { try { return localStorage.getItem(`bit_${k}`); } catch { return null; } },
    set: (k, v) => { try { localStorage.setItem(`bit_${k}`, v); } catch {} }
  };

  const BLOCKS = {
    forward: { icon: "ri-arrow-up-line", text: "Крок уперед", kind: "go" },
    left: { icon: "ri-arrow-go-back-line", text: "Ліворуч", kind: "go" },
    right: { icon: "ri-arrow-go-forward-line", text: "Праворуч", kind: "go" },
    take: { icon: "ri-vip-diamond-line", text: "Взяти", kind: "take" },
    paint: { icon: "ri-paint-brush-line", text: "Фарбуй", kind: "paint" },
    repeat: { icon: "ri-repeat-2-line", text: "Повтори", kind: "loop" },
    until: { icon: "ri-flag-line", text: "Поки не прапорець", kind: "loop" },
    if: { icon: "ri-question-line", text: "Якщо", kind: "if" },
    ifelse: { icon: "ri-git-branch-line", text: "Якщо … інакше", kind: "if" }
  };
  const KEYS = { ArrowUp: ["forward"], ArrowLeft: ["left"], ArrowRight: ["right"], " ": ["take", "paint"] };
  const COND_ICON = { path: "ri-arrow-up-line", path_left: "ri-arrow-left-line", path_right: "ri-arrow-right-line", crystal: "ri-vip-diamond-line", finish: "ri-flag-line" };
  // Команди для редактора: код, що він робить, і скільки гілок має
  const CHIPS = {
    forward: ["forward()", "крок"], left: ["left()", "ліворуч"], right: ["right()", "праворуч"], take: ["take()", "взяти"], paint: ['paint("red")', "фарбуй"],
    repeat: ["for i in range(3):", "повтори", 1], until: ["while not finish():", "поки не прапорець", 1], if: ["if crystal():", "якщо тут кристал", 1], ifelse: ["if path():", "якщо вільно … інакше", 2], def: ["def go():", "своя команда", 1]
  };
  const COLOR_UA = { red: "червона", yellow: "жовта", blue: "блакитна", green: "зелена", black: "чорна" };

  const FAILS = {
    fall: () => "Ой! Там порожньо, і я впав. Порахуй кроки ще раз.",
    bump: () => "Бум! Попереду перешкода. Її треба обійти.",
    miss: () => "Тут немає кристала. Брати можна лише там, де він лежить.",
    long: () => "Я ходжу по колу й не можу зупинитися. Перевір, що стоїть у повторенні.",
    crystals: (r) => r.left === 1 ? "Майже! Лишився ще один кристал." : `Ще лишилися кристали: ${r.left}.`,
    flag: () => "Програма закінчилась, а я ще не на прапорці.",
    paint: () => "Малюнок ще не збігається. Подивись, де лишилися пунктирні клітинки.",
    extra: () => "Є зайві пофарбовані клітинки. Фарбуй лише ті, що обведені пунктиром.",
    free: (r) => `Гарно виходить! Пофарбуй ще ${r.left}, і рівень зараховано.`
  };
  const HAND = `<span class="bg-hand" aria-hidden="true"><svg viewBox="0 0 50 60"><path d="M17 8a6 6 0 0 1 12 0v18l11 3q7 2 7 9v5q0 15-15 15h-5q-8 0-13-7L4 35q-3-5 1-8t9 1l3 3z" fill="#fff" stroke="#14203a" stroke-width="3.500" stroke-linejoin="round"/></svg></span>`.replace("3.500", "3.5");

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
          if (!art.PAINT[color]) throw new Sk.builtin.ValueError(`Немає фарби «${color}»`);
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

  const paintCode = (s) => esc(s).replace(/\b(for|in|while|not|if|else|pass|def)\b/g, "<b>$1</b>").replace(/(\d+)/g, "<u>$1</u>").replace(/&quot;(\w+)&quot;/g, '<s>"$1"</s>');
  const starRow = (n) => [1, 2, 3].map((k) => `<i class="${k <= n ? "on" : ""}"></i>`).join("");
  const plural = (n, one, few, many) => n % 10 === 1 && n % 100 !== 11 ? one : [2, 3, 4].includes(n % 10) && ![12, 13, 14].includes(n % 100) ? few : many;

  // =========================================================
  // СТОРІНКА РІВНЯ
  // =========================================================
  /**
   * @param {HTMLElement} host
   * @param {object} o  level, theme, world, number, levels[{id,title,stars,done,locked}], code, fresh[], guide,
   *                    sound(), toggleSound(), goTo(id), back(), next(), save(code),
   *                    win(code, stars) → {xp, medals[{text,xp}], opened, levels}, fail(), canSkip(), skip(), explain(err)
   */
  function open(host, o) {
    close();
    const L = o.level, isCode = !!L.code, wide = () => window.innerWidth > 980;
    let program = [], undo = [], caret = null, ids = 0, cm = null, pop = null;
    let running = null, paused = null, stepping = false, mapIndex = 0, fast = store.get("fast") === "1", alive = true;
    let goal = null, taken = 0, paint = new Map();
    const sample = o.guide ? core.fromPython(L.solution) : null;

    host.innerHTML = `
      <div class="bg-page ${isCode ? "is-code" : ""}">
        <section class="bg-left">
          <div class="bg-view ${L.maps.length > 1 ? "many" : ""}">
            <div class="bg-scene"></div>
            <header class="bg-top">
              <button type="button" class="bg-round" data-a="back" title="Мапа світів" aria-label="Мапа світів"><i class="ri-map-2-line"></i></button>
              <h2><small>${o.number}</small>${esc(L.title)}</h2>
              <nav class="bg-levels" aria-label="Рівні"></nav>
            </header>
            <div class="bg-hud"><div class="bg-goals" aria-label="Що треба зробити"></div>
              ${L.maps.length > 1 ? `<div class="bg-maps" role="group" aria-label="Карти рівня">${L.maps.map((_, i) => `<button type="button" data-map="${i}">Карта ${i + 1}</button>`).join("")}</div>` : ""}</div>
          </div>
          <div class="bg-say" role="status" aria-live="polite">
            <svg viewBox="-4 -4 108 114" aria-hidden="true"></svg><p></p>
            <div class="bg-help"><button type="button" class="bg-btn" data-a="hint"><i class="ri-lightbulb-flash-line"></i> Підказка</button><button type="button" class="bg-btn bg-skip" data-a="skip" hidden>Пропустити</button></div>
          </div>
        </section>

        <section class="bg-right">
          <div class="bg-palette" aria-label="${isCode ? "Команди" : "Блоки"}"></div>
          <div class="bg-bar"><h3>${isCode ? "Твій код" : "Програма"}</h3><span class="bg-count"></span>
            ${isCode ? "" : `<button type="button" class="bg-py" data-a="python" title="Показати той самий код мовою Python"><i class="ri-code-s-slash-line"></i> Python</button>`}
            <button type="button" class="bg-round" data-a="undo" title="Скасувати (Ctrl + Z)" aria-label="Скасувати"><i class="ri-arrow-go-back-line"></i></button>
            <button type="button" class="bg-round" data-a="clear" title="Почати спочатку" aria-label="Почати спочатку"><i class="ri-delete-bin-6-line"></i></button></div>
          ${isCode ? `<div class="bg-editor"></div>` : `<div class="bg-program" tabindex="0" aria-label="Програма"><div class="bg-flow"><div class="bg-blocks"></div><div class="bg-code" aria-label="Та сама програма мовою Python"></div></div></div>`}
          <div class="bg-controls">
            <button type="button" class="bg-run" data-a="run" title="Enter"></button>
            <button type="button" class="bg-btn" data-a="step" title="Виконати одну команду"><i class="ri-skip-forward-line"></i> Крок</button>
            <button type="button" class="bg-btn" data-a="fast" title="Швидкість Біта"></button>
            <button type="button" class="bg-btn bg-sound" data-a="sound"></button>
          </div>
        </section>
        <div class="bg-win" hidden></div>
      </div>`;

    const q = (s) => host.querySelector(s);
    /** Рівні світу: зірки й замки. Після перемоги перемальовуємо, бо наступний рівень відкрився */
    const drawLevels = (list) => { q(".bg-levels").innerHTML = list.map((x, i) => `<button type="button" data-level="${esc(x.id)}" class="${x.id === L.id ? "now" : ""} ${x.done ? "done" : ""}" ${x.locked ? "disabled" : ""} title="${esc(x.title)}" aria-label="Рівень ${i + 1}: ${esc(x.title)}${x.stars ? `, зірок ${x.stars}` : ""}"><b>${i + 1}</b><span>${starRow(x.stars)}</span></button>`).join(""); };
    drawLevels(o.levels);
    const stage = stageApi.create(q(".bg-scene"), L, o.theme); stageApi.watchSpeed(host);
    /** Гортає лише список блоків. На телефоні гортається вся сторінка — там карту з очей не забираємо */
    const reveal = (n) => { if (n && wide()) n.scrollIntoView({ block: "nearest" }); };

    function say(text, tone = "") {
      const p = q(".bg-say p"); p.textContent = text; p.className = text.includes("\n") || /^\w+\(\)/.test(text) ? "mono" : "";
      q(".bg-say").className = `bg-say ${tone}`;
      q(".bg-say svg").innerHTML = art.robot(1, tone === "bad" ? "dizzy" : tone === "good" ? "happy" : "idle");
    }

    // ---------- звуки ----------
    let audio = null;
    /** Кілька коротких нот: [частота, коли, скільки, гучність] */
    function sing(notes, type = "triangle") {
      if (!o.sound()) return;
      try {
        audio = audio || new (window.AudioContext || window.webkitAudioContext)();
        notes.forEach(([f, at = 0, len = .12, vol = .08, to]) => {
          const osc = audio.createOscillator(), g = audio.createGain(), t = audio.currentTime + at;
          osc.type = type; osc.frequency.setValueAtTime(f, t); if (to) osc.frequency.exponentialRampToValueAtTime(to, t + len);
          g.gain.setValueAtTime(.0001, t); g.gain.linearRampToValueAtTime(vol, t + .012); g.gain.exponentialRampToValueAtTime(.0001, t + len);
          osc.connect(g).connect(audio.destination); osc.start(t); osc.stop(t + len + .02);
        });
      } catch {}
    }
    const SOUND = {
      move: () => sing([[300, 0, .09, .06, 420]]), turn: () => sing([[420, 0, .08, .04, 330]]), look: () => sing([[620, 0, .06, .03]]),
      take: () => sing([[784, 0, .1], [1175, .08, .2]]), paint: () => sing([[240, 0, .13, .08, 520]], "sine"),
      bump: () => sing([[150, 0, .16, .12, 80]], "square"), fall: () => sing([[520, 0, .5, .09, 90]]), miss: () => sing([[220, 0, .12], [175, .13, .18]]),
      add: () => sing([[520, 0, .05, .035]]), win: () => sing([[523, 0, .14], [659, .11, .14], [784, .22, .14], [1047, .33, .34]])
    };

    // ---------- що треба зробити ----------
    function drawGoals(done = false) {
      const right = goal.wants.filter((x) => paint.get(`${x.r},${x.c}`) === x.want).length, pills = [];
      const pill = (icon, text, ok) => pills.push(`<span class="${ok ? "ok" : ""}"><i class="${ok ? "ri-check-line" : icon}"></i> ${text}</span>`);
      if (goal.crystals) pill("ri-vip-diamond-fill", `${taken} з ${goal.crystals}`, taken === goal.crystals);
      if (goal.wants.length) pill("ri-paint-brush-fill", `${right} з ${goal.wants.length}`, right === goal.wants.length);
      if (L.free) pill("ri-paint-brush-fill", `${Math.min(paint.size, L.free)} з ${L.free}`, paint.size >= L.free);
      if (goal.flag) pill("ri-flag-fill", "прапорець", done);
      q(".bg-goals").innerHTML = pills.join("");
    }
    function show(i) {
      mapIndex = i; stage.reset(i);
      const all = [...core.parseMap(L.maps[i], L.start).cells.values()];
      goal = { crystals: all.filter((x) => x.crystal).length, flag: all.some((x) => x.flag), wants: all.filter((x) => x.want) };
      taken = 0; paint = new Map(); drawGoals();
      $$(host, "[data-map]").forEach((b, k) => b.classList.toggle("on", k === i));
    }

    // ---------- програма з блоків ----------
    const isBox = (x) => !!x.b;
    const tag = (list) => { list.forEach((x) => { x.id = ++ids; if (x.b) tag(x.b); if (x.e) tag(x.e); }); return list; };
    // Умови, які справді трапляються на цій карті
    const condList = (now) => {
      const all = L.maps.join("").includes("*") ? ["crystal"] : [];
      if (L.blocks.includes("ifelse") || !all.length) all.push("path");
      if (L.blocks.includes("left")) all.push("path_left");
      if (L.blocks.includes("right")) all.push("path_right");
      return now && !all.includes(now) ? [now, ...all] : all;
    };
    const colors = L.free ? Object.values(core.COLORS) : [...new Set(L.maps.join("").split("").map((c) => core.COLORS[c]).filter(Boolean))];
    let lastColor = colors[0] || "red";
    const make = (t) => {
      const x = { t, id: ++ids };
      if (t === "repeat") x.n = 3;
      if (t === "paint") x.c = lastColor;
      if (t === "if") x.c = condList()[0];
      if (t === "ifelse") { x.c = "path"; x.e = []; }
      if (t === "repeat" || t === "until" || t === "if" || t === "ifelse") x.b = [];
      return x;
    };

    /** Усі списки в дереві програми */
    function lists(list = program, out = []) {
      out.push(list);
      list.forEach((x) => { if (x.b) lists(x.b, out); if (x.e) lists(x.e, out); });
      return out;
    }
    const find = (id) => { for (const list of lists()) { const i = list.findIndex((x) => x.id === id); if (i >= 0) return { list, i, x: list[i] }; } return null; };
    const holds = (x, list) => [...lists(x.b || []), ...lists(x.e || [])].includes(list);

    const keep = () => o.save(isCode ? cm.getValue() : core.toPython(program));
    function change(f) {
      halt(true); closePick();
      undo.push(core.toPython(program)); if (undo.length > 80) undo.shift();
      f(); draw(); keep();
    }
    function load(code) { program = tag(core.fromPython(code) || []); caret = { list: program, i: program.length }; }
    function insert(x, list, i) { list.splice(i, 0, x); caret = isBox(x) && !x.b.length ? { list: x.b, i: 0 } : { list, i: i + 1 }; }
    function add(t) { change(() => insert(make(t), caret.list, caret.i)); SOUND.add(); reveal(q(".bg-caret")); }
    function remove(id) { const f = find(id); if (f) change(() => { f.list.splice(f.i, 1); caret = { list: f.list, i: f.i }; }); }
    function back() { if (!undo.length) return; halt(true); closePick(); load(undo.pop()); draw(); keep(); }

    /** Значок блока; у блоках «Якщо» — значок самої умови, щоб її було видно здалеку */
    const iconOf = (t, cond) => `<span class="bg-ico"><i class="${COND_ICON[cond] || BLOCKS[t].icon}"></i></span>`;
    function valueHtml(x) {
      if (x.t === "repeat") return `<button type="button" class="bg-val" data-pick="n" aria-label="Скільки разів: ${x.n}">${x.n}<i class="ri-arrow-down-s-line"></i></button><span>${plural(x.n, "раз", "рази", "разів")}</span>`;
      if (x.t === "if" || x.t === "ifelse") return `<button type="button" class="bg-val" data-pick="c" ${condList(x.c).length < 2 ? "disabled" : ""}>${core.CONDS[x.c]}${condList(x.c).length < 2 ? "" : `<i class="ri-arrow-down-s-line"></i>`}</button>`;
      if (x.t === "paint") return `<button type="button" class="bg-dot" data-pick="color" style="--c:${art.PAINT[x.c]}" ${colors.length < 2 ? "disabled" : ""} aria-label="Фарба ${COLOR_UA[x.c]}" title="Фарба ${COLOR_UA[x.c]}"></button>`;
      return "";
    }
    const headHtml = (x) => `${iconOf(x.t, x.c)}<span>${x.t === "ifelse" ? "Якщо" : BLOCKS[x.t].text}</span>${valueHtml(x)}<button type="button" class="bg-x" data-del title="Прибрати" aria-label="Прибрати блок «${BLOCKS[x.t].text}»"><i class="ri-close-line"></i></button>`;

    function listHtml(list, key) {
      const mark = (i) => caret && caret.list === list && caret.i === i ? `<div class="bg-caret"></div>` : "";
      if (!list.length) return `<div class="bg-list empty" data-list="${key}"><div class="bg-empty ${mark(0) ? "on" : ""}">${key === "root" ? `<b>Натисни на блок угорі</b> або перетягни його сюди${o.world === 1 ? `<small>Стрілки на клавіатурі <kbd>↑</kbd> <kbd>←</kbd> <kbd>→</kbd> теж додають блоки</small>` : ""}` : "блоки сюди"}</div></div>`;
      return `<div class="bg-list" data-list="${key}">${list.map((x, i) => mark(i) + itemHtml(x)).join("")}${mark(list.length)}</div>`;
    }
    function itemHtml(x) {
      const k = `k-${BLOCKS[x.t].kind}`;
      if (!isBox(x)) return `<div class="bg-block ${k}" data-id="${x.id}">${headHtml(x)}</div>`;
      return `<div class="bg-box ${k}" data-id="${x.id}"><div class="bg-block ${k}" data-head>${headHtml(x)}</div>${listHtml(x.b, `${x.id}b`)}${x.e ? `<div class="bg-else">інакше</div>${listHtml(x.e, `${x.id}e`)}` : ""}<div class="bg-foot" data-foot title="Продовжити після цього блока"></div></div>`;
    }
    const listOf = (key) => { if (key === "root") return program; const f = find(parseInt(key, 10)); return key.endsWith("e") ? f.x.e : f.x.b; };

    function draw() {
      const n = isCode ? core.countLines(cm.getValue()) : core.countBlocks(program), what = isCode ? "рядків" : "блоків";
      q(".bg-count").innerHTML = L.free ? "" : `<span class="bg-stars3">${starRow(n ? core.stars(L, n) : 3)}</span> ${n ? `<b class="${n > L.par ? "over" : ""}">${n}</b> ${n > L.par ? `замість ${L.par}` : `з ${L.par}`}` : `до ${L.par} ${what}`}`;
      q(".bg-count").title = `Три зірки, якщо ${what} не більше ніж ${L.par}`;
      if (isCode) return;
      q(".bg-blocks").innerHTML = listHtml(program, "root") + (program.length && caret.list !== program ? `<button type="button" class="bg-tail" data-tail>Продовжити тут</button>` : "");
      q(".bg-code").innerHTML = core.toLines(program).map((l) => `<code data-src="${l.src ?? ""}" data-at="${l.at}" style="--d:${l.deep}"><span>${paintCode(l.text.trim())}</span></code>`).join("") || `<code class="none"># тут буде код</code>`;
      q(".bg-code").dataset.code = core.toPython(program);
      q('[data-a="undo"]').disabled = !undo.length; q('[data-a="clear"]').disabled = !program.length;
      align(); point();
    }

    /** Ставить кожен рядок Python навпроти його блока */
    function align() {
      if (isCode || !alive) return;
      const top = q(".bg-flow").getBoundingClientRect().top;
      $$(host, ".bg-code code[data-at]").forEach((n) => {
        const k = n.dataset.at.slice(-1), item = q(`.bg-blocks [data-id="${parseInt(n.dataset.at, 10)}"]`); if (!item) return;
        const a = k === "h" ? (item.matches(".bg-box") ? item.firstElementChild : item) : item.querySelector(k === "x" ? ":scope > .bg-else" : `:scope > [data-list="${n.dataset.at}"] > .bg-empty`);
        const r = a?.getBoundingClientRect(); if (r) { n.style.setProperty("--y", `${r.top - top}px`); n.style.setProperty("--h", `${r.height}px`); }
      });
    }
    const watch = window.ResizeObserver ? new ResizeObserver(align) : null;

    // ---------- вибір числа, умови чи фарби ----------
    function closePick() { pop?.remove(); pop = null; }
    function openPick(btn) {
      const id = +btn.closest("[data-id]").dataset.id, again = pop?.dataset.id === String(id); closePick(); if (again) return point();
      const x = find(id).x, kind = btn.dataset.pick;
      const list = kind === "n" ? Array.from({ length: 12 }, (_, i) => i + 2) : kind === "c" ? condList(x.c) : colors;
      const now = kind === "n" ? x.n : x.c;
      pop = document.createElement("div"); pop.className = `bg-pop p-${kind}`; pop.dataset.id = id; pop.setAttribute("role", "group"); pop.setAttribute("aria-label", kind === "n" ? "Скільки разів" : kind === "c" ? "Умова" : "Фарба");
      pop.innerHTML = list.map((v) => `<button type="button" data-opt="${v}" aria-pressed="${v === now}">${kind === "n" ? v : kind === "c" ? `<i class="${COND_ICON[v]}"></i> ${core.CONDS[v]}` : `<i style="background:${art.PAINT[v]}"></i> ${COLOR_UA[v]}`}</button>`).join("");
      q(".bg-page").append(pop);
      const r = btn.getBoundingClientRect(), w = pop.offsetWidth, h = pop.offsetHeight;
      pop.style.left = `${Math.max(8, Math.min(r.left - 10, window.innerWidth - w - 8))}px`;
      pop.style.top = `${r.bottom + 8 + h < window.innerHeight - (wide() ? 8 : 84) ? r.bottom + 8 : Math.max(8, r.top - h - 8)}px`;
      point();
    }
    function choose(v) { const { x } = find(+pop.dataset.id); change(() => { if (x.t === "repeat") x.n = Number(v); else { x.c = v; if (x.t === "paint") lastColor = v; } }); }

    /** Рука показує, що натиснути далі: лише на перших рівнях, де з’являється новий блок */
    function point() {
      $$(host, ".bg-hand").forEach((n) => n.remove());
      if (!sample || running || host.classList.contains("bg-after") || !q(".bg-win").hidden) return;
      const s = core.nextStep(program, sample); if (!s) return;
      const target = s.run ? q('[data-a="run"]') : s.add ? (caret.list === s.list && caret.i === s.i ? q(`[data-new="${s.add}"]`) : null)
        : pop ? pop.querySelector(`[data-opt="${s.value}"]`) : q(`.bg-blocks [data-id="${s.set}"] [data-pick]`);
      target?.insertAdjacentHTML("beforeend", HAND);
    }

    // ---------- палітра ----------
    q(".bg-palette").innerHTML = isCode
      ? L.blocks.map((t) => `<button type="button" class="bg-chip" data-chip="${t}"><code>${esc(CHIPS[t][0])}</code><small>${CHIPS[t][1]}</small></button>`).join("")
      : L.blocks.map((t) => `<button type="button" class="bg-block k-${BLOCKS[t].kind}" data-new="${t}">${iconOf(t)}<span>${BLOCKS[t].text}</span>${o.fresh.includes(t) ? `<em class="bg-fresh">новий</em>` : ""}</button>`).join("");

    if (isCode) {
      cm = window.CodeMirror(q(".bg-editor"), { value: o.code ?? L.starter ?? "", mode: "python", lineNumbers: true, indentUnit: 4, tabSize: 4, autoCloseBrackets: true, matchBrackets: true, styleActiveLine: true, theme: document.documentElement.dataset.theme === "light" ? "default" : "dracula", lineWrapping: true,
        extraKeys: { "Ctrl-Enter": () => run(), "Cmd-Enter": () => run(), Tab: (c) => c.somethingSelected() ? c.indentSelection("add") : c.replaceSelection("    "), "Shift-Tab": (c) => c.indentSelection("subtract") } });
      cm.on("change", (_, ch) => { draw(); if (ch.origin === "setValue") return; halt(true); keep(); });
      setTimeout(() => { if (alive) { cm.refresh(); cm.setCursor(cm.lineCount(), 0); if (wide()) cm.focus(); } }, 30);
    } else {
      load(o.code || "");
      watch?.observe(q(".bg-blocks"));
      python((store.get("python") ?? (o.world > 1 ? "1" : "0")) === "1");
    }
    function python(on, remember) {
      q(".bg-page").classList.toggle("with-py", on); q('[data-a="python"]').setAttribute("aria-pressed", on);
      if (remember) store.set("python", on ? "1" : "0"); align();
    }

    /** Кнопка-команда в редакторі: новий рядок з правильним відступом */
    function chip(t) {
      const [text, , body] = CHIPS[t], at = cm.getCursor().line, line = cm.getLine(at);
      let pad = /^ */.exec(line)[0]; if (/:\s*$/.test(line)) pad += "    ";
      const put = [pad + text]; if (body) put.push(pad + "    "); if (body === 2) put.push(pad + "else:", pad + "    ");
      const blank = !line.trim();
      if (blank) cm.replaceRange(put.join("\n"), { line: at, ch: 0 }, { line: at, ch: line.length }); else cm.replaceRange("\n" + put.join("\n"), { line: at, ch: line.length });
      const row = at + (blank ? 0 : 1) + (body ? 1 : 0); cm.setCursor(row, cm.getLine(row).length); cm.focus();
    }

    // ---------- перетягування ----------
    let drag = null, noClick = 0;
    /** Найближче місце для блока під пальцем або мишкою */
    function gap(x, y) {
      const area = q(".bg-program").getBoundingClientRect();
      if (x < area.left - 20 || x > area.right + 20 || y < area.top - 10 || y > area.bottom + 24) return null;
      let best = null;
      $$(host, ".bg-blocks .bg-list").forEach((n) => {
        const r = n.getBoundingClientRect(), list = listOf(n.dataset.list), root = n.dataset.list === "root";
        if (drag.x && (drag.x.b === list || drag.x.e === list || holds(drag.x, list))) return;
        if (!root && (y < r.top - 6 || y > r.bottom + 6 || x < r.left - 14)) return;
        if (best && r.width >= best.w && !root) return;
        const kids = [...n.children].filter((k) => k.dataset.id); let i = kids.length;
        for (let k = 0; k < kids.length; k++) { const b = kids[k].getBoundingClientRect(); if (y < b.top + b.height / 2) { i = k; break; } }
        best = { list, i, w: r.width, left: r.left, y: kids[i]?.getBoundingClientRect().top ?? (kids.length ? kids[kids.length - 1].getBoundingClientRect().bottom + 6 : r.top + 8) };
      });
      return best;
    }
    function dragStart(e) {
      const d = drag; d.on = true; halt(true); closePick(); $$(host, ".bg-hand").forEach((n) => n.remove());
      d.ghost = d.node.cloneNode(true); d.ghost.classList.add("bg-ghost"); d.ghost.style.width = `${Math.min(d.node.offsetWidth, 330)}px`; document.body.append(d.ghost);
      d.line = document.createElement("div"); d.line.className = "bg-drop"; document.body.append(d.line);
      d.node.classList.add("bg-lift"); host.classList.add("bg-dragging"); host.classList.toggle("bg-moving", !!d.x); dragMove(e);
      // Біля краю екрана список сам гортається, хоч палець і не рухається
      const area = wide() ? q(".bg-program") : host, roll = () => {
        if (drag !== d) return;
        const r = area.getBoundingClientRect(), low = wide() ? r.bottom - 34 : window.innerHeight - 124, by = d.at.clientY > low ? 6 : d.at.clientY < r.top + 26 ? -6 : 0, was = area.scrollTop;
        if (by) { area.scrollTop += by; if (area.scrollTop !== was) dragMove(d.at); }
        requestAnimationFrame(roll);
      };
      requestAnimationFrame(roll);
    }
    function dragMove(e) {
      const d = drag; d.at = { clientX: e.clientX, clientY: e.clientY }; d.ghost.style.transform = `translate(${e.clientX - d.dx}px, ${e.clientY - d.dy}px) rotate(2deg)`;
      d.to = gap(e.clientX, e.clientY); d.line.hidden = !d.to;
      if (d.to) d.line.style.cssText = `left:${d.to.left + 4}px;top:${d.to.y - 6}px;width:${Math.max(60, d.to.w - 8)}px`;
      host.classList.toggle("bg-trash", !d.to && !!d.x);
    }
    function dragEnd(ok) {
      const d = drag; drag = null; clearTimeout(d?.timer); if (!d?.on) return;
      d.ghost.remove(); d.line.remove(); d.node.classList.remove("bg-lift"); host.classList.remove("bg-dragging", "bg-trash", "bg-moving");
      noClick = performance.now();
      if (!ok) return point();
      if (!d.x) { if (d.to) { change(() => insert(make(d.t), d.to.list, d.to.i)); SOUND.add(); } else point(); return; }
      const from = find(d.x.id);
      if (!d.to) return change(() => { from.list.splice(from.i, 1); caret = { list: from.list, i: from.i }; });
      if (from.list === d.to.list && (d.to.i === from.i || d.to.i === from.i + 1)) return point();
      change(() => { from.list.splice(from.i, 1); const i = from.list === d.to.list && d.to.i > from.i ? d.to.i - 1 : d.to.i; d.to.list.splice(i, 0, d.x); caret = { list: d.to.list, i: i + 1 }; });
      SOUND.add();
    }
    const down = (e) => {
      if (e.button || isCode || e.target.closest("[data-pick], .bg-x")) return;
      const fresh = e.target.closest("[data-new]"), node = fresh || e.target.closest(".bg-blocks [data-id]"); if (!node) return;
      const r = node.getBoundingClientRect();
      drag = { node, t: fresh?.dataset.new, x: fresh ? null : find(+node.dataset.id)?.x, dx: e.clientX - r.left, dy: Math.min(e.clientY - r.top, 24), sx: e.clientX, sy: e.clientY, touch: e.pointerType === "touch", pid: e.pointerId };
      if (drag.touch) drag.timer = setTimeout(() => { if (drag && !drag.on) { navigator.vibrate?.(15); dragStart({ clientX: drag.sx, clientY: drag.sy }); } }, 230);
    };
    const move = (e) => {
      if (!drag || e.pointerId !== drag.pid) return;
      if (drag.on) return dragMove(e);
      if (Math.hypot(e.clientX - drag.sx, e.clientY - drag.sy) < 7) return;
      if (drag.touch) { clearTimeout(drag.timer); drag = null; } else dragStart(e); // пальцем провів одразу — це гортання
    };
    const up = () => drag && dragEnd(true), cancel = () => drag && dragEnd(false);
    const noScroll = (e) => { if (drag?.on) e.preventDefault(); };
    const noMenu = (e) => { if (drag?.touch) e.preventDefault(); };

    // ---------- запуск ----------
    let pace = 1;
    /** Довгі цикли Біт поступово прискорює: перші кола видно добре, а чекати не доводиться */
    const tempo = (k) => { pace = (fast ? 2.8 : 1) * k; stage.setSpeed(pace); };
    const light = (src, cls = "now") => {
      $$(host, ".bg-now, .bg-bad").forEach((n) => n.classList.remove("bg-now", "bg-bad"));
      if (isCode) { if (cm._bgLine !== undefined) { cm.removeLineClass(cm._bgLine, "background"); cm._bgLine = undefined; } if (src) { cm._bgLine = src - 1; cm.addLineClass(src - 1, "background", cls === "now" ? "bg-line-now" : "bg-line-bad"); } return; }
      if (!src) return;
      const n = q(`.bg-blocks [data-id="${src}"]`); n?.classList.add(`bg-${cls}`); reveal(n?.matches(".bg-box") ? n.firstElementChild : n);
      q(`.bg-code [data-src="${src}"]`)?.classList.add(`bg-${cls}`);
    };
    function buttons() {
      const b = q(".bg-controls .bg-run"), on = running && !paused;
      b.classList.toggle("stop", !!on); b.innerHTML = on ? `<i class="ri-stop-fill"></i> Стоп` : paused ? `<i class="ri-play-fill"></i> Далі` : `<i class="ri-play-fill"></i> Пуск`;
      const f = q('[data-a="fast"]'); f.innerHTML = `<i class="ri-speed-line"></i> ${fast ? "×3" : "×1"}`; f.setAttribute("aria-pressed", fast); tempo(1);
      const s = q('[data-a="sound"]'); s.innerHTML = `<i class="${o.sound() ? "ri-volume-up-line" : "ri-volume-mute-line"}"></i>`; s.title = o.sound() ? "Вимкнути звук" : "Увімкнути звук"; s.setAttribute("aria-label", s.title);
      point();
    }
    /** Зупинити й повернути Біта на старт. soft — лише якщо є що повертати */
    function halt(soft) {
      if (soft && !running) { if (host.classList.contains("bg-after")) { host.classList.remove("bg-after"); light(null); show(mapIndex); } return; }
      running = null; paused?.(); paused = null; stage.stopAnim(); light(null); show(mapIndex); host.classList.remove("bg-after"); buttons();
    }
    const rest = (ms) => new Promise((ok) => setTimeout(ok, ms / pace));

    async function run(step = false) {
      closePick();
      if (paused) { const go = paused; stepping = step; paused = null; buttons(); return go(); }
      if (running) { if (step) stepping = true; else halt(); return; }
      const code = isCode ? cm.getValue() : core.toPython(program);
      if (isCode ? !core.countLines(code) : !program.length) return say(isCode ? "Напиши хоч одну команду, і я рушу." : "Програма порожня. Додай хоч один блок, і я рушу.", "bad");
      const lost = isCode && forgotBrackets(code);
      if (lost) { light(lost.line, "bad"); host.classList.add("bg-after"); return say(`У рядку ${lost.line} після ${lost.name} бракує дужок. Правильно: ${lost.name}()`, "bad"); }
      const my = running = {}, off = () => running !== my;
      stepping = step; host.classList.remove("bg-after"); q(".bg-win").hidden = true; buttons();
      say(step ? "Натискай «Крок» і дивись, що робить кожна команда." : L.desc);
      if (!wide()) q(".bg-view").scrollIntoView({ block: "start", behavior: "smooth" });

      for (let m = 0, beat = 0; m < L.maps.length; m++) {
        const world = core.createWorld(L, m); let end = {};
        if (isCode) end = await runPython(world, code); else try { core.runBlocks(world, program); } catch (e) { if (!(e instanceof core.Stop)) throw e; end = { why: e.why }; }
        if (off()) return;
        show(m); light(null);
        if (end.error) return finish(my, explain(end), end.line);
        const events = end.why === "long" ? world.events.slice(0, 16) : world.events;
        for (const [k, e] of events.entries()) {
          light(e.src);
          if (stepping && (k || m)) { await new Promise((ok) => { paused = ok; buttons(); }); if (off()) return; }
          tempo(stepping ? 1 : 1 + Math.min(1.7, beat++ / 20));
          SOUND[e.k](); if (e.k === "take") taken++; if (e.k === "paint") paint.set(`${e.r},${e.c}`, e.color);
          if (e.k === "take" || e.k === "paint") drawGoals();
          await stage.play(e); if (off()) return;
          await rest(60); if (off()) return;
        }
        const res = end.why ? { ok: false, why: end.why } : world.result();
        if (!res.ok) { if (!end.why) stage.sad(); return finish(my, (L.maps.length > 1 ? `Карта ${m + 1}. ` : "") + FAILS[res.why](res), end.why ? events[events.length - 1]?.src : null); }
        drawGoals(true);
        if (m < L.maps.length - 1) { SOUND.take(); tempo(1); say(`Карту ${m + 1} пройдено! Та сама програма йде на карту ${m + 2}.`, "good"); await rest(750); if (off()) return; }
      }
      running = null; light(null); host.classList.add("bg-after"); buttons();
      const n = isCode ? core.countLines(code) : core.countBlocks(program), got = core.stars(L, n);
      const prize = o.win(code, got); drawLevels(prize.levels); SOUND.win(); say("Ура! Ми впоралися!", "good");
      await stage.dance(); if (alive && !running) victory(got, n, prize, code);
    }
    function finish(my, text, src) {
      if (running !== my) return;
      running = null; paused = null; host.classList.add("bg-after"); buttons(); light(src, "bad"); say(text, "bad");
      o.fail(); q(".bg-skip").hidden = !o.canSkip();
    }
    function explain(end) {
      const name = /name '(\w+)' is not defined/.exec(end.error)?.[1];
      if (/Немає фарби/.test(end.error)) return `Такої фарби немає. Є: ${Object.keys(COLOR_UA).map((c) => `"${c}"`).join(", ")}.`;
      if (name) return `У рядку ${end.line} незнайома команда «${name}». Перевір кожну літеру: Python розрізняє навіть великі й малі.`;
      const f = o.explain(end.error); return `${end.line ? `Рядок ${end.line}. ` : ""}${f.short}. ${f.tip || f.help || ""}`.replace("..", ".");
    }

    function victory(got, n, prize, code) {
      const w = q(".bg-win"), last = o.levels[o.levels.length - 1].id === L.id, lines = code.split("\n");
      const words = isCode ? plural(n, "рядок", "рядки", "рядків") : plural(n, "блок", "блоки", "блоків");
      w.innerHTML = `<div class="bg-card" role="dialog" aria-modal="true" aria-label="Рівень пройдено">
        <svg class="bg-hero" viewBox="-6 -4 112 112" aria-hidden="true">${art.robot(1, "happy")}</svg>
        <div class="bg-stars" aria-label="Зірок: ${got} з 3">${[1, 2, 3].map((k) => `<svg viewBox="0 0 48 46" class="${k <= got ? "on" : ""}" style="--d:${.12 + k * .17}s"><path d="M24 1l6.7 14.3 15.3 1.9-11.3 10.7 2.9 15.3L24 35.7l-13.6 7.5 2.9-15.3L2 17.2l15.3-1.9z"/></svg>`).join("")}</div>
        <h3>${last ? "Світ пройдено!" : got === 3 ? "Ідеально!" : "Рівень пройдено!"}</h3>
        <p>${L.free ? "Гарна картина! Можеш домалювати ще." : got < 3 ? `Тут ${n} ${words}. Спробуй вкластися в ${L.par}: шукай, що повторюється.` : isCode ? "Це справжній код на Python, і написав його ти." : "Коротше вже нікуди."}</p>
        ${prize.opened ? `<div class="bg-open"><i class="ri-lock-unlock-line"></i> Відкрито світ «${esc(prize.opened)}»</div>` : ""}
        ${prize.xp ? `<div class="bg-xp">+${prize.xp} XP</div>` : ""}${prize.medals.map((x) => `<div class="bg-medal">${esc(x.text)}${x.xp ? ` <b>+${x.xp} XP</b>` : ""}</div>`).join("")}
        ${!isCode && o.world > 1 ? `<div class="bg-mine"><small>Твоя програма мовою Python</small><pre>${lines.map(paintCode).join("\n")}</pre></div>` : ""}
        <button type="button" class="bg-run" data-a="next">${last ? "До мапи світів" : "Далі"} <i class="ri-arrow-right-line"></i></button>
        <button type="button" class="bg-btn" data-a="again">${got < 3 && !L.free ? "Зробити коротше" : "Лишитися тут"}</button></div>`;
      w.hidden = false; w.querySelector('[data-a="next"]').focus({ preventScroll: true });
    }

    // ---------- події ----------
    const ACTIONS = {
      run: () => run(false), step: () => run(true), hint: () => say(L.hint, "tip"), back: () => o.back(), next: () => o.next(), skip: () => o.skip(),
      again: () => { q(".bg-win").hidden = true; halt(true); say(L.desc); },
      fast: () => { fast = !fast; store.set("fast", fast ? "1" : "0"); buttons(); },
      sound: () => { o.toggleSound(); buttons(); SOUND.take(); },
      python: () => python(!q(".bg-page").classList.contains("with-py"), true),
      undo: () => { if (isCode) { cm.undo(); cm.focus(); } else back(); },
      clear: () => { if (isCode) { cm.setValue(L.starter || ""); halt(true); keep(); cm.focus(); } else if (program.length) change(() => { program = []; caret = { list: program, i: 0 }; }); }
    };
    const click = (e) => {
      if (performance.now() - noClick < 80 && e.target.closest(".bg-palette, .bg-program")) return;
      const b = e.target.closest("button, [data-id], [data-foot], .bg-list"); if (!b || b.disabled) return;
      const d = b.dataset;
      if (e.detail && b.closest(".bg-palette, .bg-bar, .bg-controls")) b.blur(); // щоб Enter і пробіл далі керували грою, а не цією кнопкою
      if (d.a) return ACTIONS[d.a]();
      if (d.level) return o.goTo(d.level);
      if (d.map) { halt(); return show(+d.map); }
      if (d.chip) return chip(d.chip);
      if (d.new) return add(d.new);
      if (d.opt) return choose(d.opt);
      if (d.pick) return openPick(b);
      if (isCode || !b.closest(".bg-program")) return;
      const item = e.target.closest("[data-id]"), f = item && find(+item.dataset.id);
      if ("del" in d) return remove(f.x.id);
      if ("tail" in d) caret = { list: program, i: program.length };
      else if (e.target.closest("[data-head]")) caret = { list: f.x.b, i: f.x.b.length };
      else if (e.target.closest(".bg-block, [data-foot]")) caret = { list: f.list, i: f.i + 1 };
      else { const l = listOf(e.target.closest(".bg-list").dataset.list); caret = { list: l, i: l.length }; }
      closePick(); draw();
    };
    const key = (e) => {
      const ctrl = e.ctrlKey || e.metaKey, field = e.target.closest?.("select, input, textarea"), button = e.target.closest?.("button, a");
      if (e.key === "Escape") { if (pop) { closePick(); point(); } else if (!q(".bg-win").hidden) ACTIONS.again(); return; }
      if (isCode || field || !q(".bg-win").hidden || document.querySelector(".overlay.active")) return;
      if (ctrl && e.code === "KeyZ") { e.preventDefault(); back(); }
      else if (e.key === "Enter" && (ctrl || !button)) { e.preventDefault(); run(false); }
      else if (ctrl || e.altKey) return;
      else if (e.key === "Backspace" || e.key === "Delete") { if (caret.i > 0) { e.preventDefault(); remove(caret.list[caret.i - 1].id); } }
      else if (KEYS[e.key] && !(e.key === " " && button) && !pop) { const t = KEYS[e.key].find((x) => L.blocks.includes(x)); if (t) { e.preventDefault(); add(t); } }
    };
    /** Навів на блок — засвітився його рядок Python, і навпаки */
    const hover = (e) => {
      if (isCode || e.pointerType === "touch") return;
      $$(host, ".hot").forEach((n) => n.classList.remove("hot"));
      const id = e.target.closest?.(".bg-code [data-src]")?.dataset.src || e.target.closest?.(".bg-blocks [data-id]")?.dataset.id; if (!id) return;
      q(`.bg-blocks [data-id="${id}"]`)?.classList.add("hot"); q(`.bg-code [data-src="${id}"]`)?.classList.add("hot");
    };
    const away = (e) => { if (pop && !e.target.closest(".bg-pop, [data-pick]")) { closePick(); point(); } };

    const bind = (on) => {
      const f = on ? "addEventListener" : "removeEventListener";
      [["click", click], ["pointerdown", down], ["contextmenu", noMenu], ["pointerover", hover]].forEach(([n, h]) => host[f](n, h));
      [["pointerdown", away], ["pointermove", move], ["pointerup", up], ["pointercancel", cancel], ["keydown", key]].forEach(([n, h]) => document[f](n, h));
      document[f]("touchmove", noScroll, { passive: false });
    };
    bind(true);

    show(0); draw(); buttons(); say(L.desc); q(".bg-skip").hidden = !o.canSkip();
    document.fonts?.ready.then(align);
    current = () => {
      alive = false; running = null; paused = null; stage.stopAnim(); cancel(); closePick(); watch?.disconnect(); bind(false);
      host.classList.remove("bg-after", "bg-dragging", "bg-trash", "bg-moving"); host.innerHTML = "";
    };
  }

  function close() { current?.(); current = null; }

  return { open, close };
})();
