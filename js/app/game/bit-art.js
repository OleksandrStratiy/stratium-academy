window.App = window.App || {};

/**
 * bit-art.js — усі малюнки гри «Пригоди Біта»: п’ять світів, сам Біт, кристали, дерева.
 * Лише SVG-рядки: жодних файлів із картинками, тож гра працює й без інтернету.
 *
 *   scene(світ, ширина, висота) — тло; годиться і для рівня, і для довгої смуги на мапі
 *   robot(напрямок, настрій)    — Біт у рамці 100 × 106, ноги внизу посередині
 */
window.App.bitArt = (function () {
  "use strict";

  const PAINT = { red: "#e5383b", yellow: "#ffcf33", blue: "#1f86ff", green: "#2fae5b", black: "#2b2d42" };

  // Плитки кожного світу: дві барви верху, лінії, край, бік і його глибина
  const THEMES = {
    meadow: { a: "#a9e07a", b: "#98d468", line: "#79bd48", lip: "#6cad3e", side: ["#b27a44", "#83522a"], depth: 30, fall: "drop" },
    sea: { a: "#fde9bd", b: "#f8dca4", line: "#e2be7e", lip: "#dfb970", side: ["#c98f4d", "#a36c33"], depth: 24, fall: "splash" },
    cave: { a: "#a495ea", b: "#9483df", line: "#7968c4", lip: "#6f5dba", side: ["#5a489f", "#231953"], depth: 48, fall: "drop" },
    studio: { a: "#ffffff", b: "#f6f1e8", line: "#ddd0b9", lip: "#e4dac7", side: ["#cbb890", "#b19c72"], depth: 14, fall: "drop" },
    space: { a: "#e2e9f7", b: "#d0dbef", line: "#a5b4d4", lip: "#a3b3d4", side: ["#6f7fab", "#47557f"], depth: 26, fall: "float" }
  };

  let uid = 0;
  const newId = () => `ba${++uid}`;
  /** Однакові «випадкові» числа щоразу: малюнок не стрибає від перемальовування */
  const seeded = (seed) => () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
  const at = (x, y, k, inner, cls = "") => `<g transform="translate(${x.toFixed(1)} ${y.toFixed(1)}) scale(${k})">${cls ? `<g class="${cls}">${inner}</g>` : inner}</g>`;
  const linear = (id, stops, dir = 'x1="0" y1="0" x2="0" y2="1"') => `<linearGradient id="${id}" ${dir}>${stops.map(([o, c, a]) => `<stop offset="${o}" stop-color="${c}"${a === undefined ? "" : ` stop-opacity="${a}"`}/>`).join("")}</linearGradient>`;
  const radial = (id, stops, dir = "") => linear(id, stops, dir).replaceAll("linearGradient", "radialGradient");

  // =========================================================
  // ДЕТАЛІ СВІТІВ
  // =========================================================
  const cloud = `<g fill="#fff"><circle cx="-30" cy="2" r="20"/><circle cx="0" cy="-12" r="29"/><circle cx="31" cy="0" r="22"/><rect x="-50" y="0" width="103" height="22" rx="11"/></g><path d="M-50 11h103q0 11-11 11h-81q-11 0-11-11z" fill="#d9eef8"/>`;

  const hut = `<ellipse cx="0" cy="1" rx="58" ry="8" fill="#2f6b2a" opacity=".22"/>
    <rect x="-36" y="-36" width="72" height="37" fill="#fffaf0"/><path d="M8-36h28V1H8z" fill="#ece3d1"/><path d="M-36-5h72v6h-72z" fill="#7fb2e6"/>
    <path d="M-47-32l17-34h60l17 34q-47 9-94 0z" fill="#e0ae45"/><path d="M12-66h18l17 34q-14 3-26 4z" fill="#c28f2f"/><path d="M-30-66h60l3 6h-66z" fill="#f0c665"/>
    <rect x="-27" y="-26" width="16" height="15" rx="2" fill="#2f6fc4"/><path d="M-24.500-23.500h11v10h-11z" fill="#a5dcf6"/><path d="M-19-23.500v10M-24.500-18.500h11" stroke="#2f6fc4" stroke-width="1.800"/>
    <rect x="13" y="-27" width="14" height="28" rx="2" fill="#2f6fc4"/><circle cx="23.500" cy="-12" r="1.700" fill="#ffd23f"/>`.replaceAll("00 ", " ").replaceAll("00h", "h").replaceAll("00v", "v").replaceAll('00"', '"');

  const poplar = `<rect x="-3" y="-14" width="6" height="16" fill="#7a5230"/><path d="M0-86q17 32 11 62-3 13-11 13t-11-13q-6-30 11-62z" fill="#4f9f45"/><path d="M0-86q17 32 11 62-3 13-11 13 7-32 0-75z" fill="#3b8538"/>`;
  const bush = `<circle cx="-14" cy="-8" r="13" fill="#5bb04b"/><circle cx="12" cy="-10" r="16" fill="#4aa041"/><circle cx="0" cy="-17" r="13" fill="#6cc058"/>`;

  const sunflower = (() => {
    let petals = "";
    for (let i = 0; i < 16; i++) petals += `<ellipse cy="-22" rx="6.5" ry="15" fill="${i % 2 ? "#ffc928" : "#ffb703"}" transform="rotate(${i * 22.5})"/>`;
    return `<path d="M0 0q-9-48 0-96" stroke="#3d8b37" stroke-width="8" stroke-linecap="round" fill="none"/><path d="M-3-34q-34-2-40-26 28-6 40 26zM-3-50q30-6 38-28-30-4-38 28z" fill="#4ea344"/><g transform="translate(0 -104)">${petals}<circle r="16" fill="#6b3e1d"/><circle r="11" fill="#7f4c24"/><g fill="#5a3216"><circle cx="-4" cy="-4" r="1.8"/><circle cx="4" cy="-3" r="1.8"/><circle cx="0" cy="4" r="1.8"/><circle cx="-6" cy="3" r="1.5"/><circle cx="6" cy="4" r="1.5"/></g></g>`;
  })();

  const boat = `<ellipse cx="0" cy="31" rx="62" ry="9" fill="#fff" opacity=".35"/><path d="M-56 4H56q-5 25-24 27h-64Q-51 29-56 4z" fill="#c9573a"/><path d="M-56 4H56l-2 8H-54z" fill="#e98a5f"/><path d="M8 4h48q-5 25-24 27H12Q14 18 8 4z" fill="#a8432b" opacity=".7"/>
    <rect x="-3" y="-78" width="6" height="83" rx="3" fill="#8a5a33"/><path d="M8-70q42 24 44 66H8z" fill="#fff"/><path d="M8-70q42 24 44 66H32Q32-40 8-70z" fill="#dbe8f1"/><path d="M-8-58Q-40-36-44-4h36z" fill="#ffe08a"/><path d="M-3-90h26v8H-3z" fill="#1f86ff"/><path d="M-3-82h26v8H-3z" fill="#ffd23f"/>`;

  const palm = `<ellipse cx="0" cy="8" rx="78" ry="24" fill="#fff" opacity=".4"/><ellipse cx="0" cy="4" rx="66" ry="18" fill="#f8dca4"/><path d="M-62 9q62 22 124 0-20 15-62 15T-62 9z" fill="#dcb46c"/>
    <path d="M-6 2q-4-46 14-78l11 5Q4-40 9 3z" fill="#b57b43"/><path d="M4-72l15 1Q5-40 9 3H3Q-1-40 14-71z" fill="#92602f"/>
    <g fill="#3fa34d"><path d="M14-74q-40-26-62 6 34-10 62-6z"/><path d="M14-74q36-30 64-2-34-6-64 2z"/><path d="M14-74q-32-2-42 30 20-22 42-30z"/></g><g fill="#2f8840"><path d="M14-74q34 2 40 36-18-26-40-36z"/><path d="M14-74q-10-34-38-36 26 14 38 36z"/><path d="M14-74q8-34 40-34-30 12-40 34z"/></g><circle cx="9" cy="-68" r="6" fill="#7a4a24"/><circle cx="20" cy="-67" r="6" fill="#8f5a2e"/>`;

  const lighthouse = `<ellipse cx="0" cy="8" rx="60" ry="14" fill="#fff" opacity=".4"/><path d="M-48 8q-4-20 16-24h62q24 2 20 24-48 14-98 0z" fill="#8d99ae"/><path d="M10-16h20q24 2 20 24-16 5-34 6 6-16-6-30z" fill="#6c788f"/>
    <path d="M-19-12l7-86h24l7 86q-19 6-38 0z" fill="#fff"/><path d="M4-98h8l7 86q-7 3-13 3z" fill="#dfe6ee"/><path d="M-17-34h34l2 18q-19 6-38 0zM-13.500-74h27l1.500 19h-30z" fill="#e0453f"/><rect x="-17" y="-104" width="34" height="7" rx="3" fill="#33415c"/><rect x="-10" y="-124" width="20" height="21" fill="#ffe27a"/><path d="M-14-123q14-20 28 0z" fill="#e0453f"/>`.replaceAll("500-", "5-").replaceAll("500 ", "5 ");

  const gull = `<path d="M-18 0q9-11 18 0 9-11 18 0" fill="none" stroke="#fff" stroke-width="5" stroke-linecap="round"/>`;

  const crystals = (c1, c2, c3) => {
    const g = newId(), prism = (x, h, w, r) => `<g transform="translate(${x} 0) rotate(${r})"><path d="M${-w} 0V${-h}l${w}-${w * 1.3}V0z" fill="${c1}"/><path d="M0 0V${-h - w * 1.3}l${w} ${w * 1.3}V0z" fill="${c2}"/><path d="M${-w * .55} ${-h * .25}V${-h * .9}" stroke="${c3}" stroke-width="3" stroke-linecap="round" opacity=".8"/></g>`;
    return `<defs>${radial(g, [[0, c1, .55], [1, c1, 0]])}</defs><circle cy="-34" r="92" fill="url(#${g})" class="bg-glow"/>${prism(-22, 34, 10, -24)}${prism(24, 40, 11, 22)}${prism(0, 66, 14, -2)}${prism(-8, 24, 8, -40)}`;
  };
  const mushroom = (cap, dot) => `<path d="M-7 0q3-16 0-28h14q-3 12 0 28z" fill="#e9defb"/><path d="M2-28h5q-3 12 0 28H1q4-14 1-28z" fill="#bca9e4"/><path d="M-28-25q2-30 28-30t28 30q-28 9-56 0z" fill="${cap}"/><path d="M6-54q21 4 22 29-12 4-24 4 8-16 2-33z" fill="#000" opacity=".16"/><circle cx="-10" cy="-38" r="4.5" fill="${dot}"/><circle cx="6" cy="-44" r="3.5" fill="${dot}"/><circle cx="14" cy="-32" r="4" fill="${dot}"/>`;

  const palette = `<path d="M-84 6C-84-56-22-70 30-60 88-48 98 2 70 32 52 52 26 26 8 44-8 60-84 56-84 6z" fill="#000" opacity=".16" transform="translate(5 9)"/><path d="M-84 6C-84-56-22-70 30-60 88-48 98 2 70 32 52 52 26 26 8 44-8 60-84 56-84 6z" fill="#fff3dc"/><path d="M-84 6q4 34 50 41 28 3 42-9 18-16 40-6 20 8 34-9-4 9-12 17-18 18-42 4-12-6-20 2-18 18-54 10-38-10-38-50z" fill="#e2c99b"/>
    <ellipse cx="-34" cy="22" rx="14" ry="11" fill="#d9a873"/><circle cx="-54" cy="-12" r="14" fill="${PAINT.red}"/><circle cx="-24" cy="-38" r="14" fill="${PAINT.yellow}"/><circle cx="14" cy="-42" r="14" fill="${PAINT.green}"/><circle cx="48" cy="-24" r="14" fill="${PAINT.blue}"/><circle cx="58" cy="10" r="12" fill="${PAINT.black}"/><g fill="#fff" opacity=".45"><circle cx="-58" cy="-17" r="4"/><circle cx="-28" cy="-43" r="4"/><circle cx="10" cy="-47" r="4"/><circle cx="44" cy="-29" r="4"/></g>`;
  const brush = (tip) => `<rect x="-5" y="-6" width="10" height="106" rx="5" fill="#000" opacity=".14" transform="translate(6 6)"/><path d="M-4-4h8l3 60q0 44-7 44T-7 56z" fill="#d1693c"/><path d="M1-4h3l3 60q0 44-7 44 5-50 1-104z" fill="#a94d26"/><rect x="-7" y="-24" width="14" height="22" rx="2" fill="#cfd6e0"/><path d="M-7-17h14M-7-10h14" stroke="#8d99ae" stroke-width="2"/><path d="M-8-24q-3-18 8-38 11 20 8 38z" fill="${tip}"/>`;
  const pencil = (c, d) => `<rect x="-9" y="-46" width="18" height="100" rx="4" fill="#000" opacity=".13" transform="translate(6 7)"/><rect x="-9" y="-40" width="18" height="78" fill="${c}"/><rect x="2" y="-40" width="7" height="78" fill="${d}"/><path d="M-9-40L0-66l9 26z" fill="#f3d3a4"/><path d="M-3-57.500L0-66l3 8.500z" fill="#33415c"/><rect x="-9" y="36" width="18" height="8" fill="#cfd6e0"/><path d="M-9 44h18v7q0 5-5 5h-8q-5 0-5-5z" fill="#f28fa5"/>`.replaceAll(".500", ".5");
  const splat = (c) => `<g fill="${c}"><path d="M-34 4q-10-22 12-30 4-22 26-14 24-10 28 14 22 8 8 28 4 22-20 20-16 18-32 2-26 2-22-20z"/><circle cx="54" cy="-26" r="8"/><circle cx="-48" cy="-24" r="6"/><circle cx="-40" cy="34" r="9"/><circle cx="46" cy="34" r="5"/></g><path d="M-16-18q8-10 20-8" stroke="#fff" stroke-width="6" stroke-linecap="round" fill="none" opacity=".45"/>`;

  const planet = () => {
    const c = newId(), g = newId();
    return `<defs><clipPath id="${c}"><circle r="56"/></clipPath>${linear(g, [[0, "#ffc46b"], [1, "#e0702f"]], 'x1="0" y1="0" x2="1" y2="1"')}</defs><path d="M-98 14A100 24-16 0 1 90-30" fill="none" stroke="#f6d7a0" stroke-width="10" opacity=".8"/>
      <circle r="56" fill="url(#${g})"/><g clip-path="url(#${c})"><path d="M-70-24q60 26 140-6v18Q-6 20-70-4zM-70 20q70 30 140-2v12Q0 58-70 34z" fill="#b94f1d" opacity=".5"/><circle cx="26" cy="22" r="62" fill="none" stroke="#7a2f10" stroke-width="26" opacity=".28"/></g><path d="M-98 14Q-90 40-6 26T92-34" fill="none" stroke="#fdeac3" stroke-width="10" stroke-linecap="round"/>`;
  };
  const moon = `<circle r="36" fill="#d5dcec"/><path d="M8-35A36 36 0 1 1-20 30 40 40 0 0 0 8-35z" fill="#a4b0cc"/><circle cx="-12" cy="-10" r="8" fill="#b7c2da"/><circle cx="8" cy="10" r="6" fill="#8f9cbb"/><circle cx="-14" cy="14" r="4" fill="#b7c2da"/><circle cx="12" cy="-16" r="4" fill="#9aa7c4"/>`;
  const rocket = `<path class="bg-flame" d="M-11 40q11 46 22 0z" fill="#ffb703"/><path class="bg-flame" d="M-6 40q6 26 12 0z" fill="#fff3c4"/><path d="M-20 12l-18 26 20 0zM20 12l18 26-20 0z" fill="#e0453f"/><path d="M0-62q26 26 22 70l-6 32h-32l-6-32q-4-44 22-70z" fill="#f4f7fb"/><path d="M0-62q26 26 22 70l-6 32H2q10-52-2-102z" fill="#c9d4e4"/><path d="M0-62q14 14 19 34h-38q5-20 19-34z" fill="#e0453f"/><path d="M0-62q14 14 19 34H4Q5-46 0-62z" fill="#b7302f"/><circle cy="-6" r="11" fill="#33415c"/><circle cy="-6" r="7.500" fill="#7dd3fc"/><path d="M-4-9q2-3 5-3" stroke="#fff" stroke-width="2.500" stroke-linecap="round" fill="none"/><rect x="-17" y="26" width="34" height="7" fill="#1f86ff"/><rect x="-16" y="33" width="32" height="7" fill="#ffd23f"/>`.replaceAll(".500", ".5");

  // =========================================================
  // СВІТИ. B — довга смуга, P — смуга на телефоні, N — вузька смуга, де табличка з назвою займає більше половини
  // =========================================================
  const WORLDS = {
    meadow(W, H, s, B, P, N) {
      const g = newId(), y1 = H * .6, y2 = H * .72, y3 = H * .87;
      let wheat = ""; for (let i = 0; i < 7; i++) wheat += `<path d="M${W * .6 + i * W * .035} ${y2 + 4}q${W * .02} ${H * .05} ${W * .012} ${H * .16}" stroke="#d8a92f" stroke-width="3" fill="none" opacity=".6"/>`;
      return `<defs>${linear(g, [[0, "#74cbfa"], [.55, "#cdeffb"], [1, "#f4fbe6"]])}</defs><rect width="${W}" height="${H}" fill="url(#${g})"/>
        <circle cx="${W * .87}" cy="${H * .2}" r="${78 * s}" fill="#fff3b0" opacity=".45"/><circle cx="${W * .87}" cy="${H * .2}" r="${48 * s}" fill="#ffe066"/>
        ${P || N ? "" : at(W * (B ? .7 : .16), H * (B ? .3 : .17), (B ? .8 : 1) * s, cloud, "bg-drift")}${at(W * (P ? .68 : .58), H * (P ? .42 : .13), (P ? .6 : .78) * s, cloud, "bg-drift slow")}${at(W * (P ? .4 : B ? .47 : .37), H * (P ? .38 : B ? .42 : .3), (P ? .45 : .55) * s, cloud, "bg-drift back")}
        <path d="M0 ${y1 + 24}Q${W * .16} ${y1 - 60} ${W * .34} ${y1 + 8}T${W * .66} ${y1}T${W} ${y1 - 14}V${H}H0z" fill="#b9e3c6"/>
        <path d="M0 ${y2 - 6}Q${W * .2} ${y2 - 54 * s} ${W * .45} ${y2 + 6}T${W} ${y2 - 26 * s}V${H}H0z" fill="#a4db87"/>
        <path d="M${W * .52} ${y2 + 6}Q${W * .78} ${y2 - 34 * s} ${W} ${y2 - 18 * s}V${H}H${W * .5}z" fill="#f2cf5b"/>${wheat}
        ${B ? at(W * .257, H * .62, .95 * s, hut) + at(W * .305, H * .61, s, poplar) + at(W * .326, H * .64, .8 * s, poplar) + at(W * .218, H * .63, .8 * s, bush)
          : at(W * .2, y2 - 8 * s, .95 * s, hut) + at(W * .11, y2 - 2 * s, s, poplar) + at(W * .085, y2 + 5 * s, .8 * s, poplar) + at(W * .28, y2 + 4 * s, .9 * s, bush)}
        <path d="M0 ${y3}Q${W * .24} ${y3 - 42 * s} ${W * .5} ${y3 + 4}T${W} ${y3 - 18 * s}V${H}H0z" fill="#83c964"/>
        ${at(W * .045, H * 1.01, 1.05 * s, sunflower)}${at(W * .105, H * 1.05, .84 * s, sunflower)}${at(W * .955, H * 1.01, 1.02 * s, sunflower)}${at(W * .9, H * 1.06, .8 * s, sunflower)}`;
    },

    sea(W, H, s, B, P) {
      const g = newId(), rnd = seeded(77), n = Math.round(W * H / 30000);
      const waves = () => { let w = ""; for (let i = 0; i < n; i++) { const x = rnd() * W, y = rnd() * H, k = 10 + rnd() * 9; w += `<path d="M${x.toFixed()} ${y.toFixed()}q${k}-9 ${2 * k} 0t${2 * k} 0" stroke-width="${3 + rnd() * 1.6}"/>`; } return w; };
      let light = ""; for (let i = 0; i < 7; i++) light += `<ellipse cx="${(rnd() * W).toFixed()}" cy="${(rnd() * H).toFixed()}" rx="${60 + rnd() * 110}" ry="${14 + rnd() * 22}"/>`;
      return `<defs>${linear(g, [[0, "#6fdcec"], [.5, "#27aedb"], [1, "#0d7cb7"]])}</defs><rect width="${W}" height="${H}" fill="url(#${g})"/><g fill="#fff" opacity=".1">${light}</g>
        <g stroke="#fff" fill="none" stroke-linecap="round" opacity=".42" class="bg-tide">${waves()}</g><g stroke="#0a5f92" fill="none" stroke-linecap="round" opacity=".22">${waves()}</g>
        ${at(W * (P ? .68 : B ? .37 : .1), H * (P ? .47 : B ? .55 : .3), (P ? .62 : B ? .8 : .92) * s, palm)}${at(W * (P ? .43 : B ? .8 : .88), H * (P ? .405 : B ? .4 : .24), (P ? .56 : 1) * s, boat, "bg-rock")}${at(W * (P ? .5 : B ? .965 : .935), H * (P ? .79 : B ? .9 : .74), (P ? .62 : .88) * s, lighthouse)}${at(W * (B ? .68 : .3), H * (B ? .16 : .1), .8 * s, gull, "bg-drift")}${at(W * (B ? .71 : .36), H * (B ? .24 : .17), .55 * s, gull, "bg-drift")}`;
    },

    cave(W, H, s, B, P) {
      const g = newId(), rnd = seeded(31);
      const teeth = (from, to, c) => { let p = `M0 0H${W}V${from * .6}`; for (let x = W; x > 0;) { const w = 34 + rnd() * 50, d = from + rnd() * (to - from); p += `L${(x - w * .5).toFixed()} ${d.toFixed()}L${(x - w).toFixed()} ${(from * .45 + rnd() * from * .3).toFixed()}`; x -= w; } return `<path d="${p}V0z" fill="${c}"/>`; };
      let flies = ["", ""]; for (let i = 0; i < 22; i++) flies[i % 2] += `<circle cx="${(rnd() * W).toFixed()}" cy="${(H * .18 + rnd() * H * .7).toFixed()}" r="${(1.6 + rnd() * 2.4).toFixed(1)}"/>`;
      return `<defs>${radial(g, [[0, "#6a55c0"], [.55, "#35267a"], [1, "#160e38"]], 'cx=".5" cy=".46" r=".75"')}</defs><rect width="${W}" height="${H}" fill="url(#${g})"/>
        <path d="M${W * .38} 0h${W * .2}l${W * .2} ${H}H${W * .22}z" fill="#fff" opacity=".05"/><path d="M${W * .44} 0h${W * .08}l${W * .1} ${H}H${W * .38}z" fill="#fff" opacity=".05"/>
        <path d="M0 ${H * .24}q${W * .1} ${H * .1} ${W * .07} ${H * .3}t${W * .05} ${H * .46}H0zM${W} ${H * .2}q-${W * .1} ${H * .14} -${W * .07} ${H * .34}t-${W * .06} ${H * .46}H${W}z" fill="#241a58"/>
        ${teeth(H * .1, H * .27, "#241a58")}${teeth(H * .05, H * .19, "#150d36")}
        <path d="M0 ${H}V${H * .84}q${W * .07}-${H * .06} ${W * .14} ${H * .02}t${W * .16} ${H * .06}q${W * .2} ${H * .04} ${W * .4} 0t${W * .16}-${H * .07}q${W * .08}-${H * .04} ${W * .14} ${H * .01}V${H}z" fill="#150d36"/>
        ${at(W * (B ? .022 : .07), H * (B ? .95 : .88), s, crystals("#38d9f5", "#0f9fc4", "#c9f7ff"))}${at(W * (B ? .975 : .935), H * (B ? .95 : .87), 1.06 * s, crystals("#ee7ff5", "#b13fc4", "#ffe0ff"))}${at(W * .95, H * .5, .6 * s, crystals("#38d9f5", "#0f9fc4", "#c9f7ff"))}${at(W * .045, H * .52, .56 * s, crystals("#a3f07b", "#4fae3f", "#eaffdb"))}
        ${at(W * .17, H * .9, .8 * s, mushroom("#ff7aa8", "#ffe3ee"))}${at(W * .205, H * .925, .5 * s, mushroom("#ff9d5c", "#ffeedd"))}${at(W * .83, H * .92, .7 * s, mushroom("#5eead4", "#e6fffb"))}${P ? at(W * .38, H * .745, .56 * s, crystals("#a3f07b", "#4fae3f", "#eaffdb")) + at(W * .7, H * .725, .62 * s, crystals("#38d9f5", "#0f9fc4", "#c9f7ff")) : ""}
        <g fill="#9ff3ff" opacity=".7">${flies[1]}</g><g fill="#ffe98a" class="bg-tw">${flies[0]}</g>`;
    },

    studio(W, H, s, B, P, N) {
      const rnd = seeded(12), p = 74 * s; let wood = "";
      for (let y = 0, i = 0; y < H; y += p, i++) { wood += `<rect y="${y.toFixed()}" width="${W}" height="${p + 1}" fill="${["#eebf8f", "#e8b581", "#f1c799"][i % 3]}"/><path d="M0 ${y.toFixed()}H${W}" stroke="#c88f5a" stroke-width="3" opacity=".55"/>`; for (let k = 0; k < 3; k++) { const x = rnd() * W; wood += `<path d="M${x.toFixed()} ${(y + p * (.25 + rnd() * .5)).toFixed()}q${40 + rnd() * 60} ${-6 + rnd() * 12} ${110 + rnd() * 90} 0" stroke="#d3a06c" stroke-width="2.5" fill="none" stroke-linecap="round" opacity=".55"/>`; } }
      return `<rect width="${W}" height="${H}" fill="#eebf8f"/>${wood}
        ${at(W * .19, H * .9, .7 * s, splat("#7cc8ff"))}${at(W * .8, H * .1, .62 * s, splat("#ff8fb1"))}${at(W * (B ? .69 : .5), H * (B ? .1 : .06), .4 * s, splat("#8be0a4"))}
        ${at(W * (P ? .5 : N ? .49 : B ? .66 : .1), H * (P ? .73 : N ? .47 : .24), (P ? .62 : N ? .7 : .98) * s, palette)}<g transform="translate(${W * (P ? .3 : .91)} ${H * (P ? .42 : .24)}) rotate(${P ? 74 : 28}) scale(${(P ? .7 : 1) * s})">${brush(PAINT.blue)}</g><g transform="translate(${W * (P ? .68 : .965)} ${H * (P ? .41 : .3)}) rotate(${P ? 104 : 12}) scale(${(P ? .7 : .92) * s})">${brush(PAINT.red)}</g>
        <g transform="translate(${W * (B ? .27 : .055)} ${H * (B ? .5 : .68)}) rotate(${B ? 68 : -24}) scale(${s})">${pencil("#ffcf33", "#e0a91c")}</g><g transform="translate(${W * (B ? .345 : .12)} ${H * (B ? .53 : .72)}) rotate(${B ? 84 : -8}) scale(${.92 * s})">${pencil("#3aa0ff", "#1f78d1")}</g><g transform="translate(${W * (B ? .84 : .94)} ${H * (B ? .85 : .74)}) rotate(${B ? 72 : 32}) scale(${s})">${pencil("#ef5b6b", "#c93a4b")}</g>`;
    },

    space(W, H, s, B, P, N) {
      const g = newId(), n1 = newId(), n2 = newId(), tail = newId(), rnd = seeded(5), count = Math.round(W * H / 6500), sky = ["", "", ""];
      for (let i = 0; i < count; i++) sky[i % 3] += `<circle cx="${(rnd() * W).toFixed()}" cy="${(rnd() * H).toFixed()}" r="${(.8 + rnd() * rnd() * 2.4).toFixed(1)}"/>`;
      for (let i = 0; i < 9; i++) sky[i % 3] += `<path transform="translate(${(rnd() * W).toFixed()} ${(rnd() * H).toFixed()}) scale(${(.6 + rnd() * .7).toFixed(2)})" d="M0-10q1.500 8.500 10 10-8.500 1.500-10 10-1.500-8.500-10-10 8.500-1.500 10-10z"/>`.replaceAll(".500", ".5");
      return `<defs>${linear(g, [[0, "#090d2b"], [.5, "#1b1d57"], [1, "#43256f"]], 'x1="0" y1="0" x2=".6" y2="1"')}${radial(n1, [[0, "#ff6ec7", .4], [1, "#ff6ec7", 0]])}${radial(n2, [[0, "#4cc9f0", .34], [1, "#4cc9f0", 0]])}${linear(tail, [[0, "#fff", 0], [1, "#fff", .9]], 'x1="0" y1="0" x2="1" y2="0"')}</defs><rect width="${W}" height="${H}" fill="url(#${g})"/>
        <ellipse cx="${W * .74}" cy="${H * .74}" rx="${W * .4}" ry="${H * .44}" fill="url(#${n1})"/><ellipse cx="${W * .22}" cy="${H * .34}" rx="${W * .36}" ry="${H * .42}" fill="url(#${n2})"/>
        <g fill="#fff" opacity=".85">${sky[0]}</g><g fill="#cfe6ff" opacity=".7">${sky[2]}</g><g fill="#fff" class="bg-tw">${sky[1]}</g>
        <g class="bg-comet"><path d="M${W * .1} ${H * .1}l110 34" stroke="url(#${tail})" stroke-width="5" stroke-linecap="round"/><circle cx="${W * .1 + 110}" cy="${H * .1 + 34}" r="4" fill="#fff"/></g>
        ${at(W * (P ? .6 : B ? .9 : .87), H * (P ? .42 : B ? .34 : .23), (P ? .62 : 1) * s, planet(), "bg-float")}${at(W * (P ? .26 : B ? .25 : .075), H * (P ? .72 : B ? .5 : .7), (P ? .7 : 1.05) * s, moon)}<g transform="translate(${W * (P ? .5 : N ? .47 : B ? .55 : .09)} ${H * (P ? .715 : N ? .5 : .3)}) rotate(32) scale(${(P ? .75 : 1) * s})"><g class="bg-float">${rocket}</g></g>`;
    }
  };

  /** Тло світу під розмір W × H: на весь рівень або смугою на мапі (map), де вгорі зліва стоїть табличка з назвою */
  function scene(name, W = 800, H = 600, map = false) {
    const s = Math.max(.6, Math.min(1.1, H / 540, W / 560)), wide = W / H > 2.4;
    return `<svg class="bg-sky" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid slice" aria-hidden="true">${(WORLDS[name] || WORLDS.meadow)(W, H, s, wide, map && !wide, map && wide && W < 900)}</svg>`;
  }

  /** Кладе тло в елемент і перемальовує, коли той помітно змінив розмір: повернули телефон, розтягли вікно */
  function backdrop(host, name, map = false) {
    let w = 0, h = 0, timer = 0;
    const draw = () => {
      const W = Math.max(320, host.clientWidth || 800), H = Math.max(200, host.clientHeight || 600);
      if (Math.abs(W - w) < 24 && Math.abs(H - h) < 24) return;
      w = W; h = H; host.querySelector(".bg-sky")?.remove(); host.insertAdjacentHTML("afterbegin", scene(name, W, H, map));
    };
    draw(); if (!window.ResizeObserver) return;
    const watch = new ResizeObserver(() => { if (!host.isConnected) return watch.disconnect(); clearTimeout(timer); timer = setTimeout(() => host.isConnected && draw(), 160); });
    watch.observe(host);
  }

  // =========================================================
  // ПРЕДМЕТИ НА КЛІТИНКАХ (0, 0 — середина клітинки)
  // =========================================================
  const tree = `<ellipse cx="4" cy="22" rx="34" ry="10" fill="#2f5f1e" opacity=".3"/><path d="M-8-10h16l3 30q-11 6-22 0z" fill="#9a6a3c"/><path d="M1-10h7l3 30q-5 3-10 3z" fill="#744a26"/>
    <circle cx="-19" cy="-24" r="20" fill="#46a34a"/><circle cx="20" cy="-22" r="21" fill="#33893c"/><circle cx="1" cy="-46" r="26" fill="#56b956"/><path d="M8-71a26 26 0 0 1-3 50q14-24 3-50z" fill="#3f9e47" opacity=".8"/><circle cx="-8" cy="-55" r="11" fill="#86d977" opacity=".85"/>
    <g fill="#ef4444"><circle cx="14" cy="-38" r="4.5"/><circle cx="-16" cy="-22" r="4.5"/><circle cx="-2" cy="-34" r="4"/></g><g fill="#fff" opacity=".7"><circle cx="12.500" cy="-39.500" r="1.400"/><circle cx="-17.500" cy="-23.500" r="1.400"/></g>`.replaceAll('500"', '5"').replaceAll('400"', '4"');
  const rock = `<ellipse cx="2" cy="24" rx="40" ry="10" fill="#6b4a1e" opacity=".25"/><path d="M-38 23q-5-25 12-36 6-22 26-19 20-5 27 17 15 13 11 38-38 12-76 0z" fill="#97a3b8"/><path d="M8-32q18-2 19 17 15 13 11 38-14 5-29 6 13-31-1-61z" fill="#6d7a93"/><path d="M-23-9q6-15 18-15" stroke="#d3dae6" stroke-width="6" stroke-linecap="round" fill="none"/><path d="M-20 8l10 6M4-6l-6 12" stroke="#77849b" stroke-width="3" stroke-linecap="round"/>`;
  const jar = `<ellipse cx="0" cy="22" rx="34" ry="9" fill="#000" opacity=".16"/><path d="M-24-24h48l-4 44q-20 8-40 0z" fill="#bfe6f7"/><path d="M-22-4h44l-2 24q-20 8-40 0z" fill="#7cc8ff"/><path d="M8-24h16l-4 44q-5 2-10 3z" fill="#fff" opacity=".35"/><rect x="-27" y="-30" width="54" height="9" rx="4" fill="#e7f5fb"/>`;
  const WALLS = { meadow: tree, sea: rock, cave: rock, studio: jar, space: rock };

  const crystal = `<ellipse cx="0" cy="21" rx="17" ry="5.5" fill="#000" opacity=".2"/><g class="bg-bob"><path d="M0-36 18-14 0 14-18-14z" fill="#22d3ee"/><path d="M0-36 18-14H6z" fill="#a5f3fc"/><path d="M0-36-18-14H-6z" fill="#67e8f9"/><path d="M0-36-6-14H6z" fill="#e6fdff"/><path d="M6-14h12L0 14z" fill="#0891b2"/><path d="M-6-14H6L0 14z" fill="#22c5e0"/></g><path class="bg-spark" d="M17-34q1 6 7 7-6 1-7 7-1-6-7-7 6-1 7-7z" fill="#fff"/>`;
  const flag = `<ellipse class="bg-ring" cx="0" cy="13" rx="35" ry="20" fill="none" stroke="#fff" stroke-width="5"/><ellipse cx="0" cy="13" rx="24" ry="13" fill="#fff" opacity=".3"/><ellipse cx="0" cy="17" rx="12" ry="5" fill="#000" opacity=".2"/><rect x="-4" y="-60" width="7" height="78" rx="3.5" fill="#f8fafc"/><path d="M0-60h3v78q-1 .5-3 0z" fill="#a9b6c9"/><path class="bg-wave" d="M3-57q13-8 24 0t22-2v30q-11 8-22 2t-24 0z" fill="#ef4444"/><path class="bg-wave" d="M27-57q11 7 22-2v30q-11 8-22 2z" fill="#c92a2a"/><circle cx="-.5" cy="-62" r="6" fill="#ffc928"/>`;

  /** Дрібниці на порожніх клітинках, щоб острів не був голим */
  function detail(name, rnd) {
    const x = (rnd() * 50 - 25).toFixed(), y = (rnd() * 30 - 14).toFixed(), k = rnd();
    const put = (inner) => `<g transform="translate(${x} ${y})">${inner}</g>`;
    if (name === "meadow") return k < .55 ? put(`<path d="M0 6q-3-8-8-10M0 6q0-9 1-14M0 6q3-7 9-9" stroke="#6fb23f" stroke-width="3" stroke-linecap="round" fill="none"/>`) : k < .85 ? put(`<g fill="${k < .7 ? "#fff" : "#ffd1e6"}"><circle cx="-5" r="3.6"/><circle cx="5" r="3.6"/><circle cy="-5" r="3.6"/><circle cy="5" r="3.6"/></g><circle r="3" fill="#ffb703"/>`) : "";
    if (name === "sea") return k < .4 ? put(`<g fill="#dcb772"><circle r="2.6"/><circle cx="11" cy="4" r="2"/><circle cx="-9" cy="6" r="2.2"/></g>`) : k < .62 ? put(`<path d="M0 8q-11-4-9-12 9-9 18 0 2 8-9 12z" fill="#f7a48b"/><path d="M0 7v-13M0 7l-6-10M0 7l6-10" stroke="#d97b60" stroke-width="1.6" fill="none"/>`) : k < .78 ? put(`<path d="M0-11l3 7 8 1-6 5 2 8-7-4-7 4 2-8-6-5 8-1z" fill="#f28b50" stroke="#f28b50" stroke-width="3" stroke-linejoin="round"/>`) : "";
    if (name === "cave") return k < .5 ? put(`<path d="M-12-4l8 5 5-3 9 7" stroke="#7664c2" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" fill="none"/>`) : k < .72 ? put(`<path d="M-5 6l3-13 6 3 1 10z" fill="#5eead4"/><path d="M4 7l1-8 6 2-1 7z" fill="#38bdf8"/>`) : "";
    if (name === "space") return `<rect x="-36" y="-28" width="72" height="50" rx="9" fill="none" stroke="#b4c2df" stroke-width="2.5"/><g fill="#93a4c8"><circle cx="-29" cy="-21" r="2.6"/><circle cx="29" cy="-21" r="2.6"/><circle cx="-29" cy="15" r="2.6"/><circle cx="29" cy="15" r="2.6"/></g>`;
    return "";
  }

  // =========================================================
  // БІТ: обличчям (1), боком (0 і 2), спиною (3)
  // =========================================================
  const S1 = "#f6f9fc", S2 = "#cfdae7", S3 = "#dfe7f0";
  const band = (x, w) => { let s = `<rect x="${x}" y="79" width="${w}" height="9" fill="#fff7f5"/>`; for (let i = x + 4.5; i < x + w - 2; i += 8.6) s += `<path d="M${i.toFixed(1)} 79.700l3.800 3.800-3.800 3.800-3.800-3.800z" fill="#d62828"/><path d="M${i.toFixed(1)} 82l1.500 1.500-1.500 1.500-1.500-1.500z" fill="#1d1d2b"/>`.replaceAll("700l", "7l").replaceAll("800", "8").replaceAll("500", "5"); return `${s}<path d="M${x} 79h${w}M${x} 88h${w}" stroke="#d62828" stroke-width="1.2"/>`; };
  const feet = (a, b) => `<g fill="#8896ad"><rect x="${a}" y="95" width="16" height="11" rx="5.5"/><rect x="${b}" y="95" width="16" height="11" rx="5.5"/></g>`;
  const BULB = { idle: "#fb923c", happy: "#4ade80", dizzy: "#f87171" };
  const antenna = (mood) => `<path d="M50 17V6" stroke="#8fa0b8" stroke-width="4"/><circle cx="50" cy="5" r="9" fill="${BULB[mood]}" opacity=".3"/><circle cx="50" cy="5" r="6" fill="${BULB[mood]}"/><circle cx="48" cy="3" r="1.900" fill="#fff"/>`.replace("1.900", "1.9");
  const FACES = {
    front: {
      idle: `<g class="bg-eyes"><rect x="31" y="34" width="9" height="13" rx="4.5"/><rect x="60" y="34" width="9" height="13" rx="4.5"/></g><path d="M43 53q7 6 14 0" class="ln"/>`,
      happy: `<path d="M27 43q8-11 16 0M57 43q8-11 16 0" class="ln"/><path d="M40 50h20q-2 11-10 11t-10-11z"/>`,
      dizzy: `<path d="M29 35l11 11M40 35L29 46M60 35l11 11M71 35L60 46M41 57q9-8 18 0" class="ln"/>`
    },
    side: {
      idle: `<g class="bg-eyes"><rect x="65" y="34" width="9" height="13" rx="4.5"/></g><path d="M65 54q6 4 12 0" class="ln"/>`,
      happy: `<path d="M62 43q8-11 16 0" class="ln"/><path d="M62 51h15q-1 10-7 10t-8-10z"/>`,
      dizzy: `<path d="M64 35l11 11M75 35L64 46M64 57q6-7 12 0" class="ln"/>`
    }
  };
  const head = (x, w) => `<rect x="${x}" y="14" width="${w}" height="59" rx="23" fill="${S1}"/><path d="M${x} 50q0 23 23 23h${w - 46}q23 0 23-23-7 12-25 12H${x + 25}q-18 0-25-12z" fill="${S2}"/><path d="M${x + 14} 22q8-5 20-5h14" stroke="#fff" stroke-width="4" stroke-linecap="round" fill="none"/>`;

  /** @param {0|1|2|3} d напрямок @param {"idle"|"happy"|"dizzy"} mood */
  function robot(d, mood = "idle") {
    const face = (view) => `<g class="bg-face">${FACES[view][mood]}</g>`, up = mood === "happy";
    if (d === 1 || d === 3) {
      const arms = `<g fill="${S3}"><rect x="12" y="73" width="11" height="23" rx="5.5" transform="rotate(${up ? 128 : 8} 17 77)"/><rect x="77" y="73" width="11" height="23" rx="5.5" transform="rotate(${up ? -128 : -8} 83 77)"/></g>`;
      const body = `${feet(31, 53)}${arms}<rect x="23" y="68" width="54" height="32" rx="15" fill="${S1}"/>${band(23, 54)}<path d="M61 68h1q15 0 15 15v2q0 15-15 15h-4q10-14 3-32z" fill="#0f172a" opacity=".1"/>`;
      const ears = `<g fill="#fb923c"><rect x="3" y="32" width="11" height="22" rx="5.5"/><rect x="86" y="32" width="11" height="22" rx="5.5"/></g><path d="M91 32h.5q5.500 0 5.500 5.500v11q0 5.500-5.500 5.500H91z" fill="#d9691a"/>`.replaceAll(".500", ".5");
      return `${body}${antenna(mood)}${ears}${head(8, 84)}` + (d === 1
        ? `<rect x="17" y="22" width="66" height="44" rx="15" fill="#0b1324"/><path d="M24 34q2-6 9-7h16" stroke="#fff" stroke-width="3" stroke-linecap="round" fill="none" opacity=".16"/>${face("front")}`
        : `<rect x="32" y="27" width="36" height="31" rx="9" fill="${S3}"/><path d="M39 36h22M39 42.500h22M39 49h22" stroke="#93a3ba" stroke-width="3.500" stroke-linecap="round"/>`.replaceAll(".500", ".5"));
    }
    const side = `${feet(33, 52)}<rect x="29" y="68" width="44" height="32" rx="15" fill="${S1}"/>${band(29, 44)}<rect x="44" y="73" width="12" height="24" rx="6" fill="${S3}" stroke="${S2}" stroke-width="1.5" transform="rotate(${up ? -140 : -6} 50 78)"/>${antenna(mood)}${head(10, 80)}
      <path d="M57 22h18q15 0 15 15v14q0 15-15 15H57q-9 0-9-10V32q0-10 9-10z" fill="#0b1324"/><rect x="23" y="32" width="13" height="22" rx="6.5" fill="#fb923c"/><path d="M29.500 32q6.500 0 6.500 6.500v9q0 6.500-6.500 6.500z" fill="#d9691a"/>${face("side")}`.replaceAll(".500", ".5");
    return d === 2 ? `<g transform="matrix(-1 0 0 1 100 0)">${side}</g>` : side;
  }

  return { scene, backdrop, robot, detail, seeded, newId, linear, THEMES, PAINT, WALLS, crystal, flag };
})();
