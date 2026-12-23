window.App = window.App || {};

/**
 * mascot.js — помічник Біт: робот з екраном-обличчям, як у терміналі, і вишиванкою на грудях.
 * Настрій видно з обличчя на екрані та кольору лампочки на антені.
 *
 * Говорить лише важливе: пояснення помилок, нові рівні, закриті модулі,
 * зниклий інтернет. Дрібниці («Збережено») лишаються звичайними сповіщеннями.
 * Вимикається в Налаштуваннях; у кабінеті вчителя не показується.
 */
window.App.mascot = (function () {
  "use strict";

  let state = null;
  let save = () => {};
  let root = null;
  let bubble = null;
  let textEl = null;
  let hideTimer = null;
  let moodTimer = null;
  let lastText = "";

  const NAME = "Біт";

  const TIPS = [
    "Ctrl + Enter запускає програму — швидше, ніж мишкою.",
    "Помилка — це підказка від Python, а не вирок. Читай, у якому рядку.",
    "Застряг? Натисни 💡 Підказку — XP за це не забирають.",
    "Додаткові задачі можна пропустити, але за них дають більше XP 😉",
    "Назви змінних пиши латиницею: name, age, score.",
    "Ctrl + / закоментовує рядок — зручно, щоб щось тимчасово вимкнути."
  ];

  // Дрібниці, які не варто «озвучувати»
  const TRIVIAL = /Збережено|Очищено|Скасовано|Копійовано|Скопійовано/i;

  const SVG = `
    <svg viewBox="0 0 120 130" class="pk-svg" aria-hidden="true">
      <defs>
        <linearGradient id="bitShell" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stop-color="#ffffff"/>
          <stop offset="1" stop-color="#dbe3ee"/>
        </linearGradient>
        <radialGradient id="bitFlame" cx=".5" cy=".2" r=".8">
          <stop offset="0" stop-color="#fff7ed"/>
          <stop offset=".45" stop-color="#fb923c"/>
          <stop offset="1" stop-color="#fb923c" stop-opacity="0"/>
        </radialGradient>
        <linearGradient id="bitLogo" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stop-color="#38bdf8"/>
          <stop offset="1" stop-color="#818cf8"/>
        </linearGradient>
        <pattern id="bitVyshyv" width="8" height="8" patternUnits="userSpaceOnUse">
          <rect width="8" height="8" fill="#fff7f5"/>
          <path d="M4 1 L7 4 L4 7 L1 4 Z" fill="#dc2626"/>
          <path d="M4 2.8 L5.2 4 L4 5.2 L2.8 4 Z" fill="#111827"/>
        </pattern>
        <clipPath id="bitScreenClip"><rect x="29" y="31" width="62" height="42" rx="12"/></clipPath>
      </defs>

      <ellipse class="bit-shadow" cx="60" cy="127" rx="26" ry="3"/>
      <ellipse class="bit-flame" cx="60" cy="117" rx="6" ry="7.5" fill="url(#bitFlame)"/>

      <g class="bit-float">
        <!-- антена -->
        <path d="M60 22 V12" stroke="#94a3b8" stroke-width="3" stroke-linecap="round"/>
        <circle class="bit-bulb-glow" cx="60" cy="9" r="8"/>
        <circle class="bit-bulb" cx="60" cy="9" r="5"/>
        <circle cx="58.3" cy="7.3" r="1.6" fill="#fff" opacity=".8"/>

        <!-- руки -->
        <g class="bit-arm-l"><rect x="15" y="84" width="10" height="22" rx="5" fill="#cbd5e1"/></g>
        <g class="bit-arm-r"><rect x="95" y="84" width="10" height="22" rx="5" fill="#cbd5e1"/></g>

        <!-- тіло з вишиванкою і значком -->
        <rect x="27" y="80" width="66" height="34" rx="15" fill="url(#bitShell)"/>
        <rect x="27" y="87" width="66" height="8" fill="url(#bitVyshyv)"/>
        <path d="M27 87 h66 M27 95 h66" stroke="#dc2626" stroke-width=".8"/>
        <path d="M60 98 l7 2.5 v5 q0 4 -7 6.5 q-7 -2.5 -7 -6.5 v-5 z" fill="url(#bitLogo)"/>
        <text x="60" y="108.6" text-anchor="middle" font-family="Plus Jakarta Sans, system-ui, sans-serif" font-weight="900" font-size="8" fill="#fff">S</text>

        <!-- шия -->
        <rect x="51" y="76" width="18" height="6" rx="2" fill="#cbd5e1"/>

        <!-- голова -->
        <rect x="16" y="45" width="7" height="18" rx="3.5" fill="#fb923c"/>
        <rect x="97" y="45" width="7" height="18" rx="3.5" fill="#fb923c"/>
        <rect x="20" y="22" width="80" height="58" rx="20" fill="url(#bitShell)"/>
        <rect x="29" y="31" width="62" height="42" rx="12" fill="#0b1324"/>
        <g clip-path="url(#bitScreenClip)">
          <path class="bit-scan" d="M29 35 h62 M29 41 h62 M29 47 h62 M29 53 h62 M29 59 h62 M29 65 h62 M29 71 h62" stroke="#5eead4" stroke-width=".6" opacity=".07"/>
        </g>

        <!-- обличчя на екрані: кожен настрій — своя група -->
        <g class="bit-face f-idle">
          <rect x="41" y="44" width="7" height="10" rx="3.5"/>
          <rect x="72" y="44" width="7" height="10" rx="3.5"/>
          <rect class="bit-cursor" x="55" y="61" width="10" height="3" rx="1.5"/>
        </g>
        <g class="bit-face f-happy">
          <path d="M39 52 q5.5 -8 11 0 M70 52 q5.5 -8 11 0" class="bit-stroke"/>
          <path d="M50 59 q10 9 20 0" class="bit-stroke"/>
        </g>
        <g class="bit-face f-worried">
          <path d="M39 47.5 l9 -3.5 M81 47.5 l-9 -3.5" class="bit-stroke thin"/>
          <rect x="41" y="49" width="7" height="7" rx="3.5"/>
          <rect x="72" y="49" width="7" height="7" rx="3.5"/>
          <path d="M50 65 q2.5 -3 5 0 q2.5 3 5 0 q2.5 -3 5 0 q2.5 3 5 0" class="bit-stroke thin"/>
        </g>
        <g class="bit-face f-think">
          <rect x="43" y="42" width="7" height="8" rx="3.5"/>
          <rect x="74" y="42" width="7" height="8" rx="3.5"/>
          <text x="47" y="66" font-family="Fira Code, ui-monospace, monospace" font-weight="700" font-size="10">&gt;&gt;&gt;</text>
          <rect class="bit-cursor" x="71" y="59" width="5" height="8" rx="1"/>
        </g>
        <g class="bit-face f-celebrate">
          <path d="M44.5 41 l2 4.4 4.8 .5 -3.6 3.2 1 4.7 -4.2 -2.4 -4.2 2.4 1 -4.7 -3.6 -3.2 4.8 -.5 z"/>
          <path d="M75.5 41 l2 4.4 4.8 .5 -3.6 3.2 1 4.7 -4.2 -2.4 -4.2 2.4 1 -4.7 -3.6 -3.2 4.8 -.5 z"/>
          <path d="M49 58 q11 12 22 0 z"/>
        </g>

        <!-- рум'янець -->
        <circle cx="36" cy="63" r="3" fill="#f472b6" opacity=".35"/>
        <circle cx="84" cy="63" r="3" fill="#f472b6" opacity=".35"/>
      </g>

      <g class="pk-dots">
        <circle cx="98" cy="22" r="2.6"/><circle cx="105" cy="14" r="3.2"/><circle cx="113" cy="6" r="3.9"/>
      </g>
    </svg>
  `;

  function ensureStyles() {
    if (document.getElementById("mascotStyles")) return;
    const st = document.createElement("style");
    st.id = "mascotStyles";
    st.textContent = `
      .pk { position: fixed; right: 16px; bottom: 14px; z-index: 90;
            display: flex; align-items: flex-end; gap: 6px; pointer-events: none;
            --bit-face: #5eead4; --bit-bulb: #fb923c; }
      .pk[hidden] { display: none; }
      .pk-avatar { width: 80px; height: 86px; cursor: pointer; pointer-events: auto;
                   background: none; border: 0; padding: 0; position: relative; }
      .pk-svg { width: 100%; height: 100%; overflow: visible; }

      .bit-shadow { fill: rgba(0,0,0,.28); animation: bitShadow 3s ease-in-out infinite; transform-origin: 60px 127px; }
      .bit-float { animation: bitFloat 3s ease-in-out infinite; }
      .bit-flame { transform-origin: 60px 108px; animation: bitFlame .18s steps(2) infinite alternate; }

      .bit-bulb { fill: var(--bit-bulb); transition: fill .3s; }
      .bit-bulb-glow { fill: var(--bit-bulb); opacity: .28; transition: fill .3s; animation: bitGlow 1.6s ease-in-out infinite; }

      .bit-face { display: none; fill: var(--bit-face); }
      .bit-face text { fill: var(--bit-face); }
      .bit-stroke { fill: none; stroke: var(--bit-face); stroke-width: 3.6; stroke-linecap: round; stroke-linejoin: round; }
      .bit-stroke.thin { stroke-width: 2.6; }
      .bit-cursor { animation: bitCursor 1s steps(1) infinite; }
      .f-idle rect:not(.bit-cursor) { transform-origin: center; transform-box: fill-box; animation: bitBlink 4.4s infinite; }

      .pk-dots circle { fill: rgba(148,163,184,.85); }
      .pk-dots { opacity: 0; transition: opacity .2s; }

      .pk.mood-idle .f-idle, .pk.mood-happy .f-happy, .pk.mood-worried .f-worried,
      .pk.mood-think .f-think, .pk.mood-celebrate .f-celebrate { display: inline; }

      .pk.mood-happy     { --bit-bulb: #4ade80; }
      .pk.mood-celebrate { --bit-bulb: #facc15; --bit-face: #fde68a; }
      .pk.mood-worried   { --bit-bulb: #f87171; --bit-face: #fca5a5; }
      .pk.mood-think     { --bit-bulb: #60a5fa; --bit-face: #93c5fd; }
      .pk.mood-think .pk-dots { opacity: 1; }

      .bit-arm-r { transform-origin: 100px 86px; transition: transform .3s; }
      .bit-arm-l { transform-origin: 20px 86px; transition: transform .3s; }
      .pk.mood-happy .bit-arm-r { animation: bitWave .5s ease-in-out 4; }
      .pk.mood-celebrate .bit-arm-r { transform: rotate(-150deg); }
      .pk.mood-celebrate .bit-arm-l { transform: rotate(150deg); }
      .pk.mood-celebrate .bit-float { animation: bitHop .6s ease-out 2, bitFloat 3s ease-in-out 1.2s infinite; }
      .pk.mood-worried .bit-float { animation: pkShake .45s ease-in-out 2, bitFloat 3s ease-in-out .9s infinite; }

      .pk-bubble { pointer-events: auto; position: relative; max-width: min(300px, calc(100vw - 120px));
        margin-bottom: 56px; padding: 11px 30px 11px 13px; border-radius: 16px 16px 4px 16px;
        background: var(--bg2, #111827); color: var(--text, #e5e7eb);
        border: 1px solid rgba(94,234,212,.4); box-shadow: 0 12px 30px rgba(0,0,0,.35);
        font-size: 13.5px; line-height: 1.45; font-weight: 600;
        opacity: 0; transform: translateY(8px) scale(.96); transform-origin: bottom right;
        transition: opacity .18s, transform .18s; }
      .pk-bubble.show { opacity: 1; transform: none; }
      .pk-bubble[hidden] { display: none; }
      .pk-name { display: block; font-size: 11px; font-weight: 900; letter-spacing: .06em;
                 text-transform: uppercase; color: #fb923c; margin-bottom: 3px;
                 font-family: "Fira Code", ui-monospace, monospace; }
      .pk-name::before { content: ">_ "; color: #5eead4; }
      .pk-close { position: absolute; top: 6px; right: 7px; width: 20px; height: 20px; border: 0;
                  border-radius: 6px; background: transparent; color: var(--text-dim, #94a3b8);
                  cursor: pointer; font-size: 15px; line-height: 1; }
      .pk-close:hover { background: rgba(255,255,255,.08); }

      body.teacher-mode .pk { display: none; }
      /* місце під Біта — в кінці вмісту, а не порожня смуга внизу екрана */
      #view-home, #view-modules, #view-leaderboard { padding-bottom: 110px; }

      @media (max-width: 720px) {
        .pk { right: 8px; bottom: 8px; }
        .pk-avatar { width: 60px; height: 65px; }
        .pk-bubble { margin-bottom: 42px; font-size: 13px; }
      }

      @keyframes bitFloat { 0%,100% { transform: translateY(0); } 50% { transform: translateY(-4px); } }
      @keyframes bitShadow { 0%,100% { transform: scaleX(1); opacity: 1; } 50% { transform: scaleX(.85); opacity: .7; } }
      @keyframes bitFlame { from { transform: scaleY(.85); opacity: .85; } to { transform: scaleY(1.1); opacity: 1; } }
      @keyframes bitGlow { 0%,100% { opacity: .2; } 50% { opacity: .45; } }
      @keyframes bitCursor { 0%,50% { opacity: 1; } 50.01%,100% { opacity: 0; } }
      @keyframes bitBlink { 0%, 93%, 100% { transform: scaleY(1); } 96% { transform: scaleY(.15); } }
      @keyframes bitWave { 0%,100% { transform: rotate(0); } 50% { transform: rotate(-35deg); } }
      @keyframes bitHop { 0% { transform: translateY(0); } 45% { transform: translateY(-16px); } 100% { transform: translateY(0); } }
      @keyframes pkShake { 0%,100% { transform: translateX(0); } 25% { transform: translateX(-4px); } 75% { transform: translateX(4px); } }

      @media (prefers-reduced-motion: reduce) {
        .bit-float, .bit-flame, .bit-shadow, .bit-bulb-glow, .bit-cursor, .f-idle rect, .bit-arm-r { animation: none !important; }
      }
    `;
    document.head.appendChild(st);
  }

  function build() {
    if (root) return;
    ensureStyles();

    root = document.createElement("div");
    root.className = "pk mood-idle";
    root.innerHTML = `
      <div class="pk-bubble" role="status" aria-live="polite" hidden>
        <span class="pk-name">${NAME}</span>
        <span class="pk-text"></span>
        <button type="button" class="pk-close" aria-label="Закрити">×</button>
      </div>
      <button type="button" class="pk-avatar" aria-label="Помічник ${NAME}" title="${NAME} — твій помічник">${SVG}</button>
    `;
    document.body.appendChild(root);

    bubble = root.querySelector(".pk-bubble");
    textEl = root.querySelector(".pk-text");

    root.querySelector(".pk-close").onclick = hide;
    root.querySelector(".pk-avatar").onclick = () => {
      if (bubble.classList.contains("show")) return hide();
      const tip = TIPS[Math.floor(Math.random() * TIPS.length)];
      say(lastText && Math.random() < 0.4 ? lastText : tip, { mood: "think", force: true });
    };

    refresh();
  }

  function enabled() {
    return !!state?.user && state?.settings?.mascot !== false;
  }

  /** Показати / сховати залежно від налаштувань */
  function refresh() {
    if (!root) return;
    root.hidden = !enabled();
    if (root.hidden) hide();
  }

  function setMood(mood) {
    if (!root) return;
    root.className = `pk mood-${mood || "idle"}`;
    clearTimeout(moodTimer);
    if (mood && mood !== "idle") {
      moodTimer = setTimeout(() => { root.className = "pk mood-idle"; }, 4500);
    }
  }

  function hide() {
    if (!bubble) return;
    clearTimeout(hideTimer);
    bubble.classList.remove("show");
    setTimeout(() => { if (!bubble.classList.contains("show")) bubble.hidden = true; }, 200);
  }

  /**
   * @param {string} text
   * @param {{mood?:string, duration?:number, force?:boolean}} [opts]
   * @returns {boolean} true — повідомлення показав Біт
   */
  function say(text, opts = {}) {
    if (!root || !enabled() || document.body.classList.contains("teacher-mode")) return false;

    const clean = String(text ?? "").trim();
    if (!clean) return false;

    lastText = clean;
    textEl.textContent = clean;
    bubble.hidden = false;
    requestAnimationFrame(() => bubble.classList.add("show"));
    setMood(opts.mood || "idle");

    clearTimeout(hideTimer);
    const ms = opts.duration || Math.min(12000, 3500 + clean.length * 45);
    hideTimer = setTimeout(hide, ms);
    return true;
  }

  /** Настрій за емодзі на початку повідомлення */
  function moodOf(msg) {
    if (/^(❌|⛔|📴|⚠️)/u.test(msg)) return "worried";
    if (/^(🔒|📌|🧩|🎚️|👀)/u.test(msg)) return "think";
    if (/^(🎓|🏆|🏅)/u.test(msg)) return "celebrate";
    if (/^(🎉|✅|🌐|🎯|⭐)/u.test(msg)) return "happy";
    return "idle";
  }

  /**
   * Перехоплює звичайні сповіщення порталу.
   * @returns {boolean} true — Біт озвучив, звичайний toast не потрібен
   */
  function handleToast(msg) {
    const text = String(msg ?? "");
    if (TRIVIAL.test(text)) return false;
    return say(text, { mood: moodOf(text) });
  }

  /** Привітання раз на день */
  function greet() {
    if (!enabled()) return;
    const today = new Date().toISOString().slice(0, 10);
    try {
      if (localStorage.getItem("mascot_greeted") === today) return;
      localStorage.setItem("mascot_greeted", today);
    } catch {}

    const name = String(state.user?.name || "").split(" ")[0];
    const streak = Number(state.user?.streak || 1);
    const days = (n) => (n % 10 === 1 && n % 100 !== 11) ? "день"
      : ([2, 3, 4].includes(n % 10) && ![12, 13, 14].includes(n % 100)) ? "дні" : "днів";

    const line = streak > 1
      ? `Ти кодиш уже ${streak} ${days(streak)} поспіль 🔥 Продовжимо?`
      : "Я Біт, робот-помічник, і я допомагатиму тобі з програмуванням. Почнемо?";

    setTimeout(() => say(`Привіт${name ? ", " + name : ""}! ${line}`, { mood: "happy" }), 700);

    // Один раз підказуємо, що портал можна встановити як програму
    setTimeout(() => {
      const status = window.App.pwa?.installStatus?.();
      if (status !== "ready" && status !== "ios") return;
      try {
        if (localStorage.getItem("mascot_install_tip")) return;
        localStorage.setItem("mascot_install_tip", "1");
      } catch { return; }
      say("Порада: мене можна встановити як програму — ярлик на робочому столі й робота без інтернету. Шукай у ⚙️ Налаштуваннях.", { mood: "think" });
    }, 9000);
  }

  function init(deps) {
    state = deps.state;
    save = deps.save || save;
    build();
  }

  function setEnabled(on) {
    if (!state) return;
    state.settings.mascot = !!on;
    save();
    refresh();
    if (on) say("Я знову з тобою! 👋", { mood: "happy" });
  }

  /** Лише міміка, без слів: коли все й так написано на екрані */
  function react(mood) {
    hide();
    setMood(mood);
  }

  return { init, say, react, hide, handleToast, greet, refresh, setEnabled, enabled, NAME };
})();
