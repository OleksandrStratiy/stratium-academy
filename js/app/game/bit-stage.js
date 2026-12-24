window.App = window.App || {};

/**
 * bit-stage.js — сцена рівня: острів із клітинок, Біт і рух.
 * Правила гри тут не перевіряються — лише програються події з bit-core.js. Малюнки — у bit-art.js.
 */
window.App.bitStage = (function () {
  "use strict";

  const art = window.App.bitArt, { PAINT, THEMES } = art;
  const W = 96, H = 78, R = 22; // клітинка й заокруглення острова

  const el = (tag, attrs = {}, html = "") => {
    const n = document.createElementNS("http://www.w3.org/2000/svg", tag);
    for (const k in attrs) n.setAttribute(k, attrs[k]);
    if (html) n.innerHTML = html;
    return n;
  };
  const X = (c) => c * W + W / 2, Y = (r) => r * H + H / 2;
  const calm = () => window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  const ease = (p) => p < .5 ? 2 * p * p : 1 - 2 * (1 - p) * (1 - p);
  const jump = (p) => Math.sin(p * Math.PI);

  /** Прямокутник, у якого кожен кут має своє заокруглення */
  const plate = (x, y, w, h, tl, tr, br, bl) =>
    `M${x + tl} ${y}H${x + w - tr}${tr ? `a${tr} ${tr} 0 0 1 ${tr} ${tr}` : ""}V${y + h - br}${br ? `a${br} ${br} 0 0 1-${br} ${br}` : ""}H${x + bl}${bl ? `a${bl} ${bl} 0 0 1-${bl}-${bl}` : ""}V${y + tl}${tl ? `a${tl} ${tl} 0 0 1 ${tl}-${tl}` : ""}z`;

  /**
   * Слабкий комп’ютер: якщо кадри двічі поспіль ідуть повільно, тло завмирає (клас bg-lite), а Біт рухається далі.
   * Рішення пам’ятає цей браузер.
   */
  function watchSpeed(host) {
    const read = () => { try { return Number(localStorage.getItem("bit_lite")) || 0; } catch { return 0; } }, write = (n) => { try { localStorage.setItem("bit_lite", n); } catch {} };
    host.classList.toggle("bg-lite", read() > 1);
    if (read() > 1) return;
    setTimeout(() => {
      const t0 = performance.now(); let n = 0;
      const tick = (now) => {
        if (!host.querySelector(".bg-sky") || document.hidden) return;
        n++; if (now - t0 < 1500) return requestAnimationFrame(tick);
        write(n / 1.5 < 24 ? read() + 1 : 0); if (read() > 1) host.classList.add("bg-lite");
      };
      requestAnimationFrame(tick);
    }, 1200);
  }

  /**
   * @param {HTMLElement} host
   * @param {object} level
   * @param {string} name світ
   */
  function create(host, level, name) {
    const t = THEMES[name] || THEMES.meadow, world = THEMES[name] ? name : "meadow";
    host.innerHTML = art.scene(world, Math.max(320, host.clientWidth || 800), Math.max(240, host.clientHeight || 600));
    const svg = el("svg", { class: "bg-board", role: "img", "aria-label": "Карта рівня" });
    host.append(svg);

    let map, rows, bit, body, shade, pose, mood = "idle", tiles, things, speed = 1, token = 0;

    const time = (ms) => ms / speed / (calm() ? 4 : 1);
    /** Плавна зміна від 0 до 1. Якщо сцену скинули, тихо зупиняється */
    const tween = (ms, draw) => new Promise((ok) => {
      const my = token, t0 = performance.now(), dur = time(ms);
      const tick = (now) => {
        if (my !== token) return ok(false);
        const p = Math.max(0, Math.min(1, (now - t0) / dur)); draw(p);
        if (p < 1) requestAnimationFrame(tick); else ok(true);
      };
      requestAnimationFrame(tick);
    });

    function place(c, r, { up = 0, sx = 1, sy = 1, op = 1, turn = 0 } = {}) {
      const row = rows[Math.max(0, Math.min(rows.length - 1, Math.ceil(r - .001)))];
      if (bit.parentNode !== row) row.append(bit);
      bit.setAttribute("transform", `translate(${X(c)} ${Y(r) + 13})`);
      body.setAttribute("transform", `translate(0 ${-up}) rotate(${turn} 0 -50) scale(${sx} ${sy}) translate(-50 -106)`);
      shade.setAttribute("rx", Math.max(4, (27 - up * .25) * Math.min(1, sx + .3)));
      body.style.opacity = op; shade.style.opacity = op * .24;
    }
    const redraw = () => { body.firstChild.innerHTML = art.robot(pose.d, mood); };
    const feel = (m) => { mood = m; redraw(); };

    // ---------- острів ----------
    function island(under) {
      const has = (r, c) => map.cells.has(`${r},${c}`), all = [...map.cells.values()];
      /** Пляма під островом (тінь, піна): клітинки, злиті в одну фігуру */
      const blob = (grow, dy, attrs) => {
        const g = el("g", attrs), box = (x, y, w, h, rx) => g.append(el("rect", { x, y, width: w, height: h, rx }));
        all.forEach(({ r, c }) => {
          const x = c * W - grow, y = r * H - grow + dy, w = W + grow * 2, h = H + grow * 2;
          box(x, y, w, h, R + grow * .6);
          if (has(r, c + 1)) box(x + w / 2, y, W, h, 0);
          if (has(r + 1, c)) box(x, y + h / 2, w, H, 0);
        });
        under.append(g);
      };
      if (world === "sea") { blob(26, 16, { fill: "#fff", class: "bg-foam" }); blob(12, 16, { fill: "#fff", opacity: ".42" }); }
      else if (world === "space") blob(5, 26, { fill: "#5eead4", opacity: ".2" });
      else blob(world === "studio" ? 6 : 2, t.depth + (world === "meadow" ? 26 : world === "cave" ? 16 : 8), { fill: "#101a30", opacity: world === "cave" ? ".28" : ".14" });

      const side = art.newId(); svg.append(el("defs", {}, art.linear(side, [[0, t.side[0]], [1, t.side[1]]])));
      const rnd = art.seeded(17 + map.rows * 31 + map.cols * 7 + (level.maps.join("").length % 97));

      for (let r = 0; r < map.rows; r++) {
        const g = el("g"), floor = el("g"); g.append(floor); svg.append(g); rows.push(g);
        for (let c = 0; c < map.cols; c++) {
          const cell = map.cells.get(`${r},${c}`); if (!cell) continue;
          const x = c * W, y = r * H, N = has(r - 1, c), S = has(r + 1, c), Wd = has(r, c - 1), E = has(r, c + 1);
          const tl = N || Wd ? 0 : R, tr = N || E ? 0 : R, br = S || E ? 0 : R, bl = S || Wd ? 0 : R;
          const tile = el("g");
          if (!S) { // передній бік острова
            const l = Wd || has(r + 1, c - 1) ? 0 : R, q = E || has(r + 1, c + 1) ? 0 : R;
            let front = `<path d="${plate(x, y + H - R - 4, W, t.depth + R + 4, 0, 0, q, l)}" fill="url(#${side})"/>`;
            if (world === "meadow") front += `<path d="M${x + 18} ${y + H + 14}h16M${x + 56} ${y + H + 20}h20" stroke="#7a4c26" stroke-width="4" stroke-linecap="round" opacity=".45"/>`;
            if (world === "space") front += `<path d="M${x + 14} ${y + H + 13}h${W - 28}" stroke="#5eead4" stroke-width="5" stroke-linecap="round" class="bg-glow"/>`;
            if (world === "sea") front += `<path d="M${x + 10} ${y + H + 10}q12 7 24 0t24 0 24 0" stroke="#b98040" stroke-width="3" stroke-linecap="round" fill="none" opacity=".6"/>`;
            tile.insertAdjacentHTML("beforeend", front + `<path d="${plate(x, y, W, H + 5, tl, tr, br, bl)}" fill="${t.lip}"/>`);
          }
          const top = plate(x, y, W, H, tl, tr, br, bl);
          tile.insertAdjacentHTML("beforeend", `<path d="${top}" fill="${(r + c) % 2 ? t.a : t.b}"/>${N ? "" : `<path d="M${x + tl} ${y + 2.5}H${x + W - tr}" stroke="#fff" stroke-width="4" opacity=".42"/>`}${E ? `<path d="M${x + W} ${y + 8}V${y + H - 8}" stroke="${t.line}" stroke-width="2" opacity=".45"/>` : ""}${S ? `<path d="M${x + 8} ${y + H}H${x + W - 8}" stroke="${t.line}" stroke-width="2" opacity=".45"/>` : ""}`);
          const start = map.start.r === r && map.start.c === c;
          if (cell.want) tile.insertAdjacentHTML("beforeend", `<rect class="want" x="${x + 11}" y="${y + 10}" width="${W - 22}" height="${H - 20}" rx="15" fill="${PAINT[cell.want]}" fill-opacity=".2" stroke="${PAINT[cell.want]}" stroke-width="5" stroke-dasharray="11 8" stroke-linecap="round"/>`);
          else if (start && !level.free) tile.insertAdjacentHTML("beforeend", `<ellipse cx="${X(c)}" cy="${Y(r) + 12}" rx="33" ry="19" fill="#fff" opacity=".3"/>`);
          else if (!cell.wall && !cell.crystal && !cell.flag && !level.free) { const d = art.detail(world, rnd); if (d) tile.append(el("g", { transform: `translate(${X(c)} ${Y(r)})` }, d)); }
          floor.append(tile); tiles.set(`${r},${c}`, tile);

          const thing = cell.wall ? art.WALLS[world] : cell.crystal ? art.crystal : cell.flag ? art.flag : "";
          if (thing) { const o = el("g", { transform: `translate(${X(c)} ${Y(r)})` }, thing); g.append(o); things.set(`${r},${c}`, o); }
        }
      }
    }

    function reset(index = 0) {
      token++;
      map = window.App.bitCore.parseMap(level.maps[index], level.start);
      pose = { ...map.start }; mood = "idle"; tiles = new Map(); things = new Map(); rows = [];
      const cols = Math.max(map.cols, 5), rws = Math.max(map.rows, 3), w = cols * W + 56, h = rws * H + 124;
      svg.setAttribute("viewBox", `${(map.cols * W - w) / 2} ${(map.rows * H - h) / 2 - 20} ${w} ${h}`);
      svg.innerHTML = "";
      const under = el("g"); svg.append(under); island(under);
      bit = el("g", { class: "bg-bit" }); shade = el("ellipse", { cx: 0, cy: 0, ry: 8, fill: "#000" });
      body = el("g", {}, "<g class='bg-idle'></g>"); bit.append(shade, body); redraw(); place(pose.c, pose.r);
    }

    // ---------- ефекти ----------
    function bubble(text, color) {
      const b = el("g", { class: "bg-look", transform: `translate(${X(pose.c)} ${Y(pose.r) - 112})` }, `<rect x="-25" y="-24" width="50" height="40" rx="15" fill="#fff"/><path d="M-8 14H8l-8 12z" fill="#fff"/><text y="6" text-anchor="middle" font-size="27" font-weight="900" font-family="system-ui, sans-serif" fill="${color}">${text}</text>`);
      svg.append(b); setTimeout(() => b.remove(), time(460));
    }
    /** Бризки: блискітки від кристала, краплі фарби, вода */
    function burst(x, y, colors, n = 9, far = 62) {
      if (calm()) return;
      const g = el("g"), bits = []; svg.append(g);
      for (let i = 0; i < n; i++) { const a = (i / n) * 6.283 + (i % 2) * .3, d = far * (.65 + (i % 3) * .2), o = el("circle", { r: 4 + (i % 3) * 1.6, fill: colors[i % colors.length] }); g.append(o); bits.push([o, a, d]); }
      const t0 = performance.now(), dur = time(520), my = token;
      const tick = (now) => { const p = Math.min(1, (now - t0) / dur); bits.forEach(([o, a, d]) => { o.setAttribute("cx", x + Math.cos(a) * d * ease(p)); o.setAttribute("cy", y + Math.sin(a) * d * .7 * ease(p) + 34 * p * p); }); g.style.opacity = 1 - p * p; if (p < 1 && my === token) requestAnimationFrame(tick); else g.remove(); };
      requestAnimationFrame(tick);
    }
    /** Слід за Бітом: видно, якою дорогою він ішов */
    const step = (r, c) => { if (world !== "studio" && !level.free) rows[Math.ceil(r - .001)].firstChild.append(el("circle", { cx: X(c), cy: Y(r) + 13, r: 4.5, fill: "#fff", stroke: "#10203f", "stroke-opacity": ".35", "stroke-width": "2" })); };

    const moves = {
      async move(e) {
        const { r, c } = pose; pose.r = e.r; pose.c = e.c;
        [1 / 3, 2 / 3, 1].forEach((k) => step(r + (e.r - r) * k, c + (e.c - c) * k));
        await tween(340, (p) => { const q = ease(p), j = jump(p); place(c + (e.c - c) * q, r + (e.r - r) * q, { up: j * 17, sy: 1 + j * .06, sx: 1 - j * .05 }); });
        await tween(70, (p) => place(e.c, e.r, { sy: 1 - jump(p) * .07, sx: 1 + jump(p) * .06 }));
      },
      async turn(e) {
        await tween(110, (p) => place(pose.c, pose.r, { sx: 1 - p * .8 }));
        pose.d = e.d; redraw();
        await tween(160, (p) => place(pose.c, pose.r, { sx: .2 + p * .8 }));
      },
      async take(e) {
        const o = things.get(`${e.r},${e.c}`), my = token; feel("happy"); burst(X(e.c), Y(e.r) - 14, ["#a5f3fc", "#fff", "#22d3ee"]);
        if (o) { svg.append(o); await tween(430, (p) => { o.setAttribute("transform", `translate(${X(e.c)} ${Y(e.r) - 40 - 88 * ease(p)}) scale(${1 + .4 * jump(p)})`); o.style.opacity = p < .6 ? 1 : 1 - (p - .6) / .4; place(pose.c, pose.r, { up: jump(p) * 14 }); }); o.remove(); }
        if (my === token) feel("idle");
      },
      async paint(e) {
        const tile = tiles.get(`${e.r},${e.c}`), color = PAINT[e.color], x = e.c * W, y = e.r * H;
        tile.querySelector(".want")?.remove(); tile.querySelector(".fresh")?.setAttribute("class", "dry");
        const spot = el("g", { class: "fresh" }, `<rect rx="16" fill="${color}"/><path d="M${x + 20} ${y + 15}h${W - 44}" stroke="#fff" stroke-width="5" stroke-linecap="round" opacity=".32"/>`), box = spot.firstChild; tile.append(spot);
        burst(X(e.c), Y(e.r), [color], 8, 54);
        await tween(240, (p) => { const k = 1 - ease(p), dx = 5 + k * 38, dy = 4 + k * 30; box.setAttribute("x", x + dx); box.setAttribute("y", y + dy); box.setAttribute("width", W - dx * 2); box.setAttribute("height", H - dy * 2); place(pose.c, pose.r, { up: jump(p) * 12 }); });
        tile.querySelectorAll(".dry").forEach((n) => n.remove());
      },
      async look(e) { bubble(e.yes ? "✓" : "✗", e.yes ? "#15803d" : "#b91c1c"); await tween(230, () => {}); },
      async miss() { feel("dizzy"); bubble("?", "#b91c1c"); await tween(420, (p) => place(pose.c + Math.sin(p * 18) * .04 * (1 - p), pose.r)); },
      async bump(e) {
        feel("dizzy"); const my = token; setTimeout(() => { if (my === token) burst(X((pose.c + e.c) / 2), Y((pose.r + e.r) / 2) - 40, ["#ffd23f", "#fff"], 6, 40); }, time(150));
        await tween(430, (p) => { const k = p < .36 ? p / .36 : 1 - (p - .36) / .64; place(pose.c + (e.c - pose.c) * .3 * k, pose.r + (e.r - pose.r) * .3 * k, { up: p > .36 ? jump((p - .36) / .64) * 15 : 0, turn: p > .36 ? jump((p - .36) / .64) * -9 : 0 }); });
      },
      async fall(e) {
        const { r, c } = pose;
        await tween(320, (p) => place(c + (e.c - c) * p, r + (e.r - r) * p, { up: jump(p) * 14 }));
        feel("dizzy"); shade.style.display = "none";
        if (t.fall === "float") return tween(900, (p) => place(e.c, e.r, { up: p * 90, turn: p * 220, sx: 1 - p * .55, sy: 1 - p * .55, op: 1 - p * p * p }));
        if (t.fall === "splash") { await tween(260, (p) => place(e.c, e.r + p * .45, { sx: 1 - p * .3, sy: 1 - p * .3, op: 1 - p * p })); burst(X(e.c), Y(e.r) + 24, ["#fff", "#b9ecfa"], 12, 76); return tween(420, () => {}); }
        return tween(560, (p) => place(e.c, e.r + p * .95, { turn: p * 40, sx: 1 - p * .8, sy: 1 - p * .8, op: 1 - p * p }));
      }
    };

    return {
      reset,
      setSpeed: (k) => { speed = k; },
      play: (e) => moves[e.k](e),
      async dance() {
        for (const d of [0, 3, 2, 1]) { pose.d = d; feel("idle"); if (!await tween(80, () => {})) return; }
        feel("happy");
        for (let i = 0; i < 3; i++) if (!await tween(330, (p) => { const j = jump(p); place(pose.c, pose.r, { up: j * 36, sy: 1 + j * .08 }); })) return;
      },
      sad() { pose.d = 1; feel("dizzy"); place(pose.c, pose.r); },
      stopAnim() { token++; }
    };
  }

  return { create, watchSpeed };
})();
