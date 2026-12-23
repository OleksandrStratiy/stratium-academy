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

  const win = (x, y, w, h, body, tab = "") => `<rect x="${x + 4}" y="${y + 7}" width="${w}" height="${h}" rx="13" fill="#0b1324" opacity=".2"/><rect x="${x}" y="${y}" width="${w}" height="${h}" rx="13" fill="#fff"/><path d="M${x} ${y + 24}V${y + 13}q0-13 13-13h${w - 26}q13 0 13 13v11z" fill="#cbd5e6"/><circle cx="${x + 14}" cy="${y + 12}" r="4" fill="#f87171"/><circle cx="${x + 27}" cy="${y + 12}" r="4" fill="#fbbf24"/><circle cx="${x + 40}" cy="${y + 12}" r="4" fill="#4ade80"/>${tab ? `<path d="M${x + 54} ${y + 24}v-12q0-6 6-6h56q6 0 6 6v12z" fill="#fff"/><text x="${x + 88}" y="${y + 19}" text-anchor="middle" font-size="11" ${sans} fill="#0b1324">${tab}</text>` : ""}${body}`;
  const bar = (x, y, w, h = 9, c = "#cbd5e6") => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${h / 2}" fill="${c}"/>`;
  const label = (x, y, t, w) => `<rect x="${x}" y="${y}" width="${w}" height="34" rx="10" fill="#0b1324"/><text x="${x + w / 2}" y="${y + 23}" text-anchor="middle" font-size="17" ${mono} fill="#fde047">${t}</text>`;

  Object.assign(S, {
    page: `${ground}${win(104, 26, 186, 130, `<text x="122" y="86" font-size="27" ${sans} fill="#0b1324">Котики</text>${bar(122, 101, 146)}${bar(122, 118, 128)}${bar(122, 135, 90)}`)}
      ${shade(62, 162, 32)}${bitAt(6, 52, .94, "happy")}`,

    skeleton: `${ground}${shade(160, 170, 42)}${bitAt(91, 26, 1.17, "idle")}
      <path d="M96 78H76M224 142h20" stroke="#fff" stroke-width="4" stroke-linecap="round"/><path d="M200 142h44" stroke="#fff" stroke-width="4" stroke-linecap="round"/>
      ${label(10, 61, "&lt;head&gt;", 82)}${label(228, 125, "&lt;body&gt;", 82)}`,

    text: `${ground}<g transform="rotate(-4 160 90)"><rect x="42" y="38" width="236" height="112" rx="10" fill="#0b1324" opacity=".18" transform="translate(4 7)"/><rect x="42" y="38" width="236" height="112" rx="10" fill="#fff"/>
      <rect x="56" y="54" width="118" height="33" rx="5" fill="#fde047"/><text x="63" y="79" font-size="24" font-weight="900" font-family="Nunito,Segoe UI,sans-serif" fill="#0b1324">важливо</text>
      <text x="190" y="80" font-size="25" font-style="italic" font-weight="500" font-family="Georgia,serif" fill="#0b1324">чуєш?</text>
      ${bar(58, 101, 200)}${bar(58, 118, 132)}<rect x="58" y="136" width="204" height="3" fill="#0b1324"/></g>
      <g transform="rotate(38 262 118)"><path d="M250 78h22v64l-11 20-11-20z" fill="#38bdf8"/><path d="M261 78h11v64l-11 20z" fill="#0284c7"/><path d="M250 142h22l-11 20z" fill="#fde68a"/><path d="M257.500 155.500h7l-3.500 6.500z" fill="#0b1324"/><rect x="250" y="68" width="22" height="12" rx="4" fill="#f9a8d4"/></g>`,

    lists: `${ground}<rect x="88" y="26" width="148" height="142" rx="13" fill="#0b1324" opacity=".2" transform="translate(4 6)"/><rect x="88" y="26" width="148" height="142" rx="13" fill="#b4793a"/><rect x="98" y="38" width="128" height="122" rx="6" fill="#fff"/><path d="M134 34q0-14 28-14t28 14v12h-56z" fill="#cbd5e6"/><circle cx="162" cy="29" r="4" fill="#64748b"/>
      ${[0, 1, 2].map((i) => `<rect x="110" y="${60 + i * 31}" width="20" height="20" rx="6" fill="${i < 2 ? "#22c55e" : "#e2e8f0"}"/>${i < 2 ? `<path d="M115 ${70 + i * 31}l4 5 7-9" fill="none" stroke="#fff" stroke-width="3.500" stroke-linecap="round" stroke-linejoin="round"/>` : ""}${bar(140, 65 + i * 31, [72, 58, 66][i], 10)}`).join("")}
      ${[1, 2, 3].map((n, i) => `<circle cx="${44 + i * 3}" cy="${56 + i * 38}" r="15" fill="#fff"/><text x="${44 + i * 3}" y="${62 + i * 38}" text-anchor="middle" font-size="18" ${sans} fill="#3f6212">${n}</text>`).join("")}
      ${[0, 1, 2].map((i) => `<circle cx="${274 + i * 3}" cy="${60 + i * 36}" r="8" fill="#fde047"/>`).join("")}`,

    links: `${ground}${win(18, 34, 118, 94, `${bar(32, 72, 74)}<text x="32" y="104" font-size="17" ${sans} fill="#1d4ed8" text-decoration="underline">Далі</text>`)}${win(184, 62, 118, 94, `<rect x="198" y="98" width="42" height="42" rx="8" fill="#fdba74"/>${bar(248, 102, 40)}${bar(248, 118, 32)}`)}
      <path d="M100 96C150 60 150 34 206 48" fill="none" stroke="#fde047" stroke-width="6" stroke-linecap="round" stroke-dasharray="1 12"/><path d="M203 36l22 17-27 8z" fill="#fde047"/>
      <path d="M72 100l4 34 8-7 8 15 8-4-8-15 11-2z" fill="#fff" stroke="#0b1324" stroke-width="3.500" stroke-linejoin="round"/>`,

    images: `${ground}<g transform="rotate(5 160 92)"><rect x="82" y="26" width="164" height="132" rx="8" fill="#0b1324" opacity=".2" transform="translate(4 7)"/><rect x="82" y="26" width="164" height="132" rx="8" fill="#fff"/><path d="M92 36h144v88H92z" fill="#7dd3fc"/><circle cx="208" cy="58" r="14" fill="#fde047"/><path d="M92 124V98l34-34 26 28 18-20 66 52z" fill="#15803d"/><path d="M126 64l12 13-7-2-6 6-6-7-6 3z" fill="#fff"/><path d="M92 124v-12q42-16 78-4t66-2v18z" fill="#4ade80"/><text x="164" y="147" text-anchor="middle" font-size="16" ${sans} fill="#0b1324">Карпати</text></g>
      <g transform="rotate(-10 52 96)"><rect x="18" y="58" width="68" height="78" rx="6" fill="#fff"/><path d="M24 64h56v50H24z" fill="#fef3c7"/><path d="M34 78l7 12h22l7-12-11 6h-14z" fill="#f97316"/><ellipse cx="52" cy="96" rx="18" ry="14" fill="#f97316"/><circle cx="46" cy="94" r="2.500" fill="#0b1324"/><circle cx="58" cy="94" r="2.500" fill="#0b1324"/></g>`
  });

  const scene = (id) => `<svg viewBox="0 0 320 180" preserveAspectRatio="xMidYMid slice" aria-hidden="true">${S[id] || ground}</svg>`;

  return { scene, bit };
})();
