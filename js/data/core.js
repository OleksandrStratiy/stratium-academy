// js/data/core.js
//
// Реєстр курсів і модулів (версія 4).
//
// Що нового:
//  1. У курсу зʼявились status ("active" | "draft") і hasCircles.
//     Курс у статусі draft видно тільки вчителю — можна наповнювати
//     новий курс, не показуючи його дітям.
//
//  2. Модуль має circle (коло спіралі) і order (порядок усередині кола).
//
//  3. Зʼявилась перевірка контенту: при завантаженні портал сам скаже
//     в консолі, якщо в задачі немає id, якщо id повторюються
//     або якщо в модулі не розмічене ядро.
//     Це страховка на час, поки ти пишеш задачі.

(function () {
  "use strict";

  // Єдина база курсів
  window.DB = window.DB || [];

  // Вмикає/вимикає перевірку контенту в консолі.
  // Постав false, коли контент буде готовий.
  const VALIDATE_CONTENT = true;

  function getCourse(courseId) {
    return window.DB.find((c) => String(c.id) === String(courseId)) || null;
  }

  // ===========================================================
  // РЕЄСТРАЦІЯ КУРСУ
  // ===========================================================

  window.registerCourse = function registerCourse(course) {
    if (!course || !course.id) {
      throw new Error("registerCourse: потрібен course.id");
    }

    if (getCourse(course.id)) {
      console.warn(`[core] Курс "${course.id}" вже зареєстрований — пропускаю.`);
      return;
    }

    window.DB.push({
      status: "active",     // active | draft
      hasCircles: false,    // чи ділиться курс на кола
      icon: "📘",
      desc: "",
      ...course,
      modules: course.modules || []
    });
  };

  // ===========================================================
  // ДОДАВАННЯ МОДУЛЯ
  // ===========================================================

  window.addModule = function addModule(courseId, moduleObj) {
    const course = getCourse(courseId);

    if (!course) {
      throw new Error(`addModule: курс не знайдено — ${courseId}`);
    }
    if (!moduleObj || !moduleObj.id) {
      throw new Error(`addModule: у модуля курсу "${courseId}" немає id`);
    }

    if (course.modules.some((m) => String(m.id) === String(moduleObj.id))) {
      console.warn(`[core] Модуль "${moduleObj.id}" вже доданий — пропускаю.`);
      return;
    }

    const normalized = {
      circle: 1,
      order: 999,
      unit: "",
      icon: "ri-folder-line",
      color: "var(--text-dim)",
      desc: "",
      ...moduleObj,
      tasks: moduleObj.tasks || []
    };

    course.modules.push(normalized);

    if (VALIDATE_CONTENT) {
      validateModule(courseId, normalized);
    }
  };

  // ===========================================================
  // ПЕРЕВІРКА КОНТЕНТУ
  // ===========================================================

  function validateModule(courseId, mod) {
    const where = `${courseId} / ${mod.id}`;
    const problems = [];

    if (!mod.tasks.length) {
      problems.push("немає жодної задачі");
    }

    if (mod.order === 999) {
      problems.push("не вказано order — модуль стане в кінець списку");
    }

    if (!mod.unit) {
      problems.push("не вказано unit — картка покаже «Без розділу»");
    }

    // id задач
    const seen = new Set();
    mod.tasks.forEach((task, index) => {
      if (!task.id) {
        problems.push(`задача #${index + 1} ("${task.title || "без назви"}") не має id`);
        return;
      }
      if (seen.has(task.id)) {
        problems.push(`id "${task.id}" повторюється`);
      }
      seen.add(task.id);
    });

    // ядро
    const coreCount = mod.tasks.filter((t) => t.core === true).length;
    if (coreCount === 0) {
      problems.push("не розмічене ядро (core: true) — ядром стануть перші 5 задач");
    } else if (coreCount > 8) {
      problems.push(`ядро завелике (${coreCount} задач) — рекомендовано 4–6`);
    }

    if (problems.length) {
      console.warn(`[контент] ${where}:\n  • ${problems.join("\n  • ")}`);
    }
  }

  /**
   * Ручна перевірка всього контенту. Виклич у консолі: checkContent()
   */
  window.checkContent = function checkContent() {
    let total = 0;

    window.DB.forEach((course) => {
      console.group(`Курс: ${course.title} (${course.id}) — ${course.status}`);

      course.modules.forEach((mod) => {
        total += mod.tasks.length;
        validateModule(course.id, mod);
      });

      console.log(`Модулів: ${course.modules.length}`);
      console.groupEnd();
    });

    console.log(`Разом задач: ${total}`);
  };

  // ===========================================================
  // ПРАКТИКУМ (окрема база для задач, які видає вчитель)
  // ===========================================================

  window.PRACTICE_DB = window.PRACTICE_DB || [];

  window.addPracticeModule = function addPracticeModule(moduleObj) {
    if (!moduleObj || !moduleObj.id) {
      console.warn("[core] addPracticeModule: немає id");
      return;
    }

    if (window.PRACTICE_DB.some((m) => String(m.id) === String(moduleObj.id))) {
      console.warn(`[core] Практикум "${moduleObj.id}" вже доданий — пропускаю.`);
      return;
    }

    window.PRACTICE_DB.push({
      ...moduleObj,
      source: "practice",
      teacherOnly: true,
      tasks: moduleObj.tasks || []
    });
  };

  // ===========================================================
  // ОГОЛОШЕННЯ КУРСІВ
  // ===========================================================

  registerCourse({
    id: "python_basics",
    title: "Основи Python",
    icon: "🐍",
    desc: "Від print() до умов і циклів. Три рівні: Junior, Middle, Senior.",
    status: "active",
    hasCircles: true,
    circles: [
      { id: 1, title: "🟢 Junior",    desc: "Базові команди й конструкції" },
      { id: 2, title: "🟡 Middle",  desc: "Ті самі теми глибше + нові інструменти" },
      { id: 3, title: "🔴 Senior",   desc: "Складні задачі, функції, структури даних" }
    ],
    modules: []
  });

  registerCourse({
    id: "web_basics",
    title: "Веб-розробка",
    icon: "🌐",
    lang: "web",
    desc: "HTML, CSS і JavaScript: від першої сторінки до власних вебзастосунків. Три рівні: Junior, Middle, Senior.",
    status: "active",
    hasCircles: true,
    circles: [
      { id: 1, title: "🟢 Junior", desc: "HTML і CSS: перші сторінки" },
      { id: 2, title: "🟡 Middle", desc: "Сучасна верстка і перший JavaScript" },
      { id: 3, title: "🔴 Senior", desc: "Вебзастосунки на JavaScript" }
    ],
    modules: []
  });

  registerCourse({
    id: "cpp_basics",
    title: "C++",
    icon: "⚡",
    lang: "cpp",
    desc: "Від першої програми до олімпіадних задач з інформатики. Три рівні: Junior, Middle, Senior.",
    status: "active",
    hasCircles: true,
    circles: [
      { id: 1, title: "🟢 Junior", desc: "Перші програми, розгалуження і цикли" },
      { id: 2, title: "🟡 Middle", desc: "Масиви, рядки, функції та ідеї олімпіадних задач" },
      { id: 3, title: "🔴 Senior", desc: "Алгоритми й задачі обласного рівня" }
    ],
    modules: []
  });

  registerCourse({
    id: "bit_game",
    title: "Пригоди Біта",
    icon: "🤖",
    lang: "game",
    desc: "Гра для тих, хто тільки починає: веди робота блоками, а потім пиши ті самі команди на Python. Від 5 класу.",
    status: "active",
    hasCircles: false,
    modules: []
  });

  registerCourse({
    id: "pygame_intro",
    title: "Pygame",
    icon: "🎮",
    lang: "pygame",
    desc: "Малюй кодом, оживляй малюнки й роби власні ігри на Python.",
    status: "active",
    hasCircles: false,
    modules: []
  });

  registerCourse({
    id: "arduino_basics",
    title: "Arduino",
    icon: "🔌",
    lang: "arduino",
    desc: "Світлодіоди, кнопки, датчики й робот: плата працює просто на сторінці, а скетч підходить і до справжньої.",
    status: "active",
    hasCircles: false,
    modules: []
  });

})();
