window.App = window.App || {};

/**
 * storage.js — збереження стану (версія 4)
 *
 * Що змінилось:
 *  1. Новий ключ py_lms_v4. Старий стан не мігрується (ми домовились
 *     почати з чистого), але старі ключі прибираються, щоб не займали місце.
 *
 *  2. Зʼявився createUser() — єдине місце, де описана структура користувача.
 *     Раніше обʼєкт user створювався в трьох різних файлах по-різному,
 *     і поля розʼїжджались.
 *
 *  3. save() більше не падає мовчки, якщо localStorage переповнений
 *     (таке буває через чернетки й логи помилок).
 */
window.App.storage = (function () {
  "use strict";

  const KEY = "py_lms_v4";

  // Ключі попередніх версій — видаляємо при першому запуску
  const LEGACY_KEYS = [
    "py_lms_smart_v3_refactor",
    "py_lms_smart_v2",
    "py_lms_smart"
  ];

  /**
   * Структура користувача. Єдине джерело правди —
   * і app.js, і auth.js мають створювати user тільки через цю функцію.
   */
  function createUser({ name = "Гість", role = "local" } = {}) {
    return {
      name,
      role,                    // local | student | teacher
      class_code: null,

      // прогрес
      xp: { total: 0 },        // { total, python_basics, pygame_intro, ... }
      streak: 1,
      lastDay: null,
      circle: 1,               // поточне коло

      completed: {},           // uid -> "xp" | "no_xp"
      attempts: {},            // uid -> number
      spoiled: {},             // uid -> true
      drafts: {},              // uid -> code
      solutions: {},           // uid -> code
      errorLogs: {},           // uid -> [{ at, ... }]
      debts: {},               // uid -> { since, attempts, reason, resolvedAt }
      badges: {},              // key -> ISO date

      // доступи
      moduleAccess: {},        // персональні, від вчителя
      taskAccess: {},
      classModuleAccess: {},   // успадковані від класу
      classTaskAccess: {},
      classCoreOverride: {},   // moduleId -> [taskId, ...]

      // вчитель
      teacherClasses: [],
      teacherSchoolName: ""
    };
  }

  const defaultState = {
    user: null,
    settings: {
      sound: true,
      theme: "dark"
    },
    ui: {}                     // тимчасовий стан інтерфейсу
  };

  /**
   * Домальовує поля, яких може не бути в старішому збереженні.
   * Захищає від падінь на кшталт "cannot read property of undefined".
   */
  function normalize(state) {
    const safe = state && typeof state === "object" ? state : {};

    safe.settings = { ...defaultState.settings, ...(safe.settings || {}) };
    safe.ui = safe.ui || {};

    if (safe.user) {
      const template = createUser();

      Object.keys(template).forEach((key) => {
        if (safe.user[key] === undefined) {
          safe.user[key] = template[key];
        }
      });

      // xp міг бути числом у старих версіях
      if (typeof safe.user.xp === "number") {
        safe.user.xp = { total: safe.user.xp };
      }
      if (!safe.user.xp || typeof safe.user.xp !== "object") {
        safe.user.xp = { total: 0 };
      }
    }

    return safe;
  }

  function cleanupLegacy() {
    LEGACY_KEYS.forEach((key) => {
      try {
        localStorage.removeItem(key);
      } catch {}
    });
  }

  function load() {
    try {
      const raw = localStorage.getItem(KEY);
      if (!raw) return null;
      return normalize(JSON.parse(raw));
    } catch (e) {
      console.error("[storage] Не вдалося прочитати збереження:", e);
      return null;
    }
  }

  function save(state) {
    try {
      localStorage.setItem(KEY, JSON.stringify(state));
      return true;
    } catch (e) {
      // Найчастіша причина — переповнений localStorage (чернетки + логи).
      console.error("[storage] Не вдалося зберегти:", e);

      // Аварійний варіант: скидаємо логи помилок і пробуємо ще раз.
      try {
        if (state?.user?.errorLogs) {
          state.user.errorLogs = {};
          localStorage.setItem(KEY, JSON.stringify(state));
          console.warn("[storage] Логи помилок очищено, щоб звільнити місце.");
          return true;
        }
      } catch {}

      return false;
    }
  }

  function resetAll() {
    try {
      localStorage.removeItem(KEY);
    } catch {}
  }

  function safeB64Encode(obj) {
    return btoa(encodeURIComponent(JSON.stringify(obj)));
  }

  function safeB64Decode(b64) {
    return JSON.parse(decodeURIComponent(atob((b64 || "").trim())));
  }

  // Прибираємо сміття попередніх версій одразу при завантаженні
  cleanupLegacy();

  return {
    KEY,
    defaultState,
    createUser,
    normalize,
    load,
    save,
    resetAll,
    safeB64Encode,
    safeB64Decode
  };
})();
