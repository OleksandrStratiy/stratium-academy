window.App = window.App || {};

/**
 * bit-map.js — мапа «Пригод Біта»: п’ять світів один під одним, у кожному стежка з восьми рівнів.
 * Біт стоїть на рівні, який грати далі.
 *
 * window.App.bitMap.open(host, options) — див. renderGameMap() у app.js
 */
window.App.bitMap = (function () {
  "use strict";

  const art = window.App.bitArt;
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  // Де стоять рівні на смузі світу, у відсотках: комп’ютер і телефон
  const WIDE = [[7, 75], [19, 69], [31, 77], [43, 71], [55, 57], [67, 48], [79, 59], [92, 73]];
  const TALL = [[14, 58], [38, 53], [62, 59], [86, 54], [86, 87], [62, 83], [38, 88], [14, 84]];

  /** Плавна стежка через точки */
  function road(points) {
    let d = `M${points[0]}`;
    for (let i = 0; i < points.length - 1; i++) {
      const [a, b, c, e] = [points[i - 1] || points[i], points[i], points[i + 1], points[i + 2] || points[i + 1]];
      d += `C${b[0] + (c[0] - a[0]) / 6} ${b[1] + (c[1] - a[1]) / 6} ${c[0] - (e[0] - b[0]) / 6} ${c[1] - (e[1] - b[1]) / 6} ${c[0]} ${c[1]}`;
    }
    return d;
  }
  const roads = (cls, points, done) => `<svg class="bm-road ${cls}" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><path class="base" d="${road(points)}"/>${done > 0 ? `<path class="gone" d="${road(points.slice(0, done + 1))}"/>` : ""}<path class="dash" d="${road(points)}"/></svg>`;
  const stars = (n) => [1, 2, 3].map((k) => `<i class="${k <= n ? "on" : ""}"></i>`).join("");

  /**
   * @param {HTMLElement} host
   * @param {{title:string, desc:string, resume:{world:string,id:string,label:string}|null, onPick:(world:string,id:string)=>void,
   *   worlds:{id:string,title:string,desc:string,theme:string,open:boolean,after:string,
   *           levels:{id:string,title:string,stars:number,done:boolean,passed:boolean,locked:boolean,bonus:boolean}[]}[]}} o
   */
  function open(host, o) {
    const all = o.worlds.flatMap((w) => w.levels), got = all.reduce((n, l) => n + l.stars, 0);
    const bit = `<svg class="bm-bit" viewBox="-6 -8 112 116" aria-hidden="true">${art.robot(1, "idle")}</svg>`;

    host.innerHTML = `<div class="bm">
      <header class="bm-hero">
        <svg viewBox="-10 -12 120 122" aria-hidden="true">${art.robot(1, "happy")}</svg>
        <div><h1>${esc(o.title)}</h1><p>${esc(o.desc)}</p></div>
        <div class="bm-go">
          ${o.resume ? `<button type="button" class="bg-run" data-go="${esc(o.resume.world)}|${esc(o.resume.id)}"><i class="ri-play-fill"></i> <span>${got ? "Грати далі" : "Почати гру"}<small>${esc(o.resume.label)}</small></span></button>` : `<div class="bm-end">Усі рівні пройдено! 🏆</div>`}
          <div class="bm-total"><i></i> <b>${got}</b> з ${all.length * 3} зірок</div>
        </div>
      </header>
      ${o.worlds.map((w, i) => {
        const here = o.resume?.world === w.id ? w.levels.findIndex((l) => l.id === o.resume.id) : -1;
        const gone = w.levels.reduce((n, l, k) => l.passed ? k + 1 : n, 0), sum = w.levels.reduce((n, l) => n + l.stars, 0);
        return `<section class="bm-world ${w.open ? "" : "locked"}" data-world="${esc(w.id)}" aria-label="Світ ${i + 1}. ${esc(w.title)}">
          <div class="bm-sky" data-theme-name="${esc(w.theme)}"></div>
          ${roads("wide", WIDE, Math.min(gone, 7))}${roads("tall", TALL, Math.min(gone, 7))}
          <div class="bm-plate"><h2><small>${i + 1}</small>${esc(w.title)}</h2><span class="bm-sum">${w.open ? `<i></i> ${sum} з ${w.levels.length * 3}` : `<em class="ri-lock-2-fill"></em>`}</span><p>${esc(w.open ? w.desc : `Відкриється після світу «${w.after}»`)}</p></div>
          ${w.levels.map((l, k) => { const [x, y] = WIDE[k] || [50, 50], [a, b] = TALL[k] || [50, 50]; return `<button type="button" class="bm-node ${l.done ? "done" : l.passed ? "skipped" : ""} ${k === here ? "now" : ""} ${l.bonus ? "bonus" : ""}" style="--x:${x}%;--y:${y}%;--a:${a}%;--b:${b}%" data-go="${esc(w.id)}|${esc(l.id)}" ${l.locked ? "disabled" : ""} title="${esc(l.title)}${l.bonus ? " — додатковий рівень" : ""}" aria-label="Рівень ${k + 1}: ${esc(l.title)}${l.locked ? ", ще закрито" : l.stars ? `, зірок ${l.stars}` : ""}">${k === here ? bit : ""}<b>${l.locked && w.open ? `<em class="ri-lock-2-fill"></em>` : k + 1}</b>${l.done ? `<span>${stars(l.stars)}</span>` : ""}</button>`; }).join("")}
        </section>`;
      }).join("")}
    </div>`;

    // Тло малюємо під справжній розмір смуги
    host.querySelectorAll(".bm-sky").forEach((n) => { n.innerHTML = art.scene(n.dataset.themeName, Math.max(320, n.clientWidth), Math.max(200, n.clientHeight), true); });
    host.querySelectorAll("[data-go]").forEach((b) => { b.onclick = () => o.onPick(...b.dataset.go.split("|")); });

    window.App.bitStage.watchSpeed(host);

    // Повертаємось туди, де граємо зараз, а не щоразу на початок мапи
    const now = host.querySelector(".bm-node.now")?.closest(".bm-world");
    host.scrollTop = 0;
    if (got && now && now !== host.querySelector(".bm-world")) now.scrollIntoView({ block: "center" });
  }

  return { open };
})();
