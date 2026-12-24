window.App = window.App || {};

/**
 * bit-core.js — правила гри «Пригоди Біта» без жодного малювання.
 *
 * • карта рівня й що на ній сталося (список подій для анімації);
 * • програма з блоків: виконання, підрахунок, переклад на Python і назад.
 *
 * Програму учня портал зберігає як звичайний код на Python, тож учитель
 * бачить її так само, як розв’язки інших завдань.
 *
 * Карта — рядки символів:
 *   пробіл  порожнеча        .  клітинка          #  перешкода
 *   *  кристал               F  прапорець         > < ^ v  старт Біта
 *   r y b g k  клітинка, яку треба пофарбувати
 */
window.App.bitCore = (function () {
  "use strict";

  const DIRS = [[0, 1], [1, 0], [0, -1], [-1, 0]]; // праворуч, вниз, ліворуч, вгору
  const COLORS = { r: "red", y: "yellow", b: "blue", g: "green", k: "black" };
  const MAX_STEPS = 400;

  const SIMPLE = ["forward", "left", "right", "take"];
  const CONDS = {
    path: "попереду вільно",
    path_left: "ліворуч вільно",
    path_right: "праворуч вільно",
    crystal: "тут кристал",
    finish: "тут прапорець"
  };

  /** Програма зупинилась через подію в грі, а не через помилку в коді */
  class Stop extends Error {
    constructor(why) { super(why); this.why = why; }
  }

  // =========================================================
  // КАРТА
  // =========================================================
  function parseMap(map, start) {
    const rows = map.length, cols = Math.max(...map.map((r) => r.length));
    const cells = new Map();
    let at = null;
    map.forEach((line, r) => [...line].forEach((ch, c) => {
      if (ch === " ") return;
      const cell = { r, c, wall: ch === "#", crystal: ch === "*", flag: ch === "F", want: COLORS[ch] || null };
      const d = ">v<^".indexOf(ch);
      if (d >= 0) at = { r, c, d };
      cells.set(`${r},${c}`, cell);
    }));
    if (start) at = { r: start[0], c: start[1], d: ">v<^".indexOf(start[2]) };
    return { rows, cols, cells, start: at };
  }

  /** Один прохід однієї карти: команди записують події, анімація програє їх потім */
  function createWorld(level, index = 0) {
    const map = parseMap(level.maps[index], level.start);
    const bit = { ...map.start };
    const taken = new Set(), paint = new Map(), events = [];
    let steps = 0;

    const cell = (r, c) => map.cells.get(`${r},${c}`);
    const ahead = (turn = 0) => {
      const [dr, dc] = DIRS[(bit.d + turn + 4) % 4];
      return [bit.r + dr, bit.c + dc];
    };
    const free = (turn) => { const x = cell(...ahead(turn)); return !!x && !x.wall; };
    const push = (k, src, extra) => {
      if (++steps > MAX_STEPS) throw new Stop("long");
      events.push({ k, src, ...extra });
    };

    const commands = {
      forward(src) {
        const [r, c] = ahead(), to = cell(r, c);
        if (!to) { push("fall", src, { r, c }); throw new Stop("fall"); }
        if (to.wall) { push("bump", src, { r, c }); throw new Stop("bump"); }
        bit.r = r; bit.c = c;
        push("move", src, { r, c });
      },
      left(src) { bit.d = (bit.d + 3) % 4; push("turn", src, { d: bit.d, by: -1 }); },
      right(src) { bit.d = (bit.d + 1) % 4; push("turn", src, { d: bit.d, by: 1 }); },
      take(src) {
        const key = `${bit.r},${bit.c}`;
        if (!cell(bit.r, bit.c).crystal || taken.has(key)) { push("miss", src); throw new Stop("miss"); }
        taken.add(key);
        push("take", src, { r: bit.r, c: bit.c });
      },
      paint(src, color) {
        paint.set(`${bit.r},${bit.c}`, color);
        push("paint", src, { r: bit.r, c: bit.c, color });
      },
      check(src, cond) {
        const here = cell(bit.r, bit.c);
        const yes = cond === "path" ? free(0) : cond === "path_left" ? free(-1) : cond === "path_right" ? free(1)
          : cond === "crystal" ? here.crystal && !taken.has(`${bit.r},${bit.c}`) : here.flag;
        push("look", src, { cond, yes });
        return yes;
      }
    };

    /** Чи виконано завдання, коли програма дійшла до кінця */
    function result() {
      const all = [...map.cells.values()];
      const crystals = all.filter((x) => x.crystal), flag = all.find((x) => x.flag);
      const wants = all.filter((x) => x.want);
      if (crystals.length > taken.size) return { ok: false, why: "crystals", left: crystals.length - taken.size };
      if (flag && (bit.r !== flag.r || bit.c !== flag.c)) return { ok: false, why: "flag" };
      if (level.free) return paint.size >= level.free ? { ok: true } : { ok: false, why: "free", left: level.free - paint.size };
      if (wants.some((x) => paint.get(`${x.r},${x.c}`) !== x.want)) return { ok: false, why: "paint" };
      if (wants.length && [...paint.keys()].some((k) => !map.cells.get(k).want)) return { ok: false, why: "extra" };
      return { ok: true };
    }

    return { map, events, commands, result };
  }

  // =========================================================
  // БЛОКИ
  // =========================================================
  /** Блок: {t:"forward"} | {t:"paint",c} | {t:"repeat",n,b} | {t:"until",b} | {t:"if",c,b} | {t:"ifelse",c,b,e} */
  function runBlocks(world, blocks) {
    let guard = 0;
    const go = (list) => {
      for (const x of list) {
        if (++guard > 5000) throw new Stop("long");
        const C = world.commands;
        if (x.t === "repeat") { for (let i = 0; i < x.n; i++) { if (++guard > 5000) throw new Stop("long"); go(x.b); } }
        else if (x.t === "until") { while (!C.check(x.id, "finish")) go(x.b); }
        else if (x.t === "if") { if (C.check(x.id, x.c)) go(x.b); }
        else if (x.t === "ifelse") go(C.check(x.id, x.c) ? x.b : x.e);
        else if (x.t === "paint") C.paint(x.id, x.c);
        else C[x.t](x.id);
      }
    };
    go(blocks);
  }

  /** Скільки блоків у програмі: за цим рахуємо зірки */
  const countBlocks = (list) => list.reduce((n, x) => n + 1 + countBlocks(x.b || []) + countBlocks(x.e || []), 0);

  /**
   * Блоки → рядки Python. src — id блока, щоб підсвічувати рядок разом із блоком;
   * at — біля чого рядок стоїть на екрані: 12h блок, 12x «інакше», 12b і 12e порожнє місце всередині
   */
  function toLines(blocks) {
    const out = [];
    const add = (deep, text, src, at) => out.push({ text: "    ".repeat(deep) + text, deep, src, at });
    const body = (list, deep, loops, at) => { if (list.length) go(list, deep, loops); else add(deep, "pass", null, at); };
    const go = (list, deep, loops) => list.forEach((x) => {
      const h = `${x.id}h`;
      if (x.t === "repeat") { add(deep, `for ${"ijkmn"[loops] || "i" + loops} in range(${x.n}):`, x.id, h); body(x.b, deep + 1, loops + 1, `${x.id}b`); }
      else if (x.t === "until") { add(deep, "while not finish():", x.id, h); body(x.b, deep + 1, loops, `${x.id}b`); }
      else if (x.t === "if" || x.t === "ifelse") {
        add(deep, `if ${x.c}():`, x.id, h); body(x.b, deep + 1, loops, `${x.id}b`);
        if (x.t === "ifelse") { add(deep, "else:", x.id, `${x.id}x`); body(x.e, deep + 1, loops, `${x.id}e`); }
      }
      else if (x.t === "paint") add(deep, `paint("${x.c}")`, x.id, h);
      else add(deep, `${x.t}()`, x.id, h);
    });
    go(blocks, 0, 0);
    return out;
  }
  const toPython = (blocks) => toLines(blocks).map((l) => l.text).join("\n");

  /** Python, який раніше записали самі блоки, → блоки. Чужий код → null */
  function fromPython(code) {
    const root = [], stack = [{ deep: -1, list: root }];
    const last = {}; // остання умова на кожному відступі: до неї приєднується else
    for (const raw of String(code || "").split("\n")) {
      if (!raw.trim()) continue;
      const deep = /^ */.exec(raw)[0].length / 4, s = raw.trim();
      while (stack[stack.length - 1].deep >= deep) stack.pop();
      const list = stack[stack.length - 1].list;
      const open = (x, body = x.b) => { stack.push({ deep, list: body }); };
      let m;
      if (s === "pass") continue;
      if ((m = /^for \w+ in range\((\d+)\):$/.exec(s))) { const x = { t: "repeat", n: +m[1], b: [] }; list.push(x); open(x); }
      else if (s === "while not finish():") { const x = { t: "until", b: [] }; list.push(x); open(x); }
      else if ((m = /^if (\w+)\(\):$/.exec(s)) && m[1] in CONDS) { const x = { t: "if", c: m[1], b: [] }; list.push(x); last[deep] = x; open(x); }
      else if (s === "else:" && last[deep]) { const x = last[deep]; x.t = "ifelse"; x.e = []; open(x, x.e); }
      else if ((m = /^paint\("(\w+)"\)$/.exec(s))) list.push({ t: "paint", c: m[1] });
      else if ((m = /^(\w+)\(\)$/.exec(s)) && SIMPLE.includes(m[1])) list.push({ t: m[1] });
      else return null;
    }
    return root;
  }

  /** Скільки команд у коді, набраному руками: без порожніх рядків, коментарів і else */
  const countLines = (code) => String(code || "").split("\n").filter((l) => { const s = l.trim(); return s && s[0] !== "#" && s !== "else:"; }).length;

  /**
   * Що зробити далі, щоб вийшла програма-зразок: для руки-підказки на перших рівнях.
   * @returns {{add:string,list:Array,i:number}|{set:number,value:*}|{run:true}|null} null — учень пішов своєю дорогою
   */
  function nextStep(list, want) {
    const go = (have, need) => {
      for (let i = 0; i < need.length; i++) {
        const a = have[i], w = need[i];
        if (!a) return { add: w.t, list: have, i };
        if (a.t !== w.t) return null;
        for (const k of ["b", "e"]) if (w[k]) { const s = go(a[k], w[k]); if (s !== "ok") return s; }
        if (w.t === "repeat" && a.n !== w.n) return { set: a.id, value: w.n };
        if (a.c !== w.c) return { set: a.id, value: w.c };
      }
      return have.length > need.length ? null : "ok";
    };
    const s = go(list, want);
    return s === "ok" ? { run: true } : s;
  }

  const stars = (level, count) => count <= level.par ? 3 : count <= level.par + Math.max(2, Math.round(level.par * 0.4)) ? 2 : 1;

  /** Зірки за збереженим розв’язком */
  function savedStars(level, code) {
    if (!code) return 0;
    const blocks = level.code ? null : fromPython(code);
    return stars(level, blocks ? countBlocks(blocks) : countLines(code));
  }

  return { DIRS, COLORS, CONDS, SIMPLE, Stop, createWorld, parseMap, runBlocks, countBlocks, countLines, toLines, toPython, fromPython, nextStep, stars, savedStars };
})();
