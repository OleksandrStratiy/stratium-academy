window.App = window.App || {};

/**
 * teacher-issue.js — вкладка «Завдання» (видача)
 *
 * Три джерела в одному потоці:
 *   📘 Курс          — завдання на ядро модуля, перевіряє машина
 *   📚 Готові        — практичні й контрольні від автора курсу
 *   ✏️ Моя база      — власні завдання вчителя
 *
 * Головна зміна порівняно зі старою версією: авто-завдання більше
 * не дублює курс окремою задачею, а задається як «закрий ядро модуля».
 */
window.App.teacherIssue = (function () {
  "use strict";

  function escapeHtml(v) {
    return String(v ?? "")
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  }

  function create(deps) {
    const { $, state, save, toast, supa, onIssued } = deps;

    const store = window.App.teacherAssignmentStore.create({ supa });

    // ---------- стан ----------
    let classes = [];
    let students = [];
    let myBank = [];
    let loading = false;

    let source = "course";        // course | ready | mine
    let pickedModule = null;      // { courseId, moduleId }
    let pickedTaskId = null;      // якщо видаємо одну задачу
    let pickedBankTask = null;    // готове або власне завдання
    let pickedPracticeTask = null; // { moduleId, taskId, task }
    let readyFilter = "all";
    let readyCircle = "all";      // фільтр кола в готових
    let courseCircle = 1;         // яке коло розгорнуте в курсі
    let mineTheme = "all";        // фільтр теми у власній базі
    let quickTask = { title: "", description: "", maxScore: 12, solutionFormat: "text" };
    let search = "";
    let editing = null;           // форма створення власного завдання
    let preview = null;           // { task, kind } — перегляд завдання
    let overrideTitle = null;     // змінена назва при видачі
    let overrideScore = null;     // змінений максимальний бал

    function ui() {
      state.teacherIssueUI = state.teacherIssueUI || {
        classCode: "",
        targetType: "class",
        studentId: "",
        dueAt: "",
        note: ""
      };
      return state.teacherIssueUI;
    }

    // =====================================================
    // ДАНІ
    // =====================================================

    function allModules() {
      const out = [];
      (window.DB || []).forEach((course) => {
        if (course.status === "draft") return;
        (course.modules || []).forEach((m) => {
          out.push({ ...m, courseId: course.id, courseTitle: course.title });
        });
      });
      return out.sort((a, b) =>
        (a.circle || 1) - (b.circle || 1) || (a.order || 999) - (b.order || 999)
      );
    }

    function findModule(id) {
      return allModules().find((m) => String(m.id) === String(id)) || null;
    }

    function coreIdsOf(mod) {
      if (!mod) return [];
      const authored = (mod.tasks || []).filter((t) => t.core).map((t) => t.id);
      if (authored.length) return authored;
      return (mod.tasks || []).slice(0, 5).map((t) => t.id);
    }

    function practiceModules() {
      return Array.isArray(window.PRACTICE_DB) ? window.PRACTICE_DB : [];
    }

    function practiceTaskCount() {
      return practiceModules().reduce((sum, m) => sum + (m.tasks?.length || 0), 0);
    }

    function readyBank() {
      const bank = window.TEACHER_BANK;
      return Array.isArray(bank?.tasks) ? bank.tasks : [];
    }

    function readyCategories() {
      const bank = window.TEACHER_BANK;
      return Array.isArray(bank?.categories) ? bank.categories : [];
    }

    function categoryLabel(id) {
      return readyCategories().find((c) => c.id === id)?.label || id || "Інше";
    }

    // =====================================================
    // СТИЛІ
    // =====================================================

    function ensureStyles() {
      if (document.getElementById("teacherIssueStyles")) return;

      const el = document.createElement("style");
      el.id = "teacherIssueStyles";
      el.textContent = `
        .ti-wrap { display:grid; grid-template-columns:1fr 340px; gap:20px; align-items:start; }
        @media (max-width: 1000px) { .ti-wrap { grid-template-columns:1fr; } }

        .ti-sources { display:flex; gap:8px; margin-bottom:16px; flex-wrap:wrap; }
        .ti-source {
          display:flex; align-items:center; gap:8px; padding:10px 16px;
          border-radius:12px; cursor:pointer; font-family:inherit;
          font-size:14px; font-weight:800; color:var(--text-dim);
          border:1px solid var(--border); background:var(--fill-02);
          transition:.15s;
        }
        .ti-source:hover { color:var(--text); border-color:rgba(14,165,233,.4); }
        .ti-source.active {
          color:#fff; border-color:transparent;
          background:linear-gradient(135deg, var(--primary), #6366f1);
        }

        .ti-card {
          border:1px solid var(--border); border-radius:16px;
          background:var(--fill-02); padding:18px; margin-bottom:14px;
        }
        .ti-toolbar {
          display:flex; gap:10px; align-items:center; flex-wrap:wrap; margin-bottom:14px;
        }
        .ti-toolbar .ti-search { flex:1 1 200px; margin-bottom:0; }
        .ti-filter {
          padding:10px 13px; border-radius:12px; min-width:150px;
          border:1px solid var(--border); background:var(--fill-03);
          color:var(--text); font-family:inherit; font-size:13px;
          font-weight:700; outline:none; cursor:pointer;
        }
        .ti-filter:focus { border-color:var(--primary); }
        .ti-filter option { background:var(--panel-100); color:var(--text); font-weight:600; }

        .ti-search {
          display:flex; align-items:center; gap:9px; padding:10px 14px;
          border-radius:12px; border:1px solid var(--border);
          background:var(--fill-03); margin-bottom:12px;
        }
        .ti-search input {
          flex:1; background:none; border:none; outline:none;
          color:var(--text); font-family:inherit; font-size:14px;
        }

        .ti-item {
          display:flex; justify-content:space-between; align-items:center; gap:12px;
          padding:13px 15px; border-radius:12px; margin-bottom:8px; cursor:pointer;
          border:1px solid var(--line-06); background:var(--fill-02);
          transition:.15s;
        }
        .ti-item:hover { border-color:rgba(14,165,233,.45); background:rgba(14,165,233,.06); }
        .ti-item.on { border-color:var(--primary); background:rgba(14,165,233,.11); }
        .ti-item__t { font-size:14px; font-weight:800; color:var(--text); }
        .ti-item__s { font-size:12px; color:var(--text-dim); margin-top:3px; }

        .ti-pill {
          display:inline-block; padding:2px 9px; border-radius:999px;
          font-size:10px; font-weight:800; white-space:nowrap;
        }
        .ti-pill--c1 { background:rgba(34,197,94,.15);  color:var(--ink-green); }
        .ti-pill--c2 { background:rgba(251,191,36,.15); color:var(--ink-amber); }
        .ti-pill--c3 { background:rgba(248,113,113,.15); color:var(--ink-red); }
        .ti-pill--cat { background:rgba(139,92,246,.15); color:var(--ink-violet); }
        .ti-pill--auto { background:rgba(14,165,233,.15); color:var(--ink-sky); }

        .ti-side {
          position:sticky; top:16px; border:1px solid var(--border);
          border-radius:16px; background:var(--panel-75); padding:18px;
        }
        .ti-field { margin-bottom:14px; }
        .ti-label {
          display:block; font-size:11px; font-weight:800; color:var(--text-dim);
          margin-bottom:6px; text-transform:uppercase; letter-spacing:.04em;
        }
        .ti-input {
          width:100%; padding:10px 12px; border-radius:11px;
          border:1px solid var(--border); background:var(--fill-03);
          color:var(--text); font-family:inherit; font-size:14px; outline:none;
        }
        .ti-input:focus { border-color:var(--primary); }

        .ti-chosen {
          padding:12px 14px; border-radius:12px; margin-bottom:14px;
          background:rgba(14,165,233,.08); border:1px solid rgba(14,165,233,.3);
        }
        .ti-chosen__l { font-size:11px; font-weight:800; color:var(--ink-sky); text-transform:uppercase; }
        .ti-chosen__t { font-size:15px; font-weight:900; color:var(--text); margin-top:4px; }
        .ti-chosen__s { font-size:12px; color:var(--text-dim); margin-top:4px; line-height:1.45; }

        .ti-empty { color:var(--text-dim); font-size:13px; padding:26px 10px; text-align:center; }
        .ti-modal-back {
          position:fixed; inset:0; z-index:960; padding:20px;
          background:var(--veil-65);
          display:flex; align-items:center; justify-content:center;
        }
        .ti-modal {
          width:min(620px,100%); max-height:88vh; overflow-y:auto;
          background:var(--bg-soft,var(--panel-100)); border:1px solid var(--border);
          border-radius:18px; padding:22px;
        }

        .ti-desc {
          white-space:pre-wrap; font-size:13px; line-height:1.55; color:var(--text-dim);
          max-height:200px; overflow-y:auto; padding:12px; border-radius:10px;
          background:var(--shade-20); margin-top:10px;
        }
      `;
      document.head.appendChild(el);
    }

    // =====================================================
    // РЕНДЕР: ДЖЕРЕЛА
    // =====================================================

    function renderSources() {
      const items = [
        { id: "course", icon: "ri-book-2-line",    label: "Курс",     sub: "перевіряє машина" },
        { id: "ready",  icon: "ri-archive-line",   label: "Готові",   sub: `${readyBank().length}` },
        { id: "mine",   icon: "ri-quill-pen-line", label: "Моя база", sub: `${myBank.length}` },
        { id: "practice", icon: "ri-sword-line", label: "Практикум", sub: `${practiceTaskCount()}` },
        { id: "quick",  icon: "ri-flashlight-line", label: "Швидке",  sub: "без збереження" }
      ];

      return `
        <div class="ti-sources">
          ${items.map((s) => `
            <button type="button" class="ti-source ${source === s.id ? "active" : ""}"
                    data-source="${s.id}">
              <i class="${s.icon}"></i>
              <span>${s.label}</span>
              <span style="opacity:.7; font-weight:600; font-size:12px;">${s.sub}</span>
            </button>
          `).join("")}
        </div>
      `;
    }

    // =====================================================
    // РЕНДЕР: КУРС (модулі)
    // =====================================================

    function renderCourseSource() {
      const all = allModules();

      // Скільки модулів у кожному колі — щоб показати на кнопках
      const counts = { 1: 0, 2: 0, 3: 0 };
      all.forEach((m) => { counts[Number(m.circle || 1)]++; });

      const circleMeta = {
        1: { label: "Junior",   icon: "🟢" },
        2: { label: "Middle", icon: "🟡" },
        3: { label: "Senior",  icon: "🔴" }
      };

      const circleTabs = [1, 2, 3]
        .filter((c) => counts[c] > 0)
        .map((c) => `
          <button type="button" class="ti-source ${Number(courseCircle) === c ? "active" : ""}"
                  data-course-circle="${c}" style="padding:8px 14px; font-size:13px;">
            <span>${circleMeta[c].icon}</span>
            <span>${circleMeta[c].label}</span>
            <span style="opacity:.65; font-weight:600;">${counts[c]}</span>
          </button>
        `).join("");

      const q = search.trim().toLowerCase();

      const mods = all
        .filter((m) => Number(m.circle || 1) === Number(courseCircle))
        .filter((m) => !q || String(m.title).toLowerCase().includes(q));

      // Групуємо за курсом і розділом: «Цикли» є і в Python, і в C++
      const place = (m) => (window.DB || []).findIndex((c) => c.id === m.courseId);
      mods.sort((a, b) => place(a) - place(b));

      const units = [];
      mods.forEach((m) => {
        const unit = m.unit ? `${m.courseTitle} · ${m.unit}` : m.courseTitle;
        let bucket = units.find((u) => u.unit === unit);
        if (!bucket) { bucket = { unit, items: [] }; units.push(bucket); }
        bucket.items.push(m);
      });

      const list = units.map((bucket) => `
        <div style="margin:16px 0 6px; font-size:11px; font-weight:900;
                    color:var(--text-dim); letter-spacing:.05em;">
          ${escapeHtml(bucket.unit.toUpperCase())}
        </div>
        ${bucket.items.map((m) => {
          const core = coreIdsOf(m);
          const on = pickedModule?.moduleId === m.id;

          return `
            <div class="ti-item ${on ? "on" : ""}" data-pick-module="${escapeHtml(m.courseId)}|${escapeHtml(m.id)}">
              <div style="min-width:0;">
                <div class="ti-item__t">${escapeHtml(m.title)}</div>
                <div class="ti-item__s">
                  ${core.length} обовʼязкових · ${(m.tasks || []).length} задач усього
                </div>
              </div>
              <span class="ti-pill ti-pill--auto">авто</span>
            </div>
          `;
        }).join("")}
      `).join("");

      return `
        <div class="ti-card">
          <div style="margin-bottom:12px;">
            <h3 style="margin:0; font-size:16px; font-weight:900;">Завдання з курсу</h3>
            <p style="margin:4px 0 0; font-size:13px; color:var(--text-dim);">
              Учень має закрити ядро модуля. Бал виставляється автоматично,
              пропорційно виконаному.
            </p>
          </div>

          <div class="ti-sources" style="margin-bottom:10px;">${circleTabs}</div>

          <label class="ti-search" style="margin-bottom:4px;">
            <i class="ri-search-line"></i>
            <input id="tiSearch" type="text" value="${escapeHtml(search)}" placeholder="Знайти модуль…">
          </label>

          ${list || `<div class="ti-empty">У цьому колі модулів не знайдено</div>`}
        </div>
      `;
    }

    // =====================================================
    // РЕНДЕР: ГОТОВІ ЗАВДАННЯ
    // =====================================================

    function renderReadySource() {
      const bank = readyBank();

      if (!bank.length) {
        return `
          <div class="ti-card">
            <div class="ti-empty">
              Готових завдань немає.<br>
              Файл <b>data/teacher-bank.json</b> не знайдено або порожній.
            </div>
          </div>
        `;
      }

      const cats = readyCategories();
      const q = search.trim().toLowerCase();

      const filtered = bank.filter((t) => {
        const okCat = readyFilter === "all" || t.category === readyFilter;
        const okCircle = readyCircle === "all" ||
          Number(t.circle || 1) === Number(readyCircle);
        const okSearch = !q ||
          String(t.title).toLowerCase().includes(q) ||
          String(t.topic || "").toLowerCase().includes(q);
        return okCat && okCircle && okSearch;
      });

      // рахуємо, скільки завдань у кожному типі — щоб показати в списку
      const catCounts = {};
      bank.forEach((t) => {
        const k = t.category || "other";
        catCounts[k] = (catCounts[k] || 0) + 1;
      });

      const catOptions = [
        `<option value="all" ${readyFilter === "all" ? "selected" : ""}>Усі типи (${bank.length})</option>`,
        ...cats
          .filter((c) => catCounts[c.id])
          .map((c) => `
            <option value="${escapeHtml(c.id)}" ${readyFilter === c.id ? "selected" : ""}>
              ${escapeHtml(c.label)} (${catCounts[c.id]})
            </option>`)
      ].join("");

      const circleMeta = {
        1: { label: "Junior",   icon: "🟢" },
        2: { label: "Middle", icon: "🟡" },
        3: { label: "Senior",  icon: "🔴" }
      };

      const circleCounts = { 1: 0, 2: 0, 3: 0 };
      bank.forEach((t) => { circleCounts[Number(t.circle || 1)]++; });

      const circleOptions = [
        `<option value="all" ${readyCircle === "all" ? "selected" : ""}>Усі рівні</option>`,
        ...[1, 2, 3].filter((c) => circleCounts[c] > 0).map((c) => `
          <option value="${c}" ${String(readyCircle) === String(c) ? "selected" : ""}>
            ${circleMeta[c].icon} ${circleMeta[c].label} (${circleCounts[c]})
          </option>`)
      ].join("");

      const list = filtered.map((t) => {
        const on = pickedBankTask?.id === t.id && source === "ready";
        return `
          <div class="ti-item ${on ? "on" : ""}" data-pick-ready="${escapeHtml(t.id)}">
            <div style="min-width:0;">
              <div class="ti-item__t">${escapeHtml(t.title)}</div>
              <div class="ti-item__s">
                ${escapeHtml(t.topic || "")} · ${t.maxScore || 12} балів ·
                ${t.solutionFormat === "code" ? "код" : t.solutionFormat === "file" ? "файл" : "текст"}
              </div>
            </div>
            <div style="display:flex; gap:6px; align-items:center;">
              <span class="ti-pill ti-pill--cat">${escapeHtml(categoryLabel(t.category))}</span>
              <span class="ti-pill ti-pill--c${t.circle || 1}">
                ${circleMeta[t.circle || 1]?.icon || ""} ${escapeHtml(circleMeta[t.circle || 1]?.label || "")}
              </span>
              <button type="button" class="teacher-btn teacher-btn--ghost teacher-btn--small"
                      data-preview-ready="${escapeHtml(t.id)}" title="Переглянути">
                <i class="ri-eye-line"></i>
              </button>
            </div>
          </div>
        `;
      }).join("");

      return `
        <div class="ti-card">
          <div style="margin-bottom:12px;">
            <h3 style="margin:0; font-size:16px; font-weight:900;">Готові завдання</h3>
            <p style="margin:4px 0 0; font-size:13px; color:var(--text-dim);">
              Практичні, самостійні та контрольні від автора курсу.
              Можна видати як є або скопіювати до себе й змінити.
            </p>
          </div>

          <div class="ti-toolbar">
            <label class="ti-search">
              <i class="ri-search-line"></i>
              <input id="tiSearch" type="text" value="${escapeHtml(search)}" placeholder="Знайти завдання…">
            </label>

            <select class="ti-filter" id="tiReadyCircle">${circleOptions}</select>
            <select class="ti-filter" id="tiReadyCat">${catOptions}</select>
          </div>

          <div style="font-size:12px; color:var(--text-dim); margin-bottom:10px;">
            Знайдено: ${filtered.length}
          </div>

          ${list || `<div class="ti-empty">За цим фільтром нічого немає</div>`}
        </div>
      `;
    }

    // =====================================================
    // РЕНДЕР: ВЛАСНА БАЗА
    // =====================================================

    /** Усі теми, які вчитель уже використав */
    function myThemes() {
      const set = new Map();
      myBank.forEach((t) => {
        const name = String(t.category || "").trim();
        if (!name) return;
        set.set(name, (set.get(name) || 0) + 1);
      });
      return [...set.entries()]
        .map(([name, count]) => ({ name, count }))
        .sort((a, b) => a.name.localeCompare(b.name, "uk"));
    }

    function renderMineSource() {
      if (editing) return renderTaskForm();

      const q = search.trim().toLowerCase();
      const themes = myThemes();
      const noTheme = myBank.filter((t) => !String(t.category || "").trim()).length;

      const filtered = myBank.filter((t) => {
        const theme = String(t.category || "").trim();
        const okTheme =
          mineTheme === "all" ||
          (mineTheme === "__none" ? !theme : theme === mineTheme);
        const okSearch = !q || String(t.title).toLowerCase().includes(q);
        return okTheme && okSearch;
      });

      const themeOptions = [
        `<option value="all" ${mineTheme === "all" ? "selected" : ""}>Усі теми (${myBank.length})</option>`,
        ...themes.map((t) => `
          <option value="${escapeHtml(t.name)}" ${mineTheme === t.name ? "selected" : ""}>
            ${escapeHtml(t.name)} (${t.count})
          </option>`),
        noTheme
          ? `<option value="__none" ${mineTheme === "__none" ? "selected" : ""}>Без теми (${noTheme})</option>`
          : ""
      ].join("");

      // Групування списку по темах
      const groups = [];
      filtered.forEach((t) => {
        const theme = String(t.category || "").trim() || "Без теми";
        let g = groups.find((x) => x.theme === theme);
        if (!g) { g = { theme, items: [] }; groups.push(g); }
        g.items.push(t);
      });
      groups.sort((a, b) => a.theme.localeCompare(b.theme, "uk"));

      const showHeadings = mineTheme === "all" && groups.length > 1;

      const list = groups.map((g) => `
        ${showHeadings ? `
          <div style="margin:16px 0 6px; font-size:11px; font-weight:900;
                      color:var(--text-dim); letter-spacing:.05em;">
            ${escapeHtml(g.theme.toUpperCase())}
          </div>` : ""}

        ${g.items.map((t) => {
          const on = pickedBankTask?.id === t.id && source === "mine";
          return `
            <div class="ti-item ${on ? "on" : ""}" data-pick-mine="${escapeHtml(t.id)}">
              <div style="min-width:0;">
                <div class="ti-item__t">${escapeHtml(t.title)}</div>
                <div class="ti-item__s">
                  ${escapeHtml(String(t.category || "").trim() || "Без теми")} · ${t.max_score || 12} балів
                </div>
              </div>
              <div style="display:flex; gap:6px;">
                <button type="button" class="teacher-btn teacher-btn--ghost teacher-btn--small"
                        data-preview-mine="${escapeHtml(t.id)}" title="Переглянути">
                  <i class="ri-eye-line"></i>
                </button>
                <button type="button" class="teacher-btn teacher-btn--ghost teacher-btn--small"
                        data-edit-mine="${escapeHtml(t.id)}" title="Редагувати">
                  <i class="ri-edit-2-line"></i>
                </button>
              </div>
            </div>
          `;
        }).join("")}
      `).join("");

      return `
        <div class="ti-card">
          <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:12px; margin-bottom:12px;">
            <div>
              <h3 style="margin:0; font-size:16px; font-weight:900;">Моя база завдань</h3>
              <p style="margin:4px 0 0; font-size:13px; color:var(--text-dim);">
                Власні завдання, згруповані за темами. Оцінюєш вручну.
              </p>
            </div>
            <button class="teacher-btn teacher-btn--primary teacher-btn--small" id="tiNewTask">
              <i class="ri-add-line"></i> Створити
            </button>
          </div>

          <div class="ti-toolbar">
            <label class="ti-search">
              <i class="ri-search-line"></i>
              <input id="tiSearch" type="text" value="${escapeHtml(search)}" placeholder="Знайти у своїй базі…">
            </label>

            ${myBank.length
              ? `<select class="ti-filter" id="tiMineTheme">${themeOptions}</select>`
              : ""}
          </div>

          ${list || `<div class="ti-empty">
            ${myBank.length
              ? "За цим фільтром нічого немає"
              : "Тут поки порожньо.<br>Створи завдання або скопіюй готове з вкладки «Готові»."}
          </div>`}
        </div>
      `;
    }

    /**
     * Швидке завдання — надиктувати умову просто на уроці
     * і видати одразу, не засмічуючи власну базу.
     */
    /**
     * Практикум — окремі задачі поза курсом.
     * Учень не бачить їх у модулях: вони зʼявляються тільки коли
     * вчитель призначив конкретну задачу.
     */
    function renderPracticeSource() {
      const mods = practiceModules();

      if (!mods.length) {
        return `
          <div class="ti-card">
            <div class="ti-empty">
              Практикум не завантажено.<br>
              Перевір теку <b>data/practice/</b>
            </div>
          </div>
        `;
      }

      const q = search.trim().toLowerCase();
      const circleMeta = { 1: "🟢 Junior", 2: "🟡 Middle", 3: "🔴 Senior" };

      const list = mods.map((mod) => {
        const tasks = (mod.tasks || []).filter((t) => {
          const okCircle = readyCircle === "all" || Number(t.circle || 1) === Number(readyCircle);
          const okSearch = !q || String(t.title).toLowerCase().includes(q);
          return okCircle && okSearch;
        });

        if (!tasks.length) return "";

        return `
          <div style="margin:16px 0 6px; font-size:11px; font-weight:900;
                      color:var(--text-dim); letter-spacing:.05em;">
            ${escapeHtml(String(mod.title || mod.id).toUpperCase())}
          </div>

          ${tasks.map((t) => {
            const on = pickedPracticeTask?.taskId === t.id;
            return `
              <div class="ti-item ${on ? "on" : ""}"
                   data-pick-practice="${escapeHtml(mod.id)}|${escapeHtml(t.id)}">
                <div style="min-width:0;">
                  <div class="ti-item__t">${escapeHtml(t.title)}</div>
                  <div class="ti-item__s">${t.xp || 50} XP</div>
                </div>
                <span class="ti-pill ti-pill--c${t.circle || 1}">
                  ${escapeHtml(circleMeta[t.circle || 1] || "")}
                </span>
              </div>
            `;
          }).join("")}
        `;
      }).join("");

      const circleOptions = [
        `<option value="all" ${readyCircle === "all" ? "selected" : ""}>Усі рівні</option>`,
        ...[1, 2, 3].map((c) => `
          <option value="${c}" ${String(readyCircle) === String(c) ? "selected" : ""}>
            ${circleMeta[c]}
          </option>`)
      ].join("");

      return `
        <div class="ti-card">
          <div style="margin-bottom:12px;">
            <h3 style="margin:0; font-size:16px; font-weight:900;">Практикум</h3>
            <p style="margin:4px 0 0; font-size:13px; color:var(--text-dim);">
              Окремі задачі поза курсом. Учень побачить задачу лише тоді,
              коли ти її призначиш. Перевіряє машина.
            </p>
          </div>

          <div class="ti-toolbar">
            <label class="ti-search">
              <i class="ri-search-line"></i>
              <input id="tiSearch" type="text" value="${escapeHtml(search)}" placeholder="Знайти задачу…">
            </label>
            <select class="ti-filter" id="tiPracticeCircle">${circleOptions}</select>
          </div>

          ${list || `<div class="ti-empty">За цим фільтром нічого немає</div>`}
        </div>
      `;
    }

    function renderQuickSource() {
      return `
        <div class="ti-card">
          <div style="margin-bottom:14px;">
            <h3 style="margin:0; font-size:16px; font-weight:900;">Швидке завдання</h3>
            <p style="margin:4px 0 0; font-size:13px; color:var(--text-dim);">
              Для разових завдань просто на уроці. У базу не зберігається —
              якщо захочеш використати ще раз, створи його в «Моїй базі».
            </p>
          </div>

          <div class="ti-field">
            <label class="ti-label">Назва</label>
            <input class="ti-input" id="qkTitle" value="${escapeHtml(quickTask.title)}"
                   placeholder="Наприклад: Дописати програму з дошки">
          </div>

          <div class="ti-field">
            <label class="ti-label">Умова</label>
            <textarea class="ti-input" id="qkDesc" rows="7"
                      placeholder="Що треба зробити">${escapeHtml(quickTask.description)}</textarea>
          </div>

          <div style="display:grid; grid-template-columns:1fr 1fr; gap:12px;">
            <div class="ti-field">
              <label class="ti-label">Формат здачі</label>
              <select class="ti-input" id="qkFormat">
                <option value="text" ${quickTask.solutionFormat === "text" ? "selected" : ""}>Текст</option>
                <option value="code" ${quickTask.solutionFormat === "code" ? "selected" : ""}>Код</option>
                <option value="file" ${quickTask.solutionFormat === "file" ? "selected" : ""}>Файл</option>
              </select>
            </div>
            <div class="ti-field">
              <label class="ti-label">Максимальний бал</label>
              <input class="ti-input" id="qkScore" type="number" min="1" max="12"
                     value="${Number(quickTask.maxScore || 12)}">
            </div>
          </div>

          <div style="font-size:12px; color:var(--text-dim); margin-top:6px;">
            Заповни поля — і натисни «Видати завдання» справа.
          </div>
        </div>
      `;
    }

    function renderTaskForm() {
      const t = editing.task || {};

      return `
        <div class="ti-card">
          <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:16px;">
            <h3 style="margin:0; font-size:16px; font-weight:900;">
              ${editing.id ? "Редагувати завдання" : "Нове завдання"}
            </h3>
            <button class="teacher-btn teacher-btn--ghost teacher-btn--small" id="tiCancelForm">
              <i class="ri-close-line"></i>
            </button>
          </div>

          <div class="ti-field">
            <label class="ti-label">Назва</label>
            <input class="ti-input" id="tfTitle" value="${escapeHtml(t.title || "")}"
                   placeholder="Практична: Калькулятор">
          </div>

          <div style="display:grid; grid-template-columns:1fr 1fr; gap:12px;">
            <div class="ti-field">
              <label class="ti-label">Тема</label>
              <input class="ti-input" id="tfCategory" list="tfThemeList"
                     value="${escapeHtml(t.category || "")}"
                     placeholder="Обери зі списку або впиши нову"
                     autocomplete="off">
              <datalist id="tfThemeList">
                ${myThemes().map((x) => `<option value="${escapeHtml(x.name)}"></option>`).join("")}
              </datalist>
              <div style="font-size:11px; color:var(--text-dim); margin-top:5px; line-height:1.4;">
                ${myThemes().length
                  ? "Почни писати — портал підкаже вже створені теми."
                  : "Перша тема створиться разом із завданням."}
              </div>
            </div>
            <div class="ti-field">
              <label class="ti-label">Максимальний бал</label>
              <input class="ti-input" id="tfScore" type="number" min="1" max="12"
                     value="${Number(t.max_score || 12)}">
            </div>
          </div>

          <div class="ti-field">
            <label class="ti-label">Умова</label>
            <textarea class="ti-input" id="tfDesc" rows="8"
                      placeholder="Опиши, що треба зробити">${escapeHtml(t.description || "")}</textarea>
          </div>

          <div class="ti-field">
            <label class="ti-label">Формат здачі</label>
            <select class="ti-input" id="tfFormat">
              <option value="code" ${t.solution_format === "code" ? "selected" : ""}>Код</option>
              <option value="text" ${t.solution_format === "text" ? "selected" : ""}>Текст</option>
              <option value="file" ${t.solution_format === "file" ? "selected" : ""}>Файл</option>
            </select>
          </div>

          <div style="display:flex; gap:10px; justify-content:flex-end; margin-top:18px;">
            ${editing.id ? `<button class="teacher-btn teacher-btn--ghost" id="tiDeleteTask"
                                    style="color:var(--ink-red); margin-right:auto;">
                              <i class="ri-delete-bin-line"></i> Видалити
                            </button>` : ""}
            <button class="teacher-btn teacher-btn--ghost" id="tiCancelForm2">Скасувати</button>
            <button class="teacher-btn teacher-btn--primary" id="tiSaveTask">Зберегти</button>
          </div>
        </div>
      `;
    }

    // =====================================================
    // РЕНДЕР: ПАНЕЛЬ ВИДАЧІ
    // =====================================================

    function renderSidebar() {
      const u = ui();
      let chosen = "";
      let canIssue = false;

      if (editing) {
        chosen = `
          <div style="padding:16px; border-radius:12px; border:1px dashed rgba(251,191,36,.35);
                      background:rgba(251,191,36,.06); color:var(--ink-amber);
                      font-size:13px; text-align:center; margin-bottom:14px; line-height:1.5;">
            Спочатку збережи завдання —<br>потім зможеш його видати
          </div>
        `;
      } else if (source === "course" && pickedModule) {
        const mod = findModule(pickedModule.moduleId);
        const core = coreIdsOf(mod);
        canIssue = true;

        chosen = `
          <div class="ti-chosen">
            <div class="ti-chosen__l">Обрано · авто-перевірка</div>
            <div class="ti-chosen__t">${escapeHtml(mod?.title || "")}</div>
            <div class="ti-chosen__s">
              Учень має закрити <b>${core.length} обовʼязкових</b> задач.<br>
              Бал: 12 × частка виконаного, −2 за прострочення.
            </div>
          </div>
        `;
      } else if ((source === "ready" || source === "mine") && pickedBankTask) {
        canIssue = true;
        const isReady = source === "ready";
        const baseScore = pickedBankTask.maxScore || pickedBankTask.max_score || 12;

        chosen = `
          <div class="ti-chosen">
            <div class="ti-chosen__l">Обрано · ручна перевірка</div>
            <div class="ti-chosen__t">${escapeHtml(overrideTitle ?? pickedBankTask.title)}</div>
            <div class="ti-chosen__s">
              ${isReady ? "З готової бази" : "З твоєї бази"}
            </div>

            <div style="margin-top:12px;">
              <label class="ti-label" style="margin-bottom:4px;">Назва для учнів</label>
              <input class="ti-input" id="tiTitleOverride"
                     value="${escapeHtml(overrideTitle ?? pickedBankTask.title)}"
                     style="font-size:13px; padding:8px 10px;">
              <div style="font-size:11px; color:var(--text-dim); margin-top:5px; line-height:1.4;">
                Можна змінити — наприклад, задати самостійну як контрольну.
              </div>
            </div>

            <div style="margin-top:10px;">
              <label class="ti-label" style="margin-bottom:4px;">Максимальний бал</label>
              <input class="ti-input" id="tiScoreOverride" type="number" min="1" max="12"
                     value="${Number(overrideScore ?? baseScore)}"
                     style="font-size:13px; padding:8px 10px;">
            </div>

            <div style="display:flex; gap:8px; margin-top:12px;">
              <button class="teacher-btn teacher-btn--ghost teacher-btn--small"
                      id="tiPreviewCurrent" style="flex:1;">
                <i class="ri-eye-line"></i> Переглянути
              </button>
              ${isReady ? `
                <button class="teacher-btn teacher-btn--ghost teacher-btn--small"
                        id="tiCopyToMine" style="flex:1;">
                  <i class="ri-file-copy-line"></i> До себе
                </button>` : ""}
            </div>
          </div>
        `;
      } else if (source === "practice" && pickedPracticeTask) {
        canIssue = true;
        const t = pickedPracticeTask.task;

        chosen = `
          <div class="ti-chosen">
            <div class="ti-chosen__l">Обрано · авто-перевірка</div>
            <div class="ti-chosen__t">${escapeHtml(t.title)}</div>
            <div class="ti-chosen__s">
              Задача з практикуму. Учень отримає її окремо від курсу,
              бал виставиться автоматично.
            </div>
          </div>
        `;
      } else if (source === "quick") {
        const ready = quickTask.title.trim() && quickTask.description.trim();
        canIssue = !!ready;

        chosen = `
          <div class="ti-chosen" style="${ready ? "" : "opacity:.6;"}">
            <div class="ti-chosen__l">Швидке завдання</div>
            <div class="ti-chosen__t">${escapeHtml(quickTask.title.trim() || "Без назви")}</div>
            <div class="ti-chosen__s">
              ${ready
                ? `Ручна перевірка · до ${quickTask.maxScore} балів`
                : "Заповни назву й умову зліва"}
            </div>
          </div>
        `;
      } else {
        const hint =
          source === "course" ? "Обери модуль зліва" :
          source === "ready"  ? "Обери готове завдання зліва" :
          source === "mine"   ? "Обери завдання зі своєї бази" :
                                "Обери завдання зліва";

        chosen = `
          <div style="padding:16px; border-radius:12px; border:1px dashed var(--border);
                      color:var(--text-dim); font-size:13px; text-align:center; margin-bottom:14px;">
            ${hint}
          </div>
        `;
      }

      const classOptions = classes.map((c) =>
        `<option value="${escapeHtml(c.code)}" ${u.classCode === c.code ? "selected" : ""}>
           ${escapeHtml(c.name || c.code)}
         </option>`
      ).join("");

      const studentOptions = students.map((s) =>
        `<option value="${escapeHtml(s.id)}" ${u.studentId === s.id ? "selected" : ""}>
           ${escapeHtml(s.full_name || "Учень")}
         </option>`
      ).join("");

      return `
        <aside class="ti-side">
          <h3 style="margin:0 0 14px; font-size:16px; font-weight:900;">Кому видати</h3>

          ${chosen}

          <div class="ti-field">
            <label class="ti-label">Клас</label>
            <select class="ti-input" id="tiClass">
              <option value="">— оберіть клас —</option>
              ${classOptions}
            </select>
          </div>

          <div class="ti-field">
            <label class="ti-label">Кому саме</label>
            <select class="ti-input" id="tiTarget">
              <option value="class" ${u.targetType === "class" ? "selected" : ""}>Усьому класу</option>
              <option value="student" ${u.targetType === "student" ? "selected" : ""}>Одному учневі</option>
            </select>
          </div>

          ${u.targetType === "student" ? `
            <div class="ti-field">
              <label class="ti-label">Учень</label>
              <select class="ti-input" id="tiStudent">
                ${studentOptions || `<option value="">Спочатку обери клас</option>`}
              </select>
            </div>
          ` : ""}

          <div class="ti-field">
            <label class="ti-label">Термін (необовʼязково)</label>
            <input class="ti-input" id="tiDue" type="datetime-local" value="${escapeHtml(u.dueAt || "")}">
          </div>

          <div class="ti-field">
            <label class="ti-label">Коментар для учнів</label>
            <textarea class="ti-input" id="tiNote" rows="2"
                      placeholder="Наприклад: здати до п'ятниці">${escapeHtml(u.note || "")}</textarea>
          </div>

          <button class="teacher-btn teacher-btn--primary" id="tiIssue"
                  style="width:100%; margin-top:6px;"
                  ${canIssue && u.classCode && !editing ? "" : "disabled style='width:100%;margin-top:6px;opacity:.45; cursor:not-allowed;'"}>
            <i class="ri-send-plane-line"></i> Видати завдання
          </button>
        </aside>
      `;
    }

    // =====================================================
    // РЕНДЕР
    // =====================================================

    // =====================================================
    // РЕНДЕР: ПЕРЕГЛЯД ЗАВДАННЯ
    // =====================================================

    function renderPreview() {
      if (!preview) return "";

      const t = preview.task;
      const isReady = preview.kind === "ready";

      const title = t.title || "Без назви";
      const desc = t.description || "";
      const hint = t.hint || "";
      const score = t.maxScore || t.max_score || 12;
      const format = t.solutionFormat || t.solution_format || "text";

      const formatLabel =
        format === "code" ? "Код у редакторі" :
        format === "file" ? "Файл" : "Текстова відповідь";

      return `
        <div class="ti-modal-back" id="tiPreviewBack">
          <div class="ti-modal">
            <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:14px;">
              <div style="min-width:0;">
                <div style="display:flex; gap:6px; flex-wrap:wrap; margin-bottom:8px;">
                  ${isReady ? `<span class="ti-pill ti-pill--cat">${escapeHtml(categoryLabel(t.category))}</span>` : ""}
                  ${t.circle ? `<span class="ti-pill ti-pill--c${t.circle}">${["", "Junior", "Middle", "Senior"][t.circle] || ""}</span>` : ""}
                  <span class="ti-pill ti-pill--auto">${escapeHtml(formatLabel)}</span>
                  <span class="ti-pill ti-pill--cat">до ${score} балів</span>
                </div>
                <h3 style="margin:0; font-size:19px; font-weight:900; color:var(--text);">
                  ${escapeHtml(title)}
                </h3>
                ${t.topic ? `<p style="margin:4px 0 0; font-size:13px; color:var(--text-dim);">
                               ${escapeHtml(t.topic)}
                             </p>` : ""}
              </div>
              <button class="teacher-btn teacher-btn--ghost teacher-btn--small" id="tiPreviewClose">
                <i class="ri-close-line"></i>
              </button>
            </div>

            <div style="margin-top:16px;">
              <div style="font-size:11px; font-weight:800; color:var(--text-dim);
                          text-transform:uppercase; margin-bottom:6px;">
                Умова завдання
              </div>
              <div style="white-space:pre-wrap; font-size:14px; line-height:1.6; color:var(--text);
                          padding:14px; border-radius:12px; background:var(--shade-25);
                          max-height:340px; overflow-y:auto;">${escapeHtml(desc)}</div>
            </div>

            ${hint ? `
              <div style="margin-top:12px; padding:11px 14px; border-radius:12px;
                          background:rgba(251,191,36,.08); border:1px solid rgba(251,191,36,.25);">
                <div style="font-size:11px; font-weight:800; color:var(--ink-amber); margin-bottom:4px;">
                  ПІДКАЗКА ДЛЯ УЧНЯ
                </div>
                <div style="font-size:13px; color:var(--text-dim);">${escapeHtml(hint)}</div>
              </div>
            ` : ""}

            <div style="display:flex; gap:10px; justify-content:flex-end; margin-top:20px; flex-wrap:wrap;">
              ${isReady ? `
                <button class="teacher-btn teacher-btn--ghost" id="tiPreviewCopy">
                  <i class="ri-file-copy-line"></i> Скопіювати до себе
                </button>` : ""}
              <button class="teacher-btn teacher-btn--primary" id="tiPreviewPick">
                <i class="ri-check-line"></i> Обрати для видачі
              </button>
            </div>
          </div>
        </div>
      `;
    }

    function renderLoading() {
      return `<div class="ti-card" style="text-align:center; padding:40px;">Завантаження…</div>`;
    }

    function render() {
      const root = $("teacherInnerView");
      if (!root) return;

      if (loading) {
        root.innerHTML = renderLoading();
        return;
      }

      const body =
        source === "course" ? renderCourseSource() :
        source === "ready"  ? renderReadySource()  :
        source === "practice" ? renderPracticeSource() :
        source === "quick"  ? renderQuickSource()  :
                              renderMineSource();

      root.innerHTML = `
        <div class="ti-wrap">
          <div>
            ${renderSources()}
            ${body}
          </div>
          ${renderSidebar()}
        </div>
        ${renderPreview()}
      `;

      bind();
    }

    // =====================================================
    // ПОДІЇ
    // =====================================================

    function bind() {
      const root = $("teacherInnerView");
      if (!root) return;
      const u = ui();

      root.querySelectorAll("[data-source]").forEach((b) => {
        b.onclick = () => {
          source = b.getAttribute("data-source");
          search = "";
          editing = null;
          overrideTitle = null;
          overrideScore = null;
          render();
        };
      });

      const s = $("tiSearch");
      if (s) {
        s.oninput = () => {
          const pos = s.selectionStart;
          search = s.value;
          render();
          const again = $("tiSearch");
          if (again) { again.focus(); again.setSelectionRange(pos, pos); }
        };
      }

      const readyCat = $("tiReadyCat");
      if (readyCat) readyCat.onchange = () => { readyFilter = readyCat.value; render(); };

      const readyCirc = $("tiReadyCircle");
      if (readyCirc) readyCirc.onchange = () => { readyCircle = readyCirc.value; render(); };

      const mineSel = $("tiMineTheme");
      if (mineSel) mineSel.onchange = () => { mineTheme = mineSel.value; render(); };

      root.querySelectorAll("[data-course-circle]").forEach((b) => {
        b.onclick = () => {
          courseCircle = Number(b.getAttribute("data-course-circle")) || 1;
          render();
        };
      });

      root.querySelectorAll("[data-pick-module]").forEach((el) => {
        el.onclick = () => {
          const [courseId, moduleId] = el.getAttribute("data-pick-module").split("|");
          pickedModule = { courseId, moduleId };
          pickedTaskId = null;
          pickedBankTask = null;
          render();
        };
      });

      root.querySelectorAll("[data-pick-practice]").forEach((el) => {
        el.onclick = () => {
          const [moduleId, taskId] = el.getAttribute("data-pick-practice").split("|");
          const mod = practiceModules().find((m) => String(m.id) === String(moduleId));
          const task = (mod?.tasks || []).find((t) => String(t.id) === String(taskId));
          if (!task) return;

          pickedPracticeTask = { moduleId, taskId, task };
          pickedModule = null;
          pickedBankTask = null;
          render();
        };
      });

      const pCircle = $("tiPracticeCircle");
      if (pCircle) pCircle.onchange = () => { readyCircle = pCircle.value; render(); };

      root.querySelectorAll("[data-pick-ready]").forEach((el) => {
        el.onclick = () => {
          const id = el.getAttribute("data-pick-ready");
          pickedBankTask = readyBank().find((t) => t.id === id) || null;
          pickedModule = null;
          overrideTitle = null;
          overrideScore = null;
          render();
        };
      });

      root.querySelectorAll("[data-pick-mine]").forEach((el) => {
        el.onclick = (e) => {
          if (e.target.closest("[data-edit-mine]")) return;
          const id = el.getAttribute("data-pick-mine");
          pickedBankTask = myBank.find((t) => String(t.id) === String(id)) || null;
          pickedModule = null;
          overrideTitle = null;
          overrideScore = null;
          render();
        };
      });

      root.querySelectorAll("[data-edit-mine]").forEach((b) => {
        b.onclick = (e) => {
          e.stopPropagation();
          const id = b.getAttribute("data-edit-mine");
          const task = myBank.find((t) => String(t.id) === String(id));
          editing = { id, task };
          render();
        };
      });

      const nw = $("tiNewTask");
      if (nw) nw.onclick = () => { editing = { id: null, task: {} }; render(); };

      ["tiCancelForm", "tiCancelForm2"].forEach((id) => {
        const b = $(id);
        if (b) b.onclick = () => { editing = null; render(); };
      });

      const save2 = $("tiSaveTask");
      if (save2) save2.onclick = saveMyTask;

      const del = $("tiDeleteTask");
      if (del) del.onclick = deleteMyTask;

      const copy = $("tiCopyToMine");
      if (copy) copy.onclick = copyReadyToMine;

      // --- перегляд завдання ---
      root.querySelectorAll("[data-preview-ready]").forEach((b) => {
        b.onclick = (e) => {
          e.stopPropagation();
          const id = b.getAttribute("data-preview-ready");
          const task = readyBank().find((t) => t.id === id);
          if (task) { preview = { task, kind: "ready" }; render(); }
        };
      });

      root.querySelectorAll("[data-preview-mine]").forEach((b) => {
        b.onclick = (e) => {
          e.stopPropagation();
          const id = b.getAttribute("data-preview-mine");
          const task = myBank.find((t) => String(t.id) === String(id));
          if (task) { preview = { task, kind: "mine" }; render(); }
        };
      });

      const prevCurrent = $("tiPreviewCurrent");
      if (prevCurrent) {
        prevCurrent.onclick = () => {
          preview = { task: pickedBankTask, kind: source === "ready" ? "ready" : "mine" };
          render();
        };
      }

      const closePrev = () => { preview = null; render(); };
      const pc = $("tiPreviewClose");
      const pb = $("tiPreviewBack");
      if (pc) pc.onclick = closePrev;
      if (pb) pb.onclick = (e) => { if (e.target === pb) closePrev(); };

      const pPick = $("tiPreviewPick");
      if (pPick) {
        pPick.onclick = () => {
          pickedBankTask = preview.task;
          pickedModule = null;
          overrideTitle = null;
          overrideScore = null;
          source = preview.kind === "ready" ? "ready" : "mine";
          preview = null;
          render();
        };
      }

      const pCopy = $("tiPreviewCopy");
      if (pCopy) {
        pCopy.onclick = async () => {
          pickedBankTask = preview.task;
          preview = null;
          await copyReadyToMine();
        };
      }

      // --- зміна назви й бала при видачі ---
      const titleOv = $("tiTitleOverride");
      if (titleOv) {
        titleOv.oninput = () => { overrideTitle = titleOv.value; };
        titleOv.onblur = () => render();
      }

      const scoreOv = $("tiScoreOverride");
      if (scoreOv) {
        scoreOv.oninput = () => { overrideScore = Number(scoreOv.value) || null; };
      }

      // --- панель ---
      const cls = $("tiClass");
      if (cls) {
        cls.onchange = async () => {
          u.classCode = cls.value;
          u.studentId = "";
          save?.();
          await loadStudents();
          render();
        };
      }

      const tgt = $("tiTarget");
      if (tgt) tgt.onchange = () => { u.targetType = tgt.value; save?.(); render(); };

      const st = $("tiStudent");
      if (st) st.onchange = () => { u.studentId = st.value; save?.(); };

      const due = $("tiDue");
      if (due) due.onchange = () => { u.dueAt = due.value; save?.(); };

      const note = $("tiNote");
      if (note) note.oninput = () => { u.note = note.value; };

      const qkTitle = $("qkTitle");
      if (qkTitle) {
        qkTitle.oninput = () => { quickTask.title = qkTitle.value; };
        qkTitle.onblur = () => render();
      }

      const qkDesc = $("qkDesc");
      if (qkDesc) {
        qkDesc.oninput = () => { quickTask.description = qkDesc.value; };
        qkDesc.onblur = () => render();
      }

      const qkFormat = $("qkFormat");
      if (qkFormat) qkFormat.onchange = () => { quickTask.solutionFormat = qkFormat.value; };

      const qkScore = $("qkScore");
      if (qkScore) {
        qkScore.oninput = () => { quickTask.maxScore = Number(qkScore.value) || 12; };
        qkScore.onblur = () => render();
      }

      const issue = $("tiIssue");
      if (issue) issue.onclick = doIssue;
    }

    // =====================================================
    // ДІЇ
    // =====================================================

    async function loadStudents() {
      const u = ui();
      if (!u.classCode) { students = []; return; }
      try {
        students = await store.fetchStudentsByClass(u.classCode);
      } catch (e) {
        console.error(e);
        students = [];
      }
    }

    async function saveMyTask() {
      const payload = {
        title: $("tfTitle")?.value.trim(),
        category: $("tfCategory")?.value.trim(),
        description: $("tfDesc")?.value.trim(),
        maxScore: Number($("tfScore")?.value || 12),
        solutionFormat: $("tfFormat")?.value || "code",
        checkMode: "manual"
      };

      if (!payload.title) return toast("⚠️ Введи назву");
      if (!payload.description) return toast("⚠️ Введи умову завдання");

      try {
        if (editing.id) {
          await store.updateTask(editing.id, payload);
        } else {
          await store.createTask(payload);
        }

        myBank = await store.fetchTaskBank();

        // одразу показуємо тему, до якої додали завдання
        if (payload.category) mineTheme = payload.category;

        editing = null;
        toast("✅ Збережено");
        render();
      } catch (e) {
        console.error(e);
        toast("❌ Не вдалося зберегти");
      }
    }

    async function deleteMyTask() {
      if (!editing?.id) return;
      if (!confirm("Видалити це завдання зі своєї бази?")) return;

      try {
        await store.deleteTask(editing.id);
        myBank = await store.fetchTaskBank();
        editing = null;
        toast("Видалено");
        render();
      } catch (e) {
        console.error(e);
        toast("❌ Не вдалося видалити");
      }
    }

    async function copyReadyToMine() {
      if (!pickedBankTask) return;

      try {
        await store.createTask({
          title: pickedBankTask.title,
          category: pickedBankTask.topic || categoryLabel(pickedBankTask.category),
          description: pickedBankTask.description,
          maxScore: pickedBankTask.maxScore || 12,
          solutionFormat: pickedBankTask.solutionFormat || "code",
          checkMode: "manual"
        });

        myBank = await store.fetchTaskBank();
        toast("✅ Скопійовано до твоєї бази");
        source = "mine";
        pickedBankTask = myBank.find((t) => t.title === pickedBankTask.title) || null;
        render();
      } catch (e) {
        console.error(e);
        toast("❌ Не вдалося скопіювати");
      }
    }

    async function doIssue() {
      const u = ui();
      if (!u.classCode) return toast("⚠️ Обери клас");

      const target = {
        targetType: u.targetType,
        classCode: u.classCode,
        studentId: u.targetType === "student" ? u.studentId : null,
        dueAt: u.dueAt || null,
        note: u.note || ""
      };

      if (target.targetType === "student" && !target.studentId) {
        return toast("⚠️ Обери учня");
      }

      try {
        if (source === "course" && pickedModule) {
          const mod = findModule(pickedModule.moduleId);
          const core = coreIdsOf(mod);

          await store.createModuleAssignment({
            ...target,
            courseId: pickedModule.courseId,
            moduleId: pickedModule.moduleId,
            moduleTitle: mod?.title || pickedModule.moduleId,
            coreTotal: core.length
          });

        } else if (source === "practice" && pickedPracticeTask) {
          await store.createPracticeAssignment({
            ...target,
            moduleId: pickedPracticeTask.moduleId,
            taskId: pickedPracticeTask.taskId,
            title: pickedPracticeTask.task.title
          });

          pickedPracticeTask = null;

        } else if (source === "quick") {
          if (!quickTask.title.trim() || !quickTask.description.trim()) {
            return toast("⚠️ Заповни назву й умову");
          }

          await store.createManualAssignment({
            ...target,
            title: quickTask.title.trim(),
            description: quickTask.description.trim(),
            maxScore: Number(quickTask.maxScore || 12),
            solutionFormat: quickTask.solutionFormat || "text",
            taskBankId: null
          });

          quickTask = { title: "", description: "", maxScore: 12, solutionFormat: "text" };

        } else if (pickedBankTask) {
          await store.createManualAssignment({
            ...target,
            title: (overrideTitle || pickedBankTask.title || "").trim() || pickedBankTask.title,
            description: pickedBankTask.description,
            maxScore: Number(overrideScore || pickedBankTask.maxScore || pickedBankTask.max_score || 12),
            solutionFormat: pickedBankTask.solutionFormat || pickedBankTask.solution_format || "code",
            taskBankId: source === "mine" ? pickedBankTask.id : null
          });

        } else {
          return toast("⚠️ Обери завдання");
        }

        toast("✅ Завдання видано");
        u.note = "";
        pickedModule = null;
        pickedBankTask = null;
        overrideTitle = null;
        overrideScore = null;
        render();

        if (typeof onIssued === "function") onIssued();

      } catch (e) {
        console.error(e);
        toast("❌ Не вдалося видати завдання");
      }
    }

    // =====================================================

    async function mount() {
      ensureStyles();
      loading = true;
      render();

      try {
        const [cls, bank] = await Promise.all([
          store.fetchTeacherClasses(),
          store.fetchTaskBank()
        ]);

        classes = cls || [];
        myBank = bank || [];

        const u = ui();
        if (!u.classCode && classes.length) u.classCode = classes[0].code;
        await loadStudents();

      } catch (e) {
        console.error(e);
        toast("❌ Не вдалося завантажити дані");
      }

      loading = false;
      render();
    }

    return { mount, render, renderLoading };
  }

  return { create };
})();
