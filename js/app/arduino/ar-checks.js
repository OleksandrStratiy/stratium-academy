window.App = window.App || {};

/**
 * ar-checks.js — перевірка завдань курсу Arduino.
 * Скетч учня й розв’язок працюють на однаковій віртуальній платі з тими самими натисканнями,
 * а порівнюємо те, що ВИДНО Й ЧУТНО: коли й скільки світить кожен світлодіод, які звучать ноти, де зупинився робот.
 * Як саме написано код — неважливо.
 *
 * Види перевірок у завданні (tests):
 *   arLed    {ms, pins?, play?, react?, mode?, tol?, at?}  світлодіоди. Без play порівнюємо ритм (хто, коли й скільки світить),
 *            з play — що світить після кожного натискання; mode:"rhythm" — і тривалість кроків теж;
 *            limits — дозволена тривалість кроку [від, до], why — що сказати про цей крок
 *   arTone   {…те саме}   ноти на п’єзопищалці
 *   arServo  {…те саме}   кут сервомотора
 *   arFade   {ms, pin}    яскравість плавно росте й спадає
 *   arSerial {ms, play?, lines?, last?}   монітор порту: рядки як у зразку; last — останнє число після кожної зміни
 *   arRobot  {ms, reach?, visit?, stop?, noHit?, far?, laps?, push?, gap?, worlds?}   що зробив робот на полі
 * У кожної можуть бути name, say (порада, якщо перевірка не має своєї) і only (показати лише say).
 */
window.App.arChecks = (function () {
  "use strict";

  const { ar, arDraw } = window.App, { pinOf, pinName } = ar, { WORD, PAINT } = arDraw;
  const refs = new Map(); // прогони розв’язку: ті самі для всіх спроб
  const yes = () => ({ pass: true, reason: "OK", hints: [], done: 100 }), no = (reason, ...hints) => ({ pass: false, reason, hints: hints.filter(Boolean) });
  const cap = (s) => s[0].toUpperCase() + s.slice(1), list = (a) => a.length < 2 ? a.join("") : `${a.slice(0, -1).join(", ")} і ${a[a.length - 1]}`;
  const sec = (ms) => ms >= 995 ? `${Math.round(ms / 100) / 10} с` : `${Math.round(ms / 10) * 10 || Math.round(ms)} мс`;
  const esc = (s) => String(s ?? "").replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");

  // =========================================================
  // ЩО ЗА ЧИМ СТЕЖИМО
  // =========================================================
  /** Канали перевірки: світлодіоди, звук чи сервомотор — і як назвати їхній стан словами */
  function watch(t, circuit) {
    if (t.type === "arTone") return { keys: ["tone"], rows: [{ name: "Звук", color: "#f0a202", text: (v) => v }], flat: (v) => v, near: (a, b) => Math.abs(a - b) <= Math.max(2, b * .012), words: ([f]) => f ? `звучить ${f} Гц` : "тиша" };
    if (t.type === "arServo") { const p = circuit.find((c) => c.type === "servo").pin; return { keys: ["s" + pinOf(p)], rows: [{ name: "Кут", color: "#2f74de", text: (v) => `${v}°` }], flat: (v) => v, near: (a, b) => Math.abs(a - b) <= (t.off ?? 3), words: ([a]) => `сервомотор на ${a}°` }; }
    const leds = circuit.filter((c) => c.type === "led" && (!t.pins || t.pins.includes(c.pin))).map((c) => ({ pin: pinOf(c.pin), color: c.color || "red" }));
    circuit.filter((c) => c.type === "rgb").forEach((c) => c.pins.forEach((p, i) => leds.push({ pin: pinOf(p), color: ["red", "green", "blue"][i], part: ["R", "G", "B"][i] })));
    const twins = leds.some((l, i) => leds.some((m, k) => k !== i && m.color === l.color)), name = (l) => l.part || (leds.length === 1 ? "світлодіод" : twins ? `світлодіод ${pinName(l.pin)}` : WORD[l.color]);
    const MIX = { "": "темно", R: "червоний", RG: "жовтий", G: "зелений", GB: "блакитний", B: "синій", RB: "пурпуровий", RGB: "білий" };
    const words = (v) => {
      const on = leds.filter((l, i) => v[i] > 60);
      if (leds[0].part && v.every((x) => x === 0 || x === 255)) return MIX[on.map((l) => l.part).join("")];
      if (t.pwm) return leds.length === 1 ? `сила ${Math.round(v[0])}` : list(leds.map((l, i) => `${l.part || `ніжка ${pinName(l.pin)}`} — ${Math.round(v[i])}`));
      if (leds.length === 1) return on.length ? "світлодіод світить" : "світлодіод не світить"; if (!on.length) return "нічого не світить";
      return `${on.length > 1 ? "світять" : "світить"} ${on.length === leds.length && leds.length > 3 ? "усі" : twins && on.length > 1 && !leds[0].part ? `світлодіоди ${list(on.map((l) => pinName(l.pin)))}` : list(on.map(name))}`;
    };
    return { keys: leds.map((l) => l.pin), rows: leds.map((l) => ({ name: l.part || pinName(l.pin), color: PAINT[l.color][3], pwm: true })), flat: t.pwm ? (v) => v : (v) => v > 60 ? 255 : 0, near: (a, b) => Math.abs(a - b) <= (t.pwm ? t.off ?? 6 : 0), words };
  }

  /**
   * Журнал плати → відрізки часу з однаковим станом. Відрізки, коротші за 4 мс, око не бачить:
   * їх прибираємо, але рахуємо — це ознака забутої паузи.
   */
  function pieces(sim, w, ms) {
    const at = new Map(w.keys.map((k, i) => [k, i])), v = w.keys.map(() => 0), raw = []; let from = 0;
    const put = (end) => { if (end > from) raw.push({ from, to: end, v: v.slice() }); from = end; };
    sim.log.filter((e) => at.has(e[1])).sort((a, b) => a[0] - b[0]).forEach(([us, k, x]) => { const i = at.get(k), y = w.flat(x); if (y !== v[i]) { put(us / 1000); v[i] = y; } }); put(ms);
    const same = (a, b) => a.v.every((x, i) => x === b.v[i]), out = [], flicks = []; let blur = 0;
    raw.forEach((p, i) => {
      if (p.to - p.from < 4 && i < raw.length - 1) { if (flicks.length < 50) flicks.push(p.v); blur += p.to - p.from; raw[i + 1].from = p.from; return; }
      const last = out[out.length - 1]; if (last && same(last, p)) { last.to = p.to; last.hid = true; } else out.push({ ...p }); // hid: посередині стан мінявся лише на мить
    });
    return Object.assign(out, { flicks, blur: blur > ms * .4 });
  }
  const long = (p) => p.to - p.from;

  // =========================================================
  // РИТМ: хто, в якому порядку й скільки
  // =========================================================
  function rhythm(t, w, mine, want) {
    const A = pieces(mine, w, t.ms), B = pieces(want, w, t.ms), tol = (d) => Math.max(t.slack ?? 30, d * (t.tol ?? .12)), same = (a, b) => a.v.every((x, i) => w.near(x, b.v[i]));
    if (A.blur) return no("Перемикається так швидко, що око цього не бачить", "Після кожної зміни потрібна пауза: delay(500);");
    let best = { n: -1, k: 0 };
    for (let k = 0; k <= (t.play || t.strict ? 0 : Math.min(6, A.length - 1)); k++) {
      let n = 0; for (; A[k + n] && B[n] && same(A[k + n], B[n]); n++) {
        const a = long(A[k + n]), b = long(B[n]), lim = t.limits?.[n]; if (lim) { if (a < lim[0] * .95 - 60 || a > lim[1] * 1.05 + 60) break; continue; }
        const endA = k + n === A.length - 1, endB = n === B.length - 1;
        if (endA && a <= b + tol(b) || endB && a >= b - tol(b)) continue; if (Math.abs(a - b) > tol(b)) break;
      }
      if (n > best.n) best = { n, k };
    }
    const { n, k } = best, enough = Math.min(B.length, t.steps || 99), done = Math.round(Math.min(1, n / B.length) * 90);
    if (n >= enough || (n >= A.length - k && A.length - k >= B.length - 1 && n >= Math.min(3, B.length))) return yes();
    const a = A[k + n], b = B[n], view = strip(t, w, A, B), noisy = t.type === "arTone";
    // забута пауза: потрібний стан є, але триває менше за тисячну секунди
    const quick = a?.hid ? `Посередині стан міняється, але лише на мить: око ${noisy ? "чи вухо " : ""}цього не помічає. Пауза delay() потрібна після кожної зміни.` : b && A.flicks.some((f) => same({ v: f }, b)) && !A.some((p) => same(p, b)) ? `Є мить, коли ${w.words(b.v)}, але вона закоротка. Додай після неї паузу delay().` : "";
    const fail = (reason, ...h) => ({ ...no(reason, ...(t.why?.[n] ? [t.why[n]] : h)), view, done });
    if (A.length === 1 && B.length > 1) return fail(`${cap(w.words(A[0].v))} — і так весь час`, quick || (mine.notes.length ? "" : "Нічого не змінюється. Чи є команди в loop()?"));
    if (!a) return fail(`Після «${w.words(B[n - 1].v)}» має бути ще: ${w.words(b.v)}`, "Далі нічого не відбувається.");
    if (!same(a, b)) return fail(n ? `Після «${w.words(B[n - 1].v)}» має бути: ${w.words(b.v)}. А в тебе: ${w.words(a.v)}` : `Спершу має бути: ${w.words(b.v)}. А в тебе: ${w.words(a.v)}`, quick);
    const lim = t.limits?.[n]; if (lim) return fail(`${cap(w.words(b.v))} ${sec(long(a))}${t.why?.[n] ? "" : `, а має від ${sec(lim[0])} до ${sec(lim[1])}`}`);
    if (k + n === A.length - 1 && !quick) return fail(`${cap(w.words(a.v))}, і далі нічого не відбувається`, noisy && a.v[0] ? "Спиняє звук команда noTone(8);" : "Щоб усе повторювалось, команди мають стояти в loop().");
    return fail(`${cap(w.words(b.v))} ${sec(long(a))}, а має ${sec(long(b))}`, quick || (noisy && a.v[0] && long(a) > long(b) * 4 ? "Спиняє звук команда noTone(8);" : long(a) < long(b) ? "Збільш паузу." : "Зменш паузу."));
  }

  // =========================================================
  // ВІДГУК: що видно після кожного натискання чи повороту
  // =========================================================
  const PRESSED = { red: "червону", yellow: "жовту", green: "зелену", blue: "синю", white: "білу", orange: "помаранчеву", violet: "фіолетову" };
  /** Що зараз роблять із деталями: «кнопку натиснуто», «крутилка на 800» */
  function situation(circuit, play, ms) {
    const now = {}; play.forEach(([at, id, v]) => { if (at <= ms) now[id] = v; });
    const buttons = circuit.filter((c) => c.type === "button"), on = buttons.filter((b) => now[b.id]), say = [];
    const twins = new Set(buttons.map((b) => b.color)).size < buttons.length;
    if (buttons.length === 1) say.push(on.length ? "кнопку натиснуто" : "кнопку відпущено");
    else if (buttons.length) say.push(!on.length ? "кнопки відпущено" : on.length === 2 && buttons.length === 2 ? "натиснуто обидві кнопки" : twins ? `натиснуто кнопку на ніжці ${list(on.map((b) => pinName(pinOf(b.pin))))}` : `натиснуто ${list(on.map((b) => PRESSED[b.color]))} ${on.length > 1 ? "кнопки" : "кнопку"}`);
    circuit.forEach((c) => { const v = now[c.id || c.type] ?? c.value ?? 512; if (c.type === "pot") say.push(`крутилка на ${v}`); if (c.type === "light") say.push(`світла ${v}`); if (c.type === "sonar") say.push(`до перешкоди ${v} см`); if (c.type === "motion") say.push(v && now[c.id || "motion"] ? "хтось рухається" : "ніхто не рухається"); });
    return say.join(", ");
  }
  /** Моменти, коли дивимось: трохи згодом після кожної зміни й перед наступною */
  function moments(t) {
    if (t.at) return t.at; const ev = [...new Set((t.play || []).map((p) => p[0] + (p[3] || 0)))].sort((a, b) => a - b), out = ev[0] > 60 ? [ev[0] - 20] : [], lag = t.lag ?? 160;
    ev.forEach((e, i) => { const next = ev[i + 1] ?? t.ms; if (next - e > lag + 40) out.push(e + lag); if (next - e > 60) out.push(next - 20); }); return out;
  }
  const stateAt = (p, ms) => (p.find((x) => x.from <= ms && x.to > ms) || p[p.length - 1]).v;

  function answers(t, w, mine, want, circuit) {
    const A = pieces(mine, w, t.ms), B = pieces(want, w, t.ms), when = moments(t); let good = 0;
    for (const m of when) {
      const a = stateAt(A, m), b = stateAt(B, m); if (a.every((x, i) => w.near(x, b[i]))) { good++; continue; }
      const s = situation(circuit, t.play || [], m), before = (t.play || []).some(([at]) => at < m);
      return { ...no(`${s ? `Коли ${s}` : `Через ${sec(m)}`}, має бути: ${w.words(b)}. А в тебе: ${w.words(a)}`, before || !s ? "" : "Так має бути ще до першого натискання."), view: strip(t, w, A, B, circuit, m), done: Math.round(good / when.length * 90) };
    }
    return yes();
  }

  /** Плавне світло: наростає, спадає, і так по колу */
  function fade(t, mine, want) {
    const w = { keys: [pinOf(t.pin)], flat: (v) => v }, look = (sim) => {
      const P = pieces(sim, w, t.ms).map((p) => [p.from, p.v[0]]), top = Math.max(...P.map((p) => p[1])), low = Math.min(...P.map((p) => p[1])); let jump = 0; P.forEach((p, i) => { if (i > 1) jump = Math.max(jump, Math.abs(p[1] - P[i - 1][1])); });
      const a = P.find((p) => p[1] <= 12)?.[0], b = P.find((p) => p[0] >= a && p[1] >= 240)?.[0], c = P.find((p) => p[0] > b && p[1] <= 12)?.[0]; return { top, low, jump, up: b - a, down: c - b, n: P.length };
    };
    const a = look(mine), b = look(want), off = (x, y) => Math.abs(x - y) > y * .4;
    if (a.n < 3) return no("Яскравість не змінюється", "Міняй її в циклі for: analogWrite(9, b); і коротка пауза.");
    if (a.jump > 40) return { ...no("Яскравість стрибає, а має змінюватись плавно", Number.isNaN(a.down) || a.up < 200 ? "Розгоряється добре, а гасне одразу. Потрібен другий цикл, який зменшує яскравість." : "Зменш крок або додай коротку паузу в циклі."), done: 40 };
    if (a.top < 240) return no(`Найбільша яскравість ${a.top}, а має бути 255`); if (a.low > 12) return no("Світлодіод не гасне до кінця", "Яскравість має дійти до 0.");
    if (Number.isNaN(a.down)) return { ...no("Світло росте, але назад не спадає", "Потрібен другий цикл: від 255 до 0, i--."), done: 50 };
    if (off(a.up, b.up)) return no(`Розгоряється за ${sec(a.up)}, а має за ${sec(b.up)}`, "Перевір паузу в циклі."); if (off(a.down, b.down)) return no(`Гасне за ${sec(a.down)}, а має за ${sec(b.down)}`, "Перевір паузу в другому циклі.");
    return yes();
  }

  // =========================================================
  // МОНІТОР ПОРТУ
  // =========================================================
  const tidy = (s) => s.replace(/\s+/g, " ").trim();
  function serial(t, mine, want, circuit) {
    if (!mine.lines.length) return no("Монітор порту порожній", mine.text ? "Текст друкується без переходу на новий рядок. Візьми Serial.println()." : "Надсилає текст команда Serial.println().");
    if (t.last) {
      const last = (sim, ms) => sim.lines.filter((l) => l[0] <= ms * 1000).pop()?.[1] ?? "", num = (s) => (/-?\d+(\.\d+)?/.exec(s) || [])[0]; let good = 0; const when = moments(t);
      for (const m of when) {
        const a = last(mine, m), b = last(want, m); if (num(a) !== undefined && Math.abs(num(a) - num(b)) <= (t.off ?? 1)) { good++; continue; }
        return { ...no(`Коли ${situation(circuit, t.play || [], m)}, у моніторі має бути ${num(b)}, а в тебе ${a ? `«${a}»` : "порожньо"}`), done: good / when.length * 90 };
      }
      return yes();
    }
    const n = t.lines || want.lines.length, a = mine.lines.slice(0, n).map((l) => tidy(l[1])), b = want.lines.slice(0, n).map((l) => tidy(l[1])); let k = 0; while (k < b.length && a[k] === b[k]) k++;
    if (k === b.length && (!t.exact || mine.lines.length === want.lines.length)) return yes();
    if (k === b.length) return { ...no(`У моніторі ${mine.lines.length} рядків, а має бути ${want.lines.length}`, t.say ? "" : "Щось друкується зайвий раз."), done: 60 };
    return { ...no("Вивід не збігається"), got: a.slice(0, k + 3).join("\n"), want: b.slice(0, k + 3).join("\n"), raw: true, done: Math.round(k / b.length * 90) };
  }

  // =========================================================
  // РОБОТ
  // =========================================================
  const dist = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]);
  function robot(t, sim, world) {
    const W = sim.world, T = W.track.map((r) => [r[1], r[2]]), last = W.track[W.track.length - 1], moving = Math.abs(last[4]) + Math.abs(last[5]) > 1, cm = (d) => `${Math.max(1, Math.round(d))} см`;
    let far = 0; T.forEach((p, i) => { if (i) far += dist(p, T[i - 1]); });
    const turned = W.track.some((r) => Math.abs(r[3] - W.track[0][3]) > .3);
    if (far < 2 && !turned) return no("Робот стоїть на місці", "Мотори вмикає motors(200, 200). Якщо вона вже є, перевір, чи робот не спиняється тієї ж миті.");
    if (t.noHit && W.hits) return { ...no("Робот врізався", t.reach || t.gap ? "Зупиняйся раніше." : "Перевіряй відстань частіше й повертай раніше."), done: 30 };
    if (t.push) {
      if (W.out && (!W.opp.out || W.out < W.opp.out)) return { ...no("Твій робот виїхав за край кола", "Щойно датчик побачив біле — від’їдь назад."), done: 30 };
      if (!W.opp.out) return { ...no("Суперник досі в колі", "Крутись, доки датчик його не побачить, а тоді вперед на повну."), done: 40 };
      return yes();
    }
    if (t.laps) {
      const path = ar.curve(world.line, world.closed), n = path.length - 1, near = (p) => { let b = 0, m = 1e9; for (let i = 0; i < n; i++) { const d = dist(p, path[i]); if (d < m) { m = d; b = i; } } return [b, m]; }; let went = 0, at = near(T[0])[0], lost = 0;
      for (const p of T) { const [i, d] = near(p); if (d > 14) { lost++; if (lost > 8) return { ...no(`Робот загубив лінію, проїхавши ${Math.min(99, Math.round(Math.abs(went) / n * 100))}% кола`, Math.abs(went) < n * .3 ? "Перевір напрямок: лівий датчик (ніжка 2) побачив чорне — повертай ліворуч." : "Повертай сильніше: зменш швидкість внутрішнього колеса."), done: Math.min(80, Math.abs(went) / n * 80) }; continue; } lost = 0; let s = i - at; if (s > n / 2) s -= n; if (s < -n / 2) s += n; if (Math.abs(s) < n / 6) { went += s; at = i; } }
      return Math.abs(went) >= n * t.laps * .97 ? yes() : { ...no(`Проїхано ${Math.round(Math.abs(went) / n * 100)}% кола`, "Робот їде задовго або стоїть."), done: Math.abs(went) / n * 80 };
    }
    if (t.visit) { let i = 0; for (const p of T) if (t.visit[i] && dist(p, t.visit[i]) <= t.visit[i][2]) i++; if (i < t.visit.length) return { ...no(i ? `Пройдено точок: ${i} з ${t.visit.length}` : "Робот не доїхав до першої точки", "Підбери тривалість руху й повороту."), done: i / t.visit.length * 80 }; }
    if (t.reach) {
      const [x, y, r] = t.reach, end = T[T.length - 1], best = Math.min(...T.map((p) => dist(p, [x, y])));
      if (best > r) return { ...no(`До мети не вистачило ${cm(best - r)}`, best < 45 ? "Підбери час руху трохи точніше." : t.say || "Пунктир на полі показує, де він їхав."), done: Math.max(0, 60 - best / 2) };
      if (t.stop !== false && dist(end, [x, y]) > r) return { ...no("Робот проїхав повз мету", moving ? "Він досі їде: зупиняє його motors(0, 0);" : "Зменш час руху."), done: 50 };
    }
    if (t.gap) { const d = W.distance(); if (moving) return no("Робот не зупинився", "Спинити мотори — motors(0, 0);"); if (d < t.gap[0]) return { ...no(`Робот зупинився запізно: до стіни ${cm(d)}`), done: 50 }; if (d > t.gap[1]) return { ...no(`Робот зупинився зарано: до стіни ще ${cm(d)}`), done: 50 }; }
    if (t.stop && moving) return { ...no("Робот не зупинився", "Наприкінці потрібне motors(0, 0);"), done: 60 };
    if (t.far && far < t.far) return { ...no(`Робот проїхав лише ${cm(far)}`, "Він має їздити весь час, а не стояти чи крутитись на місці."), done: 40 };
    return yes();
  }

  // =========================================================
  // СМУЖКИ «МАЄ БУТИ / У ТЕБЕ»
  // =========================================================
  function strip(t, w, A, B, circuit, mark) {
    const T = t.play ? t.ms : Math.min(t.ms, Math.max(1200, B[Math.min(B.length, 9) - 1].to)), at = (ms) => `${Math.round(Math.min(ms, T) / T * 1000) / 10}%`, wide = (p) => `left:${at(p.from)};width:${Math.round((Math.min(p.to, T) - p.from) / T * 1000) / 10}%`;
    const rows = (P) => w.rows.map((r, i) => {
      const run = []; P.forEach((p) => { if (p.from >= T) return; const last = run[run.length - 1]; if (last && last.v === p.v[i]) last.to = p.to; else run.push({ from: p.from, to: p.to, v: p.v[i] }); });
      return `<div class="ar-tl__r"><b>${esc(r.name)}</b><span>${run.filter((p) => p.v).map((p) => `<i style="${wide(p)};--c:${r.color}${r.pwm ? `;opacity:${Math.max(.18, Math.pow(p.v / 255, .5)).toFixed(2)}` : ""}">${r.text ? esc(r.text(p.v)) : ""}</i>`).join("")}${mark ? `<u style="left:${at(mark)}"></u>` : ""}</span></div>`;
    }).join("");
    const input = (circuit || []).filter((c) => c.type === "button").map((c) => { const run = []; let from = null; [...t.play].filter((p) => p[1] === c.id).sort((a, b) => a[0] - b[0]).forEach(([ms, , v]) => { if (v && from === null) from = ms; if (!v && from !== null) { run.push({ from, to: ms }); from = null; } }); if (from !== null) run.push({ from, to: T }); return `<div class="ar-tl__r is-in"><b>${esc(pinName(pinOf(c.pin)))}</b><span>${run.map((p) => `<i style="${wide(p)};--c:${PAINT[c.color || "blue"][3]}"></i>`).join("")}</span></div>`; }).join("");
    const step = [100, 200, 500, 1000, 2000, 5000, 10000].find((s) => T / s <= 6) || 20000, marks = Array.from({ length: Math.floor((T - 1) / step) }, (_, i) => (i + 1) * step);
    return `<div class="ar-tl">${input ? `<p>Натискання</p>${input}` : ""}<p>Має бути</p>${rows(B)}<p>У тебе</p>${rows(A)}<div class="ar-tl__r ar-tl__x"><b></b><span>${marks.map((m) => `<em style="left:${at(m)}">${sec(m)}</em>`).join("")}</span></div></div>`;
  }

  // =========================================================
  // ПРОГІН
  // =========================================================
  /**
   * @param {object} task  @param {string} code
   * @returns {{exec:object, results:Map<object,object>}}
   */
  function run(task, code) {
    const circuit = ar.parts(task.circuit), tests = (task.tests || []).filter((t) => String(t.type).startsWith("ar")), results = new Map(), runs = new Map();
    const how = (t, world) => ({ circuit, world: world || task.world, ms: t.ms || 3000, play: t.play || [], react: t.react || [], seed: t.seed || 7 });
    const once = (o) => { const k = JSON.stringify(o); if (!runs.has(k)) runs.set(k, ar.simulate(code, o)); return runs.get(k); };
    const ref = (o) => { const k = `${task.id}|${JSON.stringify(o)}`; if (!refs.has(k)) refs.set(k, ar.simulate(task.solution, o)); return refs.get(k); };
    let broken = null; const first = once(how(tests[0] || {}, tests[0]?.worlds?.[0]));
    if (!first.ok) broken = first;
    for (const t of tests) {
      if (broken) break; t.ms = t.ms || 3000; let r = null;
      for (const world of t.worlds || [null]) {
        const o = how(t, world), mine = once(o); if (!mine.ok) { broken = mine; break; } const want = t.type === "arRobot" ? null : ref(o);
        if (t.type === "arRobot") r = robot({ ...t, ...(world?.check || {}) }, mine, o.world); else if (t.type === "arSerial") r = serial(t, mine, want, circuit); else if (t.type === "arFade") r = fade(t, mine, want);
        else { const w = watch(t, circuit); r = t.play && t.mode !== "rhythm" || t.at ? answers(t, w, mine, want, circuit) : rhythm(t, w, mine, want); }
        if (!r.pass) break;
      }
      if (broken) break;
      const hints = r.pass ? [] : t.say && (t.only || !r.hints.length) ? [t.say] : r.hints;
      results.set(t, { name: t.name || "Перевірка", pass: r.pass, reason: r.reason, want: r.want ?? "", got: r.got ?? "", meta: { hints, done: r.done || 0, view: r.view || "", ...(r.raw ? { gotRaw: r.got } : {}) } });
    }
    const bad = broken || first;
    return { results, exec: broken ? { ok: false, error: bad.error, errorLine: bad.errorLine, stdout: "", friendly: bad.friendly, notes: (bad.notes || []).slice(0, 2), compile: bad.compile } : { ok: true, stdout: first.text, notes: first.notes.slice(0, 2) } };
  }

  return { run };
})();
