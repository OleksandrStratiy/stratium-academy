window.App = window.App || {};

/**
 * mascot.js — помічник Байт: мультяшний учитель в окулярах і картатому піджаку.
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

  const NAME = "Байт";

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
        <linearGradient id="pkJacket" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stop-color="#7d9fcf"/>
          <stop offset="1" stop-color="#4f6f9f"/>
        </linearGradient>
        <pattern id="pkPlaid" width="9" height="9" patternUnits="userSpaceOnUse">
          <path d="M0 4.5 H9 M4.5 0 V9" stroke="#e8f0fb" stroke-width=".7" opacity=".55"/>
          <path d="M0 1 H9" stroke="#d98b8b" stroke-width=".5" opacity=".45"/>
        </pattern>
        <radialGradient id="pkSkin" cx=".45" cy=".4" r=".7">
          <stop offset="0" stop-color="#ffdcc4"/>
          <stop offset="1" stop-color="#efbd9b"/>
        </radialGradient>
        <clipPath id="pkJacketClip">
          <path d="M12 130 C12 108 27 99 44 95 L60 113 L76 95 C93 99 108 108 108 130 Z"/>
        </clipPath>
      </defs>

      <ellipse class="pk-shadow" cx="60" cy="127" rx="40" ry="3.5"/>

      <g class="pk-body">
        <rect x="52" y="80" width="16" height="18" rx="6" fill="#e8b493"/>
        <path d="M44 95 L60 113 L76 95 L71 90 Q60 96 49 90 Z" fill="#14161c"/>
        <path d="M49 90 Q60 96 71 90 L70 87 Q60 92 50 87 Z" fill="#1f232c"/>
        <g clip-path="url(#pkJacketClip)">
          <path d="M12 130 C12 108 27 99 44 95 L60 113 L76 95 C93 99 108 108 108 130 Z" fill="url(#pkJacket)"/>
          <rect x="0" y="90" width="120" height="40" fill="url(#pkPlaid)"/>
        </g>
        <path d="M44 95 L53 116 L48 118 L41 99 Z" fill="#6a8cbf" stroke="#3f5c88" stroke-width=".8"/>
        <path d="M76 95 L67 116 L72 118 L79 99 Z" fill="#6a8cbf" stroke="#3f5c88" stroke-width=".8"/>
        <path d="M60 113 L60 130" stroke="#14161c" stroke-width="7"/>
        <circle cx="60" cy="119" r="1.1" fill="#3a3f4a"/><circle cx="60" cy="126" r="1.1" fill="#3a3f4a"/>
        <path d="M82 110 l7 -2 l-1.5 5 z" fill="#d6334a"/>
        <path d="M81 111 h10" stroke="#3f5c88" stroke-width="1" stroke-linecap="round"/>
      </g>

      <g class="pk-head">
        <ellipse cx="33.5" cy="56" rx="4.5" ry="6.5" fill="#efbd9b"/>
        <ellipse cx="86.5" cy="56" rx="4.5" ry="6.5" fill="#efbd9b"/>
        <ellipse cx="60" cy="54" rx="26.5" ry="29" fill="url(#pkSkin)"/>
        <path d="M34 50 C32 30 43 21 60 21 C77 21 88 30 86 50 C84 43 82 39 79 37 C72 33 66 34 60 34 C52 34 46 33 41 37 C38 39 35.5 44 34 50 Z" fill="#4a3528"/>
        <path d="M44 33 q4 -6 10 -7 M55 30 q5 -6 11 -5 M66 31 q5 -4 10 -2" stroke="#3a281e" stroke-width="1.4" fill="none" stroke-linecap="round" opacity=".7"/>

        <g class="pk-brows">
          <path d="M41 43 q6 -2.5 12 -0.5"/>
          <path d="M67 42.5 q6 -2 12 0.5"/>
        </g>

        <g class="pk-eyes">
          <ellipse cx="47.5" cy="52" rx="2.7" ry="3.1" fill="#2a1f1b"/>
          <ellipse cx="72.5" cy="52" rx="2.7" ry="3.1" fill="#2a1f1b"/>
          <circle cx="48.5" cy="50.8" r=".9" fill="#fff"/>
          <circle cx="73.5" cy="50.8" r=".9" fill="#fff"/>
        </g>

        <g class="pk-glasses" fill="rgba(200,225,255,.18)" stroke="#2b211d" stroke-width="2.6">
          <rect x="37.5" y="45.5" width="20" height="13" rx="3"/>
          <rect x="62.5" y="45.5" width="20" height="13" rx="3"/>
          <path d="M57.5 50 q2.5 -1.6 5 0" fill="none"/>
          <path d="M37.5 49 L30.5 48" fill="none"/>
          <path d="M82.5 49 L89.5 48" fill="none"/>
        </g>

        <path d="M60 56 q-2 6 1 7" stroke="#d99d7c" stroke-width="1.6" fill="none" stroke-linecap="round"/>
        <circle cx="42" cy="64" r="3.6" fill="#f29a92" opacity=".3"/>
        <circle cx="78" cy="64" r="3.6" fill="#f29a92" opacity=".3"/>

        <path class="pk-mouth pk-m-idle" d="M53 69 q7 4.5 14 0"/>
        <path class="pk-mouth pk-m-happy" d="M51.5 67.5 q8.5 10 17 0 z"/>
        <path class="pk-mouth pk-m-worried" d="M53 71 q3.5 -2.5 7 0 q3.5 2.5 7 0"/>
        <ellipse class="pk-mouth pk-m-think" cx="63" cy="70" rx="2.6" ry="2.1"/>
      </g>

      <g class="pk-wave">
        <path d="M99 128 L103 100" stroke="#5f80b2" stroke-width="10" stroke-linecap="round"/>
        <circle cx="103.5" cy="95" r="6" fill="#efbd9b"/>
        <path d="M100 90 v-5 M103.5 89 v-6 M107 90 v-5" stroke="#efbd9b" stroke-width="3" stroke-linecap="round"/>
      </g>
      <g class="pk-chin">
        <path d="M72 131 Q73 108 67 92" stroke="#5f80b2" stroke-width="9" stroke-linecap="round" fill="none"/>
        <path d="M72 131 Q73 108 67 92" stroke="url(#pkPlaid)" stroke-width="9" stroke-linecap="round" fill="none"/>
        <ellipse cx="65.5" cy="85.5" rx="6.5" ry="5.5" fill="#efbd9b"/>
        <path d="M60.5 84 q4 -2.5 9 -1" stroke="#d99d7c" stroke-width="1.2" fill="none" stroke-linecap="round"/>
      </g>

      <g class="pk-dots">
        <circle cx="94" cy="24" r="2.6"/><circle cx="101" cy="16" r="3.2"/><circle cx="109" cy="8" r="3.9"/>
      </g>
      <path class="pk-sweat" d="M86 36 q4 7 0 9 q-4 -2 0 -9 z"/>
    </svg>
  `;

  function ensureStyles() {
    if (document.getElementById("mascotStyles")) return;
    const st = document.createElement("style");
    st.id = "mascotStyles";
    st.textContent = `
      .pk { position: fixed; right: 16px; bottom: 14px; z-index: 90;
            display: flex; align-items: flex-end; gap: 6px; pointer-events: none; }
      .pk[hidden] { display: none; }
      .pk-avatar { width: 78px; height: 78px; cursor: pointer; pointer-events: auto;
                   background: none; border: 0; padding: 0; position: relative; }
      .pk-svg { width: 100%; height: 100%; overflow: visible; animation: pkIdle 3.2s ease-in-out infinite; }
      .pk-shadow { fill: rgba(0,0,0,.25); }
      .pk-brows path { fill: none; stroke: #3a281e; stroke-width: 2.4; stroke-linecap: round; transition: transform .2s; }
      .pk-eyes { transform-origin: 60px 52px; animation: pkBlink 4.6s infinite; transition: transform .25s; }
      .pk-mouth { fill: none; stroke: #5a2e24; stroke-width: 2.6; stroke-linecap: round; stroke-linejoin: round; display: none; }
      .pk-m-happy { fill: #7a2e2a; }
      .pk-m-think { fill: #5a2e24; stroke: none; }
      .pk-wave, .pk-chin { display: none; }
      .pk-dots circle { fill: rgba(148,163,184,.85); }
      .pk-dots, .pk-sweat { opacity: 0; transition: opacity .2s; }
      .pk-sweat { fill: #7dd3fc; }

      .pk.mood-idle .pk-m-idle, .pk.mood-happy .pk-m-happy, .pk.mood-celebrate .pk-m-happy,
      .pk.mood-worried .pk-m-worried, .pk.mood-think .pk-m-think { display: inline; }
      .pk.mood-worried .pk-brows path:first-child { transform: rotate(-12deg); transform-origin: 53px 43px; }
      .pk.mood-worried .pk-brows path:last-child { transform: rotate(12deg); transform-origin: 67px 43px; }
      .pk.mood-worried .pk-sweat { opacity: 1; }
      .pk.mood-worried .pk-svg { animation: pkShake .5s ease-in-out 2, pkIdle 3.2s ease-in-out 1s infinite; }
      .pk.mood-think .pk-eyes { transform: translate(1.5px, -2px); }
      .pk.mood-think .pk-chin { display: inline; }
      .pk.mood-happy .pk-wave, .pk.mood-celebrate .pk-wave { display: inline; }
      .pk-wave { transform-origin: 101px 126px; animation: pkWave .6s ease-in-out 3; }
      .pk.mood-happy .pk-brows, .pk.mood-celebrate .pk-brows { transform: translateY(-2px); }
      .pk.mood-think .pk-dots { opacity: 1; }
      .pk.mood-think .pk-head { transform: rotate(-4deg); transform-origin: 60px 80px; transition: transform .3s; }
      .pk.mood-happy .pk-svg { animation: pkHop .55s ease-out 2, pkIdle 3.2s ease-in-out 1.1s infinite; }
      .pk.mood-celebrate .pk-svg { animation: pkSpin .9s ease-out 1, pkIdle 3.2s ease-in-out .9s infinite; }

      .pk-bubble { pointer-events: auto; position: relative; max-width: min(300px, calc(100vw - 120px));
        margin-bottom: 52px; padding: 11px 30px 11px 13px; border-radius: 16px 16px 4px 16px;
        background: var(--bg2, #111827); color: var(--text, #e5e7eb);
        border: 1px solid rgba(125,159,207,.55); box-shadow: 0 12px 30px rgba(0,0,0,.35);
        font-size: 13.5px; line-height: 1.45; font-weight: 600;
        opacity: 0; transform: translateY(8px) scale(.96); transform-origin: bottom right;
        transition: opacity .18s, transform .18s; }
      .pk-bubble.show { opacity: 1; transform: none; }
      .pk-bubble[hidden] { display: none; }
      .pk-name { display: block; font-size: 11px; font-weight: 900; letter-spacing: .06em;
                 text-transform: uppercase; color: #7dd3fc; margin-bottom: 3px; }
      .pk-close { position: absolute; top: 6px; right: 7px; width: 20px; height: 20px; border: 0;
                  border-radius: 6px; background: transparent; color: var(--text-dim, #94a3b8);
                  cursor: pointer; font-size: 15px; line-height: 1; }
      .pk-close:hover { background: rgba(255,255,255,.08); }

      body.teacher-mode .pk { display: none; }
      .main-content { padding-bottom: 96px; }

      @media (max-width: 720px) {
        .pk { right: 8px; bottom: 8px; }
        .pk-avatar { width: 58px; height: 58px; }
        .pk-bubble { margin-bottom: 40px; font-size: 13px; }
      }

      @keyframes pkIdle { 0%,100% { transform: translateY(0); } 50% { transform: translateY(-3px); } }
      @keyframes pkBlink { 0%, 92%, 100% { transform: scaleY(1); } 95% { transform: scaleY(.1); } }
      @keyframes pkWave { 0%,100% { transform: rotate(0); } 50% { transform: rotate(14deg); } }
      @keyframes pkHop { 0% { transform: translateY(0); } 40% { transform: translateY(-14px) rotate(-4deg); } 100% { transform: translateY(0); } }
      @keyframes pkShake { 0%,100% { transform: translateX(0); } 25% { transform: translateX(-4px); } 75% { transform: translateX(4px); } }
      @keyframes pkSpin { 0% { transform: translateY(0) rotate(0); } 50% { transform: translateY(-18px) rotate(180deg); } 100% { transform: translateY(0) rotate(360deg); } }

      @media (prefers-reduced-motion: reduce) {
        .pk-svg, .pk-eyes, .pk-wave { animation: none !important; }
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
   * @returns {boolean} true — повідомлення показав Байт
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
   * @returns {boolean} true — Байт озвучив, звичайний toast не потрібен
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
      : "Я Байт, і я допомагатиму тобі з Python. Почнемо?";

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

  return { init, say, handleToast, greet, refresh, setEnabled, enabled, NAME };
})();
