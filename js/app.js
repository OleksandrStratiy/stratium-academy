/* ===========================
   Python Academy LMS (Vanilla SPA) — Refactor 2026
   Fixes / Upgrades:
   - Robust stdout normalization (dash/apostrophe/quotes/NBSP/newlines)
   - Honest code checks (strip strings/comments)
   - Terminal report: Output + Tests + hints + whitespace visualization
   - Spoiled (no XP) only when user clicks "Show solution"
   - Attempts logic: after 10 fails -> solution becomes available (not auto-spoiled)
   - MiniPy: safer expression parsing + consistent stdout
=========================== */

(function () {
  "use strict";

    // ===========================
  // Supabase (Auth + Cloud Save)
  // ===========================
  // ВАЖЛИВО: тут має бути твій SUPABASE_URL і твій sb_publishable ключ
  const SUPABASE_URL = "https://jxupcqlidaozazbwxpxp.supabase.co";
  const SUPABASE_ANON_KEY = "sb_publishable_joFcOKBLVWXy3SVSkTHuXg_ZpezeivF";

  const supa = (window.supabase && SUPABASE_URL.includes("supabase.co"))
    ? window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: true
  }
})
    : null;

  async function signInWithGoogle() {
    if (!supa) throw new Error("Supabase client not configured");
    const redirectTo = window.location.origin + window.location.pathname;

    const { error } = await supa.auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo },
    });

    if (error) throw error;
  }

  async function getSessionUser() {
    if (!supa) return null;
    const { data: { session } } = await supa.auth.getSession();
    return session?.user || null;
  }

  async function cloudLoadState(userId) {
    // Спочатку пробуємо завантажити з profiles
    let res = await supa
      .from("profiles")
      .select("progress")
      .eq("id", userId)
      .maybeSingle();
    if (res.data?.progress) return res.data.progress;

    // Якщо немає в profiles, пробуємо зі старої таблиці progress
    res = await supa
      .from("progress")
      .select("state")
      .eq("user_id", userId)
      .maybeSingle();
    if (res.data?.state) {
      // Міграція: зберігаємо в profiles
      await supa.from("profiles").upsert({ id: userId, progress: res.data.state, updated_at: new Date().toISOString() });
      return res.data.state;
    }

    return null;
  }
  async function loadClassAccessForStudent(userId) {
  if (!supa || !userId) return;

  const { data: profile, error: profileError } = await supa
    .from("profiles")
    .select("class_code")
    .eq("id", userId)
    .maybeSingle();

  if (profileError) {
    console.error(profileError);
    return;
  }

  const classCode = profile?.class_code || null;
  state.user.class_code = classCode;

  if (!classCode) {
    state.user.classModuleAccess = {};
    state.user.classTaskAccess = {};
    state.user.classCoreOverride = {};
    state.user.focusModule = null;
    applyClassStartLevel(1);
    save();
    return;
  }

  const { data: classRow, error: classError } = await supa
    .from("classes")
    .select("module_access, task_access, core_override, focus_module")
    .eq("code", classCode)
    .maybeSingle();

  if (classError) {
    console.error(classError);
    return;
  }

  state.user.classModuleAccess = classRow?.module_access || {};
  state.user.classTaskAccess = classRow?.task_access || {};
  state.user.classCoreOverride = classRow?.core_override || {};
  state.user.focusModule = classRow?.focus_module || null;
  applyClassStartLevel(classRow?.core_override?.[window.App.levels.CLASS_KEY]);
  save();
}

  /**
   * Готує стан до відправки в хмару.
   *
   * Логи помилок і зайві чернетки потрібні лише на пристрої учня —
   * возити їх туди-сюди немає сенсу. На активному учневі це найбільша
   * частина JSON, і саме вона з'їдала трафік Supabase.
   */
  function trimStateForCloud(fullState) {
    const copy = structuredClone(fullState || {});
    if (!copy.user) return copy;

    // логи помилок лишаються тільки локально
    delete copy.user.errorLogs;

    // чернетки: тримаємо 30 найсвіжіших, решта живе на пристрої
    const drafts = copy.user.drafts || {};
    const keys = Object.keys(drafts);

    if (keys.length > 30) {
      const kept = {};
      keys.slice(-30).forEach((k) => { kept[k] = drafts[k]; });
      copy.user.drafts = kept;
    }

    // тимчасовий інтерфейсний стан у хмарі не потрібен
    delete copy.ui;
    delete copy.teacherUI;
    delete copy.teacherAssignmentsUI;
    delete copy.teacherIssueUI;

    return copy;
  }

  async function cloudSaveState(userId, fullState) {
    const payload = trimStateForCloud(fullState);

    const { error } = await supa
      .from("profiles")
      .upsert({ id: userId, progress: payload, updated_at: new Date().toISOString() });

    if (error) throw error;
  }

function calculateAssignedAutoPoints({ attemptsFailed = 0, dueAt = null }) {
  const start = 12;
  const failed = Math.max(0, Number(attemptsFailed || 0));
  const attemptPenalty = Math.floor(failed / 2);

  let latePenalty = 0;
  if (dueAt) {
    const dueTs = new Date(dueAt).getTime();
    if (!Number.isNaN(dueTs) && Date.now() > dueTs) {
      latePenalty = 2;
    }
  }

  const total = Math.max(1, start - attemptPenalty - latePenalty);

  return {
    start,
    failed,
    attemptPenalty,
    latePenalty,
    total,
    isLate: latePenalty > 0
  };
}

async function upsertAutoAssignmentCompletion(
  assignmentId,
  courseId,
  moduleId,
  taskId,
  taskTitle = "",
  points = null,
  submissionText = ""
) {
  if (!supa || !assignmentId || state?.user?.role !== "student") return false;

  const { data: { user }, error: authError } = await supa.auth.getUser();
  if (authError || !user?.id) return false;

  const key = uid(courseId, moduleId, taskId);
  const isDoneNow = !!completionState(key);
  if (!isDoneNow) return false;

  // Бали рахує сервер. Клієнт лише повідомляє, що задача виконана,
  // і скільки було невдалих спроб — сам бал підробити неможливо.
  const { data, error } = await supa.rpc("submit_auto_assignment", {
    p_assignment_id: assignmentId,
    p_task_id: String(taskId),
    p_attempts: getAttempts(key),
    p_summary: submissionText || `Авто-завдання виконано: ${taskTitle || taskId}.`
  });

  if (error) throw error;
  return data || true;
}

async function finalizeActiveAutoAssignment(courseId, moduleId, taskId, taskTitle = "") {
  const active = state.activeAutoAssignment || null;
  if (!active) return null;

  if (
    String(active.courseId) !== String(courseId) ||
    String(active.moduleId) !== String(moduleId)
  ) {
    return null;
  }

  const key = uid(courseId, moduleId, taskId);
  const score = calculateAssignedAutoPoints({
    attemptsFailed: getAttempts(key),
    dueAt: active.dueAt || null
  });

  const summary =
    `Авто-завдання виконано: ${taskTitle || taskId}. ` +
    `Бал: ${score.total}/12. ` +
    `Невдалих спроб: ${score.failed}. ` +
    `${score.isLate ? "Прострочено." : "Вчасно."}`;

  const saved = await upsertAutoAssignmentCompletion(
    active.assignmentId,
    courseId,
    moduleId,
    taskId,
    taskTitle,
    score.total,
    summary
  );

  if (saved) {
    state.activeAutoAssignment = {
      ...active,
      completedAt: new Date().toISOString(),
      isCompleted: true
    };
    save();
    toast("✅ Авто-завдання зараховано у вкладці «Мої завдання»");

    // Сервер повертає остаточний бал — показуємо саме його,
    // бо клієнтський розрахунок може відрізнятись від дедлайну в базі.
    if (saved && typeof saved === "object" && saved.points != null) {
      return {
        total: Number(saved.points),
        max: Number(saved.max || 12),
        failed: Number(saved.failed || 0),
        penalty: Number(saved.penalty || 0),
        isLate: !!saved.isLate
      };
    }

    return score;
  }

  return null;
}

function restoreSuccessOverlayXpMode() {
  const baseLabel = $("xpBase")?.parentElement?.querySelector("span");
  const sniperLabel = $("xpSniper")?.parentElement?.querySelector("span");
  const speedLabel = $("xpSpeed")?.parentElement?.querySelector("span");
  const streakLabel = $("xpStreak")?.parentElement?.querySelector("span");
  const totalLabel = $("xpTotal")?.parentElement?.querySelector("span");

  if (baseLabel) baseLabel.textContent = "⭐ Базові XP:";
  if (sniperLabel) sniperLabel.textContent = "🎯 Множник за спроби:";
  if (speedLabel) speedLabel.textContent = "📌 Борг:";
  if (streakLabel) streakLabel.textContent = "🏅 Бонус за досягнення:";
  if (totalLabel) totalLabel.textContent = "Усього:";

  const btnNext = $("btnSuccessNext");
  if (btnNext) {
    btnNext.style.display = "";
    btnNext.textContent = "Далі ➔";
  }

  const btnStay = $("btnSuccessStay");
  if (btnStay) {
    btnStay.textContent = "👀 Переглянути мій код";
  }
}

function showAssignedAutoSuccessOverlay(taskTitle, score) {
  const overlay = $("successOverlay");
  if (!overlay) {
    toast(`✅ Зараховано: ${score.total}/12 балів`);
    return;
  }

  const baseLabel = $("xpBase")?.parentElement?.querySelector("span");
  const sniperLabel = $("xpSniper")?.parentElement?.querySelector("span");
  const speedLabel = $("xpSpeed")?.parentElement?.querySelector("span");
  const streakLabel = $("xpStreak")?.parentElement?.querySelector("span");
  const totalLabel = $("xpTotal")?.parentElement?.querySelector("span");

  if (baseLabel) baseLabel.textContent = "Старт:";
  if (sniperLabel) sniperLabel.textContent = "Штраф за спроби:";
  if (speedLabel) speedLabel.textContent = "Штраф за прострочку:";
  if (streakLabel) streakLabel.textContent = "Невдалі спроби:";
  if (totalLabel) totalLabel.textContent = "Підсумок:";

  $("successTaskName").textContent = taskTitle || "Авто-завдання виконано";
  $("xpBase").textContent = `${score.start}`;
  $("xpSniper").textContent = `-${score.attemptPenalty}`;
  $("xpSpeed").textContent = `-${score.latePenalty}`;
  $("xpStreak").textContent = `${score.failed}`;
  $("xpTotal").textContent = `${score.total} / 12 балів`;

  overlay.classList.add("active");

  const btnNext = $("btnSuccessNext");
  if (btnNext) {
    btnNext.style.display = "none";
  }

  const btnStay = $("btnSuccessStay");
  if (btnStay) {
    btnStay.textContent = "📚 До моїх завдань";
    btnStay.onclick = () => {
      overlay.classList.remove("active");
      goto("/home");
    };
  }
}

  let cloudTimer = null;
  let lastCloudSyncAt = 0;

  // Мінімальна пауза між записами в хмару.
  // Раніше кожне натискання клавіші в редакторі через 900 мс
  // відправляло ВЕСЬ стан учня на сервер — на уроці з 25 дітьми
  // це десятки зайвих запитів щохвилини.
  const CLOUD_SYNC_MIN_GAP = 20000;   // 20 секунд

  /**
   * @param {Function} getStateFn
   * @param {boolean} immediate — для важливих подій
   *        (виконана задача, здане завдання) синхронізуємо одразу
   */
  function scheduleCloudSync(getStateFn, immediate = false) {
    if (!supa) return;

    clearTimeout(cloudTimer);

    const sinceLast = Date.now() - lastCloudSyncAt;
    const delay = immediate
      ? 0
      : Math.max(900, CLOUD_SYNC_MIN_GAP - sinceLast);

    cloudTimer = setTimeout(async () => {
      lastCloudSyncAt = Date.now();
      try {
        const user = await getSessionUser();
        if (!user) return;
        await cloudSaveState(user.id, getStateFn());
      } catch (e) {
        const user = await getSessionUser();
        console.error("Supabase load/save error:", e);

        if (!state.user) {
          const fallbackName =
            user?.user_metadata?.full_name ||
            user?.email?.split("@")?.[0] ||
            "User";

          state.user = window.App.storage.createUser({
            name: fallbackName,
            role: "local"
          });
          save();
        }
      }
    }, delay);
  }


  // ===========================
  // DOM helpers
  // ===========================
  const { $, on, escapeHtml, todayISO, levelFromXp } = window.App.helpers;

  // ===========================
  // Toast
  // ===========================
  function toast(msg) {
    // Важливе каже помічник Біт, дрібниці — звичайне сповіщення.
    // У грі Біт зайнятий на карті, тож там усе показує звичайне сповіщення
    const playing = /\b(game-mode|game-map)\b/.test(document.body.className);
    if (!playing && window.App.mascot?.handleToast(msg)) return;

    const el = $("toast");
    if (!el) return;
    el.textContent = msg;
    el.classList.add("show");
    clearTimeout(el._t);
    el._t = setTimeout(() => el.classList.remove("show"), 2200);
  }

  // ===========================
  // Sound + confetti
  // ===========================
  let audioCtx = null;
  function playSuccessSound(enabled) {
    if (!enabled) return;
    try {
      audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
      const ac = audioCtx;
      const o = ac.createOscillator();
      const g = ac.createGain();
      o.type = "sine";
      o.frequency.setValueAtTime(520, ac.currentTime);
      o.frequency.exponentialRampToValueAtTime(980, ac.currentTime + 0.12);
      g.gain.setValueAtTime(0.001, ac.currentTime);
      g.gain.exponentialRampToValueAtTime(0.20, ac.currentTime + 0.01);
      g.gain.exponentialRampToValueAtTime(0.001, ac.currentTime + 0.22);
      o.connect(g);
      g.connect(ac.destination);
      o.start();
      o.stop(ac.currentTime + 0.24);
    } catch {}
  }

  function fireConfetti() {
    if (typeof confetti === "function") {
      confetti({ particleCount: 120, spread: 80, origin: { y: 0.65 } });
    }
  }

  // ===========================
  // Dates / streak
  // ===========================
 
  function updateStreak(user) {
    const t = todayISO();
    const last = user.lastDay || null;
    if (!last) {
      user.streak = 1;
      user.lastDay = t;
      return;
    }
    if (last === t) return;

    const lastDate = new Date(last + "T00:00:00");
    const nowDate = new Date(t + "T00:00:00");
    const diffDays = Math.round((nowDate - lastDate) / (1000 * 60 * 60 * 24));

    user.streak = diffDays === 1 ? (user.streak || 1) + 1 : 1;
    user.lastDay = t;
  }




    // ===========================
    // Storage
    // ===========================
    const {
      KEY,
      defaultState,
      createUser,
      load,
      resetAll,
      safeB64Encode,
      safeB64Decode
    } = window.App.storage;

let state = load() || structuredClone(defaultState);
/**
 * @param {string} [authId] — id акаунта Supabase, з якого прийшов стан.
 *        Якщо на пристрої прогрес того самого акаунта — обʼєднуємо,
 *        щоб не загубити задачі, розвʼязані без інтернету.
 */
function replaceState(nextState, authId = null) {
  let safeState = structuredClone(nextState || defaultState);

  if (authId && safeState.user && state.user?.authId === authId) {
    safeState.user = window.App.storage.mergeUsers(state.user, safeState.user);
  }
  if (authId && safeState.user) safeState.user.authId = authId;

  // З хмари приходить урізаний стан (без логів помилок і старих чернеток).
  // Те, що є на цьому пристрої, зберігаємо — інакше учень втратив би
  // локальну історію просто через вхід з іншого браузера.
  if (safeState.user && state.user) {
    if (!safeState.user.errorLogs && state.user.errorLogs) {
      safeState.user.errorLogs = state.user.errorLogs;
    }

    if (state.user.drafts) {
      safeState.user.drafts = { ...state.user.drafts, ...(safeState.user.drafts || {}) };
    }
  }

  // Хмарний запис міг бути збережений старішою версією порталу
  // і не мати частини полів. Приводимо до повної структури,
  // інакше інтерфейс падає на першому ж зверненні до відсутнього поля.
  if (window.App.storage && typeof window.App.storage.normalize === "function") {
    safeState = window.App.storage.normalize(safeState);
  }

  Object.keys(state).forEach((key) => {
    delete state[key];
  });

  Object.assign(state, safeState);
}

    /**
     * @param {boolean} immediate — записати в хмару негайно,
     *        не чекаючи паузи (виконана задача, зміна профілю тощо)
     */
    function save(immediate = false) {
      window.App.storage.save(state);
      scheduleCloudSync(() => state, immediate);
    }

    // ===========================
    // Routing
    // ===========================
    function routeParse() {
      const raw = (location.hash || "#/home").slice(1);
      return raw.split("/").filter(Boolean);
    }
    function goto(hash) {
      location.hash = hash.startsWith("#") ? hash : ("#" + hash);
    }

    // ===========================
    // Theme
    // ===========================
  function applyTheme(theme) {
    return window.App.theme.applyTheme(theme, state, myCodeMirror);
  }

  function toggleTheme() {
    return window.App.theme.toggleTheme(state, myCodeMirror, save, toast);
  }

    // ===========================
    // Views refs
    // ===========================
    const authOverlay = $("authOverlay");
    const settingsOverlay = $("settingsOverlay");

const viewHome = $("view-home");
const viewModules = $("view-modules");
const viewLesson = $("view-lesson");
const viewLeaderboard = $("view-leaderboard");
const viewTeacher = $("viewTeacher");
const viewReference = $("view-reference");
const viewGame = $("view-game");

    function setActiveView(which) {
      // <-- Додали viewTeacher у масив для очищення
      [viewHome, viewModules, viewLesson, viewLeaderboard, viewTeacher, viewReference, viewGame]
  .forEach(v => v && v.classList.remove("active"));
      if (which) which.classList.add("active");
    }

    // ===========================
    // Misc helpers
    // ===========================


    // ===========================
  // Course difficulty (Junior / Middle / Senior)
  // ===========================
  // Рівні Junior / Middle / Senior. Правила відкриття — у levels.js.
  const CIRCLES = window.App.levels.LIST.map((l) => ({
    id: l.id, title: `${l.icon} ${l.name}`, desc: l.desc
  }));

  /** Рівень, на якому зараз учень */
  // Обраний рівень памʼятаємо окремо для кожного курсу
  function getCurrentCircle(courseId = "python_basics") {
    const own = state.user?.circleByCourse?.[courseId];
    if (own) return Number(own);
    return courseId === "python_basics" ? Number(state.user?.circle || 1) : 1;
  }

  function setCurrentCircle(circle, courseId = "python_basics") {
    if (!state.user) return;
    const n = Number(circle) || 1;
    state.user.circleByCourse = { ...(state.user.circleByCourse || {}), [courseId]: n };
    if (courseId === "python_basics") state.user.circle = n;
    save();
  }

  function isCircleAvailable(courseId, circle) {
    return levelsApi.isAvailable(courseId, circle);
  }

  /** Стартовий рівень від учителя: коли змінюється — переводимо учня на нього */
  function applyClassStartLevel(level) {
    const start = window.App.levels.get(level).id;
    if (state.user.classStartLevel !== start) {
      state.user.circle = start;
      state.user.circleByCourse = {};
    }
    state.user.classStartLevel = start;
  }

  /** Ядро модуля, перевизначене вчителем через клас */
  function getCoreOverride(courseId, moduleId) {
    const map = state.user?.classCoreOverride || {};
    const byModule = map[moduleId] || map[`${courseId}/${moduleId}`];
    return Array.isArray(byModule) && byModule.length ? byModule : null;
  }

function canOpenModule(courseId, moduleId) {
  const course = DB.find(c => c.id === courseId);
  if (!course) return false;

  const mod = course.modules.find(m => String(m.id) === String(moduleId));
  if (!mod) return false;

  if ((state?.user?.role || "student") === "teacher") return true;

  // Фокус уроку: вчитель тимчасово звузив клас до одного модуля.
  // Він має пріоритет над усім іншим — і відкриває модуль,
  // навіть якщо попередній ще не пройдений.
  const focus = state?.user?.focusModule || null;
  if (focus) return String(focus) === String(moduleId);

  // модуль недоступного кола не відкривається
  if (course.hasCircles && !isCircleAvailable(courseId, mod.circle || 1)) return false;

  const studentForced = state?.user?.moduleAccess?.[courseId]?.[moduleId] || null;
  if (studentForced === "unlocked") return true;
  if (studentForced === "locked") return false;

  const classForced = state?.user?.classModuleAccess?.[courseId]?.[moduleId] || null;
  if (classForced === "unlocked") return true;
  if (classForced === "locked") return false;

  // якщо хоч одне завдання в модулі примусово відкрите — сам модуль теж відкритий
  const studentTaskMap = state?.user?.taskAccess?.[courseId]?.[moduleId] || {};
  if (Object.values(studentTaskMap).some(v => v === "unlocked")) return true;

  const classTaskMap = state?.user?.classTaskAccess?.[courseId]?.[moduleId] || {};
  if (Object.values(classTaskMap).some(v => v === "unlocked")) return true;

  // Учень уже працював у модулі — не зачиняємо його знову,
  // навіть якщо автор чи вчитель згодом змінили обовʼязкові задачі.
  if (moduleProgress(courseId, moduleId).allDone > 0) return true;

  // попередній модуль шукаємо в межах того самого кола
  const prev = progressApi.getPrevModule(courseId, moduleId);
  if (!prev) return true;   // перший модуль кола

  return progressApi.isModuleCompleted(courseId, prev.id);
}

function canOpenTask(courseId, moduleId, taskId) {
  if ((state?.user?.role || "student") === "teacher") return true;

  const studentTaskForced = state?.user?.taskAccess?.[courseId]?.[moduleId]?.[taskId] || null;
  if (studentTaskForced === "unlocked") return true;
  if (studentTaskForced === "locked") return false;

  const classTaskForced = state?.user?.classTaskAccess?.[courseId]?.[moduleId]?.[taskId] || null;
  if (classTaskForced === "unlocked") return true;
  if (classTaskForced === "locked") return false;

  const studentModuleForced = state?.user?.moduleAccess?.[courseId]?.[moduleId] || null;
  if (studentModuleForced === "unlocked") return true;
  if (studentModuleForced === "locked") return false;

  const classModuleForced = state?.user?.classModuleAccess?.[courseId]?.[moduleId] || null;
  if (classModuleForced === "unlocked") return true;
  if (classModuleForced === "locked") return false;

  return true;
}

  // ===========================
  // Current pointers
  // ===========================
  let currentCourse = null;
  let currentModule = null;
  let currentTaskIndex = 0;

  // Оновлює кнопку «Далі / Пропустити» поточної задачі (задається в renderLesson)
  let refreshNextBtn = () => {};

  // ===========================
  // User UI
  // ===========================
  // Поки true — портал ще зʼясовує, чи є активна сесія.
  // Стартуємо з true тільки якщо Supabase підключено і в браузері
  // взагалі може бути збережена сесія.
  let authRestoring = !!supa;

  function showAuthLoader() {
    let el = document.getElementById("authRestoring");

    if (!el) {
      el = document.createElement("div");
      el.id = "authRestoring";
      el.style.cssText = `
        position:fixed; inset:0; z-index:1200;
        display:flex; align-items:center; justify-content:center;
        background:var(--bg); color:var(--text-dim);
        font-family:system-ui, sans-serif; font-weight:700; font-size:14px;
        gap:10px; flex-direction:column;
      `;
      el.innerHTML = `
        <div style="font-size:30px;">⏳</div>
        <div>Входимо…</div>
      `;
      document.body.appendChild(el);
    }

    el.style.display = "flex";
  }

  function hideAuthLoader() {
    const el = document.getElementById("authRestoring");
    if (el) el.style.display = "none";
  }

  function showAuth() {
    if (!authOverlay) return;
    authOverlay.classList.add("active");
  }

  function hideAuth() {
    if (!authOverlay) return;
    authOverlay.classList.remove("active");
    // прибираємо можливі інлайнові залишки від інших модулів
    authOverlay.style.display = "";
  }

function updateUserUI() {
  if (!state.user) return;

  // перевіримо, чи streak змінився
  const beforeLastDay = state.user.lastDay;
  const beforeStreak = state.user.streak;

  updateStreak(state.user);

  const streakChanged =
    beforeLastDay !== state.user.lastDay ||
    beforeStreak !== state.user.streak;

  const totalXp = getTotalXp();

  // Імʼя може бути відсутнім у старих хмарних записах — не даємо впасти
  const displayName = String(state.user.name || "Гість");

  $("uiName").innerText = displayName;
  $("uiAvatar").innerText = (displayName.trim()[0] || "U").toUpperCase();
  $("uiXP").innerText = `${totalXp} XP`;
  const top = $("uiTotalXP"); if (top) top.textContent = String(totalXp); // верхня смуга: раніше оновлювалась лише на головній
  $("uiStreak").innerText = String(state.user.streak || 1);

  const lvl = levelFromXp(totalXp);
  $("uiLevel").innerText = `Level ${lvl.level}`;
  $("uiLevelXP").innerText = `${lvl.inLevelXp}/${lvl.nextLevelXp} XP`;
  $("uiLevelFill").style.width = `${Math.round((lvl.inLevelXp / lvl.nextLevelXp) * 100)}%`;

  const hx = $("homeTotalXP"); if (hx) hx.textContent = String(totalXp);
  const hs = $("homeStreak"); if (hs) hs.textContent = String(state.user.streak || 1);

  // зберігаємо тільки якщо streak реально змінився
  if (streakChanged) save();
}
function setTeacherModeChrome(enabled) {
  document.body.classList.toggle("teacher-mode", !!enabled);
}
  // ===========================
  // Progress helpers
  // ===========================
  
// Перевіряємо, чи завантажився файл з курсами (core.js)
if (typeof DB === "undefined") {
  console.error("Критична помилка: Базу даних курсів (DB) не знайдено!");
  alert("Помилка завантаження даних курсу. Спробуйте оновити сторінку.");
  window.DB = []; // Створюємо порожній масив, щоб уникнути подальшого падіння скрипта
}

const progressApi = window.App.progress.create({
  state,
  save,
  DB,
  getCoreOverride
});

const levelsApi = window.App.levels.create({ state, progress: progressApi, save });

const uid = progressApi.uid;
const completionState = progressApi.completionState;
const setCompleted = progressApi.setCompleted;
const isDone = progressApi.isDone;
const getAttempts = progressApi.getAttempts;
const incAttempts = progressApi.incAttempts;
const isSpoiled = progressApi.isSpoiled;
const setSpoiled = progressApi.setSpoiled;
const getDraft = progressApi.getDraft;
const setDraft = progressApi.setDraft;
const setSolution = progressApi.setSolution;
const getErrorLogs = progressApi.getErrorLogs;
const addErrorLog = progressApi.addErrorLog;
const getModuleTasks = progressApi.getModuleTasks;
const getTask = progressApi.getTask;
const listTasks = progressApi.listTasks;
const listModules = progressApi.listModules;
const courseProgress = progressApi.courseProgress;
const moduleProgress = progressApi.moduleProgress;
const isModuleCompleted = progressApi.isModuleCompleted;
const calculateXp = progressApi.calculateXp;
const addXp = progressApi.addXp;
const getTotalXp = progressApi.getTotalXp;

// борги
const addDebt = progressApi.addDebt;
const resolveDebt = progressApi.resolveDebt;
const hasActiveDebt = progressApi.hasActiveDebt;
const shouldAutoDebt = progressApi.shouldAutoDebt;
const DEBT_ATTEMPTS = progressApi.DEBT_ATTEMPTS_THRESHOLD;
 



  // ===========================
  // Sidebar rendering
  // ===========================

 


  function kindLabel(kind) {
    if (kind === "quiz") return "Підсумкова";
    if (kind === "final") return "Підсумкова";
    if (kind === "boss") return "Бос";
    return "Завдання";
  }
  
  const sidebarApi = window.App.sidebar.create({
  $,
  DB,
  goto,
  routeParse,
  openSettings,
  listTasks,
  listModules,
  moduleProgress,
  escapeHtml,
  state,
  canOpenModule,
  canOpenTask,
  toast
});

const isRoute = sidebarApi.isRoute;
const renderSidebarHome = sidebarApi.renderSidebarHome;
const renderSidebarModulesOnly = sidebarApi.renderSidebarModulesOnly;

function renderSidebarModuleTasks(courseId, moduleId, taskId) {
  return sidebarApi.renderSidebarModuleTasks(courseId, moduleId, taskId, kindLabel);
}


  function openCourseWithLevel(cid) {
    goto(`/course/${cid}`);
  }



  
  // ===========================
  // Home / modules / leaderboard views
  // ===========================
const uiHomeApi = window.App.uiHome.create({
  $,
  DB,
  escapeHtml,
  courseProgress,
  openCourseWithLevel,
  setActiveView,
  viewHome,
  renderSidebarHome,
  state,
  supa,
  goto,
  listActiveDebts: progressApi.listActiveDebts,
  getAccuracy: progressApi.getAccuracy,
  progressApi
});

const renderCoursesGrid = uiHomeApi.renderCoursesGrid;
const renderHome = uiHomeApi.renderHome;

 
const uiCourseApi = window.App.uiCourse.create({
  $,
  DB,
  CIRCLES,
  levelsApi,
  escapeHtml,
  state,
  moduleProgress,
  isModuleCompleted,
  listModules,
  listTasks,
  getCurrentCircle,
  setCurrentCircle,
  isCircleAvailable,
  setActiveView,
  viewModules,
  renderSidebarModulesOnly,
  goto,
  toast,
  canOpenModule
});

const renderCourseModules = uiCourseApi.renderCourseModules;

const uiLeaderboardApi = window.App.uiLeaderboard.create({
  $,
  state,
  supa,
  toast,
  setActiveView,
  viewLeaderboard,
  renderSidebarHome
});

const renderLeaderboard = uiLeaderboardApi.renderLeaderboard;

const uiReferenceApi = window.App.uiReference.create({
  $,
  setActiveView,
  viewReference,
  renderSidebarHome,
  escapeHtml,
  goto,
  state,
  canOpenModule,
  listTasks,
  explainPythonError
});

const renderReference = uiReferenceApi.renderReference;

// ===========================
// Terminal INPUT (for Python input())
// ===========================
let _pendingInputResolve = null;

/** Знімає очікування вводу і розблоковує термінал */
function abortPendingRun() {
  if (_pendingInputResolve) {
    const resolveFn = _pendingInputResolve;
    _pendingInputResolve = null;
    try { resolveFn(""); } catch {}
  }

  try {
    enableTermInput(false);
    setTerminalPromptLabel("", false);
  } catch {}
}

// ===========================
// Термінал: ввід прямо в рядку, як у справжній консолі
// ===========================

let _termBuffer = "";        // усе, що вже виведено
let _termHome = null;        // рідний контейнер поля вводу
let _termTyped = "";         // те, що учень набирає зараз
let _termWaiting = false;    // програма чекає на input()

function ensureTerminalStyles() {
  if (document.getElementById("termInlineStyles")) return;

  const st = document.createElement("style");
  st.id = "termInlineStyles";
  st.textContent = `
    #terminal { cursor: text; }

    /* Поле вводу переїжджає всередину терміналу і стає його частиною:
       жодних прихованих елементів — саме поле і є курсором. */
    .term-input-row.term-inline {
      display: inline-flex !important;
      align-items: baseline !important;
      gap: 0 !important;
      font: inherit !important;
      letter-spacing: inherit !important;
      position: relative !important;
      width: auto !important;
      max-width: 100% !important;
      padding: 0 !important;
      margin: 0 !important;
      border: none !important;
      background: none !important;
      vertical-align: baseline;
    }
    .term-input-row.term-inline .term-prompt,
    .term-input-row.term-inline .term-prompt-label { display: none !important; }

    .term-input-row.term-inline .term-input {
      background: none !important;
      border: none !important;
      outline: none !important;
      padding: 0 !important;
      margin: 0 !important;
      color: var(--text) !important;
      /* Скорочення font одразу задає сімʼю, розмір, накреслення
         і висоту рядка. Без цього набраний текст виходив жирним
         і вужчим за вивід програми. */
      font: inherit !important;
      font-weight: inherit !important;
      letter-spacing: inherit !important;
      font-variant-ligatures: none !important;
      text-transform: none !important;
      /* Без цього підсвітка виділеного тексту виходила
         із заокругленими краями — по формі самого поля */
      border-radius: 0 !important;
      box-shadow: none !important;
      min-width: 0 !important;
      width: 0;
      /* власний курсор помітніший за системну рисочку */
      caret-color: transparent !important;
    }

    /* Блок-курсор, як у справжніх терміналах */
    .term-cursor {
      position: absolute;
      top: 50%;
      transform: translateY(-50%);
      width: 2px;
      height: 1.15em;
      margin: 0;
      background: var(--primary);
      border-radius: 1px;
      pointer-events: none;
      animation: termCaret 1.05s steps(1) infinite;
    }
    .term-input-row:not(.term-inline) .term-cursor { display: none; }
    /* Приклад даних біля курсора (C++): зникає, щойно учень почав набирати */
    .term-input-row.term-inline[data-ghost]:not(.typed)::after {
      content: attr(data-ghost); margin-left: 6px; white-space: pre; color: var(--text-dim); opacity: .75; pointer-events: none;
    }
    @keyframes termCaret {
      0%, 55%   { opacity: 1; }
      55.01%, 100% { opacity: 0; }
    }
  `;
  document.head.appendChild(st);
}

/** Запамʼятовує, звідки взяли поле вводу, щоб було куди повернути */
function rememberTermHome() {
  if (_termHome) return;
  const row = document.querySelector(".term-input-row");
  if (row?.parentElement) _termHome = row.parentElement;
}

/**
 * Ширина поля підганяється під набраний текст, щоб курсор стояв упритул.
 *
 * Одиниця ch тут не годиться: вона дорівнює ширині цифри «0»,
 * а кириличні літери в терміналі трохи ширші — і похибка
 * накопичувалась з кожним символом. Тому міряємо текст напряму.
 */
/** Вимірює ширину тексту тим самим шрифтом, що й у полі */
function measureTermText(inp, text) {
  let ruler = document.getElementById("termRuler");
  if (!ruler) {
    ruler = document.createElement("span");
    ruler.id = "termRuler";
    ruler.style.cssText =
      "position:absolute; left:-9999px; top:0; visibility:hidden;" +
      "white-space:pre; pointer-events:none;";
    document.body.appendChild(ruler);
  }

  // Копіюємо шрифт максимально точно — інакше вимір розходиться
  // з реальним рендером і курсор поступово зʼїжджає
  const cs = getComputedStyle(inp);
  ruler.style.font = cs.font || `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize}/${cs.lineHeight} ${cs.fontFamily}`;
  ruler.style.fontFamily = cs.fontFamily;
  ruler.style.fontSize = cs.fontSize;
  ruler.style.fontWeight = cs.fontWeight;
  ruler.style.fontStyle = cs.fontStyle;
  ruler.style.letterSpacing = cs.letterSpacing;
  ruler.style.fontVariantLigatures = "none";
  ruler.style.textTransform = "none";

  ruler.textContent = String(text ?? "");
  return ruler.getBoundingClientRect().width;
}

/**
 * Підганяє ширину поля і ставить курсор туди, де насправді каретка.
 *
 * Раніше курсор завжди стояв у кінці — тому редагувати середину тексту
 * було наосліп. Тепер він рахує ширину тексту ДО позиції каретки.
 */
function fitTerminalInput() {
  const inp = document.getElementById("terminalInput");
  if (!inp) return;

  const full = measureTermText(inp, inp.value);

  // Запас справа: у деяких літер (й, д, Ф) хвостик виходить
  // за межі розрахункової ширини і обрізався
  const nextWidth = `${Math.ceil(full) + 4}px`;
  if (inp.style.width !== nextWidth) {
    inp.style.setProperty("width", nextWidth, "important");
  }

  const row = inp.closest(".term-input-row");
  row?.classList.toggle("typed", !!inp.value);
  const cursor = row?.querySelector(".term-cursor");
  if (!cursor) return;

  // Каретка десь усередині — рахуємо, скільки тексту перед нею
  const pos = inp.selectionStart ?? inp.value.length;
  const before = measureTermText(inp, inp.value.slice(0, pos));

  const nextLeft = `${Math.round(before)}px`;
  if (cursor.style.left !== nextLeft) cursor.style.left = nextLeft;

  // Виділення тексту — курсор ховаємо, щоб не заважав
  const hasSelection = inp.selectionStart !== inp.selectionEnd;
  cursor.style.display = hasSelection ? "none" : "inline-block";
}

let _stopRequested = false;
let _runId = 0;              // номер запуску: щоб старий не чіпав нове завдання
let _runTimer = null;

/**
 * Живий відлік часу виконання.
 * Показує, що програма справді працює, а не зависла —
 * і одразу видно, коли цикл крутиться надто довго.
 */
function startRunClock(startedAt) {
  stopRunClock();

  _runTimer = setInterval(() => {
    const sec = (performance.now() - startedAt) / 1000;

    // під час очікування вводу час не показуємо — там працює учень
    if (_termWaiting) return;

    setTermStatus(`Виконую ${sec.toFixed(1)} с`);
  }, 100);
}

function stopRunClock() {
  if (_runTimer) {
    clearInterval(_runTimer);
    _runTimer = null;
  }
}

/** Курси, де поруч із кодом живе вікно: гра Pygame чи плата Arduino */
const liveLessons = () => ({ pygame: window.App.pgLesson, arduino: window.App.arLesson });
const liveLesson = (course = currentCourse) => liveLessons()[course?.lang] || null;

/**
 * Зупиняє програму, що виконується.
 *
 * Skulpt перевіряє ліміт часу під час роботи циклів, тому щоб перервати
 * виконання, достатньо «зістарити» лічильник — наступна ж перевірка
 * кине помилку і виконання припиниться.
 */
function requestStopRun() {
  _stopRequested = true;

  try {
    Sk.execLimit = 1;
    Sk.execStart = new Date(Date.now() - 3600000);
  } catch {}

  liveLesson()?.stop(); // гра у вікні pygame або плата Arduino

  // якщо програма зависла на очікуванні вводу — звільняємо його
  if (_pendingInputResolve) {
    const resolve = _pendingInputResolve;
    _pendingInputResolve = null;
    try { resolve(""); } catch {}
  }

  enableTermInput(false);
  setTermStatus("Зупиняю…");
}

function getTermOut() {
  const terminal = document.getElementById("terminal");
  if (!terminal) return null;

  let out = document.getElementById("termOut");
  if (!out || !terminal.contains(out)) {
    terminal.innerHTML = '<span id="termOut"></span>';
    out = document.getElementById("termOut");
  }
  return out;
}

/**
 * Результат перевірки — друга вкладка в тій самій панелі, що й консоль.
 *
 * Окремий блок під редактором доводилось щоразу прокручувати,
 * тому переносимо його сюди: перемикач угорі, вміст на місці.
 */
function ensureTerminalTabs() {
  const terminal = document.getElementById("terminal");
  const card = terminal?.closest(".term-card") || terminal?.parentElement;
  if (!card) return null;

  let report = document.getElementById("checkReport");
  if (report) return report;

  // 1. Панель результатів поруч із терміналом
  report = document.createElement("div");
  report.id = "checkReport";
  report.style.cssText = `
    display:none; overflow-y:auto; padding:0;
    min-height:${terminal.clientHeight || 220}px;
    max-height:${Math.max(terminal.clientHeight || 220, 260)}px;
  `;
  report.innerHTML = emptyReportHtml();
  terminal.parentElement.insertBefore(report, terminal.nextSibling);

  // 2. Вкладки в шапці панелі
  const head = card.querySelector(".term-head");
  if (head) {
    const title = head.querySelector(".term-title");
    if (title) {
      const tabs = document.createElement("div");
      tabs.style.cssText = "display:flex; gap:4px; align-items:center;";
      tabs.innerHTML = `
        <button type="button" id="tabTerminal" class="term-tab active">
          <i class="ri-terminal-box-line"></i> Термінал
        </button>
        <button type="button" id="tabReport" class="term-tab">
          <i class="ri-list-check-2"></i> Результат
          <span id="tabReportCount" class="term-tab__count" style="display:none;"></span>
        </button>
      `;
      title.replaceWith(tabs);
    }
  }

  ensureTabStyles();

  document.getElementById("tabTerminal")?.addEventListener("click", () => switchTermTab("terminal", true));
  document.getElementById("tabReport")?.addEventListener("click", () => switchTermTab("report"));

  return report;
}

function ensureTabStyles() {
  if (document.getElementById("termTabStyles")) return;

  const st = document.createElement("style");
  st.id = "termTabStyles";
  st.textContent = `
    .term-tab {
      display:inline-flex; align-items:center; gap:6px;
      padding:5px 12px; border-radius:9px; cursor:pointer;
      border:1px solid transparent; background:transparent;
      color:var(--text-dim); font-family:inherit;
      font-size:12.5px; font-weight:800; transition:.15s;
    }
    .term-tab:hover { color:var(--text); background:var(--hover-05); }
    .term-tab.active {
      color:var(--text); background:var(--fill-07);
      border-color:var(--line-10);
    }
    .term-tab__count {
      padding:0 6px; border-radius:999px; font-size:10px; font-weight:900;
      background:rgba(248,113,113,.22); color:var(--ink-red);
    }
    .term-tab__count.ok { background:rgba(34,197,94,.22); color:var(--ink-green); }

    /* Є помилки — вкладку видно навіть боковим зором */
    .term-tab.has-errors {
      color:var(--ink-red) !important;
      background:rgba(248,113,113,.12) !important;
      border-color:rgba(248,113,113,.45) !important;
      animation: tabPulse 1.4s ease-in-out 3;
    }
    @keyframes tabPulse {
      0%, 100% { box-shadow: 0 0 0 0 rgba(248,113,113,0); }
      50%      { box-shadow: 0 0 0 4px rgba(248,113,113,.18); }
    }
  `;
  document.head.appendChild(st);
}

/**
 * Маркер завершення програми — як у Thonny.
 * Без нього після виконання в терміналі просто тиша,
 * і незрозуміло, чи програма ще працює.
 */
function termFinishMarker({ ok, seconds, errorLine }) {
  const time = seconds != null ? ` за ${seconds.toFixed(2)} с` : "";

  const text = ok
    ? `\n>>> Програма завершилась${time}`
    : `\n>>> Завершено з помилкою${errorLine ? ` (рядок ${errorLine})` : ""}`;

  // у _termBuffer рядок не додаємо: інакше він з’явиться в терміналі вдруге
  const terminal = document.getElementById("terminal");
  if (!terminal) return;

  // ВАЖЛИВО: не чіпаємо innerHTML — інакше з терміналу зникне
  // поле вводу, і наступний запуск з input() зависне.
  const mark = document.createElement("span");
  mark.className = "term-finish";
  mark.textContent = text + "\n";
  mark.style.color = ok ? "var(--success)" : "var(--danger)";
  mark.style.fontWeight = "800";

  const row = document.querySelector(".term-input-row");
  if (row && row.parentElement === terminal) terminal.insertBefore(mark, row);
  else terminal.appendChild(mark);

  terminal.scrollTop = terminal.scrollHeight;
}

function emptyReportHtml() {
  return `
    <div style="padding:30px 18px; text-align:center; color:var(--text-dim); font-size:13px;">
      Натисни «Запустити» — тут зʼявиться результат перевірки
    </div>
  `;
}

/**
 * @param {"terminal"|"report"|"preview"} which
 * @param {boolean} [byHand] вкладку натиснув учень
 */
function switchTermTab(which, byHand = false) {
  // У Pygame й Arduino результат видно завжди: гра чи плата — у своєму вікні над вкладками
  if (which === "terminal" && !byHand && liveLesson()) which = "report";
  // У веб-курсі замість терміналу — перегляд сторінки
  if (which === "terminal" && window.App.webRunner?.isWebMode()) which = "preview";

  const panes = {
    terminal: [document.getElementById("terminal"), document.getElementById("tabTerminal")],
    report: [document.getElementById("checkReport"), document.getElementById("tabReport")],
    preview: [document.getElementById("webPreview"), document.getElementById("tabPreview")],
    sample: [document.getElementById("webSample"), document.getElementById("tabSample")]
  };

  Object.entries(panes).forEach(([key, [pane, tab]]) => {
    if (pane) pane.style.display = key === which ? "block" : "none";
    tab?.classList.toggle("active", key === which);
  });
}

function setReport(html, meta = null) {
  const panel = ensureTerminalTabs();
  if (panel) panel.innerHTML = html;

  const badge = document.getElementById("tabReportCount");
  if (!badge) return;

  const tabReset = document.getElementById("tabReport");

  if (!meta) {
    badge.style.display = "none";
    // знімаємо червону підсвітку від попереднього запуску
    if (tabReset) tabReset.classList.remove("has-errors");
    return;
  }

  badge.style.display = "inline-block";
  badge.textContent = meta.failed ? `${meta.failed}` : "✓";
  badge.classList.toggle("ok", !meta.failed);

  const tab = document.getElementById("tabReport");
  if (tab) {
    tab.classList.remove("has-errors");
    if (meta.failed) {
      // перезапускаємо анімацію, навіть якщо клас уже був
      void tab.offsetWidth;
      tab.classList.add("has-errors");
    }
  }
}


function renderTerminal() {
  rememberTermHome();
  const terminal = document.getElementById("terminal");
  const out = getTermOut();
  if (!terminal || !out) return;

  out.textContent = _termBuffer;

  const row = document.querySelector(".term-input-row");
  if (row) {
    if (_termWaiting) {
      stripInputRowStyles();
      row.classList.add("term-inline");
      row.style.removeProperty("display");
      fitTerminalInput();
      // поле стає в рядок одразу після виведеного тексту
      terminal.appendChild(row);
    } else {
      row.classList.remove("term-inline");
      if (row.parentElement === terminal && _termHome) {
        _termHome.appendChild(row);
      }
      // поза терміналом рядок не показуємо взагалі
      row.style.setProperty("display", "none", "important");
    }
  }

  terminal.scrollTop = terminal.scrollHeight;
}

function termSet(text) {
  _termBuffer = String(text ?? "");

  // прибираємо маркери попереднього запуску
  document.querySelectorAll("#terminal .term-finish").forEach((el) => el.remove());

  renderTerminal();
}

const TERM_MAX_CHARS = 20000;
let _termRenderQueued = false;

function termAppend(text) {
  _termBuffer += String(text ?? "");

  // Нескінченний цикл з print() міг роздути термінал до мегабайтів —
  // тримаємо лише кінець виводу
  if (_termBuffer.length > TERM_MAX_CHARS) {
    _termBuffer = "…(початок виводу сховано — його забагато)…\n" +
      _termBuffer.slice(-Math.floor(TERM_MAX_CHARS * 0.75));
  }

  // Перемальовуємо не частіше разу на кадр
  if (_termRenderQueued) return;
  _termRenderQueued = true;
  requestAnimationFrame(() => {
    _termRenderQueued = false;
    renderTerminal();
  });
}

function setTerminalPromptLabel(text = "", active = false) {
  const el = document.getElementById("terminalPromptLabel");
  if (!el) return;
  el.textContent = text || "";
  el.classList.toggle("active", !!active);
}

function setTermStatus(text) {
  const status = document.getElementById("termStatus");
  if (status) status.textContent = text;
}

/**
 * Прибирає всі сліди старого оформлення рядка вводу.
 *
 * Раніше він стилізувався як окрема панель під терміналом (рамка, фон).
 * Тепер поле стає частиною тексту в терміналі, тому будь-які інлайнові
 * стилі треба зняти — вони перемагають клас .term-inline.
 */
function stripInputRowStyles() {
  const inp = document.getElementById("terminalInput");
  if (!inp) return;

  const row = inp.closest(".term-input-row");
  if (row) {
    row.removeAttribute("style");

    // блок-курсор одразу після поля — він і є видимим курсором
    if (!row.querySelector(".term-cursor")) {
      const cursor = document.createElement("span");
      cursor.className = "term-cursor";
      row.appendChild(cursor);
    }
  }

  inp.removeAttribute("style");

  // у справжньому терміналі підказки в полі немає
  inp.placeholder = "";

  const label = document.getElementById("terminalPromptLabel");
  if (label) label.style.setProperty("display", "none", "important");

  const prompt = row?.querySelector(".term-prompt");
  if (prompt) prompt.style.setProperty("display", "none", "important");
}

function enableTermInput(enable) {
  ensureTerminalStyles();
  stripInputRowStyles();

  const inp = document.getElementById("terminalInput");
  const row = inp?.closest(".term-input-row");
  const wasWaiting = _termWaiting;

  _termWaiting = !!enable;
  _termTyped = "";
  row?.removeAttribute("data-ghost");

  // Ховаємо рядок одразу: покладатись лише на перемальовку не можна,
  // бо після останнього вводу вона могла не спрацювати — і під
  // терміналом лишався порожній блок.
  if (!enable && row) {
    row.classList.remove("term-inline");
    if (row.parentElement === document.getElementById("terminal") && _termHome) {
      _termHome.appendChild(row);
    }
    row.style.setProperty("display", "none", "important");
  }

  if (inp) {
    inp.disabled = !enable;
    inp.value = "";
    if (enable) {
      // фокус потрібен, щоб працювала клавіатура (зокрема на телефоні)
      setTimeout(() => { try { inp.focus({ preventScroll: true }); } catch {} }, 0);
    }
  }

  // Перемальовуємо лише коли це справді потрібно.
  // Інакше виклик після завершення програми затирав звіт із
  // результатами перевірки сирим текстом.
  if (enable || wasWaiting) renderTerminal();
}

// підключаємо listener 1 раз
(function bindTerminalInputOnce(){
  let bound = false;
  function bind(){
    if (bound) return;
    const inp = document.getElementById("terminalInput");
    if (!inp) return;
    bound = true;

    // Курсор слідує за кареткою. Перерахунок робимо один раз на кадр —
    // інакше на кожну клавішу він спрацьовував двічі, і текст смикався.
    let fitScheduled = false;
    const scheduleFit = () => {
      if (fitScheduled) return;
      fitScheduled = true;
      requestAnimationFrame(() => {
        fitScheduled = false;
        fitTerminalInput();
      });
    };

    ["input", "keyup", "click", "select", "focus", "mouseup", "paste"]
      .forEach((evt) => inp.addEventListener(evt, scheduleFit));

    inp.addEventListener("blur", () => {
      const cursor = inp.closest(".term-input-row")?.querySelector(".term-cursor");
      if (cursor) cursor.style.display = "none";
    });

    inp.addEventListener("keydown", (e) => {
      if (!_pendingInputResolve) return;

      if (e.key === "Enter") {
        e.preventDefault();

        const val = inp.value;
        const resolve = _pendingInputResolve;
        _pendingInputResolve = null;

        _termWaiting = false;
        _termTyped = "";

        resolve(val);
        return;
      }

      // Esc — віддати порожнє значення і не зависати
      if (e.key === "Escape") {
        e.preventDefault();

        const resolve = _pendingInputResolve;
        _pendingInputResolve = null;

        _termWaiting = false;
        _termTyped = "";

        resolve("");
      }
    });

    // Клік будь-де по терміналу повертає фокус у ввід — як у справжній консолі.
    // Слухаємо click, а не mousedown: браузер спершу сам переносить фокус
    // на клікнутий елемент, і наш виклик до цього просто губився.
    const term = document.getElementById("terminal");
    const focusInput = () => {
      if (!_termWaiting) return;
      if (window.getSelection()?.toString()) return;   // не заважаємо виділяти текст
      try { inp.focus({ preventScroll: true }); } catch {}
      fitTerminalInput();
    };

    if (term) {
      term.addEventListener("click", (e) => {
        if (!_termWaiting) return;
        if (window.getSelection()?.toString()) return;

        focusInput();

        // Клікнув у порожньому місці праворуч — ставимо каретку в кінець,
        // як роблять справжні термінали
        const row = inp.closest(".term-input-row");
        const rect = row?.getBoundingClientRect();

        if (rect && e.clientX > rect.right) {
          try { inp.setSelectionRange(inp.value.length, inp.value.length); } catch {}
          fitTerminalInput();
        }
      });

      term.style.cursor = "text";
    }

    // Повернення у вкладку: браузер відновлює фокус сам, тому чекаємо
    // і лише потім ставимо свій — інакше він перебивав наш
    window.addEventListener("focus", () => setTimeout(focusInput, 60));
  }

  // пробуємо привʼязатися одразу і ще раз після рендеру lesson view
  bind();
  window.addEventListener("DOMContentLoaded", bind);
  // якщо DOM перерендерюється — нічого страшного, bind() просто не знайде інпут до появи
  setTimeout(bind, 0);
})();
  

// ===========================
  // SKULPT PYTHON ENGINE
  // ===========================
  /**
   * Витягує номер рядка з помилки Skulpt.
   * Skulpt кладе його у traceback, але не завжди — тоді шукаємо в тексті.
   */
  /** Ctrl+/ — закоментувати або розкоментувати виділені рядки */
  function toggleComment(cm) {
    const mark = /c\+\+/.test(String(cm.getOption("mode"))) ? "//" : "#";
    const marked = new RegExp(`^(\\s*)${mark}\\s?`);
    const from = cm.getCursor("from").line;
    const to = cm.getCursor("to").line;

    let allCommented = true;
    for (let i = from; i <= to; i++) {
      if (!marked.test(cm.getLine(i) || "")) { allCommented = false; break; }
    }

    for (let i = from; i <= to; i++) {
      const line = cm.getLine(i) || "";

      if (allCommented) {
        cm.replaceRange(
          line.replace(marked, "$1"),
          { line: i, ch: 0 },
          { line: i, ch: line.length }
        );
      } else if (line.trim()) {
        const indent = line.match(/^\s*/)[0];
        cm.replaceRange(
          `${indent}${mark} ${line.slice(indent.length)}`,
          { line: i, ch: 0 },
          { line: i, ch: line.length }
        );
      }
    }
  }

  /** Shift+Alt+↓ — продублювати рядок */
  function duplicateLine(cm) {
    const cursor = cm.getCursor();
    const line = cm.getLine(cursor.line) || "";
    cm.replaceRange(`\n${line}`, { line: cursor.line, ch: line.length });
    cm.setCursor({ line: cursor.line + 1, ch: cursor.ch });
  }

  let _errorLineMark = null;

  function ensureErrorLineStyles() {
    if (document.getElementById("errorLineStyles")) return;

    const st = document.createElement("style");
    st.id = "errorLineStyles";
    st.textContent = `
      .cm-error-line {
        background: rgba(248,113,113,.16) !important;
        border-left: 3px solid #f87171;
        margin-left: -3px;
      }
      .cm-error-gutter {
        color: var(--ink-red) !important;
        font-weight: 900;
      }
      .cm-error-gutter::after {
        content: " ●";
        font-size: 9px;
        vertical-align: middle;
      }
    `;
    document.head.appendChild(st);
  }

  /** Прибирає підсвітку рядка з помилкою */
  function clearErrorLine() {
    if (!myCodeMirror || _errorLineMark == null) return;

    try {
      myCodeMirror.removeLineClass(_errorLineMark, "background", "cm-error-line");
      myCodeMirror.removeLineClass(_errorLineMark, "gutter", "cm-error-gutter");
    } catch {}

    _errorLineMark = null;
  }

  /**
   * Підсвічує рядок, у якому Python спіткнувся.
   * Це найчастіше питання дитини — «а де саме помилка?».
   */
  function markErrorLine(lineNumber) {
    if (!myCodeMirror || !lineNumber) return;

    ensureErrorLineStyles();
    clearErrorLine();

    const idx = Math.max(0, Number(lineNumber) - 1);
    if (idx >= myCodeMirror.lineCount()) return;

    try {
      myCodeMirror.addLineClass(idx, "background", "cm-error-line");
      myCodeMirror.addLineClass(idx, "gutter", "cm-error-gutter");
      _errorLineMark = idx;

      // показуємо рядок, якщо він поза видимою областю
      myCodeMirror.scrollIntoView({ line: idx, ch: 0 }, 80);
    } catch {}
  }

  function extractErrorLine(err) {
    try {
      const tb = err?.traceback;
      if (Array.isArray(tb) && tb.length) {
        const n = Number(tb[0]?.lineno);
        if (Number.isFinite(n) && n > 0) return n;
      }

      const text = String(err?.toString?.() || err || "");
      const m = text.match(/on line (\d+)/i) || text.match(/line (\d+)/i);
      if (m) {
        const n = Number(m[1]);
        if (Number.isFinite(n) && n > 0) return n;
      }
    } catch {}

    return null;
  }

  function runPythonSkulpt(code) {
    forgetModule("random");   // після перевірки — знову справжня випадковість
    
    return new Promise((resolve) => {
      let output = "";
      
      // Вивід одразу летить у термінал — як у справжній консолі,
      // а не з'являється весь разом наприкінці.
      function outf(text) {
        const chunk = String(text ?? "");
        output += chunk;
        termAppend(chunk);
      }
      
      // Функція для читання вбудованих файлів Skulpt
      function builtinRead(x) {
        if (Sk.builtinFiles === undefined || Sk.builtinFiles["files"][x] === undefined) {
          throw "File not found: '" + x + "'";
        }
        return Sk.builtinFiles["files"][x];
      }

Sk.configure({
  output: outf,
  read: builtinRead,
  // 15 с вистачає будь-якій навчальній програмі; нескінченний цикл
  // зупиниться сам, а «Зупинити» спрацює ще раніше.
  execLimit: 15000,
  // Python віддає керування браузеру кожні 100 мс — інакше
  // нескінченний цикл заморожував вкладку разом із кнопкою «Зупинити».
  yieldLimit: 100,
  __future__: Sk.python3,
  inputfunTakesPrompt: true,
  inputfun: function (promptMsg) {
    // Програму зупинено — далі не питаємо нічого
    if (_stopRequested) return Promise.resolve("");

    return new Promise((resolveInput) => {
      const msg = (promptMsg || "").toString();

      if (msg) {
        termAppend(msg);
        output += msg;
      }

      setTermStatus("Чекаю на ввід");
      switchTermTab("terminal");
      enableTermInput(true);
      window.App.lessonUi?.toResult(); // на телефоні термінал нижче за код

      _pendingInputResolve = (val) => {
        const s = val !== null ? String(val) : "";

        termAppend(s + "\n");
        output += s + "\n";

        enableTermInput(false);
        setTermStatus("Виконую");

        // Skulpt рахує ліміт часу від початку виконання і не зупиняє
        // лічильник, поки програма чекає на input() — тому скидаємо його.
        // Але НЕ скидаємо, якщо натиснуто «Зупинити»: інакше зупинка
        // скасовувалась би на кожному наступному input().
        if (!_stopRequested) {
          try { Sk.execStart = new Date(); } catch {}
        }

        resolveInput(s);
      };
    });
  }
});

      // Асинхронний запуск коду
      let myPromise = Sk.misceval.asyncToPromise(function() {
        return Sk.importMainWithBody("<stdin>", false, code, true);
      });

      myPromise.then(
        function() {
          resolve({ ok: true, stdout: output.replace(/\s+$/g, "") });
        },
        function(err) {
          resolve({
            ok: false,
            error: err.toString(),
            errorLine: extractErrorLine(err),
            stdout: output.replace(/\s+$/g, "")
          });
        }
      );
    });
  }

  /**
   * C++ у терміналі: виводить одразу, а коли cin чекає — питає в учня.
   * В олімпіадних задачах програма нічого не підказує, тому поруч із курсором
   * блідо видно приклад: порожній Enter вводить саме його.
   */
  function runCppLive(code, sample = []) {
    const row = document.querySelector(".term-input-row");
    let k = 0;
    return window.App.cpp.run(code, {
      onOutput: termAppend,
      stopped: () => _stopRequested,
      askLine: () => new Promise((resolve) => {
        if (_stopRequested) return resolve(null);
        const ready = sample[k++];
        setTermStatus("Чекаю на ввід");
        switchTermTab("terminal");
        enableTermInput(true);
        window.App.lessonUi?.toResult(); // на телефоні термінал нижче за код
        if (row && sample.length) row.dataset.ghost = ready === undefined ? "Enter — кінець даних" : `${ready}   ← Enter введе приклад`;
        _pendingInputResolve = (val) => {
          enableTermInput(false);
          setTermStatus("Виконую");
          if (_stopRequested) return resolve(null);
          const text = String(val ?? "") || (sample.length ? ready : "");
          if (text !== undefined) termAppend(text + "\n");
          resolve(text ?? null);
        };
      })
    });
  }

  /** Як учневі пояснити помилку: C++ пояснює сам, Python — через словник */
  const explainError = (exec) => exec?.friendly || explainPythonError(exec?.error || "");

  /**
   * Тихий запуск для тестових випадків: вводи підставляються автоматично,
   * у термінал нічого не пишеться. Підказки input() у вивід НЕ потрапляють —
   * порівнюється лише те, що надрукував print().
   */
  /**
   * Керована «випадковість» для перевірки ігор: замість справжнього
   * модуля random програма учня отримує заздалегідь задані числа.
   * randint() ще й перевіряє, чи число входить у межі, які написав учень.
   */
  const FAKE_RANDOM_PY = `
_q = [__QUEUE__]
def _next():
    if not _q:
        raise RuntimeError("FakeRandom: забагато випадкових чисел")
    return _q.pop(0)
def randint(a, b):
    v = _next()
    if v < a or v > b:
        raise ValueError("FakeRandom: randint(" + str(a) + ", " + str(b) + ") не могло дати " + str(v))
    return v
def choice(seq):
    return seq[_next() % len(seq)]
def random():
    return _next() / 100
def randrange(a, b=None, step=1):
    return _next()
def shuffle(seq):
    pass
def seed(x=None):
    pass
`;

  function forgetModule(name) {
    try { Sk.sysmodules.mp$del_subscript(new Sk.builtin.str(name)); } catch {}
  }

  function leftoverRandom() {
    try {
      const mod = Sk.sysmodules.mp$subscript(new Sk.builtin.str("random"));
      return mod?.$d?._q?.v?.length || 0;
    } catch { return 0; }
  }

  function runPythonSilent(code, inputs = [], timeLimitMs = 3000, randomQueue = null) {
    return new Promise((resolve) => {
      let output = "";
      let i = 0;
      let askedTooMuch = false;
      const fakeRandom = Array.isArray(randomQueue);

      forgetModule("random");

      Sk.configure({
        output: (text) => { output += String(text ?? ""); },
        read: (x) => {
          if (fakeRandom && /(^|\/)random(\/__init__)?\.(js|py)$/.test(x)) {
            if (/src\/lib\/random\.py$/.test(x)) {
              return FAKE_RANDOM_PY.replace("__QUEUE__", randomQueue.map(Number).join(", "));
            }
            throw "File not found: '" + x + "'";
          }
          if (Sk.builtinFiles === undefined || Sk.builtinFiles["files"][x] === undefined) {
            throw "File not found: '" + x + "'";
          }
          return Sk.builtinFiles["files"][x];
        },
        execLimit: timeLimitMs,
        yieldLimit: 100,
        __future__: Sk.python3,
        inputfunTakesPrompt: true,
        inputfun: () => {
          if (i < inputs.length) return String(inputs[i++]);
          askedTooMuch = true;
          return "";
        }
      });

      Sk.misceval.asyncToPromise(() => Sk.importMainWithBody("<stdin>", false, code, true))
        .then(
          () => {
            const unusedRandom = fakeRandom ? leftoverRandom() : 0;
            forgetModule("random");
            resolve({ ok: true, stdout: output.replace(/\s+$/g, ""), askedTooMuch, unusedInputs: inputs.length - i, unusedRandom });
          },
          (err) => {
            forgetModule("random");
            resolve({ ok: false, error: String(err), stdout: output.replace(/\s+$/g, ""), askedTooMuch, unusedInputs: inputs.length - i, unusedRandom: 0 });
          }
        );
    });
  }

  // ===========================
  // Smart checker — normalization
  // ===========================
  function normalizeText(text, preset = "friendly") {
    let s = String(text ?? "");
    s = s.replace(/\r\n?/g, "\n");       // newlines
    s = s.replace(/\u00A0/g, " ");       // NBSP

    if (preset !== "strict") {
      // quotes
      s = s.replace(/[“”«»„]/g, '"').replace(/[‚]/g, "'");
      // apostrophes
      s = s.replace(/[ʼ’‘`´]/g, "'");
      // dashes/minus
      s = s.replace(/[–—−]/g, "-");
    }

    if (preset === "strict") return s;

    // trim line endings
    s = s.split("\n").map(line => line.replace(/[ \t]+$/g, "")).join("\n");

    if (preset === "soft") return s.trim();

    if (preset === "friendly") {
      s = s.split("\n").map(line => line.replace(/[ \t]{2,}/g, " ").trim()).join("\n");
      return s.trim();
    }

    if (preset === "loose") return s.replace(/\s+/g, " ").trim();
    return s.trim();
  }

  function regexTest(text, pattern, flags = "") {
    try { return new RegExp(pattern, flags).test(text); }
    catch { return false; }
  }

  function approxEqual(a, b, eps = 1e-6) {
    const na = Number(a), nb = Number(b);
    if (!Number.isFinite(na) || !Number.isFinite(nb)) return false;
    return Math.abs(na - nb) <= eps;
  }

  function countRegexMatches(text, pattern) {
    try {
      const re = new RegExp(pattern, "g");
      const m = text.match(re);
      return m ? m.length : 0;
    } catch {
      return 0;
    }
  }

  // strip strings/comments so codeIncludes/codeRegex cannot be faked
  function stripStringsAndComments(code, lang = "") {
    let s = String(code ?? "");
    if (lang === "cpp") return s.replace(/"(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*'|\/\/.*|\/\*[\s\S]*?\*\//g, (m) => (m[0] === "/" ? " " : m[0] + m[0]));
    s = s.replace(/#.*$/gm, "");
    s = s.replace(/("""|''')[\s\S]*?\1/g, "");
    s = s.replace(/("([^"\\]|\\.)*")|('([^'\\]|\\.)*')/g, "''");
    return s;
  }

  function detectOutputIssues(gotRaw, expRaw) {
    const hints = [];
    gotRaw = String(gotRaw ?? "");
    expRaw = String(expRaw ?? "");

    const dashVariant = /[–—−]/.test(expRaw) || /[–—−]/.test(gotRaw);
    const aposVariant = /[ʼ’]/.test(expRaw) || /[ʼ’]/.test(gotRaw);
    const nbsp = expRaw.includes("\u00A0") || gotRaw.includes("\u00A0");

    // if friendly matches but raw differs -> typography issue
    if (dashVariant && normalizeText(gotRaw, "friendly") === normalizeText(expRaw, "friendly") && gotRaw !== expRaw) {
      hints.push("⚠️ Різниця лише в тире/мінусі: '-' vs '—/–'. Скопіюй символ з умови або використовуй '-' якщо дозволено.");
    }
    if (aposVariant && normalizeText(gotRaw, "friendly") === normalizeText(expRaw, "friendly") && gotRaw !== expRaw) {
      hints.push("⚠️ Різниця лише в апострофі: \"'\" vs \"ʼ/’\". Скопіюй апостроф з умови або набери інший.");
    }
    if (nbsp) {
      hints.push("⚠️ Є невидимий пробіл (NBSP). Видали пробіли й набери заново.");
    }
    return hints;
  }

  function visualizeWhitespace(s) {
    return String(s ?? "")
      .replace(/\r\n?/g, "\n")
      .replace(/ /g, "·")
      .replace(/\t/g, "⇥")
      .replace(/\n/g, "↵\n");
  }

  function compactWS(s) {
    return String(s ?? "").replace(/\s+/g, "");
  }

async function runTaskTestsSmart(task, code) {
  // «Передбач вивід»: програму не запускаємо, перевіряємо вибір
  if (task.format === "predict") {
    const answer = window.App.taskFormats?.currentAnswer();
    const pass = answer != null && String(answer) === String(task.answer ?? "");
    return {
      allPass: pass,
      exec: { ok: true, stdout: "" },
      results: [{ name: "Відповідь", pass, reason: pass ? "OK" : "Неправильна відповідь", want: "", got: answer ?? "" }]
    };
  }

  // Веб-курс: рендеримо сторінку і перевіряємо її вміст
  if (currentCourse?.lang === "web" && window.App.webRunner) {
    window.App.webRunner.showPreview(code);
    return window.App.webRunner.run(task, code);
  }

  // Pygame й Arduino: програму швидко проганяє рушій, а те, що видно, порівнюють його перевірки (типи pg… та ar…)
  const liveRun = liveLesson() ? await liveLesson().check(task, code) : null;

  const isCpp = currentCourse?.lang === "cpp" && !!window.App.cpp;
  const sample = isCpp && (task.tests || []).find((t) => t.type === "cases")?.cases?.[0]?.input;
  const exec = liveRun ? liveRun.exec : isCpp ? await runCppLive(code, [].concat(sample || [])) : await runPythonSkulpt(code);

  // Програма навіть не запустилась — перевіряти ще нічого
  if (isCpp && exec.compile) return { allPass: false, results: [], exec };

  // Python у браузері не розуміє імен змінних кирилицею — пояснюємо це прямо,
  // бо стандартне «SyntaxError» тут нічого дитині не скаже
  if (!isCpp && !exec.ok && /SyntaxError/i.test(exec.error || "") &&
      /[\u0400-\u04FF]/.test(stripStringsAndComments(code))) {
    exec.error = `CyrillicName: ${exec.error}`;
  }

  const results = [];
  const tests = task.tests || [];
  const rawStdout = String(exec.stdout ?? "");
  const safeCode = stripStringsAndComments(code, isCpp || currentCourse?.lang === "arduino" ? "cpp" : "");

  // ✅ Автовибір: коли треба дивитись raw (лапки / f-string / {var} / escape)
  function shouldUseRaw(t) {
    if (t.checkRaw === true) return true;
    if (t.checkRaw === false) return false;

    const pattern = String(t.pattern ?? "");
    const val = String(t.value ?? "");
    const vals = Array.isArray(t.values) ? t.values.join(" ") : "";

    // якщо перевірка явно про лапки/форматовані рядки — краще raw
    const s = pattern + " " + val + " " + vals;
    return /['"]|\{|\}|\\n|\\t|f['"]/.test(s);
  }

  function targetCodeForTest(t) {
    const raw = String(code ?? "");
    const useRaw = shouldUseRaw(t);
    return useRaw ? raw : safeCode;
  }

  function compactWS(s) {
    return String(s ?? "").replace(/\s+/g, "");
  }

  function countIncludes(haystack, needle) {
    if (!needle) return 0;
    let i = 0, c = 0;
    while (true) {
      const p = haystack.indexOf(needle, i);
      if (p === -1) break;
      c++;
      i = p + needle.length;
    }
    return c;
  }

  for (const t of tests) {
    const type = t.type || "stdoutEquals";
    const name = t.name || type;

    if (liveRun && /^(pg|ar)[A-Z]/.test(type)) {
      results.push(liveRun.results.get(t) || { name, pass: false, reason: "Спершу виправ помилку", want: "", got: "" });
      continue;
    }

    const targetCode = targetCodeForTest(t);
    const targetCodeCompact = compactWS(targetCode);

    // ---------- група stdout ----------
    const stdoutTypes = new Set([
      "stdoutEquals","stdoutOneOf","stdoutRegex","stdoutContainsLines","stdoutUnorderedLines","stdoutNumber"
    ]);

    if (!exec.ok && stdoutTypes.has(type)) {
      results.push({
        name,
        pass: false,
        reason: `Помилка виконання: ${isCpp ? exec.friendly.short : exec.error}`,
        want: t.value ?? "",
        got: rawStdout
      });
      continue;
    }

    if (type === "stdoutEquals") {
      const normalize = t.normalize || "friendly";
      const got = normalizeText(rawStdout, normalize);
      const want = normalizeText(t.value, normalize);
      const pass = got === want;
      const hints = pass ? [] : detectOutputIssues(rawStdout, String(t.value ?? ""));
      results.push({
        name, pass,
        reason: pass ? "OK" : "Вивід не збігається",
        want, got,
        meta: { normalize, hints, gotRaw: rawStdout, wantRaw: String(t.value ?? "") }
      });
      continue;
    }

    // ---------- codeIncludes ----------
    if (type === "codeIncludes") {
      const needle = String(t.value ?? "");
      const pass = targetCodeCompact.includes(compactWS(needle));
      results.push({
        name, pass,
        reason: pass ? "OK" : "У твоєму коді цього поки немає",
        want: needle,
        got: ""
      });
      continue;
    }

    // ✅ NEW: codeNotIncludes
    if (type === "codeNotIncludes") {
      const needle = String(t.value ?? "");
      const pass = !targetCodeCompact.includes(compactWS(needle));
      results.push({
        name, pass,
        reason: pass ? "OK" : "Знайдено заборонений фрагмент",
        want: `NOT ${needle}`,
        got: ""
      });
      continue;
    }

    // ✅ NEW: codeIncludesAll (масив)
    if (type === "codeIncludesAll") {
      const values = Array.isArray(t.values) ? t.values : [];
      const missing = values.filter(v => !targetCodeCompact.includes(compactWS(v)));
      const pass = missing.length === 0;
      results.push({
        name, pass,
        reason: pass ? "OK" : "Не всі фрагменти знайдено",
        want: values.join(" + "),
        got: missing.length ? `missing: ${missing.join(", ")}` : ""
      });
      continue;
    }

    // ✅ NEW: codeOneOfIncludes (хоч один)
    if (type === "codeOneOfIncludes") {
      const values = Array.isArray(t.values) ? t.values : [];
      const pass = values.some(v => targetCodeCompact.includes(compactWS(v)));
      results.push({
        name, pass,
        reason: pass ? "OK" : "Не знайдено жодного з дозволених варіантів",
        want: values.join("  або  "),
        got: ""
      });
      continue;
    }

    // ✅ NEW: codeCountIncludes (рахує кількість входжень)
    if (type === "codeCountIncludes") {
      const needle = compactWS(String(t.value ?? ""));
      const cnt = countIncludes(targetCodeCompact, needle);
      const min = t.min ?? 1;
      const max = t.max ?? Infinity;
      const pass = cnt >= min && cnt <= max;
      results.push({
        name, pass,
        reason: pass ? "OK" : "Кількість входжень не підходить",
        want: (max === Infinity ? `щонайменше ${min}` : `від ${min} до ${max}`),
        got: String(cnt)
      });
      continue;
    }

    // ---------- codeRegex ----------
    if (type === "codeRegex" && t.flags === "g") {
      const cnt = countRegexMatches(targetCode, t.pattern);
      const min = t.min !== undefined ? t.min : (t.max !== undefined ? 0 : 2);
      const max = t.max !== undefined ? t.max : Infinity;
      const pass = cnt >= min && cnt <= max;

      let reason = "OK";
      if (!pass) {
        if (cnt < min) reason = `Потрібно мінімум ${min} співпадінь`;
        else reason = `Забагато співпадінь (максимум ${max})`;
      }

      results.push({
        name, pass, reason,
        want: min === max ? `рівно ${min}` : (max === Infinity ? `щонайменше ${min}` : `від ${min} до ${max}`),
        got: String(cnt)
      });
      continue;
    }

    if (type === "codeRegex") {
      const pass = regexTest(targetCode, t.pattern, t.flags || "m");
      results.push({
        name, pass,
        reason: pass ? "OK" : "Код не відповідає шаблону",
        want: `/${t.pattern}/${t.flags || "m"}`,
        got: ""
      });
      continue;
    }

    // ---------- cases: запуск з різними вводами ----------
    if (type === "cases") {
      const cases = Array.isArray(t.cases) ? t.cases : [];
      const normalize = t.normalize || "friendly";

      for (const c of cases) {
        if (_stopRequested) break;

        const inputs = Array.isArray(c.input) ? c.input : (c.input == null ? [] : [c.input]);
        const shownInput = inputs.length ? inputs.map((v) => v === "" ? "Enter" : v).join(isCpp ? " ⏎ " : ", ") : "";
        const shownRandom = Array.isArray(c.random) && c.random.length ? `🎲 ${c.random.join(", ")}` : "";
        const caseName = c.name || [name, [shownInput && `ввід ${shownInput}`, shownRandom].filter(Boolean).join(" · ")].filter(Boolean).join(": ");

        const r = isCpp
          ? await window.App.cpp.run(code, { input: inputs, limitMs: 3000 })
          : await runPythonSilent(code, inputs, 3000, Array.isArray(c.random) ? c.random : null);
        const got = normalizeText(r.stdout, normalize);
        const want = normalizeText(c.output, normalize);

        // Програма має прочитати рівно стільки даних, скільки дав тест:
        // інакше, наприклад, цикл без повторів пройшов би перевірку
        let reason = "OK";
        let pass = r.ok && got === want && !r.askedTooMuch && !r.unusedInputs && !r.unusedRandom;
        if (!r.ok && /FakeRandom: randint/.test(r.error)) reason = "Випадкове число вийшло за межі: перевір межі в randint()";
        else if (!r.ok && /FakeRandom: забагато/.test(r.error)) reason = "Програма бере більше випадкових чисел, ніж потрібно";
        else if (!r.ok) reason = `Помилка виконання: ${explainError(r).short}`;
        else if (isCpp && !pass && r.starved && c.output) reason = "Програма читає більше даних, ніж їй дали";
        else if (r.unusedRandom) reason = "Програма бере менше випадкових чисел, ніж потрібно (кидок поза циклом?)";
        else if (r.askedTooMuch) reason = "Програма просить більше даних, ніж має (цикл не зупинився?)";
        else if (r.unusedInputs) reason = `Програма прочитала не всі дані: лишилось ${r.unusedInputs}`;
        else if (!pass) reason = "Вивід не збігається";

        // Підказку (наприклад, «число не вмістилося в int») дав прихований приклад — покажемо її теж
        if (isCpp && !pass && r.notes?.length && !exec.notes?.length) exec.notes = r.notes;
        results.push({ name: caseName, pass, reason, want, got: r.ok ? got : r.stdout });
      }
      continue;
    }

    // default
    results.push({ name, pass: true, reason: "OK", want: "", got: "" });
  }

  // «Допиши код»: усі пропуски мають бути заповнені
  if (task.format === "fill" && /___/.test(code)) {
    results.unshift({ name: "Усі пропуски ___ заповнено", pass: false, reason: "У коді ще є ___", want: "", got: "" });
  }

  const allPass = results.length ? results.every(r => r.pass) : true;
  return { allPass, results, exec };
}


function explainPythonError(rawError = "") {
  const error = String(rawError || "");

  if (/^CyrillicName/.test(error)) {
    return {
      short: "Назва змінної написана українськими літерами.",
      help: "Python у цьому порталі розуміє назви змінних лише латиницею.",
      tip: "Перейменуй змінну англійськими літерами: імʼя → name, вік → age. Текст у лапках може бути будь-яким."
    };
  }

  // Зациклення — найпоширеніша причина зупинки програми на уроці.
  // Skulpt повідомляє про це технічно, тому перекладаємо першою чергою.
  if (/execution.*timed?\s*out|TimeLimitError|too long/i.test(error)) {
    return {
      short: "Програма виконувалась надто довго і була зупинена.",
      help: "Найчастіше так буває, коли цикл ніколи не закінчується.",
      tip: "Перевір, чи змінюється всередині циклу те, від чого залежить умова. Наприклад, у while count <= 3 має бути count += 1."
    };
  }

  if (/ZeroDivisionError|division by zero/i.test(error)) {
    return {
      short: "Ділення на нуль.",
      help: "На нуль ділити не можна — навіть Python цього не вміє.",
      tip: "Перевір, що стоїть після / або // у рядку з помилкою."
    };
  }

  if (/TypeError/i.test(error) && /str/i.test(error) && /int|float/i.test(error)) {
    return {
      short: "Текст і число не можна просто додати.",
      help: "Схоже, ти поєднуєш текст із числом. Памʼятай: input() завжди повертає текст.",
      tip: "Перетвори текст на число через int() або float() — або число на текст через str()."
    };
  }

  if (/ValueError/i.test(error) && /invalid literal|could not convert/i.test(error)) {
    return {
      short: "Це не схоже на число.",
      help: "int() чи float() отримали текст, який не можна перетворити на число (наприклад, «abc», а для int() — і «3.5»).",
      tip: "Введи число. Для дробових чисел використовуй float(), а не int()."
    };
  }

  if (/IndexError/i.test(error)) {
    return {
      short: "Такого номера немає.",
      help: "Ти просиш літеру або елемент списку, якого немає. Рахуємо з нуля, тож останній номер на один менший за довжину.",
      tip: "Останній елемент можна взяти через [-1]."
    };
  }

  if (/AttributeError/i.test(error)) {
    return {
      short: "Після крапки стоїть команда, якої тут немає.",
      help: "Може бути описка в назві команди або в змінній дані іншого типу, ніж ти думаєш.",
      tip: "Перевір, чи правильно написано команду після крапки."
    };
  }

  if (/TypeError/i.test(error) && /item assignment/i.test(error)) {
    return {
      short: "Літеру в тексті не можна замінити.",
      help: "Готовий текст у Python не змінюється. Можна лише зібрати новий.",
      tip: "Склей нове слово: потрібна літера + решта зі зрізу, наприклад \"Л\" + word[1:]."
    };
  }

  if (/TypeError/i.test(error)) {
    return {
      short: "Ця дія не підходить для такого типу даних.",
      help: "Python не може виконати операцію з цими значеннями.",
      tip: "Подивись на рядок з помилкою: які там типи — текст, число, список?"
    };
  }

  if (/RecursionError|maximum recursion/i.test(error)) {
    return {
      short: "Забагато вкладених викликів.",
      help: "Схоже, функція викликає саму себе без умови зупинки.",
      tip: "Перевір, чи є в рекурсії випадок, коли вона припиняється."
    };
  }

  if (/IndentationError:\s*unexpected indent/i.test(error)) {
    return {
      short: "Зайвий відступ на початку рядка.",
      help: "Схоже, перед командою стоїть зайвий пробіл або Tab.",
      tip: "Для простих команд на кшталт print(), input() або x = 5 рядок має починатися від самого лівого краю."
    };
  }

  if (/IndentationError:\s*expected an indented block/i.test(error)) {
    return {
      short: "Після двокрапки потрібен відступ.",
      help: "Після if, for, while, def та інших конструкцій із двокрапкою наступний рядок має бути з відступом.",
      tip: "Перевір рядок після двокрапки (:)."
    };
  }

  if (/IndentationError:\s*unindent does not match any outer indentation level/i.test(error)) {
    return {
      short: "Неправильні відступи в блоці коду.",
      help: "У різних рядках, схоже, змішані різні відступи або їхня кількість не збігається.",
      tip: "Спробуй вирівняти всі відступи однаково."
    };
  }

  if (/SyntaxError/i.test(error) && /EOF/i.test(error)) {
    return {
      short: "Рядок не завершено.",
      help: "Швидше за все, десь не вистачає лапки, дужки або іншого закриваючого символу.",
      tip: "Перевір лапки, круглі дужки та коми."
    };
  }

  if (/SyntaxError/i.test(error)) {
    return {
      short: "Синтаксична помилка в коді.",
      help: "Python не зміг прочитати один із рядків.",
      tip: "Перевір лапки, дужки, двокрапки та правильність написання команди."
    };
  }

  if (/NameError/i.test(error)) {
    return {
      short: "Використано невідоме ім'я.",
      help: "Швидше за все, є помилка в назві змінної або команди.",
      tip: "Перевір, чи правильно написано print, input або назву змінної."
    };
  }

  return {
    short: "Програма зупинилась через помилку Python.",
    help: "Подивись на технічне повідомлення нижче.",
    tip: "Виправ помилку і спробуй ще раз."
  };
}


/** Python каже лише «bad input» і часто не той рядок. Якщо причину видно з коду — називаємо її точно */
function explainExactly(exec, code) {
  const why = window.App.pyErrors.explain(exec.error, code, exec.errorLine);
  if (why) { exec.friendly = why; exec.errorLine = why.line || exec.errorLine; }
}

/**
 * Звіт: спершу одна головна причина, поруч «моє» і «має бути», а пройдені пункти — одним рядком.
 */
function buildTerminalReport({ exec, results = [] }) {
  const failed = results.filter((r) => !r.pass);
  const passed = results.filter((r) => r.pass);
  const line = (icon, text) => `<strong><i class="${icon}"></i> ${text}</strong>`;

  // C++ мовчить про «=» замість «==» чи завелике число — підказуємо самі
  const notes = (exec.notes || []).map((n) => `<div class="rp-card note"><p class="rp-tip"><i class="ri-lightbulb-flash-line"></i> ${escapeHtml(n.text)}</p></div>`).join("");

  if (!exec.ok) {
    const f = explainError(exec);
    return `<div class="rp">
      <div class="rp-card bad">
        ${line("ri-close-circle-fill", escapeHtml(f.short) + (exec.errorLine ? ` <span class="rp-line">рядок ${exec.errorLine}</span>` : ""))}
        ${f.help ? `<p>${escapeHtml(f.help)}</p>` : ""}
        ${f.tip ? `<p class="rp-tip"><i class="ri-lightbulb-flash-line"></i> ${escapeHtml(f.tip)}</p>` : ""}
        ${exec.friendly ? "" : `<details><summary>Що сказав Python</summary><code>${escapeHtml(exec.error)}</code></details>`}
      </div>
      ${notes}
    </div>`;
  }

  if (!failed.length) {
    return `<div class="rp"><div class="rp-sum ok"><i class="ri-checkbox-circle-fill"></i> Усе правильно — можна йти далі</div>
      ${notes}
      <div class="rp-done">${passed.map((r) => line("ri-checkbox-circle-fill", escapeHtml(r.name))).join("")}</div></div>`;
  }

  let compared = false; // порівняння показуємо лише для першої невдачі, щоб не губитись
  const cards = failed.map((r) => {
    const isOutput = r.meta?.gotRaw !== undefined || r.reason === "Вивід не збігається";
    let body = "";
    if (isOutput && !compared) {
      compared = true;
      body = window.App.lessonUi.compare(r.got, r.want);
    } else if (!isOutput) {
      const want = String(r.want ?? "");
      const isPattern = /^\/.*\/[a-z]*$/s.test(want);        // шаблон перевірки учневі нічого не скаже
      const extra = want.startsWith("NOT ") ? want.slice(4) : ""; // такого в коді бути не повинно
      body = `<p>${isPattern ? "Цього у твоєму коді поки немає" : escapeHtml(r.reason || "")}</p>`
        + (extra ? `<p>Прибери: <code class="bad">${escapeHtml(extra)}</code></p>` : "")
        + (want && !isPattern && !extra ? `<p>Треба: <code class="good">${escapeHtml(want)}</code></p>` : "")
        + (String(r.got ?? "") ? `<p>Зараз: <code class="bad">${escapeHtml(String(r.got))}</code></p>` : "");
    }
    const hints = (r.meta?.hints || []).map((h) => `<p class="rp-tip"><i class="ri-lightbulb-flash-line"></i> ${escapeHtml(h)}</p>`).join("");
    const title = r.meta?.gotRaw !== undefined ? "Вивід поки інший" : r.name;
    return `<div class="rp-card">${line("ri-close-circle-fill", escapeHtml(title))}${body}${hints}${r.meta?.view || ""}</div>`; // view — готові смужки «має бути / у тебе» з ar-checks.js
  }).join("");

  return `<div class="rp">
    <div class="rp-sum">Пройдено ${passed.length} з ${results.length}</div>
    ${notes}
    ${cards}
    ${passed.length ? `<div class="rp-done">${passed.map((r) => line("ri-checkbox-circle-fill", escapeHtml(r.name))).join("")}</div>` : ""}
  </div>`;
}

  // ===========================
  // Settings modal
  // ===========================
  function openSettings() {
    showSettings();
  }

  function closeSettings() {
    const overlay = $("settingsOverlay");
    overlay && overlay.classList.remove("active");
  }

  function openLevelPicker(courseId, onDone) {
    // Попап більше не показуємо — у тебе вже є вбудовані картки на цій сторінці
    toast("🎚️ Рівень обирається у блоці «Обери складність курсу».");
  
    // якщо ми вже на сторінці курсу — просто скролимо до блоку
    setTimeout(() => {
      const el = document.querySelector(".level-selector-inline");
      el?.scrollIntoView({ behavior: "smooth", block: "start" });
    }, 50);
  
    // щоб не ламати стару логіку викликів
    if (typeof onDone === "function") onDone();
  }
  
  // ===========================
  // Typing effect (home)
  // ===========================
  const typingWords = [
    'print("Hello, Python Academy!")',
    'for i in range(1, 4): print(i)',
    'if x > 5: print("big")',
    'name="Оля"; print(f"Привіт, {name}!")'
  ];
  let tIndex = 0, tDir = 1, tSub = "";
  function typingTick() {
    const el = $("typedText");
    if (!el) return;
    const w = typingWords[tIndex % typingWords.length];

    if (tDir === 1) {
      tSub = w.slice(0, tSub.length + 1);
      el.textContent = tSub;
      if (tSub.length === w.length) {
        tDir = -1;
        setTimeout(typingTick, 900);
        return;
      }
      setTimeout(typingTick, 34);
    } else {
      tSub = w.slice(0, tSub.length - 1);
      el.textContent = tSub;
      if (tSub.length === 0) { tDir = 1; tIndex++; }
      setTimeout(typingTick, 20);
    }
  }




let myCodeMirror = null;
  // ===========================
  // Lesson render
  // ===========================
  /**
   * Кнопка "🆘 Не виходить — покажу вчителю".
   *
   * Показується тільки коли:
   *   • задача обовʼязкова (ядро);
   *   • ще не виконана;
   *   • учень уже зробив кілька спроб.
   *
   * Останнє важливе: якщо показати її одразу, частина дітей натисне
   * її замість того, щоб спробувати. Хай спершу попрацюють.
   */
  const DEBT_BUTTON_MIN_ATTEMPTS = 3;

  function ensureDebtStyles() {
    if (document.getElementById("debtBtnStyles")) return;

    const style = document.createElement("style");
    style.id = "debtBtnStyles";
    style.textContent = `
      .debt-btn {
        display: flex;
        align-items: center;
        gap: 10px;
        width: 100%;
        margin-top: 14px;
        padding: 13px 16px;
        border-radius: 14px;
        border: 1px solid rgba(251,191,36,.35);
        background: rgba(251,191,36,.08);
        color: var(--ink-amber);
        font-weight: 800;
        font-size: 14px;
        font-family: inherit;
        cursor: pointer;
        text-align: left;
        transition: background .15s ease, border-color .15s ease, transform .1s ease;
      }
      .debt-btn:hover {
        background: rgba(251,191,36,.16);
        border-color: rgba(251,191,36,.6);
      }
      .debt-btn:active { transform: scale(.99); }
      .debt-btn__emoji { font-size: 20px; line-height: 1; }
      .debt-btn__text { display: flex; flex-direction: column; gap: 2px; }
      .debt-btn__sub {
        font-size: 11px;
        font-weight: 600;
        color: var(--text-dim);
        opacity: .9;
      }
      .debt-btn--done {
        border-color: rgba(148,163,184,.3);
        background: rgba(148,163,184,.08);
        color: var(--text-dim);
        cursor: default;
      }
      .debt-btn--done:hover {
        background: rgba(148,163,184,.08);
        border-color: rgba(148,163,184,.3);
      }
    `;
    document.head.appendChild(style);
  }

  function renderDebtButton({ id, ref, course, mod, task }) {
    ensureDebtStyles();

    const host = $("lessonTask")?.parentElement;
    if (!host) return;

    let btn = $("btnTaskDebt");
    if (!btn) {
      btn = document.createElement("button");
      btn.id = "btnTaskDebt";
      btn.type = "button";
      host.prepend(btn); // нагорі — щоб побачив той, хто застряг
    }

    const done = !!completionState(id);
    const active = hasActiveDebt(id);
    const tries = getAttempts(id);

    // ховаємо: не ядро, вже виконано, або ще замало спроб
    if (!ref.core || done || (!active && tries < DEBT_BUTTON_MIN_ATTEMPTS)) {
      btn.style.display = "none";
      return;
    }

    btn.style.display = "flex";

    if (active) {
      btn.className = "debt-btn debt-btn--done";
      btn.disabled = true;
      btn.innerHTML = `
        <span class="debt-btn__emoji">📌</span>
        <span class="debt-btn__text">
          <span>Учитель бачить, що тут потрібна допомога</span>
          <span class="debt-btn__sub">Можеш повернутись до цієї задачі будь-коли</span>
        </span>
      `;
      return;
    }

    btn.className = "debt-btn";
    btn.disabled = false;
    btn.innerHTML = `
      <span class="debt-btn__emoji">🆘</span>
      <span class="debt-btn__text">
        <span>Не виходить — покажу вчителю</span>
        <span class="debt-btn__sub">XP не втратиш. Підеш далі, а сюди повернешся пізніше</span>
      </span>
    `;

    btn.onclick = () => {
      if (!confirm("Показати вчителю, що ця задача складна?\n\nТи нічого не втрачаєш — підеш далі, а повернутись зможеш будь-коли.")) return;

      addDebt(id, "manual");
      refreshNextBtn();
      renderDebtButton({ id, ref, course, mod, task });
      toast("📌 Позначено. Можеш іти далі");

      if (String(course.id) !== "practice") {
        renderSidebarModuleTasks(course.id, mod.id, ref.taskId);
      }
    };
  }

  function renderLesson(courseId, moduleId, taskIdParam) {
let course = DB.find(c => c.id === courseId);
let mod = course?.modules.find(m => m.id === moduleId);

// ПІДТРИМКА PRACTICE_DB
if ((!course || !mod) && String(courseId) === "practice") {
  const practiceModule = (window.PRACTICE_DB || []).find(
    (item) => String(item.id) === String(moduleId)
  );

  if (practiceModule) {
    course = {
      id: "practice",
      title: "Практикум",
      modules: [practiceModule]
    };
    mod = practiceModule;
  }
}

// запасний варіант на майбутнє:
// якщо practice колись стане курсом з modules
if (!course || !mod) {
  const practiceCourse = (window.PRACTICE_DB || []).find(
    (item) => String(item.id) === String(courseId)
  );
  const nestedPracticeModule = practiceCourse?.modules?.find(
    (item) => String(item.id) === String(moduleId)
  );

  if (practiceCourse && nestedPracticeModule) {
    course = {
      id: practiceCourse.id,
      title: practiceCourse.title || "Практикум",
      modules: practiceCourse.modules || []
    };
    mod = nestedPracticeModule;
  }
}


  const refs = listTasks(courseId, moduleId);

  // Задачу шукаємо за стабільним id.
  // Якщо в посиланні опинилось число — беремо задачу за позицією (сумісність).
  let ref = refs.find(r => String(r.taskId) === String(taskIdParam));
  if (!ref && /^\d+$/.test(String(taskIdParam))) {
    ref = refs[Number(taskIdParam)];
  }
  if (!ref) ref = refs[0];

  // Це завдання видав учитель?
  const activeAuto = state.activeAutoAssignment || null;
  const isAssignedAutoTask =
    !!activeAuto && !!ref &&
    String(activeAuto.assignmentId || "").trim() !== "" &&
    String(activeAuto.courseId) === String(courseId) &&
    String(activeAuto.moduleId) === String(moduleId) &&
    (
      String(activeAuto.taskId || "") === String(ref.taskId) ||
      (activeAuto.taskId == null && Number(activeAuto.taskIndex) === Number(ref.index))
    );

  // Для practice не відправляємо на /course/practice,
  // бо такого "курсу" в звичайній DB немає.
  // Видане вчителем завдання відкривається й тоді, коли до його модуля учень ще не дійшов
  // (але не під час фокуса уроку: тоді клас працює лише в одному модулі)
  if (course && mod && String(courseId) !== "practice" && !canOpenModule(courseId, moduleId)
      && !(isAssignedAutoTask && !state.user?.focusModule)
      && !(ref && levelsApi.isExamTask(courseId, moduleId, ref.taskId))) {
    toast("🔒 Цей модуль поки заблокований");
    goto(`/course/${courseId}`);
    return;
  }

  if (!course || !mod || !ref) {
    toast("Урок не знайдено");
    goto("/home");
    return;
  }

  const task = ref.task;
  const taskId = ref.taskId;
  const idx = ref.index;

  let isTeacherPreview = false;

try {
  const rawPreview = sessionStorage.getItem("teacher_auto_preview");
  if (rawPreview) {
    const preview = JSON.parse(rawPreview);

    isTeacherPreview =
      String(preview?.courseId || "") === String(courseId) &&
      String(preview?.moduleId || "") === String(moduleId) &&
      (
        String(preview?.taskId || "") === String(taskId) ||
        (preview?.taskId == null && Number(preview?.taskIndex) === Number(idx))
      );
  }
} catch {}

    if (!canOpenTask(courseId, moduleId, taskId)) {
      const firstOpen = refs.find(r => canOpenTask(courseId, moduleId, r.taskId));
      toast("🔒 Це завдання тимчасово заблоковане вчителем");
      if (firstOpen && firstOpen.taskId !== taskId) {
        goto(`/lesson/${courseId}/${moduleId}/${firstOpen.taskId}`);
     } else {
  if (String(courseId) === "practice") {
    goto("/home");
  } else {
    goto(`/course/${courseId}`);
  }
}
      return;
    }

    currentCourse = course;
    currentModule = mod;
    currentTaskIndex = idx;

    if (course.lang === "game") {
      return renderGame({ course, mod, ref, refs, isTeacherPreview, assigned: isAssignedAutoTask ? activeAuto : null });
    }

    setActiveView(viewLesson);
    // Нове завдання починається згори — з пояснення, а не з місця, де закінчилось попереднє
    const place = uid(course.id, mod.id, task.id);
    if (viewLesson.dataset.task !== place) { viewLesson.dataset.task = place; viewLesson.scrollTop = 0; }

    $("breadcrumbs").innerHTML =
      `<span class="crumb" data-crumb-home style="cursor:pointer">Головна</span> / ` +
      `<span class="crumb" data-crumb-course style="cursor:pointer">${escapeHtml(course.title)}</span> / ` +
      `${escapeHtml(mod.title)}`;

    $("lessonTitle").innerText = task.title;
    $("lessonContent").innerHTML = task.theory || "";
 // === ПІДСВІТКА КОДУ В ТЕОРІЇ ===
    const currentTheme = state.settings.theme === "light" ? "default" : "dracula";
    const editorMode = { web: "htmlmixed", cpp: "text/x-c++src", arduino: "text/x-c++src" }[course?.lang] || "python";
    
    $("lessonContent").querySelectorAll('.code-box').forEach(box => {
      // 1. Правильно дістаємо текст (зберігаємо твої <br> як нові рядки)
      let codeText = box.innerHTML.replace(/<br\s*\/?>/gi, '\n');
      let temp = document.createElement("div");
      temp.innerHTML = codeText;
      codeText = (temp.textContent || temp.innerText || "").trim();

      // 2. Очищаємо блок і вішаємо клас теми
      box.innerHTML = "";
      box.classList.add(`cm-s-${currentTheme}`); // Додаємо тему для синтаксису

      // 3. Фарбуємо код
      if (window.CodeMirror && typeof CodeMirror.runMode === "function") {
        CodeMirror.runMode(codeText, editorMode, box);
      } else {
        box.textContent = codeText;
      }
    });
    $("lessonTask").innerHTML = task.desc || "";
    $("lessonExpected").textContent = task.expected || "(немає)";

    const kind = task.kind || "practice";
    const formatLabel = window.App.taskFormats?.label(task);
    const kindText = formatLabel && kind === "practice" ? formatLabel : kindLabel(kind);
    $("badgeKind").textContent = kindText;

    const id = uid(course.id, mod.id, taskId);
    const tries = getAttempts(id);
    $("badgeAttempts").textContent = `Спроби: ${Math.min(tries, DEBT_ATTEMPTS)}/${DEBT_ATTEMPTS}`;

    $("badgeNoXP").style.display = isSpoiled(id) ? "inline-flex" : "none";

    // Позначка "обовʼязкова задача" в заголовку
    const kindBadge = $("badgeKind"), end = { quiz: "а", final: "а", boss: "ий" }[kind] || "е"; // завдання — обовʼязкове, підсумкова — обовʼязкова
    if (kindBadge && ref.core) {
      kindBadge.textContent = `${kindText} • обовʼязков${end}`;
    } else if (kindBadge && String(course.id) !== "practice") {
      kindBadge.textContent = `${kindText} • додатков${end} (+XP)`;
    }

    // hint
    $("hintBox").innerHTML = task.hint || "";
    $("hintBox").style.display = task.hint ? "block" : "none";

    // solution availability + button behavior
    const solBox = $("solutionBox");
    const solPre = $("solutionPre");

    // Кнопки "Показати рішення" не було в HTML — створюємо її сама раз.
    let btnShowSol = $("btnShowSolution");
    if (!btnShowSol && solBox) {
      btnShowSol = document.createElement("button");
      btnShowSol.id = "btnShowSolution";
      btnShowSol.className = "btn-chip";
      btnShowSol.style.marginTop = "10px";
      btnShowSol.innerHTML = `<i class="ri-lightbulb-flash-line"></i> Показати рішення (без XP)`;
      solBox.appendChild(btnShowSol);
    }

    const available = tries >= DEBT_ATTEMPTS;
    const spoiled = isSpoiled(id);

    if (spoiled) {
      solBox.style.display = "block";
      solPre.textContent = task.solution || task.hint || "# (немає рішення)";
      if (btnShowSol) btnShowSol.style.display = "none";
    } else if (available) {
      solBox.style.display = "block";
      solPre.textContent = `Рішення доступне після ${DEBT_ATTEMPTS} спроб. Натисни кнопку нижче, щоб відкрити (буде без XP).`;
      if (btnShowSol) btnShowSol.style.display = "inline-flex";
    } else {
      solBox.style.display = "none";
      if (btnShowSol) btnShowSol.style.display = "none";
    }

    if (btnShowSol) {
      btnShowSol.onclick = () => {
        setSpoiled(id);
        $("badgeNoXP").style.display = "inline-flex";
        solPre.textContent = task.solution || task.hint || "# (немає рішення)";
        btnShowSol.style.display = "none";
        toast("🧩 Рішення відкрито — ця задача буде без XP");
      };
    }

    // ===========================
    // Кнопка "Не виходить" (борг)
    // ===========================
    renderDebtButton({ id, ref, course, mod, task });

    // exam warning (no locks)
    const warn = $("examWarnBox");
    const isExam = (kind === "quiz" || kind === "final");
    const moduleDone = isModuleCompleted(courseId, moduleId);
    if (isExam && !moduleDone) {
      const mp = moduleProgress(courseId, moduleId);
      warn.style.display = "block";
      warn.innerHTML = `⚠️ <b>${escapeHtml(kindLabel(kind))}</b>: у модулі ще не закрите ядро (${mp.coreDone}/${mp.coreTotal} обовʼязкових).
      Ти можеш проходити зараз, але рекомендовано спочатку завершити обовʼязкові завдання.`;
    } else {
      warn.style.display = "none";
    }

    // editor / terminal init
    // ===========================
    // EDITOR INIT (CodeMirror)
    // ===========================
    // Учень пішов із завдання, поки програма ще чекала на дані: зупиняємо її,
    // інакше кнопка в новому завданні лишалась би «Зупинити» і не запускала нічого
    if ($("btnRun").dataset.running === "1") {
      requestStopRun();
      stopRunClock();
      _runId++;
      $("btnRun").dataset.running = "0";
      $("btnRun").innerHTML = `<i class="ri-play-fill"></i> Запустити`;
    }

    const terminal = $("terminal");
    const status = $("termStatus");
    if (status) status.textContent = "Ready";
    termSet(">>> Готовий до запуску. Натисни «Запустити».");
    setReport(emptyReportHtml());
    switchTermTab("terminal");

    // Якщо редактор ще не створено - створюємо
    if (!myCodeMirror) {
      myCodeMirror = CodeMirror.fromTextArea($("codeEditor"), {
        mode: "python",
        theme: state.settings.theme === "light" ? "default" : "dracula",
        lineNumbers: true,
        indentUnit: 4,
        tabSize: 4,
        indentWithTabs: false,
        autoCloseBrackets: true,

        // Поведінка, звична за професійними редакторами
        styleActiveLine: true,        // підсвітка поточного рядка
        matchBrackets: true,          // парна дужка підсвічується
        showCursorWhenSelecting: true,
        lineWrapping: true,
        smartIndent: true,

        extraKeys: {
          "Ctrl-Enter": () => $("btnRun").click(),
          "Cmd-Enter": () => $("btnRun").click(),

          // Tab вставляє 4 пробіли, а не символ табуляції —
          // Python до цього чутливий
          Tab: (cm) => {
            if (window.App.webRunner?.expandAbbr(cm)) return;
            if (cm.somethingSelected()) cm.indentSelection("add");
            else cm.replaceSelection(" ".repeat(cm.getOption("indentUnit") || 4), "end");
          },
          "Shift-Tab": (cm) => cm.indentSelection("subtract"),

          // Коментування рядка, як у VS Code
          "Ctrl-/": (cm) => toggleComment(cm),
          "Cmd-/": (cm) => toggleComment(cm),

          // Дублювання рядка
          "Shift-Alt-Down": (cm) => duplicateLine(cm)
        }
      });
    }

// Завантажуємо фінальне рішення (якщо є), або чернетку
// 1. Формуємо код, який треба показати
    const pastSolution = progressApi.getSolution(id);
    const draft = getDraft(id);
    // Наскрізний проєкт: стартовий код — власне рішення з попереднього етапу
    // (starterFrom: "модуль/завдання" у тому ж курсі)
    const inherited = task.starterFrom
      ? progressApi.getSolution(`${course.id}__${String(task.starterFrom).replace("/", "__")}`)
      : undefined;
    const starter = String(inherited ?? task.starter ?? "");
    const codeToShow = pastSolution !== undefined ? pastSolution : (draft || starter);

    // 2. Якщо вже був обробник автозбереження — правильно його видаляємо!
    if (myCodeMirror._currentChangeHandler) {
      myCodeMirror.off("change", myCodeMirror._currentChangeHandler);
    }

    // 3. Вставляємо код завдання у редактор
    myCodeMirror.setValue(codeToShow);

    const savedBadge = $("badgeSaved");
    if (savedBadge) {
      savedBadge.textContent = draft ? "Збережено" : "";
    }

    // 4. Створюємо іменований обробник (щоб потім його можна було видалити)
    myCodeMirror._currentChangeHandler = (cm, changeObj) => {
      // Ігноруємо штучну зміну (коли код просто підвантажується через setValue)
      if (changeObj.origin === "setValue") return; 

      // Учень почав правити — підсвітка помилки більше не актуальна
      clearErrorLine();

      if (savedBadge) { savedBadge.textContent = "Зберігаю…"; savedBadge.style.opacity = "1"; }
      clearTimeout(myCodeMirror._autosaveTimer);
      const typed = cm.getValue(); // саме цей код: за 350 мс учень міг уже відкрити інше завдання
      myCodeMirror._autosaveTimer = setTimeout(() => {
        setDraft(id, typed);
        if (savedBadge) { savedBadge.textContent = "Збережено"; savedBadge.style.opacity = "1"; }
      }, 350);
    };

    // 5. Вішаємо новий правильний обробник
    myCodeMirror.on("change", myCodeMirror._currentChangeHandler);

    // 6. Тип задачі: передбач вивід, збери з рядків тощо
    // 7. Курс: Python чи веб (редактор HTML і перегляд сторінки)
    window.App.webRunner?.mountLesson({
      lang: course?.lang || "py",
      task,
      cm: myCodeMirror,
      ensureTabs: ensureTerminalTabs,
      switchTab: switchTermTab
    });

    // 8. Курси з живим вікном поруч із кодом: Pygame — гра, Arduino — плата
    const live = liveLesson(course);
    $("ws")?.classList.toggle("is-pg", !!live); $("ws")?.classList.toggle("has-free", !!live && task.sample === false);
    if ($("ws")) $("ws").dataset.lang = course?.lang || "py";
    Object.entries(liveLessons()).forEach(([lang, l]) => l?.mount({ on: course?.lang === lang, task, cm: myCodeMirror, theme: currentTheme }));

    window.App.taskFormats?.mount({
      task,
      done: !!completionState(id),
      solution: pastSolution,
      cm: myCodeMirror,
      theme: currentTheme,
      mode: editorMode,
      run: () => $("btnRun").click(),
      saveDraft: (code) => setDraft(id, code)
    });

    // buttons
    $("btnClear").onclick = () => {
      if (!confirm(starter ? "Повернути початковий код задачі?" : "Очистити редактор?")) return;
      myCodeMirror.setValue(starter);
      setDraft(id, "");
      if (savedBadge) savedBadge.textContent = "";
      termSet(">>> Редактор очищено.");
      toast("🧼 Очищено");
    };

    window.App.lessonUi?.open({
      key: id,
      started: !!(draft || pastSolution !== undefined || tries || completionState(id)),
      exam: kind !== "practice",
      web: course?.lang === "web" || !!live, // код і вікно поруч
      hasHint: !!task.hint,
      activeId: taskId,
      rows: refs.map((r) => ({
        taskId: r.taskId, title: r.task.title, core: r.core, done: !!completionState(r.key), debt: hasActiveDebt(r.key),
        locked: !canOpenTask(courseId, moduleId, r.taskId)
      })),
      onPick: (tid) => goto(`/lesson/${course.id}/${mod.id}/${tid}`)
    });
    $("btnClear").querySelector("span").textContent = starter ? "Спочатку" : "Очистити";
    $("btnClear").title = starter ? "Повернути початковий код" : "Очистити редактор";

if (isAssignedAutoTask) {
  $("btnPrev").style.display = "none";
  $("btnNext").style.display = "none";
  $("btnNext").classList.remove("unlocked");
} else {
  $("btnPrev").style.display = "";
  $("btnNext").style.display = "";

  $("btnPrev").onclick = () => {
    if (idx > 0) goto(`/lesson/${course.id}/${mod.id}/${refs[idx - 1].taskId}`);
    else {
      if (String(course.id) === "practice") {
        goto("/home");
      } else {
        goto(`/course/${course.id}`);
      }
    }
  };

  // Додаткову задачу можна пропустити — одразу до наступної обовʼязкової.
  // Обовʼязкову — лише розвʼязати або позначити «Не виходить».
  const isOptional = !ref.core && String(course.id) !== "practice";
  const isPassed = () => !!completionState(id) || hasActiveDebt(id);

  refreshNextBtn = () => {
    const btn = $("btnNext");
    const passed = isPassed();
    const skip = isOptional && !passed;

    btn.classList.toggle("unlocked", passed || isOptional);
    btn.textContent = skip ? "Пропустити ➔" : "Далі →";
    btn.title = skip
      ? "Це додаткова задача — її можна пропустити й повернутись пізніше"
      : passed ? "" : "Обовʼязкова задача: розвʼяжи її або натисни «Не виходить»";
  };

  $("btnNext").onclick = () => {
    if (!$("btnNext").classList.contains("unlocked")) return;

    let target = refs[idx + 1] || null;

    if (isOptional && !isPassed()) {
      const nextCore = refs.slice(idx + 1).find((r) => r.core && !completionState(r.key));
      if (nextCore) target = nextCore;
    }

    if (target) goto(`/lesson/${course.id}/${mod.id}/${target.taskId}`);
    else goto(`/course/${course.id}`);
  };

  refreshNextBtn();
}

  enableTermInput(false);
  _pendingInputResolve = null;
  setTermStatus("Готово");
// RUN
    $("btnRun").onclick = async (ev) => {
      const btn = $("btnRun");

      // Друге натискання під час виконання = зупинити програму
      if (btn.dataset.running === "1") {
        requestStopRun();
        // Ctrl + Enter у редакторі, поки гра чи плата працює: учень щось змінив і хоче глянути ще раз
        if (live && !ev?.isTrusted) setTimeout(() => { if (btn.dataset.running !== "1") btn.click(); }, 150);
        return;
      }

      btn.dataset.running = "1";
      const runId = ++_runId;
      window.App.lessonUi?.running();
      _stopRequested = false;
      btn.style.opacity = "1";
      btn.innerHTML = `<i class="ri-stop-circle-line"></i> Зупинити`;

      const code = myCodeMirror.getValue();
      const examBefore = levelsApi.exam(course.id);
      setTerminalPromptLabel("", false);

      termSet(">>> Запускаю програму…\n");

      // Скидаємо результат попереднього запуску: інакше поки програма
      // чекає на ввід, вкладка «Результат» світиться червоним від старої спроби.
      setReport(emptyReportHtml());
      switchTermTab("terminal");

      const startedAt = performance.now();
      startRunClock(startedAt);

      clearErrorLine();
      const run = await runTaskTestsSmart(task, code);
      if (runId !== _runId) return; // уже відкрито інше завдання

      stopRunClock();

      // Спершу знімаємо очікування вводу, і лише потім чіпаємо термінал.
      enableTermInput(false);
      _pendingInputResolve = null;

      const seconds = (performance.now() - startedAt) / 1000;
      const execOk = !!run.exec?.ok;

      // Зупинку на вимогу не показуємо як помилку в коді
      if (_stopRequested) {
        termAppend("\n>>> Програму зупинено\n");
        setTermStatus("Зупинено");
        setReport(emptyReportHtml());

        btn.dataset.running = "0";
        btn.disabled = false;
        btn.style.opacity = "1";
        btn.innerHTML = `<i class="ri-play-fill"></i> Запустити`;
        return;
      }

      // У «Знайди помилку» спершу шукає учень, а вже потім підказує програма
      const patient = task.format === "fix" && getAttempts(id) < 2;
      if (patient && run.exec) run.exec.notes = [];
      else if (run.exec && !execOk && !run.exec.friendly) explainExactly(run.exec, code);

      // Маркер завершення — як у Thonny, щоб було видно, що програма стала
      if (live) termSet(""); else termFinishMarker({
        ok: execOk,
        seconds,
        errorLine: run.exec?.errorLine || null
      });

      setTermStatus("Готово");

      const failedCount = (run.results || []).filter(r => !r.pass).length
        + (execOk ? 0 : 1);

      setReport(buildTerminalReport(run), { failed: failedCount });

      // Якщо все вірно — лишаємось у терміналі: учень і так побачить
      // вікно перемоги. Якщо ні — одразу показуємо, чого бракує.
      if (failedCount > 0) {
        switchTermTab("report");
        window.App.lessonUi?.toResult();
      }

      // ✅ ВСТАВЛЯЄМО РОЗБЛОКУВАННЯ ТУТ (одразу як код відпрацював)
      btn.dataset.running = "0";
      btn.disabled = false;
      btn.style.opacity = "1";
      btn.innerHTML = `<i class="ri-play-fill"></i> Запустити`;

      // Перевірка вже позаду, тепер показуємо саму гру чи плату — навіть якщо щось не так: видно, що саме
      if (live && execOk) {
        window.App.lessonUi?.toResult();
        live.play(code, {
          btn, print: termAppend, status: setTermStatus,
          onError: (exec) => { setReport(buildTerminalReport({ exec }), { failed: 1 }); if (exec.errorLine) markErrorLine(exec.errorLine); }
        });
      }

      // ==============================
      // FAIL (Помилка виконання або не пройдені тести)
      // ==============================
      if (!run.allPass) {
                const failedTests = (run.results || [])
          .filter(r => !r.pass)
          .map(r => ({
            name: r.name || "Тест",
            reason: r.reason || "Провалено",
            want: r.want || "",
            got: r.got || ""
          }));

        addErrorLog(id, {
          courseId: course.id,
          moduleId: mod.id,
          moduleTitle: mod.title,
          taskId,
          taskTitle: task.title || taskId,
          kind: !run.exec?.ok ? "runtime" : "tests",
          runtimeError: run.exec?.ok ? "" : String(run.exec?.error || ""),
          failedTests,
          code: myCodeMirror.getValue()
        });

        // Пояснення помилки рахуємо один раз — воно потрібне в обох гілках нижче.
        const runtimeFriendly = !run.exec?.ok
          ? explainError(run.exec)
          : null;

        // Підсвічуємо рядок, на якому спіткнувся Python
        if (!run.exec?.ok && run.exec?.errorLine) {
          markErrorLine(run.exec.errorLine);
        } else {
          clearErrorLine();
        }

        const alreadyDone = !!completionState(id);

        // Пояснення вже видно у вкладці «Результат» — Біт лише реагує обличчям, щоб не повторюватись
        const coach = () => window.App.mascot?.react(runtimeFriendly ? "worried" : "think");

        if (!alreadyDone) {
          const counted = !live?.progressed(task, code, run);
          const n = counted ? incAttempts(id) : getAttempts(id);
          $("badgeAttempts").textContent = `Спроби: ${Math.min(n, DEBT_ATTEMPTS)}/${DEBT_ATTEMPTS}`;

          if (n >= DEBT_ATTEMPTS && !isSpoiled(id)) {
            if (solBox) {
              solBox.style.display = "block";
              solPre.textContent = `Рішення доступне після ${DEBT_ATTEMPTS} спроб. Натисни кнопку, щоб відкрити (буде без XP).`;
              if (btnShowSol) btnShowSol.style.display = "inline-flex";
            }
            window.App.lessonUi?.solutionReady();
            toast(`🧩 Рішення стало доступним після ${DEBT_ATTEMPTS} спроб`);
          } else if (counted && ref.core && n === DEBT_BUTTON_MIN_ATTEMPTS &&
                     window.App.mascot?.say("Застряг? Відкрий 💡 Підказку або натисни «Не виходить» — підеш далі, а сюди повернешся пізніше.", { mood: "think" })) {
            // Біт підказав, що робити
          } else {
            coach();
          }

          // Автоматичний борг: обовʼязкова задача не далась після N спроб.
          // Модуль від цього НЕ блокується, але вчитель побачить сигнал.
          if (ref.core && shouldAutoDebt(id) && !hasActiveDebt(id)) {
            addDebt(id, "attempts");
            toast("📌 Позначено для вчителя — можеш іти далі, повернешся пізніше");
          }

          // Оновлюємо кнопку "Не виходить" — вона зʼявляється
          // після DEBT_BUTTON_MIN_ATTEMPTS спроб.
          renderDebtButton({ id, ref, course, mod, task });
        } else {
          coach();
        }

        refreshNextBtn();

        // Тут ми ПЕРЕРИВАЄМО виконання функції, якщо є помилка, щоб не йти в SUCCESS
        return; 
      }

     // ==============================
      // SUCCESS (Всі тести пройдені)
      // ==============================
const already = !!completionState(id);
// Вітальне вікно закрило б саму гру чи плату, тож замість нього — смужка під нею
let liveText = "", liveNext = () => goto(idx < refs.length - 1 ? `/lesson/${course.id}/${mod.id}/${refs[idx + 1].taskId}` : `/course/${course.id}`);
if (isTeacherPreview) {
  playSuccessSound(!!state.settings.sound);
  fireConfetti();

  toast("👀 Режим перегляду вчителя: перевірка виконана без збереження прогресу");
  $("btnNext").classList.add("unlocked");
  live?.won({ next: liveNext });
  return;
}

if (!already) {
  const spoiledNow = isSpoiled(id);

  // === ВЧИТЕЛЬСЬКЕ АВТО-ЗАВДАННЯ ===
  if (isAssignedAutoTask) {
    setCompleted(id, "no_xp");
    setSolution(id, myCodeMirror.getValue());
    resolveDebt(id);

    updateStreak(state.user);
    save(true);
    updateUserUI();

    let score = null;
    try {
      score = await finalizeActiveAutoAssignment(
        course.id,
        mod.id,
        taskId,
        task.title || taskId
      );
    } catch (e) {
      console.error("Auto assignment sync error:", e);
    }

    playSuccessSound(!!state.settings.sound);
    fireConfetti();

    if (!score) {
      score = calculateAssignedAutoPoints({
        attemptsFailed: getAttempts(id),
        dueAt: activeAuto?.dueAt || null
      });
    }

    if (live) { liveText = `${score.total} з 12 балів`; liveNext = () => showAssignedAutoSuccessOverlay(task.title, score); }
    else showAssignedAutoSuccessOverlay(task.title, score);
  }

  // === ЗВИЧАЙНЕ КУРСОВЕ ЗАВДАННЯ З XP ===
  else if (!spoiledNow) {
    const attemptsBefore = getAttempts(id);
    const wasDebt = hasActiveDebt(id);

    setCompleted(id, "xp");
    setSolution(id, myCodeMirror.getValue());
    if (wasDebt) resolveDebt(id);

    const baseXp = task.xp || 0;
    const xpResult = calculateXp({ baseXp, attemptsBefore });

    addXp(course.id, xpResult.total);

    updateStreak(state.user);
    save();

    const newBadges = progressApi.evaluateModuleBadges(course.id, mod.id);

    // Бонусні XP за досягнення — саме вони виділяють тих,
    // хто робить більше за обовʼязковий мінімум.
    let bonusXp = 0;
    newBadges.forEach((key) => {
      bonusXp += progressApi.badgeXp(key);
    });

    if (bonusXp > 0) addXp(course.id, bonusXp);

    save(true);          // виконана задача — записуємо в хмару одразу
    updateUserUI();

    playSuccessSound(!!state.settings.sound);
    fireConfetti();

    restoreSuccessOverlayXpMode();

    const grandTotal = xpResult.total + bonusXp;

    $("successTaskName").textContent = task.title;
    $("xpBase").textContent = `+${baseXp}`;
    $("xpSniper").textContent = `×${xpResult.multiplier}`;
    $("xpSpeed").textContent = wasDebt ? "закрито ✅" : "—";
    $("xpStreak").textContent = bonusXp ? `+${bonusXp}` : "0";
    $("xpTotal").textContent = `+${grandTotal} XP`;

    if (newBadges.length) {
      const names = newBadges.map((k) => progressApi.badgeTitle(k)).join(", ");
      setTimeout(() => toast(names), 1000);
    }

    const successOverlay = $("successOverlay");
    if (live) {
      liveText = `+${grandTotal} XP`;
    } else if (successOverlay) {
      successOverlay.classList.add("active");

      $("btnSuccessNext").onclick = () => {
        successOverlay.classList.remove("active");
        if (idx < refs.length - 1) goto(`/lesson/${course.id}/${mod.id}/${refs[idx + 1].taskId}`);
        else goto(`/course/${course.id}`);
      };

      const btnStay = $("btnSuccessStay");
      if (btnStay) {
        btnStay.onclick = () => {
          successOverlay.classList.remove("active");
          $("btnNext").classList.add("unlocked");
        };
      }
    } else {
      toast(`✅ SUCCESS! +${grandTotal} XP`);
      $("btnNext").classList.add("unlocked");
    }
  }

  // === ЗВИЧАЙНЕ КУРСОВЕ ЗАВДАННЯ БЕЗ XP (відкривали рішення) ===
  else {
    setCompleted(id, "no_xp");
    setSolution(id, myCodeMirror.getValue());
    resolveDebt(id);

    updateStreak(state.user);
    save(true);
    updateUserUI();

    toast("✅ Зараховано, але без XP (було відкрито рішення)");
    $("btnNext").classList.add("unlocked");
  }
} else {
  setSolution(id, myCodeMirror.getValue());

  if (isAssignedAutoTask) {
    let score = null;
    try {
      score = await finalizeActiveAutoAssignment(
        course.id,
        mod.id,
        taskId,
        task.title || taskId
      );
    } catch (e) {
      console.error("Auto assignment sync error:", e);
    }

    if (score && live) {
      liveText = `${score.total} з 12 балів`; liveNext = () => showAssignedAutoSuccessOverlay(task.title, score);
    } else if (score) {
      showAssignedAutoSuccessOverlay(task.title, score);
    } else {
      toast("✅ Уже зараховано");
    }
  } else {
    toast("✅ Уже зараховано");
    $("btnNext").classList.add("unlocked");
  }
}
      live?.won({ text: liveText, next: liveNext });

      // Відкрився новий рівень (іспитом або закритими модулями)
      if (examBefore && levelsApi.isAvailable(course.id, examBefore.to.id)) {
        setTimeout(() => fireConfetti(), 300);
        setTimeout(() => toast(`🎓 Відкрито рівень ${examBefore.to.name}!`), 1800);
      }

      // Ядро модуля закрите — вітаємо і показуємо, що є ще
      const mp = moduleProgress(course.id, mod.id);

      if (mp.coreTotal > 0 && mp.coreDone === mp.coreTotal) {
        const rest = mp.allTotal - mp.allDone;

        setTimeout(() => fireConfetti(), 160);

        if (rest > 0) {
          toast(`🎉 Обовʼязкові виконано! Додаткових лишилось: ${rest}. За них теж XP`);
        } else {
          toast("🏆 Модуль пройдено повністю!");
        }
      }

      if (String(course.id) === "practice") {
  renderSidebarHome();
} else {
  renderSidebarModuleTasks(course.id, mod.id, taskId);
}

      refreshNextBtn();
    };

    // breadcrumbs
    document.querySelectorAll("[data-crumb-home]").forEach(el => {
  el.onclick = () => goto("/home");
});

document.querySelectorAll("[data-crumb-course]").forEach(el => {
  el.onclick = () => {
    if (String(course.id) === "practice") {
      goto("/home");
    } else {
      goto(`/course/${course.id}`);
    }
  };
});

    if (String(course.id) === "practice") {
  renderSidebarHome();
} else {
  renderSidebarModuleTasks(course.id, mod.id, taskId);
}

    setTerminalPromptLabel("", false);
  }

  // ===========================
  // Routes
  // ===========================
  /** Рівні одного світу гри: зірки, пройдені, відкриті. Наступний відкривається після попереднього */
  function gameLevels(course, mod) {
    const teacher = state.user?.role === "teacher", worldOpen = canOpenModule(course.id, mod.id);
    const passed = (r) => !!completionState(r.key) || hasActiveDebt(r.key);
    return listTasks(course.id, mod.id).map((r, i, refs) => ({
      id: r.taskId, title: r.task.title, bonus: !r.core, done: !!completionState(r.key), passed: passed(r),
      stars: completionState(r.key) ? window.App.bitCore.savedStars(r.task, progressApi.getSolution(r.key)) || 1 : 0,
      locked: !worldOpen || !canOpenTask(course.id, mod.id, r.taskId) || !(teacher || !i || passed(r) || passed(refs[i - 1]))
    }));
  }

  /** Мапа гри «Пригоди Біта» замість звичайної сторінки курсу */
  function renderGameMap(course) {
    setActiveView(viewGame);
    $("breadcrumbs").innerHTML = `<span class="crumb" data-crumb-home style="cursor:pointer">Головна</span> / ${escapeHtml(course.title)}`;
    $("breadcrumbs").querySelector("[data-crumb-home]").onclick = () => goto("/home");

    const mods = listModules(course.id);
    const worlds = mods.map((m, i) => ({
      id: m.id, title: m.title, desc: m.desc, theme: m.theme, open: canOpenModule(course.id, m.id), after: mods[i - 1]?.title || "", levels: gameLevels(course, m)
    }));

    // Далі граємо там, де зупинились: у найдальшому початому світі, а як він пройдений — у наступному
    const left = (w) => w.open && w.levels.find((l) => !l.passed && !l.locked);
    const far = worlds.reduce((n, w, i) => (w.levels.some((l) => l.passed) ? i : n), 0);
    const world = [...worlds.slice(far), ...worlds].find(left);
    const level = world && left(world);

    window.App.bitMap.open(viewGame, {
      title: course.title, desc: course.desc, worlds,
      resume: level ? { world: world.id, id: level.id, label: `${world.title}, рівень ${world.levels.indexOf(level) + 1}` } : null,
      onPick: (mid, taskId) => goto(`/lesson/${course.id}/${mid}/${taskId}`)
    });
    renderSidebarModulesOnly(course.id);
  }

  /**
   * Рівень гри «Пригоди Біта». Сама гра — у js/app/game/, тут лише прогрес, XP і переходи.
   */
  function renderGame({ course, mod, ref, refs, isTeacherPreview, assigned }) {
    const id = ref.key, level = ref.task, idx = ref.index;
    const link = (taskId) => `/lesson/${course.id}/${mod.id}/${taskId}`;
    const home = () => goto(`/course/${course.id}`);
    const next = () => (refs[idx + 1] ? goto(link(refs[idx + 1].taskId)) : home());
    const levels = gameLevels(course, mod), mods = listModules(course.id);
    const passed = () => !!completionState(id) || hasActiveDebt(id);

    // Сюди ще зарано: ведемо на найдальший відкритий рівень
    if (levels[idx].locked && !assigned && !isTeacherPreview) {
      const open = levels.filter((l) => !l.locked).pop();
      return open ? goto(link(open.id)) : home();
    }

    setActiveView(viewGame);
    $("breadcrumbs").innerHTML = `<span class="crumb" data-crumb-home style="cursor:pointer">Головна</span> / <span class="crumb" data-crumb-course style="cursor:pointer">${escapeHtml(course.title)}</span> / ${escapeHtml(mod.title)}`;
    $("breadcrumbs").querySelector("[data-crumb-home]").onclick = () => goto("/home");
    $("breadcrumbs").querySelector("[data-crumb-course]").onclick = home;
    renderSidebarModuleTasks(course.id, mod.id, ref.taskId);

    // Блоки, яких не було на жодному попередньому рівні, отримують позначку «новий»
    const world = mods.findIndex((m) => m.id === mod.id);
    const seen = new Set(mods.slice(0, world + 1).flatMap((m) => listTasks(course.id, m.id).slice(0, m.id === mod.id ? idx : undefined)).flatMap((r) => r.task.blocks || []));

    window.App.bitGame.open(viewGame, {
      level, theme: mod.theme, world: world + 1, number: idx + 1,
      levels,
      fresh: seen.size ? (level.blocks || []).filter((b) => !seen.has(b)) : [],
      guide: !!level.guide && !completionState(id),
      code: getDraft(id) || progressApi.getSolution(id),
      sound: () => !!state.settings.sound,
      toggleSound: () => { state.settings.sound = !state.settings.sound; save(); },
      explain: explainPythonError,
      goTo: (taskId) => goto(link(taskId)),
      back: home,
      next,
      save: (code) => setDraft(id, code),
      fail: () => { if (!completionState(id) && !isTeacherPreview) incAttempts(id); },
      canSkip: () => !assigned && !passed() && getAttempts(id) >= DEBT_BUTTON_MIN_ATTEMPTS,
      skip: () => { addDebt(id, "manual"); save(true); toast("📌 Рівень пропущено. Повернешся до нього, коли захочеш."); next(); },
      /** @returns {{xp:number, medals:{text:string,xp:number}[], opened:string, levels:object[]}} нагорода, новий відкритий світ і стан рівнів */
      win: (code, stars) => {
        fireConfetti();
        if (isTeacherPreview) return { xp: 0, medals: [], opened: "", levels };

        const again = !!completionState(id), after = mods[world + 1], wasOpen = after && canOpenModule(course.id, after.id);
        // Зберігаємо найкоротшу з програм: за нею рахуються зірки
        if (!again || stars >= levels[idx].stars) { setSolution(id, code); levels[idx].stars = stars; }
        if (hasActiveDebt(id)) resolveDebt(id);
        let xp = 0, medals = [];
        if (!again) {
          setCompleted(id, assigned ? "no_xp" : "xp");
          if (!assigned) {
            xp = level.xp || 0;
            addXp(course.id, xp);
            medals = progressApi.evaluateModuleBadges(course.id, mod.id).map((k) => ({
              xp: progressApi.badgeXp(k),
              text: { bronze: "🥉 Світ пройдено", silver: "🥈 Половина світу позаду", gold: "🥇 Пройдено всі рівні світу" }[k.split("_").pop()] || progressApi.badgeTitle(k)
            }));
            const bonus = medals.reduce((n, x) => n + x.xp, 0);
            if (bonus) addXp(course.id, bonus);
          }
          updateStreak(state.user);
        }
        save(true);
        updateUserUI();
        renderSidebarModuleTasks(course.id, mod.id, ref.taskId);
        if (assigned) {
          finalizeActiveAutoAssignment(course.id, mod.id, ref.taskId, level.title)
            .then((score) => score && toast("✅ Завдання вчителя виконано"))
            .catch((e) => console.error("Auto assignment sync error:", e));
        }
        return { xp, medals, opened: after && !wasOpen && canOpenModule(course.id, after.id) ? after.title : "", levels: gameLevels(course, mod) };
      }
    });
  }

  function renderTeacher() {
    // 1. Перевіряємо, чи це дійсно вчитель
    if (state?.user?.role !== "teacher") {
      toast("⛔ Доступ заборонено. Ця сторінка лише для вчителів.");
      return goto("/home");
    }

    // 2. Показуємо потрібний HTML-блок
    setActiveView($("viewTeacher"));
    
    // 3. Оновлюємо ліве меню
    sidebarApi.renderSidebarHome();

    // 4. Запускаємо логіку модуля вчителя (його ми створимо наступним кроком)
    if (window.App.uiTeacher) {
      window.App.uiTeacher.create({ 
  $, 
  supa, 
  state, 
  toast,
  save,
  refreshSidebar: () => sidebarApi.renderSidebarHome()
}).renderDashboard();
    } else {
      $("teacherContent").innerHTML = `<div style="color:var(--danger); padding: 20px;">Модуль ui-teacher.js не підключено!</div>`;
    }
  }
function closeMobileMenu() {
  document.querySelector(".sidebar")?.classList.remove("open");
  document.querySelector(".sidebar-overlay")?.classList.remove("active");
}
function renderByRoute() {

    closeMobileMenu();

    // Після повернення від Google в адресі лежить #access_token=...
    // Supabase читає його асинхронно. Якщо ми в цей момент перепишемо
    // хеш на #/home, токен зникне і вхід «мовчки» не спрацює —
    // саме тому раніше доводилось натискати F5.
    const rawHash = window.location.hash || "";
    if (
      rawHash.includes("access_token") ||
      rawHash.includes("refresh_token") ||
      rawHash.includes("error_description")
    ) {
      return;
    }

    if (!location.hash) goto("/home");

    if (!state.user) {
      setTeacherModeChrome(false);

      const sb = $("sidebarContent");
      if (sb) sb.innerHTML = "";

      // Поки Supabase відновлює сесію (наприклад, одразу після
      // повернення від Google), вікно входу не показуємо —
      // інакше воно встигає блимнути й одразу зникнути.
      if (authRestoring) {
        showAuthLoader();
        return;
      }

      hideAuthLoader();
      showAuth();
      return;
    } else {
      hideAuthLoader();
      hideAuth();
    }

    applyTheme(state.settings.theme || "dark");
    updateUserUI();

    const parts = routeParse();
    const root = parts[0] || "home";

    window.App.mascot?.refresh();
    if (root === "home") window.App.mascot?.greet();

    // Якщо учень пішов з уроку, поки програма чекала вводу —
    // звільняємо термінал, інакше він лишається заблокованим.
    if (root !== "lesson") abortPendingRun();

    // На сторінці теорії Біт живе в самому поясненні, тож плаваючий ховаємо
    document.body.classList.toggle("theory-mode", root === "reference");
    const isGame = root === "lesson" && DB.find((c) => String(c.id) === parts[1])?.lang === "game";
    document.body.classList.toggle("lesson-mode", root === "lesson" && !isGame);
    document.body.classList.toggle("game-mode", isGame);
    document.body.classList.toggle("game-map", root === "course" && DB.find((c) => String(c.id) === parts[1])?.lang === "game");
    window.App.bitGame?.close(); Object.values(liveLessons()).forEach((l) => l?.close()); window.App.lessonUi?.side();
    if (root !== "reference") uiReferenceApi.stop();

    setTeacherModeChrome(root === "teacher");
    if (root === "home") return renderHome();
    if ((root === "course" || root === "modules") && parts[1]) {
      const game = DB.find((c) => String(c.id) === parts[1] && c.lang === "game");
      return game ? renderGameMap(game) : renderCourseModules(parts[1]);
    }
    if (root === "lesson" && parts.length === 4) return renderLesson(parts[1], parts[2], parts[3]);
if (root === "leaderboard") return renderLeaderboard();
if (root === "reference") return renderReference(parts.slice(1));
if (root === "teacher") return renderTeacher();

    goto("/home");
  }

    // ===========================
  // Events bind
  // ===========================
  function bindEvents() {
    on($("btnGoHome"), "click", () => goto("/home"));
    on($("btnOpenSettings"), "click", showSettings);





    // on($("btnOpenSettings"), "click", openSettings);
    on($("btnCloseSettings"), "click", closeSettings);

    on(settingsOverlay, "click", (e) => {
      if (e.target === settingsOverlay) closeSettings();
    });

    on($("soundToggle"), "change", (e) => {
      state.settings.sound = !!e.target.checked;
      save();
      toast("✅ Збережено");
    });

    on($("btnTheme"), "click", toggleTheme);


    on($("btnResetAll"), "click", () => {
      if (!confirm("Точно очистити прогрес?")) return;
      resetAll();
      replaceState(defaultState);
      toast("🧼 Reset done");
      closeSettings();
      showAuth();
      goto("/home");
      renderByRoute();
    });

   // Створення затемнення для мобільного меню
    const sbOverlay = document.createElement("div");
    sbOverlay.className = "sidebar-overlay";
    document.body.appendChild(sbOverlay);

    const btnMobileMenu = $("btnMobileMenu");
    const sidebar = document.querySelector(".sidebar");

    if (btnMobileMenu) {
      btnMobileMenu.onclick = () => {
        if (window.App.lessonUi?.toggleSide()) return; // у завданні на широкому екрані меню стоїть поруч
        sidebar.classList.add("open");
        sbOverlay.classList.add("active");
      };
    }

    // Закриття по кліку на темний фон
    sbOverlay.onclick = () => {
      sidebar.classList.remove("open");
      sbOverlay.classList.remove("active");
    };
    window.addEventListener("hashchange", renderByRoute);
  }

  // ===========================
  // Settings
  // ===========================
// --- ЛОГІКА НАЛАШТУВАНЬ ---
  function showSettings() {
    const overlay = $("settingsOverlay");
    if (!overlay) return;

    // 1. Заповнюємо картку профілю
    const userName = state?.user?.name || "Гість";
    $("setUserName").textContent = userName;
    $("setAvatar").textContent = userName.charAt(0).toUpperCase();

    // 2. Визначаємо роль і налаштовуємо видимість блоків
    const roleText = $("setUserRole");
    const classBox = $("settingsCurrentClassBox");
    const classBadge = $("settingsClassBadge");
    
    const studentControls = $("settingsStudentControls");
    const teacherControls = $("settingsTeacherControls");

    if (state?.user?.role === "teacher") {
      roleText.textContent = "👨‍🏫 Вчитель";
      if (classBox) classBox.style.display = "none";
      if (studentControls) studentControls.style.display = "none";
      if (teacherControls) teacherControls.style.display = "block";
    } else if (state?.user?.role === "student") {
      const code = state?.user?.class_code;
      if (code) {
        roleText.textContent = `🎒 Учень`;
        classBadge.textContent = code;
        classBox.style.display = "block";
      } else {
        roleText.textContent = "🎒 Учень (Без класу)";
        classBox.style.display = "none";
      }
      if (studentControls) studentControls.style.display = "block";
      if (teacherControls) teacherControls.style.display = "none";
    } else {
      roleText.textContent = "💻 Локальний гравець";
      if (classBox) classBox.style.display = "none";
      if (studentControls) studentControls.style.display = "none";
      if (teacherControls) teacherControls.style.display = "none";
    }

    overlay.classList.add("active");

    // --- ОБРОБНИКИ ПОДІЙ ---
    $("btnCloseSettings").onclick = () => overlay.classList.remove("active");
    
    const btnMascot = $("btnSettingsMascot");
    if (btnMascot) {
      const paint = () => {
        const on = state.settings.mascot !== false;
        btnMascot.innerHTML = on ? `<i class="ri-toggle-fill"></i> Увімкнено` : `<i class="ri-toggle-line"></i> Вимкнено`;
        btnMascot.style.color = on ? "var(--success)" : "var(--text-dim)";
      };
      paint();
      btnMascot.onclick = () => {
        window.App.mascot?.setEnabled(state.settings.mascot === false);
        paint();
      };
    }

    window.App.pwa?.paintInstall?.();

$("btnSettingsTheme").onclick = () => {
  if (window.App.theme) window.App.theme.toggleTheme(state, myCodeMirror, save, toast);
};

    // Приєднатися до класу (Учень)
    const btnJoinClass = $("btnSettingsJoinClass");
if (btnJoinClass) {
  btnJoinClass.onclick = async () => {
    const newCode = $("settingsClassInput").value.trim().toUpperCase();
    if (!newCode) return toast("⚠️ Введи код класу!");

    btnJoinClass.textContent = "⏳...";
    try {
      const { data: classRow, error: classErr } = await supa
        .from("classes")
        .select("code, name")
        .eq("code", newCode)
        .maybeSingle();

      if (classErr) throw classErr;
      if (!classRow) {
        toast("⚠️ Клас з таким кодом не знайдено");
        return;
      }

      const { data: { user } } = await supa.auth.getUser();
      if (user) {
        const { error } = await supa
          .from("profiles")
          .update({ class_code: classRow.code })
          .eq("id", user.id);

        if (error) throw error;
      }

      state.user.class_code = classRow.code;
      save();

      toast(`✅ Ти приєднався до класу ${classRow.name}`);
      if (typeof sidebarApi !== "undefined") sidebarApi.renderSidebarHome();
      showSettings();
      $("settingsClassInput").value = "";
    } catch (e) {
      console.error(e);
      toast("❌ Помилка оновлення");
    } finally {
      btnJoinClass.textContent = "Ок";
    }
  };
}

    // Покинути клас (Учень)
    const btnLeaveClass = $("btnSettingsLeaveClass");
    if (btnLeaveClass) {
      btnLeaveClass.onclick = async () => {
        if (!confirm("Дійсно хочеш покинути поточний клас?")) return;
        try {
          const { data: { user } } = await supa.auth.getUser();
          if (user) await supa.from("profiles").update({ class_code: null }).eq("id", user.id);
          state.user.class_code = null;
          save();
          toast("✅ Ти покинув клас");
          if (typeof sidebarApi !== "undefined") sidebarApi.renderSidebarHome();
          showSettings();
        } catch (e) {
          toast("❌ Помилка");
        }
      };
    }

    // ==========================================================
    // Видалення акаунта
    //
    // Ролі більше не змінюються з клієнта (це заборонено на рівні
    // бази). Якщо людина помилилась при реєстрації — вона видаляє
    // профіль і входить наново, обравши правильну роль.
    // ==========================================================
    async function deleteAccountFlow(btn) {
      if (!supa) {
        // локальний режим — просто чистимо все
        if (!confirm("Видалити локальний профіль? Весь прогрес буде втрачено.")) return;
        resetAll();
        location.reload();
        return;
      }

      const isTeacher = state?.user?.role === "teacher";
      const originalHtml = btn ? btn.innerHTML : "";

      let warning =
        "Видалити акаунт?\n\n" +
        "• Твій прогрес, XP і збережений код буде стерто\n" +
        "• Дію не можна скасувати\n\n" +
        "Після видалення можна увійти знову й обрати іншу роль.";

      try {
        const { data: { user } } = await supa.auth.getUser();
        if (!user) throw new Error("Немає активної сесії");

        // Учителю окремо попереджаємо про класи
        let myClasses = [];
        if (isTeacher) {
          const { data } = await supa
            .from("classes")
            .select("code, name")
            .eq("teacher_id", user.id);

          myClasses = data || [];

          if (myClasses.length) {
            warning =
              `Видалити акаунт вчителя?\n\n` +
              `Буде видалено ${myClasses.length} клас(ів): ` +
              myClasses.map((c) => c.name).join(", ") + "\n" +
              "Учні залишаться в системі, але втратять привʼязку до класу.\n\n" +
              "Дію не можна скасувати.";
          }
        }

        if (!confirm(warning)) return;

        const check = prompt('Для підтвердження введи слово: ВИДАЛИТИ');
        if (String(check || "").trim().toUpperCase() !== "ВИДАЛИТИ") {
          toast("Скасовано");
          return;
        }

        if (btn) { btn.disabled = true; btn.innerHTML = "⏳ Видаляю…"; }

        // 1. відвʼязуємо учнів і прибираємо класи
        if (isTeacher && myClasses.length) {
          const codes = myClasses.map((c) => c.code);

          await supa
            .from("profiles")
            .update({ class_code: null })
            .in("class_code", codes);

          await supa
            .from("classes")
            .delete()
            .eq("teacher_id", user.id);
        }

        // 2. видаляємо профіль (прогрес зберігається в ньому ж)
        const { error } = await supa
          .from("profiles")
          .delete()
          .eq("id", user.id);

        if (error) throw error;

        // 3. чистимо локальний стан і виходимо
        resetAll();
        try { sessionStorage.clear(); } catch {}
        await supa.auth.signOut();

        alert("Акаунт видалено. Зараз сторінка перезавантажиться — можеш увійти знову й обрати роль.");
        location.reload();

      } catch (e) {
        console.error("Account deletion error:", e);
        toast("❌ Не вдалося видалити акаунт");
        if (btn) { btn.disabled = false; btn.innerHTML = originalHtml; }
      }
    }

    // Кнопка стоїть на місці колишньої «Стати Вчителем»
    const btnDeleteAccount = $("btnSettingsBecomeTeacher");
    if (btnDeleteAccount) {
      btnDeleteAccount.innerHTML = `<i class="ri-delete-bin-line"></i> Видалити акаунт`;
      btnDeleteAccount.style.background = "rgba(244,63,94,0.1)";
      btnDeleteAccount.style.color = "var(--ink-red)";
      btnDeleteAccount.style.borderColor = "rgba(244,63,94,0.3)";

      const hint = btnDeleteAccount.previousElementSibling;
      if (hint) hint.textContent = "Помилився з роллю при реєстрації?";

      btnDeleteAccount.onclick = () => deleteAccountFlow(btnDeleteAccount);
    }

    // Кнопка «Стати Учнем» теж перетворюється на видалення акаунта
    const btnDeleteAccount2 = $("btnSettingsBecomeStudent");
    if (btnDeleteAccount2) {
      btnDeleteAccount2.innerHTML = `<i class="ri-delete-bin-line"></i> Видалити акаунт`;
      btnDeleteAccount2.style.background = "rgba(244,63,94,0.1)";
      btnDeleteAccount2.style.color = "var(--ink-red)";
      btnDeleteAccount2.style.borderColor = "rgba(244,63,94,0.3)";

      btnDeleteAccount2.onclick = () => deleteAccountFlow(btnDeleteAccount2);
    }

    // Вийти з акаунта
    const btnLogout = $("btnLogout");
    if (btnLogout) {
      btnLogout.onclick = async () => {
        if (!confirm("Дійсно хочеш вийти з акаунта? Твій прогрес збережено у хмарі.")) return;

        btnLogout.disabled = true;
        const original = btnLogout.innerHTML;
        btnLogout.innerHTML = "⏳ Виходжу…";

        try {
          // 1. Спершу завершуємо сесію в Supabase — інакше клієнт
          //    лишається з простроченими даними і наступний вхід
          //    через Google не спрацьовує без перезавантаження.
          if (supa) {
            try {
              await supa.auth.signOut();
            } catch (e) {
              console.warn("signOut:", e);
            }
          }

          // 2. Чистимо і сховище, і стан у памʼяті.
          //    Без другого інтерфейс ще якийсь час показує старого користувача.
          window.App.storage.resetAll();
          replaceState(defaultState);
          try { sessionStorage.clear(); } catch {}

          // 3. Прибираємо хеш з адреси БЕЗ навігації, а потім
          //    робимо справжнє перезавантаження.
          //    location.replace() тут не годиться: якщо відрізняється
          //    лише хеш, браузер не перезавантажує сторінку.
          try {
            history.replaceState(null, "", window.location.pathname + window.location.search);
          } catch {}

          window.location.reload();

        } catch (e) {
          console.error("Logout error:", e);
          toast("❌ Помилка при виході");
          btnLogout.disabled = false;
          btnLogout.innerHTML = original;
        }
      };
    }
  }

// ===========================
  // Start
  // ===========================
  bindEvents();
  typingTick();
  window.App.mascot?.init({ state, save });

  window.App.pwa?.watchConnection({
    toast,
    onOnline: async () => {
      if (!state.user || !supa) return;
      const user = await getSessionUser();
      if (!user) return;

      // Хмара могла змінитись з іншого пристрою — спершу обʼєднуємо
      // Обʼєднуємо тільки прогрес того самого акаунта. Інакше просто
      // відправляємо в хмару те, що є на пристрої, — нічого не губимо.
      if (state.user.authId === user.id) {
        const cloud = await cloudLoadState(user.id);
        if (cloud) replaceState(cloud, user.id);
      }
      save(true);
      renderByRoute();
    }
  });
  applyTheme(state.settings.theme || "dark");

  // --- 1. Ініціалізація нового модуля авторизації ---
const authUI = window.App.authUI.create({
  $,
  on,
  supa,
  state,
  save,
  toast,
  updateStreak,
onAuthSuccess: async () => {
  try {
    const user = await getSessionUser();

    if (user) {
      const cloud = await cloudLoadState(user.id);
      if (cloud) {
        replaceState(cloud, user.id);
        save(true);
      }

      await loadClassAccessForStudent(user.id);
    }

    goto("/home");
    renderByRoute();
  } catch (e) {
    console.error("Post-login sync error:", e);
    goto("/home");
    renderByRoute();
  }
}
});


  // --- 1.5 Реакція на зміну сесії ---
  //
  // Без цього портал дізнавався про вхід/вихід лише при завантаженні
  // сторінки — тому після Google-входу доводилось тиснути F5.
  if (supa) {
    let lastUserId = null;

    supa.auth.onAuthStateChange(async (event, session) => {
      const userId = session?.user?.id || null;

      // ігноруємо технічні події оновлення токена
      if (event === "TOKEN_REFRESHED" || event === "INITIAL_SESSION") {
        lastUserId = userId;
        return;
      }

      if (event === "SIGNED_OUT") {
        lastUserId = null;
        authRestoring = false;
        hideAuthLoader();
        return;
      }

      if (event === "SIGNED_IN" && userId && userId !== lastUserId) {
        lastUserId = userId;

        try {
          const cloud = await cloudLoadState(userId);
          if (cloud) {
            replaceState(cloud, userId);
            save(true);
          } else if (!state.user) {
            const name =
              session.user.user_metadata?.full_name ||
              session.user.email?.split("@")?.[0] ||
              "User";

            state.user = createUser({ name, role: "student" });
            state.user.authId = userId;
            save();
            await cloudSaveState(userId, state);
          }

          const complete = await authUI.checkCloudProfile(session.user);

          authRestoring = false;
          hideAuthLoader();

          if (!complete) return;   // authUI показує вибір ролі

          await loadClassAccessForStudent(userId);

          hideAuth();
          goto("/home");
          renderByRoute();
        } catch (e) {
          console.error("Auth state sync error:", e);
        }
      }
    });
  }

  // --- 2. Стартовий запуск (з перевіркою ролей) ---
  (async () => {
    // Спочатку вантажимо контент із JSON — без нього рендерити нічого
    if (window.App.content) {
      await window.App.content.loadAll();
    }

    // якщо користувач уже увійшов через Google — підтягуємо прогрес

    // Без інтернету хмару не чіпаємо: працюємо з тим, що є на пристрої,
    // а синхронізуємо, щойно звʼязок повернеться.
    if (supa && navigator.onLine) {
      let user = null;
      try {
        user = await Promise.race([
          getSessionUser(),
          new Promise((resolve) => setTimeout(() => resolve(null), 8000))
        ]);
      } catch {}

      if (user) {
        try {
          const cloud = await cloudLoadState(user.id);
          if (cloud) {
            replaceState(cloud, user.id);
            save(true);
          } else {
            // перший вхід: якщо локально вже є user — заливаємо, якщо ні — створимо
            if (!state.user) {
              const name =
                user.user_metadata?.full_name ||
                user.email?.split("@")?.[0] ||
                "User";

              state.user = createUser({ name, role: "student" });
            }
            state.user.authId = user.id;
            save();
            await cloudSaveState(user.id, state);
          }

          // === ПЕРЕВІРЯЄМО ПРОФІЛЬ (Роль) ===
          const isProfileComplete = await authUI.checkCloudProfile(user);

          // Якщо профілю немає, authUI покаже вікно вибору ролі
          // і подальше завантаження зупиниться до вибору.
          if (!isProfileComplete) {
            authRestoring = false;
            hideAuthLoader();
            return;
          }

          await loadClassAccessForStudent(user.id);
        } catch {
          // якщо щось з хмарою не так — просто працюємо локально
        }
      }
    }

    authRestoring = false;
    hideAuthLoader();
    renderByRoute();
  })();
})(); // Це закриває найпершу функцію (function () { ... з початку файлу


