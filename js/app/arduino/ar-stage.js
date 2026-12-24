window.App = window.App || {};

/**
 * ar-stage.js — курс Arduino на сторінці завдання: жива плата праворуч, зразок над умовою, приклади в теорії.
 * Кнопки натискаються мишкою, пальцем або клавішами 1, 2, 3…, крутилка й відстань — повзунком чи просто на малюнку.
 * Мова й плата — ar-engine.js, малюнок — ar-draw.js, перевірка — ar-checks.js.
 */
window.App.arLesson = (function () {
  "use strict";

  const { ar, arDraw, arChecks, pgPack } = window.App;
  const esc = (s) => String(s ?? "").replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");
  const store = { get: (k) => { try { return localStorage.getItem("ar_" + k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem("ar_" + k, v); } catch { /* приватний режим */ } } };
  const DIALS = { pot: ["Крутилка", 0, 1023, ""], light: ["Світло", 0, 1023, ""], sonar: ["Відстань", 2, 120, " см"] };
  const EMPTY = "void setup() {} void loop() {}";
  /** Готові функції робота й датчика відстані — для прикладів у теорії */
  const READY = "\nvoid motors(int l, int r) { digitalWrite(7, l > 0); digitalWrite(8, l < 0); analogWrite(5, abs(l)); digitalWrite(9, r > 0); digitalWrite(10, r < 0); analogWrite(6, abs(r)); }\nint distance() { digitalWrite(12, HIGH); delayMicroseconds(10); digitalWrite(12, LOW); return pulseIn(11, HIGH) / 58; }";
  const NEAR = (p) => `\nint distance() { digitalWrite(${p.trig}, HIGH); delayMicroseconds(10); digitalWrite(${p.trig}, LOW); return pulseIn(${p.echo}, HIGH) / 58; }`;

  let task = null, cm = null, stage = null, now = null, busy = false, turn = 0, goNext = null, mini = [], best = { id: "", score: 0 }, edited = null, runBtn = null;

  /** П’єзопищалка: один тихий писклявий голос на всю сторінку */
  const beep = (() => {
    let ctx, osc, gain;
    return (f) => {
      try {
        if (!ctx) { if (!f) return; ctx = new AudioContext(); osc = ctx.createOscillator(); gain = ctx.createGain(); osc.type = "square"; gain.gain.value = 0; osc.connect(gain).connect(ctx.destination); osc.start(); }
        if (f) { ctx.resume(); osc.frequency.setValueAtTime(f, ctx.currentTime); } gain.gain.setTargetAtTime(f ? .045 : 0, ctx.currentTime, .004);
      } catch { /* без звуку теж можна */ }
    };
  })();

  /** Код рядок за рядком: довгий переноситься з відступом, тож видно весь */
  function codeLines(host, code) {
    host.replaceChildren(...code.split("\n").map((l) => { const d = document.createElement("div"); d.className = "pg-ln"; d.style.setProperty("--in", /^ */.exec(l)[0].length); window.CodeMirror?.runMode ? CodeMirror.runMode(l.trim() || " ", "text/x-c++src", d) : d.textContent = l; return d; }));
  }

  // =========================================================
  // ЗРАЗОК І ПРИКЛАДИ: маленька плата, що працює сама
  // =========================================================
  /** @param {{code:string, circuit:any, world?:object, play?:Array, ms?:number, title?:string}} o */
  function show(host, { code, circuit, world, play = [], ms, title = "", serial = false }) {
    const parts = ar.parts(circuit), noisy = parts.some((p) => p.type === "buzzer"), end = Math.max(0, ...play.map((p) => p[0] + (p[3] || 0)));
    host.innerHTML = `<div class="pg-win ar-win ${title ? "" : "mini"}"><div class="pg-title"><b>${esc(title)}</b>${noisy ? `<button type="button" class="ar-ear" aria-pressed="false" title="Увімкнути звук"><i class="ri-volume-mute-line"></i> Послухати</button>` : ""}</div><div class="pg-view"></div>${serial ? `<pre class="ar-out"></pre>` : ""}</div>`;
    const scene = arDraw.scene(host.querySelector(".pg-view"), { circuit: parts, world, mini: true }), ear = host.querySelector(".ar-ear"), out = host.querySelector(".ar-out"); let loud = false, rows = [], looked = 0, seen = true;
    // чи видно зразок на екрані: перевіряємо зрідка, щоб не змушувати браузер рахувати розміри щокадру
    const visible = () => { const t = performance.now(); if (t - looked > 300) { looked = t; const r = host.offsetParent && !document.hidden ? host.getBoundingClientRect() : null; seen = !!r && r.bottom > 0 && r.top < innerHeight; } return seen || loud; };
    const me = ar.live(code, {
      circuit: parts, world, play, loopMs: ms || (play.length ? end + 1500 : 0), visible,
      onFrame: scene.update, onReset: () => { scene.reset(); rows = []; if (out) out.textContent = ""; }, onSound: (f) => loud && beep(f),
      onSerial: (s) => { if (!out) return; rows = ((rows.join("\n")) + s).split("\n").slice(-3 - s.endsWith("\n")); out.textContent = rows.join("\n"); }
    });
    scene.update(ar.simulate(EMPTY, { circuit: parts, world, ms: 1 }).board); // перший кадр: робот одразу на старті, а не в кутку поля
    if (me.failed) { console.error("[arduino] зразок не працює", me.error); return; }
    if (ear) ear.onclick = () => { loud = !loud; mini.forEach((m) => m.hush?.(m === me)); ear.setAttribute("aria-pressed", loud); ear.innerHTML = loud ? `<i class="ri-volume-up-line"></i> Тихіше` : `<i class="ri-volume-mute-line"></i> Послухати`; if (loud) me.restart(); else beep(0); };
    me.hush = (keep) => { if (!keep && loud) ear.click(); }; mini.push(me);
  }

  /**
   * Приклад у теорії: <div class="ar-ex" data-parts="led:13:red" data-play="[[500,&quot;b1&quot;,1]]">код loop()</div>
   * Ніжки налаштовуємо самі; що треба зробити один раз — у data-setup, змінні — у data-top.
   */
  function examples(root, theme) {
    root.querySelectorAll("code").forEach((c) => c.classList.toggle("long", c.textContent.length > 26));
    root.querySelectorAll(".code-box").forEach((box) => { if (!box.closest(".ar-ex")) codeLines(box, box.textContent); });
    root.querySelectorAll(".ar-ex").forEach((box) => {
      box.classList.add("pg-ex");
      const { parts, top = "", setup = "", play, ms, serial, world } = box.dataset, body = box.textContent.replace(/^\n+|\s+$/g, ""), list = ar.parts(parts);
      const modes = list.flatMap((p) => p.type === "led" ? [`pinMode(${p.pin}, OUTPUT);`] : p.type === "rgb" ? p.pins.map((q) => `pinMode(${q}, OUTPUT);`) : p.type === "button" ? [`pinMode(${p.pin}, INPUT_PULLUP);`] : p.type === "sonar" ? [`pinMode(${p.trig}, OUTPUT);`] : []).join(" ");
      const robot = parts === "robot", code = (/void\s+loop/.test(body) ? body.replace(/^/, /void\s+setup/.test(body) ? "" : `void setup() { ${modes} }\n`) : `${top}\nvoid setup() { ${robot ? "for (int p = 5; p <= 12; p++) if (p != 11) pinMode(p, OUTPUT);" : modes} ${setup} }\nvoid loop() {\n${body}\n}`) + (robot ? READY : list.filter((p) => p.type === "sonar").map(NEAR).join(""));
      box.innerHTML = `<div class="code-box cm-s-${theme}"></div><div class="pg-ex__w"></div>`; codeLines(box.firstElementChild, body);
      if (list.length) show(box.lastElementChild, { code, circuit: list, world: world && JSON.parse(world), play: play ? JSON.parse(play) : [], ms: +ms || 0, serial: serial !== undefined }); else box.lastElementChild.remove();
    });
  }

  // =========================================================
  // ПЛАТА УЧНЯ
  // =========================================================
  function ensureStage() {
    if (stage?.host.isConnected) return stage;
    const card = document.querySelector("#view-lesson .term-card"), host = document.createElement("div");
    host.id = "arStage"; host.className = "pg-stage"; card.prepend(host);
    host.innerHTML = `<div class="pg-slot"><div class="pg-win ar-win">
        <div class="pg-title"><i class="ri-cpu-line"></i><b></b><span class="ar-tip"></span></div>
        <div class="ar-body"><div class="pg-view" tabindex="0" aria-label="Плата"><div class="ar-scene"></div><div class="pg-note" hidden></div></div>
          <div class="ar-mon" hidden><div class="ar-mon__h"><i class="ri-terminal-box-line"></i> Монітор порту</div><pre></pre><form hidden><input type="text" autocomplete="off" aria-label="Надіслати на плату" placeholder="Надіслати…"><button type="submit" title="Надіслати"><i class="ri-send-plane-2-line"></i></button></form></div></div>
        <div class="ar-ins"></div></div></div>
      <div class="pg-won" hidden><span><i class="ri-checkbox-circle-fill"></i> Усе правильно!</span> <em></em><button type="button" data-ar="next">Далі <i class="ri-arrow-right-line"></i></button></div>
      <div class="pg-bar">
        <button type="button" data-ar="wires" aria-pressed="false" title="Що з чим з’єднати на справжній платі"><i class="ri-plug-line"></i> Підключення</button>
        <button type="button" data-ar="sound" aria-pressed="true" title="Звук"><i class="ri-volume-up-line"></i></button>
        <button type="button" data-ar="full" title="На весь екран"><i class="ri-fullscreen-line"></i></button>
        <span></span>
        <button type="button" data-ar="save" title="Завантажити скетч для Arduino IDE"><i class="ri-download-2-line"></i> Забрати скетч</button>
      </div>
      <div class="ar-wires" hidden></div>`;
    const $ = (s) => host.querySelector(s), view = $(".pg-view");
    stage = { host, view, $, values: {}, idle: null, scene: null, note(html) { $(".pg-note").hidden = !html; $(".pg-note").innerHTML = html || ""; } };

    host.addEventListener("click", (e) => {
      const b = e.target.closest("[data-ar]"), a = b?.dataset.ar; if (!a) return;
      if (a === "wires") { const on = b.getAttribute("aria-pressed") !== "true"; b.setAttribute("aria-pressed", on); $(".ar-wires").hidden = !on; }
      else if (a === "sound") setSound(b.getAttribute("aria-pressed") !== "true");
      else if (a === "full") $(".pg-win").requestFullscreen?.().then(() => view.focus()).catch(() => {});
      else if (a === "save") pgPack.download(fileName(), new Blob([sketch(cm.getValue())], { type: "text/plain;charset=utf-8" }));
      else if (a === "next") { halt(); goNext?.(); }
    });

    // ---------- кнопки, крутилка, рука перед датчиком ----------
    const press = (id, on) => { stage.values[id] = on; (now?.board || stage.idle).inputs[id] = on; if (!busy) draw(); };
    let held = null;
    view.addEventListener("pointerdown", (e) => {
      const b = e.target.closest("[data-press]"), t = e.target.closest("[data-turn]"); if (!b && !t) return;
      e.preventDefault(); view.setPointerCapture?.(e.pointerId); view.focus({ preventScroll: true });
      if (b) { held = { id: b.dataset.press }; press(held.id, 1); }
      else { const id = t.dataset.turn, part = stage.parts.find((p) => (p.id || p.type) === id), [, lo, hi] = DIALS[part.type], k = 600 / view.clientWidth; held = { id, turn: true, x: e.clientX, y: e.clientY, from: stage.values[id], lo, hi, k: t.dataset.scale ? k * t.dataset.scale : k * 5 }; }
    });
    view.addEventListener("touchstart", (e) => { if (e.target.closest("[data-press], [data-turn]")) e.preventDefault(); }, { passive: false }); // палець тисне кнопку, а не гортає сторінку
    view.addEventListener("pointermove", (e) => { if (held?.turn) setDial(held.id, Math.max(held.lo, Math.min(held.hi, Math.round(held.from + (e.clientX - held.x - (held.k > 3 ? e.clientY - held.y : 0)) * held.k)))); });
    ["pointerup", "pointercancel", "lostpointercapture"].forEach((n) => view.addEventListener(n, () => { if (held && !held.turn) press(held.id, 0); held = null; }));
    const byKey = (e) => { const n = e.code === "Space" ? 1 : +(/^(?:Digit|Numpad)([1-9])$/.exec(e.code) || [])[1]; return n && !e.ctrlKey && !e.metaKey ? view.querySelectorAll("[data-press]")[n - 1]?.dataset.press : null; };
    view.addEventListener("keydown", (e) => { const id = byKey(e); if (id) { e.preventDefault(); if (!e.repeat) press(id, 1); } });
    view.addEventListener("keyup", (e) => { const id = byKey(e); if (id) press(id, 0); });
    view.addEventListener("blur", () => Object.keys(stage.values).forEach((id) => { if (stage.parts?.some((p) => p.type === "button" && p.id === id) && stage.values[id]) press(id, 0); }));
    $(".ar-ins").addEventListener("input", (e) => setDial(e.target.dataset.in, +e.target.value));
    $(".ar-mon form").addEventListener("submit", (e) => { e.preventDefault(); const i = e.target.querySelector("input"); if (i.value) now?.send(i.value); i.value = ""; });
    return stage;
  }

  function setDial(id, v) {
    const s = stage, i = s.$(`[data-in="${id}"]`); s.values[id] = v; (now?.board || s.idle).inputs[id] = v;
    if (i) { i.value = v; i.nextElementSibling.textContent = v + i.dataset.unit; } if (!busy) draw();
  }
  function setSound(on) { store.set("sound", on ? 1 : 0); const b = stage.$('[data-ar="sound"]'); b.setAttribute("aria-pressed", on); b.firstElementChild.className = on ? "ri-volume-up-line" : "ri-volume-mute-line"; if (!on) beep(0); }
  const draw = () => { stage.scene.update(stage.idle); hud(stage.idle); };

  /** Показники робота: сила моторів, відстань, датчики лінії */
  function hud(B) {
    const box = stage.$(".ar-hud"), W = B.world; if (!box || !W) return;
    const r = W.robot, power = (en, a, b) => { const k = (B.modes[a] === 1 && B.out[a] ? 1 : 0) - (B.modes[b] === 1 && B.out[b] ? 1 : 0); return k * B.level(en); };
    const set = (n, v) => { const e = box.querySelector(`[data-h="${n}"]`); if (e && e.textContent !== v) e.textContent = v; };
    set("l", String(power(r.ena, r.in1, r.in2))); set("r", String(power(r.enb, r.in3, r.in4))); const d = Math.round(W.distance()); set("d", d > 400 ? "—" : `${d} см`);
    if (box.querySelector('[data-h="n"]')) set("n", `${W.black(-1) ? "чорне" : "біле"} / ${W.black(1) ? "чорне" : "біле"}`);
  }

  /** Деталі, які справді потрібні завданню: робот без лінії обходиться й без датчиків лінії */
  const needed = (t) => ar.parts(t?.circuit).map((p) => { if (p.type !== "robot") return p; const q = { ...p }, W = t.world || {}; if (!/distance|pulseIn/.test(t.starter + t.solution)) delete q.trig; if (!W.line && !W.ring) delete q.lineL; return q; });

  /** Стіл для нового завдання */
  function lay(t) {
    const s = ensureStage(), parts = s.parts = ar.parts(t.circuit), robot = parts.some((p) => p.type === "robot"), dials = parts.filter((p) => DIALS[p.type]), W = t.world || {};
    s.values = Object.fromEntries(dials.map((p) => [p.id || p.type, p.value ?? 512]));
    s.scene = arDraw.scene(s.$(".ar-scene"), { circuit: parts, world: t.world, mini: matchMedia("(max-width: 560px)").matches }); // на телефоні — деталі крупним планом
    s.idle = ar.simulate(EMPTY, { circuit: parts, world: t.world, ms: 1 }).board;
    s.$(".pg-title b").textContent = robot ? "Поле робота" : "Arduino Uno"; s.$(".pg-title i").className = robot ? "ri-robot-2-line" : "ri-cpu-line";
    const n = parts.filter((p) => p.type === "button").length; s.$(".ar-tip").textContent = n ? `натискай мишкою або ${n > 1 ? `клавішами 1–${n}` : "клавішею 1"}` : "";
    s.$(".ar-ins").innerHTML = robot
      ? `<div class="ar-hud"><span>Лівий мотор <b data-h="l">0</b></span><span>Правий <b data-h="r">0</b></span>${/distance|pulseIn/.test(t.starter + t.solution) ? `<span>Попереду <b data-h="d">—</b></span>` : ""}${W.line || W.ring ? `<span>Під датчиками <b data-h="n">—</b></span>` : ""}</div>`
      : dials.map((p) => { const [name, lo, hi, unit] = DIALS[p.type], id = p.id || p.type; return `<label class="ar-in"><span>${name}</span><input type="range" min="${lo}" max="${hi}" value="${s.values[id]}" data-in="${esc(id)}" data-unit="${unit}"><output>${s.values[id]}${unit}</output></label>`; }).join("");
    s.$(".ar-wires").innerHTML = `<ul>${arDraw.wiring(needed(t)).map(([a, b]) => `<li><b>${esc(a)}</b> ${esc(b)}</li>`).join("")}</ul>`; s.$(".ar-wires").hidden = true; s.$('[data-ar="wires"]').setAttribute("aria-pressed", "false");
    s.$('[data-ar="sound"]').hidden = !parts.some((p) => p.type === "buzzer"); setSound(store.get("sound") !== "0");
    s.host.classList.toggle("has-ins", !!s.$(".ar-ins").firstElementChild); s.$(".pg-won").hidden = true; s.note(""); s.host.dataset.state = ""; monitor(/Serial/.test(t.starter + t.solution)); draw();
  }
  function monitor(on, ask = false) { const m = stage.$(".ar-mon"); m.hidden = !on; m.querySelector("form").hidden = !ask; m.querySelector("pre").textContent = ""; stage.host.classList.toggle("has-mon", on); }

  /** Чи показуємо сторінку завдання з платою. Викликається для кожного завдання всіх курсів */
  function mount({ on, task: t, cm: editor, theme }) {
    close(); if (stage) stage.host.hidden = !on;
    const pre = document.getElementById("lessonExpected"); let box = document.getElementById("arSample");
    if (!on) { if (box) box.hidden = true; return; }
    task = t; cm = editor; ensureStage().host.hidden = false; lay(t);
    if (!box) { box = document.createElement("div"); box.id = "arSample"; box.className = "pg-sample"; pre.before(box); }
    pre.style.display = "none"; box.hidden = false; box.innerHTML = "";
    if (t.sample !== false && t.solution) { const d = t.demo || {}; show(box, { title: "Так має працювати", code: t.solution, circuit: t.circuit, world: d.world || t.world, play: d.play, ms: d.ms, serial: /Serial/.test(t.solution) }); }
    examples(document.getElementById("lessonContent"), theme);
  }

  async function check(t, code) {
    halt(); const s = ensureStage(); s.$(".pg-won").hidden = true; s.note("");
    const run = arChecks.run(t, code), e = run.exec;
    if (!e.ok && task === t) { draw(); s.host.dataset.state = ""; s.note(`<p><b>${e.compile ? "Скетч не завантажився" : "Плата зупинилась"}</b>${e.errorLine ? `Помилка в рядку ${e.errorLine}. ` : ""}Пояснення — нижче.</p>`); }
    return run;
  }

  /** Складне збирають крок за кроком: якщо правильного побільшало, це не невдала спроба */
  function progressed(t, code, run) {
    const score = (run.results || []).reduce((s, r) => s + (r.pass ? 100 : r.meta?.done || 0), 0);
    if (best.id !== t.id) best = { id: t.id, score: 0 };
    const up = !!run.exec?.ok && score > best.score + 4; best.score = Math.max(best.score, score);
    return up || code.trim() === String(t.starter || "").trim();
  }

  /** Скетч працює на платі, доки його не зупинять. Змінив код — кнопка знову «Запустити», як завантаження на справжню плату */
  function play(code, o) {
    const id = ++turn, s = ensureStage(); stopLive(); mini.forEach((m) => m.hush?.()); busy = true; runBtn = o.btn;
    const uses = ar.compile(code).uses, parts = s.parts.map((p) => (p.id || p.type) in s.values && p.type !== "button" ? { ...p, value: s.values[p.id || p.type] } : p); let text = "", fresh = false, last = 0;
    s.host.dataset.state = "run"; s.note(""); s.scene.reset(); if (s.$(".ar-mon").hidden && uses.has("Serial")) monitor(true); monitor(!s.$(".ar-mon").hidden, uses.has("ask"));
    label(true); o.status("Працює"); if (parts.some((p) => p.type === "button")) s.view.focus({ preventScroll: true });
    const pre = s.$(".ar-mon pre");
    now = ar.live(code, {
      circuit: parts, world: task.world, seed: 1 + Math.floor(Math.random() * 1e6),
      onFrame: (B) => { s.scene.update(B); if (fresh) { fresh = false; const down = pre.scrollHeight - pre.scrollTop - pre.clientHeight < 30; pre.textContent = text; if (down) pre.scrollTop = pre.scrollHeight; } if (performance.now() - last > 90) { last = performance.now(); hud(B); } },
      onSerial: (x) => { text += x; fresh = true; if (text.length > 9000) text = text.slice(-6000).replace(/^[^\n]*\n/, ""); }, onSound: (f) => beep(f && store.get("sound") !== "0" ? f : 0),
      onError: (e) => { if (id !== turn) return; halt(); s.note(`<p><b>Плата зупинилась</b>Помилка в рядку ${e.errorLine ?? "?"}. Пояснення — нижче.</p>`); o.onError(e); }
    });
    edited = () => { label(false); cm.off("change", edited); edited = null; }; cm.on("change", edited);
  }
  function label(on) { if (!runBtn) return; runBtn.dataset.running = on ? "1" : "0"; runBtn.innerHTML = on ? `<i class="ri-stop-circle-line"></i> Зупинити` : `<i class="ri-play-fill"></i> Запустити`; }

  function stopLive() { now?.stop?.(); now = null; beep(0); if (edited) { cm.off("change", edited); edited = null; } }
  /** Плату вимкнули з розетки: усе гасне */
  function halt() {
    if (!busy) return; const W = now?.board?.world; stopLive(); busy = false; label(false); stage.host.dataset.state = "end";
    stage.idle = ar.simulate(EMPTY, { circuit: stage.parts, world: task.world, ms: 1 }).board; Object.assign(stage.idle.inputs, stage.values); if (W) { stage.idle.world = W; W.B = stage.idle; } draw();
  }

  /** Завдання виконано: смужка під платою, а сама плата працює далі */
  function won({ text = "", next }) { const box = ensureStage().$(".pg-won"); goNext = next; box.querySelector("em").textContent = text; box.hidden = false; }

  /** Учень пішов зі сторінки */
  function close() { turn++; stopLive(); busy = false; goNext = null; mini.forEach((m) => m.stop()); mini = []; if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {}); }

  // =========================================================
  // СКЕТЧ ДЛЯ СПРАВЖНЬОЇ ПЛАТИ
  // =========================================================
  const LATIN = { а: "a", б: "b", в: "v", г: "h", ґ: "g", д: "d", е: "e", є: "ie", ж: "zh", з: "z", и: "y", і: "i", ї: "i", й: "i", к: "k", л: "l", м: "m", н: "n", о: "o", п: "p", р: "r", с: "s", т: "t", у: "u", ф: "f", х: "kh", ц: "ts", ч: "ch", ш: "sh", щ: "shch", ю: "iu", я: "ia" };
  const plain = (s) => String(s || "").replace(/[^\p{L}\p{N} ’'-]/gu, "").trim();
  /** Arduino IDE просить латиницю й без пропусків */
  const fileName = () => `${plain(task?.title).toLowerCase().replace(/[а-яґєії]/g, (c) => LATIN[c] ?? "").replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "") || "sketch"}.ino`;
  const sketch = (code) => `// ${plain(task?.title)} — Stratium Academy\n//\n// Підключення:\n${arDraw.wiring(needed(task)).map(([a, b]) => `//   ${a}: ${b}`).join("\n")}\n\n${String(code).trim()}\n`;

  return { mount, play, won, progressed, close, stop: halt, check, isBusy: () => busy, sketch };
})();
