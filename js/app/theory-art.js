window.App = window.App || {};

/** Малюнки для тем теорії. Сцена 320×180, тло — колір теми. */
window.App.theoryArt = (function () {
  "use strict";

  const FACE = {
    idle: "M43 45v8M77 45v8M54 62h12",
    happy: "M38 51q6-9 12 0M70 51q6-9 12 0M50 59q10 9 20 0",
    sad: "M43 47v7M77 47v7M50 65q10-7 20 0",
    think: "M44 43v7M78 43v7M52 63h8"
  };

  /** Спрощений Біт (той самий робот, що й помічник) */
  function bitShape(mood = "idle") {
    return `
      <path d="M60 22V10" stroke="#94a3b8" stroke-width="3"/><circle cx="60" cy="8" r="6" fill="#fde047"/>
      <rect x="15" y="44" width="90" height="18" rx="6" fill="#fb923c"/>
      <path d="M28 88q0-10 12-10h40q12 0 12 10v14q0 13-13 13H41q-13 0-13-13z" fill="#dbe3ee"/>
      <path d="M28 89h64v9H28z" fill="#fff"/>
      <path d="M32 93.500l4-4 4 4-4 4zm12 0l4-4 4 4-4 4zm12 0l4-4 4 4-4 4zm12 0l4-4 4 4-4 4zm12 0l4-4 4 4-4 4z" fill="#dc2626"/>
      <rect x="20" y="22" width="80" height="57" rx="19" fill="#f4f7fb"/><path d="M20 58v2q0 19 19 19h42q19 0 19-19v-2q0 12-19 12H39q-19 0-19-12z" fill="#d5deea"/>
      <rect x="29" y="31" width="62" height="41" rx="11" fill="#0b1324"/>
      <path d="${FACE[mood]}" fill="none" stroke="#5eead4" stroke-width="5" stroke-linecap="round"/>`;
  }
  const bitAt = (x, y, s, mood) => `<g transform="translate(${x} ${y}) scale(${s})">${bitShape(mood)}</g>`;
  const bit = (mood) => `<svg viewBox="12 0 96 117" class="th-bit" aria-hidden="true">${bitShape(mood)}</svg>`;

  const ground = `<path d="M0 138q80-22 170-8t150-10v60H0z" fill="#fff" opacity=".16"/><circle cx="274" cy="26" r="54" fill="#fff" opacity=".1"/>`;
  const shade = (x, y, rx) => `<ellipse cx="${x}" cy="${y}" rx="${rx}" ry="6" fill="#0b1324" opacity=".22"/>`;
  const mono = `font-family="Fira Code,Consolas,monospace" font-weight="600"`;
  const sans = `font-family="Nunito,Segoe UI,sans-serif" font-weight="800"`;

  const die = (x, y, r, pips, side = 62) => {
    const P = { 1: [[.5, .5]], 3: [[.25, .25], [.5, .5], [.75, .75]], 5: [[.25, .25], [.75, .25], [.5, .5], [.25, .75], [.75, .75]] }[pips];
    return `<g transform="translate(${x} ${y}) rotate(${r} ${side / 2} ${side / 2})"><rect y="5" width="${side}" height="${side}" rx="14" fill="#c9d3e4"/><rect width="${side}" height="${side}" rx="14" fill="#fff"/>${P.map(([a, b]) => `<circle cx="${a * side}" cy="${b * side}" r="6" fill="#0b1324"/>`).join("")}</g>`;
  };
  const key = (x, y, t, w = 34) => `<rect x="${x}" y="${y + 5}" width="${w}" height="32" rx="8" fill="#c3cede"/><rect x="${x}" y="${y}" width="${w}" height="32" rx="8" fill="#fff"/><text x="${x + w / 2}" y="${y + 22}" text-anchor="middle" font-size="16" ${sans} fill="#0b1324">${t}</text>`;
  const jar = (x, t, liquid) => `${shade(x + 30, 156, 30)}<rect x="${x + 7}" y="56" width="46" height="13" rx="5" fill="#fde047"/><rect x="${x}" y="68" width="60" height="86" rx="15" fill="#fff" opacity=".92"/><path d="M${x + 5} 104h50v34q0 11-11 11H${x + 16}q-11 0-11-11z" fill="${liquid}"/><path d="M${x + 9} 78v56" stroke="#fff" stroke-width="5" stroke-linecap="round" opacity=".75"/><text x="${x + 30}" y="132" text-anchor="middle" font-size="16" ${mono} fill="#0b1324">${t}</text>`;

  const S = {
    print: `${ground}${shade(84, 162, 36)}${bitAt(24, 44, 1, "happy")}
      <path d="M150 36h132q14 0 14 14v46q0 14-14 14H176l-22 18 4-18h-8q-14 0-14-14V50q0-14 14-14z" fill="#0b1324" opacity=".18" transform="translate(4 6)"/>
      <path d="M150 36h132q14 0 14 14v46q0 14-14 14H176l-22 18 4-18h-8q-14 0-14-14V50q0-14 14-14z" fill="#fff"/>
      <text x="216" y="82" text-anchor="middle" font-size="27" ${sans} fill="#0b1324">Привіт!</text>`,

    vars: `${ground}${shade(166, 160, 78)}
      <path d="M100 78l62-14 74 12-8 80-60 8-62-14z" fill="#e8b46d"/>
      <path d="M106 84l62 12v68l-62-14z" fill="#f6cd90"/><path d="M168 96l62-10-4 70-58 8z" fill="#d99c50"/>
      <path d="M106 84l-22 14 60 14 24-16z" fill="#fbdcac"/><path d="M230 86l22 16-62 12-22-18z" fill="#eebf7d"/>
      <path d="M106 84l58-10 66 12-62 10z" fill="#8a5a24"/>
      <path d="M114 116l44 9v22l-44-9z" fill="#fff"/><text x="136" y="137" text-anchor="middle" font-size="17" ${mono} fill="#0b1324" transform="skewY(11.500) translate(0 -27.500)">age</text>
      <g transform="rotate(-8 168 44)"><rect x="140" y="22" width="56" height="44" rx="11" fill="#0b1324" opacity=".2" transform="translate(3 5)"/><rect x="140" y="22" width="56" height="44" rx="11" fill="#fff"/><text x="168" y="53" text-anchor="middle" font-size="25" ${mono} fill="#6d28d9">12</text></g>
      <path d="M128 18v18M212 14v18M120 48v12M220 44v12" stroke="#fff" stroke-width="4" stroke-linecap="round" opacity=".7"/>`,

    input: `${ground}${shade(76, 162, 34)}${bitAt(18, 46, .98, "think")}
      <path d="M134 22h150q13 0 13 13v32q0 13-13 13H158l-20 15 3-15h-7q-13 0-13-13V35q0-13 13-13z" fill="#fff"/>
      <text x="209" y="58" text-anchor="middle" font-size="19" ${sans} fill="#0b1324">Як тебе звати?</text>
      <rect x="138" y="104" width="164" height="58" rx="14" fill="#0b1324" opacity=".85"/>${key(148, 114, "М")}${key(187, 114, "А")}${key(226, 114, "Я")}${key(265, 114, "↵", 28)}`,

    types: `${ground}${jar(22, "7", "#7dd3fc")}${jar(94, "3.5", "#fdba74")}${jar(166, "\"Кіт\"", "#f9a8d4").replace('font-size="16"', 'font-size="14"')}${jar(238, "True", "#c4b5fd").replace('font-size="16"', 'font-size="15"')}`,

    if: `${ground}<path d="M136 180q4-34 14-52l-70-46 14-14 66 40 66-40 14 14-70 46q10 18 14 52z" fill="#0b1324" opacity=".55"/><path d="M160 176v-18M160 150v-14M140 112l-14-9M180 112l14-9" stroke="#fde047" stroke-width="4" stroke-linecap="round"/>
      <path d="M156 22h8v88h-8z" fill="#8a5a24"/>
      <path d="M150 26H74L56 42l18 16h76z" fill="#22c55e"/><path d="M150 52H70l4 6h76z" fill="#15803d"/><text x="106" y="50" text-anchor="middle" font-size="21" ${sans} fill="#fff">так</text>
      <path d="M170 40h76l18 16-18 16h-76z" fill="#fff"/><path d="M170 66h80l-4 6h-76z" fill="#cbd5e1"/><text x="212" y="63" text-anchor="middle" font-size="21" ${sans} fill="#0b1324">ні</text>
      <circle cx="52" cy="112" r="20" fill="#fff" opacity=".2"/><circle cx="272" cy="118" r="26" fill="#fff" opacity=".2"/>`,

    while: `${ground}<path d="M214 62A63 63 0 1 0 223 92" fill="none" stroke="#0b1324" stroke-width="20" stroke-linecap="round" opacity=".18" transform="translate(3 6)"/>
      <path d="M214 62A63 63 0 1 0 223 92" fill="none" stroke="#fff" stroke-width="20" stroke-linecap="round"/><path d="M192 74l42 5-6-43z" fill="#fff"/>
      ${bitAt(121, 51, .65, "happy")}
      <text x="42" y="66" font-size="34" ${mono} fill="#fff" opacity=".9">3</text><text x="28" y="108" font-size="28" ${mono} fill="#fff" opacity=".7">2</text><text x="46" y="142" font-size="22" ${mono} fill="#fff" opacity=".55">1</text>`,

    for: `${ground}${[0, 1, 2, 3].map((n) => { const x = 40 + n * 60, y = 146 - n * 26; return `<rect x="${x}" y="${y}" width="60" height="${180 - y}" fill="${n % 2 ? "#dbe6fb" : "#fff"}"/><rect x="${x}" y="${y}" width="60" height="7" fill="#fde047"/><text x="${x + 30}" y="${y + 29}" text-anchor="middle" font-size="19" ${mono} fill="#0b1324">${n}</text>`; }).join("")}
      <path d="M12 130Q40 84 70 132M70 132Q98 62 130 106M130 106Q158 36 190 80M190 80Q218 14 250 54" fill="none" stroke="#fff" stroke-width="3" stroke-dasharray="2 9" stroke-linecap="round"/>
      <circle cx="250" cy="50" r="15" fill="#f97316"/><path d="M238 58a15 15 0 0 0 26-3 17 17 0 0 1-26 3z" fill="#c2410c"/><circle cx="245" cy="44" r="4" fill="#fff" opacity=".7"/>`,

    random: `${ground}${shade(108, 148, 46)}${shade(206, 158, 46)}${die(70, 56, -14, 5, 76)}${die(170, 78, 12, 3, 72)}
      <circle cx="238" cy="48" r="23" fill="#ca8a04"/><circle cx="236" cy="45" r="23" fill="#fde047"/><path d="M236 32l4 8.500 9 1-6.700 6.200 1.800 9.200-8.100-4.600-8.100 4.600 1.800-9.200-6.700-6.200 9-1z" fill="#ca8a04"/>
      <path d="M40 40l8 8M52 26l3 11M28 58l11 3" stroke="#fff" stroke-width="4" stroke-linecap="round" opacity=".8"/>`
  };

  const scene = (id) => `<svg viewBox="0 0 320 180" preserveAspectRatio="xMidYMid slice" aria-hidden="true">${S[id] || ground}</svg>`;

  return { scene, bit };
})();
