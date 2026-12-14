window.App = window.App || {};

/**
 * ui-teacher.js — збірка кабінету вчителя (версія 4)
 *
 * Дашборд прибрано. Лишилось дві логічні частини:
 *   • Класи      — teacher-classes.js
 *   • Завдання   — teacher-assignments.js (вкладки «Завдання» і «Перевірити»)
 */
window.App.uiTeacher = (function () {
  "use strict";

  function create(deps) {
    const { $, state, save, toast, supa } = deps;

    const shellApi = window.App.teacherShell.create({ $, state });

    let focusBanner = "";

    const classesApi = window.App.teacherClasses.create({
      $,
      state,
      save,
      toast,
      supa,

      onOpenAssignmentsForClass: async (classCode) => {
        state.teacherAssignmentsUI = state.teacherAssignmentsUI || {};
        Object.assign(state.teacherAssignmentsUI, {
          mainTab: "issue",
          issueClassCode: classCode || "",
          issueTargetType: "class",
          issueStudentId: "",
          issuedClassFilter: classCode || "all",
          issuedSearch: ""
        });

        shellApi.setTeacherTab("assignments");
        save?.();
        await renderCurrentTab();
      },

      onOpenAssignmentsForStudent: async ({ classCode, studentId, assignmentTitle = "" }) => {
        state.teacherAssignmentsUI = state.teacherAssignmentsUI || {};
        Object.assign(state.teacherAssignmentsUI, {
          mainTab: "review",
          issueClassCode: classCode || "",
          issueTargetType: "student",
          issueStudentId: studentId || "",
          issuedClassFilter: classCode || "all",
          issuedSearch: assignmentTitle || "",
          issuedStudentFilter: studentId || "all",
          issuedStatusFilter: "all"
        });

        shellApi.setTeacherTab("assignments");
        save?.();
        await renderCurrentTab();
      }
    });

    // банер активних фокусів живе в шапці кабінету
    classesApi.onBanner((html) => {
      focusBanner = html || "";
      const root = $("teacherContent");
      const existing = root?.querySelector(".tc-banner");

      // перемальовуємо тільки шапку, не чіпаючи вміст
      if (existing) existing.outerHTML = focusBanner;
      else if (focusBanner && root) {
        const nav = root.querySelector(".teacher-shell__navline");
        if (nav) nav.insertAdjacentHTML("beforebegin", focusBanner);
      }
    });

    const issueApi = window.App.teacherIssue.create({
      $,
      state,
      save,
      toast,
      supa,
      onIssued: async () => {
        // після видачі одразу показуємо, що вийшло
        shellApi.setTeacherAssignmentsTab("review");
        save?.();
        await renderCurrentTab();
      }
    });

    const assignmentsApi = window.App.teacherAssignments.create({
      $,
      state,
      save,
      toast,
      supa,
      onBackToClasses: async () => {
        shellApi.setTeacherTab("classes");
        save?.();
        await renderCurrentTab();
      }
    });

    async function renderCurrentTab() {
      const root = $("teacherContent");
      if (!root) return;

      const tab = shellApi.getTeacherTab();

      const assignmentsTab = shellApi.getTeacherAssignmentsTab();
      const isIssue = tab === "assignments" && assignmentsTab === "issue";

      const inner = tab === "assignments"
        ? (isIssue ? issueApi.renderLoading() : assignmentsApi.renderLoading())
        : classesApi.renderLoading();

      root.innerHTML = shellApi.renderShell(inner, focusBanner);

      shellApi.bindTabEvents(async () => {
        save?.();
        await renderCurrentTab();
      });

      if (tab === "assignments") {
        // «Завдання» — нова вкладка видачі, «Перевірити» — стара
        if (isIssue) {
          await issueApi.mount();
        } else {
          await assignmentsApi.mount();
        }
      } else {
        await classesApi.mount();
      }
    }

    function renderDashboard() {
      state.teacherUI = state.teacherUI || { tab: "classes" };
      renderCurrentTab();
    }

    return { renderDashboard };
  }

  return { create };
})();
