window.App = window.App || {};

/**
 * pg-checks.js — перевірка завдань курсу Pygame.
 * Програму учня й розв’язок проганяємо однаково (ті самі натискання, та сама «випадковість»)
 * і порівнюємо те, що ВИДНО: картинку, рух, написи. Як саме написано код — неважливо.
 *
 * Види перевірок у завданні (tests):
 *   pgPicture {at?, tol?, reveal?, set?}  картинка як у зразку; reveal:false — не підказувати точних чисел;
 *                                         set:{x: 200} — а якщо в програмі поставити x = 200?
 *   pgPath    {who, frames, mode?}        рух як у зразку; mode:"dir" — досить правильного напрямку
 *   pgInside  {who, frames, min?}         не виходить за край вікна
 *   pgBounce  {who, frames, walls}        відбивається від країв ("right", "left", "top", "bottom")
 *   pgHops    {who, frames, floor}        падає на підлогу й відскакує щоразу нижче
 *   pgCount   {who?, at?, min?, max?, colors?, kinds?, spread?}
 *   pgText    {at?, has}                  на екрані є напис
 *   pgFlow    {who, at, dir}              багато дрібних фігур рухаються в один бік (сніг, дощ)
 *   pgCycle   {who, frames, moved?, catchY?, reachY?}  падає, а тоді знову з’являється вгорі
 *   pgFaster  {who, frames}               падає дедалі швидше
 *   pgReact   {}                          щось відгукується на клавіші чи мишку
 *   pgAlive   {}                          щось рухається само
 *   pgQuit    {}                          вікно закривається хрестиком
 *   pgSound   {name?}                     зіграв звук
 * У кожної можуть бути play (натискання), pilot (автопілот: {hero, to}), seeds (кілька «випадковостей»:
 * досить, щоб вийшло з однією), name і say (що сказати учневі).
 */
window.App.pgChecks = (function () {
  "use strict";

  const pg = window.App.pg;
  const NAMES = { circle: "коло", rect: "прямокутник", ellipse: "овал", line: "лінія", arc: "дуга", fill: "фон" };
  const refs = new Map(); // прогони розв’язку: ті самі для всіх спроб

  // ---------- слова ----------
  const same = (a, b) => a && b && a[0] === b[0] && a[1] === b[1] && a[2] === b[2];
  function colorName(c, code = "") {
    const hex = c.slice(0, 3).map((n) => n.toString(16).padStart(2, "0")).join(""), all = Object.keys(pg.COLORS).filter((n) => pg.COLORS[n] === hex);
    const name = all.find((n) => new RegExp(`["']${n}["']`).test(code)) || all.sort((a, b) => a.length - b.length)[0];
    return name ? `"${name}"` : `(${c.slice(0, 3).join(", ")})`;
  }
  const shape = (o) => o.k === "polygon" ? (o.p.length === 3 ? "трикутник" : "багатокутник") : o.k === "blit" ? (o.text !== undefined ? `напис «${o.text}»` : `картинка ${o.src ? o.src + ".png" : ""}`) : NAMES[o.k];
  const pt = (p) => `(${Math.round(p[0])}, ${Math.round(p[1])})`;
  const mid = (o) => { const [x, y, w, h] = pg.box(o); return [x + w / 2, y + h / 2]; };
  /** Точка, яку учень пише в коді: у кола — центр, у решти — лівий верхній кут чи перша точка */
  const own = (o) => o.r ? [o.r[0], o.r[1]] : o.p ? o.p[0] : [o.x, o.y];
  const full = (o, code) => {
    const c = o.c ? ` ${colorName(o.c, code)}` : "";
    if (o.k === "circle") return `коло${c}: центр (${o.x}, ${o.y}), радіус ${o.d}`;
    if (o.k === "rect" || o.k === "ellipse") return `${shape(o)}${c}: (${o.r.join(", ")})`;
    if (o.p) return `${shape(o)}${c}: точки ${o.p.map(pt).join(", ")}`;
    return shape(o) + (o.k === "blit" ? ` у точці (${o.x}, ${o.y})` : c);
  };

  // ---------- що видно ----------
  /** Усе, що намальовано після останньої повної заливки */
  function visible(sim, f = sim.frames.length - 1) {
    const out = [];
    for (let i = Math.min(f, sim.frames.length - 1); i >= 0; i--) {
      const ops = sim.frames[i]; let from = -1;
      for (let k = ops.length - 1; k >= 0; k--) if (ops[k].all) { from = k; break; }
      out.unshift(...ops.slice(Math.max(from, 0)));
      if (from >= 0) break;
    }
    return out;
  }
  const is = (o, who = {}) => (!who.kind || (Array.isArray(who.kind) ? who.kind.includes(o.k) : o.k === who.kind)) && (!who.color || same(o.c, who.rgb)) && (!who.src || o.src === who.src) && (who.text === undefined || (o.text !== undefined) === who.text) && !(o.all && who.kind !== "fill") && (!who.min || Math.min(pg.box(o)[2], pg.box(o)[3]) >= who.min);
  const onScreen = (o, sim) => { const [x, y, w, h] = pg.box(o); return x + w > 0 && y + h > 0 && x < sim.w && y < sim.h; };

  /** Шлях однієї фігури: де її середина в кожному кадрі */
  function track(sim, who, n) {
    const path = []; let last = null;
    for (let f = 0; f <= Math.min(n, sim.frames.length - 1); f++) {
      const all = visible(sim, f).filter((o) => is(o, who));
      // якщо фігура лишає слід, цікавить найсвіжіша
      const o = who.nth !== undefined ? all[who.nth] : sim.frames[f].filter((x) => is(x, who)).at(who.last ? -1 : 0) || all.at(-1);
      if (!o) { path.push(null); continue; }
      last = o; path.push([...mid(o), pg.box(o), own(o)]);
    }
    return { path, op: last };
  }

  // ---------- картинка ----------
  function mask(o, w, h) {
    const c = document.createElement("canvas"); c.width = w; c.height = h; const x = c.getContext("2d", { willReadFrequently: true });
    if (o.k === "blit") { x.drawImage(o.img, o.x, o.y, o.w, o.h); } else pg.paint(x, { ...o, c: [0, 0, 0, 255] });
    const [bx, by, bw, bh] = pg.box(o), x0 = Math.max(0, Math.floor(bx)), y0 = Math.max(0, Math.floor(by)), x1 = Math.min(w, Math.ceil(bx + bw)), y1 = Math.min(h, Math.ceil(by + bh));
    return x1 > x0 && y1 > y0 ? { x0, y0, w: x1 - x0, h: y1 - y0, d: x.getImageData(x0, y0, x1 - x0, y1 - y0).data } : null;
  }

  function compare(t, mine, want, at, code, solution) {
    const A = (at === undefined ? mine.final : mine.shots.get(at)) || null, B = at === undefined ? want.final : want.shots.get(at);
    if (!mine.opened) return no("Вікно не відкрилося", "Потрібен рядок: screen = pygame.display.set_mode((600, 400))");
    if (!mine.flips || !A) return no("Вікно лишилось чорним", mine.drawn ? "Ти малюєш, але не показуєш. Додай наприкінці pygame.display.flip()" : "Програма ще нічого не намалювала.");
    if (mine.w !== want.w || mine.h !== want.h) return no("Вікно не того розміру", `Має бути (${want.w}, ${want.h}), а зараз (${mine.w}, ${mine.h}).`);
    const W = want.w, H = want.h, off = new Uint8Array(W * H); let bad = 0;
    for (let i = 0, k = 0; i < off.length; i++, k += 4) if (Math.abs(A.data[k] - B.data[k]) + Math.abs(A.data[k + 1] - B.data[k + 1]) + Math.abs(A.data[k + 2] - B.data[k + 2]) > 24) { off[i] = 1; bad++; }
    // тонкі смужки в один-два пікселі — це згладжені краї фігур, а не помилка
    for (let i = W + 1; i < off.length - W - 1; i++) if (off[i] && !(off[i - 1] && off[i + 1] && off[i - W] && off[i + W])) bad--;
    const share = bad / off.length, mineOps = visible(mine, at), wantOps = visible(want, at), tol = t.tol ?? 0.12, hints = [];
    const fa = mineOps.find((o) => o.all), fb = wantOps.find((o) => o.all);
    if (fb && share > .02 && (!fa || !same(fa.c, fb.c))) hints.push(fa ? `Фон має бути ${colorName(fb.c, solution)}, а зараз ${colorName(fa.c, code)}` : `Немає фону: screen.fill(${colorName(fb.c, solution)})`);
    const shapes = wantOps.filter((o) => !o.all);
    if (shapes.length > 70) return share < Math.max(.02, tol / 4) && !hints.length ? yes() : { ...no("Картинка поки інша", ...hints, `Збігається ${Math.floor((1 - share) * 100)}% картинки.`), done: Math.floor((1 - share) * 50) };
    // кожну фігуру зразка перевіряємо окремо: пропущене око сніговика теж помітно
    // (кожен піксель рахуємо за тією, що лежить зверху, — від останньої до першої)
    const claimed = new Uint8Array(off.length), wrong = [];
    for (const o of shapes.slice().reverse()) {
      const m = mask(o, W, H); if (!m) continue; let n = 0, b = 0;
      for (let y = 0; y < m.h; y++) for (let x = 0; x < m.w; x++) if (m.d[(y * m.w + x) * 4 + 3] > 127) { const i = (y + m.y0) * W + x + m.x0; if (claimed[i]) continue; claimed[i] = 1; n++; b += off[i]; }
      if (n && b / n > tol && b > 6) wrong.unshift(o);
    }
    let extra = 0; const stray = new Map();
    for (let i = 0; i < off.length; i++) if (off[i] && !claimed[i]) extra++;
    const eq = (a, b) => a.k === b.k && same(a.c, b.c) && JSON.stringify([a.r, a.p, a.x, a.y, a.d, a.t || 0, a.text]) === JSON.stringify([b.r, b.p, b.x, b.y, b.d, b.t || 0, b.text]);
    const free = mineOps.filter((o) => !o.all && !shapes.some((s) => eq(s, o))), drawn = mine.frames.slice(0, at === undefined ? undefined : at + 1).flat();
    const cost = (m, o) => (same(m.c, o.c) ? 0 : .5) + Math.hypot(mid(m)[0] - mid(o)[0], mid(m)[1] - mid(o)[1]) / 150 + Math.abs(pg.box(m)[2] - pg.box(o)[2]) / 150 + Math.abs(pg.box(m)[3] - pg.box(o)[3]) / 150;
    const close = (m, o) => t.reveal === false && same(m.c, o.c) && Math.hypot(mid(m)[0] - mid(o)[0], mid(m)[1] - mid(o)[1]) <= 8 && [2, 3].every((i) => Math.abs(pg.box(m)[i] - pg.box(o)[i]) <= 10);
    const covered = []; let missed = 0;
    for (const o of wrong) {
      if (drawn.some((m) => eq(m, o))) { missed++; covered.push(`${cap(shape(o))} ${colorName(o.c, solution)} є, але зверху лягло те, що намальовано пізніше. Перевір порядок рядків`); continue; }
      const near = free.filter((m) => m.k === o.k && (m.p?.length === o.p?.length)).sort((a, b) => cost(a, o) - cost(b, o))[0];
      if (near) free.splice(free.indexOf(near), 1);
      if (near && close(near, o)) continue; // координати знято мишкою зі зразка: трохи не точно — теж добре
      missed++;
      hints.push(near ? differ(near, o, code, solution, t.reveal !== false) : t.reveal === false ? `Бракує: ${shape(o)} ${o.c ? colorName(o.c, solution) : ""} — ${zone(mid(o), W, H)}` : `Бракує: ${full(o, solution)}`);
    }
    hints.push(...covered);
    if (extra / off.length > (t.tol ? .02 : .006) && !missed && free[0]) { free.forEach((o) => { const m = mask(o, W, H); let b = 0; if (m) for (let y = 0; y < m.h; y++) for (let x = 0; x < m.w; x++) { const i = (y + m.y0) * W + x + m.x0; if (m.d[(y * m.w + x) * 4 + 3] > 127 && off[i]) b++; } stray.set(o, b); }); const top = free.sort((a, b) => stray.get(b) - stray.get(a))[0];
      // більша за потрібну фігура закриває зразок повністю: це не «зайве», а інший розмір
      const twin = shapes.filter((s) => s.k === top.k && s.p?.length === top.p?.length && !mineOps.some((m) => eq(m, s))).sort((a, b) => cost(top, a) - cost(top, b))[0];
      hints.push(twin && cost(top, twin) < 1.5 ? differ(top, twin, code, solution, t.reveal !== false) : `Зайве: ${full(top, code)}`); }
    const pass = !missed && !hints.length && share < (t.tol ? .04 : .015);
    if (pass) return yes();
    const more = hints.length - 2, done = shapes.length - missed;
    return { ...no(done > 0 && missed ? `Картинка поки інша: на місці ${done} з ${shapes.length} фігур` : "Картинка поки інша", ...(hints.length ? hints.slice(0, 2) : [`Збігається ${Math.floor((1 - share) * 100)}% картинки.`]), ...(more > 0 ? [`І ще ${more} — спершу виправ ці.`] : [])), done };
  }
  const cap = (s) => s[0].toUpperCase() + s.slice(1);
  const dots = (n) => `${n} ${n % 10 === 1 && n % 100 !== 11 ? "точка" : [2, 3, 4].includes(n % 10) && ![12, 13, 14].includes(n % 100) ? "точки" : "точок"}`;
  const zone = ([x, y], w, h) => `${y < h / 3 ? "вгорі" : y > h * 2 / 3 ? "внизу" : "посередині"}${x < w / 3 ? " ліворуч" : x > w * 2 / 3 ? " праворуч" : y < h / 3 || y > h * 2 / 3 ? " посередині" : ""}`;

  /** Чим фігура учня відрізняється від потрібної */
  function differ(m, o, code, solution, reveal) {
    const what = `${cap(shape(o))}${o.c ? ` ${colorName(o.c, solution)}` : ""}`, out = [];
    if (o.c && !same(m.c, o.c)) out.push(`колір має бути ${colorName(o.c, solution)}, а зараз ${colorName(m.c, code)}`);
    const side = (a, b, less, more) => Math.abs(a - b) < 3 ? "" : a < b ? more : less;
    if (o.k === "circle") {
      if (m.x !== o.x || m.y !== o.y) out.push(reveal ? `центр має бути (${o.x}, ${o.y}), а зараз (${m.x}, ${m.y})` : `зсунь ${[side(m.x, o.x, "ліворуч", "праворуч"), side(m.y, o.y, "вгору", "вниз")].filter(Boolean).join(" і ") || "трішки"}`);
      if (m.d !== o.d) out.push(reveal ? `радіус має бути ${o.d}, а зараз ${m.d}` : m.d < o.d ? "радіус замалий" : "радіус завеликий");
    } else if (o.r) {
      ["x", "y", "ширина", "висота"].forEach((n, i) => { if (Math.abs(m.r[i] - o.r[i]) > (reveal ? 0 : 3)) out.push(reveal ? `${n} має бути ${o.r[i]}, а зараз ${m.r[i]}` : `${n}: ${m.r[i] < o.r[i] ? "візьми більше число" : "візьми менше число"}`); });
    } else if (o.p) { const i = o.p.findIndex((q, k) => m.p[k][0] !== q[0] || m.p[k][1] !== q[1]); if (i >= 0) out.push(reveal ? `точка ${i + 1} має бути ${pt(o.p[i])}, а зараз ${pt(m.p[i])}` : `перевір точку ${i + 1}`); }
    else if (o.k === "blit") { if (m.text !== o.text) out.push(`має бути «${o.text}», а зараз «${m.text}»`); else out.push(`місце має бути (${o.x}, ${o.y}), а зараз (${m.x}, ${m.y})`); }
    if ((m.t || 0) !== (o.t || 0)) out.push(o.t ? `має бути лише контур завтовшки ${o.t}` : "має бути зафарбоване, без товщини контуру");
    return `${what}: ${out.slice(0, 2).join("; ") || "ще не на місці"}`;
  }

  // ---------- рух ----------
  const dirWord = (dx, dy) => Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? "праворуч" : "ліворуч") : dy > 0 ? "вниз" : "вгору";
  function path(t, mine, want) {
    const n = t.frames ?? 60, who = t.who || {}, a = track(mine, who, n), b = track(want, who, n), name = a.op ? shape(a.op) : b.op ? shape(b.op) : "фігура";
    const seen = a.path.filter(Boolean);
    if (!seen.length) return no(`Не видно потрібної фігури: ${b.op ? full(b.op, t.$solution).split(":")[0] : "нічого не намальовано"}`);
    if (mine.frames.length < 3) return no("Програма показала лише один кадр", "Рух з’являється, коли малювання й flip() стоять усередині циклу while.");
    const end = Math.min(a.path.length, b.path.length) - 1;
    if (t.mode === "dir") {
      for (const [f, g] of t.phases || [[0, end]]) {
        const p = a.path[f], q = a.path[Math.min(g, end)], u = b.path[f], v = b.path[Math.min(g, end)];
        if (!p || !q) return no(`${cap(name)} зникає з екрана`);
        for (const i of [0, 1]) {
          const need = v[i] - u[i], got = q[i] - p[i];
          if (Math.abs(need) < 4 ? Math.abs(got) > 12 : Math.sign(need) !== Math.sign(got) || Math.abs(got) < Math.min(8, Math.abs(need) / 3)) {
            const wantWord = Math.abs(need) < 4 ? "" : i ? (need > 0 ? "вниз" : "вгору") : need > 0 ? "праворуч" : "ліворуч";
            return no(Math.hypot(q[0] - p[0], q[1] - p[1]) < 4 ? `${cap(name)} стоїть на місці${wantWord ? `, а має рухатись ${wantWord}` : ""}` : wantWord ? `${cap(name)} має рухатись ${wantWord}, а рухається ${dirWord(q[0] - p[0], q[1] - p[1])}` : `${cap(name)} рухається ${i ? "вгору-вниз" : "вбік"}, а не має`);
          }
        }
      }
      return yes();
    }
    const tol = t.tol ?? 3.5, gap = (s) => { let worst = 0, at = -1; for (let f = Math.max(0, -s); f <= end - Math.max(0, s); f++) { const p = a.path[f + s], q = b.path[f]; const d = !p !== !q ? 999 : p ? Math.hypot(p[0] - q[0], p[1] - q[1]) : 0; if (d > worst) { worst = d; if (d > tol && at < 0) at = f; } } return { worst, at, s }; };
    const tries = [0, 1, -1].map(gap);
    if (tries.some((x) => x.worst <= tol)) return yes();
    const best = tries.sort((x, y) => y.at - x.at)[0]; // той зсув, за якого рух збігається найдовше
    const p0 = seen[0], w0 = b.path.find(Boolean), move = (q, f, g) => q[g] && q[f] ? [q[g][0] - q[f][0], q[g][1] - q[f][1]] : [0, 0], [mx, my] = move(a.path, 2, 8), [wx, wy] = move(b.path, 2, 8);
    if (seen.every((p) => Math.hypot(p[0] - p0[0], p[1] - p0[1]) < 2)) return no(`${cap(name)} стоїть на місці`, "Координата має змінюватись у кожному колі циклу.");
    // у першому кадрі фігура вже зсунулась: віднімаємо крок, щоб не сплутати «зашвидко» з «не звідти»
    if (Math.hypot(p0[0] - mx / 6 - w0[0] + wx / 6, p0[1] - my / 6 - w0[1] + wy / 6) > 12) return no(`${cap(name)} починає не звідти`, `У першому кадрі має бути ${pt(w0[3])}, а зараз ${pt(p0[3])}.`);
    if (Math.abs(wy) > 5 && Math.abs(my) < 1 && Math.abs(mx - wx) < 4) return no(`${cap(name)} рухається лише вбік`, `Має ще й ${wy > 0 ? "вниз" : "вгору"}: змінюй і y.`);
    if (Math.abs(wx) > 5 && Math.abs(mx) < 1 && Math.abs(my - wy) < 4) return no(`${cap(name)} рухається лише вгору-вниз`, `Має ще й ${wx > 0 ? "праворуч" : "ліворуч"}: змінюй і x.`);
    if (Math.hypot(wx, wy) > 2 && Math.hypot(mx, my) > 2 && (mx * wx + my * wy) / Math.hypot(mx, my) / Math.hypot(wx, wy) < .7) return no(`${cap(name)} рухається не туди`, `Має ${dirWord(wx, wy)}, а зараз ${dirWord(mx, my)}.`);
    if (Math.abs(Math.hypot(mx, my) - Math.hypot(wx, wy)) > 4) return no(`${cap(name)} рухається ${Math.hypot(mx, my) > Math.hypot(wx, wy) ? "зашвидко" : "заповільно"}`, `За один кадр має зсуватись на ${+(Math.hypot(wx, wy) / 6).toFixed(1)}, а зараз на ${+(Math.hypot(mx, my) / 6).toFixed(1)}.`);
    const f = Math.max(best.at, 0), q = a.path[f + best.s], w = b.path[f];
    return no("Спершу все добре, а далі рух інший", `На кадрі ${f} ${name} має бути ${w ? pt(w[3]) : "в іншому місці"}, а зараз ${q ? pt(q[3]) : "за екраном"}.`);
  }

  function inside(t, mine) {
    const { path: p, op } = track(mine, t.who || {}, t.frames ?? 120); const seen = p.filter(Boolean), name = op ? shape(op) : "фігура";
    if (!seen.length) return no("Не видно потрібної фігури");
    const go = Math.max(...seen.map((q) => Math.hypot(q[0] - seen[0][0], q[1] - seen[0][1])));
    if (go < (t.min ?? 60)) return no(`${cap(name)} майже не рухається`);
    for (const [, , [x, y, w, h]] of seen) { const s = t.slack ?? 12, e = x < -s ? "лівий" : x + w > mine.w + s ? "правий" : y < -s ? "верхній" : y + h > mine.h + s ? "нижній" : ""; if (e) return no(`${cap(name)} вилазить за ${e} край вікна`); }
    return yes();
  }

  const WALLS = { right: ["правої стіни", 0, 1], left: ["лівої стіни", 0, 0], bottom: ["підлоги", 1, 1], top: ["стелі", 1, 0] };
  /** Відбивається від країв: байдуже, на якому саме кадрі, — головне, біля самої стіни */
  function bounce(t, mine) {
    const { path: p, op } = track(mine, t.who, t.frames), seen = p.filter(Boolean), name = cap(op ? shape(op) : "фігура"); if (seen.length < 5) return no("Не видно потрібної фігури");
    for (const wall of [].concat(t.walls)) {
      const [word, i, far] = WALLS[wall], size = i ? mine.h : mine.w, gap = (q) => far ? size - q[2][i] - q[2][i + 2] : q[2][i]; // скільки лишилось до стіни
      let hit = null; for (let f = 1; f < seen.length - 1 && !hit; f++) if ((gap(seen[f]) - gap(seen[f - 1])) < 0 && gap(seen[f + 1]) > gap(seen[f])) hit = seen[f];
      if (!hit) { const g = Math.min(...seen.map(gap)); return no(g < -14 ? `${name} вилітає за край і не повертається` : `${name} не відбивається від ${word}`, `Коли торкнувся ${word}, знак швидкості має змінитись.`); }
      if (Math.abs(gap(hit)) > 14) return no(`${name} повертає не біля ${word}`, gap(hit) > 0 ? `До краю ще ${dots(Math.round(gap(hit)))}. Перевір число в умові.` : `Край уже позаду на ${dots(Math.round(-gap(hit))).replace("точка", "точку")}. Не забудь про розмір фігури.`);
    }
    return yes();
  }
  /** М’яч: торкнувся підлоги — відскочив, і щоразу нижче */
  function hops(t, mine) {
    const p = track(mine, t.who, t.frames).path.filter(Boolean).map((q) => q[3][1]), tops = [p[0]]; if (p.length < 20) return no("М’яч не видно");
    if (Math.max(...p) > t.floor + 14) return no("М’яч провалюється крізь підлогу", `Нижче ніж y = ${t.floor} він бути не може.`);
    let falling = true; for (let f = 1; f < p.length; f++) { if (falling && p[f] < p[f - 1] - .3) falling = false; else if (!falling && p[f] > p[f - 1] + .05) { falling = true; tops.push(p[f - 1]); } }
    if (Math.max(...p) < t.floor - 14) return no("М’яч не долітає до підлоги");
    if (tops.length < 2) return no("М’яч не відскакує від підлоги", "Коли y більший за 330, швидкість dy має стати від’ємною: тоді м’яч полетить угору.");
    const rise = (t.floor - tops[1]) / (t.floor - tops[0]);
    if (rise > .9) return no("М’яч відскакує так само високо й не заспокоюється", "Після відскоку лишай 0.8 швидкості: dy = -dy * 0.8");
    if (rise < .35) return no("М’яч майже не відскакує", "Після відскоку лишай 0.8 швидкості: dy = -dy * 0.8");
    return tops.length < 3 || tops[2] > tops[1] ? yes() : no("Кожен відскок має бути нижчим за попередній");
  }

  // ---------- решта ----------
  function count(t, mine) {
    const ops = visible(mine, t.at).filter((o) => !o.all && is(o, t.who) && onScreen(o, mine)), n = ops.length, what = t.what || "фігур";
    if (!mine.flips) return no("Вікно лишилось чорним", "Додай наприкінці pygame.display.flip()");
    if (t.min && n < t.min) return { ...no(`Поки замало: ${what} на екрані ${n}, а треба щонайменше ${t.min}`), done: Math.min(n, 90) };
    if (t.max === 0 && n) return no(`Тут ще нічого не має бути, а ${what} на екрані ${n}`);
    if (t.max !== undefined && n > t.max) return no(`Забагато: ${what} на екрані ${n}, а має бути ${t.max === 1 ? "1" : `не більше ніж ${t.max}`}`);
    const colors = new Set(ops.filter((o) => o.c).map((o) => o.c.join())).size, kinds = new Set(ops.map((o) => o.k)).size;
    if (t.colors && colors < t.colors) return no(`Кольорів поки ${colors}, а треба щонайменше ${t.colors}`);
    if (t.kinds && kinds < t.kinds) return no(`Різних фігур поки ${kinds}, а треба щонайменше ${t.kinds}`, "Є коло, прямокутник, овал, лінія, багатокутник.");
    if (t.spread) {
      const c = ops.map(mid), uniq = new Set(c.map((p) => p.map(Math.round).join())).size, xs = c.map((p) => p[0]), ys = c.map((p) => p[1]);
      if (uniq < n * .7) return no("Багато фігур лежать одна на одній", "Випадкові x та y треба брати заново для кожної фігури, усередині циклу.");
      if (Math.max(...xs) - Math.min(...xs) < mine.w * .7 || Math.max(...ys) - Math.min(...ys) < mine.h * (t.spread === "top" ? .3 : .6)) return no("Фігури зібрались в одному місці", "Випадкові числа мають бути від 0 до краю вікна.");
    }
    return yes();
  }
  function text(t, mine) {
    const ops = visible(mine, t.at).filter((o) => o.text !== undefined && onScreen(o, mine)), all = ops.map((o) => o.text).join(" | ");
    if (!ops.length) return no("На екрані немає напису", "Спершу render(), а тоді screen.blit(), і все це до flip().");
    return new RegExp(t.has, "i").test(all) ? yes() : no("Напис поки інший", `Зараз на екрані: «${all}».`);
  }
  /** Сніг і дощ: більшість фігур між двома кадрами зсунулась куди треба */
  function flow(t, mine) {
    const a = visible(mine, t.at).filter((o) => !o.all && is(o, t.who)), b = visible(mine, t.at + 4).filter((o) => !o.all && is(o, t.who)), n = Math.min(a.length, b.length), i = /down|up/.test(t.dir) ? 1 : 0, sign = /down|right/.test(t.dir) ? 1 : -1;
    if (n < 5) return no("Фігур на екрані замало");
    const good = a.slice(0, n).filter((o, k) => sign * (mid(b[k])[i] - mid(o)[i]) > .5).length;
    return good >= n * .7 ? yes() : no(good ? "Рухаються не всі" : "Усе стоїть на місці", "Координату треба змінювати в кожної, у кожному кадрі.");
  }

  /** Предмет падає, а коли впав чи його спіймали — з’являється вгорі */
  function cycle(t, mine) {
    const p = track(mine, t.who, t.frames).path, what = cap(t.what || "предмет"), back = []; let low = -1e9, from = null;
    const first = p.findIndex(Boolean); if (first < 0) return no(`${what}: на екрані не видно`);
    for (let f = first + 1; f < p.length; f++) { const a = p[f - 1], b = p[f]; if (!a || !b) continue; low = Math.max(low, a[2][1] + a[2][3]); if (b[1] < a[1] - 90) { back.push({ f, low, x0: a[0], x1: b[0] }); low = -1e9; } from = b; }
    if (!back.length) return no(p.filter(Boolean).some((q) => q[1] > p[first][1] + 30) ? `${what} падає, але вгору не повертається` : `${what} не падає`);
    if (t.catchY && back[0].low > t.catchY) return no(`${what} пролітає крізь кошик`, "Зіткнення перевіряє colliderect(): якщо True — яблуко знову вгору.");
    if (t.reachY && back[0].low < t.reachY) return no(`${what} зникає, не долетівши до землі`);
    if (t.moved && back.every((b) => Math.abs(b.x0 - b.x1) < 2)) return no(`${what} щоразу падає в тому самому місці`, "Нове місце дає randint().");
    return yes();
  }
  function faster(t, mine) {
    const p = track(mine, t.who, t.frames).path, v = []; for (let f = 1; f < p.length; f++) if (p[f] && p[f - 1]) { const d = p[f][1] - p[f - 1][1]; if (d > 0 && d < 60) v.push(d); }
    const med = (a) => a.slice().sort((x, y) => x - y)[a.length >> 1], what = cap(t.what || "предмет");
    if (v.length < 80) return no(`${what} майже не падає`);
    return med(v.slice(-40)) > med(v.slice(0, 40)) ? yes() : no(`${what} весь час падає з однаковою швидкістю`, "Швидкість має бути у змінній speed і більшати після кожного третього яблука.");
  }
  /** Чи змінилась картинка: порівнюємо самі фігури та їхні місця */
  const look = (sim, f) => JSON.stringify(visible(sim, f).map((o) => [o.k, o.c, o.r, o.p, o.x, o.y, o.d, o.text]));
  const alive = (t, mine) => look(mine, 5) !== look(mine, 45) ? yes() : no("На екрані все стоїть", "Нехай щось рухається само: змінюй його координати в кожному кадрі.");
  const INPUTS = [...["right", "left", "up", "down", "space", "w", "a", "s", "d", "return"].map((k) => [[5, "down", k], [35, "up", k]]), [[3, "move", 100, 100], [12, "move", 420, 260], [20, "click", 300, 200]]];
  const quit = (t, mine) => mine.ended === "end" ? yes() : no("Вікно не закривається хрестиком", "У циклі перевіряй події: якщо event.type == pygame.QUIT, то running = False.");
  const sound = (t, mine) => mine.sounds.some(([, n]) => !t.sound || n === t.sound) ? yes() : no("Звук не зіграв", "Звук грає команда .play()");

  const yes = () => ({ pass: true, reason: "OK", hints: [] }), no = (reason, ...hints) => ({ pass: false, reason, hints: hints.filter(Boolean) });

  /** Скільки кадрів треба цій перевірці й які зберегти */
  const setup = (t) => {
    const frames = Math.max(t.frames ?? 0, t.at !== undefined ? t.at + 6 : 0, t.type === "pgQuit" ? 60 : 0) || 90;
    return { frames, play: t.type === "pgQuit" ? [[20, "quit"]] : t.play || [], keep: t.type === "pgPicture" && t.at !== undefined ? [t.at - 1, t.at, t.at + 1] : [], seed: t.seed || 7, ...(t.pilot ? { pilot: t.pilot } : {}), ...(t.set ? { set: t.set } : {}) };
  };
  /** Та сама програма з іншими початковими числами: чи справді все рахується від них */
  const put = (code, set) => Object.entries(set || {}).reduce((s, [name, v]) => s.replace(new RegExp(`^([ \\t]*)${name}[ \\t]*=(?!=).*$`, "m"), `$1${name} = ${v}`), code);

  const judge = (t, sim) => ({ pgInside: inside, pgBounce: bounce, pgHops: hops, pgCount: count, pgFlow: flow, pgCycle: cycle, pgFaster: faster, pgAlive: alive, pgText: text, pgQuit: quit, pgSound: sound }[t.type])(t, sim);

  /**
   * @param {object} task
   * @param {string} code
   * @returns {Promise<{exec:object, results:Map<object,object>, moving:boolean}>}
   */
  async function run(task, code) {
    const tests = (task.tests || []).filter((t) => String(t.type).startsWith("pg")), results = new Map(), runs = new Map();
    const once = async (o) => { const k = JSON.stringify(o); if (!runs.has(k)) runs.set(k, await pg.simulate(put(code, o.set), o)); return runs.get(k); };
    const ref = async (o) => { const k = `${task.id}|${JSON.stringify(o)}`; if (!refs.has(k)) refs.set(k, await pg.simulate(put(task.solution, o.set), o)); return refs.get(k); };
    const first = await once(tests.length ? setup(tests[0]) : { frames: 90, play: [], keep: [], seed: 7 });
    let broken = first.ok ? null : first;
    for (const t of tests) {
      if (broken) break;
      if (t.color === undefined && t.who?.color && !t.who.rgb) t.who.rgb = [0, 2, 4].map((i) => parseInt(pg.COLORS[t.who.color].slice(i, i + 2), 16));
      if (t.set && put(code, t.set) === code) { results.set(t, { name: t.name, pass: true, reason: "OK", want: "", got: "", meta: { hints: [] } }); continue; } // чисел окремо немає — і перевіряти нічого
      const o = setup(t); let mine = await once(o); if (!mine.ok) { broken = mine; break; }
      t.$solution = task.solution;
      let r;
      if (t.type === "pgReact") {
        const calm = look(await once({ ...o, play: [] }), 50); r = no("Герой не слухається", "Перевіряй клавіші у грі: pygame.key.get_pressed() або подію KEYDOWN.");
        for (const play of INPUTS) { mine = await once({ ...o, play }); if (!mine.ok) { broken = mine; break; } if (look(mine, 50) !== calm) { r = yes(); break; } }
        if (broken) break;
      } else if (t.seeds) {
        // Випадок міг завадити (яблуко впало просто в кошик) — тоді пробуємо іншу «випадковість»
        for (const seed of t.seeds) { const sim = await once({ ...o, seed }); if (!sim.ok) { broken = sim; break; } const x = judge(t, sim, null); if (!r || x.pass) { r = x; mine = sim; } if (x.pass) break; }
        if (broken) break;
      } else if (t.type === "pgPicture") {
        const want = await ref(o);
        if (t.at === undefined) r = compare(t, mine, want, undefined, code, task.solution);
        else for (const s of [0, 1, -1]) { const shifted = { ...mine, shots: new Map([[t.at, mine.shots.get(t.at + s)]]), frames: mine.frames.slice(0, t.at + s + 1) }; const x = compare(t, shifted, want, t.at, code, task.solution); if (!r || x.pass) r = x; if (x.pass) break; }
      }
      else if (t.type === "pgPath") r = path(t, mine, await ref(o));
      else r = judge(t, mine);
      if (!r.pass && !mine.flips && mine.ended === "noflip") r = no("Програма малює без упину, але нічого не показує", "У кожному колі циклу потрібен pygame.display.flip()");
      // say — власне пояснення завдання; з only воно замінює загальні
      const hints = r.pass ? [] : t.only ? [t.say] : [...r.hints, ...(t.say ? [t.say] : [])];
      results.set(t, { name: t.name || "Перевірка", pass: r.pass, reason: r.reason, want: "", got: "", meta: { hints, done: r.done || 0 } });
    }
    const bad = broken || first;
    const exec = broken ? { ok: false, error: bad.error, errorLine: bad.errorLine, stdout: bad.stdout, flips: bad.flips, friendly: bad.uk ? { short: bad.uk.short, help: bad.uk.help || "", tip: bad.uk.tip || "" } : null } : { ok: true, stdout: first.stdout };
    return { exec, results, moving: first.frames.length > 3 };
  }

  return { run, visible };
})();
