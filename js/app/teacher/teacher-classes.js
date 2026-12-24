window.App = window.App || {};

/**
 * teacher-classes.js — вкладка «Класи» (версія 4)
 *
 * Структура:
 *   Рівень 1 — список класів (прогрес, учні, борги, фокус)
 *   Рівень 2 — клас: фокус уроку · що не виходить · учні
 *   Панель   — профіль учня збоку, без втрати контексту
 *
 * Що прибрано порівняно зі старою версією:
 *   • окремий Дашборд (дублював цей екран)
 *   • доступи на рівні окремих задач
 *   • дерево доступів у профілі учня
 *   • «Середній XP» і «Лідер класу» — гейміфікація, не потрібна на уроці
 */
window.App.teacherClasses = (function () {
  "use strict";

  const CORE_FALLBACK = 5;

  function escapeHtml(value) {
    return String(value ?? "")
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  }

  function create(deps) {
    const {
      $,
      state,
      save,
      toast,
      supa,
      onOpenAssignmentsForClass,
      onOpenAssignmentsForStudent
    } = deps;

    const store = window.App.teacherClassesStore.create({ supa });

    // ---------- локальний стан ----------
    let classes = [];
    let allStudents = [];      // учні всіх класів (для списку)
    let activeCode = null;     // відкритий клас
    let activeStudents = [];
    let openStudentId = null;  // бічна панель
    let alerts = [];           // помітки про підозрілий прогрес
    let search = "";
    let loading = false;
    let modal = null;          // { type, ... } — активний діалог

    // =====================================================
    // ДОПОМІЖНІ: КОНТЕНТ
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

    function findModule(moduleId) {
      return allModules().find((m) => String(m.id) === String(moduleId)) || null;
    }

    function findTask(moduleId, taskId) {
      const mod = findModule(moduleId);
      return (mod?.tasks || []).find((t) => String(t.id) === String(taskId)) || null;
    }

    function coreIdsFor(moduleId, classRow) {
      const mod = findModule(moduleId);
      if (!mod) return [];

      const override = classRow?.core_override?.[moduleId];
      if (Array.isArray(override) && override.length) return override;

      const authored = (mod.tasks || []).filter((t) => t.core).map((t) => t.id);
      if (authored.length) return authored;

      return (mod.tasks || []).slice(0, CORE_FALLBACK).map((t) => t.id);
    }

    // =====================================================
    // ДОПОМІЖНІ: ПРОГРЕС УЧНЯ
    // =====================================================

    function progressOf(student) {
      return student?.progress?.user || {};
    }

    function xpOf(student) {
      const xp = progressOf(student).xp;
      if (typeof xp === "number") return xp;
      return Number(xp?.total || 0);
    }

    function completedCount(student) {
      return Object.keys(progressOf(student).completed || {}).length;
    }

    function activeDebtsOf(student) {
      const debts = progressOf(student).debts || {};
      return Object.keys(debts)
        .filter((key) => !debts[key].resolvedAt)
        .map((key) => ({ key, ...debts[key] }));
    }

    function lastSeenDays(student) {
      if (!student.updated_at) return null;
      const diff = Date.now() - new Date(student.updated_at).getTime();
      return Math.floor(diff / 86400000);
    }

    /**
     * Курс, який клас проходить зараз: той, де учні виконали найбільше задач
     * (якщо ще ніхто нічого не виконав — перший курс порталу).
     * Відсотки рахуємо в його межах, інакше кожен новий курс зменшував би їх усім.
     */
    function courseOf(students) {
      const count = {};
      students.forEach((s) => Object.keys(progressOf(s).completed || {}).forEach((key) => {
        const id = key.split("__")[0];
        count[id] = (count[id] || 0) + 1;
      }));

      return (window.DB || [])
        .filter((c) => c.status !== "draft" && (c.modules || []).length)
        .sort((a, b) => (count[b.id] || 0) - (count[a.id] || 0))[0] || null;
    }

    /** Модулі для списку вибору, згруповані за курсами */
    function moduleOptionsHtml(selectedId, mark = () => "") {
      const groups = new Map();
      allModules().forEach((m) => {
        if (!groups.has(m.courseId)) groups.set(m.courseId, { title: m.courseTitle, items: [] });
        groups.get(m.courseId).items.push(m);
      });

      return [...groups.values()].map((g) => `
        <optgroup label="${escapeHtml(g.title)}">
          ${g.items.map((m) => `<option value="${escapeHtml(m.id)}" ${m.id === selectedId ? "selected" : ""}>${mark(m)}${escapeHtml(m.title)}</option>`).join("")}
        </optgroup>`).join("");
    }

    /** Скільки обовʼязкових задач курсу закрито */
    function coreProgressOf(student, classRow, course) {
      const completed = progressOf(student).completed || {};
      let done = 0;
      let total = 0;

      (course?.modules || []).map((m) => ({ ...m, courseId: course.id })).forEach((mod) => {
        const ids = coreIdsFor(mod.id, classRow);
        total += ids.length;
        ids.forEach((taskId) => {
          const key = `${mod.courseId}__${mod.id}__${taskId}`;
          if (completed[key]) done++;
        });
      });

      return { done, total, pct: total ? Math.round((done / total) * 100) : 0 };
    }

    /** Розбір ключа "courseId__moduleId__taskId" */
    function parseKey(key) {
      const parts = String(key).split("__");
      if (parts.length < 3) return null;
      return {
        courseId: parts[0],
        moduleId: parts[1],
        taskId: parts.slice(2).join("__")
      };
    }

    /**
     * Агрегація боргів: не «Оля відстає», а
     * «на цій задачі застрягло 7 із 22».
     */
    function aggregateDebts(students) {
      const map = new Map();

      students.forEach((student) => {
        activeDebtsOf(student).forEach((debt) => {
          const parsed = parseKey(debt.key);
          if (!parsed) return;

          const entry = map.get(debt.key) || {
            key: debt.key,
            ...parsed,
            students: [],
            manual: 0,
            attempts: 0
          };

          entry.students.push(student);
          if (debt.reason === "manual") entry.manual++;
          entry.attempts += Number(debt.attempts || 0);

          map.set(debt.key, entry);
        });
      });

      return [...map.values()]
        .map((e) => {
          const task = findTask(e.moduleId, e.taskId);
          const mod = findModule(e.moduleId);
          return {
            ...e,
            taskTitle: task?.title || e.taskId,
            moduleTitle: mod?.title || e.moduleId,
            count: e.students.length
          };
        })
        .sort((a, b) => b.count - a.count);
    }

    // =====================================================
    // СТИЛІ
    // =====================================================

    function ensureStyles() {
      if (document.getElementById("teacherV4Styles")) return;

      const el = document.createElement("style");
      el.id = "teacherV4Styles";
      el.textContent = `
        .tc-banner {
          display:flex; align-items:center; gap:12px; flex-wrap:wrap;
          margin:0 0 16px; padding:12px 16px; border-radius:14px;
          border:1px solid rgba(251,191,36,.35); background:rgba(251,191,36,.08);
          color:var(--ink-amber); font-weight:700; font-size:14px;
        }
        .tc-banner__item {
          display:inline-flex; align-items:center; gap:8px;
          padding:4px 10px; border-radius:999px; background:var(--shade-20);
        }
        .tc-banner__drop {
          background:none; border:none; color:var(--ink-red); cursor:pointer;
          font-weight:800; font-size:12px; padding:0 2px;
        }

        .tc-toolbar { display:flex; gap:10px; flex-wrap:wrap; align-items:center; margin-bottom:14px; }
        .tc-search {
          flex:1; min-width:200px; display:flex; align-items:center; gap:8px;
          padding:10px 14px; border-radius:12px;
          border:1px solid var(--border); background:var(--fill-03); color:var(--text);
        }
        .tc-search input {
          flex:1; background:none; border:none; outline:none;
          color:var(--text); font-family:inherit; font-size:14px;
        }

        .tc-list { display:flex; flex-direction:column; gap:10px; }
        .tc-row {
          display:grid; grid-template-columns:1fr 120px 90px 90px 120px;
          gap:14px; align-items:center; padding:14px 16px;
          border-radius:14px; border:1px solid var(--border);
          background:var(--fill-02); cursor:pointer;
          transition:border-color .15s ease, background .15s ease;
        }
        .tc-row:hover { border-color:var(--primary); background:rgba(14,165,233,.06); }
        .tc-row__name { font-weight:800; font-size:15px; color:var(--text); }
        .tc-row__code { font-size:11px; color:var(--text-dim); font-weight:600; margin-top:2px; }
        .tc-row__num { font-weight:800; font-size:15px; text-align:center; }
        .tc-bar { height:6px; border-radius:99px; background:var(--fill-08); overflow:hidden; }
        .tc-bar > div { height:100%; background:var(--primary); }

        .tc-chip {
          display:inline-flex; align-items:center; gap:5px; padding:3px 9px;
          border-radius:999px; font-size:11px; font-weight:800; white-space:nowrap;
        }
        .tc-chip--focus { background:rgba(251,191,36,.15); color:var(--ink-amber); }
        .tc-chip--debt  { background:rgba(248,113,113,.15); color:var(--ink-red); }
        .tc-chip--ok    { background:rgba(34,197,94,.15); color:var(--ink-green); }

        .tc-block {
          border:1px solid var(--border); border-radius:16px;
          background:var(--fill-02); padding:18px; margin-bottom:16px;
        }
        .tc-block__head {
          display:flex; justify-content:space-between; align-items:center;
          gap:10px; flex-wrap:wrap; margin-bottom:12px;
        }
        .tc-block__title { margin:0; font-size:16px; font-weight:900; color:var(--text); }
        .tc-block__sub { margin:2px 0 0; font-size:12px; color:var(--text-dim); font-weight:600; }

        .tc-debt {
          display:grid; grid-template-columns:1fr auto auto; gap:12px; align-items:center;
          padding:11px 14px; border-radius:12px; margin-bottom:8px;
          background:rgba(248,113,113,.06); border:1px solid rgba(248,113,113,.18);
        }
        .tc-debt__title { font-weight:800; font-size:14px; color:var(--text); }
        .tc-debt__mod { font-size:11px; color:var(--text-dim); font-weight:600; margin-top:2px; }
        .tc-debt__who { font-size:11px; color:var(--text-dim); max-width:280px; }

        .tc-students { width:100%; border-collapse:collapse; }
        .tc-students th {
          text-align:left; font-size:11px; font-weight:800; color:var(--text-dim);
          padding:8px 10px; border-bottom:1px solid var(--border); text-transform:uppercase;
        }
        .tc-students td { padding:11px 10px; border-bottom:1px solid var(--line-05); font-size:14px; }
        .tc-students tr { cursor:pointer; }
        .tc-students tr:hover td { background:rgba(14,165,233,.05); }

        /* --- шапка класу --- */
        .tc-class-head {
          display:flex; justify-content:space-between; align-items:flex-start;
          gap:14px; flex-wrap:wrap; margin-bottom:18px;
        }
        .tc-class-title { margin:0; font-size:26px; font-weight:900; color:var(--text); line-height:1.15; }
        .tc-class-code {
          display:inline-block; margin-top:6px; padding:3px 10px; border-radius:8px;
          background:var(--fill-05); border:1px solid var(--border);
          font-size:12px; font-weight:800; letter-spacing:.06em; color:var(--text-dim);
        }

        /* --- зведення --- */
        .tc-summary {
          display:grid; grid-template-columns:repeat(4, 1fr); gap:10px; margin-bottom:14px;
        }
        .tc-sum {
          padding:14px 16px; border-radius:14px; text-align:center;
          border:1px solid var(--border); background:var(--fill-02);
        }
        .tc-sum__v { font-size:26px; font-weight:900; color:var(--text); line-height:1.1; }
        .tc-sum__l {
          font-size:11px; font-weight:700; color:var(--text-dim);
          margin-top:5px; text-transform:uppercase; letter-spacing:.04em;
        }
        .tc-sum--warn { border-color:rgba(248,113,113,.35); background:rgba(248,113,113,.07); }
        .tc-sum--warn .tc-sum__v { color:var(--ink-red); }
        .tc-sum--focus { border-color:rgba(251,191,36,.35); background:rgba(251,191,36,.07); }
        .tc-sum--focus .tc-sum__v { color:var(--ink-amber); }

        /* --- смуга інструментів --- */
        .tc-strip {
          display:flex; align-items:center; gap:10px; flex-wrap:wrap;
          padding:10px 14px; border-radius:14px; margin-bottom:20px;
          border:1px solid var(--border); background:var(--fill-02);
        }
        .tc-strip__select {
          flex:1; min-width:200px; padding:8px 11px; border-radius:10px;
          border:1px solid var(--border); background:var(--fill-03);
          color:var(--text); font-family:inherit; font-size:13px; outline:none;
        }
        .tc-strip__sep {
          width:1px; height:22px; background:var(--fill-10); margin:0 2px;
        }
        .tc-dot-warn {
          display:inline-block; width:7px; height:7px; border-radius:50%;
          background:#fcd34d; margin-left:5px; vertical-align:middle;
        }

        /* --- акцентний блок --- */
        .tc-block--alert {
          border-left:3px solid #f87171;
          background:linear-gradient(90deg, rgba(248,113,113,.05), var(--fill-02) 40%);
        }
        .tc-block--alert .tc-block__title { font-size:17px; }
        .tc-count-badge {
          display:inline-block; margin-left:8px; padding:1px 9px; border-radius:999px;
          background:rgba(248,113,113,.18); color:var(--ink-red); font-size:12px; font-weight:900;
        }
        .tc-empty-line {
          color:var(--text-dim); font-size:13px; padding:12px 2px; line-height:1.5;
        }
        .tc-debt__count { font-weight:900; color:var(--ink-red); white-space:nowrap; font-size:16px; }
        .tc-debt__count span { font-size:12px; font-weight:700; opacity:.6; }

        /* --- учні --- */
        .tc-ava {
          width:32px; height:32px; border-radius:50%; flex-shrink:0;
          display:inline-flex; align-items:center; justify-content:center;
          font-size:12px; font-weight:900; color:#fff;
        }
        .tc-ava--ok     { background:rgba(34,197,94,.25);  color:var(--ink-green); }
        .tc-ava--warn   { background:rgba(251,191,36,.25); color:var(--ink-amber); }
        .tc-ava--danger { background:rgba(248,113,113,.25); color:var(--ink-red); }
        .tc-name {
          display:block; font-weight:700; color:var(--text);
          white-space:nowrap; overflow:hidden; text-overflow:ellipsis;
        }
        .tc-mini-tag {
          display:inline-block; margin-top:2px; font-size:10px; font-weight:800;
          color:var(--ink-amber); background:rgba(251,191,36,.12);
          padding:1px 7px; border-radius:999px;
        }
        .tc-sub-num { font-size:11px; color:var(--text-dim); margin-top:4px; }

        @media (max-width: 720px) {
          .tc-summary { grid-template-columns:repeat(2, 1fr); }
        }

        .tc-back {
          display:inline-flex !important; width:auto !important;
          align-items:center; gap:6px; margin-bottom:14px;
          background:none; border:none; color:var(--text-dim);
          font-family:inherit; font-size:13px; font-weight:700; cursor:pointer; padding:0;
        }
        .tc-back:hover { color:var(--text); }

        .tc-modal-back {
          position:fixed; inset:0; background:var(--veil-60);
          z-index:950; display:flex; align-items:center; justify-content:center; padding:20px;
        }
        .tc-modal {
          width:min(560px, 100%); max-height:86vh; overflow-y:auto;
          background:var(--bg-soft, var(--panel-100)); border:1px solid var(--border);
          border-radius:18px; padding:24px;
        }
        .tc-modal__head { display:flex; justify-content:space-between; align-items:flex-start; gap:12px; }
        .tc-modal__title { margin:0; font-size:19px; font-weight:900; color:var(--text); }
        .tc-modal__sub { margin:4px 0 0; font-size:13px; color:var(--text-dim); }
        .tc-modal__close {
          background:none; border:none; color:var(--text-dim);
          font-size:24px; line-height:1; cursor:pointer;
        }
        .tc-modal__foot {
          display:flex; gap:10px; justify-content:flex-end;
          margin-top:22px; flex-wrap:wrap;
        }

        .tc-field { margin-top:16px; }
        .tc-field__label {
          display:block; font-size:12px; font-weight:800;
          color:var(--text-dim); margin-bottom:6px;
        }
        .tc-input, .tc-select {
          width:100%; padding:11px 13px; border-radius:12px;
          border:1px solid var(--border); background:var(--fill-03);
          color:var(--text); font-family:inherit; font-size:14px; outline:none;
        }
        .tc-input:focus, .tc-select:focus { border-color:var(--primary); }

        .tc-toggle {
          display:flex; align-items:flex-start; gap:10px; padding:11px 0;
          border-bottom:1px solid var(--line-05); cursor:pointer;
        }
        .tc-toggle:last-child { border-bottom:none; }
        .tc-toggle input { margin-top:3px; width:17px; height:17px; accent-color:var(--primary); flex-shrink:0; }
        .tc-toggle__t { font-size:14px; font-weight:700; color:var(--text); }
        .tc-toggle__d { font-size:12px; color:var(--text-dim); margin-top:2px; }

        .tc-core-task {
          display:flex; align-items:center; gap:10px; padding:9px 11px;
          border-radius:10px; margin-bottom:5px; cursor:pointer;
          border:1px solid transparent; background:var(--fill-02);
        }
        .tc-core-task:hover { background:rgba(14,165,233,.07); }
        .tc-core-task.on { border-color:rgba(14,165,233,.4); background:rgba(14,165,233,.09); }
        .tc-core-task input { width:17px; height:17px; accent-color:var(--primary); flex-shrink:0; }
        .tc-core-task__t { flex:1; font-size:13px; font-weight:600; color:var(--text); }
        .tc-core-hint {
          font-size:10px; font-weight:800; color:var(--ink-green);
          background:rgba(34,197,94,.14); padding:2px 7px; border-radius:999px; white-space:nowrap;
        }

        .tc-drawer-back {
          position:fixed; inset:0; background:var(--veil-55);
          z-index:900; opacity:0; pointer-events:none; transition:opacity .2s ease;
        }
        .tc-drawer-back.open { opacity:1; pointer-events:auto; }
        .tc-drawer {
          position:fixed; top:0; right:0; bottom:0; width:min(440px, 92vw);
          background:var(--bg-soft, var(--panel-100)); border-left:1px solid var(--border);
          z-index:901; transform:translateX(100%); transition:transform .22s ease;
          overflow-y:auto; padding:22px;
        }
        .tc-drawer.open { transform:translateX(0); }
        .tc-drawer__close {
          background:none; border:none; color:var(--text-dim);
          font-size:22px; cursor:pointer; float:right; line-height:1;
        }
        .tc-stat-grid { display:grid; grid-template-columns:repeat(2,1fr); gap:10px; margin:16px 0; }
        .tc-stat {
          padding:12px; border-radius:12px; border:1px solid var(--border);
          background:var(--fill-03);
        }
        .tc-stat__l { font-size:11px; color:var(--text-dim); font-weight:700; }
        .tc-stat__v { font-size:20px; font-weight:900; color:var(--text); margin-top:3px; }

        @media (max-width: 720px) {
          .tc-row { grid-template-columns:1fr auto; }
          .tc-row__hide { display:none; }
        }
      `;
      document.head.appendChild(el);
    }

    // =====================================================
    // РЕНДЕР: БАНЕР ФОКУСІВ
    // =====================================================

    function renderFocusBanner() {
      const active = classes.filter((c) => c.focus_module);
      if (!active.length) return "";

      const items = active.map((c) => {
        const mod = findModule(c.focus_module);
        return `
          <span class="tc-banner__item">
            ${escapeHtml(c.name)} — ${escapeHtml(mod?.title || c.focus_module)}
            <button type="button" class="tc-banner__drop" data-drop-focus="${escapeHtml(c.code)}">зняти</button>
          </span>
        `;
      }).join("");

      return `
        <div class="tc-banner">
          <span>🎯 Активний фокус уроку:</span>
          ${items}
        </div>
      `;
    }

    // =====================================================
    // РЕНДЕР: СПИСОК КЛАСІВ
    // =====================================================

    function renderClassList() {
      const q = search.trim().toLowerCase();
      const rows = classes.filter((c) =>
        !q || c.name.toLowerCase().includes(q) || c.code.toLowerCase().includes(q)
      );

      if (!classes.length) {
        return `
          <div class="tc-block" style="text-align:center; padding:40px 20px;">
            <div style="font-size:40px; margin-bottom:10px;">🏫</div>
            <h3 style="margin:0 0 6px;">Ще немає жодного класу</h3>
            <p class="tc-block__sub" style="margin-bottom:16px;">
              Створи клас і дай учням його код — вони приєднаються самі.
            </p>
            <button class="teacher-btn teacher-btn--primary" id="tcCreateClass">
              <i class="ri-add-line"></i> Створити клас
            </button>
          </div>
        `;
      }

      const list = rows.map((cls) => {
        const students = allStudents.filter((s) => s.class_code === cls.code);
        const debts = students.reduce((sum, s) => sum + activeDebtsOf(s).length, 0);
        const course = courseOf(students);
        const prog = students.length
          ? Math.round(students.reduce((sum, s) => sum + coreProgressOf(s, cls, course).pct, 0) / students.length)
          : 0;

        const focusMod = cls.focus_module ? findModule(cls.focus_module) : null;
        const ahead = students.filter(isStudentAhead).length;

        return `
          <div class="tc-row" data-open-class="${escapeHtml(cls.code)}">
            <div>
              <div class="tc-row__name">${escapeHtml(cls.name)}</div>
              <div class="tc-row__code">${escapeHtml(cls.code)}</div>
            </div>

            <div class="tc-row__hide">
              <div class="tc-bar"><div style="width:${prog}%"></div></div>
              <div style="font-size:11px; color:var(--text-dim); margin-top:5px; text-align:center;">
                ${prog}% ядра
              </div>
            </div>

            <div class="tc-row__num tc-row__hide">${students.length}</div>

            <div class="tc-row__hide" style="text-align:center;">
              ${debts
                ? `<span class="tc-chip tc-chip--debt">📌 ${debts}</span>`
                : `<span class="tc-chip tc-chip--ok">✓</span>`}
            </div>

            <div style="text-align:right; display:flex; gap:6px; justify-content:flex-end; flex-wrap:wrap;">
              ${ahead ? `<span class="tc-chip tc-chip--focus" title="Звичайний порядок вимкнено">🔓 ${ahead}</span>` : ""}
              ${focusMod
                ? `<span class="tc-chip tc-chip--focus">🎯 ${escapeHtml(focusMod.title)}</span>`
                : (ahead ? "" : `<span style="color:var(--text-dim); font-size:12px;">—</span>`)}
            </div>
          </div>
        `;
      }).join("");

      return `
        <div class="tc-toolbar">
          <label class="tc-search">
            <i class="ri-search-line"></i>
            <input id="tcSearch" type="text" value="${escapeHtml(search)}" placeholder="Знайти клас…">
          </label>
          <button class="teacher-btn teacher-btn--ghost" id="tcFocusMulti">
            <i class="ri-focus-3-line"></i> Фокус для кількох класів
          </button>
          <button class="teacher-btn teacher-btn--primary" id="tcCreateClass">
            <i class="ri-add-line"></i> Новий клас
          </button>
        </div>

        <div style="display:grid; grid-template-columns:1fr 120px 90px 90px 120px; gap:14px;
                    padding:0 16px 8px; font-size:11px; font-weight:800; color:var(--text-dim);
                    text-transform:uppercase;">
          <div>Клас</div>
          <div class="tc-row__hide" style="text-align:center;">Прогрес</div>
          <div class="tc-row__hide" style="text-align:center;">Учнів</div>
          <div class="tc-row__hide" style="text-align:center;">Борги</div>
          <div style="text-align:right;">Стан</div>
        </div>

        <div class="tc-list">${list || `<div class="tc-block">Нічого не знайдено.</div>`}</div>
      `;
    }

    // =====================================================
    // РЕНДЕР: ОДИН КЛАС
    // =====================================================

    function renderClassView() {
      const cls = classes.find((c) => c.code === activeCode);
      if (!cls) return `<div class="tc-block">Клас не знайдено.</div>`;

      const focusMod = cls.focus_module ? findModule(cls.focus_module) : null;
      const debts = aggregateDebts(activeStudents);
      const aheadCount = activeStudents.filter(isStudentAhead).length;

      // середній прогрес ядра по класу
      const course = courseOf(activeStudents);
      const avgPct = activeStudents.length
        ? Math.round(
            activeStudents.reduce((sum, s) => sum + coreProgressOf(s, cls, course).pct, 0) /
            activeStudents.length
          )
        : 0;

      const totalDebts = activeStudents.reduce((sum, s) => sum + activeDebtsOf(s).length, 0);

      const moduleOptions = moduleOptionsHtml(cls.focus_module);

      // =========== ШАПКА ЗІ ЗВЕДЕННЯМ ===========

      const summary = `
        <div class="tc-summary">
          <div class="tc-sum">
            <div class="tc-sum__v">${activeStudents.length}</div>
            <div class="tc-sum__l">учнів</div>
          </div>
          <div class="tc-sum">
            <div class="tc-sum__v">${avgPct}<span style="font-size:16px">%</span></div>
            <div class="tc-sum__l">ядра пройдено</div>
          </div>
          <div class="tc-sum ${totalDebts ? "tc-sum--warn" : ""}">
            <div class="tc-sum__v">${totalDebts}</div>
            <div class="tc-sum__l">боргів</div>
          </div>
          <div class="tc-sum ${focusMod ? "tc-sum--focus" : ""}">
            <div class="tc-sum__v" style="font-size:15px; line-height:1.3; padding-top:6px;">
              ${focusMod ? escapeHtml(focusMod.title) : "—"}
            </div>
            <div class="tc-sum__l">фокус уроку</div>
          </div>
        </div>
      `;

      // =========== СМУГА ІНСТРУМЕНТІВ ===========

      const toolbar = `
        <div class="tc-strip">
          <i class="ri-focus-3-line" style="color:var(--ink-amber); font-size:17px;"></i>

          <select id="tcFocusSelect" class="tc-strip__select">
            <option value="">Без фокуса — доступні всі модулі</option>
            ${moduleOptions}
          </select>

          <button class="teacher-btn teacher-btn--primary teacher-btn--small" id="tcApplyFocus">
            Застосувати
          </button>

          ${focusMod
            ? `<button class="teacher-btn teacher-btn--ghost teacher-btn--small" id="tcDropFocus">Зняти</button>`
            : ""}

          <span class="tc-strip__sep"></span>

          <button class="teacher-btn teacher-btn--ghost teacher-btn--small" id="tcOpenOrder">
            <i class="ri-lock-unlock-line"></i>
            Порядок модулів
            ${aheadCount ? `<span class="tc-dot-warn"></span>` : ""}
          </button>
        </div>
      `;

      // =========== ДІАГНОСТИКА ===========

      const debtsHtml = debts.length
        ? debts.slice(0, 10).map((d) => `
            <div class="tc-debt">
              <div style="min-width:0;">
                <div class="tc-debt__title">${escapeHtml(d.taskTitle)}</div>
                <div class="tc-debt__mod">${escapeHtml(d.moduleTitle)}</div>
              </div>
              <div class="tc-debt__who">
                ${escapeHtml(d.students.slice(0, 3).map((s) => shortName(s.full_name)).join(", "))}${d.count > 3 ? ` +${d.count - 3}` : ""}
              </div>
              <div class="tc-debt__count">${d.count}<span>/${activeStudents.length}</span></div>
            </div>
          `).join("")
        : `<div class="tc-empty-line">
             Поки ніхто не застряг. Задачі зʼявляться тут, коли учень не впорається з обовʼязковою.
           </div>`;

      const diagnostics = `
        <section class="tc-block tc-block--alert">
          <div class="tc-block__head">
            <div>
              <h3 class="tc-block__title">
                Потребують допомоги
                ${debts.length ? `<span class="tc-count-badge">${debts.length}</span>` : ""}
              </h3>
              <p class="tc-block__sub">Задачі, на яких застрягли учні — з цього варто почати урок</p>
            </div>
          </div>
          ${debtsHtml}
        </section>
      `;

      // =========== УЧНІ ===========

      const studentsHtml = activeStudents.length
        ? activeStudents
            .slice()
            .sort((a, b) => activeDebtsOf(b).length - activeDebtsOf(a).length)
            .map((s) => {
              const p = coreProgressOf(s, cls, course);
              const d = activeDebtsOf(s).length;
              const days = lastSeenDays(s);
              const ahead = isStudentAhead(s);

              const tone = d >= 3 ? "danger" : d > 0 ? "warn" : "ok";

              return `
                <tr data-open-student="${escapeHtml(s.id)}">
                  <td>
                    <div style="display:flex; align-items:center; gap:10px; min-width:0;">
                      <span class="tc-ava tc-ava--${tone}">${initials(s.full_name)}</span>
                      <span style="min-width:0;">
                        <span class="tc-name">${escapeHtml(s.full_name || "Без імені")}</span>
                        ${ahead ? `<span class="tc-mini-tag">🔓 без черги</span>` : ""}
                        ${alertsOf(s.id).length
                          ? `<span class="tc-mini-tag" style="color:var(--ink-red); background:rgba(248,113,113,.12);"
                                   title="Прогрес виглядає дивно — варто перевірити">⚠️ перевір прогрес</span>`
                          : ""}
                      </span>
                    </div>
                  </td>
                  <td style="width:170px;">
                    <div class="tc-bar"><div style="width:${p.pct}%"></div></div>
                    <div class="tc-sub-num">${p.done}/${p.total}</div>
                  </td>
                  <td style="text-align:center;">
                    ${d
                      ? `<span class="tc-chip tc-chip--debt">${d}</span>`
                      : `<span style="color:var(--text-dim)">—</span>`}
                  </td>
                  <td style="text-align:right; color:var(--text-dim); font-size:12px;">
                    ${days === null ? "—" : days === 0 ? "сьогодні" : `${days} дн.`}
                  </td>
                </tr>
              `;
            }).join("")
        : `<tr><td colspan="4">
             <div class="tc-empty-line">
               У класі ще немає учнів. Дай їм код <b>${escapeHtml(cls.code)}</b>.
             </div>
           </td></tr>`;

      const studentsBlock = `
        <section class="tc-block">
          <div class="tc-block__head">
            <div>
              <h3 class="tc-block__title">Учні</h3>
              <p class="tc-block__sub">Спочатку ті, кому потрібна допомога</p>
            </div>
            <button class="teacher-btn teacher-btn--ghost teacher-btn--small" id="tcRefresh">
              <i class="ri-refresh-line"></i> Оновити
            </button>
          </div>

          <table class="tc-students">
            <thead>
              <tr>
                <th>Учень</th>
                <th title="Рахуємо курс, у якому клас виконав найбільше задач">Ядро: ${escapeHtml(course?.title || "курс")}</th>
                <th style="text-align:center;">Борги</th>
                <th style="text-align:right;">Активність</th>
              </tr>
            </thead>
            <tbody>${studentsHtml}</tbody>
          </table>
        </section>
      `;

      return `
        <button class="tc-back" id="tcBackToList">
          <i class="ri-arrow-left-line"></i> Усі класи
        </button>

        <div class="tc-class-head">
          <div>
            <h2 class="tc-class-title">${escapeHtml(cls.name)}</h2>
            <div class="tc-class-code">${escapeHtml(cls.code)}</div>
          </div>
          <div style="display:flex; gap:8px; flex-wrap:wrap;">
            <button class="teacher-btn teacher-btn--primary" id="tcGiveTask">
              <i class="ri-add-line"></i> Видати завдання
            </button>
            <button class="teacher-btn teacher-btn--ghost" id="tcClassSettings" title="Налаштування класу">
              <i class="ri-settings-3-line"></i>
            </button>
          </div>
        </div>

        ${summary}
        ${toolbar}
        ${diagnostics}
        ${studentsBlock}
      `;
    }

    function initials(name) {
      const parts = String(name || "?").trim().split(/\s+/);
      const a = parts[0]?.[0] || "?";
      const b = parts[1]?.[0] || "";
      return escapeHtml((a + b).toUpperCase());
    }

    function shortName(name) {
      const parts = String(name || "").trim().split(/\s+/);
      if (parts.length < 2) return parts[0] || "?";
      return `${parts[0]} ${parts[1][0]}.`;
    }

    // =====================================================
    // РЕНДЕР: ДІАЛОГИ
    // =====================================================

    function renderModal() {
      if (!modal) return "";

      if (modal.type === "create") return renderCreateModal();
      if (modal.type === "settings") return renderSettingsModal();
      if (modal.type === "core") return renderCoreModal();
      if (modal.type === "focus") return renderFocusModal();
      if (modal.type === "order") return renderOrderModal();

      return "";
    }

    function renderOrderModal() {
      const cls = classes.find((c) => c.code === activeCode);
      const ahead = activeStudents.filter(isStudentAhead);
      const total = activeStudents.length;

      const stateLine = ahead.length === 0
        ? `<div style="padding:12px 14px; border-radius:12px; background:rgba(34,197,94,.08);
                      border:1px solid rgba(34,197,94,.25); color:var(--ink-green); font-weight:700; font-size:13px;">
             ✓ Звичайний порядок: наступний модуль відкривається після закриття ядра попереднього
           </div>`
        : `<div style="padding:12px 14px; border-radius:12px; background:rgba(251,191,36,.1);
                      border:1px solid rgba(251,191,36,.35); color:var(--ink-amber); font-weight:800; font-size:13px;">
             🔓 Усі модулі відкриті ${ahead.length === total
               ? `всім учням (${total})`
               : `${ahead.length} з ${total} учнів`}
             ${ahead.length < total
               ? `<div style="font-weight:600; margin-top:6px; opacity:.85;">
                    ${escapeHtml(ahead.map((s) => shortName(s.full_name)).join(", "))}
                  </div>`
               : ""}
           </div>`;

      return modalWrap(
        "Порядок модулів",
        "Керує тим, чи мусять учні проходити модулі послідовно.",
        `
          <div class="tc-field">${stateLine}</div>

          <div class="tc-field">
            <p class="tc-toggle__d" style="margin:0 0 10px;">
              Окремому учневі можна змінити порядок у його картці — тоді решта класу
              лишиться у звичайному режимі.
            </p>
          </div>
        `,
        `
          <button class="teacher-btn teacher-btn--ghost" id="tcModalCancel">Закрити</button>
          ${ahead.length ? `<button class="teacher-btn teacher-btn--ghost" id="tcOrderLock">
              <i class="ri-lock-line"></i> Повернути порядок
            </button>` : ""}
          <button class="teacher-btn teacher-btn--primary" id="tcOrderOpen"
                  ${total ? "" : "disabled style='opacity:.5'"}>
            <i class="ri-lock-unlock-line"></i> Відкрити все класу
          </button>
        `
      );
    }

    function modalWrap(title, sub, body, foot) {
      return `
        <div class="tc-modal-back" id="tcModalBack">
          <div class="tc-modal" id="tcModal">
            <div class="tc-modal__head">
              <div>
                <h3 class="tc-modal__title">${title}</h3>
                ${sub ? `<p class="tc-modal__sub">${sub}</p>` : ""}
              </div>
              <button class="tc-modal__close" id="tcModalClose">&times;</button>
            </div>
            ${body}
            <div class="tc-modal__foot">${foot}</div>
          </div>
        </div>
      `;
    }

    function renderCreateModal() {
      return modalWrap(
        "Новий клас",
        "Код згенерується автоматично — даси його учням для приєднання.",
        `
          <div class="tc-field">
            <label class="tc-field__label">Назва класу</label>
            <input class="tc-input" id="tcNewName" type="text"
                   placeholder="Наприклад: 7-А" value="${escapeHtml(modal.name || "")}">
          </div>

          <div class="tc-field">
            <label class="tc-field__label">Школа (необовʼязково)</label>
            <input class="tc-input" id="tcNewSchool" type="text"
                   placeholder="Назва закладу"
                   value="${escapeHtml(modal.school ?? state.user?.teacherSchoolName ?? "")}">
          </div>
        `,
        `
          <button class="teacher-btn teacher-btn--ghost" id="tcModalCancel">Скасувати</button>
          <button class="teacher-btn teacher-btn--primary" id="tcCreateSubmit">Створити</button>
        `
      );
    }

    function renderSettingsModal() {
      const cls = classes.find((c) => c.code === modal.code);
      if (!cls) return "";

      const t = (id, checked, title, desc) => `
        <label class="tc-toggle">
          <input type="checkbox" id="${id}" ${checked ? "checked" : ""}>
          <span>
            <span class="tc-toggle__t">${title}</span>
            <span class="tc-toggle__d">${desc}</span>
          </span>
        </label>
      `;

      return modalWrap(
        "Налаштування класу",
        `Код: <b>${escapeHtml(cls.code)}</b>`,
        `
          <div class="tc-field">
            <label class="tc-field__label">Назва класу</label>
            <input class="tc-input" id="tcSetName" type="text" value="${escapeHtml(cls.name)}">
          </div>

          <div class="tc-field">
            <label class="tc-field__label">Школа</label>
            <input class="tc-input" id="tcSetSchool" type="text" value="${escapeHtml(cls.school_name || "")}">
          </div>

          <div class="tc-field">
            <label class="tc-field__label">Стартовий рівень</label>
            <select class="tc-select" id="tcSetLevel">
              ${window.App.levels.LIST.map((l) => `
                <option value="${l.id}" ${l.id === window.App.levels.get(cls.core_override?.[window.App.levels.CLASS_KEY]).id ? "selected" : ""}>
                  ${l.icon} ${l.name}
                </option>`).join("")}
            </select>
            <p class="tc-toggle__d" style="margin-top:6px;">
              Учні класу одразу матимуть доступ до цього рівня та всіх нижчих.
            </p>
          </div>

          <div class="tc-field">
            <label class="tc-field__label">Що показувати в рейтингу</label>
            ${t("tcSetShowClass", cls.show_class_in_global,
                "Назву класу в загальному рейтингу",
                "Інші школи бачитимуть, з якого класу учень")}
            ${t("tcSetShowSchoolGlobal", cls.show_school_in_global,
                "Назву школи в загальному рейтингу",
                "Показує заклад поруч з іменем учня")}
            ${t("tcSetShowSchoolClass", cls.show_school_in_class,
                "Назву школи в рейтингу класу",
                "Корисно, якщо клас збірний з кількох шкіл")}
          </div>

          <div class="tc-field">
            <label class="tc-field__label">Ядро модулів</label>
            <button class="teacher-btn teacher-btn--ghost" id="tcOpenCore" style="width:100%;">
              <i class="ri-focus-2-line"></i> Обрати обовʼязкові завдання
            </button>
            <p class="tc-toggle__d" style="margin-top:6px;">
              За замовчуванням діють обовʼязкові задачі, позначені автором курсу.
            </p>
          </div>

          <div class="tc-field" style="border-top:1px solid var(--line-07); padding-top:14px;">
            <button class="teacher-btn teacher-btn--ghost" id="tcDeleteClass"
                    style="color:var(--ink-red); width:100%;">
              <i class="ri-delete-bin-line"></i> Видалити клас
            </button>
          </div>
        `,
        `
          <button class="teacher-btn teacher-btn--ghost" id="tcModalCancel">Скасувати</button>
          <button class="teacher-btn teacher-btn--primary" id="tcSettingsSubmit">Зберегти</button>
        `
      );
    }

    function renderCoreModal() {
      const cls = classes.find((c) => c.code === modal.code);
      if (!cls) return "";

      const mods = allModules();
      const currentId = modal.moduleId || mods[0]?.id;
      const mod = findModule(currentId);

      const options = moduleOptionsHtml(currentId, (m) =>
        Array.isArray(cls.core_override?.[m.id]) && cls.core_override[m.id].length ? "● " : "");

      const selected = modal.selected || coreIdsFor(currentId, cls);

      const tasks = (mod?.tasks || []).map((task) => {
        const on = selected.includes(task.id);
        return `
          <label class="tc-core-task ${on ? "on" : ""}">
            <input type="checkbox" data-core-task="${escapeHtml(task.id)}" ${on ? "checked" : ""}>
            <span class="tc-core-task__t">${escapeHtml(task.title)}</span>
            ${task.core ? `<span class="tc-core-hint">рекомендовано</span>` : ""}
          </label>
        `;
      }).join("");

      const isCustom = Array.isArray(cls.core_override?.[currentId]) && cls.core_override[currentId].length;

      return modalWrap(
        "Обовʼязкові завдання",
        "Модуль вважається пройденим, коли учень закриє ці задачі. Решта — за бажанням.",
        `
          <div class="tc-field">
            <label class="tc-field__label">Модуль</label>
            <select class="tc-select" id="tcCoreModule">${options}</select>
          </div>

          <div class="tc-field">
            <label class="tc-field__label">
              Обрано: ${selected.length} ${isCustom ? "· свій набір" : "· від автора"}
            </label>
            <div style="max-height:320px; overflow-y:auto; padding-right:4px;">
              ${tasks || `<div style="color:var(--text-dim)">У модулі немає задач.</div>`}
            </div>
          </div>
        `,
        `
          ${isCustom ? `<button class="teacher-btn teacher-btn--ghost" id="tcCoreReset">Повернути авторське</button>` : ""}
          <button class="teacher-btn teacher-btn--ghost" id="tcModalCancel">Скасувати</button>
          <button class="teacher-btn teacher-btn--primary" id="tcCoreSubmit">Зберегти</button>
        `
      );
    }

    function renderFocusModal() {
      const picked = modal.moduleId || "";
      const codes = modal.codes || [];

      const options = moduleOptionsHtml(picked);

      const classList = classes.map((c) => `
        <label class="tc-toggle">
          <input type="checkbox" data-focus-class="${escapeHtml(c.code)}" ${codes.includes(c.code) ? "checked" : ""}>
          <span>
            <span class="tc-toggle__t">${escapeHtml(c.name)}</span>
            <span class="tc-toggle__d">
              ${c.focus_module ? `зараз: ${escapeHtml(findModule(c.focus_module)?.title || c.focus_module)}` : "без фокуса"}
            </span>
          </span>
        </label>
      `).join("");

      return modalWrap(
        "Фокус уроку",
        "Учні бачитимуть тільки обраний модуль, доки не знімеш фокус.",
        `
          <div class="tc-field">
            <label class="tc-field__label">Модуль</label>
            <select class="tc-select" id="tcFocusModalSelect">
              <option value="">— зняти фокус —</option>
              ${options}
            </select>
          </div>

          <div class="tc-field">
            <label class="tc-field__label">Застосувати до класів</label>
            ${classList}
          </div>
        `,
        `
          <button class="teacher-btn teacher-btn--ghost" id="tcModalCancel">Скасувати</button>
          <button class="teacher-btn teacher-btn--primary" id="tcFocusSubmit">Застосувати</button>
        `
      );
    }

    function renderDrawer() {
      const student = activeStudents.find((s) => s.id === openStudentId);
      const cls = classes.find((c) => c.code === activeCode);
      if (!student) return "";

      const course = courseOf(activeStudents);
      const p = coreProgressOf(student, cls, course);
      const debts = activeDebtsOf(student);
      const days = lastSeenDays(student);
      const isAhead = isStudentAhead(student);

      const debtsHtml = debts.length
        ? debts.map((d) => {
            const parsed = parseKey(d.key);
            const task = parsed ? findTask(parsed.moduleId, parsed.taskId) : null;
            return `
              <div style="padding:10px 12px; border-radius:10px; margin-bottom:6px;
                          background:rgba(248,113,113,.07); border:1px solid rgba(248,113,113,.18);">
                <div style="font-weight:700; font-size:13px;">${escapeHtml(task?.title || d.key)}</div>
                <div style="font-size:11px; color:var(--text-dim); margin-top:3px;">
                  ${d.reason === "manual" ? "попросив(ла) допомоги" : `${d.attempts} спроб`}
                </div>
              </div>
            `;
          }).join("")
        : `<div style="color:var(--text-dim); font-size:13px;">Боргів немає 👍</div>`;

      return `
        <div class="tc-drawer-back open" id="tcDrawerBack"></div>
        <aside class="tc-drawer open">
          <button class="tc-drawer__close" id="tcDrawerClose">&times;</button>

          <div style="font-size:11px; color:var(--text-dim); font-weight:800;">ПРОФІЛЬ УЧНЯ</div>
          <h3 style="margin:4px 0 0; font-size:20px;">${escapeHtml(student.full_name || "Без імені")}</h3>
          <p style="color:var(--text-dim); font-size:12px; margin:4px 0 0;">
            ${days === null ? "Немає даних" : days === 0 ? "Був сьогодні" : `Був ${days} дн. тому`}
          </p>

          ${isAhead ? `
            <div style="margin-top:10px; padding:8px 12px; border-radius:10px;
                        background:rgba(251,191,36,.1); border:1px solid rgba(251,191,36,.3);
                        color:var(--ink-amber); font-size:12px; font-weight:700;">
              🔓 Усі модулі відкриті — звичайний порядок вимкнено
            </div>
          ` : ""}

          <div class="tc-stat-grid">
            <div class="tc-stat">
              <div class="tc-stat__l">Ядро: ${escapeHtml(course?.title || "курс")}</div>
              <div class="tc-stat__v">${p.done}/${p.total}</div>
            </div>
            <div class="tc-stat">
              <div class="tc-stat__l">Усього виконано</div>
              <div class="tc-stat__v">${completedCount(student)}</div>
            </div>
            <div class="tc-stat">
              <div class="tc-stat__l">XP</div>
              <div class="tc-stat__v">${xpOf(student)}</div>
            </div>
            <div class="tc-stat" ${debts.length ? 'style="border-color:rgba(248,113,113,.4)"' : ""}>
              <div class="tc-stat__l">Борги</div>
              <div class="tc-stat__v">${debts.length}</div>
            </div>
          </div>

          ${(() => {
            const flags = alertsOf(student.id);
            if (!flags.length) return "";

            return `
              <div style="margin-top:16px; padding:13px 15px; border-radius:12px;
                          background:rgba(248,113,113,.08); border:1px solid rgba(248,113,113,.32);">
                <div style="font-weight:800; font-size:13px; color:var(--ink-red); margin-bottom:6px;">
                  ⚠️ Прогрес виглядає дивно
                </div>
                ${flags.slice(0, 3).map((f) => `
                  <div style="font-size:12px; color:var(--text-dim); margin-bottom:5px; line-height:1.45;">
                    ${escapeHtml(f.reason)}
                    ${f.details ? `<span style="opacity:.75;">
                        (${escapeHtml(JSON.stringify(f.details).replace(/[{}"]/g, "").replace(/,/g, ", "))})
                      </span>` : ""}
                  </div>
                `).join("")}
                <div style="font-size:11px; color:var(--text-dim); margin-top:8px; line-height:1.45;">
                  Портал рахує прогрес у браузері, тому його можна змінити ззовні.
                  Це лише сигнал — рішення за тобою.
                </div>
                <button class="teacher-btn teacher-btn--ghost teacher-btn--small"
                        id="tcDismissAlerts" style="margin-top:10px; width:100%;">
                  Зрозуміло, прибрати позначку
                </button>
              </div>
            `;
          })()}

          <h4 style="margin:18px 0 8px; font-size:14px;">📌 Де застряг</h4>
          ${debtsHtml}

          <div style="display:flex; flex-direction:column; gap:8px; margin-top:22px;">
            <button class="teacher-btn teacher-btn--primary" id="tcStudentAssign">
              <i class="ri-add-line"></i> Видати завдання
            </button>
            <button class="teacher-btn teacher-btn--ghost" id="tcStudentAhead"
                    ${isAhead ? 'style="color:var(--ink-amber); border-color:rgba(251,191,36,.4);"' : ""}>
              <i class="${isAhead ? "ri-lock-line" : "ri-lock-unlock-line"}"></i>
              ${isAhead ? "Повернути звичайний порядок" : "Дозволити йти вперед"}
            </button>
            <button class="teacher-btn teacher-btn--ghost" id="tcStudentRemove"
                    style="color:var(--ink-red);">
              <i class="ri-user-unfollow-line"></i> Видалити з класу
            </button>
          </div>
        </aside>
      `;
    }

    // =====================================================
    // РЕНДЕР
    // =====================================================

    function render() {
      const host = $("teacherInnerView");
      if (!host) return;

      if (loading) {
        host.innerHTML = `<div class="tc-block" style="text-align:center; padding:40px;">Завантаження…</div>`;
        return;
      }

      host.innerHTML =
        (activeCode ? renderClassView() : renderClassList()) +
        renderDrawer() +
        renderModal();

      bind();
    }

    function renderLoading() {
      return `<div class="tc-block" style="text-align:center; padding:40px;">Завантаження…</div>`;
    }

    // =====================================================
    // ПОДІЇ
    // =====================================================

    function bind() {
      const host = $("teacherInnerView");
      if (!host) return;

      // --- список ---
      host.querySelectorAll("[data-open-class]").forEach((el) => {
        el.onclick = () => openClassByCode(el.getAttribute("data-open-class"));
      });

      const searchInput = $("tcSearch");
      if (searchInput) {
        searchInput.oninput = () => {
          search = searchInput.value;
          const pos = searchInput.selectionStart;
          render();
          const again = $("tcSearch");
          if (again) { again.focus(); again.setSelectionRange(pos, pos); }
        };
      }

      const btnCreate = $("tcCreateClass");
      if (btnCreate) btnCreate.onclick = createClass;

      const btnFocusMulti = $("tcFocusMulti");
      if (btnFocusMulti) btnFocusMulti.onclick = focusForManyClasses;

      // --- клас ---
      const back = $("tcBackToList");
      if (back) back.onclick = () => { activeCode = null; openStudentId = null; render(); };

      const applyFocus = $("tcApplyFocus");
      if (applyFocus) {
        applyFocus.onclick = async () => {
          const value = $("tcFocusSelect")?.value || "";
          await applyFocusTo([activeCode], value || null);
        };
      }

      const dropFocus = $("tcDropFocus");
      if (dropFocus) dropFocus.onclick = () => applyFocusTo([activeCode], null);

      const openOrder = $("tcOpenOrder");
      if (openOrder) openOrder.onclick = () => { modal = { type: "order" }; render(); };

      const refresh = $("tcRefresh");
      if (refresh) refresh.onclick = () => loadStudents(activeCode).then(render);

      const give = $("tcGiveTask");
      if (give && typeof onOpenAssignmentsForClass === "function") {
        give.onclick = () => onOpenAssignmentsForClass(activeCode);
      }

      const settings = $("tcClassSettings");
      if (settings) settings.onclick = openSettings;

      host.querySelectorAll("[data-open-student]").forEach((row) => {
        row.onclick = () => {
          openStudentId = row.getAttribute("data-open-student");
          render();
        };
      });

      // --- банер ---
      document.querySelectorAll("[data-drop-focus]").forEach((btn) => {
        btn.onclick = (e) => {
          e.stopPropagation();
          applyFocusTo([btn.getAttribute("data-drop-focus")], null);
        };
      });

      // --- панель учня ---
      const closeDrawer = () => { openStudentId = null; render(); };
      const dClose = $("tcDrawerClose");
      const dBack = $("tcDrawerBack");
      if (dClose) dClose.onclick = closeDrawer;
      if (dBack) dBack.onclick = closeDrawer;

      const assign = $("tcStudentAssign");
      if (assign && typeof onOpenAssignmentsForStudent === "function") {
        assign.onclick = () => onOpenAssignmentsForStudent({
          classCode: activeCode,
          studentId: openStudentId
        });
      }

      const ahead = $("tcStudentAhead");
      if (ahead) ahead.onclick = allowStudentAhead;

      const remove = $("tcStudentRemove");
      if (remove) remove.onclick = removeStudent;

      const dismiss = $("tcDismissAlerts");
      if (dismiss) {
        dismiss.onclick = async () => {
          const flags = alertsOf(openStudentId);
          try {
            await Promise.all(flags.map((f) => store.markAlertSeen(f.id)));
            flags.forEach((f) => { f.seen = true; });
            toast("Позначку прибрано");
            render();
          } catch (e) {
            console.error(e);
            toast("❌ Не вдалося прибрати позначку");
          }
        };
      }

      bindModal();
    }

    // =====================================================
    // ПОДІЇ ДІАЛОГІВ
    // =====================================================

    function closeModal() { modal = null; render(); }

    function bindModal() {
      if (!modal) return;

      const close = $("tcModalClose");
      const cancel = $("tcModalCancel");
      const back = $("tcModalBack");

      if (close) close.onclick = closeModal;
      if (cancel) cancel.onclick = closeModal;
      if (back) back.onclick = (e) => { if (e.target === back) closeModal(); };

      // --- створення класу ---
      const createSubmit = $("tcCreateSubmit");
      if (createSubmit) {
        createSubmit.onclick = async () => {
          const name = $("tcNewName")?.value.trim();
          const school = $("tcNewSchool")?.value.trim();

          if (!name) return toast("⚠️ Введи назву класу");

          try {
            const cls = await store.createClassRecord({ name, schoolName: school }, classes);
            classes.push(cls);
            modal = null;
            toast(`✅ Клас створено. Код: ${cls.code}`);
            render();
          } catch (e) {
            console.error(e);
            toast("❌ Не вдалося створити клас");
          }
        };
      }

      // --- налаштування класу ---
      const setSubmit = $("tcSettingsSubmit");
      if (setSubmit) {
        setSubmit.onclick = async () => {
          const cls = classes.find((c) => c.code === modal.code);
          if (!cls) return;

          const patch = {
            name: $("tcSetName")?.value.trim() || cls.name,
            school_name: $("tcSetSchool")?.value.trim() || null,
            show_class_in_global: !!$("tcSetShowClass")?.checked,
            show_school_in_global: !!$("tcSetShowSchoolGlobal")?.checked,
            show_school_in_class: !!$("tcSetShowSchoolClass")?.checked
          };

          try {
            const level = $("tcSetLevel")?.value || 1;
            await store.updateClassRecord(cls.code, patch);
            cls.core_override = await store.setStartLevel(cls.code, level);
            Object.assign(cls, patch, { school_name: patch.school_name || "" });
            modal = null;
            toast("✅ Збережено");
            render();
          } catch (e) {
            console.error(e);
            toast("❌ Не вдалося зберегти");
          }
        };
      }

      const openCore = $("tcOpenCore");
      if (openCore) {
        openCore.onclick = () => {
          modal = { type: "core", code: modal.code, moduleId: null, selected: null };
          render();
        };
      }

      const del = $("tcDeleteClass");
      if (del) {
        del.onclick = async () => {
          const cls = classes.find((c) => c.code === modal.code);
          if (!cls) return;

          if (!confirm(`Видалити клас «${cls.name}»?\n\nУчні залишаться в системі, але втратять привʼязку до класу. Дію не можна скасувати.`)) return;

          try {
            await store.deleteClassRecord(cls.code);
            classes = classes.filter((c) => c.code !== cls.code);
            activeCode = null;
            modal = null;
            toast("Клас видалено");
            render();
          } catch (e) {
            console.error(e);
            toast("❌ Не вдалося видалити клас");
          }
        };
      }

      // --- вибір ядра ---
      const coreModule = $("tcCoreModule");
      if (coreModule) {
        coreModule.onchange = () => {
          modal.moduleId = coreModule.value;
          modal.selected = null;   // перечитати для нового модуля
          render();
        };
      }

      document.querySelectorAll("[data-core-task]").forEach((box) => {
        box.onchange = () => {
          const cls = classes.find((c) => c.code === modal.code);
          const moduleId = modal.moduleId || allModules()[0]?.id;
          const current = modal.selected || coreIdsFor(moduleId, cls);
          const id = box.getAttribute("data-core-task");

          modal.moduleId = moduleId;
          modal.selected = box.checked
            ? [...new Set([...current, id])]
            : current.filter((x) => x !== id);

          render();
        };
      });

      const coreSubmit = $("tcCoreSubmit");
      if (coreSubmit) {
        coreSubmit.onclick = async () => {
          const cls = classes.find((c) => c.code === modal.code);
          const moduleId = modal.moduleId || allModules()[0]?.id;
          const selected = modal.selected || coreIdsFor(moduleId, cls);

          if (!selected.length) return toast("⚠️ Обери хоча б одну задачу");

          try {
            const map = await store.setCoreOverride(cls.code, moduleId, selected);
            cls.core_override = map;
            modal = { type: "settings", code: cls.code };
            toast("✅ Ядро модуля оновлено");
            render();
          } catch (e) {
            console.error(e);
            toast("❌ Не вдалося зберегти ядро");
          }
        };
      }

      const coreReset = $("tcCoreReset");
      if (coreReset) {
        coreReset.onclick = async () => {
          const cls = classes.find((c) => c.code === modal.code);
          const moduleId = modal.moduleId || allModules()[0]?.id;

          try {
            const map = await store.setCoreOverride(cls.code, moduleId, null);
            cls.core_override = map;
            modal.selected = null;
            toast("Повернуто авторське ядро");
            render();
          } catch (e) {
            console.error(e);
            toast("❌ Не вдалося скинути");
          }
        };
      }

      // --- порядок модулів ---
      const orderOpen = $("tcOrderOpen");
      if (orderOpen) {
        orderOpen.onclick = async () => { modal = null; await setClassAhead(true); };
      }

      const orderLock = $("tcOrderLock");
      if (orderLock) {
        orderLock.onclick = async () => { modal = null; await setClassAhead(false); };
      }

      // --- фокус для кількох класів ---
      document.querySelectorAll("[data-focus-class]").forEach((box) => {
        box.onchange = () => {
          const code = box.getAttribute("data-focus-class");
          const codes = new Set(modal.codes || []);
          if (box.checked) codes.add(code); else codes.delete(code);
          modal.codes = [...codes];
        };
      });

      const focusSelect = $("tcFocusModalSelect");
      if (focusSelect) focusSelect.onchange = () => { modal.moduleId = focusSelect.value; };

      const focusSubmit = $("tcFocusSubmit");
      if (focusSubmit) {
        focusSubmit.onclick = async () => {
          const codes = modal.codes || [];
          if (!codes.length) return toast("⚠️ Обери хоча б один клас");

          const moduleId = modal.moduleId || null;
          modal = null;
          await applyFocusTo(codes, moduleId);
        };
      }
    }

    // =====================================================
    // ДІЇ
    // =====================================================

    async function applyFocusTo(codes, moduleId) {
      try {
        await store.setFocusModule(codes, moduleId);
        classes = classes.map((c) =>
          codes.includes(c.code) ? { ...c, focus_module: moduleId } : c
        );

        const mod = moduleId ? findModule(moduleId) : null;
        toast(mod ? `🎯 Фокус: ${mod.title}` : "Фокус знято");

        renderShellBanner();
        render();
      } catch (e) {
        console.error(e);
        toast("❌ Не вдалося змінити фокус");
      }
    }

    function createClass() {
      modal = { type: "create", name: "", school: state.user?.teacherSchoolName || "" };
      render();
    }

    function openSettings() {
      if (!activeCode) return;
      modal = { type: "settings", code: activeCode };
      render();
    }

    function focusForManyClasses() {
      modal = {
        type: "focus",
        moduleId: "",
        codes: classes.filter(c => c.focus_module).map(c => c.code)
      };
      render();
    }

    /**
     * Відкриває або закриває всі модулі одразу всьому класу.
     * Прогрес учнів не змінюється — тільки примусові дозволи.
     */
    async function setClassAhead(open) {
      if (!activeStudents.length) return;

      const question = open
        ? `Відкрити всі модулі всім ${activeStudents.length} учням класу?\n\nВони зможуть заходити в будь-який модуль, не чекаючи проходження попередніх.`
        : `Повернути звичайний порядок усьому класу?\n\nМодулі знову відкриватимуться після закриття ядра попереднього. Виконані завдання збережуться.`;

      if (!confirm(question)) return;

      const mods = allModules();
      let done = 0;
      let failed = 0;

      toast("⏳ Оновлюю доступи…");

      for (const student of activeStudents) {
        try {
          const progress = student.progress || {};
          progress.user = progress.user || {};

          if (open) {
            progress.user.moduleAccess = {};
            mods.forEach((m) => {
              progress.user.moduleAccess[m.courseId] = progress.user.moduleAccess[m.courseId] || {};
              progress.user.moduleAccess[m.courseId][m.id] = "unlocked";
            });
          } else {
            progress.user.moduleAccess = {};
          }

          await store.saveStudentProgress(student.id, progress);
          student.progress = progress;
          done++;
        } catch (e) {
          console.error(`Не вдалося оновити ${student.full_name}:`, e);
          failed++;
        }
      }

      toast(
        failed
          ? `⚠️ Оновлено ${done}, не вдалося ${failed}`
          : open
            ? `🔓 Усі модулі відкрито (${done} учнів)`
            : `🔒 Порядок повернуто (${done} учнів)`
      );

      render();
    }

    /**
     * Чи відкриті учневі всі модулі наперед.
     * Вважаємо, що так, якщо є хоч один примусово розблокований модуль.
     */
    function isStudentAhead(student) {
      const access = progressOf(student).moduleAccess || {};
      return Object.values(access).some((course) =>
        Object.values(course || {}).some((v) => v === "unlocked")
      );
    }

    /**
     * Перемикає режим: «усі модулі відкриті» ↔ «звичайний порядок».
     * Прогрес учня при цьому не змінюється — знімаються лише
     * примусові дозволи, і повертається звичайна логіка ядра.
     */
    async function allowStudentAhead() {
      const student = activeStudents.find((s) => s.id === openStudentId);
      if (!student) return;

      const ahead = isStudentAhead(student);
      const name = student.full_name || "учня";

      const question = ahead
        ? `Повернути ${name} звичайний порядок?\n\nМодулі знову відкриватимуться лише після того, як буде закрите ядро попереднього. Виконані завдання збережуться.`
        : `Відкрити ${name} всі модулі, не чекаючи проходження попередніх?\n\nЦе можна буде скасувати цією ж кнопкою.`;

      if (!confirm(question)) return;

      try {
        const progress = student.progress || {};
        progress.user = progress.user || {};

        if (ahead) {
          // повертаємо звичайний режим — прибираємо примусові дозволи
          progress.user.moduleAccess = {};
        } else {
          progress.user.moduleAccess = progress.user.moduleAccess || {};
          allModules().forEach((m) => {
            progress.user.moduleAccess[m.courseId] = progress.user.moduleAccess[m.courseId] || {};
            progress.user.moduleAccess[m.courseId][m.id] = "unlocked";
          });
        }

        await store.saveStudentProgress(student.id, progress);
        student.progress = progress;

        toast(ahead ? "🔒 Повернуто звичайний порядок" : "🔓 Учень може йти вперед");
        render();
      } catch (e) {
        console.error(e);
        toast("❌ Не вдалося змінити доступ");
      }
    }

    async function removeStudent() {
      const student = activeStudents.find((s) => s.id === openStudentId);
      if (!student) return;

      if (!confirm(`Видалити ${student.full_name} з класу? Прогрес учня збережеться.`)) return;

      try {
        await store.removeStudentFromClass(student.id);
        activeStudents = activeStudents.filter((s) => s.id !== student.id);
        allStudents = allStudents.filter((s) => s.id !== student.id);
        openStudentId = null;
        toast("Учня видалено з класу");
        render();
      } catch (e) {
        console.error(e);
        toast("❌ Не вдалося видалити");
      }
    }

    // =====================================================
    // ЗАВАНТАЖЕННЯ
    // =====================================================

    async function loadStudents(classCode) {
      if (!classCode) return;
      try {
        const [list, flags] = await Promise.all([
          store.fetchStudents(classCode),
          store.fetchProgressAlerts(classCode)
        ]);

        activeStudents = list;
        alerts = flags || [];
      } catch (e) {
        console.error(e);
        toast("❌ Не вдалося завантажити учнів");
        activeStudents = [];
        alerts = [];
      }
    }

    /** Непереглянуті помітки конкретного учня */
    function alertsOf(studentId) {
      return alerts.filter((a) => a.student_id === studentId && !a.seen);
    }

    async function openClassByCode(classCode) {
      activeCode = classCode;
      openStudentId = null;
      loading = true;
      render();

      await loadStudents(classCode);
      loading = false;
      render();
    }

    async function openStudentById(studentId, classCode) {
      if (classCode && classCode !== activeCode) {
        await openClassByCode(classCode);
      }
      openStudentId = studentId;
      render();
    }

    /** Оновлює банер фокусів у шапці кабінету */
    let bannerHook = null;
    function onBanner(fn) { bannerHook = fn; }
    function renderShellBanner() {
      if (typeof bannerHook === "function") bannerHook(renderFocusBanner());
    }

    async function mount() {
      ensureStyles();
      loading = true;
      render();

      try {
        classes = await store.fetchTeacherClasses();
        const codes = classes.map((c) => c.code);
        allStudents = codes.length ? await store.fetchStudentsForClasses(codes) : [];
      } catch (e) {
        console.error(e);
        toast("❌ Не вдалося завантажити класи");
        classes = [];
        allStudents = [];
      }

      loading = false;

      if (activeCode) await loadStudents(activeCode);

      renderShellBanner();
      render();
    }

    return {
      mount,
      render,
      renderLoading,
      renderFocusBanner,
      onBanner,
      openClassByCode,
      openStudentById
    };
  }

  return { create };
})();
