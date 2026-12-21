window.App = window.App || {};

/**
 * levels.js — рівні Junior / Middle / Senior.
 *
 * Модуль курсу, як і раніше, належить «колу» (circle: 1|2|3) — це й є рівень.
 * Рівень N відкритий, якщо виконується хоча б одне:
 *   • учитель задав класу стартовий рівень N або вищий;
 *   • закрито обовʼязкові задачі всіх модулів рівня N-1;
 *   • складено іспит: усі «боси» рівня N-1 без перегляду рішення.
 */
window.App.levels = (function () {
  "use strict";

  const LIST = [
    { id: 1, icon: "🟢", name: "Junior", desc: "Базові команди й конструкції" },
    { id: 2, icon: "🟡", name: "Middle", desc: "Ті самі теми глибше + нові інструменти" },
    { id: 3, icon: "🔴", name: "Senior", desc: "Складні задачі та структури даних" }
  ];

  /** Ключ у classes.core_override — щоб не міняти структуру бази */
  const CLASS_KEY = "__start_level";

  function get(id) {
    return LIST.find((l) => l.id === Number(id)) || LIST[0];
  }

  function create({ state, progress, save = () => {} }) {
    const startLevel = () => get(state.user?.classStartLevel).id;

    function bossTasks(courseId, level) {
      const result = [];
      progress.listModules(courseId, { circle: level }).forEach((mod) => {
        progress.listTasks(courseId, mod.id)
          .filter((ref) => ref.task.kind === "boss")
          .forEach((ref) => result.push({
            moduleId: mod.id,
            moduleTitle: mod.title,
            taskId: ref.taskId,
            title: ref.task.title,
            done: !!progress.completionState(ref.key),
            passed: !!progress.completionState(ref.key) && !progress.isSpoiled(ref.key)
          }));
      });
      return result;
    }

    function examPassed(courseId, level) {
      const bosses = bossTasks(courseId, level);
      return bosses.length > 0 && bosses.every((b) => b.passed);
    }

    /** Відкритий рівень запамʼятовуємо: нові задачі в курсі не мають його зачиняти */
    function remember(courseId, n) {
      if (!state.user) return;
      const map = state.user.levelsUnlocked || (state.user.levelsUnlocked = {});
      if ((map[courseId] || 0) < n) {
        map[courseId] = n;
        save();
      }
    }

    function isAvailable(courseId, level) {
      const n = Number(level) || 1;
      if (state.user?.role === "teacher") return true;
      if (n <= startLevel()) return true;
      if (n <= Number(state.user?.levelsUnlocked?.[courseId] || 0)) return true;

      // На рівні вже є розвʼязані задачі — він залишається відкритим,
      // навіть якщо згодом змінились обовʼязкові задачі
      const started = progress.listModules(courseId, { circle: n })
        .some((m) => progress.moduleProgress(courseId, m.id).allDone > 0);
      if (started) return true;

      const open = progress.isCircleCompleted(courseId, n - 1) || examPassed(courseId, n - 1);
      if (open) remember(courseId, n);
      return open;
    }

    /** Іспит, доступний зараз: з найвищого відкритого рівня на наступний */
    function exam(courseId) {
      if (state.user?.role === "teacher") return null;

      for (const level of LIST) {
        if (isAvailable(courseId, level.id)) continue;

        const from = level.id - 1;
        const tasks = bossTasks(courseId, from);
        return tasks.length ? { from: get(from), to: level, tasks } : null;
      }
      return null;
    }

    /** Бос іспиту відкривається, навіть якщо його модуль ще заблокований */
    function isExamTask(courseId, moduleId, taskId) {
      if (state.user?.focusModule) return false;

      const current = exam(courseId);
      return !!current && current.tasks.some(
        (t) => String(t.moduleId) === String(moduleId) && String(t.taskId) === String(taskId)
      );
    }

    return { isAvailable, exam, isExamTask, startLevel };
  }

  return { LIST, CLASS_KEY, get, create };
})();
