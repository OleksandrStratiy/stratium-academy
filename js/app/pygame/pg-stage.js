window.App = window.App || {};

/**
 * pg-stage.js — курс Pygame на сторінці завдання: вікно гри праворуч, живий зразок ліворуч,
 * приклади з картинкою в теорії, сітка координат, керування клавіатурою, мишкою й пальцем.
 * Команди pygame — pg-engine.js, перевірка — pg-checks.js, файл для комп’ютера — pg-pack.js.
 */
window.App.pgLesson = (function () {
  "use strict";

  const { pg, pgChecks, pgPack } = window.App;
  const esc = (s) => String(s ?? "").replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
  const KEYCAP = { left: "←", right: "→", up: "↑", down: "↓", space: "Пробіл" };
  const store = { get: (k) => { try { return localStorage.getItem("pg_" + k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem("pg_" + k, v); } catch { /* приватний режим */ } } };

  let task = null, cm = null, stage = null, turn = 0, busy = false, goNext = null, players = [], best = { id: "", score: 0 };

  // =========================================================
  // ВІКНО: заголовок, полотно, сітка й приціл із координатами
  // =========================================================
  function makeWindow(host, { title, close = false, cls = "" }) {
    host.innerHTML = `
      <div class="pg-win ${cls}">
        <div class="pg-title"><i class="ri-gamepad-line"></i><b>${esc(title)}</b><span class="pg-keys"></span>${close ? `<button type="button" class="pg-x" title="Закрити вікно" aria-label="Закрити вікно">✕</button>` : ""}</div>
        <div class="pg-view"><canvas width="1200" height="800"></canvas><div class="pg-grid" aria-hidden="true"></div><div class="pg-aim" hidden><i></i><i></i><span></span></div><div class="pg-held" hidden></div><div class="pg-note" hidden></div></div>
      </div>`;
    const q = (s) => host.querySelector(s), view = q(".pg-view"), canvas = q("canvas"), aim = q(".pg-aim"), grid = q(".pg-grid");
    const me = { host, view, canvas, q, w: 600, h: 400, quiet: false };

    me.size = (w, h) => {
      me.w = w; me.h = h; view.style.setProperty("--ar", w / h);
      const marks = (n) => Array.from({ length: Math.floor(n / 100) }, (_, i) => (i + 1) * 100).filter((v) => v < n);
      grid.innerHTML = `<b style="left:0;top:0">0</b>` + marks(w).map((x) => `<i class="v" style="left:${x / w * 100}%"></i><b style="left:${x / w * 100}%;top:0">${x}</b>`).join("") + marks(h).map((y) => `<i class="h" style="top:${y / h * 100}%"></i><b style="left:0;top:${y / h * 100}%">${y}</b>`).join("");
    };
    me.clear = () => { canvas.width = me.w * pg.sharp(); canvas.height = me.h * pg.sharp(); const c = canvas.getContext("2d"); c.fillStyle = "#000"; c.fillRect(0, 0, canvas.width, canvas.height); };
    me.grid = (on) => view.classList.toggle("has-grid", on);
    me.note = (html) => { q(".pg-note").hidden = !html; q(".pg-note").innerHTML = html || ""; };
    // на весь екран обабіч гри лишаються смуги, тож рахуємо від самої картинки, а не від полотна
    me.at = (e) => { const r = canvas.getBoundingClientRect(), k = Math.min(r.width / me.w, r.height / me.h) || 1; return [Math.floor((e.clientX - r.left - (r.width - me.w * k) / 2) / k), Math.floor((e.clientY - r.top - (r.height - me.h * k) / 2) / k)]; };

    // Приціл: учень наводить мишку (на телефоні — торкається) й читає координати та назву кольору
    const look = (e) => {
      const [x, y] = me.at(e), out = me.quiet || (e.pointerType === "touch" && close && busy) || x < 0 || y < 0 || x >= me.w || y >= me.h;
      aim.hidden = out; if (out) return;
      const [v, h] = aim.children, chip = aim.lastElementChild;
      v.style.left = `${x / me.w * 100}%`; h.style.top = `${y / me.h * 100}%`;
      let name = "", dot = "";
      try { const d = canvas.getContext("2d").getImageData(x * canvas.width / me.w, y * canvas.height / me.h, 1, 1).data; dot = `rgb(${d[0]},${d[1]},${d[2]})`; const hex = [...d].slice(0, 3).map((n) => n.toString(16).padStart(2, "0")).join(""); name = colorWord(hex); } catch { /* полотно ще порожнє */ }
      chip.innerHTML = `x ${x}, y ${y}${name ? `<em style="--dot:${dot}">${name}</em>` : ""}`;
      // табличка — біля прицілу, але завжди вся в межах вікна
      const place = (at, size, all, gap) => Math.max(3, Math.min(at + gap + size > all - 3 ? at - gap - size : at + gap, all - size - 3));
      chip.style.left = `${place(x / me.w * view.clientWidth, chip.offsetWidth, view.clientWidth, 12)}px`;
      chip.style.top = `${place(y / me.h * view.clientHeight, chip.offsetHeight, view.clientHeight, 10)}px`;
    };
    view.addEventListener("pointermove", look); view.addEventListener("pointerdown", look);
    view.addEventListener("pointerleave", (e) => { if (e.pointerType !== "touch") aim.hidden = true; });
    me.size(600, 400); return me;
  }
  /** Назва кольору під прицілом: з кількох однакових беремо ту, що є в розв’язку */
  function colorWord(hex) {
    const all = Object.keys(pg.COLORS).filter((n) => pg.COLORS[n] === hex);
    return all.find((n) => String(task?.solution).includes(`"${n}"`)) || all.sort((a, b) => a.length - b.length)[0] || "";
  }

  // =========================================================
  // ЗРАЗОК: записані кадри розв’язку крутяться по колу
  // =========================================================
  function player(win, sim, play = [], pause = 70) {
    const c = win.canvas, frames = sim.frames, me = { dead: false }; if (!frames.length) return me;
    const k = pg.sharp(); win.size(sim.w, sim.h); c.width = sim.w * k; c.height = sim.h * k; const ctx = c.getContext("2d"); ctx.scale(k, k);
    const keys = [...new Set(play.filter((p) => p[1] === "down").map((p) => p[2]))], held = win.q(".pg-held"), caps = win.q(".pg-keys");
    // натиснуті клавіші видно в заголовку: там вони нічого не закривають
    caps.innerHTML = keys.map((k) => `<kbd data-k="${esc(k)}">${KEYCAP[k] || esc(k.toUpperCase())}</kbd>`).join("");
    if (play.some((p) => /move|click|press/.test(p[1]))) { held.hidden = false; held.innerHTML = `<i class="pg-cursor"></i>`; }
    const input = (f) => { for (const [at, what, a, b] of play) if (at === f) {
      if (what === "down" || what === "up") caps.querySelector(`[data-k="${a}"]`)?.classList.toggle("on", what === "down");
      else if (/move|click|press|release/.test(what)) { const m = held.querySelector(".pg-cursor"); m.style.left = `${a / sim.w * 100}%`; m.style.top = `${b / sim.h * 100}%`; if (what !== "move") { m.classList.remove("hit"); void m.offsetWidth; m.classList.add("hit"); } }
    } };
    const show = (f) => { if (f === 0) { ctx.fillStyle = "#000"; ctx.fillRect(0, 0, sim.w, sim.h); caps.querySelectorAll(".on").forEach((k) => k.classList.remove("on")); } input(f); frames[f].forEach((op) => pg.paint(ctx, op)); };
    show(0); if (frames.length < 4) { for (let f = 1; f < frames.length; f++) show(f); return me; }
    let f = 0, next = performance.now(), rest = 0;
    const go = (t) => {
      if (me.dead || !c.isConnected) return;
      if (!c.offsetParent || busy) return void setTimeout(() => requestAnimationFrame(go), 250); // вкладку сховано або учень уже грає сам
      if (t - next > 200) next = t;
      while (next <= t) { next += 1000 / 60; if (rest) { rest--; continue; } f++; if (f >= frames.length) { f = 0; } show(f); if (f === frames.length - 1) rest = pause; }
      requestAnimationFrame(go);
    };
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) { for (let k = 1; k < frames.length; k++) show(k); return me; }
    requestAnimationFrame(go); return me;
  }

  /** Код рядок за рядком: довгий рядок переноситься з відступом, тож видно весь, а не початок */
  function codeLines(host, code) {
    host.replaceChildren(...code.split("\n").map((l) => { const d = document.createElement("div"), n = /^ */.exec(l)[0].length; d.className = "pg-ln"; d.style.setProperty("--in", n); window.CodeMirror?.runMode ? CodeMirror.runMode(l.trim() || " ", "python", d) : d.textContent = l; return d; }));
  }

  /**
   * Приклад у теорії: <div class="pg-ex" data-w data-h>код</div> → код і поруч те, що він малює.
   * З data-init це рух: код — тіло циклу, а події, flip() і tick() додаємо самі й лише згадуємо.
   */
  function examples(root, theme) {
    root.querySelectorAll("code").forEach((c) => c.classList.toggle("long", c.textContent.length > 26));
    root.querySelectorAll(".code-box").forEach((box) => { if (!box.closest(".pg-ex")) codeLines(box, box.textContent); });
    root.querySelectorAll(".pg-ex").forEach((box) => {
      const body = box.textContent.trim(), w = +box.dataset.w || 300, h = +box.dataset.h || 200, frames = +box.dataset.frames || 1, init = box.dataset.init;
      const pad = (s) => s.split("\n").map((l) => l && "    " + l).join("\n"), code = init === undefined ? body : `${init}\nwhile running:\n${pad(body)}`;
      box.innerHTML = `<div class="code-box cm-s-${theme}"></div><div class="pg-ex__w"></div>`;
      codeLines(box.firstElementChild, code);
      const win = makeWindow(box.lastElementChild, { title: "", cls: "mini" }); win.size(w, h); win.grid(box.dataset.grid !== "0"); win.clear();
      const all = init !== undefined ? `import pygame\npygame.init()\nscreen = pygame.display.set_mode((${w}, ${h}))\n${init}\nwhile True:\n${pad(body)}\n    pygame.display.flip()` : /import pygame/.test(code) ? code : `import pygame\npygame.init()\nscreen = pygame.display.set_mode((${w}, ${h}))\n${box.dataset.bg ? `screen.fill("${box.dataset.bg}")\n` : ""}${code}\npygame.display.flip()`;
      pg.simulate(all, { frames }).then((sim) => { if (box.isConnected) players.push(player(win, sim)); });
    });
  }

  // =========================================================
  // ВІКНО УЧНЯ
  // =========================================================
  function ensureStage() {
    if (stage?.host.isConnected) return stage;
    const card = document.querySelector("#view-lesson .term-card"), host = document.createElement("div");
    host.id = "pgStage"; card.prepend(host);
    host.innerHTML = `<div class="pg-slot"></div>
      <div class="pg-won" hidden><span><i class="ri-checkbox-circle-fill"></i> Усе правильно!</span> <em></em><button type="button" data-pg="next">Далі <i class="ri-arrow-right-line"></i></button></div>
      <div class="pg-pad" hidden>${[["ArrowLeft", "←"], ["ArrowRight", "→"], ["ArrowUp", "↑"], ["ArrowDown", "↓"], ["Space", "Пробіл"]].map(([c, t]) => `<button type="button" data-key="${c}">${t}</button>`).join("")}</div>
      <div class="pg-bar">
        <button type="button" data-pg="grid" aria-pressed="false" title="Показати координати"><i class="ri-grid-line"></i> Сітка</button>
        <button type="button" data-pg="full" title="На весь екран"><i class="ri-fullscreen-line"></i></button>
        <span></span>
        <button type="button" data-pg="png" title="Зберегти малюнок як картинку"><i class="ri-image-line"></i> Картинка</button>
        <button type="button" data-pg="save" title="Завантажити програму, щоб запустити на комп’ютері"><i class="ri-download-2-line"></i> Забрати гру</button>
      </div>`;
    stage = makeWindow(host.firstElementChild, { title: "pygame window", close: true }); stage.host = host; const { view } = stage, $ = (s) => host.querySelector(s);
    document.addEventListener("fullscreenchange", () => pg.resharp());
    view.tabIndex = 0; view.setAttribute("aria-label", "Вікно гри");

    host.addEventListener("click", async (e) => {
      const b = e.target.closest("button"); if (!b) return;
      if (b.classList.contains("pg-x")) return closeWindow();
      const a = b.dataset.pg;
      if (a === "grid") { const on = b.getAttribute("aria-pressed") !== "true"; store.set("grid", on ? 1 : 0); setGrid(on); }
      else if (a === "full") { $(".pg-win").requestFullscreen?.().then(() => view.focus()).catch(() => {}); }
      else if (a === "png") stage.canvas.toBlob((x) => x && pgPack.download(`${task?.title.replace(/[^\p{L}\p{N} ]/gu, "").trim() || "малюнок"}.png`, x));
      else if (a === "save") { const f = await pgPack.pack(cm.getValue(), task?.title); pgPack.download(f.name, f.blob); }
      else if (a === "next") { pg.stop(); goNext?.(); }
    });

    // клавіатура — лише коли вибрано вікно гри, щоб не заважати писати код
    view.addEventListener("keydown", (e) => { if (!busy || e.code === "Tab" || e.ctrlKey || e.metaKey) return; if (pg.key(e.code, true)) e.preventDefault(); });
    view.addEventListener("keyup", (e) => { pg.key(e.code, false); });
    view.addEventListener("focus", () => { if (busy) stage.note(""); });
    view.addEventListener("blur", () => { pg.releaseAll(); if (busy && stage.usesKeys) stage.note(`<button type="button" class="pg-focus"><i class="ri-cursor-line"></i> Клацни по вікну, щоб керувати</button>`); });
    const act = (what) => (e) => { if (!busy) return; const [x, y] = stage.at(e); pg.mouse(what, x, y, [1, 2, 3][e.button] || 1); if (what === "down") { view.setPointerCapture?.(e.pointerId); if (stage.usesMouse) e.preventDefault(); view.focus({ preventScroll: true }); } };
    view.addEventListener("pointermove", act("move")); view.addEventListener("pointerdown", act("down")); view.addEventListener("pointerup", act("up"));
    view.addEventListener("contextmenu", (e) => { if (busy) e.preventDefault(); });
    const pad = $(".pg-pad"), hold = (e, down) => { const b = e.target.closest("[data-key]"); if (!b) return; e.preventDefault(); b.classList.toggle("on", down); pg.key(b.dataset.key, down); };
    pad.addEventListener("pointerdown", (e) => { e.target.setPointerCapture?.(e.pointerId); hold(e, true); }); ["pointerup", "pointercancel"].forEach((n) => pad.addEventListener(n, (e) => hold(e, false))); pad.addEventListener("contextmenu", (e) => e.preventDefault());
    return stage;
  }

  function setGrid(on) {
    stage?.host.querySelector('[data-pg="grid"]').setAttribute("aria-pressed", on);
    stage?.grid(on); document.querySelectorAll("#pgSample .pg-view").forEach((v) => v.classList.toggle("has-grid", on));
  }

  /** ✕ надсилає програмі подію QUIT — рівно те саме, що й на комп’ютері */
  function closeWindow() {
    if (!busy) return;
    const id = turn; pg.quitEvent();
    setTimeout(() => { if (busy && id === turn) stage.note(`<p><b>Програма не слухає ✕</b>У циклі немає перевірки pygame.QUIT. Натисни «Зупинити».</p>`); }, 900);
  }

  /** Чи показуємо сторінку завдання для pygame. Викликається для кожного завдання всіх курсів */
  function mount({ on, task: t, cm: editor, theme }) {
    close(); const ws = document.getElementById("ws"); ws?.classList.toggle("is-pg", on); ws?.classList.toggle("has-free", on && t.sample === false);
    if (stage) stage.host.hidden = !on;
    const pre = document.getElementById("lessonExpected"); let box = document.getElementById("pgSample");
    if (!on) { if (box) box.hidden = true; return; }
    task = t; cm = editor; ensureStage(); stage.host.hidden = false; stage.host.dataset.state = ""; stage.view.blur(); stage.size(600, 400); stage.clear(); stage.quiet = false;
    stage.host.querySelector(".pg-title b").textContent = "pygame window"; stage.note(`<p>Тут з’явиться вікно твоєї програми</p>`);
    stage.host.querySelector(".pg-won").hidden = stage.host.querySelector(".pg-pad").hidden = true;
    stage.host.querySelector('[data-pg="png"]').hidden = !!t.demo;

    if (!box) { box = document.createElement("div"); box.id = "pgSample"; pre.before(box); }
    pre.style.display = "none"; box.hidden = false; box.innerHTML = "";
    if (t.sample !== false && t.solution) {
      const win = makeWindow(box, { title: t.demo ? "Так має працювати" : "Так має вийти" }); win.clear(); const d = t.demo || {};
      pg.simulate(t.solution, { frames: d.frames || 2, play: d.play || [], pilot: d.pilot, seed: d.seed }).then((sim) => { if (task === t && box.isConnected) players.push(player(win, sim, d.pilot ? sim.log : d.play)); });
    }
    const pref = store.get("grid"); setGrid(t.grid ? pref !== "0" : pref === "1");
    examples(document.getElementById("lessonContent"), theme);
  }

  /** Перевірка перед показом: програму проганяє рушій без вікна, набагато швидше, ніж у житті */
  async function check(t, code) {
    pg.stop(); const s = ensureStage(); s.host.querySelector(".pg-won").hidden = true;
    const run = await pgChecks.run(t, code), e = run.exec;
    if (!e.ok && task === t) { s.clear(); s.host.dataset.state = ""; s.note(`<p><b>${e.flips ? "Програма зупинилась" : "Вікно не відкрилось"}</b>${e.errorLine ? `Помилка в рядку ${e.errorLine}. ` : ""}Пояснення — нижче.</p>`); }
    return run;
  }

  /**
   * Малюнок збирають по фігурі й щоразу дивляться, що вийшло. Якщо правильного побільшало
   * або учень просто глянув на початкову програму — це не невдала спроба.
   */
  function progressed(t, code, run) {
    const score = (run.results || []).reduce((s, r) => s + (r.pass ? 100 : r.meta?.done || 0), 0);
    if (best.id !== t.id) best = { id: t.id, score: 0 };
    const up = !!run.exec?.ok && score > best.score; best.score = Math.max(best.score, score);
    return up || code.trim() === String(t.starter || "").trim();
  }

  /**
   * Запускає програму у вікні після перевірки.
   * @param {string} code
   * @param {{btn:HTMLElement, print:Function, status:Function, onError:Function}} o
   */
  async function play(code, o) {
    const id = ++turn, s = ensureStage(); busy = true;
    s.usesKeys = /pygame\.key\b|KEYDOWN|KEYUP|\bK_/.test(code); s.usesMouse = /pygame\.mouse|MOUSE/.test(code); s.quiet = s.usesMouse; s.view.classList.toggle("by-mouse", s.usesMouse); s.q(".pg-aim").hidden = true;
    s.host.dataset.state = "run"; s.note(""); s.clear(); s.view.classList.remove("no-cursor"); s.host.querySelector(".pg-won").hidden = true;
    s.host.querySelector(".pg-pad").hidden = !(s.usesKeys && matchMedia("(pointer: coarse)").matches);
    o.btn.dataset.running = "1"; o.btn.innerHTML = `<i class="ri-stop-circle-line"></i> Зупинити`; o.status("Працює");
    if (s.usesKeys || s.usesMouse) s.view.focus({ preventScroll: true });
    let lines = 0;
    const r = await pg.live(code, {
      canvas: s.canvas, onOpen: (w, h) => { if (w !== s.w || h !== s.h) s.size(w, h); }, onCaption: (t) => { s.host.querySelector(".pg-title b").textContent = t; },
      onCursor: (on) => s.view.classList.toggle("no-cursor", !on), onSound: (n, v) => pgPack.sound(n, v),
      onPrint: (t) => { if (lines < 300) o.print(t); else if (lines === 300) o.print("\n… далі не показую: рядків забагато\n"); lines += (t.match(/\n/g) || []).length; }
    });
    if (id !== turn) return;
    busy = false; s.host.dataset.state = "end"; s.quiet = false; s.host.querySelector(".pg-pad").hidden = true;
    o.btn.dataset.running = "0"; o.btn.innerHTML = `<i class="ri-play-fill"></i> Запустити`; o.status(r.stopped ? "Зупинено" : "Готово");
    if (!r.ok && !r.stopped) { s.note(`<p><b>Програма зупинилась</b>Помилка в рядку ${r.errorLine ?? "?"}. Пояснення — нижче.</p>`); o.onError({ ok: false, error: r.error, errorLine: r.errorLine, stdout: r.stdout, friendly: r.uk ? { short: r.uk.short, help: r.uk.help || "", tip: r.uk.tip || "" } : null }); }
    else if (r.flips > 2) s.note(`<p><b>${r.stopped ? "Гру зупинено" : "Вікно закрито"}</b>Щоб почати знову, натисни «Запустити».</p>`);
  }

  /**
   * Завдання виконано: смужка під вікном не закриває гри, тож можна ще пограти й піти далі, коли схочеться
   * @param {{text?:string, next:Function}} o  text — що дістав учень («+60 XP»)
   */
  function won({ text = "", next }) {
    const box = ensureStage().host.querySelector(".pg-won");
    goNext = next; box.querySelector("em").textContent = text; box.hidden = false;
  }

  /** Учень пішов зі сторінки */
  function close() {
    turn++; busy = false; goNext = null; pg.stop(); players.forEach((p) => { p.dead = true; }); players = [];
    if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {});
  }

  return { mount, play, won, progressed, close, stop: () => pg.stop(), check, isBusy: () => busy };
})();
