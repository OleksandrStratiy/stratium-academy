window.App = window.App || {};

/**
 * sidebar.js — ліве меню (версія 4)
 *
 * Що змінилось:
 *  • задачі відкриваються за стабільним id, а не за позицією;
 *  • прогрес модуля показує ядро окремо від загальної кількості;
 *  • обовʼязкові задачі позначені крапкою, борги — 📌;
 *  • прибрано дубль кнопки «Довідник Python».
 */
window.App.sidebar = (function () {
  "use strict";

  function create(deps) {
    const {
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
    } = deps;

    function isRoute(name) {
      const p = routeParse();
      return (p[0] || "home") === name;
    }

    // =========================================================
    // Спільні кнопки внизу меню
    // =========================================================

    function commonNavButtons(active = "") {
      return `
        <button class="menu-btn ${active === "reference" ? "active" : ""}" data-nav="reference">
          <i class="ri-book-open-line"></i> Теорія
        </button>

        <button class="menu-btn ${active === "leaderboard" ? "active" : ""}" data-nav="leaderboard">
          <i class="ri-trophy-line"></i> Рейтинг
        </button>

        <button class="menu-btn" data-nav="settings">
          <i class="ri-settings-3-line"></i> Налаштування
        </button>
      `;
    }

    function bindNav(root) {
      root.querySelectorAll("[data-nav]").forEach((btn) => {
        const to = btn.getAttribute("data-nav");

        btn.onclick = () => {
          if (to === "settings") {
            if (typeof openSettings === "function") openSettings();
            return;
          }
          goto(`/${to}`);
        };
      });
    }

    // =========================================================
    // ГОЛОВНА
    // =========================================================

    function renderSidebarHome() {
      const sb = $("sidebarContent");
      if (!sb) return;

      let roleBadge = "";
      let teacherBtn = "";

      const role = state?.user?.role;

      if (role === "teacher") {
        roleBadge = `
          <div style="background:rgba(139,92,246,.15); color:var(--text); border:1px solid rgba(139,92,246,.3);
                      padding:4px 10px; border-radius:8px; font-size:11px; font-weight:800;
                      display:inline-block; margin-bottom:16px;">
            👨‍🏫 Вчитель
          </div>`;

        teacherBtn = `
          <button class="menu-btn ${isRoute("teacher") ? "active" : ""}" data-nav="teacher" style="color:var(--ink-violet);">
            <i class="ri-dashboard-3-line"></i> Кабінет Вчителя
          </button>`;
      } else if (role === "student") {
        const code = state.user.class_code
          ? ` (${escapeHtml(state.user.class_code)})`
          : "";

        roleBadge = `
          <div style="background:rgba(14,165,233,.15); color:var(--text); border:1px solid rgba(14,165,233,.3);
                      padding:4px 10px; border-radius:8px; font-size:11px; font-weight:800;
                      display:inline-block; margin-bottom:16px;">
            🎒 Учень${code}
          </div>`;
      } else if (state?.user) {
        roleBadge = `
          <div style="background:var(--fill-05); color:var(--text-dim); border:1px solid var(--border);
                      padding:4px 10px; border-radius:8px; font-size:11px; font-weight:800;
                      display:inline-block; margin-bottom:16px;">
            💻 Локально
          </div>`;
      }

      sb.innerHTML = `
        <div style="padding:0 10px; text-align:center;">
          <div style="font-size:16px; font-weight:900; color:var(--text); margin-bottom:4px;">
            ${escapeHtml(state?.user?.name || "Гість")}
          </div>
          ${roleBadge}
        </div>

        <button class="menu-btn ${isRoute("home") ? "active" : ""}" data-nav="home">
          <i class="ri-home-4-line"></i> Головна
        </button>

        ${teacherBtn}
        ${commonNavButtons(isRoute("reference") ? "reference" : isRoute("leaderboard") ? "leaderboard" : "")}
      `;

      bindNav(sb);
    }

    // =========================================================
    // СПИСОК МОДУЛІВ КУРСУ
    // =========================================================

    function renderSidebarModulesOnly(courseId) {
      const sb = $("sidebarContent");
      if (!sb) return;

      const course = DB.find((c) => String(c.id) === String(courseId));
      if (!course) {
        renderSidebarHome();
        return;
      }

      const modules = listModules(courseId);

      // Групуємо по колах, якщо курс спіральний
      let modulesHtml = "";

      if (course.hasCircles) {
        const byCircle = {};
        modules.forEach((m) => {
          const c = Number(m.circle || 1);
          byCircle[c] = byCircle[c] || [];
          byCircle[c].push(m);
        });

        modulesHtml = Object.keys(byCircle)
          .sort((a, b) => Number(a) - Number(b))
          .map((circle) => `
            <div style="margin:14px 0 6px; padding:0 10px; color:var(--text-dim); font-size:11px; font-weight:900;">
              ${circle === "1" ? "🟢 JUNIOR" : circle === "2" ? "🟡 MIDDLE" : "🔴 SENIOR"}
            </div>
            ${byCircle[circle].map((m) => moduleButton(course, m)).join("")}
          `).join("");
      } else {
        modulesHtml = modules.map((m) => moduleButton(course, m)).join("");
      }

      sb.innerHTML = `
        <button class="menu-btn" data-nav="home">
          <i class="ri-home-4-line"></i> Головна
        </button>

        <div style="margin:12px 0 8px; padding:0 10px; color:var(--text-dim); font-size:12px; font-weight:900;">
          ${escapeHtml(course.title.toUpperCase())}
        </div>

        ${modulesHtml || `<div style="padding:10px; color:var(--text-dim)">Модулів поки немає.</div>`}

        <div style="margin-top:12px;">
          ${commonNavButtons()}
        </div>
      `;

      bindNav(sb);

      sb.querySelectorAll("[data-open-module]").forEach((b) => {
        b.onclick = () => {
          if (b.getAttribute("data-locked") === "1") {
            if (toast) toast("🔒 Спочатку заверши попередній модуль");
            return;
          }

          const [cid, mid] = b.getAttribute("data-open-module").split("|");
          const tasks = listTasks(cid, mid);
          if (!tasks.length) {
            if (toast) toast("У цьому модулі ще немає завдань");
            return;
          }

          // відкриваємо першу невиконану, інакше першу
          const next = tasks.find((t) => !t.done) || tasks[0];
          goto(`/lesson/${cid}/${mid}/${next.taskId}`);
        };
      });
    }

    function moduleButton(course, m) {
      const unlocked = typeof canOpenModule === "function"
        ? canOpenModule(course.id, m.id)
        : true;

      const mp = moduleProgress(course.id, m.id);
      const coreDone = mp.coreTotal > 0 && mp.coreDone === mp.coreTotal;

      const mark = !unlocked
        ? `<span style="margin-left:auto;">🔒</span>`
        : coreDone
          ? `<span style="margin-left:auto;">✅</span>`
          : mp.debts
            ? `<span style="margin-left:auto;" title="Є борги">📌</span>`
            : "";

      return `
        <button class="menu-btn ${unlocked ? "" : "locked"}"
                data-open-module="${course.id}|${m.id}"
                data-locked="${unlocked ? "0" : "1"}"
                style="${unlocked ? "" : "opacity:.55;"}">
          <i class="${m.icon || "ri-folder-line"}" style="color:${m.color || "var(--text-dim)"}"></i>
          ${escapeHtml(m.title)}
          ${mark}
        </button>
      `;
    }

    // =========================================================
    // СПИСОК ЗАДАЧ МОДУЛЯ
    // =========================================================

    function renderSidebarModuleTasks(courseId, moduleId, activeTaskId, kindLabel) {
      const sb = $("sidebarContent");
      if (!sb) return;

      const course = DB.find((c) => String(c.id) === String(courseId));
      const mod = course?.modules?.find((m) => String(m.id) === String(moduleId));

      if (!course || !mod) {
        renderSidebarHome();
        return;
      }

      const tasks = listTasks(courseId, moduleId);
      const mp = moduleProgress(courseId, moduleId);
      const scrolled = sb.scrollTop;

      const tasksHtml = tasks.map((row) => {
        const locked = typeof canOpenTask === "function"
          ? !canOpenTask(courseId, moduleId, row.taskId)
          : false;

        const active = String(row.taskId) === String(activeTaskId) ? "active" : "";

        const icon = locked
          ? "ri-lock-line"
          : row.done
            ? "ri-checkbox-circle-fill"
            : row.debt
              ? "ri-error-warning-line"
              : "ri-checkbox-blank-circle-line";

        const extraCls = `${row.done ? "done" : ""} ${row.noXp ? "noxp" : ""}`;

        // Крапка = обовʼязкова задача
        const coreDot = row.core
          ? `<span title="Обовʼязкова" style="color:var(--primary); font-size:15px; line-height:1;">•</span>`
          : `<span style="width:6px; display:inline-block;"></span>`;

        let tag = "";
        if (locked) {
          tag = `<span class="task-tag" style="background:rgba(239,68,68,.14); color:var(--ink-red);">Закрито</span>`;
        } else if (row.debt) {
          tag = `<span class="task-tag" style="background:rgba(251,191,36,.14); color:var(--ink-amber);">📌 Борг</span>`;
        } else if (row.task.kind && row.task.kind !== "practice") {
          tag = `<span class="task-tag exam">${escapeHtml(kindLabel(row.task.kind))}</span>`;
        } else if (row.noXp) {
          tag = `<span class="task-tag noxp">Без XP</span>`;
        }

        return `
          <div class="task-link ${active} ${extraCls}"
               data-open-task="${courseId}|${moduleId}|${row.taskId}"
               data-locked="${locked ? "1" : "0"}"
               style="${locked ? "opacity:.55;" : ""}">
            <div class="left">
              ${coreDot}
              <i class="${icon}"></i>
              <span>${escapeHtml(row.task.title)}</span>
            </div>
            ${tag}
          </div>
        `;
      }).join("");

      sb.innerHTML = `
        <button class="menu-btn" data-nav="modules">
          <i class="ri-arrow-left-line"></i> До модулів
        </button>

        <div style="margin:12px 0 8px; padding:0 10px; color:var(--text-dim); font-size:12px; font-weight:900;">
          ${escapeHtml(mod.title.toUpperCase())}
        </div>

        <div style="padding:0 10px 12px;">
          <div class="progress-line">
            <div class="progress-fill" style="width:${mp.corePct}%"></div>
          </div>
          <div class="tiny mutedish" style="display:flex; justify-content:space-between; margin-top:6px;">
            <span>Обовʼязкові: ${mp.coreDone}/${mp.coreTotal}</span>
            <span>Усього: ${mp.allDone}/${mp.allTotal}</span>
          </div>
          ${mp.debts ? `<div class="tiny" style="color:var(--ink-amber); margin-top:4px;">📌 Боргів: ${mp.debts}</div>` : ""}
        </div>

        <div class="task-list-container open" style="display:block;">
          ${tasksHtml || `<div style="padding:10px; color:var(--text-dim)">У модулі ще немає завдань.</div>`}
        </div>

        <div style="margin-top:10px;">
          ${commonNavButtons()}
        </div>
      `;

      bindNav(sb);

      // Панель стоїть поруч із завданням: список не стрибає вгору, а поточне завдання завжди видно
      sb.scrollTop = scrolled;
      const now = sb.querySelector(".task-link.active")?.getBoundingClientRect(), box = sb.getBoundingClientRect();
      if (now && (now.top < box.top + 50 || now.bottom > box.bottom - 50)) sb.scrollTop += (now.top + now.bottom - box.top - box.bottom) / 2;

      sb.querySelectorAll("[data-nav='modules']").forEach((el) => {
        el.onclick = () => goto(`/course/${courseId}`);
      });

      sb.querySelectorAll("[data-open-task]").forEach((el) => {
        el.addEventListener("click", () => {
          if (el.getAttribute("data-locked") === "1") {
            if (toast) toast("🔒 Це завдання тимчасово заблоковане");
            return;
          }

          const [cid, mid, tid] = el.getAttribute("data-open-task").split("|");
          goto(`/lesson/${cid}/${mid}/${tid}`);
        });
      });
    }

    return {
      isRoute,
      renderSidebarHome,
      renderSidebarModulesOnly,
      renderSidebarModuleTasks
    };
  }

  return { create };
})();
