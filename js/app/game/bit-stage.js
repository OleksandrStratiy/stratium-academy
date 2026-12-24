window.App = window.App || {};

/**
 * bit-stage.js — сцена гри «Пригоди Біта»: світ, клітинки, Біт і рух.
 * Усе намальовано в SVG. Правила гри тут не перевіряються — лише програються події з bit-core.js.
 */
window.App.bitStage = (function () {
  "use strict";

  const W = 96, H = 78, DEPTH = 24;
  const PAINT = { red: "#e5383b", yellow: "#ffd23f", blue: "#1f86ff", green: "#2fae5b", black: "#2b2d42" };

  // Світи: дві барви підлоги, бік плитки, тло
  const THEMES = {
    meadow: { a: "#93d468", b: "#82c857", side: "#9a6a3c", edge: "#6aa943", sky: ["#bfe9ff", "#e9f9ec"], wall: tree },
    sea: { a: "#f3d199", b: "#e9c283", side: "#a87642", edge: "#c99a5b", sky: ["#38b6de", "#1183b8"], wall: rock },
    cave: { a: "#8577c9", b: "#7768bb", side: "#3b2f6e", edge: "#5c4f9e", sky: ["#1b1440", "#33256b"], wall: rock },
    studio: { a: "#ffffff", b: "#f6f1e7", side: "#cdbfa4", edge: "#e3d8c2", sky: ["#ffd9a8", "#f7b27c"], wall: rock },
    space: { a: "#cdd8ec", b: "#bccae3", side: "#55648c", edge: "#93a4c8", sky: ["#0c1230", "#262a63"], wall: rock }
  };

  const el = (tag, attrs = {}, html = "") => {
    const n = document.createElementNS("http://www.w3.org/2000/svg", tag);
    for (const k in attrs) n.setAttribute(k, attrs[k]);
    if (html) n.innerHTML = html;
    return n;
  };
  const X = (c) => c * W + W / 2, Y = (r) => r * H + H / 2;
  const wait = (ms) => new Promise((ok) => setTimeout(ok, ms));
  const calm = () => window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

  // =========================================================
  // ПРЕДМЕТИ
  // =========================================================
  function tree() {
    return `<ellipse cx="0" cy="22" rx="30" ry="9" fill="#000" opacity=".16"/><rect x="-7" y="-8" width="14" height="30" rx="5" fill="#8a5a33"/><path d="M0-8h7v25q0 5-5 5h-2z" fill="#6f4526"/>
      <circle cx="-17" cy="-22" r="19" fill="#3f9b45"/><circle cx="18" cy="-20" r="20" fill="#2f8439"/><circle cx="0" cy="-42" r="24" fill="#4caf50"/><circle cx="-7" cy="-50" r="11" fill="#7ccf6c" opacity=".8"/>
      <circle cx="13" cy="-34" r="4" fill="#ef4444"/><circle cx="-15" cy="-20" r="4" fill="#ef4444"/>`;
  }
  function rock() {
    return `<ellipse cx="0" cy="24" rx="36" ry="9" fill="#000" opacity=".18"/><path d="M-36 22q-4-24 12-34 6-20 24-18 20-4 26 16 14 12 10 36z" fill="#8d99ae"/>
      <path d="M8-30q18-1 23 18 9 12 5 34H8q12-26 0-52z" fill="#6c788f"/><path d="M-22-8q6-16 18-16" stroke="#c4cddb" stroke-width="5" stroke-linecap="round" fill="none"/>`;
  }
  const crystal = () => `<ellipse cx="0" cy="20" rx="16" ry="5" fill="#000" opacity=".18"/><g class="bg-bob"><path d="M0-34 17-13 0 14-17-13z" fill="#22d3ee"/><path d="M0-34 17-13H0z" fill="#a5f3fc"/><path d="M0-13h17L0 14z" fill="#0891b2"/><path d="M0-34-17-13H0z" fill="#67e8f9"/><path d="M-6-24l-6 8" stroke="#fff" stroke-width="3" stroke-linecap="round"/></g>`;
  const flag = () => `<ellipse cx="-6" cy="20" rx="15" ry="5" fill="#000" opacity=".18"/><rect x="-10" y="-52" width="6" height="72" rx="3" fill="#f1f5f9"/><rect x="-7" y="-52" width="3" height="72" fill="#94a3b8"/><path class="bg-wave" d="M-4-50q12-7 22 0t20-1v28q-10 7-20 1t-22 0z" fill="#ef4444"/><circle cx="-7" cy="-54" r="5" fill="#fbbf24"/>`;

  // =========================================================
  // БІТ: обличчям, боком, спиною
  // =========================================================
  const SHELL = `fill="#f4f7fb"`, SHADE = `fill="#cfd9e6"`;
  const vysh = (x, w) => { let s = `<rect x="${x}" y="78" width="${w}" height="8" fill="#fff7f5"/>`; for (let i = x + 4; i < x + w - 2; i += 8) s += `<path d="M${i} 78.6l3.4 3.4-3.4 3.4-3.4-3.4z" fill="#dc2626"/>`; return s; };
  const feet = (a, b) => `<rect x="${a}" y="95" width="15" height="10" rx="5" fill="#94a3b8"/><rect x="${b}" y="95" width="15" height="10" rx="5" fill="#94a3b8"/>`;
  const ant = `<path d="M50 16V6" stroke="#94a3b8" stroke-width="3.5"/><circle cx="50" cy="5" r="5.5" fill="#fb923c"/><circle cx="48" cy="3.4" r="1.7" fill="#fff"/>`;
  const FACES = {
    front: {
      idle: `<rect x="31" y="34" width="8" height="12" rx="4"/><rect x="61" y="34" width="8" height="12" rx="4"/><path d="M43 52q7 5 14 0" class="ln"/>`,
      happy: `<path d="M28 42q7-10 14 0M58 42q7-10 14 0M40 49q10 11 20 0" class="ln"/>`,
      dizzy: `<path d="M29 35l10 10M39 35l-10 10M61 35l10 10M71 35l-10 10M41 55q9-7 18 0" class="ln"/>`
    },
    side: {
      idle: `<rect x="66" y="34" width="8" height="12" rx="4"/><path d="M66 53q6 3 11 0" class="ln"/>`,
      happy: `<path d="M63 42q7-10 14 0M62 50q8 8 15 0" class="ln"/>`,
      dizzy: `<path d="M64 35l10 10M74 35l-10 10M64 55q6-6 12 0" class="ln"/>`
    }
  };
  function robot(d, mood) {
    const face = (view) => `<g class="bg-face">${FACES[view][mood] || FACES[view].idle}</g>`;
    if (d === 1) return `${feet(31, 54)}<rect x="13" y="74" width="10" height="20" rx="5" ${SHADE}/><rect x="77" y="74" width="10" height="20" rx="5" ${SHADE}/><rect x="24" y="68" width="52" height="31" rx="14" ${SHELL}/>${vysh(24, 52)}<path d="M62 68h1q13 0 13 14v3q0 14-13 14h-3q8-14 2-31z" fill="#0f172a" opacity=".09"/>
      ${ant}<rect x="4" y="32" width="10" height="20" rx="5" fill="#fb923c"/><rect x="86" y="32" width="10" height="20" rx="5" fill="#fb923c"/><rect x="9" y="14" width="82" height="58" rx="22" ${SHELL}/><path d="M9 52q0 20 22 20h38q22 0 22-20-6 11-24 11H33q-18 0-24-11z" ${SHADE}/><rect x="18" y="22" width="64" height="42" rx="14" fill="#0b1324"/>${face("front")}`;
    if (d === 3) return `${feet(31, 54)}<rect x="13" y="74" width="10" height="20" rx="5" ${SHADE}/><rect x="77" y="74" width="10" height="20" rx="5" ${SHADE}/><rect x="24" y="68" width="52" height="31" rx="14" ${SHELL}/>${vysh(24, 52)}
      ${ant}<rect x="4" y="32" width="10" height="20" rx="5" fill="#fb923c"/><rect x="86" y="32" width="10" height="20" rx="5" fill="#fb923c"/><rect x="9" y="14" width="82" height="58" rx="22" ${SHELL}/><path d="M9 52q0 20 22 20h38q22 0 22-20-6 11-24 11H33q-18 0-24-11z" ${SHADE}/><rect x="33" y="28" width="34" height="28" rx="8" fill="#dbe3ee"/><path d="M39 36h22M39 42h22M39 48h22" stroke="#94a3b8" stroke-width="3" stroke-linecap="round"/>`;
    const side = `${feet(34, 52)}<rect x="30" y="68" width="42" height="31" rx="14" ${SHELL}/>${vysh(30, 42)}<rect x="44" y="74" width="11" height="21" rx="5.5" ${SHADE}/>
      ${ant}<rect x="11" y="14" width="78" height="58" rx="22" ${SHELL}/><path d="M11 52q0 20 22 20h34q22 0 22-20-6 11-24 11H35q-18 0-24-11z" ${SHADE}/><path d="M56 22h19q14 0 14 14v14q0 14-14 14H56q-8 0-8-9V31q0-9 8-9z" fill="#0b1324"/><rect x="24" y="32" width="12" height="20" rx="6" fill="#fb923c"/>${face("side")}`;
    return d === 2 ? `<g transform="matrix(-1 0 0 1 100 0)">${side}</g>` : side;
  }

  // =========================================================
  // ТЛО
  // =========================================================
  function backdrop(name) {
    const t = THEMES[name], g = `<defs><linearGradient id="bgSky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${t.sky[0]}"/><stop offset="1" stop-color="${t.sky[1]}"/></linearGradient></defs><rect width="800" height="600" fill="url(#bgSky)"/>`;
    const cloud = (x, y, k) => `<g transform="translate(${x} ${y}) scale(${k})" fill="#fff" opacity=".85"><circle r="22"/><circle cx="26" cy="-10" r="28"/><circle cx="56" cy="0" r="21"/><rect x="-14" y="0" width="82" height="22" rx="11"/></g>`;
    const rnd = (() => { let s = 7; return (n) => (s = (s * 73 + 41) % 997) % n; })();
    const more = {
      meadow: () => `<circle cx="690" cy="80" r="44" fill="#ffe27a"/>${cloud(90, 90, 1)}${cloud(480, 60, .8)}${cloud(300, 150, .55)}<path d="M0 430q160-120 330-30t470-60v260H0z" fill="#b5e3a0"/><path d="M0 500q220-90 420-20t380-30v150H0z" fill="#9dd687"/>`,
      sea: () => { let s = ""; for (let i = 0; i < 46; i++) { const x = rnd(780), y = rnd(590); s += `<path d="M${x} ${y}q9-8 18 0t18 0" stroke="#fff" stroke-width="3" fill="none" stroke-linecap="round" opacity=".28"/>`; } return s + `<g transform="translate(690 92)"><path d="M-46 14h92l-16 26h-60z" fill="#b4472f"/><path d="M-3 12v-70l44 62z" fill="#fff"/><path d="M-8 12v-52l-30 48z" fill="#fde68a"/></g>`; },
      cave: () => { let s = ""; for (let x = 0; x < 800; x += 62) s += `<path d="M${x} 0h62l-${20 + rnd(18)} ${40 + rnd(80)}z" fill="#120d30"/>`; for (let i = 0; i < 12; i++) { const x = rnd(780), y = 420 + rnd(170); s += `<path d="M${x} ${y}l10-${26 + rnd(26)} 10 ${30} z" fill="${i % 2 ? "#e879f9" : "#38bdf8"}" opacity=".5"/>`; } return s; },
      studio: () => { let s = ""; for (let y = 0; y < 600; y += 75) s += `<path d="M0 ${y}h800" stroke="#e39a5f" stroke-width="3" opacity=".4"/>`; Object.values(PAINT).slice(0, 4).forEach((c, i) => { const [x, y] = [[80, 90], [715, 120], [90, 505], [700, 500]][i]; s += `<g fill="${c}" opacity=".85"><circle cx="${x}" cy="${y}" r="36"/><circle cx="${x + 40}" cy="${y - 20}" r="13"/><circle cx="${x - 34}" cy="${y + 30}" r="10"/><circle cx="${x + 24}" cy="${y + 42}" r="7"/></g>`; }); return s; },
      space: () => { let s = ""; for (let i = 0; i < 90; i++) s += `<circle cx="${rnd(800)}" cy="${(rnd(997) * 7) % 600}" r="${1 + rnd(3) * .7}" fill="#fff" opacity="${.4 + rnd(5) / 10}"/>`; return s + `<circle cx="680" cy="110" r="58" fill="#f59e0b"/><path d="M640 68q34 22 96 18M624 116q50 26 110 14" stroke="#b45309" stroke-width="9" fill="none" opacity=".55"/><ellipse cx="680" cy="114" rx="96" ry="17" fill="none" stroke="#fde68a" stroke-width="8" transform="rotate(-16 680 114)" opacity=".85"/><circle cx="90" cy="500" r="30" fill="#94a3b8"/><circle cx="80" cy="492" r="7" fill="#64748b"/><circle cx="100" cy="508" r="5" fill="#64748b"/>`; }
    };
    return `<svg class="bg-sky" viewBox="0 0 800 600" preserveAspectRatio="xMidYMid slice" aria-hidden="true">${g}${more[name]()}</svg>`;
  }

  // =========================================================
  // СЦЕНА
  // =========================================================
  /** @param {HTMLElement} host @param {object} level @param {string} themeName */
  function create(host, level, themeName) {
    const t = THEMES[themeName] || THEMES.meadow;
    host.innerHTML = backdrop(THEMES[themeName] ? themeName : "meadow");
    const svg = el("svg", { class: "bg-board", role: "img", "aria-label": "Карта рівня" });
    host.append(svg);
    let map, rows, bit, pose, mood = "idle", tiles, things, speed = 1, token = 0;

    const time = (ms) => ms / speed / (calm() ? 4 : 1);
    /** Плавна зміна від 0 до 1; якщо сцену скинули — тихо зупиняється */
    const tween = (ms, draw) => new Promise((ok) => {
      const my = token, t0 = performance.now(), dur = time(ms);
      const tick = (now) => {
        if (my !== token) return ok(false);
        const p = Math.min(1, (now - t0) / dur); draw(p);
        if (p < 1) requestAnimationFrame(tick); else ok(true);
      };
      requestAnimationFrame(tick);
    });
    const ease = (p) => p < .5 ? 2 * p * p : 1 - 2 * (1 - p) * (1 - p);

    function place(c, r, { up = 0, sx = 1, sy = 1, op = 1 } = {}) {
      const row = rows[Math.max(0, Math.min(rows.length - 1, Math.ceil(r - .001)))];
      if (bit.parentNode !== row) row.append(bit);
      bit.setAttribute("transform", `translate(${X(c)} ${Y(r) + 12}) scale(${sx} ${sy}) translate(-50 -106)`);
      bit.style.opacity = op;
      bit.firstChild.setAttribute("transform", `translate(0 ${-up})`);
      bit.dataset.up = up;
    }
    const redraw = () => { bit.firstChild.innerHTML = robot(pose.d, mood); };

    function reset(index = 0) {
      token++;
      map = window.App.bitCore.parseMap(level.maps[index], level.start);
      pose = { ...map.start }; mood = "idle"; tiles = new Map(); things = new Map(); rows = [];
      const cols = Math.max(map.cols, 5), rws = Math.max(map.rows, 3);
      const w = cols * W + 40, h = rws * H + 110, dx = (map.cols * W - w) / 2, dy = (map.rows * H - h) / 2 - 22;
      svg.setAttribute("viewBox", `${dx} ${dy} ${w} ${h}`);
      svg.innerHTML = "";
      for (let r = 0; r < map.rows; r++) {
        const g = el("g"), floor = el("g"); g.append(floor); svg.append(g); rows.push(g);
        for (let c = 0; c < map.cols; c++) {
          const cell = map.cells.get(`${r},${c}`); if (!cell) continue;
          const x = c * W, y = r * H;
          const tile = el("g", {}, `<rect x="${x + 1}" y="${y + 4}" width="${W - 2}" height="${H + DEPTH - 6}" rx="15" fill="${t.side}"/><rect x="${x + 1}" y="${y + 1}" width="${W - 2}" height="${H - 1}" rx="15" fill="${t.edge}"/><rect class="top" x="${x + 1}" y="${y + 1}" width="${W - 2}" height="${H - 7}" rx="15" fill="${(r + c) % 2 ? t.a : t.b}"/>`);
          if (cell.want) tile.insertAdjacentHTML("beforeend", `<ellipse class="want" cx="${X(c)}" cy="${Y(r) - 3}" rx="19" ry="14" fill="${PAINT[cell.want]}" fill-opacity=".28" stroke="${PAINT[cell.want]}" stroke-width="5" stroke-dasharray="9 6"/>`);
          floor.append(tile); tiles.set(`${r},${c}`, tile);
          const thing = cell.wall ? t.wall() : cell.crystal ? crystal() : cell.flag ? flag() : "";
          if (thing) { const o = el("g", { transform: `translate(${X(c)} ${Y(r)})` }, thing); g.append(o); things.set(`${r},${c}`, o); }
        }
      }
      bit = el("g", { class: "bg-bit" }, `<g></g>`);
      bit.insertAdjacentHTML("afterbegin", ""); redraw(); place(pose.c, pose.r);
    }

    function bubble(text, ok) {
      const b = el("g", { class: "bg-look", transform: `translate(${X(pose.c)} ${Y(pose.r) - 104})` }, `<rect x="-24" y="-22" width="48" height="38" rx="14" fill="#fff"/><path d="M-7 14h14l-7 10z" fill="#fff"/><text y="6" text-anchor="middle" font-size="25" font-weight="900" font-family="system-ui, sans-serif" fill="${ok ? "#15803d" : "#b91c1c"}">${text}</text>`);
      svg.append(b); setTimeout(() => b.remove(), time(420));
    }

    const moves = {
      async move(e) {
        const { r, c } = pose; pose.r = e.r; pose.c = e.c;
        await tween(330, (p) => { const q = ease(p), j = Math.sin(p * Math.PI); place(c + (e.c - c) * q, r + (e.r - r) * q, { up: j * 13, sy: 1 + j * .05, sx: 1 - j * .04 }); });
      },
      async turn(e) {
        await tween(110, (p) => place(pose.c, pose.r, { sx: 1 - p * .75 }));
        pose.d = e.d; redraw();
        await tween(150, (p) => place(pose.c, pose.r, { sx: .25 + p * .75 }));
      },
      async take(e) {
        const o = things.get(`${e.r},${e.c}`), my = token;
        mood = "happy"; redraw();
        if (o) { svg.append(o); await tween(380, (p) => { o.setAttribute("transform", `translate(${X(e.c)} ${Y(e.r) - 40 - 70 * ease(p)}) scale(${1 + .35 * Math.sin(p * Math.PI)})`); o.style.opacity = p < .6 ? 1 : 1 - (p - .6) / .4; }); o.remove(); }
        if (my === token) { mood = "idle"; redraw(); }
      },
      async paint(e) {
        const tile = tiles.get(`${e.r},${e.c}`), top = tile.querySelector(".top"), color = PAINT[e.color];
        const dot = el("ellipse", { cx: X(e.c), cy: Y(e.r) - 3, fill: color }); tile.append(dot);
        await tween(230, (p) => { dot.setAttribute("rx", 44 * p); dot.setAttribute("ry", 33 * p); place(pose.c, pose.r, { up: Math.sin(p * Math.PI) * 9 }); });
        top.setAttribute("fill", color); dot.remove(); tile.querySelector(".want")?.remove();
      },
      async look(e) { bubble(e.yes ? "✓" : "✗", e.yes); await tween(260, () => {}); },
      async miss() { mood = "dizzy"; redraw(); bubble("?", false); await tween(380, (p) => place(pose.c + Math.sin(p * 18) * .04, pose.r)); },
      async bump(e) {
        mood = "dizzy"; redraw();
        await tween(380, (p) => { const k = p < .4 ? p / .4 : 1 - (p - .4) / .6; place(pose.c + (e.c - pose.c) * .3 * k, pose.r + (e.r - pose.r) * .3 * k, { up: p > .4 ? Math.sin((p - .4) / .6 * Math.PI) * 12 : 0 }); });
      },
      async fall(e) {
        const { r, c } = pose;
        await tween(300, (p) => place(c + (e.c - c) * p, r + (e.r - r) * p, { up: Math.sin(p * Math.PI) * 10 }));
        mood = "dizzy"; redraw();
        await tween(520, (p) => place(e.c, e.r + p * .9, { sx: 1 - p * .8, sy: 1 - p * .8, op: 1 - p * p }));
      }
    };

    return {
      reset,
      setSpeed: (k) => { speed = k; },
      play: (e) => moves[e.k](e),
      async dance() {
        pose.d = 1; mood = "happy"; redraw();
        for (let i = 0; i < 3; i++) await tween(300, (p) => { const j = Math.sin(p * Math.PI); place(pose.c, pose.r, { up: j * 30, sy: 1 + j * .08 }); });
      },
      sad() { pose.d = 1; mood = "dizzy"; redraw(); place(pose.c, pose.r); },
      async stopAnim() { token++; await wait(0); }
    };
  }

  return { create, robot, PAINT, THEMES };
})();
