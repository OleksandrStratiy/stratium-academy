window.App = window.App || {};

/**
 * pg-engine.js — pygame у браузері. Python виконує Skulpt, а команди pygame малюють на canvas.
 * Код учня — справжній pygame: той самий файл працює й на комп’ютері (кожен розв’язок із цим звірено).
 *
 *   simulate(code, {play, frames, keep}) — швидкий прогін без екрана для перевірки: натискання клавіш
 *                                          задано наперед, кожен кадр записано як список фігур
 *   live(code, {canvas, …})              — справжній запуск у вікні
 *   paint(ctx, op)                       — намалювати записану фігуру (так програється зразок)
 */
window.App.pg = (function () {
  "use strict";

  // Кольори зі справжнього pygame: там green — яскраво-зелений, а не темний, як у CSS
  const COLORS = Object.fromEntries("aliceblue:f0f8ff antiquewhite:faebd7 aqua:00ffff aquamarine:7fffd4 azure:f0ffff beige:f5f5dc bisque:ffe4c4 black:000000 blanchedalmond:ffebcd blue:0000ff blueviolet:8a2be2 brown:a52a2a burlywood:deb887 cadetblue:5f9ea0 chartreuse:7fff00 chocolate:d2691e coral:ff7f50 cornflowerblue:6495ed cornsilk:fff8dc crimson:dc143c cyan:00ffff darkblue:00008b darkcyan:008b8b darkgoldenrod:b8860b darkgray:a9a9a9 darkgreen:006400 darkgrey:a9a9a9 darkkhaki:bdb76b darkmagenta:8b008b darkolivegreen:556b2f darkorange:ff8c00 darkorchid:9932cc darkred:8b0000 darksalmon:e9967a darkseagreen:8fbc8f darkslateblue:483d8b darkslategray:2f4f4f darkslategrey:2f4f4f darkturquoise:00ced1 darkviolet:9400d3 deeppink:ff1493 deepskyblue:00bfff dimgray:696969 dimgrey:696969 dodgerblue:1e90ff firebrick:b22222 floralwhite:fffaf0 forestgreen:228b22 fuchsia:ff00ff gainsboro:dcdcdc ghostwhite:f8f8ff gold:ffd700 goldenrod:daa520 gray:bebebe green:00ff00 greenyellow:adff2f grey:bebebe honeydew:f0fff0 hotpink:ff69b4 indianred:cd5c5c indigo:4b0082 ivory:fffff0 khaki:f0e68c lavender:e6e6fa lavenderblush:fff0f5 lawngreen:7cfc00 lemonchiffon:fffacd lightblue:add8e6 lightcoral:f08080 lightcyan:e0ffff lightgoldenrod:eedd82 lightgoldenrodyellow:fafad2 lightgray:d3d3d3 lightgreen:90ee90 lightgrey:d3d3d3 lightpink:ffb6c1 lightsalmon:ffa07a lightseagreen:20b2aa lightskyblue:87cefa lightslateblue:8470ff lightslategray:778899 lightslategrey:778899 lightsteelblue:b0c4de lightyellow:ffffe0 lime:00ff00 limegreen:32cd32 linen:faf0e6 magenta:ff00ff maroon:b03060 mediumaquamarine:66cdaa mediumblue:0000cd mediumorchid:ba55d3 mediumpurple:9370db mediumseagreen:3cb371 mediumslateblue:7b68ee mediumspringgreen:00fa9a mediumturquoise:48d1cc mediumvioletred:c71585 midnightblue:191970 mintcream:f5fffa mistyrose:ffe4e1 moccasin:ffe4b5 navajowhite:ffdead navy:000080 navyblue:000080 oldlace:fdf5e6 olive:808000 olivedrab:6b8e23 orange:ffa500 orangered:ff4500 orchid:da70d6 palegoldenrod:eee8aa palegreen:98fb98 paleturquoise:afeeee palevioletred:db7093 papayawhip:ffefd5 peachpuff:ffdab9 peru:cd853f pink:ffc0cb plum:dda0dd powderblue:b0e0e6 purple:a020f0 red:ff0000 rosybrown:bc8f8f royalblue:4169e1 saddlebrown:8b4513 salmon:fa8072 sandybrown:f4a460 seagreen:2e8b57 seashell:fff5ee sienna:a0522d silver:c0c0c0 skyblue:87ceeb slateblue:6a5acd slategray:708090 slategrey:708090 snow:fffafa springgreen:00ff7f steelblue:4682b4 tan:d2b48c teal:008080 thistle:d8bfd8 tomato:ff6347 turquoise:40e0d0 violet:ee82ee violetred:d02090 wheat:f5deb3 white:ffffff whitesmoke:f5f5f5 yellow:ffff00 yellowgreen:9acd32".split(" ").map((p) => p.split(":")));
  const KEYS = Object.fromEntries("0:48 1:49 2:50 3:51 4:52 5:53 6:54 7:55 8:56 9:57 BACKSPACE:8 COMMA:44 DELETE:127 DOWN:1073741905 END:1073741901 EQUALS:61 ESCAPE:27 F1:1073741882 F2:1073741883 F3:1073741884 F4:1073741885 F5:1073741886 F6:1073741887 F7:1073741888 F8:1073741889 F9:1073741890 F10:1073741891 F11:1073741892 F12:1073741893 HOME:1073741898 LALT:1073742050 LCTRL:1073742048 LEFT:1073741904 LSHIFT:1073742049 MINUS:45 PAGEDOWN:1073741902 PAGEUP:1073741899 PERIOD:46 PLUS:43 RALT:1073742054 RCTRL:1073742052 RETURN:13 RIGHT:1073741903 RSHIFT:1073742053 SLASH:47 SPACE:32 TAB:9 UP:1073741906"
    .split(" ").map((p) => p.split(":")).map(([k, v]) => [k, +v]).concat([..."abcdefghijklmnopqrstuvwxyz"].map((c) => [c, c.charCodeAt(0)])));
  const EVENTS = { QUIT: 256, KEYDOWN: 768, KEYUP: 769, MOUSEMOTION: 1024, MOUSEBUTTONDOWN: 1025, MOUSEBUTTONUP: 1026, MOUSEWHEEL: 1027, USEREVENT: 32865 };
  const FLAGS = { SRCALPHA: 65536, FULLSCREEN: -2147483648, RESIZABLE: 16, NOFRAME: 32, SCALED: 512, HWSURFACE: 0, DOUBLEBUF: 0, KMOD_SHIFT: 3, KMOD_CTRL: 192, KMOD_ALT: 768 };
  const SPRITES = ["apple", "basket", "bit", "bomb", "coin", "heart", "meteor", "rocket", "star"];
  const SOUNDS = ["boom", "coin", "jump", "win"];

  /** Клавіша браузера → клавіша pygame. Беремо місце клавіші, тож українська розкладка не заважає */
  const keyOf = (code) => {
    const m = /^(?:Key([A-Z])|Digit(\d)|Numpad(\d)|Arrow(Left|Right|Up|Down)|(F\d+))$/.exec(code);
    if (m) return KEYS[m[1]?.toLowerCase() ?? m[2] ?? m[3] ?? m[4]?.toUpperCase() ?? m[5]];
    return KEYS[{ Space: "SPACE", Enter: "RETURN", NumpadEnter: "RETURN", Escape: "ESCAPE", Tab: "TAB", Backspace: "BACKSPACE", Delete: "DELETE", ShiftLeft: "LSHIFT", ShiftRight: "RSHIFT", ControlLeft: "LCTRL", ControlRight: "RCTRL", AltLeft: "LALT", AltRight: "RALT", Minus: "MINUS", Equal: "EQUALS", Comma: "COMMA", Period: "PERIOD", Slash: "SLASH", Home: "HOME", End: "END", PageUp: "PAGEUP", PageDown: "PAGEDOWN" }[code]];
  };

  let env = null;    // програма, що працює зараз (Skulpt виконує лише одну)
  let api = null;    // класи pygame для Skulpt: будуємо один раз
  const STOP = { pgStop: true };

  // =========================================================
  // ФІГУРИ: одна й та сама функція малює і в грі, і в зразку, і в перевірці
  // =========================================================
  const css = (c) => c[3] >= 255 ? `rgb(${c[0]},${c[1]},${c[2]})` : `rgba(${c[0]},${c[1]},${c[2]},${c[3] / 255})`;

  function roundRect(ctx, x, y, w, h, r) {
    const m = Math.min(w, h) / 2, [a, b, c, d] = r.map((v) => Math.max(0, Math.min(v, m)));
    ctx.moveTo(x + a, y); ctx.lineTo(x + w - b, y); ctx.arcTo(x + w, y, x + w, y + b, b); ctx.lineTo(x + w, y + h - d); ctx.arcTo(x + w, y + h, x + w - d, y + h, d);
    ctx.lineTo(x + c, y + h); ctx.arcTo(x, y + h, x, y + h - c, c); ctx.lineTo(x, y + a); ctx.arcTo(x, y, x + a, y, a); ctx.closePath();
  }

  function paint(ctx, op) {
    if (op.k === "fill") {
      const [x, y, w, h] = op.r;
      if (op.c[3] < 255) ctx.clearRect(x, y, w, h);
      ctx.fillStyle = css(op.c); ctx.fillRect(x, y, w, h); return;
    }
    if (op.k === "blit") { ctx.globalAlpha = op.a; ctx.imageSmoothingEnabled = true; ctx.drawImage(op.img, op.x, op.y, op.w, op.h); ctx.globalAlpha = 1; return; }
    ctx.fillStyle = ctx.strokeStyle = css(op.c); ctx.lineWidth = op.t || 1; ctx.lineCap = "butt"; ctx.lineJoin = "miter";
    ctx.beginPath();
    const t = op.t, half = t / 2;
    if (op.k === "rect") {
      const [x, y, w, h] = op.r;
      if (t) { const d = Math.min(half, w / 2, h / 2); op.rad ? roundRect(ctx, x + d, y + d, w - 2 * d, h - 2 * d, op.rad.map((v) => v - d)) : ctx.rect(x + d, y + d, w - 2 * d, h - 2 * d); }
      else op.rad ? roundRect(ctx, x, y, w, h, op.rad) : ctx.rect(x, y, w, h);
    } else if (op.k === "circle") {
      const r = t ? Math.max(op.d - half, 0) : op.d;
      if (!op.q) ctx.arc(op.x, op.y, r, 0, Math.PI * 2);
      else op.q.forEach((on, i) => { if (!on) return; const a = [-90, 180, 90, 0][i] * Math.PI / 180; if (!t) ctx.moveTo(op.x, op.y); else ctx.moveTo(op.x + r * Math.cos(a), op.y + r * Math.sin(a)); ctx.arc(op.x, op.y, r, a, a + Math.PI / 2); if (!t) ctx.closePath(); });
    } else if (op.k === "ellipse") {
      const [x, y, w, h] = op.r; ctx.ellipse(x + w / 2, y + h / 2, Math.max(w / 2 - (t ? half : 0), 0), Math.max(h / 2 - (t ? half : 0), 0), 0, 0, Math.PI * 2);
    } else if (op.k === "arc") {
      const [x, y, w, h] = op.r; let [a, b] = op.arc; if (b < a) b += Math.PI * 2;
      ctx.ellipse(x + w / 2, y + h / 2, Math.max(w / 2 - half, 0), Math.max(h / 2 - half, 0), 0, -b, -a);
    } else { // line, lines, polygon
      // лінія проходить через середину пікселя, інакше тонка розмивається на два рядки й тьмяніє
      const flat = op.p.length === 2 && Math.abs(op.p[1][0] - op.p[0][0]) >= Math.abs(op.p[1][1] - op.p[0][1]), ox = !t ? 0 : t % 2 || flat ? .5 : 1, oy = !t ? 0 : t % 2 || !flat ? .5 : 1;
      op.p.forEach(([x, y], i) => i ? ctx.lineTo(x + ox, y + oy) : ctx.moveTo(x + ox, y + oy)); if (op.k === "polygon") ctx.closePath();
    }
    t || op.k === "line" ? ctx.stroke() : ctx.fill();
  }

  /** Рамка навколо фігури: [x, y, ширина, висота] */
  function box(op) {
    if (op.r) return op.r;
    if (op.k === "circle") return [op.x - op.d, op.y - op.d, op.d * 2, op.d * 2];
    if (op.k === "blit") return [op.x, op.y, op.w, op.h];
    const xs = op.p.map((p) => p[0]), ys = op.p.map((p) => p[1]), g = (op.t || 0) / 2, x = Math.min(...xs) - g, y = Math.min(...ys) - g;
    return [x, y, Math.max(...xs) + g - x, Math.max(...ys) + g - y];
  }

  const newCanvas = (w, h) => { const c = document.createElement("canvas"); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); return c; };

  // =========================================================
  // ПОМИЛКИ УКРАЇНСЬКОЮ
  // =========================================================
  /** Помилка Python, до якої додано пояснення для учня */
  function oops(Type, en, short, help = "", tip = "") {
    const e = new Type(en); e.$uk = { short, help, tip }; throw e;
  }
  const typeErr = (...a) => oops(Sk.builtin.TypeError, ...a), valErr = (...a) => oops(Sk.builtin.ValueError, ...a);
  const pgErr = (...a) => oops(api.error, ...a);

  const { closest } = window.App.pyErrors;

  // =========================================================
  // ДАНІ З PYTHON
  // =========================================================
  const none = () => Sk.builtin.none.none$, int = (n) => new Sk.builtin.int_(Math.trunc(n)), flt = (n) => new Sk.builtin.float_(n), bool = (b) => b ? Sk.builtin.bool.true$ : Sk.builtin.bool.false$;
  const pair = (a, b) => new Sk.builtin.tuple([int(a), int(b)]), str = (s) => new Sk.builtin.str(s);
  const isNone = (v) => v === undefined || v === null || v === none();
  const isStr = (v) => v instanceof Sk.builtin.str, isSeq = (v) => v instanceof Sk.builtin.tuple || v instanceof Sk.builtin.list;
  const isNum = (v) => v instanceof Sk.builtin.int_ || v instanceof Sk.builtin.float_ || v instanceof Sk.builtin.bool;
  const list = (v) => Sk.misceval.arrayFromIterable(v);
  const show = (v) => { try { return Sk.ffi.remapToJs(Sk.misceval.objectRepr(v)); } catch { return "?"; } };
  const read = (v) => Number(Sk.ffi.remapToJs(v));

  const UA = {
    surface: "де малювати (screen)", color: "колір", center: "центр у дужках: (x, y)", radius: "радіус", rect: "прямокутник у дужках: (x, y, ширина, висота)", points: "список точок: [(x, y), (x, y), (x, y)]",
    start_pos: "початок лінії: (x, y)", end_pos: "кінець лінії: (x, y)", closed: "чи замикати лінію: True або False", start_angle: "початковий кут", stop_angle: "кінцевий кут", size: "розмір", text: "текст",
    antialias: "згладжування: True", source: "картинка", dest: "місце: (x, y)", other: "інший прямокутник", x: "x", y: "y", filename: "назва файла", milliseconds: "мілісекунди", caption: "текст заголовка", name: "назва шрифту", key: "клавіша"
  };

  function num(v, what = "число") {
    if (isNum(v)) return read(v);
    if (isStr(v)) typeErr(`${what} must be a number, not str`, `Тут має бути число, а не текст ${show(v)}`, "Числа пишемо без лапок.");
    typeErr(`${what} must be a number`, `Тут має бути число, а зараз ${show(v)}`);
  }

  function point(v, what = "point") {
    if (v instanceof api.Rect) return [v.x, v.y];
    if (isNum(v)) typeErr(`${what} argument must be a pair of numbers`, "Точка — це два числа в дужках: (x, y)", `Зараз тут одне число ${show(v)}.`, "Приклад: (300, 200) — спершу x, потім y.");
    if (!isSeq(v)) typeErr(`${what} argument must be a pair of numbers`, `Точка — це два числа в дужках: (x, y), а зараз тут ${show(v)}`);
    const a = list(v);
    if (a.length !== 2) typeErr(`${what} argument must be a pair of numbers`, `У точки рівно два числа: (x, y), а тут ${a.length}`);
    return a.map((n) => num(n, what));
  }

  function rectOf(v) {
    if (v instanceof api.Rect) return [v.x, v.y, v.w, v.h];
    const bad = (extra) => typeErr("rect argument is invalid", "Прямокутник — це чотири числа в дужках: (x, y, ширина, висота)", extra);
    if (isNum(v)) bad("Зараз числа без дужок. Візьми всі чотири в одні дужки.");
    if (!isSeq(v)) bad(`А зараз тут ${show(v)}.`);
    const a = list(v);
    if (a.length === 2 && isSeq(a[0])) return [...point(a[0]), ...point(a[1])];
    if (a.length !== 4) bad(`Зараз чисел ${a.length}.`);
    return a.map((n) => num(n, "rect"));
  }

  function colorOf(v) {
    if (v instanceof api.Color) return v.c;
    if (isStr(v)) {
      const raw = Sk.ffi.remapToJs(v), s = raw.toLowerCase().replace(/ /g, ""), hex = COLORS[s] || (/^(#|0x)([\da-f]{6}|[\da-f]{8})$/.exec(s) || [])[2], g = /^gr[ae]y(\d{1,3})$/.exec(s);
      if (hex) return [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16)).concat(hex.length > 6 ? parseInt(hex.slice(6), 16) : 255);
      if (g && +g[1] <= 100) { const n = Math.round(g[1] * 2.55); return [n, n, n, 255]; }
      const like = closest(s, Object.keys(COLORS));
      valErr("invalid color name", `Кольору "${raw}" немає`, like ? `Можливо, ти мав на увазі "${like}"?` : /[а-яіїєґ]/i.test(raw) ? "Назви кольорів пишемо англійською: \"red\", \"blue\", \"yellow\"." : "Перевір, чи без помилок написано назву.");
    }
    if (isSeq(v)) {
      const a = list(v).map((n) => num(n, "color"));
      if (a.length < 3 || a.length > 4) valErr("invalid color argument", "Колір — це три числа: (червоний, зелений, синій)", `Зараз чисел ${a.length}.`);
      const out = a.find((n) => n < 0 || n > 255);
      if (out !== undefined) valErr("invalid color argument", `Число ${out} не підходить для кольору`, "Кожне з трьох чисел — від 0 до 255.");
      return [a[0], a[1], a[2], a[3] ?? 255].map(Math.trunc);
    }
    typeErr("invalid color argument", `Тут має бути колір, а зараз ${show(v)}`, "Колір — це назва в лапках або три числа в дужках: \"red\" чи (255, 0, 0).");
  }

  function surfaceOf(v, full) {
    if (v instanceof api.Surface) return v;
    typeErr(`argument 1 must be pygame.Surface, not ${Sk.abstr.typeName(v)}`, `Першим у дужках ${full}() має стояти screen`, isStr(v) ? "Спершу — де малювати, а вже потім колір." : "", `Приклад: ${full}(screen, "red", …)`);
  }

  /**
   * Додає в модуль функцію. names — імена параметрів, need — скільки з них обов’язкові
   */
  function def(target, name, names, need, impl, prefix = "") {
    const full = prefix + name;
    Sk.abstr.setUpModuleMethods("pygame", target, { [name]: { $flags: { FastCall: true }, $meth: function (args, kwargs) { return call(this, full, names, need, impl, args, kwargs); } } });
  }
  function call(self, full, names, need, impl, args, kwargs) {
    const a = args.slice();
    for (let i = 0; kwargs && i < kwargs.length; i += 2) {
      const k = names.indexOf(kwargs[i]);
      if (k < 0) typeErr(`${full}() got an unexpected keyword argument '${kwargs[i]}'`, `У ${full}() немає параметра ${kwargs[i]}`, closest(kwargs[i], names) ? `Можливо, ${closest(kwargs[i], names)}?` : "");
      a[k] = kwargs[i + 1];
    }
    if (names[0] === "surface" && a[0] !== undefined) surfaceOf(a[0], full);
    for (let i = 0; i < need; i++) if (a[i] === undefined) typeErr(`${full}() missing required argument '${names[i]}' (pos ${i + 1})`, `У дужках ${full}() чогось бракує`, `Немає: ${UA[names[i]] || names[i]}.`);
    if (a.length > names.length && names.includes("points")) typeErr(`${full}() takes at most ${names.length} arguments (${a.length} given)`, "Точки складаємо у список", "Усі точки разом беремо у квадратні дужки: [(180, 200), (300, 100), (420, 200)].");
    if (a.length > names.length) typeErr(`${full}() takes at most ${names.length} arguments (${a.length} given)`, `У дужках ${full}() забагато даних`, `Може бути щонайбільше ${names.length}, а зараз ${a.length}. Перевір, чи точки й розміри стоять у своїх дужках.`);
    const r = impl.apply(self, a);
    return r === undefined ? none() : r;
  }
  const methods = (defs) => Object.fromEntries(Object.entries(defs).map(([name, [names, need, impl]]) => [name, { $flags: { FastCall: true }, $meth(args, kwargs) { return call(this, name, names, need, impl, args, kwargs); } }]));

  // =========================================================
  // КАДРИ Й ЧАС
  // =========================================================
  const suspend = (promise) => Sk.misceval.promiseToSuspension(promise.then((v) => { if (env?.dead) throw STOP; return v; }));
  const halt = (e, why) => { e.ended = why; e.dead = true; throw STOP; };
  const alive = () => { if (!env || env.dead) throw STOP; try { Sk.execStart = new Date(); } catch {} return env; };

  function screenOf() {
    const e = alive();
    if (!e.screen) pgErr("video system not initialized", e.closed ? "Вікно вже закрито, малювати ніде" : "Спершу відкрий вікно", e.closed ? "Після pygame.quit() не можна нічого показувати." : "Додай рядок: screen = pygame.display.set_mode((600, 400))");
    return e.screen;
  }

  /** Натискання зі сценарію перевірки: [кадр, що, …] */
  function feed(e) {
    for (const [at, what, a, b] of e.play) if (at === e.frame) {
      if (what === "down" || what === "up") press(e, KEYS[a] ?? KEYS[String(a).toUpperCase()], what === "down");
      else if (what === "move") mouse(e, "move", a, b);
      else if (what === "click") { mouse(e, "move", a, b); mouse(e, "down", a, b); mouse(e, "up", a, b); }
      else if (what === "press") { mouse(e, "move", a, b); mouse(e, "down", a, b); }
      else if (what === "release") mouse(e, "up", a, b);
      else if (what === "quit") e.queue.push({ type: EVENTS.QUIT });
    }
  }
  function press(e, key, down) {
    if (key === undefined || e.held.has(key) === down) return;
    down ? e.held.add(key) : e.held.delete(key);
    e.queue.push({ type: down ? EVENTS.KEYDOWN : EVENTS.KEYUP, key, mod: 0, unicode: key > 31 && key < 127 ? String.fromCharCode(key) : "" });
  }
  function mouse(e, what, x, y, button = 1) {
    const p = [Math.round(x), Math.round(y)];
    if (what === "move") { const old = e.at; e.at = p; e.queue.push({ type: EVENTS.MOUSEMOTION, pos: p, rel: [p[0] - old[0], p[1] - old[1]], buttons: e.btn.map(Number) }); return; }
    e.at = p; if (button <= 3) e.btn[button - 1] = what === "down";
    e.queue.push({ type: what === "down" ? EVENTS.MOUSEBUTTONDOWN : EVENTS.MOUSEBUTTONUP, pos: p, button });
  }

  /** Події надходять у програму лише тоді, коли вона їх забирає, — як у справжньому pygame */
  function pump(e) {
    const got = e.queue.splice(0); e.pumped = true;
    e.keys = new Set(e.held); e.mouse = e.at.slice(); e.buttons = e.btn.slice();
    return got;
  }

  function flip() {
    screenOf(); const e = env; e.flips++;
    if (e.live) {
      e.show(); const wait = e.free; e.free = true;   // без clock.tick() кадри йдуть у ритмі екрана
      return wait ? suspend(new Promise((ok) => requestAnimationFrame(() => ok(none())))) : none();
    }
    e.frames.push(e.ops); e.ops = [];
    const s = e.screen; if (!e.front || e.front.canvas.width !== s.w || e.front.canvas.height !== s.h) e.front = newCanvas(s.w, s.h).getContext("2d", { willReadFrequently: true });
    e.front.drawImage(s.canvas, 0, 0);
    if (e.keep.has(e.frame)) e.shots.set(e.frame, grab(e));
    e.frame++; e.since = 0;
    if (e.frame > e.limit) halt(e, "limit");
    if (e.pilot) steer(e);
    feed(e);
    return none();
  }
  /**
   * Автопілот для перевірки ігор: веде героя до картинки to або від картинки from.
   * Так гра «грає» сама, хоч би де випадково з’явилось яблуко.
   */
  function steer(e) {
    const ops = e.frames[e.frames.length - 1], find = (src) => ops.filter((o) => o.src === src), h = find(e.pilot.hero)[0]; if (!h) return;
    const mid = (o) => o.x + o.w / 2, at = mid(h); let go = 0;
    if (e.pilot.to) { const t = find(e.pilot.to).sort((a, b) => b.y - a.y)[0]; if (t && Math.abs(mid(t) - at) > 12) go = Math.sign(mid(t) - at); }
    else {
      const near = find(e.pilot.from).filter((o) => o.y + o.h > h.y - 170 && o.y < h.y + h.h && Math.abs(mid(o) - at) < (o.w + h.w) / 2 + 12).sort((a, b) => b.y - a.y)[0];
      if (near) go = at < 90 ? 1 : at > e.screen.w - 90 ? -1 : mid(near) > at ? -1 : 1;
    }
    for (const [name, on] of [["LEFT", go < 0], ["RIGHT", go > 0]]) if (e.held.has(KEYS[name]) !== on) { press(e, KEYS[name], on); e.log.push([e.frame, on ? "down" : "up", name.toLowerCase()]); }
  }

  /** Те, що видно у вікні: останній показаний кадр */
  const grab = (e) => e.front?.getImageData(0, 0, e.front.canvas.width, e.front.canvas.height) || null;

  // =========================================================
  // КЛАСИ PYGAME
  // =========================================================
  function build() {
    if (api) return api;
    api = {};
    const native = (name, o) => Sk.abstr.buildNativeClass(name, o);
    api.error = Sk.builtin.RuntimeError;

    // ---------- Color ----------
    const channel = (i) => ({ $get() { return int(this.c[i]); }, $set(v) { this.c[i] = Math.max(0, Math.min(255, num(v))); } });
    api.Color = native("pygame.color.Color", {
      constructor: function Color(c) { this.c = c; },
      slots: {
        tp$new(args) { const c = args.length > 1 ? colorOf(new Sk.builtin.tuple(args)) : colorOf(args[0]); return new api.Color(c.slice()); },
        $r() { return str(`Color(${this.c.join(", ")})`); }, tp$as_sequence_or_mapping: true, sq$length() { return 4; },
        mp$subscript(i) { return int(this.c[read(i)]); }, tp$iter() { return new Sk.builtin.tuple(this.c.map(int)).tp$iter(); }
      },
      getsets: { r: channel(0), g: channel(1), b: channel(2), a: channel(3) }
    });

    // ---------- Rect ----------
    const G = {
      x: [(r) => r.x, (r, v) => { r.x = v; }], y: [(r) => r.y, (r, v) => { r.y = v; }], width: [(r) => r.w, (r, v) => { r.w = v; }], height: [(r) => r.h, (r, v) => { r.h = v; }],
      right: [(r) => r.x + r.w, (r, v) => { r.x = v - r.w; }], bottom: [(r) => r.y + r.h, (r, v) => { r.y = v - r.h; }],
      centerx: [(r) => r.x + (r.w >> 1), (r, v) => { r.x = v - (r.w >> 1); }], centery: [(r) => r.y + (r.h >> 1), (r, v) => { r.y = v - (r.h >> 1); }]
    };
    Object.assign(G, { left: G.x, top: G.y, w: G.width, h: G.height });
    const P = { topleft: ["left", "top"], topright: ["right", "top"], bottomleft: ["left", "bottom"], bottomright: ["right", "bottom"], midtop: ["centerx", "top"], midbottom: ["centerx", "bottom"], midleft: ["left", "centery"], midright: ["right", "centery"], center: ["centerx", "centery"], size: ["width", "height"] };
    const setRect = (r, name, v) => { if (G[name]) G[name][1](r, Math.trunc(num(v, name))); else { const p = point(v, name); P[name].forEach((k, i) => G[k][1](r, Math.trunc(p[i]))); } };
    const getsets = {};
    Object.keys(G).forEach((k) => { getsets[k] = { $get() { return int(G[k][0](this)); }, $set(v) { setRect(this, k, v); } }; });
    Object.keys(P).forEach((k) => { getsets[k] = { $get() { return pair(...P[k].map((n) => G[n][0](this))); }, $set(v) { setRect(this, k, v); } }; });
    const R = (a) => new api.Rect(...a.map(Math.trunc)), two = (a, b) => isNum(a) ? [num(a), num(b)] : point(a);
    const hits = (a, b) => a.w && a.h && b.w && b.h && Math.min(a.x, a.x + a.w) < Math.max(b.x, b.x + b.w) && Math.min(b.x, b.x + b.w) < Math.max(a.x, a.x + a.w) && Math.min(a.y, a.y + a.h) < Math.max(b.y, b.y + b.h) && Math.min(b.y, b.y + b.h) < Math.max(a.y, a.y + a.h);
    const clamp = (a, b) => [a.w >= b.w ? b.x + (b.w >> 1) - (a.w >> 1) : Math.min(Math.max(a.x, b.x), b.x + b.w - a.w), a.h >= b.h ? b.y + (b.h >> 1) - (a.h >> 1) : Math.min(Math.max(a.y, b.y), b.y + b.h - a.h)];
    const other = (v) => v instanceof api.Rect ? v : R(rectOf(v));
    api.Rect = native("pygame.rect.Rect", {
      constructor: function Rect(x, y, w, h) { this.x = x || 0; this.y = y || 0; this.w = w || 0; this.h = h || 0; },
      slots: {
        tp$new(args) {
          if (args.length === 3) typeErr("Argument must be rect style object", "Прямокутнику треба чотири числа: x, y, ширина, висота", "Зараз їх три.");
          const a = args.length === 1 ? rectOf(args[0]) : args.length === 2 ? [...point(args[0]), ...point(args[1])] : rectOf(new Sk.builtin.tuple(args)), r = new this.constructor();
          [r.x, r.y, r.w, r.h] = a.map(Math.trunc); return r;
        },
        $r() { return str(`Rect(${this.x}, ${this.y}, ${this.w}, ${this.h})`); },
        tp$richcompare(o, op) { if (!(o instanceof api.Rect) || !/^(Eq|NotEq|==|!=)$/.test(op)) return Sk.builtin.NotImplemented.NotImplemented$; const same = this.x === o.x && this.y === o.y && this.w === o.w && this.h === o.h; return /^(Eq|==)$/.test(op) ? same : !same; },
        tp$as_sequence_or_mapping: true, sq$length() { return 4; }, mp$subscript(i) { return int([this.x, this.y, this.w, this.h].at(read(i))); },
        tp$iter() { return new Sk.builtin.tuple([this.x, this.y, this.w, this.h].map(int)).tp$iter(); }
      },
      getsets,
      methods: methods({
        copy: [[], 0, function () { return R([this.x, this.y, this.w, this.h]); }],
        move: [["x", "y"], 1, function (a, b) { const [x, y] = two(a, b); return R([this.x + Math.trunc(x), this.y + Math.trunc(y), this.w, this.h]); }],
        move_ip: [["x", "y"], 1, function (a, b) { const [x, y] = two(a, b); this.x += Math.trunc(x); this.y += Math.trunc(y); }],
        inflate: [["x", "y"], 1, function (a, b) { const [x, y] = two(a, b).map(Math.trunc); return R([this.x - (x >> 1), this.y - (y >> 1), this.w + x, this.h + y]); }],
        inflate_ip: [["x", "y"], 1, function (a, b) { const [x, y] = two(a, b).map(Math.trunc); this.x -= x >> 1; this.y -= y >> 1; this.w += x; this.h += y; }],
        clamp: [["other"], 1, function (o) { return R([...clamp(this, other(o)), this.w, this.h]); }],
        clamp_ip: [["other"], 1, function (o) { [this.x, this.y] = clamp(this, other(o)); }],
        union: [["other"], 1, function (o) { const b = other(o), x = Math.min(this.x, b.x), y = Math.min(this.y, b.y); return R([x, y, Math.max(this.x + this.w, b.x + b.w) - x, Math.max(this.y + this.h, b.y + b.h) - y]); }],
        contains: [["other"], 1, function (o) { const b = other(o); return bool(b.x >= this.x && b.y >= this.y && b.x + b.w <= this.x + this.w && b.y + b.h <= this.y + this.h && this.x + this.w > b.x && this.y + this.h > b.y); }],
        collidepoint: [["x", "y"], 1, function (a, b) { const [x, y] = two(a, b); return bool(x >= this.x && x < this.x + this.w && y >= this.y && y < this.y + this.h); }],
        colliderect: [["other"], 1, function (o) { return bool(hits(this, other(o))); }],
        collidelist: [["other"], 1, function (o) { return int(list(o).findIndex((r) => hits(this, other(r)))); }],
        collidelistall: [["other"], 1, function (o) { return new Sk.builtin.list(list(o).map((r, i) => hits(this, other(r)) ? int(i) : null).filter(Boolean)); }]
      })
    });

    // ---------- Surface ----------
    api.Surface = native("pygame.surface.Surface", {
      constructor: function Surface(w, h, clear, k = 2) {
        this.w = Math.trunc(w); this.h = Math.trunc(h); this.alpha = 1; this.k = k;
        this.canvas = newCanvas(this.w * k, this.h * k); this.ctx = this.canvas.getContext("2d", { willReadFrequently: !env.live }); this.ctx.scale(k, k);
        if (!clear) paint(this.ctx, { k: "fill", c: [0, 0, 0, 255], r: [0, 0, this.w, this.h] });
      },
      slots: {
        tp$new(args, kwargs) { const flags = isNum(args[1]) ? read(args[1]) : kwargs ? read(kwargs[1]) : 0; return new api.Surface(...point(args[0], "size"), !!(flags & FLAGS.SRCALPHA)); },
        $r() { return str(`<Surface(${this.w}x${this.h}x32)>`); }
      },
      methods: Object.assign({
        // get_rect(center=…) приймає будь-які імена, тож описано окремо
        get_rect: { $flags: { FastCall: true }, $meth(args, kwargs) {
          const r = R([0, 0, this.w, this.h]);
          for (let i = 0; kwargs && i < kwargs.length; i += 2) { if (!G[kwargs[i]] && !P[kwargs[i]]) typeErr(`get_rect() got an unexpected keyword argument '${kwargs[i]}'`, `У прямокутника немає «${kwargs[i]}»`, "Є, наприклад: center, topleft, midtop, x, y."); setRect(r, kwargs[i], kwargs[i + 1]); }
          return r;
        } }
      }, methods({
        fill: [["color", "rect", "special_flags"], 1, function (c, r) { const a = isNone(r) ? [0, 0, this.w, this.h] : rectOf(r); add(this, { k: "fill", c: colorOf(c), r: a, all: isNone(r) }); return R(a); }],
        blit: [["source", "dest", "area", "special_flags"], 2, function (s, d) {
          if (!(s instanceof api.Surface)) typeErr("argument 1 must be pygame.surface.Surface, not " + Sk.abstr.typeName(s), "blit() ставить на екран картинку, а це не картинка", isStr(s) ? "Спершу зроби з тексту картинку: font.render(…)." : `Зараз тут ${show(s)}.`);
          const [x, y] = point(d, "dest"); add(this, { k: "blit", img: still(s), x: Math.trunc(x), y: Math.trunc(y), w: s.w, h: s.h, a: s.alpha, text: s.text, src: s.src, c: s.color }); return R([x, y, s.w, s.h]);
        }],
        get_width: [[], 0, function () { return int(this.w); }], get_height: [[], 0, function () { return int(this.h); }], get_size: [[], 0, function () { return pair(this.w, this.h); }],
        convert: [["x"], 0, function () { return this; }], convert_alpha: [["x"], 0, function () { return this; }], set_colorkey: [["color", "x"], 0, () => {}],
        copy: [[], 0, function () { const s = new api.Surface(this.w, this.h, true); s.ctx.drawImage(this.canvas, 0, 0, this.w, this.h); return Object.assign(s, { alpha: this.alpha, text: this.text, src: this.src, color: this.color }); }],
        set_alpha: [["value", "flags"], 0, function (v) { this.alpha = isNone(v) ? 1 : Math.max(0, Math.min(255, num(v))) / 255; }],
        get_at: [["x"], 1, function (p) { const [x, y] = point(p), d = this.ctx.getImageData(Math.trunc(x) * this.k, Math.trunc(y) * this.k, 1, 1).data; return new api.Color([...d]); }],
        set_at: [["x", "color"], 2, function (p, c) { add(this, { k: "rect", c: colorOf(c), r: [...point(p).map(Math.trunc), 1, 1], t: 0 }); }]
      }))
    });
    // ---------- події, клавіші, час, шрифт ----------
    const evName = (t) => ({ 256: "Quit", 768: "KeyDown", 769: "KeyUp", 1024: "MouseMotion", 1025: "MouseButtonDown", 1026: "MouseButtonUp", 1027: "MouseWheel" }[t] || "UserEvent");
    api.Event = native("pygame.event.Event", {
      constructor: function Event(d) { this.d = d; },
      slots: {
        tp$new(args, kwargs) { const d = { type: read(args[0]) }; for (let i = 0; kwargs && i < kwargs.length; i += 2) d[kwargs[i]] = Sk.ffi.remapToJs(kwargs[i + 1]); return new api.Event(d); },
        $r() { return str(`<Event(${this.d.type}-${evName(this.d.type)} ${show(Sk.ffi.remapToPy(this.d))})>`); },
        tp$getattr(name, can) {
          const k = Sk.ffi.remapToJs(name);
          if (Object.hasOwn(this.d, k)) { const v = this.d[k]; return Array.isArray(v) ? new Sk.builtin.tuple(v.map(int)) : typeof v === "number" ? int(v) : Sk.ffi.remapToPy(v); }
          if (/^(key|button|pos|rel|unicode)$/.test(k)) oops(Sk.builtin.AttributeError, `'pygame.event.Event' object has no attribute '${k}'`, `У цієї події немає event.${k}`, k === "key" ? "Клавіша є лише в подій KEYDOWN і KEYUP. Спершу перевір тип: if event.type == pygame.KEYDOWN:" : "Кнопка й місце є лише в подій мишки. Спершу перевір event.type.");
          return Sk.generic.getAttr.call(this, name, can);
        }
      }
    });
    api.Keys = native("pygame.key.ScancodeWrapper", {
      constructor: function Keys(set) { this.set = set; },
      slots: { tp$as_sequence_or_mapping: true, sq$length() { return 512; }, mp$subscript(i) { return bool(this.set.has(read(i))); }, $r() { return str("<ключі клавіатури>"); } }
    });
    const tick = [["framerate"], 0, function (f) {
      const e = alive(), fps = isNone(f) ? 0 : num(f), step = fps > 0 ? 1000 / fps : 0; e.ticks++; e.free = false;
      const done = () => { const t = now(); this.dt = t - this.last; this.last = t; this.avg = this.avg ? this.avg * .9 + this.dt * .1 : this.dt; return int(Math.round(this.dt)); };
      if (!e.live) { e.time += step || 1; if (e.ticks > e.limit * 4 + 50) halt(e, "limit"); return done(); }
      // На екрані 75 чи 144 Гц кадри в середньому йдуть рівно стільки разів на секунду, скільки просить програма
      this.next = Math.max(this.next + step, performance.now() - 60);
      return suspend(new Promise((ok) => { const go = () => { if (e.dead || performance.now() >= this.next - 1) ok(e.dead ? none() : done()); else requestAnimationFrame(go); }; requestAnimationFrame(go); }));
    }];
    api.Clock = native("pygame.time.Clock", {
      constructor: function Clock() { this.last = now(); this.next = 0; this.dt = 0; this.avg = 0; },
      slots: { tp$new() { alive(); return new api.Clock(); }, $r() { return str("<Clock>"); } },
      methods: methods({
        tick, tick_busy_loop: tick,
        get_fps: [[], 0, function () { return flt(this.avg ? 1000 / this.avg : 0); }], get_time: [[], 0, function () { return int(Math.round(this.dt)); }]
      })
    });
    const measure = newCanvas(1, 1).getContext("2d");
    api.Font = native("pygame.font.Font", {
      constructor: function Font(css, size, plain) { this.css = css; this.size = size; this.plain = plain; },
      slots: { tp$new(args) { return font(isNone(args[0]) ? null : show(args[0]), args[1] === undefined ? 12 : num(args[1], "size"), {}); }, $r() { return str("<pygame.font.Font object>"); } },
      methods: methods({
        render: [["text", "antialias", "color", "background"], 3, function (t, _a, c, bg) {
          if (!isStr(t)) typeErr("text must be a unicode or bytes", `render() малює лише текст, а тут ${show(t)}`, isNum(t) ? "Перетвори число на текст: str(…)." : "");
          const text = Sk.ffi.remapToJs(t), [w, h, base] = sizeOf(this, text), s = new api.Surface(Math.max(w, 1), h, true);
          if (!isNone(bg)) paint(s.ctx, { k: "fill", c: colorOf(bg), r: [0, 0, s.w, s.h] });
          s.color = colorOf(c); s.text = text; s.ctx.font = this.css; s.ctx.textBaseline = "alphabetic"; s.ctx.fillStyle = css(s.color); s.ctx.fillText(text, 0, base); s.fixed = true; return s;
        }],
        size: [["text"], 1, function (t) { const [w, h] = sizeOf(this, Sk.ffi.remapToJs(t)); return pair(w, h); }],
        get_height: [[], 0, function () { return int(sizeOf(this, "A")[1]); }], get_linesize: [[], 0, function () { return int(sizeOf(this, "A")[1] + 2); }],
        set_bold: [["x"], 1, () => {}], set_italic: [["x"], 1, () => {}], set_underline: [["x"], 1, () => {}]
      })
    });
    /** Ширина, висота й лінія, на якій стоять літери. У Font(None, 36) літери менші за 36 — так і в pygame */
    function sizeOf(f, text) { measure.font = f.css; return [Math.ceil(measure.measureText(text).width), Math.round(f.size * (f.plain ? .7 : 1.13)), f.size * (f.plain ? .56 : .9)]; }
    function font(name, size, { bold, italic }) {
      const plain = !name, px = plain ? size * .6875 : size, fam = String(name || "").replace(/['"]/g, "");
      return new api.Font(`${italic ? "italic " : ""}${bold || plain ? "700" : "400"} ${px}px ${fam ? `"${fam}", ` : ""}Arial, "Liberation Sans", Helvetica, sans-serif`, size, plain);
    }

    // =========================================================
    // МОДУЛІ
    // =========================================================
    const mod = (name, fill) => { const m = new Sk.builtin.module(), d = { __name__: str("pygame." + name) }; m.$d = d; m.init$dict?.(str("pygame." + name), none()); Object.assign(m.$d, d); fill(m.$d, `pygame.${name}.`); return m; };
    const top = api.top = { __name__: str("pygame"), Rect: api.Rect, Surface: api.Surface, Color: api.Color, error: api.error };
    api.consts = {};
    Object.entries(KEYS).forEach(([k, v]) => { api.consts["K_" + k] = int(v); });
    Object.entries({ ...EVENTS, ...FLAGS }).forEach(([k, v]) => { api.consts[k] = int(v); });
    Object.assign(top, api.consts);

    def(top, "init", [], 0, () => { alive(); return pair(5, 0); }, "pygame.");
    def(top, "quit", [], 0, () => { const e = alive(); e.screen = null; e.closed = true; e.onClose?.(); }, "pygame.");
    def(top, "get_init", [], 0, () => bool(true), "pygame.");

    top.display = mod("display", (d, p) => {
      def(d, "set_mode", ["size", "flags", "depth", "display", "vsync"], 0, (size) => {
        const e = alive(); let w = 600, h = 400;
        if (!isNone(size)) {
          if (isNum(size)) typeErr("size must be two numbers", "Розмір вікна — два числа у власних дужках", "Подвійні дужки тут не випадкові.", "Приклад: pygame.display.set_mode((600, 400))");
          [w, h] = point(size, "size");
        }
        if (w < 1 || h < 1 || w > 2400 || h > 2400) valErr("invalid size", "Вікно такого розміру не відкрити", "Спробуй (600, 400).");
        e.closed = false; e.screen = new api.Surface(w, h, false, e.live ? sharp() : 1); e.screen.isScreen = true; e.opened = e.screen; e.onOpen?.(e.screen); return e.screen;
      }, p);
      def(d, "flip", [], 0, flip, p); def(d, "update", ["rect"], 0, flip, p);
      def(d, "set_caption", ["caption", "icon"], 1, (t) => { const e = alive(); e.caption = isStr(t) ? Sk.ffi.remapToJs(t) : show(t); e.onCaption?.(e.caption); }, p);
      def(d, "get_caption", [], 0, () => new Sk.builtin.tuple([str(env.caption), str(env.caption)]), p);
      def(d, "get_surface", [], 0, () => env.screen || none(), p); def(d, "set_icon", ["surface"], 1, () => {}, p); def(d, "init", [], 0, () => {}, p); def(d, "quit", [], 0, () => {}, p); def(d, "toggle_fullscreen", [], 0, () => {}, p);
    });

    top.draw = mod("draw", (d, p) => {
      const width = (v) => isNone(v) ? 0 : Math.trunc(num(v, "width")), out = (s, op) => { if (op.t >= 0) add(s, op); const b = box(op); return R(b); };
      const corner = ["draw_top_right", "draw_top_left", "draw_bottom_left", "draw_bottom_right"];
      def(d, "circle", ["surface", "color", "center", "radius", "width", ...corner], 4, (s, c, at, r, w, ...q) => {
        surfaceOf(s, p + "circle"); const col = colorOf(c);
        if (isNum(at) && isNum(r)) typeErr("center argument must be a pair of numbers", "Центр кола — це два числа у власних дужках", "", isNum(w) ? `Напиши так: (${show(at)}, ${show(r)}), ${show(w)}` : "Приклад: (300, 200), а далі через кому радіус.");
        const [x, y] = point(at, "center"), op = { k: "circle", c: col, x: Math.trunc(x), y: Math.trunc(y), d: Math.trunc(num(r, "radius")), t: width(w) }, on = q.map((v) => !isNone(v) && Sk.misceval.isTrue(v));
        if (on.some(Boolean)) op.q = corner.map((_, i) => !!on[i]);
        if (op.d < 1) return R([op.x, op.y, 0, 0]);
        if (op.t >= op.d) op.t = 0;
        return out(s, op);
      }, p);
      def(d, "rect", ["surface", "color", "rect", "width", "border_radius", "border_top_left_radius", "border_top_right_radius", "border_bottom_left_radius", "border_bottom_right_radius"], 3, (s, c, r, w, rad, ...each) => {
        surfaceOf(s, p + "rect"); const col = colorOf(c);
        if (isNum(r) && isNum(w) && isNum(rad)) typeErr("rect argument is invalid", "Прямокутник — це чотири числа у власних дужках", "", isNum(each[0]) ? `Напиши так: (${show(r)}, ${show(w)}, ${show(rad)}, ${show(each[0])})` : "Приклад: (0, 300, 600, 100) — x, y, ширина, висота.");
        const op = { k: "rect", c: col, r: rectOf(r).map(Math.trunc), t: width(w) }, base = isNone(rad) ? -1 : num(rad), radii = [0, 1, 2, 3].map((i) => isNone(each[i]) || num(each[i]) < 0 ? Math.max(base, 0) : num(each[i]));
        if (op.r[2] < 0) { op.r[0] += op.r[2]; op.r[2] *= -1; } if (op.r[3] < 0) { op.r[1] += op.r[3]; op.r[3] *= -1; }
        if (radii.some(Boolean)) op.rad = radii;
        return out(s, op);
      }, p);
      def(d, "ellipse", ["surface", "color", "rect", "width"], 3, (s, c, r, w) => { surfaceOf(s, p + "ellipse"); return out(s, { k: "ellipse", c: colorOf(c), r: rectOf(r).map(Math.trunc), t: width(w) }); }, p);
      def(d, "arc", ["surface", "color", "rect", "start_angle", "stop_angle", "width"], 5, (s, c, r, a, b, w) => { surfaceOf(s, p + "arc"); return out(s, { k: "arc", c: colorOf(c), r: rectOf(r).map(Math.trunc), arc: [num(a), num(b)], t: isNone(w) ? 1 : width(w) }); }, p);
      const line = (name) => def(d, name, ["surface", "color", "start_pos", "end_pos", "width"], 4, (s, c, a, b, w) => {
        surfaceOf(s, p + name); const col = colorOf(c);
        if (isNum(a)) typeErr("start_pos argument must be a pair of numbers", "Початок і кінець лінії — дві точки, кожна у своїх дужках", "", "Приклад: (0, 200), (600, 200)");
        return out(s, { k: "line", c: col, p: [point(a, "start_pos"), point(b, "end_pos")], t: isNone(w) ? 1 : width(w) });
      }, p);
      line("line"); line("aaline");
      const pts = (v, min) => { if (!isSeq(v)) typeErr("points argument must be a sequence of number pairs", "Точки пишемо списком у квадратних дужках", "", "Приклад: [(100, 200), (200, 100), (300, 200)]"); const a = list(v).map((q) => point(q, "points")); if (a.length < min) valErr("points argument must contain more than 2 points", `Точок замало: треба щонайменше ${min}`); return a; };
      def(d, "polygon", ["surface", "color", "points", "width"], 3, (s, c, v, w) => { surfaceOf(s, p + "polygon"); return out(s, { k: "polygon", c: colorOf(c), p: pts(v, 3), t: width(w) }); }, p);
      const lines = (name) => def(d, name, ["surface", "color", "closed", "points", "width"], 4, (s, c, shut, v, w) => { surfaceOf(s, p + name); return out(s, { k: Sk.misceval.isTrue(shut) ? "polygon" : "line", c: colorOf(c), p: pts(v, 2), t: isNone(w) ? 1 : width(w) }); }, p);
      lines("lines"); lines("aalines");
    });

    top.event = mod("event", (d, p) => {
      d.Event = api.Event;
      const ev = (x) => new api.Event(x);
      def(d, "get", ["eventtype", "pump", "exclude"], 0, (only) => { const e = alive(), got = pump(e), ok = isNone(only) ? null : (isSeq(only) ? list(only) : [only]).map(read); return new Sk.builtin.list(got.filter((x) => !ok || ok.includes(x.type)).map(ev)); }, p);
      def(d, "pump", [], 0, () => { const e = alive(), got = pump(e); e.queue.unshift(...got); }, p);
      def(d, "poll", [], 0, () => { const e = alive(); const x = e.queue.shift(); const rest = pump(e); e.queue.unshift(...rest); return ev(x || { type: 0 }); }, p);
      def(d, "wait", ["timeout"], 0, () => {
        const e = alive(); const take = () => { const x = e.queue.shift(), rest = pump(e); e.queue.unshift(...rest); return ev(x); };
        if (e.queue.length) return take();
        if (!e.live) halt(e, "limit");
        return suspend(new Promise((ok) => { const go = () => { if (e.dead) ok(none()); else if (e.queue.length) ok(take()); else requestAnimationFrame(go); }; go(); }));
      }, p);
      def(d, "post", ["event"], 1, (x) => { alive().queue.push(x.d); return bool(true); }, p); def(d, "clear", ["x"], 0, () => { pump(alive()); }, p); def(d, "set_allowed", ["x"], 1, () => {}, p); def(d, "set_blocked", ["x"], 1, () => {}, p);
    });

    top.key = mod("key", (d, p) => {
      def(d, "get_pressed", [], 0, () => new api.Keys(alive().keys), p);
      def(d, "name", ["key"], 1, (k) => { const n = read(k), f = Object.entries(KEYS).find(([, v]) => v === n); return str(f ? f[0].toLowerCase() : ""); }, p);
      def(d, "set_repeat", ["x", "y"], 0, () => {}, p); def(d, "get_mods", [], 0, () => int([...alive().keys].reduce((m, k) => m | (k === KEYS.LSHIFT || k === KEYS.RSHIFT ? 1 : k === KEYS.LCTRL || k === KEYS.RCTRL ? 64 : 0), 0)), p);
    });
    top.mouse = mod("mouse", (d, p) => {
      def(d, "get_pos", [], 0, () => pair(...alive().mouse), p); def(d, "get_pressed", ["num_buttons"], 0, () => new Sk.builtin.tuple(alive().buttons.map(bool)), p);
      def(d, "set_visible", ["x"], 1, (v) => { const e = alive(); e.onCursor?.(Sk.misceval.isTrue(v)); return bool(true); }, p); def(d, "set_pos", ["x", "y"], 1, () => {}, p); def(d, "get_focused", [], 0, () => bool(true), p);
    });
    top.time = mod("time", (d, p) => {
      d.Clock = api.Clock;
      def(d, "get_ticks", [], 0, () => int(now()), p);
      const wait = (name) => def(d, name, ["milliseconds"], 1, (ms) => {
        const e = alive(), t = Math.max(0, num(ms)); if (!e.live) { e.time += t; return int(t); }
        return suspend(new Promise((ok) => { const end = performance.now() + t, go = () => e.dead || performance.now() >= end ? ok(int(t)) : setTimeout(go, Math.min(60, end - performance.now())); go(); }));
      }, p);
      wait("wait"); wait("delay"); def(d, "set_timer", ["event", "millis", "loops"], 2, (x, ms) => { const e = alive(), type = isNum(x) ? read(x) : x.d.type, t = num(ms); clearInterval(e.timers[type]); if (t > 0 && e.live) e.timers[type] = setInterval(() => e.queue.push({ type }), t); }, p);
    });
    top.font = mod("font", (d, p) => {
      d.Font = api.Font; def(d, "init", [], 0, () => {}, p); def(d, "quit", [], 0, () => {}, p); def(d, "get_init", [], 0, () => bool(true), p); def(d, "get_default_font", [], 0, () => str("freesansbold.ttf"), p);
      def(d, "SysFont", ["name", "size", "bold", "italic"], 2, (n, s, b, i) => font(isNone(n) ? null : Sk.ffi.remapToJs(n), num(s, "size"), { bold: !isNone(b) && Sk.misceval.isTrue(b), italic: !isNone(i) && Sk.misceval.isTrue(i) }), p);
      def(d, "get_fonts", [], 0, () => new Sk.builtin.list([str("arial")]), p);
    });

    const pictures = new Map();
    top.image = mod("image", (d, p) => {
      def(d, "load", ["filename", "x"], 1, (f) => {
        alive(); const file = Sk.ffi.remapToJs(f), name = String(file).split(/[\\/]/).pop().replace(/\.(png|jpg|gif)$/i, "");
        if (!SPRITES.includes(name) || !/\.png$/i.test(file)) oops(Sk.builtin.FileNotFoundError || Sk.builtin.IOError, `No file '${file}' found in working directory`, `Картинки "${file}" тут немає`, closest(name, SPRITES) ? `Можливо, "${closest(name, SPRITES)}.png"?` : `Є такі: ${SPRITES.map((s) => s + ".png").join(", ")}.`);
        if (!pictures.has(name)) pictures.set(name, new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => { pictures.delete(name); no(new Error("Не завантажилась картинка " + file)); }; i.src = `${api.base}${name}-2x.png`; }));
        // файл -2x: на екрані чіткіше, а розмір для програми той самий, що й у звичайної картинки
        return suspend(pictures.get(name).then((i) => { const s = new api.Surface(i.naturalWidth / 2, i.naturalHeight / 2, true); s.ctx.drawImage(i, 0, 0, s.w, s.h); s.src = name; s.fixed = true; return s; }));
      }, p);
    });
    api.base = "img/pygame/";
    top.transform = mod("transform", (d, p) => {
      const like = (s, w, h, draw) => { const n = new api.Surface(w, h, true); draw(n.ctx); return Object.assign(n, { fixed: true, alpha: s.alpha, text: s.text, src: s.src, color: s.color }); };
      const resize = (name) => def(d, name, ["surface", "size", "x"], 2, (s, z) => { surfaceOf(s, p + name); const [w, h] = point(z, "size"); return like(s, w, h, (c) => c.drawImage(s.canvas, 0, 0, Math.trunc(w), Math.trunc(h))); }, p);
      resize("scale"); resize("smoothscale");
      def(d, "scale_by", ["surface", "factor", "x"], 2, (s, k) => { const [a, b] = isNum(k) ? [num(k), num(k)] : point(k); return like(s, s.w * a, s.h * b, (c) => c.drawImage(s.canvas, 0, 0, s.w * a, s.h * b)); }, p);
      def(d, "flip", ["surface", "x", "y"], 3, (s, a, b) => { const x = Sk.misceval.isTrue(a), y = Sk.misceval.isTrue(b); return like(surfaceOf(s, p + "flip"), s.w, s.h, (c) => { c.translate(x ? s.w : 0, y ? s.h : 0); c.scale(x ? -1 : 1, y ? -1 : 1); c.drawImage(s.canvas, 0, 0, s.w, s.h); }); }, p);
      const turn = (s, deg, k) => { const a = -deg * Math.PI / 180, w = s.w * k, h = s.h * k, W = Math.abs(w * Math.cos(a)) + Math.abs(h * Math.sin(a)), H = Math.abs(w * Math.sin(a)) + Math.abs(h * Math.cos(a)); return like(s, Math.round(W), Math.round(H), (c) => { c.translate(Math.round(W) / 2, Math.round(H) / 2); c.rotate(a); c.drawImage(s.canvas, -w / 2, -h / 2, w, h); }); };
      def(d, "rotate", ["surface", "angle"], 2, (s, a) => turn(surfaceOf(s, p + "rotate"), num(a, "angle"), 1), p); def(d, "rotozoom", ["surface", "angle", "scale"], 3, (s, a, k) => turn(surfaceOf(s, p + "rotozoom"), num(a), num(k)), p);
    });
    top.mixer = mod("mixer", (d, p) => {
      api.Sound = native("pygame.mixer.Sound", {
        constructor: function Sound(name) { this.name = name; this.volume = 1; },
        slots: { tp$new(args) { const f = Sk.ffi.remapToJs(args[0]), name = String(f).replace(/\.(wav|ogg|mp3)$/i, ""); if (!SOUNDS.includes(name) || !/\.wav$/i.test(f)) oops(Sk.builtin.FileNotFoundError || Sk.builtin.IOError, `No file '${f}' found in working directory`, `Звуку "${f}" тут немає`, `Є такі: ${SOUNDS.map((s) => s + ".wav").join(", ")}.`); return new api.Sound(name); }, $r() { return str("<pygame.mixer.Sound object>"); } },
        methods: methods({ play: [["loops"], 0, function () { const e = alive(); e.sounds.push([e.frame, this.name]); e.onSound?.(this.name, this.volume); }], stop: [[], 0, () => {}], set_volume: [["x"], 1, function (v) { this.volume = Math.max(0, Math.min(1, num(v))); }], get_volume: [[], 0, function () { return flt(this.volume); }] })
      });
      d.Sound = api.Sound; ["init", "pre_init", "quit"].forEach((n) => def(d, n, ["x", "y", "z", "q"], 0, () => {}, p)); def(d, "get_init", [], 0, () => bool(true), p);
    });
    return api;
  }

  const now = () => env.live ? performance.now() - env.t0 : env.time;

  /** Картинка, яку вже поставили на екран, далі не має змінюватись разом із джерелом */
  const still = (s) => {
    if (env.live || s.fixed) return s.canvas;
    if (s.dirty !== false) { s.dirty = false; s.snap = newCanvas(s.canvas.width, s.canvas.height); s.snap.getContext("2d").drawImage(s.canvas, 0, 0); }
    return s.snap;
  };

  /** Малюємо фігуру на поверхні. Усе, що потрапило на екран, ще й записуємо */
  function add(s, op) {
    alive(); paint(s.ctx, op); s.dirty = true; s.fixed = false;
    if (!s.isScreen) return;
    if (op.k === "rect" && !op.t && op.c[3] === 255 && op.r[0] <= 0 && op.r[1] <= 0 && op.r[0] + op.r[2] >= s.w && op.r[1] + op.r[3] >= s.h) op.all = true; // прямокутник на все вікно — теж заливка
    env.drawn++; if (env.live) return;
    env.ops.push(op); if (++env.since > 20000) halt(env, "noflip"); // малює без кінця, але нічого не показує
  }

  // =========================================================
  // ЗАПУСК
  // =========================================================
  function register() {
    build();
    const files = Sk.builtinFiles.files;
    files["src/lib/pygame/__init__.js"] = "var $builtinmodule = function () { return window.App.pg.pyModule(); };";
    files["src/lib/pygame/locals.js"] = "var $builtinmodule = function () { return window.App.pg.pyLocals(); };";
  }
  const forget = (name) => { try { Sk.sysmodules.mp$del_subscript(new Sk.builtin.str(name)); } catch {} };

  /** Запускає код у готовому середовищі env і чекає кінця */
  async function start(e, code, limitMs, lead = "") {
    register(); env = e;
    ["random", "pygame", "pygame.locals"].forEach(forget);
    let out = "";
    Sk.configure({
      output: (t) => { out += t; e.onPrint?.(t); }, __future__: Sk.python3, execLimit: limitMs, yieldLimit: 100, inputfunTakesPrompt: true, inputfun: () => Promise.resolve(""),
      read: (f) => { if (Sk.builtinFiles.files[f] === undefined) throw "File not found: '" + f + "'"; return Sk.builtinFiles.files[f]; }
    });
    let err = null;
    try { await Sk.misceval.asyncToPromise(() => Sk.importMainWithBody("<stdin>", false, lead + code, true)); }
    catch (x) { err = x; }
    e.dead = true; Object.values(e.timers).forEach(clearInterval);
    const text = String(err?.toString?.() ?? err ?? ""), quiet = !err || err === STOP || err?.nativeError === STOP || /SystemExit/.test(text) || (e.ended === "limit" && !err?.$uk && !/Error/.test(text.replace(/ExternalError/g, "")));
    const line = err?.traceback?.[0]?.lineno ?? null;
    if (env === e) env = null;
    const uk = quiet ? null : err?.$uk || explain(text, code, line);
    return { ok: quiet, error: quiet ? "" : text, errorLine: quiet ? null : uk?.line || line, uk, hang: /TimeLimit/.test(text), stdout: out.replace(/\s+$/, "") };
  }

  // Справжні команди pygame, яких у браузері немає: не кажемо «такої команди не буває»
  const ON_PC = {
    pygame: "sprite math mask joystick freetype surfarray sndarray gfxdraw camera midi scrap cursors Vector2 Vector3 FRect PixelArray Mask Window version sysfont",
    "pygame.draw": "aacircle flood_fill", "pygame.display": "Info get_window_size get_desktop_sizes set_window_position list_modes is_fullscreen iconify message_box",
    "pygame.event": "custom_type event_name peek get_blocked", "pygame.key": "get_just_pressed get_just_released get_focused get_repeat key_code start_text_input stop_text_input",
    "pygame.mouse": "get_rel set_cursor get_cursor get_visible get_just_pressed get_just_released", "pygame.font": "match_font", "pygame.image": "save tobytes frombytes tostring fromstring frombuffer",
    "pygame.mixer": "music Channel stop pause unpause fadeout get_busy set_num_channels find_channel", "pygame.transform": "scale2x smoothscale_by grayscale box_blur gaussian_blur chop",
    Surface: "set_clip get_clip subsurface blits scroll get_bounding_rect get_alpha get_colorkey", Rect: "clip unionall union_ip fit clipline update normalize"
  };
  const later = (name) => ({ short: `Команди ${name} на порталі поки немає`, help: name.includes("mixer") ? "Тут є лише короткі звуки: pygame.mixer.Sound(\"coin.wav\")." : "На комп’ютері вона працює: забери туди гру кнопкою під вікном." });

  /** Помилки самого Python, які в pygame трапляються найчастіше */
  function explain(text, code, line) {
    let m = /TimeLimit/.test(text) && { short: "Цикл крутиться без упину, а кадри не показуються", help: "У кожному колі циклу мають бути pygame.display.flip() і clock.tick(60)." };
    if (m) return m;
    m = /name '(\w+)' is not defined/.exec(text);
    if (m && COLORS[m[1].toLowerCase()]) return { short: `Назву кольору пишемо в лапках: "${m[1]}"`, help: "" };
    if (m && m[1] === "screen") return { short: "Вікна screen ще немає", help: "Його створює рядок screen = pygame.display.set_mode((600, 400)). Він має стояти до малювання." };
    if (/builtin_function_or_method' (does not support indexing|object is not subscriptable)/.test(text)) return { short: "Бракує дужок () після команди", help: "Без дужок Python не виконує команду. Наприклад: keys = pygame.key.get_pressed()" };
    if (/'str' object is not callable/.test(text)) return { short: "Бракує коми після тексту в лапках", help: 'Наприклад: pygame.draw.circle(screen, "red", (100, 100), 40) — кома стоїть і після "red".' };
    m = /No module named '?(pygame\.\w+)/.exec(text); if (m) return later(m[1]);
    m = /(?:module '([\w.]+)'|'([\w.]+)' object) has no attribute '(\w+)'/.exec(text);
    if (!m) return window.App.pyErrors.explain(text, code, line);
    if (ON_PC[m[1] || m[2].split(".").pop()]?.split(" ").includes(m[3])) return later(m[1] ? `${m[1]}.${m[3]}` : m[3]);
    const where = m[1] || "", owner = where === "pygame" ? api.top : where ? api.top[where.split(".")[1]]?.$d : { Surface: api.Surface, Rect: api.Rect, Clock: api.Clock, Font: api.Font }[m[2].split(".").pop()]?.prototype;
    if (!owner) return window.App.pyErrors.explain(text, code, line);
    const names = where ? Object.keys(owner) : dirOf(owner), like = closest(m[3], names.filter((n) => !n.startsWith("_"))), home = where === "pygame" && ["draw", "display", "event", "key", "mouse", "time", "font", "image", "mixer"].find((k) => api.top[k].$d[m[3]]);
    return { short: `${where || { Surface: "У картинки", Rect: "У прямокутника", Clock: "У годинника", Font: "У шрифту" }[m[2].split(".").pop()] || m[2]}${where ? ": немає команди" : " немає"} ${m[3]}`, help: home ? `Вона живе в іншому місці: pygame.${home}.${m[3]}` : like ? `Можливо, ${like}?` : "" };
  }
  const dirOf = (proto) => { try { return Sk.ffi.remapToJs(Sk.builtin.dir(Object.create(proto))); } catch { return []; } };

  const world = (o) => ({ live: false, screen: null, closed: false, caption: "pygame window", ops: [], frames: [], shots: new Map(), keep: new Set(), play: [], log: [], pilot: null, queue: [], held: new Set(), keys: new Set(), at: [0, 0], mouse: [0, 0], btn: [false, false, false], buttons: [false, false, false], frame: 0, flips: 0, ticks: 0, drawn: 0, since: 0, limit: 240, time: 0, t0: performance.now(), timers: {}, sounds: [], ended: "", dead: false, free: false, ...o });

  // Skulpt один на всіх: програми виконуються по черзі
  let queue = Promise.resolve(), current = null;
  const inTurn = (job) => { const p = queue.then(job, job); queue = p.catch(() => {}); return p; };

  /**
   * Швидкий прогін для перевірки.
   * @param {string} code
   * @param {{play?:any[], frames?:number, keep?:number[]}} [o] play — натискання: [кадр, "down"|"up", клавіша], [кадр, "click", x, y]…
   */
  function simulate(code, o = {}) {
    stop();
    return inTurn(async () => {
      const e = world({ play: o.play || [], pilot: o.pilot, limit: o.frames || 240, keep: new Set(o.keep || []) });
      feed(e);
      // Однакова «випадковість» у програми учня й у зразка; рядки коду при цьому не зсуваються
      const lead = /^\s*(for|while|if|def|class|with|try|@)\b/.test(code) ? "" : `import random as _r; _r.seed(${o.seed || 7}); del _r; `;
      const r = await start(e, code, 2500, lead);
      const s = e.opened;
      return { ...r, frames: e.frames, rest: e.ops, shots: e.shots, final: grab(e), w: s?.w || 0, h: s?.h || 0, flips: e.flips, ticks: e.ticks, drawn: e.drawn, pumped: !!e.pumped, sounds: e.sounds, log: e.log, caption: e.caption, opened: !!s, ended: e.ended || (r.ok ? "end" : "error") };
    });
  }

  /**
   * Справжній запуск у вікні.
   * @param {string} code
   * @param {{canvas:HTMLCanvasElement, onOpen?, onCaption?, onClose?, onPrint?, onSound?, onCursor?}} o
   */
  function live(code, o) {
    stop();
    const e = world({ live: true, ...o });
    e.onOpen = (s) => { o.canvas.width = s.canvas.width; o.canvas.height = s.canvas.height; o.onOpen?.(s.w, s.h); };
    e.show = () => { const c = o.canvas.getContext("2d"); c.drawImage(e.screen.canvas, 0, 0); };
    current = e;
    return inTurn(async () => {
      if (e.dead) return { ok: true, stdout: "", stopped: true };
      e.t0 = performance.now(); const r = await start(e, code, 6000);
      if (current === e) current = null;
      return { ...r, stopped: !!e.stopped, flips: e.flips, closed: e.closed };
    });
  }

  /** Скільки точок екрана на одну точку гри. На звичайному екрані досить однієї: слабкі комп’ютери малюють учетверо швидше */
  const sharp = () => (window.devicePixelRatio > 1.2 || window.innerWidth > 2100 || document.fullscreenElement ? 2 : 1);
  /** Вікно розгорнули на весь екран чи згорнули: перемальовуємо чіткіше, не перериваючи гри */
  function resharp() {
    const s = current?.screen, k = sharp(); if (!s || s.k === k) return;
    const c = newCanvas(s.w * k, s.h * k), x = c.getContext("2d"); x.scale(k, k); x.drawImage(s.canvas, 0, 0, s.w, s.h);
    Object.assign(s, { canvas: c, ctx: x, k }); current.onOpen(s); current.show();
  }

  /** Зупиняє те, що працює у вікні */
  function stop() {
    if (!current) return;
    current.dead = current.stopped = true;
    try { if (env === current) { Sk.execLimit = 1; Sk.execStart = new Date(Date.now() - 3600000); } } catch {}
    current = null;
  }

  return {
    simulate, live, stop, sharp, resharp, paint, box, closest, COLORS, KEYS, SPRITES, SOUNDS,
    running: () => !!current,
    key: (code, down) => { const k = keyOf(code); if (!current || k === undefined) return false; press(current, k, down); return true; },
    mouse: (what, x, y, button) => { if (current) mouse(current, what, x, y, button); },
    releaseAll: () => { if (current) [...current.held].forEach((k) => press(current, k, false)); },
    quitEvent: () => { if (current) current.queue.push({ type: EVENTS.QUIT }); },
    pyModule: () => ({ ...build().top }), pyLocals: () => ({ ...build().consts, Rect: api.Rect, Color: api.Color })
  };
})();
