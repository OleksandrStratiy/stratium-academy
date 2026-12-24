window.App = window.App || {};

/**
 * progress.js — ядро моделі прогресу (версія 4)
 *
 * Що змінилось порівняно зі старою версією:
 *  1. Ключ задачі більше НЕ залежить від позиції в масиві.
 *     Було:  python_basics_m_print_0
 *     Стало: python_basics__c1_print__print_hello
 *     Тепер можна вставляти задачі в середину модуля, не ламаючи прогрес учнів.
 *
 *  2. Зʼявилось "ядро модуля" (core). Наступний модуль відкривається
 *     по ядру, а не по 100% задач.
 *
 *  3. Зʼявились "борги" — обовʼязкова задача, яка не далась.
 *     Вона не блокує курс, але сигналізує вчителю.
 *
 *  4. XP зі згасанням за спроби (100% / 90% / 80%), бонус за швидкість прибрано.
 *
 *  5. XP рахується окремо по курсах + загальна сума.
 *
 *  6. Рівні Junior/Middle/Senior прибрані — їх роль виконують кола (circle),
 *     які задані на рівні модуля.
 */
window.App.progress = (function () {
  "use strict";

  // ===========================================================
  // НАЛАШТУВАННЯ
  // ===========================================================

  // Скільки невдалих спроб до автоматичного боргу
  const DEBT_ATTEMPTS_THRESHOLD = 10;

  // Скільки задач вважати ядром, якщо автор не проставив core вручну
  const DEFAULT_CORE_COUNT = 5;

  // Згасання XP за кількістю спроб ДО успіху
  // (нижче 0.8 не падає ніколи — навіть у борга)
  const XP_DECAY = [
    { maxAttempts: 3, multiplier: 1.0 },   // 1–3 спроби — повна XP
    { maxAttempts: 7, multiplier: 0.9 },   // 4–7 спроб
    { maxAttempts: Infinity, multiplier: 0.8 } // 8+ спроб і закриті борги
  ];

  // Бонус за стрік вимкнено: він винагороджує наявність компʼютера вдома,
  // а не старанність. Замість нього — бонус за глибину (див. BADGE_XP).
  const STREAK_BONUS_ENABLED = false;
  const STREAK_BONUS_MAX = 10;

  // Бонусні XP за досягнення в модулі.
  // Саме це виділяє учнів, які роблять більше за мінімум.
  const BADGE_XP = {
    bronze: 40,    // закрив ядро без боргів
    silver: 80,    // зробив половину всіх задач
    gold: 200,     // зробив усі задачі модуля
    circle: 500,   // закрив ціле коло
    special: 100   // іменні значки (наполегливість тощо)
  };

  const BADGE_TITLES = {
    bronze: "🥉 Ядро закрито",
    silver: "🥈 Половина модуля",
    gold: "🥇 Модуль пройдено повністю",
    circle: "🏆 Рівень завершено",
    unbreakable: "🔁 Незламний"
  };

  const SEP = "__";

  // ===========================================================

  function create(deps) {
    const {
      state,
      save,
      DB,
      // Необовʼязково: функція, яка повертає перевизначене вчителем ядро.
      // Сигнатура: (courseId, moduleId) => ["print_hello", ...] | null
      getCoreOverride
    } = deps;

    // =========================================================
    // КЛЮЧІ
    // =========================================================

    function uid(courseId, moduleId, taskId) {
      return `${courseId}${SEP}${moduleId}${SEP}${taskId}`;
    }

    function parseUid(key) {
      const parts = String(key || "").split(SEP);
      if (parts.length < 3) return null;
      return {
        courseId: parts[0],
        moduleId: parts[1],
        taskId: parts.slice(2).join(SEP)
      };
    }

    // =========================================================
    // ПОШУК КУРСІВ / МОДУЛІВ / ЗАДАЧ
    // =========================================================

    function getCourse(courseId) {
      return (DB || []).find((c) => String(c.id) === String(courseId)) || null;
    }

    function getModule(courseId, moduleId) {
      const course = getCourse(courseId);
      const mod = course?.modules?.find((m) => String(m.id) === String(moduleId));
      if (mod) return mod;

      // Практикум живе в окремій базі
      if (String(courseId) === "practice") {
        return (window.PRACTICE_DB || []).find(
          (item) => String(item.id) === String(moduleId)
        ) || null;
      }

      return null;
    }

    function getModuleTasks(courseId, moduleId) {
      const mod = getModule(courseId, moduleId);
      return Array.isArray(mod?.tasks) ? mod.tasks : [];
    }

    function getTask(courseId, moduleId, taskId) {
      return getModuleTasks(courseId, moduleId)
        .find((t) => String(t.id) === String(taskId)) || null;
    }

    function getTaskIndex(courseId, moduleId, taskId) {
      return getModuleTasks(courseId, moduleId)
        .findIndex((t) => String(t.id) === String(taskId));
    }

    /**
     * Модулі курсу, впорядковані. Якщо передати circle — тільки цього кола.
     */
    function listModules(courseId, options = {}) {
      const course = getCourse(courseId);
      if (!course) return [];

      let modules = [...(course.modules || [])];

      if (options.circle != null) {
        modules = modules.filter((m) => Number(m.circle || 1) === Number(options.circle));
      }

      return modules.sort((a, b) => {
        const circleDiff = Number(a.circle || 1) - Number(b.circle || 1);
        if (circleDiff !== 0) return circleDiff;
        return Number(a.order || 999) - Number(b.order || 999);
      });
    }

    /**
     * Попередній модуль у тому ж колі (для логіки розблокування).
     */
    function getPrevModule(courseId, moduleId) {
      const mod = getModule(courseId, moduleId);
      if (!mod) return null;

      const siblings = listModules(courseId, { circle: mod.circle });
      const index = siblings.findIndex((m) => String(m.id) === String(moduleId));

      return index > 0 ? siblings[index - 1] : null;
    }

    // =========================================================
    // ЯДРО МОДУЛЯ
    // =========================================================

    /**
     * Порядок пріоритетів:
     *   1. Перевизначення вчителя (core_override класу)
     *   2. Розмітка автора (core: true у задачі)
     *   3. Запасний варіант: перші DEFAULT_CORE_COUNT задач
     */
    function getCoreTaskIds(courseId, moduleId) {
      const tasks = getModuleTasks(courseId, moduleId);
      if (!tasks.length) return [];

      // 1. Вчитель
      if (typeof getCoreOverride === "function") {
        const override = getCoreOverride(courseId, moduleId);
        if (Array.isArray(override) && override.length) {
          const valid = override.filter((id) =>
            tasks.some((t) => String(t.id) === String(id))
          );
          if (valid.length) return valid;
        }
      }

      // 2. Автор
      const authored = tasks.filter((t) => t.core === true).map((t) => t.id);
      if (authored.length) return authored;

      // 3. Запасний варіант
      console.warn(
        `[progress] Модуль "${moduleId}" не має задач з core:true. ` +
        `Ядром тимчасово вважаються перші ${DEFAULT_CORE_COUNT} задач.`
      );
      return tasks.slice(0, DEFAULT_CORE_COUNT).map((t) => t.id);
    }

    function isCoreTask(courseId, moduleId, taskId) {
      return getCoreTaskIds(courseId, moduleId)
        .some((id) => String(id) === String(taskId));
    }

    // =========================================================
    // СТАН ВИКОНАННЯ
    // =========================================================

    function ensureUser() {
      state.user = state.user || {};
      return state.user;
    }

    function completionState(id) {
      return ensureUser().completed?.[id] || null; // "xp" | "no_xp" | null
    }

    function setCompleted(id, mode) {
      const user = ensureUser();
      user.completed = user.completed || {};
      user.completed[id] = mode;
      save();
    }

    function isDone(courseId, moduleId, taskId) {
      return !!completionState(uid(courseId, moduleId, taskId));
    }

    function getAttempts(id) {
      return Number(ensureUser().attempts?.[id] || 0);
    }

    function incAttempts(id) {
      const user = ensureUser();
      user.attempts = user.attempts || {};
      user.attempts[id] = getAttempts(id) + 1;
      save();
      return user.attempts[id];
    }

    function isSpoiled(id) {
      return !!ensureUser().spoiled?.[id];
    }

    function setSpoiled(id) {
      const user = ensureUser();
      user.spoiled = user.spoiled || {};
      user.spoiled[id] = true;
      save();
    }

    function getDraft(id) {
      return ensureUser().drafts?.[id] ?? "";
    }

    function setDraft(id, code) {
      const user = ensureUser();
      user.drafts = user.drafts || {};
      user.drafts[id] = code;
      save();
    }

    function getSolution(id) {
      return ensureUser().solutions?.[id];
    }

    function setSolution(id, code) {
      const user = ensureUser();
      user.solutions = user.solutions || {};
      user.solutions[id] = code;
      save();
    }

    // =========================================================
    // ЛОГ ПОМИЛОК
    // =========================================================

    function getErrorLogs(id) {
      return ensureUser().errorLogs?.[id] || [];
    }

    function addErrorLog(id, payload) {
      const user = ensureUser();
      user.errorLogs = user.errorLogs || {};
      user.errorLogs[id] = user.errorLogs[id] || [];

      user.errorLogs[id].unshift({
        at: new Date().toISOString(),
        ...(payload || {})
      });

      user.errorLogs[id] = user.errorLogs[id].slice(0, 20);
      save();
    }

    // =========================================================
    // БОРГИ
    // =========================================================

    function getDebts() {
      return ensureUser().debts || {};
    }

    function getDebt(id) {
      return getDebts()[id] || null;
    }

    /** Активний борг = ще не закритий */
    function hasActiveDebt(id) {
      const debt = getDebt(id);
      return !!debt && !debt.resolvedAt;
    }

    /**
     * @param reason "attempts" (автоматично) | "manual" (кнопка учня)
     */
    function addDebt(id, reason = "attempts") {
      if (completionState(id)) return null;   // вже виконано — борг не потрібен
      if (hasActiveDebt(id)) return getDebt(id);

      const user = ensureUser();
      user.debts = user.debts || {};

      user.debts[id] = {
        since: new Date().toISOString(),
        attempts: getAttempts(id),
        reason,
        resolvedAt: null,
        resolvedAttempts: null
      };

      save();
      return user.debts[id];
    }

    function resolveDebt(id) {
      const debt = getDebt(id);
      if (!debt || debt.resolvedAt) return null;

      debt.resolvedAt = new Date().toISOString();
      debt.resolvedAttempts = getAttempts(id);
      save();
      return debt;
    }

    /** Чи час автоматично записати борг */
    function shouldAutoDebt(id) {
      return getAttempts(id) >= DEBT_ATTEMPTS_THRESHOLD && !completionState(id);
    }

    /** Усі активні борги учня — для екрана «Мої борги» */
    function listActiveDebts() {
      const debts = getDebts();

      return Object.keys(debts)
        .filter((id) => !debts[id].resolvedAt)
        .map((id) => {
          const parsed = parseUid(id);
          const task = parsed
            ? getTask(parsed.courseId, parsed.moduleId, parsed.taskId)
            : null;
          const mod = parsed ? getModule(parsed.courseId, parsed.moduleId) : null;

          // задачу прибрали з курсу — борг більше не показуємо
          if (!task) return null;

          return {
            id,
            ...parsed,
            taskTitle: task?.title || parsed?.taskId || "Задача",
            moduleTitle: mod?.title || parsed?.moduleId || "",
            ...debts[id]
          };
        })
        .filter(Boolean)
        .sort((a, b) => String(a.since).localeCompare(String(b.since)));
    }

    function countResolvedDebts() {
      const debts = getDebts();
      return Object.keys(debts).filter((id) => debts[id].resolvedAt).length;
    }

    // =========================================================
    // ПРОГРЕС
    // =========================================================

    /**
     * @returns {{
     *   coreDone:number, coreTotal:number, corePct:number,
     *   allDone:number, allTotal:number, allPct:number,
     *   debts:number
     * }}
     */
    function moduleProgress(courseId, moduleId) {
      const tasks = getModuleTasks(courseId, moduleId);
      const coreIds = getCoreTaskIds(courseId, moduleId);

      let coreDone = 0;
      let allDone = 0;
      let debts = 0;

      tasks.forEach((task) => {
        const key = uid(courseId, moduleId, task.id);
        const done = !!completionState(key);
        const isCore = coreIds.some((id) => String(id) === String(task.id));

        if (done) {
          allDone++;
          if (isCore) coreDone++;
        } else if (isCore && hasActiveDebt(key)) {
          debts++;
        }
      });

      const corePct = coreIds.length ? Math.round((coreDone / coreIds.length) * 100) : 0;

      return {
        coreDone,
        coreTotal: coreIds.length,
        corePct,
        allDone,
        allTotal: tasks.length,
        allPct: tasks.length ? Math.round((allDone / tasks.length) * 100) : 0,
        debts,

        // сумісність зі старим кодом, який читав done/total/pct
        done: coreDone,
        total: coreIds.length,
        pct: corePct
      };
    }

    /**
     * Модуль пройдено, якщо закрито ядро.
     * Борг теж рахується як «пройдено далі» — він не блокує курс.
     */
    function isModuleCompleted(courseId, moduleId) {
      const mp = moduleProgress(courseId, moduleId);
      if (mp.coreTotal === 0) return false;
      return (mp.coreDone + mp.debts) === mp.coreTotal;
    }

    /** Ядро закрито повністю, без боргів (для значків) */
    function isModuleFullyCore(courseId, moduleId) {
      const mp = moduleProgress(courseId, moduleId);
      return mp.coreTotal > 0 && mp.coreDone === mp.coreTotal;
    }

    function isModuleMastered(courseId, moduleId) {
      const mp = moduleProgress(courseId, moduleId);
      return mp.allTotal > 0 && mp.allDone === mp.allTotal;
    }

    /**
     * Приймає або id курсу, або сам обʼєкт курсу —
     * щоб не ламати код, який передавав обʼєкт.
     */
    function courseProgress(courseOrId, options = {}) {
      const courseId = (courseOrId && typeof courseOrId === "object")
        ? courseOrId.id
        : courseOrId;

      const modules = listModules(courseId, options);

      let coreDone = 0;
      let coreTotal = 0;
      let allDone = 0;
      let allTotal = 0;
      let modulesCompleted = 0;

      modules.forEach((m) => {
        const mp = moduleProgress(courseId, m.id);
        coreDone += mp.coreDone;
        coreTotal += mp.coreTotal;
        allDone += mp.allDone;
        allTotal += mp.allTotal;
        if (isModuleCompleted(courseId, m.id)) modulesCompleted++;
      });

      const corePct = coreTotal ? Math.round((coreDone / coreTotal) * 100) : 0;

      return {
        coreDone,
        coreTotal,
        corePct,
        allDone,
        allTotal,
        allPct: allTotal ? Math.round((allDone / allTotal) * 100) : 0,
        modulesCompleted,
        modulesTotal: modules.length,

        // сумісність зі старим кодом
        done: coreDone,
        total: coreTotal,
        pct: corePct
      };
    }

    /** Чи закрите коло повністю (для значка кола) */
    function isCircleCompleted(courseId, circle) {
      const modules = listModules(courseId, { circle });
      if (!modules.length) return false;
      return modules.every((m) => isModuleCompleted(courseId, m.id));
    }

    // =========================================================
    // XP
    // =========================================================

    /**
     * Стара версія тримала xp числом. Приводимо до обʼєкта:
     * { total: 1250, python_basics: 1100, pygame_intro: 150 }
     */
    function normalizeXp() {
      const user = ensureUser();

      if (typeof user.xp === "number") {
        user.xp = { total: user.xp };
      }
      if (!user.xp || typeof user.xp !== "object") {
        user.xp = { total: 0 };
      }
      if (typeof user.xp.total !== "number") {
        user.xp.total = 0;
      }

      return user.xp;
    }

    function getTotalXp() {
      return Number(normalizeXp().total || 0);
    }

    function getCourseXp(courseId) {
      return Number(normalizeXp()[courseId] || 0);
    }

    function addXp(courseId, amount) {
      const xp = normalizeXp();
      const value = Number(amount || 0);

      xp.total = Number(xp.total || 0) + value;
      xp[courseId] = Number(xp[courseId] || 0) + value;

      save();
      return xp.total;
    }

    function xpMultiplier(attemptsBefore) {
      const attempts = Number(attemptsBefore || 0);
      const rule = XP_DECAY.find((r) => attempts < r.maxAttempts) ||
                   XP_DECAY[XP_DECAY.length - 1];
      return rule.multiplier;
    }

    /**
     * Скільки XP дати за задачу.
     * Борг, закритий пізніше, отримує ту саму XP — просто з нижчим множником,
     * бо спроб було багато. Штрафу «за борг» окремо немає.
     */
    function calculateXp({ baseXp = 0, attemptsBefore = 0, spoiled = false }) {
      if (spoiled) {
        return { base: baseXp, multiplier: 0, streakBonus: 0, total: 0, spoiled: true };
      }

      const multiplier = xpMultiplier(attemptsBefore);
      const base = Math.round(Number(baseXp || 0) * multiplier);

      let streakBonus = 0;
      if (STREAK_BONUS_ENABLED) {
        streakBonus = Math.min(STREAK_BONUS_MAX, Number(ensureUser().streak || 1));
      }

      return {
        base,
        multiplier,
        streakBonus,
        total: base + streakBonus,
        spoiled: false
      };
    }

    // =========================================================
    // ТОЧНІСТЬ (для другої вкладки рейтингу)
    // =========================================================

    /**
     * Точність = відсоток задач, розвʼязаних з 1–3 спроб.
     * Задачі з відкритим рішенням (spoiled) у знаменник не входять.
     */
    function getAccuracy() {
      const user = ensureUser();
      const completed = user.completed || {};
      const ids = Object.keys(completed);

      let solved = 0;
      let clean = 0;

      ids.forEach((id) => {
        if (isSpoiled(id)) return;
        solved++;
        if (getAttempts(id) <= 3) clean++;
      });

      return {
        solved,
        clean,
        pct: solved ? Math.round((clean / solved) * 100) : 0
      };
    }

    // =========================================================
    // ЗНАЧКИ
    // =========================================================

    function getBadges() {
      return ensureUser().badges || {};
    }

    function hasBadge(key) {
      return !!getBadges()[key];
    }

    function awardBadge(key) {
      if (!key || hasBadge(key)) return false;

      const user = ensureUser();
      user.badges = user.badges || {};
      user.badges[key] = new Date().toISOString();

      save();
      return true;
    }

    /** Тип значка за його ключем */
    function badgeKind(key) {
      const k = String(key || "");
      if (k.endsWith("_bronze")) return "bronze";
      if (k.endsWith("_silver")) return "silver";
      if (k.endsWith("_gold")) return "gold";
      if (k.includes("_circle")) return "circle";
      return "special";
    }

    function badgeXp(key) {
      return Number(BADGE_XP[badgeKind(key)] || 0);
    }

    function badgeTitle(key) {
      return BADGE_TITLES[key] || BADGE_TITLES[badgeKind(key)] || "🏅 Новий значок";
    }

    /**
     * Перевіряє значки модуля після виконання задачі.
     * @returns {string[]} ключі щойно виданих значків
     */
    function evaluateModuleBadges(courseId, moduleId) {
      const awarded = [];
      const mp = moduleProgress(courseId, moduleId);

      if (isModuleFullyCore(courseId, moduleId)) {
        if (awardBadge(`${moduleId}_bronze`)) awarded.push(`${moduleId}_bronze`);
      }
      if (mp.allTotal && mp.allDone / mp.allTotal >= 0.5) {
        if (awardBadge(`${moduleId}_silver`)) awarded.push(`${moduleId}_silver`);
      }
      if (isModuleMastered(courseId, moduleId)) {
        if (awardBadge(`${moduleId}_gold`)) awarded.push(`${moduleId}_gold`);
      }

      const mod = getModule(courseId, moduleId);
      if (mod?.circle && isCircleCompleted(courseId, mod.circle)) {
        const key = `${courseId}_circle${mod.circle}`;
        if (awardBadge(key)) awarded.push(key);
      }

      const resolved = countResolvedDebts();
      if (resolved >= 5 && awardBadge("unbreakable")) awarded.push("unbreakable");

      return awarded;
    }

    // =========================================================
    // СПИСОК ЗАДАЧ ДЛЯ UI
    // =========================================================

    /**
     * Замінює старий visibleTaskRefs. Фільтра по рівню більше немає —
     * модуль належить колу, всі його задачі показуються.
     */
    function listTasks(courseId, moduleId) {
      const coreIds = getCoreTaskIds(courseId, moduleId);

      return getModuleTasks(courseId, moduleId).map((task, index) => {
        const key = uid(courseId, moduleId, task.id);
        const cs = completionState(key);

        return {
          task,
          taskId: task.id,
          key,
          index,
          core: coreIds.some((id) => String(id) === String(task.id)),
          done: !!cs,
          noXp: cs === "no_xp",
          debt: hasActiveDebt(key),
          attempts: getAttempts(key)
        };
      });
    }

    // =========================================================

    return {
      // константи
      DEBT_ATTEMPTS_THRESHOLD,

      // ключі
      uid,
      parseUid,

      // пошук
      getCourse,
      getModule,
      getModuleTasks,
      getTask,
      getTaskIndex,
      listModules,
      getPrevModule,

      // ядро
      getCoreTaskIds,
      isCoreTask,

      // виконання
      completionState,
      setCompleted,
      isDone,
      getAttempts,
      incAttempts,
      isSpoiled,
      setSpoiled,
      getDraft,
      setDraft,
      getSolution,
      setSolution,
      getErrorLogs,
      addErrorLog,

      // борги
      getDebts,
      getDebt,
      hasActiveDebt,
      addDebt,
      resolveDebt,
      shouldAutoDebt,
      listActiveDebts,
      countResolvedDebts,

      // прогрес
      moduleProgress,
      isModuleCompleted,
      isModuleFullyCore,
      isModuleMastered,
      courseProgress,
      isCircleCompleted,

      // xp
      normalizeXp,
      getTotalXp,
      getCourseXp,
      addXp,
      xpMultiplier,
      calculateXp,

      // точність
      getAccuracy,

      // значки
      getBadges,
      hasBadge,
      awardBadge,
      badgeKind,
      badgeXp,
      badgeTitle,
      evaluateModuleBadges,

      // ui
      listTasks
    };
  }

  return { create };
})();
