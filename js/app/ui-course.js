window.App = window.App || {};

/**
 * ui-course.js — сторінка курсу (версія 4)
 *
 * Що змінилось:
 *  • замість вибору складності Junior/Middle/Senior — перемикач кіл;
 *  • коло не «фільтрує задачі», а показує свій набір модулів;
 *  • наступне коло закрите, поки не пройдене попереднє;
 *  • картки згруповані по розділах (unit);
 *  • прогрес показує ядро окремо від загальної кількості.
 */
window.App.uiCourse = (function () {
  "use strict";

  function create(deps) {
    const {
      $,
      DB,
      CIRCLES,
      escapeHtml,
      state,
      moduleProgress,
      isModuleCompleted,
      listModules,
      getCurrentCircle,
      setCurrentCircle,
      isCircleAvailable,
      setActiveView,
      viewModules,
      renderSidebarModulesOnly,
      goto,
      toast,
      canOpenModule
    } = deps;

    // =========================================================
    // ПЕРЕМИКАЧ КІЛ
    // =========================================================

    function renderCircleSelector(course, activeCircle) {
      if (!course.hasCircles) return "";

      const circles = course.circles || CIRCLES || [];

      const buttons = circles.map((c) => {
        const available = isCircleAvailable(course.id, c.id);
        const isActive = Number(c.id) === Number(activeCircle);

        const icon = String(c.title || "").split(" ")[0];
        const name = String(c.title || "").split(" ").slice(1).join(" ");

        return `
          <button class="lvl-btn ${isActive ? "active" : ""} ${available ? "" : "locked"}"
                  data-set-circle="${c.id}"
                  data-available="${available ? "1" : "0"}"
                  style="${available ? "" : "opacity:.5; cursor:not-allowed;"}">
            <div class="lvl-icon">${available ? icon : "🔒"}</div>
            <div class="lvl-info">
              <div class="lvl-name">${escapeHtml(name)}</div>
              <div class="lvl-desc">${escapeHtml(available ? (c.desc || "") : "Заверши попереднє коло")}</div>
            </div>
          </button>
        `;
      }).join("");

      return `
        <div class="level-selector-inline" id="levelCards">
          <div class="level-selector-header">
            <span>🌀 Коло навчання</span>
            <div class="info-tooltip">
              <i class="ri-question-line"></i>
              <div class="tooltip-text">
                Кожне коло повертається до тих самих тем глибше й додає нові.
                Пройдене коло залишається відкритим — до нього можна повернутись
                для повторення.
              </div>
            </div>
          </div>
          <div class="level-options">
            ${buttons}
          </div>
        </div>
      `;
    }

    // =========================================================
    // КАРТКА МОДУЛЯ
    // =========================================================

    function renderModuleCard(course, mod) {
      const mp = moduleProgress(course.id, mod.id);
      const completed = isModuleCompleted(course.id, mod.id);
      const mastered = mp.allTotal > 0 && mp.allDone === mp.allTotal;
      const unlocked = typeof canOpenModule === "function"
        ? canOpenModule(course.id, mod.id)
        : true;

      const restCount = mp.allTotal - mp.allDone;

      // Підпис під прогресом
      let footer = "";
      if (mastered) {
        footer = `<span style="color:var(--success);">🏆 Пройдено повністю</span>`;
      } else if (completed && restCount > 0) {
        footer = `<span style="color:var(--warn);">✅ Ядро закрито • ще ${restCount} задач</span>`;
      } else {
        footer = `Обовʼязкові: ${mp.coreDone}/${mp.coreTotal} • усього ${mp.allDone}/${mp.allTotal}`;
      }

      return `
        <div class="card ${unlocked ? "" : "locked"}"
             data-open-module="${unlocked ? `${course.id}|${mod.id}` : ""}"
             style="${unlocked ? "" : "opacity:.55; cursor:not-allowed;"}">

          <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:10px;">
            <div style="font-size:34px; margin-bottom:10px; color:${mod.color || "inherit"}">
              ${mod.icon ? `<i class="${mod.icon}"></i>` : "📘"}
            </div>
            ${mp.debts ? `<div style="font-size:12px; color:#fcd34d;" title="Позначено як складні">📌 ${mp.debts}</div>` : ""}
          </div>

          <h3>
            ${escapeHtml(mod.title)}
            ${mastered ? " 🏆" : completed ? " ✅" : ""}
            ${!unlocked ? " 🔒" : ""}
          </h3>

          <p>${escapeHtml(mod.desc || "Практика + мініконтроль")}</p>

          <div class="progress-line">
            <div class="progress-fill" style="width:${mp.corePct}%"></div>
          </div>

          <div style="font-size:12px; margin-top:6px; color:var(--text-dim); text-align:right">
            ${footer}
          </div>
        </div>
      `;
    }

    // =========================================================
    // ГОЛОВНИЙ РЕНДЕР
    // =========================================================

    function renderCourseModules(courseId) {
      const course = DB.find((c) => String(c.id) === String(courseId));

      if (!course) {
        toast("Курс не знайдено");
        goto("/home");
        return;
      }

      setActiveView(viewModules);

      $("breadcrumbs").innerHTML =
        `<span class="crumb" data-crumb-home style="cursor:pointer">Головна</span> / ${escapeHtml(course.title)}`;

      $("modulesTitle").textContent = course.title;

      const activeCircle = course.hasCircles ? getCurrentCircle() : null;

      $("modulesDesc").innerHTML = `
        <p style="color:var(--text-dim); margin-bottom:20px; font-size:16px;">
          ${escapeHtml(course.desc || "Обери модуль")}
        </p>
        ${renderCircleSelector(course, activeCircle)}
      `;

      // --- перемикання кола ---
      document.querySelectorAll("[data-set-circle]").forEach((btn) => {
        btn.onclick = () => {
          if (btn.getAttribute("data-available") !== "1") {
            toast("🔒 Спочатку заверши попереднє коло");
            return;
          }

          const next = Number(btn.getAttribute("data-set-circle"));
          if (next === Number(activeCircle)) return;

          setCurrentCircle(next);
          renderCourseModules(course.id);

          const circle = (course.circles || CIRCLES || []).find((c) => Number(c.id) === next);
          toast(`Коло: ${circle ? circle.title : next}`);
        };
      });

      // --- модулі ---
      const modules = course.hasCircles
        ? listModules(course.id, { circle: activeCircle })
        : listModules(course.id);

      const list = $("modulesList");

      if (!modules.length) {
        list.innerHTML = `
          <div style="padding:30px; color:var(--text-dim); text-align:center; font-weight:700;">
            У цьому колі поки немає модулів.
          </div>
        `;
        renderSidebarModulesOnly(courseId);
        return;
      }

      // Групування по розділах (unit)
      const units = [];
      modules.forEach((m) => {
        const unit = m.unit || "";
        let bucket = units.find((u) => u.unit === unit);
        if (!bucket) {
          bucket = { unit, items: [] };
          units.push(bucket);
        }
        bucket.items.push(m);
      });

      const hasNamedUnits = units.some((u) => u.unit);

      list.innerHTML = units.map((bucket) => {
        const heading = hasNamedUnits && bucket.unit
          ? `<div class="unit-heading" style="grid-column:1/-1; margin:18px 0 4px; color:var(--text-dim); font-size:12px; font-weight:900; letter-spacing:.05em;">
               ${escapeHtml(bucket.unit.toUpperCase())}
             </div>`
          : "";

        return heading + bucket.items.map((m) => renderModuleCard(course, m)).join("");
      }).join("");

      list.querySelectorAll("[data-open-module]").forEach((card) => {
        card.addEventListener("click", () => {
          const value = card.getAttribute("data-open-module");
          if (!value) return;

          const [cid, mid] = value.split("|");
          const tasks = window.App.progress && typeof deps.listTasks === "function"
            ? deps.listTasks(cid, mid)
            : null;

          // Відкриваємо першу невиконану задачу, якщо можемо її визначити
          if (tasks && tasks.length) {
            const next = tasks.find((t) => !t.done) || tasks[0];
            goto(`/lesson/${cid}/${mid}/${next.taskId}`);
          } else {
            goto(`/lesson/${cid}/${mid}/0`);
          }
        });
      });

      document.querySelectorAll("[data-crumb-home]").forEach((el) => {
        el.onclick = () => goto("/home");
      });

      renderSidebarModulesOnly(courseId);
    }

    return {
      renderCourseModules
    };
  }

  return { create };
})();
