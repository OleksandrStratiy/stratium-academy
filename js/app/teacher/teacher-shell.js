window.App = window.App || {};

/**
 * teacher-shell.js — каркас кабінету (версія 4)
 *
 * Було: Дашборд · Класи · Завдання · Перевірити
 * Стало: Клас · Завдання · Перевірити
 *
 * Дашборд прибрано — він дублював вкладку «Класи».
 * Його зміст (хто відстає, топ учнів) переїхав усередину класу.
 */
window.App.teacherShell = (function () {
  "use strict";

  function create(deps) {
    const { $, state } = deps;

    function getTeacherTab() {
      const raw = state.teacherUI?.tab || "classes";
      // сумісність зі старим станом
      if (raw === "dashboard") return "classes";
      return ["classes", "assignments"].includes(raw) ? raw : "classes";
    }

    function setTeacherTab(tab) {
      state.teacherUI = state.teacherUI || {};
      state.teacherUI.tab = tab === "assignments" ? "assignments" : "classes";
    }

    function getTeacherAssignmentsTab() {
      const raw = state.teacherAssignmentsUI?.mainTab || "issue";
      if (raw === "bank") return "issue";
      if (raw === "grading") return "review";
      return ["issue", "review"].includes(raw) ? raw : "issue";
    }

    function setTeacherAssignmentsTab(tab) {
      state.teacherAssignmentsUI = state.teacherAssignmentsUI || {};
      state.teacherAssignmentsUI.mainTab = tab === "review" ? "review" : "issue";
    }

    /**
     * @param {string} contentHtml
     * @param {string} focusBanner — рядок з активними фокусами (може бути порожній)
     */
    function renderShell(contentHtml = "", focusBanner = "") {
      const tab = getTeacherTab();
      const aTab = getTeacherAssignmentsTab();
      const assignmentsActive = tab === "assignments";

      return `
        <section class="teacher-shell teacher-shell--v2">
          <div class="teacher-shell__head teacher-shell__head--simple">
            <div class="teacher-shell__title-wrap">
              <h2 class="teacher-shell__title">Кабінет вчителя</h2>
              <p class="teacher-shell__sub">Класи, учні та завдання</p>
            </div>
          </div>

          ${focusBanner}

          <div class="teacher-shell__navline">
            <div class="teacher-tabs teacher-tabs--unified">
              <button type="button"
                      class="teacher-tab ${tab === "classes" ? "active" : ""}"
                      data-teacher-tab="classes">
                <i class="ri-group-line"></i>
                <span>Класи</span>
              </button>

              <span class="teacher-tabs__divider" aria-hidden="true"></span>

              <button type="button"
                      class="teacher-tab teacher-tab--task ${assignmentsActive && aTab === "issue" ? "active" : ""}"
                      data-teacher-assignments-tab="issue">
                <i class="ri-book-open-line"></i>
                <span>Завдання</span>
              </button>

              <button type="button"
                      class="teacher-tab teacher-tab--task ${assignmentsActive && aTab === "review" ? "active" : ""}"
                      data-teacher-assignments-tab="review">
                <i class="ri-check-double-line"></i>
                <span>Перевірити</span>
              </button>
            </div>
          </div>

          <div id="teacherInnerView" class="teacher-inner-view">
            ${contentHtml}
          </div>
        </section>
      `;
    }

    function bindTabEvents(onChange) {
      const root = $("teacherContent");
      if (!root) return;

      root.querySelectorAll("[data-teacher-tab]").forEach((btn) => {
        btn.addEventListener("click", () => {
          setTeacherTab(btn.getAttribute("data-teacher-tab"));
          if (typeof onChange === "function") onChange(getTeacherTab());
        });
      });

      root.querySelectorAll("[data-teacher-assignments-tab]").forEach((btn) => {
        btn.addEventListener("click", () => {
          setTeacherTab("assignments");
          setTeacherAssignmentsTab(btn.getAttribute("data-teacher-assignments-tab"));
          if (typeof onChange === "function") onChange("assignments");
        });
      });
    }

    return {
      getTeacherTab,
      setTeacherTab,
      getTeacherAssignmentsTab,
      setTeacherAssignmentsTab,
      renderShell,
      bindTabEvents
    };
  }

  return { create };
})();
