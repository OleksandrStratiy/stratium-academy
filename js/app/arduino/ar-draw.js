window.App = window.App || {};

/**
 * ar-draw.js — стіл із платою, макетною платою й деталями, а для робота — поле.
 * Картинка — SVG 600×400: сама розставляє деталі над своїми ніжками й веде до них дроти.
 *
 *   App.arDraw.scene(host, { circuit, world, mini }) → { svg, update(board), list }
 *     mini — для зразка й прикладів: видно лише деталі крупним планом;
 *     update(board) — перемалювати за станом плати; list — що куди під’єднати, словами.
 */
window.App.arDraw = (function () {
  "use strict";

  const { ar } = window.App, { pinOf, pinName, ROBOT } = ar, P = 12;
  const esc = (s) => String(s ?? "").replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");
  const f1 = (n) => Math.round(n * 10) / 10;

  /** Колір деталі: лінза вимкнена, лінза засвічена, осердя, дріт */
  const PAINT = {
    red: ["#a4474b", "#ff2f2f", "#ffe1d6", "#e5393d"], yellow: ["#b9923a", "#ffb700", "#fff8d8", "#eaa800"], green: ["#3d8259", "#10d65c", "#e2ffe9", "#1fa857"],
    blue: ["#476aa8", "#2f7dff", "#dcebff", "#2f7dff"], white: ["#c3cad8", "#fdfdff", "#ffffff", "#dfe5f1"], orange: ["#b0703f", "#ff7d1f", "#ffeedb", "#f07f22"], violet: ["#7a5aa8", "#9d5bff", "#f1e4ff", "#8b5cf6"]
  };
  const WORD = { red: "червоний", yellow: "жовтий", green: "зелений", blue: "синій", white: "білий", orange: "помаранчевий", violet: "фіолетовий" };
  const SIGNAL = ["#f0a202", "#22a35a", "#8b5cf6", "#f07f22", "#2f7dff", "#e0559a"];
  const ROW = { d: 72, e: 84, f: 120, i: 156, j: 168, minus: 192, plus: 204 }, COL = (c) => 42 + c * P; let uid = 0;

  // =========================================================
  // СПІЛЬНІ ЗРАЗКИ ФАРБ
  // =========================================================
  function defs() {
    if (document.getElementById("arDefs")) return;
    const s = document.createElement("div"); s.innerHTML = `<svg id="arDefs" width="0" height="0" style="position:absolute" aria-hidden="true"><defs>
      <pattern id="arHoles" width="12" height="12" x="36" y="30" patternUnits="userSpaceOnUse"><rect x="3.4" y="3.4" width="5.2" height="5.2" rx="1.2" fill="#d8d2c4"/><rect x="4.2" y="4.4" width="3.6" height="3.6" rx=".8" fill="#6d685c"/></pattern>
      <pattern id="arPins" width="12" height="12" x="6" y="4.5" patternUnits="userSpaceOnUse"><rect x="3" y="3" width="6" height="6" rx="1" fill="#0b0d12"/><rect x="4.4" y="4.4" width="3.2" height="3.2" fill="#454b5a"/></pattern>
      <pattern id="arMat" width="24" height="24" patternUnits="userSpaceOnUse"><path d="M24 0H0V24" fill="none" stroke="#fff" stroke-opacity=".055"/></pattern>
      <pattern id="arField" width="33.333" height="33.333" patternUnits="userSpaceOnUse"><path d="M33.333 0H0V33.333" fill="none" stroke="#0b2540" stroke-opacity=".07"/></pattern>
      <linearGradient id="arBoard" x2="0" y2="1"><stop stop-color="#0f8296"/><stop offset="1" stop-color="#0a6577"/></linearGradient>
      <linearGradient id="arMetal" x2="0" y2="1"><stop stop-color="#f2f5fa"/><stop offset=".5" stop-color="#b9c1cf"/><stop offset="1" stop-color="#8d96a7"/></linearGradient>
      <linearGradient id="arBread" x2="0" y2="1"><stop stop-color="#fdfcf8"/><stop offset="1" stop-color="#eeeadf"/></linearGradient>
      <radialGradient id="arCap" cx=".38" cy=".3" r=".8"><stop stop-color="#fff" stop-opacity=".6"/><stop offset=".45" stop-color="#fff" stop-opacity=".08"/><stop offset="1" stop-color="#000" stop-opacity=".25"/></radialGradient>
      ${Object.entries(PAINT).map(([n, c]) => `<radialGradient id="arGlow-${n}"><stop stop-color="${c[1]}" stop-opacity=".9"/><stop offset=".3" stop-color="${c[1]}" stop-opacity=".5"/><stop offset=".65" stop-color="${c[1]}" stop-opacity=".16"/><stop offset="1" stop-color="${c[1]}" stop-opacity="0"/></radialGradient><radialGradient id="arCore-${n}" cy=".42"><stop stop-color="#fff"/><stop offset=".35" stop-color="${c[2]}"/><stop offset="1" stop-color="${c[1]}"/></radialGradient>`).join("")}
    </defs></svg>`; document.body.append(s.firstElementChild);
  }

  // =========================================================
  // ДРОТИ Й ДРІБНИЦІ
  // =========================================================
  const strand = (d, color, w = 5) => `<path d="${d}" class="ar-shade" stroke-width="${w + 1}"/><path d="${d}" stroke="${color}" stroke-width="${w}"/><path d="${d}" class="ar-shine" stroke-width="${w * .26}"/>`;
  /** Ламана із заокругленими кутами */
  function bend(pts, r = 14) {
    let d = `M${pts[0]}`;
    for (let i = 1; i < pts.length - 1; i++) {
      const [a, b, c] = [pts[i - 1], pts[i], pts[i + 1]], q = (u, v) => { const l = Math.hypot(v[0] - u[0], v[1] - u[1]) || 1, k = Math.min(r, l / 2) / l; return [f1(u[0] + (v[0] - u[0]) * k), f1(u[1] + (v[1] - u[1]) * k)]; };
      d += `L${q(b, a)}Q${b} ${q(b, c)}`;
    }
    return d + `L${pts[pts.length - 1]}`;
  }
  const plug = (x, y) => `<rect x="${x - 4.5}" y="${y}" width="9" height="19" rx="2" fill="#20242e"/>`;
  const hole = (x, y) => `<circle cx="${x}" cy="${y}" r="3.4" fill="#2a2f3b"/>`;
  const chip = (x, y, text, color) => { const w = text.length > 2 ? 36 : 26; return `<g class="ar-chip" transform="translate(${f1(x)} ${f1(y)})"><rect x="${-w / 2}" y="-9.5" width="${w}" height="19" rx="7" stroke="${color}"/><text y="4.6">${text}</text></g>`; };
  const jumper = (x, y1, y2, color) => strand(`M${x} ${y1}V${y2}`, color, 4.4) + hole(x, y1) + hole(x, y2);
  const resistor = (x, bands) => `<path d="M${x} ${ROW.e}V${ROW.f}" stroke="#aeb4c0" stroke-width="2.4"/><rect x="${x - 6}" y="89" width="12" height="26" rx="5" fill="#dcb982"/><rect x="${x - 6}" y="89" width="4" height="26" rx="2" fill="#fff" opacity=".28"/>${bands.map((c, i) => `<rect x="${x - 6}" y="${93 + i * 5.4}" width="12" height="2.6" fill="${c}"/>`).join("")}`;
  const R220 = ["#c22", "#c22", "#7a4520", "#c9a227"];

  /** Розставити на прямій: кожен якнайближче до свого місця, але не тісніше за потрібне (PAV) */
  function spread(want, gap, lo, hi) {
    const off = [0]; for (let i = 1; i < want.length; i++) off.push(off[i - 1] + gap(i - 1));
    const pool = [];
    want.forEach((w, i) => { pool.push([w - off[i], 1]); while (pool.length > 1 && pool[pool.length - 2][0] > pool[pool.length - 1][0]) { const [b, n] = pool.pop(), a = pool[pool.length - 1]; a[0] = (a[0] * a[1] + b * n) / (a[1] + n); a[1] += n; } });
    const out = pool.flatMap(([v, n]) => Array(n).fill(v)).map((v, i) => v + off[i]), last = out.length - 1;
    const over = Math.max(0, out[last] + gap(last) - hi); return out.map((v, i) => Math.max(lo + off[i], v - over));
  }

  // =========================================================
  // ПЛАТА (ніжки стоять так само, як на справжній Uno)
  // =========================================================
  const TOP = 248;
  const pinX = (bx, p) => p < 8 ? bx + 308 - p * P : p < 14 ? bx + 205 - (p - 8) * P : bx + 248 + (p - 14) * P;
  function uno(bx) {
    const n = (p) => `<text x="${pinX(0, p)}" y="27">${p}</text>${ar.PWM.has(p) ? `<text x="${pinX(0, p)}" y="35" class="ar-wave">~</text>` : ""}`, t = (x, s, y = 113) => `<text x="${x}" y="${y}">${s}</text>`;
    return `<g transform="translate(${bx} ${TOP})">
      <path d="M8 4H306l14 10V134a8 8 0 0 1-8 8H8a8 8 0 0 1-8-8V12a8 8 0 0 1 8-8z" fill="#000" opacity=".28" transform="translate(4 5)"/>
      <path d="M8 0H304l20 16V130a7 7 0 0 1-7 7H8a8 8 0 0 1-8-8V8a8 8 0 0 1 8-8z" fill="url(#arBoard)"/>
      <path d="M60 78H130l16 16h34M60 84H126l16 16h38M214 50h30l12 14h52M214 56h26l12 14h56M70 30v26l12 12M76 30v22l12 12M150 32v12h30M296 108v-6" class="ar-trace"/>
      <circle cx="54" cy="125" r="5.5" fill="#dfe5ee"/><circle cx="54" cy="125" r="3.6" fill="#1b2744"/><circle cx="311" cy="70" r="5.5" fill="#dfe5ee"/><circle cx="311" cy="70" r="3.6" fill="#1b2744"/>
      <rect x="-15" y="24" width="62" height="46" rx="3" fill="url(#arMetal)"/><path d="M-15 33h54M-15 61h54" stroke="#7f899b" stroke-width="1.4"/><rect x="-15" y="42" width="9" height="11" fill="#5d6677"/>
      <rect x="-7" y="88" width="50" height="34" rx="3" fill="#1c2029"/><rect x="-7" y="88" width="50" height="8" rx="3" fill="#323846"/><rect x="33" y="88" width="10" height="34" fill="#12151c"/>
      <rect x="60" y="7" width="17" height="17" rx="2.5" fill="url(#arMetal)"/><circle cx="68.5" cy="15.5" r="4.8" fill="#d8413f"/>
      <rect x="60" y="44" width="20" height="20" rx="2" fill="#1a1d25"/><rect x="88" y="52" width="30" height="11" rx="5.5" fill="url(#arMetal)"/>
      <rect x="90" y="3.5" width="123" height="14" rx="2" fill="#15181f"/><rect x="216" y="3.5" width="100" height="14" rx="2" fill="#15181f"/><rect x="133" y="119" width="99" height="14" rx="2" fill="#15181f"/><rect x="241" y="119" width="75" height="14" rx="2" fill="#15181f"/>
      ${[...Array(18)].map((_, i) => i < 8 ? 224 + i * P : 97 + (i - 8) * P).map((x) => `<rect x="${x - 3}" y="7.5" width="6" height="6" rx="1" fill="#050608"/><rect x="${x - 1.6}" y="8.9" width="3.2" height="3.2" fill="#4a5061"/>`).join("")}${[...Array(14)].map((_, i) => i < 8 ? 140 + i * P : 248 + (i - 8) * P).map((x) => `<rect x="${x - 3}" y="123" width="6" height="6" rx="1" fill="#050608"/><rect x="${x - 1.6}" y="124.4" width="3.2" height="3.2" fill="#4a5061"/>`).join("")}
      <g class="ar-silk">${[...Array(14).keys()].map(n).join("")}${t(133, "G", 27)}${[0, 1, 2, 3, 4, 5].map((i) => t(248 + i * P, "A" + i)).join("")}${t(224, "V")}${t(206, "GND")}${t(187, "5V")}${t(172, "3V")}</g>
      <text x="100" y="88" class="ar-uno">UNO</text>
      <path d="M190 70h104v28H190z" fill="#181b22"/><path d="M194 66v4m9-4v4m9-4v4m9-4v4m9-4v4m9-4v4m9-4v4m9-4v4m9-4v4m9-4v4m9-4v4M194 98v4m9-4v4m9-4v4m9-4v4m9-4v4m9-4v4m9-4v4m9-4v4m9-4v4m9-4v4m9-4v4" stroke="#b9c1cf" stroke-width="4"/><path d="M190 80a4 4 0 0 1 0 8" fill="#33394a"/><text x="242" y="88" class="ar-chipname">ATMEGA328P</text>
      <g class="ar-silk"><text x="137" y="47">L</text><text x="137" y="59">TX</text><text x="296" y="51">ON</text></g>
      <rect x="145" y="40.5" width="9" height="6" rx="1.5" fill="#8c7a3a"/><rect x="145" y="40.5" width="9" height="6" rx="1.5" fill="#ffd34d" class="ar-l" opacity="0"/><rect x="145" y="52.5" width="9" height="6" rx="1.5" fill="#8c7a3a"/><rect x="145" y="52.5" width="9" height="6" rx="1.5" fill="#ffd34d" class="ar-tx" opacity="0"/><rect x="279" y="44" width="9" height="6" rx="1.5" fill="#58f08c"/><circle cx="283.5" cy="47" r="9" fill="#58f08c" opacity=".25"/>
    </g>`;
  }
  function breadboard() {
    return `<rect x="28" y="19" width="552" height="206" rx="9" fill="#000" opacity=".26"/><rect x="24" y="14" width="552" height="206" rx="9" fill="url(#arBread)"/><rect x="24" y="14" width="552" height="206" rx="9" fill="none" stroke="#fff" stroke-opacity=".7"/>
      <rect x="24" y="93" width="552" height="18" fill="#dcd6c8"/><rect x="24" y="93" width="552" height="3" fill="#c8c1b0"/><path d="M24 178.5H576" stroke="#d5cebe"/>
      <rect x="36" y="30" width="528" height="60" fill="url(#arHoles)"/><rect x="36" y="114" width="528" height="60" fill="url(#arHoles)"/><rect x="48" y="186" width="504" height="24" fill="url(#arHoles)"/>
      <path d="M46 183.5H554" stroke="#3b82c4" stroke-width="1.6"/><path d="M46 213H554" stroke="#d5413f" stroke-width="1.6"/><path d="M33 192h7M560 192h7" stroke="#3b82c4" stroke-width="2.2"/><path d="M33 204h7M36.5 200.5v7M560 204h7M563.5 200.5v7" stroke="#d5413f" stroke-width="2.2"/>`;
  }

  // =========================================================
  // ДЕТАЛІ НА МАКЕТНІЙ ПЛАТІ. x — перша колонка деталі.
  // Кожна каже: які ніжки куди ведуть (sig), де земля (gnd) і живлення (v5), як виглядає (body), що світить (light)
  // =========================================================
  const dome = (x, y, r = 17, h = 20) => `M${x - r} ${y}V${y - h}a${r} ${r} 0 0 1 ${2 * r} 0V${y}z`;
  const ON_BOARD = {
    led: { w: 4, make(p, x) {
      const c = PAINT[p.color || "red"], m = x + 12;
      return { sig: [[p.pin, x, ROW.j, c[3]]], gnd: [[x + 24, ROW.e]], under: resistor(x, R220),
        body: `<path d="M${x} ${ROW.d}V56l5-8M${x + 24} ${ROW.d}V48" class="ar-leg"/><path d="${dome(m, 48)}" fill="${c[0]}"/><path d="M${m - 5} 45V34h-3l8-9 3 6v14z" fill="#000" opacity=".16"/><rect x="${m - 20}" y="45" width="40" height="7" rx="2.5" fill="${c[0]}"/><rect x="${m - 20}" y="45" width="40" height="3" rx="1.5" fill="#fff" opacity=".22"/><path d="M${m - 11} 40V28a11 11 0 0 1 5-9" class="ar-gloss"/>`,
        halo: `<circle data-lamp="${pinOf(p.pin)}" opacity="0" cx="${m}" cy="32" r="78" fill="url(#arGlow-${p.color || "red"})"/>`,
        light: `<g data-lamp="${pinOf(p.pin)}" opacity="0"><path d="${dome(m, 48)}" fill="url(#arCore-${p.color || "red"})"/><rect x="${m - 20}" y="45" width="40" height="7" rx="2.5" fill="${c[1]}"/></g>` };
    } },
    rgb: { w: 8, make(p, x) {
      const m = x + 36, legs = [x, x + 48, x + 72], cs = ["red", "green", "blue"], id = `arMix${++uid}`;
      return { sig: p.pins.map((q, i) => [q, legs[i], ROW.j, PAINT[cs[i]][3]]), gnd: [[x + 24, ROW.e]], under: legs.map((l) => resistor(l, R220)).join(""),
        body: `<path d="M${x} ${ROW.d}V64L${m - 9} 48M${x + 24} ${ROW.d}V60L${m - 3} 48M${x + 48} ${ROW.d}V62L${m + 3} 48M${x + 72} ${ROW.d}V64L${m + 9} 48" class="ar-leg"/><path d="${dome(m, 50, 21, 18)}" fill="#dfe5f0" opacity=".92"/><rect x="${m - 25}" y="47" width="50" height="7" rx="2.5" fill="#c9d1e0"/><path d="M${m - 14} 42V31a14 14 0 0 1 6-11" class="ar-gloss"/>`,
        halo: `<g data-rgb="${p.pins.map(pinOf)}" opacity="0"><radialGradient id="${id}"><stop class="ar-mixstop" stop-opacity=".95"/><stop offset=".35" class="ar-mixstop" stop-opacity=".5"/><stop offset=".7" class="ar-mixstop" stop-opacity=".14"/><stop offset="1" class="ar-mixstop" stop-opacity="0"/></radialGradient><circle cx="${m}" cy="34" r="100" fill="url(#${id})"/></g>`,
        light: `<g data-rgb="${p.pins.map(pinOf)}" opacity="0"><path d="${dome(m, 50, 21, 18)}" class="ar-mix"/><circle cx="${m}" cy="32" r="13" fill="#fff" opacity=".55"/></g>` };
    } },
    button: { w: 5, make(p, x, k) {
      const c = PAINT[p.color || "blue"], m = x + 18;
      return { sig: [[p.pin, x, ROW.j, null]], gnd: [[x + 36, 144]],
        body: `<g class="ar-btn" data-press="${esc(p.id || "button")}" role="button" aria-label="Кнопка ${k}"><rect x="${x - 18}" y="64" width="72" height="76" fill="transparent"/><path d="M${x} 70v8M${x + 36} 70v8M${x} 126v12M${x + 36} 126v12" stroke="#b7bfcc" stroke-width="5"/><rect x="${x - 6}" y="80" width="50" height="50" rx="5" fill="#000" opacity=".22"/><rect x="${x - 8}" y="77" width="52" height="50" rx="5" fill="#2a2f3b"/><rect x="${x - 5}" y="80" width="46" height="44" rx="3" fill="#3c4354"/><g class="ar-cap"><circle cx="${m}" cy="102" r="20" fill="${c[3]}"/><circle cx="${m}" cy="102" r="20" fill="url(#arCap)"/><text x="${m}" y="108">${k}</text></g></g>` };
    } },
    pot: { w: 6, make(p, x) {
      return { sig: [[p.pin, x + 24, ROW.e, null]], gnd: [[x, ROW.e]], v5: [[x + 48, ROW.e]],
        body: `<g class="ar-turn" data-turn="${esc(p.id || "pot")}"><path d="M${x} 60v14M${x + 24} 60v14M${x + 48} 60v14" class="ar-leg"/><rect x="${x - 4}" y="6" width="56" height="58" rx="6" fill="#2d63b8"/><rect x="${x - 4}" y="6" width="56" height="5" rx="2.5" fill="#fff" opacity=".25"/><circle cx="${x + 24}" cy="35" r="26" fill="#1c2029"/><g class="ar-knob" data-x="${x + 24}" data-y="35"><circle cx="${x + 24}" cy="35" r="22" fill="#e9edf5"/><circle cx="${x + 24}" cy="35" r="22" fill="url(#arCap)"/><path d="M${x + 24} 33V16" stroke="#e5393d" stroke-width="4.5" stroke-linecap="round"/></g></g>` };
    } },
    light: { w: 6, make(p, x) {
      return { sig: [[p.pin, x + 24, ROW.e, null]], gnd: [[x, ROW.e]], v5: [[x + 48, ROW.e]],
        body: `<path d="M${x} 60v14M${x + 24} 60v14M${x + 48} 60v14" class="ar-leg"/><rect x="${x - 5}" y="8" width="58" height="56" rx="5" fill="#7a2f8f"/><rect x="${x - 5}" y="8" width="58" height="4" rx="2" fill="#fff" opacity=".25"/><circle cx="${x + 24}" cy="35" r="19" fill="#e8cf9a"/><circle cx="${x + 24}" cy="35" r="19" fill="none" stroke="#c4a766" stroke-width="2"/><path d="M${x + 12} 27h20q4 0 4 4t-4 4h-16q-4 0-4 4t4 4h20" stroke="#b1432e" stroke-width="3" fill="none"/>` };
    } },
    motion: { w: 6, make(p, x) {
      return { sig: [[p.pin, x + 24, ROW.e, null]], gnd: [[x, ROW.e]], v5: [[x + 48, ROW.e]], body: `<path d="M${x} 60v14M${x + 24} 60v14M${x + 48} 60v14" class="ar-leg"/><rect x="${x - 5}" y="8" width="58" height="56" rx="5" fill="#2f7a46"/><circle cx="${x + 24}" cy="35" r="23" fill="#f3f5fa"/><path d="M${x + 24} 13v44M${x + 3} 35h42M${x + 9} 20q15 13 30 0M${x + 9} 50q15-13 30 0" stroke="#cfd6e3" stroke-width="1.6" fill="none"/>` };
    } },
    buzzer: { w: 5, make(p, x) {
      const m = x + 12;
      return { sig: [[p.pin, x, ROW.j, "#f0a202"]], gnd: [[x + 24, ROW.j]],
        body: `<circle cx="${m + 2}" cy="141" r="24" fill="#000" opacity=".25"/><circle cx="${m}" cy="138" r="24" fill="#15181f"/><circle cx="${m}" cy="138" r="24" fill="url(#arCap)" opacity=".5"/><circle cx="${m}" cy="138" r="5" fill="#000"/><path d="M${m - 15} 126h8M${m - 11} 122v8" stroke="#dfe5f0" stroke-width="2"/>`,
        light: `<g class="ar-waves" data-x="${m}" data-y="138" opacity="0"><circle cx="${m}" cy="138" r="32"/><circle cx="${m}" cy="138" r="42"/><circle cx="${m}" cy="138" r="52"/><g transform="translate(${m} 62)"><rect x="-52" y="-13" width="104" height="26" rx="10"/><text y="5"></text></g></g>` };
    } }
  };
  const NOTE = ["до", "до♯", "ре", "ре♯", "мі", "фа", "фа♯", "соль", "соль♯", "ля", "ля♯", "сі"];
  const note = (f) => NOTE[((Math.round(12 * Math.log2(f / 440)) + 9) % 12 + 12) % 12];

  // =========================================================
  // ВЕЛИКІ ДЕТАЛІ ПОРУЧ ІЗ ПЛАТОЮ
  // =========================================================
  const RULE = { x: 412, max: 100 }; // лінійка датчика відстані: 100 см
  /** Доріжка датчика відстані: якщо внизу стоїть смітник, вона вища й вужча */
  const lane = (circuit) => circuit.some((p) => p.arm === "lid") ? { Y: 266, H: 26, k: 1.5 } : { Y: 296, H: 36, k: 1.7 }; // k — скільки точок екрана в одному сантиметрі; біля смітника лінійка коротша, щоб кришка її не закривала
  /** Де стоїть вісь сервомотора: зі шкалою, шлагбаум, кришка */
  const SEAT = { dial: { X: 474, Y: 362 }, gate: { X: 400, Y: 362 }, lid: { X: 582, Y: 343 } };
  const ASIDE = {
    servo(p) {
      const kind = p.arm || "dial", { X, Y } = SEAT[kind], tick = (a, r1, r2) => { const c = Math.cos(a * Math.PI / 180), s = Math.sin(a * Math.PI / 180); return `M${f1(X + c * r1)} ${f1(Y - s * r1)}L${f1(X + c * r2)} ${f1(Y - s * r2)}`; };
      const back = {
        dial: () => `<path d="M${X - 88} ${Y}a88 88 0 0 1 176 0" fill="#fff" fill-opacity=".07"/><path d="${[...Array(19).keys()].map((i) => tick(i * 10, i % 3 ? 80 : 74, 88)).join("")}" stroke="#c7d3ee" stroke-width="2"/>${[0, 45, 90, 135, 180].map((a) => `<text x="${f1(X + Math.cos(a * Math.PI / 180) * (a % 180 ? 103 : 101))}" y="${f1(Y - Math.sin(a * Math.PI / 180) * 100 + 5)}" class="ar-deg">${a}°</text>`).join("")}`,
        gate: () => `<path d="M372 397H600" stroke="#45557c" stroke-width="7"/><path d="M${X + 136} 394V${Y + 8}m-9 0v-12m18 12v-12m-18 12h18" stroke="#97a5c4" stroke-width="5" fill="none"/>`,
        lid: () => `<path d="M452 351H578L569 400H461z" fill="#3f8f5b"/><path d="M452 351H578l-1.5 8H453.5z" fill="#000" opacity=".22"/><path d="M482 364l4 31M515 364v31M548 364l-4 31" stroke="#2f6e45" stroke-width="4"/>`
      }[kind]();
      const arm = {
        dial: `<path d="M-14 -7H70a7 7 0 0 1 0 14H-14a7 7 0 0 1 0-14z" fill="#f4f6fb"/><circle cx="69" cy="0" r="4" fill="#e5393d"/><circle cx="54" r="2" fill="#aab3c4"/><circle cx="40" r="2" fill="#aab3c4"/>`,
        gate: `<rect x="-14" y="-6" width="162" height="12" rx="6" fill="#fff"/><path d="M10 -6h16l8 12H18zM50 -6h16l8 12H58zM90 -6h16l8 12H98zM128 -6h12q8 0 8 6t-8 6h-4z" fill="#e5393d"/>`,
        lid: `<rect x="-81" y="-15" width="28" height="7" rx="3" fill="#2f6e45"/><path d="M-136 -3q0-7 8-7H2V7H-136z" fill="#58b378"/><path d="M-136 -3q0-7 8-7H2v5H-136z" fill="#fff" opacity=".25"/>`
      }[kind];
      const case1 = kind === "lid" ? `<rect x="${X - 9}" y="${Y - 17}" width="26" height="42" rx="4" fill="#1f5fc4"/>` : `<rect x="${X - 20}" y="${Y - 17}" width="58" height="34" rx="4" fill="#1f5fc4"/><rect x="${X - 20}" y="${Y - 17}" width="58" height="6" rx="3" fill="#fff" opacity=".2"/><rect x="${X - 30}" y="${Y - 9}" width="78" height="17" rx="2" fill="#2f74de"/>`;
      return { v5: true, body: back, top: `${case1}<circle cx="${X}" cy="${Y}" r="13" fill="#174a9c"/>
          <g class="ar-arm" data-servo="${pinOf(p.pin)}" data-x="${X}" data-y="${Y}" data-turn-to="${kind === "lid" ? 1 : -1}" transform="translate(${X} ${Y})">${arm}<circle r="9" fill="#dfe5f0"/><path d="M-4 0h8M0 -4v8" stroke="#7b879e" stroke-width="2"/></g>` };
    },
    sonar(p, circuit) {
      const { x: X } = RULE, { Y, H, k } = lane(circuit), h = H * .72, y2 = Y + H + (H < 30 ? 4 : 8), tall = H < 30 ? 22 : 25;
      const can = (y) => `<rect x="394" y="${f1(y)}" width="15" height="${f1(h)}" rx="2" fill="url(#arMetal)"/><rect x="406.5" y="${f1(y)}" width="3.5" height="${f1(h)}" fill="#4c566b"/>`;
      return { v5: true, body: `<rect x="387" y="${Y - H}" width="7" height="${H * 2}" rx="1.5" fill="#1f7a9c"/>${can(Y - H + 4)}${can(Y + H - 4 - h)}
          <rect x="${X}" y="${y2}" width="${RULE.max * k + 8}" height="${tall}" rx="3" fill="#f3d27a"/><path d="${[...Array(21).keys()].map((i) => `M${f1(X + i * 5 * k)} ${y2}v${i % 2 ? 5 : 9}`).join("")}" stroke="#6b5518" stroke-width="1.6"/>${[20, 40, 60, 80, 100].map((c) => `<text x="${f1(X + c * k - (c === 100 ? 5 : 0))}" y="${y2 + tall - 4}" class="ar-cm">${c}</text>`).join("")}`, top: `<path class="ar-beam" d=""/>
          <g class="ar-thing" data-turn="${esc(p.id || "sonar")}" data-scale="${f1(1 / k * 100) / 100}" data-k="${k}" data-mid="${Y}"><rect y="${Y - H + 1}" width="28" height="${H * 2 - 2}" rx="3" fill="#b9854c"/><rect y="${Y - H + 1}" width="7" height="${H * 2 - 2}" rx="2" fill="#d9a76c"/><path d="M17 ${Y - H + 1}v${H * 2 - 2}" stroke="#ead2ab" stroke-width="6" opacity=".75"/><g transform="translate(13 ${Y - H - 12})"><rect x="-31" y="-12" width="62" height="23" rx="8" fill="#0d1730" stroke="#33446f"/><text y="4.5" class="ar-dist"></text></g></g>` };
    }
  };

  // =========================================================
  // СЦЕНА: СТІЛ
  // =========================================================
  function table(circuit) {
    const small = circuit.filter((p) => ON_BOARD[p.type]), big = circuit.filter((p) => ASIDE[p.type]), left = big.length > 0, bx = left ? 34 : 138;
    const wires = [], chips = [], under = []; let colour = 0;
    const next = () => SIGNAL[colour++ % SIGNAL.length];
    const firstPin = (p) => pinOf(p.pin ?? p.pins[0]), home = (p) => { const q = firstPin(p); return p.col !== undefined ? COL(p.col) : q > 13 ? bx + 330 + (q - 14) * 10 : pinX(bx, q) - (p.type === "led" ? 4 : 10); };
    const order = small.map((p) => ({ p, want: home(p), w: ON_BOARD[p.type].w * P + (p.type === "button" ? 14 : 6) })).sort((a, b) => a.want - b.want);
    let n = 0; order.forEach((o) => { if (o.p.type === "button") o.k = ++n; });
    const at = order.length ? spread(order.map((o) => o.want), (i) => order[i].w, COL(2), COL(43)) : [];
    order.forEach((o, i) => { o.x = COL(Math.round((at[i] - 42) / P)); o.made = ON_BOARD[o.p.type].make(o.p, o.x, o.k); });
    const parts = order.map((o) => o.made), grounds = parts.flatMap((m) => m.gnd || []), fives = parts.flatMap((m) => m.v5 || []);

    // земля й живлення деталей
    grounds.forEach(([x, y]) => under.push(jumper(x, y, ROW.minus, "#2b303d"))); fives.forEach(([x, y]) => under.push(jumper(x, y, ROW.plus, "#dc3a3a")));
    // сигнальні дроти: від ніжки вгору до своєї деталі
    let side = 0;
    order.forEach((o) => o.made.sig.forEach(([pin, x, y, c]) => {
      const p = pinOf(pin), hx = pinX(bx, p), color = c || next();
      if (p > 13) { const rx = bx + (left ? 331 : 340) + side++ * 9; wires.push(strand(bend([[hx, 380], [hx, 393], [rx, 393], [rx, 238], [x, 206], [x, y]], 12), color) + plug(hx, 372) + hole(x, y)); chips.push([rx, 318, pinName(p), color, 1]); }
      else { wires.push(strand(`M${hx} 252C${hx} 222 ${x} 220 ${x} ${y}`, color) + plug(hx, 236) + hole(x, y)); chips.push([(hx + x) / 2, 221, pinName(p), color]); }
    }));
    // великі деталі: їхні дроти йдуть над платою праворуч
    const sides = big.map((p) => ({ p, made: ASIDE[p.type](p, circuit) })), servo = big.find((p) => p.type === "servo"), sonar = big.find((p) => p.type === "sonar");
    if (sonar) {
      const { Y, H } = lane(circuit), to = [[-.55, "#22a35a", sonar.trig], [.05, "#2f7dff", sonar.echo]];
      to.forEach(([k, color, pin], i) => { const hx = pinX(bx, pin), y = Y + H * k, x = 371 + i * 7; wires.push(strand(bend([[hx, 252], [hx, 238 - i * 7], [x, 238 - i * 7], [x, y], [386, y]], 6), color, 4) + plug(hx, 236)); chips.push([hx, 229, pinName(pin), color]); });
      under.push(strand(bend([[COL(26), ROW.plus], [COL(26), 226], [364, 226], [364, Y - H * .85], [386, Y - H * .85]], 6), "#dc3a3a", 4) + hole(COL(26), ROW.plus), strand(bend([[COL(29), ROW.minus], [COL(29), 226], [385, 226], [385, Y + H * .65], [387, Y + H * .65]], 3), "#2b303d", 4) + hole(COL(29), ROW.minus));
    }
    if (servo) {
      const hx = pinX(bx, servo.pin), { X, Y } = SEAT[servo.arm || "dial"], lid = servo.arm === "lid", r = lid ? 584 : 585, end = lid ? (k) => [[r + k * 5, Y - 16]] : (k) => [[r + k * 5, 394 - k * 5], [X + 22 - k * 6, 394 - k * 5], [X + 22 - k * 6, Y + 14]];
      const run = (k, from, color) => strand(bend([...from, ...end(k)], 8), color, 4), x = (k) => r + k * 5;
      wires.push(run(0, [[hx, 252], [hx, 236], [x(0), 236]], "#f0922b") + plug(hx, 236)); chips.push([hx, 231, pinName(servo.pin), "#f0922b"]);
      under.push(run(1, [[COL(41), ROW.plus], [COL(41), 228], [x(1), 228]], "#dc3a3a") + hole(COL(41), ROW.plus), run(2, [[COL(43), ROW.minus], [COL(43), 220], [x(2), 220]], "#7a4a2c") + hole(COL(43), ROW.minus));
    }
    // спільні GND і 5V
    const gx = pinX(bx, 13) - P, lowest = Math.min(gx, ...order.flatMap((o) => o.made.sig.filter((s) => pinOf(s[0]) < 14).map((s) => (pinX(bx, pinOf(s[0])) + s[1]) / 2)));
    const rail = COL(Math.max(1, Math.round((Math.min(gx, lowest * 2 - gx - 44) - 42 - 26) / P)));
    wires.push(strand(`M${gx} 252C${gx} 224 ${rail} 226 ${rail} ${ROW.minus}`, "#2b303d") + plug(gx, 236) + hole(rail, ROW.minus)); chips.push([(gx + rail) / 2 - 6, 223, "GND", "#2b303d"]);
    if (fives.length || sides.some((s) => s.made.v5)) {
      const vx = bx + 188, v = left ? 9 : 104, c = COL(left ? 0 : 3), route = [[vx, 380], [vx, 393], [v, 393], [v, 240], [c, 226], [c, ROW.plus]];
      wires.push(strand(bend(route, 12), "#dc3a3a") + plug(vx, 372) + hole(...route[route.length - 1])); chips.push([left ? 15 : 104, 326, "5V", "#dc3a3a", 1]);
    }
    // бірки з номерами ніжок не налазять одна на одну
    const row = chips.filter((c) => !c[4]).sort((a, b) => a[0] - b[0]), size = (c) => c[2].length > 2 ? 36 : 26, px = row.length ? spread(row.map((c) => c[0] - size(c) / 2), (i) => size(row[i]) + 2, 4, 598) : [];
    row.forEach((c, i) => { c[0] = px[i] + size(c) / 2; });

    const halos = parts.map((m) => m.halo || "").join(""), dark = circuit.some((p) => p.type === "light");
    const inside = `<rect width="600" height="400" fill="#1d2a49"/><rect width="600" height="400" fill="url(#arMat)"/>${breadboard()}${uno(bx)}${under.join("")}${parts.map((m) => m.under || "").join("")}${sides.map((s) => s.made.body).join("")}${wires.join("")}${sides.map((s) => s.made.top).join("")}${dark ? "" : halos}${parts.map((m) => m.body).join("")}${chips.map((c) => chip(...c)).join("")}${dark ? `<rect width="600" height="400" fill="#050a1c" class="ar-night" opacity="0"/>${halos}` : ""}${parts.map((m) => m.light || "").join("")}`;
    // крупний план: деталі посередині, пропорції завжди 3:2
    const near = order.length && !left, from = near ? Math.min(...order.map((o) => o.x)) - 30 : 0, to = near ? Math.max(...order.map((o) => o.x + o.w)) + 24 : 600, w = Math.min(600, Math.max(356, to - from)), mid = (from + to) / 2;
    return { inside, crop: [Math.max(0, Math.min(600 - w, mid - w / 2)), 0, w, w / 1.5] };
  }

  // =========================================================
  // СЦЕНА: ПОЛЕ РОБОТА
  // =========================================================
  const S = 10 / 3; // точок на сантиметр
  function arena(world, robot) {
    const w = world, pts = (list) => list.map((p) => p.map((v) => f1(v * S)).join(" ")).join("L"), out = [];
    const track = w.line ? ar.curve(w.line, w.closed) : null;
    out.push(`<rect width="600" height="400" fill="#eef2f8"/><rect width="600" height="400" fill="url(#arField)"/>`);
    if (w.ring) { const [x, y, r] = w.ring; out.push(`<rect width="600" height="400" fill="#33415f"/><rect width="600" height="400" fill="url(#arMat)"/><circle cx="${x * S + 5}" cy="${y * S + 7}" r="${r * S}" fill="#000" opacity=".3"/><circle cx="${x * S}" cy="${y * S}" r="${r * S}" fill="#f6f8fc"/><circle cx="${x * S}" cy="${y * S}" r="${(r - (w.edge || 4)) * S}" fill="#1a1e29"/><path d="M${x * S - 12} ${y * S - 26}v52M${x * S + 12} ${y * S - 26}v52" stroke="#a3542e" stroke-width="5"/>`); }
    if (track) out.push(`<path d="M${pts(track)}" fill="none" stroke="#12151d" stroke-width="${(w.lineWidth || 2.4) * S}" stroke-linejoin="round" stroke-linecap="round"/>`);
    (w.marks || []).forEach(([x, y, a, b]) => out.push(`<rect x="${x * S}" y="${y * S}" width="${a * S}" height="${b * S}" fill="#12151d"/>`));
    (w.goals || []).forEach(([x, y, r], i) => out.push(`<g class="ar-goal" data-goal="${i}"><circle cx="${x * S}" cy="${y * S}" r="${r * S}" fill="#ffb020" fill-opacity=".2" stroke="#f29a00" stroke-width="3" stroke-dasharray="9 7"/>${w.goals.length > 1 ? `<text x="${x * S}" y="${y * S + 7}" class="ar-num">${i + 1}</text>` : ""}</g>`));
    (w.boxes || []).forEach(([x, y, a, b]) => out.push(`<rect x="${x * S + 4}" y="${y * S + 5}" width="${a * S}" height="${b * S}" rx="4" fill="#0b1830" opacity=".25"/><rect x="${x * S}" y="${y * S}" width="${a * S}" height="${b * S}" rx="4" fill="#c08a50"/><rect x="${x * S}" y="${y * S}" width="${a * S}" height="${b * S}" rx="4" fill="none" stroke="#8f6232" stroke-width="2"/>${a > b ? `<path d="M${x * S} ${(y + b / 2) * S}h${a * S}" stroke="#e7cd9f" stroke-width="9" opacity=".8"/>` : `<path d="M${(x + a / 2) * S} ${y * S}v${b * S}" stroke="#e7cd9f" stroke-width="9" opacity=".8"/>`}`));
    (w.cones || []).forEach(([x, y]) => out.push(`<circle cx="${x * S + 3}" cy="${y * S + 4}" r="13" fill="#0b1830" opacity=".25"/><circle cx="${x * S}" cy="${y * S}" r="13" fill="#ff7a1a"/><circle cx="${x * S}" cy="${y * S}" r="8" fill="#fff"/><circle cx="${x * S}" cy="${y * S}" r="4.5" fill="#ff7a1a"/>`));
    if (!w.open) out.push(`<rect x="2" y="2" width="596" height="396" rx="5" fill="none" stroke="#a87b48" stroke-width="6"/><rect x="5" y="5" width="590" height="390" rx="3" fill="none" stroke="#7d5a31" stroke-width="1.5"/>`);
    const flag = w.goals?.length === 1 ? w.goals[0] : null; if (flag) out.push(`<path d="M${flag[0] * S} ${flag[1] * S + 6}V${flag[1] * S - 44}" stroke="#5b6478" stroke-width="4" stroke-linecap="round"/><path d="M${flag[0] * S} ${flag[1] * S - 44}l34 11-34 12z" fill="#e5393d"/>`);
    // робот: вигляд згори, ніс праворуч
    const bot = (c1, c2, eye, act) => `<g class="${act}"><rect x="-27" y="-20" width="50" height="46" rx="11" fill="#0b1830" opacity=".25"/><g class="ar-wheel"><rect x="-15" y="-27" width="25" height="10" rx="3.5" fill="#20242e"/><path d="M-11 -22h17" stroke="#7b879e" stroke-width="5" stroke-dasharray="2.5 3.5"/></g><g class="ar-wheel"><rect x="-15" y="17" width="25" height="10" rx="3.5" fill="#20242e"/><path d="M-11 22h17" stroke="#7b879e" stroke-width="5" stroke-dasharray="2.5 3.5"/></g>
        <rect x="-28" y="-20" width="52" height="40" rx="11" fill="${c1}"/><rect x="-28" y="-20" width="52" height="40" rx="11" fill="none" stroke="${c2}" stroke-width="2"/><rect x="-21" y="-12" width="22" height="24" rx="3" fill="#0d7488"/><rect x="-15" y="-7" width="9" height="14" rx="1.5" fill="#181b22"/><path d="M-3 -9v18" stroke="#15181f" stroke-width="3"/>
        <rect x="9" y="-17" width="13" height="34" rx="5" fill="${c2}"/><circle cx="19" cy="-8.5" r="7" fill="#f4f7fd"/><circle cx="19" cy="8.5" r="7" fill="#f4f7fd"/><circle cx="21.5" cy="-8.5" r="3.2" fill="${eye}"/><circle cx="21.5" cy="8.5" r="3.2" fill="${eye}"/></g>`;
    out.push(`<path class="ar-trail" d=""/><path class="ar-beam" d=""/>`);
    if (w.opp) out.push(`<g class="ar-opp">${bot("#e4572e", "#a83415", "#7a1d06", "ar-foe")}</g>`);
    out.push(`<g class="ar-bot">${bot("#2f7dff", "#1b55c0", "#0b1a3d", "ar-me")}${robot.lineL !== undefined && (track || w.ring || w.marks) ? `<rect x="22" y="-13" width="15" height="26" rx="4" fill="#20242e"/><circle cx="${ROBOT.line[0] * S}" cy="${-ROBOT.line[1] * S}" r="4.2" class="ar-eye"/><circle cx="${ROBOT.line[0] * S}" cy="${ROBOT.line[1] * S}" r="4.2" class="ar-eye"/>` : ""}</g>`);
    return { inside: out.join(""), crop: [0, 0, 600, 400] };
  }

  // =========================================================
  // ЖИВА КАРТИНКА
  // =========================================================
  function scene(host, { circuit, world = null, mini = false } = {}) {
    defs(); circuit = ar.parts(circuit); const robot = circuit.find((p) => p.type === "robot"), made = robot ? arena(world, robot) : table(circuit), crop = mini ? made.crop : [0, 0, 600, 400];
    host.innerHTML = `<svg class="ar-svg" viewBox="${crop.map(f1).join(" ")}" role="img" aria-label="${robot ? "Поле робота" : "Плата й деталі"}"><g fill="none">${made.inside}</g></svg>`;
    const svg = host.firstElementChild, all = (s) => [...svg.querySelectorAll(s)], one = (s) => svg.querySelector(s), was = new Map();
    const put = (el, a, v) => { const k = was.get(el) || {}; if (k[a] === v) return; k[a] = v; was.set(el, k); el.setAttribute(a, v); };
    const lamps = all("[data-lamp]"), rgbs = all("[data-rgb]"), buttons = all("[data-press]"), knobs = all(".ar-knob"), waves = one(".ar-waves"), arms = all("[data-servo]"), thing = one(".ar-thing"), beam = one(".ar-beam"), night = one(".ar-night"), l = one(".ar-l"), tx = one(".ar-tx");
    const eye = (v) => v <= 0 ? 0 : Math.round(Math.pow(Math.min(1, v / 255), .42) * 100) / 100; // око чутливіше до слабкого світла
    const lightId = circuit.find((p) => p.type === "light")?.id || "light", bot = one(".ar-bot"), opp = one(".ar-opp"), trail = one(".ar-trail"), eyes = all(".ar-eye"), wheels = all(".ar-me .ar-wheel path"), goals = all("[data-goal]");
    let path = [], turn = [0, 0], last = 0;

    function update(B) {
      const g = {}, glow = (p) => g[p] ??= B.glow(p);
      lamps.forEach((n) => put(n, "opacity", eye(glow(+n.dataset.lamp))));
      rgbs.forEach((n) => { const c = n.dataset.rgb.split(",").map((p) => glow(+p)), top = Math.max(...c), mix = `rgb(${c.map((v) => Math.round(255 * Math.pow(top ? v / top : 0, .7))).join(",")})`; put(n, "opacity", eye(top)); put(n, "style", `--mix:${mix}`); });
      if (l) { put(l, "opacity", eye(glow(13))); put(tx, "opacity", B.us - B.txAt < 40000 ? 1 : 0); }
      buttons.forEach((n) => put(n, "class", B.inputs[n.dataset.press] ? "ar-btn on" : "ar-btn"));
      knobs.forEach((n) => put(n, "transform", `rotate(${Math.round(B.inputs[n.parentNode.dataset.turn] / 1023 * 270 - 135)} ${n.dataset.x} ${n.dataset.y})`));
      if (night) put(night, "opacity", f1(Math.max(0, 1 - B.inputs[lightId] / 900) * .72));
      if (waves) { put(waves, "opacity", B.freq ? 1 : 0); if (B.freq) { const t = waves.querySelector("text"), s = `${B.freq} Гц · ${note(B.freq)}`; if (t.textContent !== s) t.textContent = s; } }
      arms.forEach((n) => { const s = B.servos.find((v) => v.pin === +n.dataset.servo); put(n, "transform", `translate(${n.dataset.x} ${n.dataset.y}) rotate(${f1((s ? s.angle() : 0) * n.dataset.turnTo)})`); });
      if (thing) {
        const d = Math.round(B.inputs[thing.dataset.turn]), x = RULE.x + Math.min(RULE.max, d) * thing.dataset.k; put(thing, "transform", `translate(${f1(x)} 0)`); const t = thing.querySelector(".ar-dist"); if (t.textContent !== `${d} см`) t.textContent = `${d} см`;
        put(beam, "d", B.us - (B.heard ?? -1e9) < 700000 ? `M410 ${+thing.dataset.mid - 10}L${f1(x)} ${f1(+thing.dataset.mid - 12 - (x - 410) * .1)}V${f1(+thing.dataset.mid + 12 + (x - 410) * .1)}L410 ${+thing.dataset.mid + 10}z` : "");
      }
      const W = B.world; if (!W) return;
      put(bot, "transform", `translate(${f1(W.x * S)} ${f1(W.y * S)}) rotate(${f1(W.a * 180 / Math.PI)})`);
      if (opp) put(opp, "transform", `translate(${f1(W.opp.x * S)} ${f1(W.opp.y * S)}) rotate(${f1(W.opp.a * 180 / Math.PI)})`);
      const dt = (B.us - last) / 1e6; last = B.us; [W.vl, W.vr].forEach((v, i) => { turn[i] = (turn[i] - v * dt * S) % 600; if (wheels[i]) put(wheels[i], "stroke-dashoffset", f1(turn[i])); });
      const [px, py] = path[path.length - 1] || [-99, -99]; if (Math.hypot(W.x - px, W.y - py) > 1.5) { path.push([W.x, W.y]); if (path.length > 500) path.splice(0, 100); put(trail, "d", `M${path.map((p) => `${f1(p[0] * S)} ${f1(p[1] * S)}`).join("L")}`); }
      eyes.forEach((n, i) => put(n, "class", W.black(i ? 1 : -1) ? "ar-eye on" : "ar-eye"));
      if (B.us - (B.heard ?? -1e9) < 700000) { const d = Math.min(W.distance(), 200), a = W.a, ex = W.x + Math.cos(a) * ROBOT.eye, ey = W.y + Math.sin(a) * ROBOT.eye, q = (k) => `${f1((ex + Math.cos(a + k) * d) * S)} ${f1((ey + Math.sin(a + k) * d) * S)}`; put(beam, "d", `M${f1(ex * S)} ${f1(ey * S)}L${q(-W.cone)}A${f1(d * S)} ${f1(d * S)} 0 0 1 ${q(W.cone)}z`); } else put(beam, "d", "");
      goals.forEach((n) => { const [x, y, r] = world.goals[+n.dataset.goal]; if (Math.hypot(W.x - x, W.y - y) < r) put(n, "class", "ar-goal on"); });
    }
    return { svg, update, reset() { path = []; last = 0; if (trail) put(trail, "d", ""); goals.forEach((n) => put(n, "class", "ar-goal")); } };
  }

  /** Що з чим з’єднати на справжній платі */
  function wiring(circuit) {
    circuit = ar.parts(circuit); const n = (p) => pinName(pinOf(p)); let k = 0, count = circuit.filter((p) => p.type === "button").length;
    return circuit.flatMap((p) => {
      switch (p.type) {
        case "led": return [[`Світлодіод ${WORD[p.color || "red"]}`, `ніжка ${n(p.pin)} → резистор 220 Ом → довга ніжка світлодіода; коротка → GND`]];
        case "rgb": return [["RGB-світлодіод", `${p.pins.map(n).join(", ")} → резистори 220 Ом → R, G, B; найдовша ніжка → GND`]];
        case "button": return [[count > 1 ? `Кнопка ${++k}` : "Кнопка", `один бік → ніжка ${n(p.pin)}, другий → GND`]];
        case "pot": return [["Потенціометр", `крайні ніжки → 5V і GND, середня → ${n(p.pin)}`]];
        case "light": return [["Датчик світла", `VCC → 5V, GND → GND, S → ${n(p.pin)}`]];
        case "motion": return [["Датчик руху", `VCC → 5V, GND → GND, OUT → ${n(p.pin)}`]];
        case "buzzer": return [["П’єзопищалка", `плюс → ніжка ${n(p.pin)}, мінус → GND`]];
        case "servo": return [["Сервомотор", `помаранчевий → ${n(p.pin)}, червоний → 5V, коричневий → GND`]];
        case "sonar": return [["Датчик відстані HC-SR04", `VCC → 5V, TRIG → ${n(p.trig)}, ECHO → ${n(p.echo)}, GND → GND`]];
        case "robot": return [["Драйвер моторів L298N", `ENA → ${p.ena}, IN1 → ${p.in1}, IN2 → ${p.in2}, IN3 → ${p.in3}, IN4 → ${p.in4}, ENB → ${p.enb}`], ...(p.trig !== undefined ? [["Датчик відстані HC-SR04", `TRIG → ${p.trig}, ECHO → ${p.echo}`]] : []), ...(p.lineL !== undefined ? [["Датчики лінії", `лівий → ${n(p.lineL)}, правий → ${n(p.lineR)}`]] : []), ["У твого робота інші ніжки?", "зміни їхні номери в setup() і в готових функціях"]];
      }
      return [];
    });
  }

  return { scene, wiring, PAINT, WORD };
})();
