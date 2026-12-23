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

  const tee = (x, y, s, c) => `<g transform="translate(${x} ${y}) scale(${s})"><path d="M34 0q16 12 32 0l30 14-10 28-14-5v55H28V37l-14 5L4 14z" fill="${c}"/><path d="M34 0q16 12 32 0" fill="none" stroke="#0b1324" stroke-opacity=".25" stroke-width="5"/></g>`;
  const tag = (x, y, t, w) => `<path d="M${x + 12} ${y}h${w - 12}q7 0 7 7v20q0 7-7 7h-${w - 12}l-14-17z" fill="#fde047"/><circle cx="${x + 11}" cy="${y + 17}" r="4" fill="#0b1324"/><text x="${x + w / 2 + 10}" y="${y + 24}" text-anchor="middle" font-size="19" ${mono} fill="#0b1324">${t}</text>`;

  Object.assign(S, {
    tables: `${ground}<g transform="rotate(-2 160 90)"><rect x="62" y="24" width="200" height="136" rx="13" fill="#0b1324" opacity=".22" transform="translate(4 7)"/><rect x="62" y="24" width="200" height="136" rx="13" fill="#fff"/><path d="M62 58V37q0-13 13-13h174q13 0 13 13v21z" fill="#fde047"/>
      <path d="M129 24v136M195 24v136M62 58h200M62 92h200M62 126h200" stroke="#9db2d8" stroke-width="3"/>
      ${["Пн", "Вт", "Ср"].map((t, i) => `<text x="${[95, 162, 228][i]}" y="48" text-anchor="middle" font-size="20" ${sans} fill="#0b1324">${t}</text>`).join("")}
      ${[["#93c5fd", 40], ["#fdba74", 34], ["#86efac", 42], ["#f9a8d4", 36], ["#c4b5fd", 42], ["#93c5fd", 30], ["#fdba74", 42], ["#86efac", 36], ["#f9a8d4", 40]].map(([c, w], i) => bar([95, 162, 228][i % 3] - w / 2, 68 + Math.floor(i / 3) * 34, w, 14, c)).join("")}</g>
      ${bitAt(2, 78, .74, "happy")}<g transform="rotate(12 288 60)"><circle cx="288" cy="62" r="23" fill="#0b1324" opacity=".2" transform="translate(3 4)"/><circle cx="288" cy="62" r="23" fill="#fff"/><path d="M288 48v15l10 6" fill="none" stroke="#0b1324" stroke-width="4" stroke-linecap="round"/></g>`,

    forms: `${ground}${win(72, 18, 176, 146, `<text x="90" y="64" font-size="15" ${sans} fill="#0b1324">Ім’я</text><rect x="88" y="71" width="144" height="26" rx="7" fill="#eef3fc" stroke="#9db2d8" stroke-width="2.500"/><text x="98" y="90" font-size="16" ${sans} fill="#0b1324">Аня</text><path d="M130 76v16" stroke="#0b1324" stroke-width="2.500"/>
        <rect x="89" y="106" width="17" height="17" rx="5" fill="#22c55e"/><path d="M93 114.500l3.500 4 6-7.500" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round"/>${bar(113, 110, 40)}<circle cx="172" cy="114.500" r="8" fill="#fff" stroke="#9db2d8" stroke-width="2.500"/><circle cx="172" cy="114.500" r="4" fill="#a21caf"/>${bar(187, 110, 40)}
        <rect x="88" y="131" width="92" height="24" rx="9" fill="#a21caf"/><text x="134" y="148" text-anchor="middle" font-size="14" ${sans} fill="#fff">Готово</text>`)}
      <path d="M170 134l6 32 8-8 9 15 8-5-9-14 11-3z" fill="#fff" stroke="#0b1324" stroke-width="3.500" stroke-linejoin="round"/>
      ${bitAt(6, 84, .68, "idle")}<g transform="rotate(10 282 70)"><circle cx="282" cy="66" r="24" fill="#fde047"/><text x="282" y="76" text-anchor="middle" font-size="30" ${sans} fill="#0b1324">?</text></g>`,

    css: `${ground}<path d="M34 30h252" stroke="#fff" stroke-width="7" stroke-linecap="round"/><path d="M34 34v-8M286 34v-8" stroke="#fff" stroke-width="7" stroke-linecap="round"/>
      ${[[118, "#fff"], [196, "#fb923c"]].map(([x, c]) => `<path d="M${x + 38} 30q0-11 8-11t8 8q0 6-9 9" transform="translate(-7 2)" fill="none" stroke="#0b1324" stroke-width="3.500" stroke-linecap="round"/>${tee(x, 44, .82, "#0b1324").replace('fill="#0b1324"', 'fill="#0b1324" opacity=".2" transform="translate(5 7)"')}${tee(x, 44, .82, c)}`).join("")}
      <text x="159" y="99" text-anchor="middle" font-size="25" ${mono} fill="#4f46e5">{}</text><text x="237" y="99" text-anchor="middle" font-size="26" ${mono} fill="#fff">#</text>
      ${shade(62, 166, 32)}${bitAt(8, 54, .92, "happy")}
      <g transform="translate(140 136)">${["#f87171", "#fbbf24", "#4ade80", "#38bdf8", "#c4b5fd"].map((c, i) => `<circle cx="${i * 27}" cy="8" r="10" fill="${c}" stroke="#fff" stroke-width="3"/>`).join("")}</g>`,

    colors: `${ground}<g transform="rotate(-6 150 96)"><path d="M150 26c58 0 96 26 96 64 0 26-22 30-40 30-16 0-22 8-18 20 5 16-10 24-40 24-56 0-98-30-98-70s42-68 100-68z" fill="#0b1324" opacity=".2" transform="translate(5 8)"/><path d="M150 26c58 0 96 26 96 64 0 26-22 30-40 30-16 0-22 8-18 20 5 16-10 24-40 24-56 0-98-30-98-70s42-68 100-68z" fill="#fff"/><ellipse cx="150" cy="138" rx="13" ry="9" fill="#d3dcec"/>
        <circle cx="86" cy="80" r="16" fill="#ef4444"/><circle cx="124" cy="55" r="16" fill="#facc15"/><circle cx="168" cy="52" r="16" fill="#22c55e"/><circle cx="208" cy="76" r="16" fill="#3b82f6"/><circle cx="92" cy="120" r="14" fill="#a855f7"/></g>
      <g transform="rotate(36 256 94)"><rect x="248" y="18" width="16" height="84" rx="7" fill="#fde68a"/><path d="M247 98h18v20h-18z" fill="#94a3b8"/><path d="M246 118h20q2 20-10 34-12-14-10-34z" fill="#fb7185"/></g>`,

    fonts: `${ground}<g transform="rotate(-3 160 90)"><rect x="42" y="30" width="154" height="120" rx="4" fill="#fff" fill-opacity=".14" stroke="#fff" stroke-width="3.500" stroke-dasharray="8 7"/>${[[42, 30], [196, 30], [42, 150], [196, 150]].map(([x, y]) => `<rect x="${x - 7}" y="${y - 7}" width="14" height="14" rx="3" fill="#fde047"/>`).join("")}<text x="119" y="133" text-anchor="middle" font-size="124" font-weight="900" font-family="Nunito,Segoe UI,sans-serif" fill="#0b1324" opacity=".2">Аа</text><text x="115" y="128" text-anchor="middle" font-size="124" font-weight="900" font-family="Nunito,Segoe UI,sans-serif" fill="#fff" textLength="136" lengthAdjust="spacingAndGlyphs">Аа</text></g>
      <text x="254" y="76" text-anchor="middle" font-size="50" font-family="Georgia,serif" font-style="italic" fill="#fff">Аа</text><text x="256" y="132" text-anchor="middle" font-size="42" ${mono} fill="#fde047">Аа</text>`,

    selectors: `${ground}<path d="M112 0h96l34 180H78z" fill="#fff" opacity=".2"/>${shade(64, 156, 28)}${shade(256, 156, 28)}${shade(160, 164, 40)}
      <g opacity=".8">${bitAt(20, 66, .74, "idle")}${bitAt(212, 66, .74, "idle")}</g>${bitAt(100, 34, 1.02, "happy")}
      <path d="M172 118q8 14 22 14" fill="none" stroke="#fff" stroke-width="3.500"/>${tag(192, 116, ".hit", 74)}`,

    box: `${ground}<rect x="72" y="14" width="176" height="152" rx="16" fill="#fff" fill-opacity=".1" stroke="#fff" stroke-width="3.500" stroke-dasharray="7 8" stroke-linecap="round"/>
      <rect x="98" y="38" width="124" height="104" rx="15" fill="#0b1324" opacity=".22" transform="translate(4 7)"/><rect x="98" y="38" width="124" height="104" rx="15" fill="#fb923c"/><rect x="109" y="49" width="102" height="82" rx="8" fill="#fef3c7"/><path d="M109 57q0-8 8-8h86q8 0 8 8" fill="none"/><rect x="129" y="66" width="62" height="48" rx="7" fill="#7dd3fc"/><path d="M129 107l17-19 13 13 9-8 23 21v0q0 0-7 0h-48q-7 0-7-7z" fill="#15803d"/><circle cx="177" cy="78" r="6" fill="#fde047"/>
      <path d="M22 90h40M32 80l-10 10 10 10M258 90h40M288 80l10 10-10 10" fill="none" stroke="#fde047" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>`,

    card: `${ground}<g transform="rotate(-5 160 92)"><rect x="84" y="16" width="152" height="150" rx="18" fill="#0b1324" opacity=".22" transform="translate(5 8)"/><rect x="84" y="16" width="152" height="150" rx="18" fill="#fff"/><path d="M84 62V34q0-18 18-18h116q18 0 18 18v28z" fill="#a78bfa"/>
        <circle cx="160" cy="62" r="33" fill="#fff"/><circle cx="160" cy="62" r="28" fill="#0e7490"/><g transform="translate(131 34) scale(.48)">${bitShape("happy")}</g>
        <text x="160" y="116" text-anchor="middle" font-size="19" ${sans} fill="#0b1324">Привіт, я Біт</text><rect x="120" y="126" width="80" height="26" rx="13" fill="#be185d"/>${bar(136, 135, 48, 8, "#fff")}</g>
      <path d="M262 30l5 13 13 5-13 5-5 13-5-13-13-5 13-5zM54 40l4 10 10 4-10 4-4 10-4-10-10-4 10-4zM274 116l3 8 8 3-8 3-3 8-3-8-8-3 8-3z" fill="#fde047"/>`
  });

  // Python, рівень Middle
  const card = (x, y, w, h, body, r = 0) => `<g transform="rotate(${r} ${x + w / 2} ${y + h / 2})"><rect x="${x + 4}" y="${y + 7}" width="${w}" height="${h}" rx="13" fill="#0b1324" opacity=".22"/><rect x="${x}" y="${y}" width="${w}" height="${h}" rx="13" fill="#fff"/>${body}</g>`;
  const txt = (x, y, t, size = 20, fill = "#0b1324", font = mono) => `<text x="${x}" y="${y}" text-anchor="middle" font-size="${size}" ${font} fill="${fill}">${t}</text>`;
  const cardbox = (x, y, t, c = "#e8b46d", d = "#c98f45") => `${shade(x + 38, y + 72, 40)}<path d="M${x} ${y + 14}h76v56h-76z" fill="${c}"/><path d="M${x} ${y + 14}l10-14h56l10 14z" fill="${d}"/><rect x="${x + 11}" y="${y + 28}" width="54" height="27" rx="5" fill="#fff"/>${txt(x + 38, y + 47, t, 16)}`;
  const sword = (x, y, s, r) => `<g transform="translate(${x} ${y}) rotate(${r}) scale(${s})"><path d="M-7-50L0-62l7 12v58H-7z" fill="#e2e8f0"/><path d="M0-62l7 12v58H0z" fill="#b6c3d6"/><rect x="-20" y="8" width="40" height="9" rx="4" fill="#fde047"/><rect x="-5" y="17" width="10" height="22" rx="4" fill="#8a5a24"/></g>`;

  Object.assign(S, {
    format: `${ground}${card(98, 26, 200, 118, `<rect x="98" y="26" width="200" height="30" rx="13" fill="#fde047"/><path d="M98 44h200v12H98z" fill="#fde047"/>${txt(198, 48, "ГРАВЕЦЬ", 17, "#0b1324", sans)}${txt(154, 88, "{name}", 21, "#4f46e5")}${bar(204, 77, 74, 14)}${txt(143, 122, "{hp}", 21, "#4f46e5")}<rect x="184" y="108" width="94" height="17" rx="8" fill="#dbe4f3"/><rect x="184" y="108" width="62" height="17" rx="8" fill="#22c55e"/>`, 2)}${shade(52, 164, 32)}${bitAt(-6, 50, .96, "happy")}`,

    glue: `${ground}${cardbox(24, 66, "10")}${cardbox(222, 66, "20", "#fcd9a0", "#d99c50")}${txt(161, 124, "*=", 44, "#fff")}
      <path d="M62 54q98-62 196 0" fill="none" stroke="#fde047" stroke-width="6" stroke-linecap="round" stroke-dasharray="1 12"/><path d="M246 44l22 14-25 8z" fill="#fde047"/>`,

    clean: `${ground}${card(26, 66, 268, 56, `<path d="M39 66h33v56H39q-13 0-13-13V79q0-13 13-13zM248 66h33q13 0 13 13v30q0 13-13 13h-33z" fill="#fecaca"/>${txt(49, 101, "␣␣", 17, "#be123c")}${txt(271, 101, "␣␣", 17, "#be123c")}${txt(160, 105, "привіт", 33, "#0b1324", sans)}`)}
      <g stroke="#fff" stroke-width="5" fill="none"><circle cx="54" cy="160" r="9"/><circle cx="90" cy="160" r="9"/><path d="M59 152L88 46M85 152L56 46" stroke-linecap="round"/></g><g stroke="#fff" stroke-width="5" fill="none"><circle cx="230" cy="160" r="9"/><circle cx="266" cy="160" r="9"/><path d="M235 152l29-106M261 152L232 46" stroke-linecap="round"/></g>`,

    index: `${ground}<path d="M0 148h320" stroke="#0b1324" stroke-opacity=".45" stroke-width="6"/>${[["К", "#fde047"], ["І", "#fff"], ["Т", "#fff"]].map(([c, f], i) => { const x = 98 + i * 72; return `<circle cx="${x + 15}" cy="142" r="9" fill="#0b1324"/><circle cx="${x + 47}" cy="142" r="9" fill="#0b1324"/><path d="M${x - 12} 126h14" stroke="#0b1324" stroke-width="6"/><rect x="${x}" y="70" width="62" height="64" rx="10" fill="${f}"/>${txt(x + 31, 116, c, 40, "#0b1324", sans)}${txt(x + 31, 56, i, 26, "#fff")}`; }).join("")}
      <path d="M16 134V84q0-8 8-8h20V58h28q8 0 8 8v68z" fill="#fb923c"/><rect x="50" y="68" width="22" height="20" rx="4" fill="#bae6fd"/><path d="M20 76V54h14v22z" fill="#0b1324"/><circle cx="32" cy="142" r="10" fill="#0b1324"/><circle cx="66" cy="142" r="10" fill="#0b1324"/><circle cx="30" cy="38" r="9" fill="#fff" opacity=".8"/><circle cx="46" cy="24" r="6" fill="#fff" opacity=".6"/>`,

    truth: `${ground}<path d="M160 40v112M118 158h84" stroke="#fff" stroke-width="8" stroke-linecap="round"/><g transform="rotate(-9 160 48)"><path d="M58 48h204" stroke="#fff" stroke-width="7" stroke-linecap="round"/><path d="M58 48l-34 58h68zM262 48l-34 58h68z" fill="none" stroke="#fff" stroke-width="3"/><path d="M18 106h80q-6 26-40 26t-40-26zM222 106h80q-6 26-40 26t-40-26z" fill="#fde047"/>${txt(58, 100, "42", 25, "#fff")}${txt(262, 100, "\"\"", 25, "#fff")}</g><circle cx="160" cy="36" r="10" fill="#fde047"/>${txt(40, 170, "True", 17, "#fff")}${txt(284, 164, "False", 17, "#fff")}`,

    logic: `${ground}<path d="M20 70h62M20 122h62" stroke="#fde047" stroke-width="6" stroke-linecap="round"/><path d="M142 96h76" stroke="#fde047" stroke-width="6"/><path d="M82 48h32q48 0 48 48t-48 48H82z" fill="#0b1324" opacity=".22" transform="translate(4 7)"/><path d="M82 48h32q48 0 48 48t-48 48H82z" fill="#fff"/>${txt(117, 105, "and", 25)}<circle cx="20" cy="70" r="9" fill="#22c55e"/><circle cx="20" cy="122" r="9" fill="#22c55e"/>
      <circle cx="252" cy="82" r="56" fill="#fde047" opacity=".25"/><path d="M252 44a38 38 0 0 1 22 69q-5 4-5 12h-34q0-8-5-12a38 38 0 0 1 22-69z" fill="#fde047"/><path d="M237 131h30M240 141h24" stroke="#fff" stroke-width="6" stroke-linecap="round"/><path d="M242 98v-14l10 8 10-8v14" fill="none" stroke="#a16207" stroke-width="4" stroke-linejoin="round" stroke-linecap="round"/>`,

    forever: `${ground}<path d="M160 92c-22-34-42-46-68-46a46 46 0 0 0 0 92c26 0 46-12 68-46s42-46 68-46a46 46 0 0 1 44 34M272 106a46 46 0 0 1-44 32c-26 0-46-12-68-46" fill="none" stroke="#0b1324" stroke-opacity=".2" stroke-width="21" stroke-linecap="round" transform="translate(3 7)"/><path d="M160 92c-22-34-42-46-68-46a46 46 0 0 0 0 92c26 0 46-12 68-46s42-46 68-46a46 46 0 0 1 44 34M272 106a46 46 0 0 1-44 32c-26 0-46-12-68-46" fill="none" stroke="#fff" stroke-width="21" stroke-linecap="round" stroke-linejoin="round"/>
      ${bitAt(56, 56, .6, "happy")}<g transform="translate(228 92)"><path d="M-22-9l13-13H9l13 13V9L9 22H-9L-22 9z" fill="#dc2626"/>${txt(0, 6, "break", 11, "#fff")}</g>`,

    bag: `${ground}${shade(160, 168, 92)}${sword(118, 76, .92, -18)}<g transform="rotate(8 166 56)"><path d="M140 26h52v28q0 26-26 38-26-12-26-38z" fill="#38bdf8"/><path d="M166 26h26v28q0 26-26 38z" fill="#0284c7"/><path d="M166 34v44M148 50h36" stroke="#fff" stroke-width="5"/></g><g transform="rotate(12 214 64)"><path d="M206 30h16v18l12 24q4 14-10 14h-20q-14 0-10-14l12-24z" fill="#fff" opacity=".9"/><path d="M200 62h28l6 12q3 10-8 10h-24q-11 0-8-10z" fill="#f472b6"/><rect x="203" y="24" width="22" height="9" rx="4" fill="#8a5a24"/></g>
      <path d="M78 96h164v50q0 22-22 22H100q-22 0-22-22z" fill="#fb923c"/><path d="M70 86h180v20q0 8-8 8H78q-8 0-8-8z" fill="#fdba74"/><rect x="118" y="122" width="84" height="32" rx="9" fill="#fff"/>${txt(160, 145, "[ , , ]", 17)}`,

    walk: `${ground}<g transform="rotate(-3 160 92)">${card(92, 16, 152, 152, Array.from({ length: 16 }, (_, k) => { const x = 104 + (k % 4) * 33, y = 28 + Math.floor(k / 4) * 33; return `<rect x="${x}" y="${y}" width="28" height="28" rx="7" fill="${k < 6 ? "#0f766e" : k === 6 ? "#fde047" : "#dbe4f3"}"/>`; }).join(""))}</g>
      <path d="M250 42h34M284 42l-9-8M284 42l-9 8M66 60v60M66 120l-8-9M66 120l8-9" stroke="#fde047" stroke-width="6" stroke-linecap="round" fill="none"/>${txt(268, 74, "col", 19, "#fff")}${txt(34, 98, "row", 19, "#fff")}${bitAt(238, 92, .66, "think")}`
  });

  /** bare — без пагорба на тлі: для обкладинки сторінки, де тло вже є */
  const scene = (id, bare) => `<svg viewBox="0 0 320 180" preserveAspectRatio="xMidYMid slice" aria-hidden="true">${bare ? (S[id] || "").replace(ground, "") : S[id] || ground}</svg>`;

  /** Біт визирає з-за краю й тримає табличку з головним словом сторінки */
  function sign(text, mood = "idle") {
    const t = String(text).replace(/ /g, "\u00a0"), n = Math.max(2, [...t].length);
    const fs = Math.min(46, 176 / (n * .6)), w = Math.max(92, n * .6 * fs + 40), x = 226 - w;
    return `<svg viewBox="0 0 330 116" aria-hidden="true">
      <g transform="translate(200 2) scale(1.16)">${bitShape(mood)}</g>
      <g transform="rotate(-4 ${x + w / 2} 56)"><rect x="${x}" y="22" width="${w}" height="70" rx="15" fill="#0b1324" opacity=".25" transform="translate(4 7)"/><rect x="${x}" y="22" width="${w}" height="70" rx="15" fill="#fff"/><rect x="${x + 5}" y="27" width="${w - 10}" height="60" rx="11" fill="none" stroke="#dbe4f3" stroke-width="2.500"/>
        <text x="${x + w / 2}" y="${57 + fs * .35}" text-anchor="middle" font-size="${fs.toFixed(1)}" ${mono} fill="#0b1324">${t.replace(/&/g, "&amp;").replace(/</g, "&lt;")}</text></g>
      <rect x="${x + w - 11}" y="52" width="27" height="21" rx="10" fill="#fb923c"/>
    </svg>`;
  }

  /** Біт читає книжку (головна сторінка теорії) */
  const reader = () => `<svg viewBox="0 0 300 150" aria-hidden="true">
      <circle cx="150" cy="86" r="92" fill="#fff" opacity=".1"/>
      <g transform="translate(80 2) scale(1.17)">${bitShape("happy")}</g>
      <path d="M150 104q-44-26-104-16v62h208V88q-60-10-104 16z" fill="#0b1324" opacity=".25" transform="translate(4 5)"/>
      <path d="M150 104q-44-28-106-17v66h212V87q-62-11-106 17z" fill="#fb923c"/><path d="M150 106q-40-26-96-17v62h96zM150 106q40-26 96-17v62h-96z" fill="#fff"/><path d="M150 106v46" stroke="#cbd5e6" stroke-width="3"/>
      ${bar(66, 106, 58)}${bar(66, 122, 66)}${bar(66, 138, 44)}${bar(176, 106, 58)}${bar(168, 122, 66)}${bar(168, 138, 50)}
      <rect x="36" y="112" width="24" height="26" rx="11" fill="#fb923c"/><rect x="240" y="112" width="24" height="26" rx="11" fill="#fb923c"/>
      <g ${mono} font-size="21" fill="#fde047"><text x="18" y="46">&lt;/&gt;</text><text x="250" y="38">{ }</text><text x="262" y="74" fill="#fff" opacity=".75" font-size="17">if</text><text x="22" y="80" fill="#fff" opacity=".75" font-size="17">#</text></g>
    </svg>`;

  return { scene, bit, sign, reader };
})();
