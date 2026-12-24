window.App = window.App || {};

window.App.uiHome = (function () {
  "use strict";

  function create(deps) {
    const {
      $, DB, escapeHtml, courseProgress, openCourseWithLevel,
      setActiveView, viewHome, renderSidebarHome, state, supa, goto,
      listActiveDebts, getAccuracy, progressApi
    } = deps;

let currentHomeTab = "courses";
let pendingAssignmentsCount = 0;
let activeManualAssignmentId = null;
let manualAssignmentEditor = null;
let manualResolveInput = null;   // чекає на Enter у терміналі завдання
let manualPendingInput = null;   // відлуння введеного значення
let manualStopRequested = false; // натиснуто «Зупинити»

async function fetchStudentAssignments() {
  if (!supa || !state?.user || state.user.role !== "student") return [];

  const { data: { user }, error: authError } = await supa.auth.getUser();
  if (authError || !user?.id) return [];

  const classCode = String(state.user.class_code || "").trim();
  if (!classCode) return [];

  const safeClassCode = classCode.replaceAll('"', '\\"');

  const { data, error } = await supa
    .from("assignments")
    .select("*")
    .or(`and(target_type.eq.class,class_code.eq."${safeClassCode}"),and(target_type.eq.student,student_id.eq."${user.id}")`)
    .order("created_at", { ascending: false });

  if (error) throw error;

  return (data || []).filter((item) => {
    const hidden = Array.isArray(item.hidden_for_students) ? item.hidden_for_students : [];
    return !hidden.includes(String(user.id));
  });
}

    async function fetchStudentSubmissions() {
      if (!supa || !state?.user || state.user.role !== "student") return [];
      const { data: { user }, error: authError } = await supa.auth.getUser();
      if (authError || !user?.id) return [];

      const { data, error } = await supa
        .from("assignment_submissions")
        .select("*")
        .eq("student_id", user.id)
        .order("submitted_at", { ascending: false });

      if (error) throw error;
      return data || [];
    }

    /**
     * Завантажує файл у сховище submissions.
     * Шлях: {id учня}/{id завдання}/{ім'я файлу}
     */
    async function uploadSubmissionFile(assignmentId, file, userId) {
      if (!file) return null;

      const MAX = 10 * 1024 * 1024;
      if (file.size > MAX) {
        throw new Error("Файл завеликий — максимум 10 МБ");
      }

      // Лишаємо літери будь-якої мови, цифри, крапку, дефіс і підкреслення.
      // Раніше кирилиця перетворювалась на "_" і назва ставала нечитабельною.
      const original = String(file.name || "file");
      const dot = original.lastIndexOf(".");
      const base = dot > 0 ? original.slice(0, dot) : original;
      const ext = dot > 0 ? original.slice(dot + 1).replace(/[^A-Za-z0-9]/g, "") : "";

      const safeBase = base
        .replace(/[^\p{L}\p{N}._-]+/gu, "_")
        .replace(/_{2,}/g, "_")
        .replace(/^_+|_+$/g, "")
        .slice(0, 60) || "file";

      const safeName = ext ? `${safeBase}.${ext}` : safeBase;
      const path = `${userId}/${assignmentId}/${Date.now()}_${safeName}`;

      const { error } = await supa.storage
        .from("submissions")
        .upload(path, file, { upsert: true, contentType: file.type || undefined });

      if (error) throw error;

      return { path, name: file.name, size: file.size, type: file.type };
    }

    /** Тимчасове посилання на файл (сховище приватне) */
    async function getSubmissionFileUrl(path) {
      if (!supa || !path) return null;

      const { data, error } = await supa.storage
        .from("submissions")
        .createSignedUrl(path, 60 * 60);   // 1 година

      if (error) {
        console.error("Signed URL error:", error);
        return null;
      }

      return data?.signedUrl || null;
    }

    async function submitStudentAssignment({ assignmentId, submissionText, file }) {
      if (!supa || !state?.user || state.user.role !== "student") throw new Error("Здавати завдання може лише учень");
      const { data: { user }, error: authError } = await supa.auth.getUser();
      if (authError || !user?.id) throw new Error("Користувача не знайдено");

      const text = String(submissionText || "").trim();

      let uploaded = null;
      if (file) {
        uploaded = await uploadSubmissionFile(assignmentId, file, user.id);
      }

      if (!text && !uploaded) throw new Error("Спочатку введи відповідь або додай файл");

      const payload = {
        assignment_id: assignmentId,
        student_id: user.id,
        submission_text: text || (uploaded ? `Прикріплено файл: ${uploaded.name}` : ""),
        file_url: uploaded ? uploaded.path : undefined,
        file_name: uploaded ? uploaded.name : undefined,
        status: "submitted",
        submitted_at: new Date().toISOString(),
        updated_at: new Date().toISOString()
      };

      // не затираємо раніше завантажений файл, якщо новий не обрано
      if (!uploaded) {
        delete payload.file_url;
        delete payload.file_name;
      }

      const { data, error } = await supa
        .from("assignment_submissions")
        .upsert(payload, { onConflict: "assignment_id,student_id" })
        .select("*")
        .single();

      if (error) throw error;
      return data;
    }

/**
 * @param {string} code
 * @param {Function|string} inputSource — функція запиту вводу (інтерактивно)
 *        або текст із заготовленими значеннями (сумісність)
 * @param {Function} onOutput — викликається на кожен шматок виводу
 */
/**
 * Маркер завершення програми — такий самий, як в уроці.
 * Щоб термінал скрізь у порталі поводився однаково.
 */
function appendFinishMarker(terminalEl, { ok, seconds, error }) {
  if (!terminalEl) return;

  const time = seconds != null ? ` за ${seconds.toFixed(2)} с` : "";
  const text = ok
    ? `>>> Програма завершилась${time}`
    : `>>> Завершено з помилкою`;

  const mark = document.createElement("span");
  mark.className = "term-finish";
  mark.textContent = `\n${text}\n`;
  mark.style.color = ok ? "var(--success)" : "var(--danger)";
  mark.style.fontWeight = "800";

  // поле вводу має лишатись останнім елементом
  const input = terminalEl.querySelector("input");
  if (input) terminalEl.insertBefore(mark, input);
  else terminalEl.appendChild(mark);
  terminalEl.scrollTop = terminalEl.scrollHeight;
}

async function runManualStudentCode(code, inputSource = "", onOutput = null) {
  let output = "";

  const isInteractive = typeof inputSource === "function";
  const inputQueue = isInteractive
    ? []
    : String(inputSource || "").replace(/\r/g, "").split("\n");

  function outf(text) {
    const chunk = String(text || "");
    output += chunk;
    if (onOutput) onOutput(chunk);
  }

  function builtinRead(x) {
    if (
      typeof Sk === "undefined" ||
      !Sk.builtinFiles ||
      !Sk.builtinFiles["files"] ||
      Sk.builtinFiles["files"][x] === undefined
    ) {
      throw new Error(`Файл не знайдено: ${x}`);
    }
    return Sk.builtinFiles["files"][x];
  }

  function inputfun(promptText) {
    // Інтерактивно: програма зупиняється і чекає на учня
    if (isInteractive) {
      return inputSource(promptText);
    }

    if (promptText) {
      const p = String(promptText);
      output += p;
      if (onOutput) onOutput(p);
    }

    const value = inputQueue.length ? inputQueue.shift() : "";
    output += `${value}\n`;
    if (onOutput) onOutput(`${value}\n`);

    return Promise.resolve(value);
  }

  try {
    Sk.configure({
      output: outf,
      read: builtinRead,
      inputfun,
      inputfunTakesPrompt: true,
      python3: true,
      __future__: Sk.python3,

      // Без цього нескінченний цикл вішає вкладку намертво,
      // і на уроці дитина може лише закрити браузер.
      execLimit: 50000,

      // Кількість кроків теж обмежуємо — захист від глибокої рекурсії
      yieldLimit: 10000
    });

    await Sk.misceval.asyncToPromise(() =>
      Sk.importMainWithBody("<stdin>", false, code, true)
    );

    return {
      ok: true,
      output: output || ">>> Програма завершилась без виводу."
    };
  } catch (err) {
    const raw = String(err?.toString?.() || err || "Помилка виконання");

    // Перекладаємо найчастішу причину зрозумілою мовою
    if (/execution.*timed?\s*out|timeout|too long/i.test(raw)) {
      return {
        ok: false,
        output:
          (output ? output + "\n\n" : "") +
          "⏱️ Програма виконувалась надто довго і була зупинена.\n\n" +
          "Найчастіша причина — цикл, який ніколи не закінчується.\n" +
          "Перевір, чи змінюється всередині циклу те, від чого залежить умова."
      };
    }

    return { ok: false, output: raw };
  }
}

    function formatAssignmentDate(value) {
      if (!value) return "Без дедлайну";
      const d = new Date(value);
      if (Number.isNaN(d.getTime())) return "Без дедлайну";
      const options = { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" };
      return d.toLocaleDateString("uk-UA", options).replace(",", "");
    }

    function updateHeaderStats() {
      if (!state?.user || state.user.role !== "student") return;
      // xp зберігається як { total, <курс>: … } — у шапці показуємо загальну суму
      const rawXp = state.user.xp;
      const xp = Number((rawXp && typeof rawXp === "object") ? rawXp.total : rawXp) || 0;
      const streak = state.user.streak || 0;
      let rank = "Beginner";
      if (xp >= 1000) rank = "Middle";
      if (xp >= 5000) rank = "Senior";
      if (xp >= 10000) rank = "Expert";

      const elStreak = document.getElementById("uiStreak");
      const elTotalXP = document.getElementById("uiTotalXP");
      const elRank = document.getElementById("uiRank");

      if (elStreak) elStreak.innerText = streak;
      if (elTotalXP) elTotalXP.innerText = xp;
      if (elRank) elRank.innerText = rank;

      const elNotifBadge = document.getElementById("uiNotificationBadge");
      const elNotifBell = document.getElementById("uiNotificationBell");
      
      if (elNotifBadge && elNotifBell) {
        if (pendingAssignmentsCount > 0) {
          elNotifBadge.style.display = "block";
          elNotifBadge.style.animation = "pulseDanger 2s infinite";
          elNotifBell.querySelector('i').className = "ri-notification-3-fill";
          elNotifBell.querySelector('i').style.color = "var(--danger)";
          elNotifBell.style.borderColor = "rgba(244, 63, 94, 0.4)";
          elNotifBell.style.background = "rgba(244, 63, 94, 0.1)";
        } else {
          elNotifBadge.style.display = "none";
          elNotifBadge.style.animation = "none";
          elNotifBell.querySelector('i').className = "ri-notification-3-line";
          elNotifBell.querySelector('i').style.color = "var(--text)";
          elNotifBell.style.borderColor = "var(--line-10)";
          elNotifBell.style.background = "var(--fill-05)";
        }
      }
    }

    function populateNotificationsMenu(todoList) {
      const listContainer = document.getElementById("uiNotificationList");
      const countBadge = document.getElementById("uiNotifCount");
      if (!listContainer || !countBadge) return;
      countBadge.innerText = `${todoList.length} нових`;

      if (todoList.length === 0) {
        listContainer.innerHTML = `<div style="padding: 30px 20px; text-align: center; color: var(--text-dim);"><i class="ri-checkbox-circle-fill" style="font-size: 32px; color: var(--success); opacity: 0.5; margin-bottom: 8px; display: block;"></i><div style="font-size: 13px; font-weight: 600;">Усе виконано!</div><div style="font-size: 11px; margin-top: 4px;">Немає нових завдань.</div></div>`;
        return;
      }

      listContainer.innerHTML = todoList.map(({item, sub}) => {
        const isReturned = sub && sub.status === "returned";
const autoStr = String(item.starter_code_snapshot || "").trim();
const isAuto =
  autoStr.startsWith("auto|") ||
  autoStr.startsWith("auto_module|");
        const title = isReturned ? "⚠️ Доопрацювати" : (isAuto ? "🤖 Інтерактивна задача" : "🆕 Нове завдання");
        const color = isReturned ? "var(--danger)" : (isAuto ? "var(--success)" : "var(--primary)");

        return `
          <div class="notif-item" onclick="document.querySelector('[data-home-tab=assignments]').click(); document.getElementById('uiNotificationDropdown').style.display = 'none';" style="padding: 14px 16px; border-bottom: 1px solid var(--line-05); cursor: pointer; transition: background 0.2s; position: relative;">
            <div style="font-size: 10px; text-transform: uppercase; color: ${color}; font-weight: 800; margin-bottom: 6px; letter-spacing: 0.05em;">${title}</div>
            <div style="font-size: 14px; color: var(--text); font-weight: 700; margin-bottom: 6px; line-height: 1.3;">${escapeHtml(item.title_snapshot || "Без назви")}</div>
            <div style="font-size: 11px; color: var(--text-dim); display: flex; align-items: center; gap: 4px;"><i class="ri-calendar-event-line"></i> Дедлайн: ${escapeHtml(formatAssignmentDate(item.due_at))}</div>
            <style>.notif-item:hover { background: var(--hover-03); }</style>
          </div>
        `;
      }).join("");
    }

    function bindNotificationBell() {
      const bell = document.getElementById("uiNotificationBell");
      const drop = document.getElementById("uiNotificationDropdown");
      if (bell && drop && !bell.dataset.bound) {
        bell.dataset.bound = "true";
        bell.addEventListener("click", (e) => { e.stopPropagation(); drop.style.display = drop.style.display === "none" ? "block" : "none"; });
        document.addEventListener("click", (e) => { if (!bell.contains(e.target) && !drop.contains(e.target)) drop.style.display = "none"; });
      }
    }

    function renderTabsUI() {
      const mount = $("studentTabsMount");
      if (!mount) return;
      mount.innerHTML = `
        <style>@keyframes pulseDanger { 0% { box-shadow: 0 0 0 0 rgba(244, 63, 94, 0.7); } 70% { box-shadow: 0 0 0 6px rgba(244, 63, 94, 0); } 100% { box-shadow: 0 0 0 0 rgba(244, 63, 94, 0); } }</style>
        <div style="display: flex; justify-content: center; margin-bottom: 40px; margin-top: 10px;">
          <div style="display: flex; gap: 8px; background: var(--shade-30); padding: 6px; border-radius: 16px; border: 1px solid var(--line-05);">
            <button class="teacher-btn ${currentHomeTab === 'courses' ? 'teacher-btn--primary' : 'teacher-btn--ghost'}" data-home-tab="courses" style="margin: 0; border-radius: 12px; padding: 10px 24px; font-size: 15px; border: none; background: ${currentHomeTab === 'courses' ? 'var(--primary)' : 'transparent'};"><i class="ri-book-open-fill"></i> Навчальні курси</button>
            <button class="teacher-btn ${currentHomeTab === 'assignments' ? 'teacher-btn--primary' : 'teacher-btn--ghost'}" data-home-tab="assignments" style="margin: 0; border-radius: 12px; padding: 10px 24px; font-size: 15px; position: relative; border: none; background: ${currentHomeTab === 'assignments' ? 'var(--accent)' : 'transparent'}; color: ${currentHomeTab === 'assignments' ? '#fff' : 'var(--text-dim)'};">
              <i class="ri-file-edit-fill"></i> Мої завдання
              ${pendingAssignmentsCount > 0 ? `<span style="position: absolute; top: -6px; right: -6px; background: var(--danger); color: #fff; font-size: 11px; font-weight: 800; width: 22px; height: 22px; display: flex; align-items: center; justify-content: center; border-radius: 50%; animation: pulseDanger 2s infinite; border: 2px solid var(--bg);">${pendingAssignmentsCount}</span>` : ''}
            </button>
          </div>
        </div>
      `;
      mount.querySelectorAll("[data-home-tab]").forEach(btn => { btn.onclick = () => { currentHomeTab = btn.getAttribute("data-home-tab"); renderTabsUI(); updateContentVisibility(); }});
    }

    function updateContentVisibility() {
      const courses = $("coursesList");
      const assignments = $("studentAssignmentsHome");
      const debts = $("studentDebtsHome");
      if (courses) courses.style.display = currentHomeTab === 'courses' ? 'grid' : 'none';
      if (assignments) assignments.style.display = currentHomeTab === 'assignments' ? 'block' : 'none';
      if (debts) debts.style.display = currentHomeTab === 'courses' ? 'block' : 'none';
    }

    function renderCoursesGrid() {
      const grid = $("coursesList");
      if (!grid) return;
      grid.innerHTML = `
        <style>
          .course-premium-card { background: var(--card-40); border: 1px solid var(--line-05); border-radius: 20px; padding: 24px; display: flex; flex-direction: column; cursor: pointer; transition: all 0.3s cubic-bezier(0.4, 0, 0.2, 1); position: relative; overflow: hidden; }
          .course-premium-card:hover { transform: translateY(-6px); background: var(--card-70); border-color: rgba(14, 165, 233, 0.4); box-shadow: 0 15px 35px var(--sh-25), 0 0 20px rgba(14,165,233,0.1); }
          .course-premium-card:hover .course-action-icon { transform: translateX(6px); color: var(--primary); }
          .course-icon-wrapper { width: 56px; height: 56px; border-radius: 16px; background: var(--fill-03); border: 1px solid var(--line-05); display: flex; align-items: center; justify-content: center; font-size: 28px; box-shadow: inset 0 4px 10px var(--sh-20); transition: all 0.3s; }
          .course-premium-card:hover .course-icon-wrapper { background: rgba(14, 165, 233, 0.1); border-color: rgba(14, 165, 233, 0.2); }
          .course-desc-text { margin: 0 0 24px 0; font-size: 13px; color: var(--text-dim); line-height: 1.5; flex: 1; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
        </style>
        ${DB
          .filter(c => c.status !== "draft" || state?.user?.role === "teacher")
          .map(c => {
          const p = courseProgress(c);
          const isStarted = p.done > 0;
          const isCompleted = p.total > 0 && p.done === p.total;
          let statusHtml = '';
          if (isCompleted) { statusHtml = `<span style="color: var(--success); background: rgba(34,197,94,0.1); padding: 4px 10px; border-radius: 8px; font-size: 10px; font-weight: 800; text-transform: uppercase; letter-spacing: 0.05em;"><i class="ri-check-double-line"></i> Пройдено</span>`; }
          else if (isStarted) { statusHtml = `<span style="color: var(--warn); background: rgba(251,191,36,0.1); padding: 4px 10px; border-radius: 8px; font-size: 10px; font-weight: 800; text-transform: uppercase; letter-spacing: 0.05em;"><i class="ri-play-circle-line"></i> В процесі</span>`; }
          else { statusHtml = `<span style="color: var(--text-dim); background: var(--fill-05); padding: 4px 10px; border-radius: 8px; font-size: 10px; font-weight: 800; text-transform: uppercase; letter-spacing: 0.05em;"><i class="ri-star-line"></i> Новий</span>`; }
          const isGame = c.lang === "game";
          const btnText = isGame ? (isCompleted ? "Грати ще" : isStarted ? "Грати далі" : "Почати гру") : isCompleted ? "Повторити матеріал" : (isStarted ? "Продовжити навчання" : "Почати курс");
          return `
            <div class="course-premium-card" data-open-course="${escapeHtml(c.id)}">
              <div style="position: absolute; top: 0; left: 0; width: 100%; height: 1px; background: linear-gradient(90deg, transparent, var(--fill-15), transparent);"></div>
              <div style="display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 20px;"><div class="course-icon-wrapper">${c.icon}</div><div>${statusHtml}</div></div>
              <h3 style="margin: 0 0 8px 0; font-size: 18px; color: var(--text); font-weight: 800; line-height: 1.3;">${escapeHtml(c.title)}</h3>
              <p class="course-desc-text">${escapeHtml(c.desc)}</p>
              <div style="margin-top: auto;">
                <div style="display: flex; justify-content: space-between; font-size: 12px; font-weight: 700; margin-bottom: 8px;"><span style="color: var(--text-dim);">${p.done} / ${p.total} ${isGame ? "рівнів" : "завдань"}</span><span style="color: var(--primary);">${p.pct}%</span></div>
                <div style="height: 6px; background: var(--shade-40); border-radius: 3px; overflow: hidden; margin-bottom: 16px; box-shadow: inset 0 1px 2px var(--sh-50);"><div style="height: 100%; width: ${p.pct}%; background: linear-gradient(90deg, var(--primary), var(--accent)); border-radius: 3px; box-shadow: 0 0 10px var(--primary);"></div></div>
                <div style="display: flex; justify-content: space-between; align-items: center; border-top: 1px solid var(--line-05); padding-top: 16px;"><span style="font-size: 13px; font-weight: 700; color: var(--text);">${btnText}</span><i class="ri-arrow-right-line course-action-icon" style="font-size: 18px; color: var(--text-dim); transition: all 0.3s;"></i></div>
              </div>
            </div>`;
        }).join("")}
      `;
      grid.style.display = "grid";
      grid.style.gridTemplateColumns = "repeat(auto-fill, minmax(280px, 1fr))";
      grid.style.gap = "24px";
      grid.style.maxWidth = "1000px";
      grid.style.width = "100%";
      grid.style.margin = "0 auto";
      grid.querySelectorAll("[data-open-course]").forEach(card => { card.addEventListener("click", () => { openCourseWithLevel(card.getAttribute("data-open-course")); }); });
    }

    /**
     * Приводить формат здачі до одного з: code | file | text.
     * Старі записи могли зберігати значення з пробілами або в іншому регістрі.
     */
    function normalizeSolutionFormat(raw) {
      const v = String(raw || "").trim().toLowerCase();

      if (v === "code" || v.startsWith("code")) return "code";
      if (v === "file" || v.startsWith("file")) return "file";
      if (v === "text" || v === "" ) return "text";

      // auto_module / auto_task сюди не потрапляють — вони обробляються раніше
      console.info(`[завдання] Невідомий формат здачі: "${raw}" — показую як текст`);
      return "text";
    }

    /**
     * Розбирає авто-завдання: чи це модуль, чи одна задача.
     * Підтримує і нові колонки, і старий формат starter_code.
     */
    function autoInfoOf(item) {
      if (item.auto_mode === "module") {
        return {
          mode: "module",
          courseId: item.auto_course_id,
          moduleId: item.auto_module_id,
          coreTotal: Number(item.auto_core_total || 0)
        };
      }

      if (item.auto_mode === "task") {
        return {
          mode: "task",
          courseId: item.auto_course_id,
          moduleId: item.auto_module_id,
          taskId: item.auto_task_id
        };
      }

      // старий формат: auto|course|module|task  (або |* для модуля)
      const raw = String(item.starter_code_snapshot || "");
      if (!raw.startsWith("auto|")) return null;

      const [, courseId, moduleId, taskRef] = raw.split("|");
      if (!moduleId) return null;

      if (taskRef === "*") {
        return { mode: "module", courseId, moduleId, coreTotal: Number(item.auto_core_total || 0) };
      }

      return { mode: "task", courseId, moduleId, taskId: taskRef };
    }

    /**
     * Скільки обовʼязкових задач модуля учень уже закрив.
     * Борги рахуються окремо — вони не зараховуються як виконані,
     * але показуються, щоб учитель бачив різницю.
     */
    function moduleAssignmentProgress(item) {
      const info = autoInfoOf(item);
      if (!info || info.mode !== "module") return { done: 0, total: 0, debts: 0 };

      const coreIds = progressApi.getCoreTaskIds(info.courseId, info.moduleId);
      const total = info.coreTotal || coreIds.length;

      let done = 0;
      let debts = 0;

      coreIds.forEach((taskId) => {
        const key = progressApi.uid(info.courseId, info.moduleId, taskId);
        if (progressApi.completionState(key)) done++;
        else if (progressApi.hasActiveDebt(key)) debts++;
      });

      return { done, total, debts, courseId: info.courseId, moduleId: info.moduleId };
    }

    async function renderStudentAssignmentsHome() {
      const mount = $("studentAssignmentsHome");
      if (!mount) return;
      // Якщо вікно закривають, поки програма чекає на ввід —
      // звільняємо очікування, інакше запуск зависає назавжди.
      if (manualResolveInput) {
        const r = manualResolveInput;
        manualResolveInput = null;
        manualPendingInput = null;
        try { r(""); } catch {}
      }

      if (manualAssignmentEditor) {
        try {
          manualAssignmentEditor.toTextArea();
        } catch {}
        manualAssignmentEditor = null;
      }
      if (!state?.user || state.user.role !== "student") { mount.innerHTML = ""; return; }
      mount.style.maxWidth = "800px"; mount.style.margin = "0 auto"; mount.style.width = "100%";
      mount.innerHTML = `<div class="teacher-empty" style="padding: 40px; background: var(--shade-20); border-radius: 16px;"><i class="ri-loader-4-line ri-spin"></i> Завантаження завдань...</div>`;

      try {
        const [assignments, letSubmissions] = await Promise.all([fetchStudentAssignments(), fetchStudentSubmissions()]);
        const submissions = [...letSubmissions];
        let needsRefetch = false;

        // === АВТОМАТИЧНЕ ЗАРАХУВАННЯ ===
        //
        // Бали рахує сервер (функції submit_module_assignment /
        // submit_auto_assignment). Клієнт лише повідомляє, скільки
        // обовʼязкових задач закрито — підробити оцінку неможливо.
        for (const item of assignments) {
          if (item.status === "closed") continue;
          if (item.check_mode_snapshot !== "auto") continue;

          const info = autoInfoOf(item);
          if (!info) continue;

          const sub = submissions.find((s) => s.assignment_id === item.id);

          try {
            if (info.mode === "module") {
              const p = moduleAssignmentProgress(item);

              // немає сенсу слати нулі
              if (p.done === 0) continue;

              // не шлемо повторно те саме
              const already = sub?.status === "reviewed" && sub?.points != null;
              if (already && p.done <= (sub.__coreDone ?? -1)) continue;

              const { error } = await supa.rpc("submit_module_assignment", {
                p_assignment_id: item.id,
                p_core_done: p.done,
                p_attempts: 0,
                p_summary: `Закрито ${p.done} з ${p.total} обовʼязкових задач.`
              });

              if (!error) needsRefetch = true;

            } else if (info.mode === "task") {
              const key = progressApi.uid(info.courseId, info.moduleId, info.taskId);
              const done = !!progressApi.completionState(key);
              if (!done) continue;
              if (sub?.status === "reviewed") continue;

              const { error } = await supa.rpc("submit_auto_assignment", {
                p_assignment_id: item.id,
                p_task_id: String(info.taskId),
                p_attempts: progressApi.getAttempts(key),
                p_summary: "Задачу виконано, тести пройдено."
              });

              if (!error) needsRefetch = true;
            }
          } catch (e) {
            console.error("Auto-submit error:", e);
          }
        }

        // Оновлюємо дані, якщо відбулася авто-синхронізація
        if (needsRefetch) {
          const freshSubs = await fetchStudentSubmissions();
          submissions.length = 0;
          submissions.push(...freshSubs);
        }
        
        const todoList = []; const reviewList = []; const doneList = [];
        assignments.forEach(item => {
          const sub = submissions.find(s => s.assignment_id === item.id) || null;
          if (item.status === "closed") doneList.push({ item, sub });
          else if (!sub || sub.status === "returned") todoList.push({ item, sub }); 
          else if (sub.status === "submitted" || sub.status === "review") reviewList.push({ item, sub }); 
          else if (sub.status === "reviewed") doneList.push({ item, sub }); 
        });

        todoList.sort((a, b) => new Date(a.item.due_at || '9999') - new Date(b.item.due_at || '9999'));
        pendingAssignmentsCount = todoList.length;

        populateNotificationsMenu(todoList);
        bindNotificationBell();
        renderTabsUI();
        updateHeaderStats();

        if (!assignments.length) {
          mount.innerHTML = `<div style="padding: 60px 20px; background: var(--card-30); border: 1px dashed var(--line-10); border-radius: 20px; text-align: center;"><i class="ri-cup-line" style="font-size: 56px; color: var(--text-dim); margin-bottom: 16px; display: inline-block;"></i><div style="color: var(--text); font-size: 18px; font-weight: 600;">Немає завдань</div><div style="color: var(--text-dim); font-size: 15px; margin-top: 8px;">Вчитель поки що нічого не задав. Можеш відпочивати! 🎉</div></div>`;
          return;
        }

        const renderCompactCard = ({ item, sub }, isOpen = false) => {
          const canSubmit = item.status !== "closed";
          const subStatus = sub?.status || null;
          
const starterStr = String(item.starter_code_snapshot || "").trim();

const isAutoTask = starterStr.startsWith("auto|");
const isAutoModule = starterStr.startsWith("auto_module|");
const isAutoAssignment = isAutoTask || isAutoModule;

let cId = "practice";
let mId = "";
let tIdx = "0";

if (isAutoTask) {
  const parts = starterStr.split("|");
  cId = parts[1] || "practice";
  mId = parts[2] || "";
  tIdx = parts[3] || "0";
} else if (isAutoModule) {
  const parts = starterStr.split("|");
  cId = parts[1] || "practice";
  mId = parts[2] || "";
  tIdx = "0";
}

          let statusColor = "var(--primary)"; let statusBg = "rgba(14, 165, 233, 0.1)"; let statusLabel = "Нове"; let icon = "ri-asterisk";
          const displayMaxScore = isAutoAssignment ? 12 : (item.max_score_snapshot || 12);
          const scoreBadge = sub?.status === "reviewed" && sub?.points != null
  ? `
    <div style="
      background: rgba(34,197,94,0.14);
      color: var(--success);
      padding: 6px 12px;
      border-radius: 10px;
      font-weight: 800;
      font-size: 13px;
      white-space: nowrap;
      border: 1px solid rgba(34,197,94,0.18);
    ">
      ${sub.points} / ${displayMaxScore} балів
    </div>
  `
  : "";
          if (isAutoAssignment && !subStatus) { statusColor = "var(--primary)"; statusBg = "rgba(14, 165, 233, 0.1)"; statusLabel = "Авто-задача"; icon = "ri-terminal-box-fill"; }
          if (subStatus === "submitted") { statusColor = "var(--warn)"; statusBg = "rgba(251, 191, 36, 0.1)"; statusLabel = "Очікує"; icon = "ri-time-line"; }
          if (subStatus === "review") { statusColor = "var(--warn)"; statusBg = "rgba(251, 191, 36, 0.1)"; statusLabel = "Перевіряється"; icon = "ri-eye-line"; }
          if (subStatus === "reviewed") { statusColor = "var(--success)"; statusBg = "rgba(34, 197, 94, 0.1)"; statusLabel = "Оцінено"; icon = "ri-check-double-line"; }
          if (subStatus === "returned") { statusColor = "var(--danger)"; statusBg = "rgba(244, 63, 94, 0.1)"; statusLabel = "Доопрацювати"; icon = "ri-error-warning-line"; }
          if (item.status === "closed") { statusColor = "var(--text-dim)"; statusBg = "var(--fill-05)"; statusLabel = "Закрито"; icon = "ri-lock-line"; }

          return `
            <details class="student-task-accordion" style="background: var(--card-30); border: 1px solid var(--line-05); border-radius: 16px; margin-bottom: 12px; overflow: hidden; border-left: 4px solid ${statusColor}; box-shadow: 0 4px 15px var(--sh-10); transition: background 0.2s;" ${isOpen ? "open" : ""}>
              <summary class="student-task-summary" style="padding: 16px 20px; display: flex; justify-content: space-between; align-items: center; cursor: pointer; list-style: none;">
                <div style="display: flex; flex-direction: column; gap: 8px;">
                  <div style="display: flex; align-items: center; gap: 10px;">
                    <span style="background: ${statusBg}; color: ${statusColor}; padding: 4px 10px; border-radius: 6px; font-size: 10px; font-weight: 800; text-transform: uppercase; letter-spacing: 0.05em; display: flex; align-items: center; gap: 4px;"><i class="${icon}"></i> ${statusLabel}</span>
                    <span style="font-size: 11px; color: var(--text-dim); display: flex; align-items: center; gap: 4px;"><i class="ri-pushpin-line"></i> Видано: ${escapeHtml(formatAssignmentDate(item.created_at))}</span>
                  </div>
                  <h4 style="margin: 0; font-size: 16px; color: var(--text);">${isAutoAssignment ? "🤖 " : ""}${escapeHtml(item.title_snapshot || "Без назви")}</h4>
                </div>
<div style="display: flex; align-items: center; gap: 12px; flex-wrap: wrap; justify-content: flex-end;">
  ${scoreBadge}
  <div style="font-size: 11px; color: var(--text); display: flex; align-items: center; gap: 6px; background: var(--shade-30); padding: 6px 12px; border-radius: 8px; border: 1px solid var(--line-02);">
    <i class="ri-calendar-event-line" style="color: ${item.due_at ? 'var(--primary)' : 'var(--text-dim)'};"></i>
    Дедлайн: ${escapeHtml(formatAssignmentDate(item.due_at))}
  </div>
  <div style="width: 32px; height: 32px; border-radius: 50%; background: var(--fill-05); display: flex; align-items: center; justify-content: center;">
    <i class="ri-arrow-down-s-line task-chevron" style="font-size: 20px; color: var(--text-dim); transition: transform 0.3s;"></i>
  </div>
</div>
              </summary>
              
              <div style="padding: 20px; border-top: 1px solid var(--line-05); background: var(--shade-15);">
                <div style="font-size: 14px; color: var(--text-dim); line-height: 1.6; margin-bottom: 20px; white-space: pre-wrap;">${item.description_snapshot ? escapeHtml(item.description_snapshot) : "Опис відсутній."}</div>

                ${item.note_for_student ? `<div style="background: var(--shade-20); padding: 14px; border-left: 2px solid var(--accent); border-radius: 0 10px 10px 0; font-size: 13px; color: var(--text); margin-bottom: 20px;"><b style="color: var(--accent); font-size: 11px; text-transform: uppercase; display: block; margin-bottom: 6px;">Від вчителя:</b> ${escapeHtml(item.note_for_student)}</div>` : ``}

                ${isAutoAssignment ? `
                  <div style="margin-top: 20px;">
                  ${subStatus === 'reviewed' ? `
  <div style="padding: 18px; background: rgba(16, 185, 129, 0.08); border: 1px solid rgba(16, 185, 129, 0.2); border-radius: 12px;">
    <div style="display: flex; justify-content: space-between; align-items: center; gap: 12px; flex-wrap: wrap; margin-bottom: 10px;">
      <div style="font-size: 14px; color: var(--success); font-weight: 700;">
        <i class="ri-shield-check-fill" style="font-size: 18px; vertical-align: text-bottom; margin-right: 4px;"></i>
        Автоперевірку успішно пройдено
      </div>

      ${sub?.points != null ? `
        <div style="background: rgba(34,197,94,0.14); color: var(--success); padding: 6px 12px; border-radius: 10px; font-weight: 800; font-size: 14px; border: 1px solid rgba(34,197,94,0.18);">
          Оцінка: ${sub.points} / ${displayMaxScore}
        </div>
      ` : ``}
    </div>

    <div style="font-size: 13px; color: var(--text-dim); line-height: 1.5;">
      Завдання зараховане автоматично системою. Ти можеш у будь-який час повернутися сюди і переглянути свою оцінку.
    </div>

    ${sub?.teacher_comment ? `
      <div style="margin-top: 14px; font-size: 13px; color: var(--warn); background: rgba(251,191,36,0.06); padding: 12px 14px; border-radius: 10px; border: 1px solid rgba(251,191,36,0.16);">
        <b style="display:block; margin-bottom:6px; font-size:11px; text-transform:uppercase;">Коментар</b>
        ${escapeHtml(sub.teacher_comment)}
      </div>
    ` : ``}
  </div>
` : `
                      ${(() => {
                        const info = autoInfoOf(item);

                        // ---- завдання на цілий модуль ----
                        if (info && info.mode === "module") {
                          const p = moduleAssignmentProgress(item);
                          const pct = p.total ? Math.round((p.done / p.total) * 100) : 0;
                          const left = Math.max(0, p.total - p.done);

                          return `
                            <div style="background: var(--shade-20); padding: 18px; border-radius: 12px;
                                        border-left: 2px solid var(--primary); margin-bottom: 16px;">
                              <div style="display:flex; justify-content:space-between; align-items:baseline;
                                          gap:10px; margin-bottom:10px; flex-wrap:wrap;">
                                <span style="font-size:13px; color:var(--text-dim);">
                                  Закрий обовʼязкові задачі модуля
                                </span>
                                <span style="font-size:20px; font-weight:900; color:var(--text);">
                                  ${p.done}<span style="font-size:14px; color:var(--text-dim);">/${p.total}</span>
                                </span>
                              </div>

                              <div style="height:8px; border-radius:99px; background:var(--fill-08); overflow:hidden;">
                                <div style="height:100%; width:${pct}%;
                                            background:linear-gradient(90deg, var(--primary), #22c55e);"></div>
                              </div>

                              <div style="margin-top:10px; font-size:12px; color:var(--text-dim); line-height:1.5;">
                                ${left === 0
                                  ? "✅ Усе закрито — оцінка виставиться автоматично."
                                  : `Лишилось ${left} ${left === 1 ? "задача" : "задач"}. Оцінка рахується автоматично й підвищується, коли доробиш.`}
                                ${p.debts ? `<div style="color:var(--ink-amber); margin-top:6px;">📌 ${p.debts} позначено як складні — вчитель це бачить</div>` : ""}
                              </div>
                            </div>

                            <button type="button" class="teacher-btn"
                              data-open-module-assignment="${escapeHtml(info.courseId)}|${escapeHtml(info.moduleId)}"
                              style="width:100%; background:var(--primary); border-color:var(--primary);
                                     padding:14px; border-radius:12px; font-size:15px; font-weight:700;
                                     justify-content:center; color:#fff;
                                     box-shadow:0 4px 15px rgba(14,165,233,.3);">
                              <i class="ri-play-circle-fill" style="font-size:18px;"></i>
                              ${left === 0 ? "Відкрити модуль" : "Продовжити модуль"}
                            </button>
                          `;
                        }

                        // ---- завдання на одну задачу ----
                        return `
                          <div style="background: var(--shade-20); padding: 16px; border-radius: 12px; border-left: 2px solid var(--primary); margin-bottom: 16px;">
                            <p style="margin: 0; font-size: 13px; color: var(--text-dim);">Це завдання виконується в інтерактивному терміналі. Натисни кнопку нижче, щоб перейти до виконання. Як тільки ти пройдеш перевірку, воно автоматично зарахується вчителю.</p>
                          </div>
                          <button
                            type="button"
                            class="teacher-btn"
                            data-open-terminal="${cId}|${mId}|${tIdx}"
                            data-assignment-id="${escapeHtml(item.id)}"
                            data-assignment-due="${escapeHtml(item.due_at || "")}"
                            style="width: 100%; background: var(--primary); border-color: var(--primary); padding: 14px; border-radius: 12px; font-size: 15px; font-weight: 700; justify-content: center; box-shadow: 0 4px 15px rgba(14, 165, 233, 0.3); color: #fff;">
                            <i class="ri-play-circle-fill" style="font-size: 18px;"></i> Виконати завдання
                          </button>
                        `;
                      })()}
                    `}
                  </div>
                ` : `
${sub ? `
  <div style="margin-top: 10px; padding: 16px; border: 1px solid var(--line-05); border-radius: 12px; background: var(--shade-20);">
    <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 12px; gap:12px; flex-wrap:wrap;">
      <div style="font-size: 11px; text-transform: uppercase; color: var(--text-dim); font-weight: 700;">
        Твоя відповідь
      </div>
      ${sub.points != null ? `<div style="background: rgba(34,197,94,0.15); color: var(--success); padding: 4px 12px; border-radius: 8px; font-weight: 800; font-size: 13px;">Оцінка: ${sub.points} / ${item.max_score_snapshot || 12}</div>` : ""}
    </div>

    <div style="font-family: var(--mono); font-size: 13px; color: var(--text); white-space: pre-wrap; background: var(--shade-40); padding: 16px; border-radius: 10px; max-height: 160px; overflow-y: auto;">
      ${escapeHtml(sub.submission_text || "—")}
    </div>

    ${sub.teacher_comment ? `<div style="margin-top: 16px; font-size: 13px; color: var(--warn); background: rgba(251, 191, 36, 0.05); padding: 14px; border-radius: 10px; border: 1px solid rgba(251, 191, 36, 0.15);"><b style="display: block; margin-bottom: 6px; font-size: 11px; text-transform: uppercase;">Фідбек вчителя:</b> ${escapeHtml(sub.teacher_comment)}</div>` : ``}
  </div>
` : ``}

${(() => {
  const fmt = normalizeSolutionFormat(item.solution_format_snapshot);

  if (!canSubmit) {
    return `
      <div style="margin-top:18px; text-align:center; padding:14px; font-size:13px;
                  color:var(--danger); background:rgba(244,63,94,.05);
                  border-radius:12px; font-weight:600;">
        <i class="ri-lock-line"></i> Завдання закрите. Здача більше не приймається.
      </div>
    `;
  }

  // --- КОД: окремий редактор у вікні ---
  if (fmt === "code") {
    return `
      <div style="margin-top:18px;">
        <button type="button" class="teacher-btn teacher-btn--primary"
                data-open-manual-assignment="${item.id}"
                style="width:100%; justify-content:center; margin:0;">
          <i class="ri-code-box-line"></i>
          ${sub ? "Відкрити завдання знову" : "Відкрити редактор коду"}
        </button>
      </div>
    `;
  }

  // --- ФАЙЛ: прикріплення ---
  if (fmt === "file") {
    return `
      <form data-student-submit-form="${item.id}"
            style="margin-top:18px; display:flex; flex-direction:column; gap:12px;">

        <div style="padding:18px; border-radius:14px; text-align:center;
                    border:2px dashed var(--line-15); background:var(--shade-25);">
          <div style="font-size:28px; margin-bottom:6px;">📎</div>
          <div style="font-weight:800; font-size:14px; color:var(--text); margin-bottom:4px;">
            Прикріпи файл із роботою
          </div>
          <div style="font-size:12px; color:var(--text-dim); margin-bottom:12px;">
            До 10 МБ · зображення, PDF, .py, .txt, .docx, .zip
          </div>

          <input type="file" name="submissionFile"
                 accept=".png,.jpg,.jpeg,.gif,.webp,.pdf,.txt,.py,.zip,.doc,.docx"
                 style="display:block; margin:0 auto; max-width:100%; font-size:13px; color:var(--text-dim);">

          ${sub?.file_name ? `
            <div style="margin-top:12px; font-size:12px; color:var(--ink-green);">
              ✓ Надіслано: ${escapeHtml(sub.file_name)}
              <button type="button" data-open-submission-file="${escapeHtml(sub.file_url || "")}"
                      style="background:none; border:none; color:var(--primary); cursor:pointer;
                             font-weight:800; font-size:12px; text-decoration:underline;">
                відкрити
              </button>
            </div>` : ""}
        </div>

        <textarea name="submissionText" rows="2" class="teacher-input"
                  style="margin:0; font-size:14px; padding:14px; background:var(--shade-30); border-radius:12px;"
                  placeholder="Коментар до роботи (необовʼязково)">${escapeHtml(sub?.submission_text || "")}</textarea>

        <button type="submit" class="teacher-btn teacher-btn--primary"
                style="margin:0; padding:12px; font-size:14px; border-radius:12px; justify-content:center;">
          <i class="${sub ? 'ri-refresh-line' : 'ri-upload-2-line'}"></i>
          ${sub ? "Надіслати ще раз" : "Надіслати файл"}
        </button>
      </form>
    `;
  }

  // --- ТЕКСТ ---
  return `
    <form data-student-submit-form="${item.id}"
          style="margin-top:${sub ? '20px' : '18px'}; display:flex; flex-direction:column; gap:12px;">
      <textarea name="submissionText" rows="${sub ? 3 : 6}" class="teacher-input"
                style="margin:0; font-size:14px; padding:16px; font-family:var(--font);
                       background:var(--shade-30); border-radius:12px;"
                placeholder="Напиши свою відповідь сюди...">${escapeHtml(sub?.submission_text || "")}</textarea>

      <button type="submit" class="teacher-btn teacher-btn--primary"
              style="margin:0; padding:12px; font-size:14px; border-radius:12px; justify-content:center;
                     background:${sub ? 'var(--fill-05)' : 'var(--primary)'};
                     border-color:${sub ? 'var(--line-10)' : 'var(--primary)'};
                     color:${sub ? 'var(--text)' : '#fff'};">
        <i class="${sub ? 'ri-edit-2-line' : 'ri-send-plane-fill'}"></i>
        ${sub ? "Редагувати та надіслати знову" : "Відправити на перевірку"}
      </button>
    </form>
  `;
})()}

                `}
              </div>
            </details>
          `;
        };

const renderManualAssignmentModal = ({ item, sub }) => {
  const canSubmit = item.status !== "closed";
  const isCodeTask = String(item.solution_format_snapshot || "") === "code";
  const displayMaxScore = item.max_score_snapshot || 12;
  const initialCode = sub?.submission_text || item.starter_code_snapshot || "";

  return `
    <div
      data-manual-assignment-overlay="1"
      style="
        position: fixed;
        inset: 0;
        z-index: 9999;
        background: var(--well-72);
        backdrop-filter: blur(8px);
        display: flex;
        align-items: center;
        justify-content: center;
        padding: 24px;
      "
    >
      <div
        style="
          width: min(1120px, 100%);
          max-height: 92vh;
          overflow: auto;
          border-radius: 20px;
          background: linear-gradient(180deg, var(--panel-98), var(--well-98));
          border: 1px solid var(--line-08);
          box-shadow: 0 30px 80px var(--sh-45);
        "
      >
        <div style="padding: 22px 24px; border-bottom: 1px solid var(--line-06); display:flex; justify-content:space-between; gap:16px; align-items:flex-start;">
          <div>
            <div style="display:flex; align-items:center; gap:10px; margin-bottom:10px; flex-wrap:wrap;">
              <span style="background: rgba(14,165,233,0.12); color: var(--primary); padding: 4px 10px; border-radius: 999px; font-size: 11px; font-weight: 800; text-transform: uppercase;">
                Ручне завдання
              </span>
              <span style="font-size: 12px; color: var(--text-dim);">
                Дедлайн: ${escapeHtml(formatAssignmentDate(item.due_at))}
              </span>
            </div>

            <h3 style="margin:0; font-size:24px; color:var(--text);">
              ${escapeHtml(item.title_snapshot || "Без назви")}
            </h3>
          </div>

          <button
            type="button"
            data-close-manual-assignment="1"
            class="teacher-btn teacher-btn--ghost"
            style="margin:0;"
          >
            <i class="ri-close-line"></i>
            Закрити
          </button>
        </div>

        <div style="padding: 24px; display:flex; flex-direction:column; gap:20px;">
          <div style="background: var(--fill-03); border:1px solid var(--line-05); border-radius:16px; padding:18px;">
            <div style="font-size:11px; text-transform:uppercase; letter-spacing:.06em; font-weight:800; color:var(--primary); margin-bottom:10px;">
              Умова
            </div>
            <div style="font-size:14px; line-height:1.65; color:var(--text); white-space:pre-wrap;">
              ${item.description_snapshot ? escapeHtml(item.description_snapshot) : "Опис відсутній."}
            </div>
          </div>

          ${item.note_for_student ? `
            <div style="background: rgba(139,92,246,0.08); border:1px solid rgba(139,92,246,0.18); border-radius:16px; padding:18px;">
              <div style="font-size:11px; text-transform:uppercase; letter-spacing:.06em; font-weight:800; color:var(--accent); margin-bottom:10px;">
                Від вчителя
              </div>
              <div style="font-size:14px; line-height:1.6; color:var(--text); white-space:pre-wrap;">
                ${escapeHtml(item.note_for_student)}
              </div>
            </div>
          ` : ``}

          ${sub ? `
            <div style="background: var(--fill-03); border:1px solid var(--line-05); border-radius:16px; padding:18px;">
              <div style="display:flex; justify-content:space-between; gap:12px; align-items:center; flex-wrap:wrap; margin-bottom:12px;">
                <div style="font-size:11px; text-transform:uppercase; letter-spacing:.06em; font-weight:800; color:var(--text-dim);">
                  Попередня відповідь
                </div>
                ${sub.points != null ? `
                  <div style="background: rgba(34,197,94,0.14); color: var(--success); padding: 6px 12px; border-radius: 10px; font-weight: 800; font-size: 13px; border: 1px solid rgba(34,197,94,0.18);">
                    ${sub.points} / ${displayMaxScore} балів
                  </div>
                ` : ``}
              </div>

              <div style="font-family: ${isCodeTask ? 'var(--mono)' : 'var(--font)'}; font-size:13px; color:var(--text); white-space:pre-wrap; background: var(--shade-35); padding:16px; border-radius:12px; max-height:220px; overflow:auto;">
                ${escapeHtml(sub.submission_text || "—")}
              </div>

              ${sub.teacher_comment ? `
                <div style="margin-top:14px; font-size:13px; color:var(--warn); background: rgba(251,191,36,0.06); padding: 12px 14px; border-radius: 10px; border: 1px solid rgba(251,191,36,0.16);">
                  <b style="display:block; margin-bottom:6px; font-size:11px; text-transform:uppercase;">Фідбек вчителя</b>
                  ${escapeHtml(sub.teacher_comment)}
                </div>
              ` : ``}
            </div>
          ` : ``}

          ${isCodeTask ? `
            <div class="cardx editor-card" style="background: var(--shade-28); border: 1px solid var(--line-05); border-radius:16px; overflow:hidden;">
              <div class="editor-head">
                <span>main.py</span>
                <div class="editor-actions">
                  <span class="tiny mutedish"><span class="kbd">Ctrl</span>+<span class="kbd">Enter</span></span>
                  <button type="button" class="btn-run" id="studentManualRunBtn"><i class="ri-play-fill"></i> Run</button>
                </div>
              </div>

              <div class="code-wrap" style="min-height: 360px;">
                <textarea id="studentManualCodeEditor">${escapeHtml(initialCode)}</textarea>
              </div>
            </div>

            <div class="cardx term-card" style="background: var(--shade-28); border: 1px solid var(--line-05); border-radius:16px; overflow:hidden;">
              <div class="term-head">
                <span class="term-title"><i class="ri-terminal-box-line"></i> Terminal</span>
                <span class="tiny mutedish" id="studentManualTermStatus">Ready</span>
              </div>

              <pre class="terminal" id="studentManualTerminal" style="position:relative;"><span id="smOut">>>> Натисни Run, щоб запустити програму.</span><input
                  id="studentManualInput"
                  type="text"
                  disabled
                  autocomplete="off"
                  style="display:none; background:none; border:none; outline:none;
                         color:var(--text); font:inherit; font-weight:inherit;
                         letter-spacing:inherit; font-variant-ligatures:none;
                         padding:0; margin:0; min-width:0; width:0;
                         border-radius:0; box-shadow:none;
                         caret-color:transparent;"><span id="smCursor" class="term-cursor"
                  style="display:none; position:absolute; top:50%; transform:translateY(-50%);
                         width:2px; height:1.15em; margin:0; pointer-events:none;
                         background:var(--primary); border-radius:1px;
                         animation: smCaretBlink 1.05s steps(1) infinite;"></span></pre>
              <style>
                @keyframes smCaretBlink {
                  0%, 55% { opacity: 1; }
                  55.01%, 100% { opacity: 0; }
                }
              </style>
            </div>

            ${canSubmit ? `
              <form data-student-modal-submit-form="${item.id}" data-is-code="1" style="display:flex; justify-content:flex-end;">
                <button
                  type="submit"
                  class="teacher-btn teacher-btn--primary"
                  style="margin:0; min-width:260px; justify-content:center;"
                >
                  <i class="${sub ? 'ri-edit-2-line' : 'ri-send-plane-fill'}"></i>
                  ${sub ? "Оновити і надіслати" : "Надіслати вчителю"}
                </button>
              </form>
            ` : `
              <div style="padding:16px; text-align:center; font-size:13px; color:var(--danger); background: rgba(244,63,94,0.05); border-radius:12px; font-weight:600;">
                <i class="ri-lock-line"></i> Завдання закрите. Здача більше не приймається.
              </div>
            `}
          ` : `
            ${canSubmit ? `
              <form data-student-modal-submit-form="${item.id}" data-is-code="0" style="display:flex; flex-direction:column; gap:12px;">
                ${String(item.solution_format_snapshot || "") === "file" ? `
                  <div style="padding:18px; border-radius:14px; border:2px dashed var(--line-15);
                              background:var(--shade-25); text-align:center;">
                    <div style="font-size:30px; margin-bottom:6px;">📎</div>
                    <div style="font-weight:800; font-size:14px; color:var(--text); margin-bottom:4px;">
                      Прикріпи файл із роботою
                    </div>
                    <div style="font-size:12px; color:var(--text-dim); margin-bottom:12px;">
                      До 10 МБ · зображення, PDF, .py, .txt, .docx, .zip
                    </div>

                    <input type="file" name="submissionFile"
                           accept=".png,.jpg,.jpeg,.gif,.webp,.pdf,.txt,.py,.zip,.doc,.docx"
                           style="display:block; margin:0 auto; max-width:100%; font-size:13px; color:var(--text-dim);">

                    ${sub?.file_name ? `
                      <div style="margin-top:12px; font-size:12px; color:var(--ink-green);">
                        ✓ Уже надіслано: ${escapeHtml(sub.file_name)}
                        <button type="button" data-open-submission-file="${escapeHtml(sub.file_url || "")}"
                                style="background:none; border:none; color:var(--primary);
                                       cursor:pointer; font-weight:800; font-size:12px; text-decoration:underline;">
                          відкрити
                        </button>
                      </div>
                    ` : ""}
                  </div>

                  <textarea
                    name="submissionText"
                    rows="3"
                    class="teacher-input"
                    style="margin:0; padding:14px; font-size:14px; background: var(--shade-38); border-radius: 14px;"
                    placeholder="Коментар до роботи (необовʼязково)"
                  >${escapeHtml(sub?.submission_text || "")}</textarea>
                ` : `
                  <textarea
                    name="submissionText"
                    rows="12"
                    class="teacher-input"
                    style="margin:0; padding:16px; font-size:14px; background: var(--shade-38); border-radius: 14px; min-height:260px; line-height:1.55;"
                    placeholder="Напиши свою відповідь тут..."
                  >${escapeHtml(sub?.submission_text || "")}</textarea>
                `}

                <div style="display:flex; justify-content:flex-end; gap:10px; flex-wrap:wrap;">
                  <button
                    type="button"
                    data-close-manual-assignment="1"
                    class="teacher-btn teacher-btn--ghost"
                    style="margin:0;"
                  >
                    Скасувати
                  </button>

                  <button
                    type="submit"
                    class="teacher-btn teacher-btn--primary"
                    style="margin:0; min-width:220px; justify-content:center;"
                  >
                    <i class="${sub ? 'ri-edit-2-line' : 'ri-send-plane-fill'}"></i>
                    ${sub ? "Оновити і надіслати" : "Надіслати вчителю"}
                  </button>
                </div>
              </form>
            ` : `
              <div style="padding:16px; text-align:center; font-size:13px; color:var(--danger); background: rgba(244,63,94,0.05); border-radius:12px; font-weight:600;">
                <i class="ri-lock-line"></i> Завдання закрите. Здача більше не приймається.
              </div>
            `}
          `}
        </div>
      </div>
    </div>
  `;
};

        let finalHTML = `<style>.student-task-accordion > summary::-webkit-details-marker { display: none; } .student-task-accordion[open] > summary { background: var(--fill-02); border-bottom: 1px solid var(--line-05); } .student-task-accordion[open] .task-chevron { transform: rotate(180deg); color: var(--primary) !important; } .student-task-summary:hover { background: var(--hover-03); } details.history-accordion > summary::-webkit-details-marker { display: none; } details.history-accordion[open] > summary i.ri-arrow-down-s-line { transform: rotate(180deg); }</style>`;
if (todoList.length > 0) finalHTML += `<div style="margin-bottom: 30px;"><h3 style="margin: 0 0 16px 0; font-size: 16px; color: var(--text); display: flex; align-items: center; gap: 8px;"><i class="ri-fire-fill" style="color: var(--danger);"></i> Потребують виконання</h3><div style="display: flex; flex-direction: column;">${todoList.map(obj => renderCompactCard(obj, false)).join("")}</div></div>`;
        if (reviewList.length > 0) finalHTML += `<div style="margin-bottom: 30px;"><h3 style="margin: 0 0 16px 0; font-size: 16px; color: var(--text); display: flex; align-items: center; gap: 8px;"><i class="ri-time-fill" style="color: var(--warn);"></i> Знаходяться на перевірці</h3><div style="display: flex; flex-direction: column; opacity: 0.85;">${reviewList.map(obj => renderCompactCard(obj, false)).join("")}</div></div>`;
        if (doneList.length > 0) finalHTML += `<details class="history-accordion" style="background: var(--shade-20); border: 1px solid var(--line-05); border-radius: 16px; overflow: hidden; margin-bottom: 30px;"><summary style="padding: 16px 20px; cursor: pointer; list-style: none; display: flex; justify-content: space-between; align-items: center; font-weight: 700; color: var(--text-dim); background: var(--fill-02);"><div style="display: flex; align-items: center; gap: 10px;"><i class="ri-archive-fill"></i> Історія виконаних завдань (${doneList.length})</div><i class="ri-arrow-down-s-line" style="font-size: 20px; transition: transform 0.3s;"></i></summary><div style="padding: 20px; display: flex; flex-direction: column; border-top: 1px solid var(--line-05);">${doneList.map(obj => renderCompactCard(obj, false)).join("")}</div></details>`;

        const activeManualEntry = assignments
  .map((item) => ({
    item,
    sub: submissions.find((s) => s.assignment_id === item.id) || null
  }))
  .find(({ item }) => String(item.id) === String(activeManualAssignmentId));

if (activeManualEntry) {
  finalHTML += renderManualAssignmentModal(activeManualEntry);
}
        mount.innerHTML = finalHTML;

if (
  activeManualEntry &&
  String(activeManualEntry.item.solution_format_snapshot || "") === "code"
) {
  const editorTextarea = $("studentManualCodeEditor");
  const runBtn = $("studentManualRunBtn");
  const terminalEl = $("studentManualTerminal");
  const statusEl = $("studentManualTermStatus");
  const inputEl = $("studentManualInput");

  if (editorTextarea && window.CodeMirror) {
    manualAssignmentEditor = CodeMirror.fromTextArea(editorTextarea, {
      mode: "python",
      theme: state.settings.theme === "light" ? "default" : "dracula",
      lineNumbers: true,
      indentUnit: 4,
      autoCloseBrackets: true,
      extraKeys: {
        "Ctrl-Enter": () => $("studentManualRunBtn")?.click(),
        "Cmd-Enter": () => $("studentManualRunBtn")?.click()
      }
    });

    manualAssignmentEditor.setSize("100%", 360);
  }

  if (runBtn && terminalEl && statusEl) {
    // Живий ввід: програма зупиняється і чекає, поки учень набере
    // відповідь у терміналі — так само, як в уроці.
    const out = () => document.getElementById("smOut");

    const write = (text) => {
      const el = out();
      if (el) el.textContent += String(text ?? "");
      terminalEl.scrollTop = terminalEl.scrollHeight;
    };

    // Міряємо реальну ширину тексту: одиниця ch дорівнює ширині «0»,
    // а кириличні літери ширші — курсор поступово відʼїжджав убік.
    let ruler = null;

    const fitInput = () => {
      if (!inputEl) return;

      if (!ruler) {
        ruler = document.createElement("span");
        ruler.style.cssText =
          "position:absolute; left:-9999px; top:0; visibility:hidden;" +
          "white-space:pre; pointer-events:none;";
        document.body.appendChild(ruler);
      }

      const cs = getComputedStyle(inputEl);
      ruler.style.font = cs.font || `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize}/${cs.lineHeight} ${cs.fontFamily}`;
      ruler.style.fontFamily = cs.fontFamily;
      ruler.style.fontSize = cs.fontSize;
      ruler.style.fontWeight = cs.fontWeight;
      ruler.style.fontStyle = cs.fontStyle;
      ruler.style.letterSpacing = cs.letterSpacing;
      ruler.style.fontVariantLigatures = "none";

      const measure = (text) => {
        ruler.textContent = String(text ?? "");
        return ruler.getBoundingClientRect().width;
      };

      // запас справа, щоб не обрізались хвостики літер
      const nextWidth = `${Math.ceil(measure(inputEl.value)) + 4}px`;
      if (inputEl.style.width !== nextWidth) inputEl.style.width = nextWidth;

      const cursor = document.getElementById("smCursor");
      if (!cursor) return;

      // курсор стає туди, де насправді каретка
      const pos = inputEl.selectionStart ?? inputEl.value.length;
      const before = measure(inputEl.value.slice(0, pos));

      const nextLeft = `${Math.round(before)}px`;
      if (cursor.style.left !== nextLeft) cursor.style.left = nextLeft;

      const hasSelection = inputEl.selectionStart !== inputEl.selectionEnd;
      const focused = document.activeElement === inputEl;
      cursor.style.display = (focused && !hasSelection) ? "inline-block" : "none";
    };

    const askInput = (promptText) => {
      // програму зупинено — більше нічого не питаємо
      if (manualStopRequested) return Promise.resolve("");

      return new Promise((resolve) => {
      if (promptText) write(String(promptText));

      manualPendingInput = (value) => write(`${value}\n`);
      manualResolveInput = resolve;

      if (inputEl) {
        inputEl.disabled = false;
        inputEl.value = "";
        inputEl.style.display = "inline";
        fitInput();
        inputEl.focus();
      }

      const cursor = document.getElementById("smCursor");
      if (cursor) cursor.style.display = "inline-block";

      statusEl.textContent = "Чекаю на ввід";
      terminalEl.scrollTop = terminalEl.scrollHeight;
      });
    };

    if (inputEl) {
      let fitScheduled = false;
      const scheduleFit = () => {
        if (fitScheduled) return;
        fitScheduled = true;
        requestAnimationFrame(() => { fitScheduled = false; fitInput(); });
      };

      ["input", "keyup", "click", "select", "focus", "mouseup", "paste"]
        .forEach((evt) => inputEl.addEventListener(evt, scheduleFit));

      inputEl.addEventListener("blur", () => {
        const c = document.getElementById("smCursor");
        if (c) c.style.display = "none";
      });

      // клік по терміналу повертає фокус у поле
      const focusManualInput = () => {
        if (!manualResolveInput) return;
        if (window.getSelection()?.toString()) return;
        try { inputEl.focus({ preventScroll: true }); } catch {}
        fitInput();
      };

      terminalEl.style.cursor = "text";

      terminalEl.addEventListener("click", (e) => {
        if (!manualResolveInput) return;
        if (window.getSelection()?.toString()) return;

        focusManualInput();

        // клік праворуч від тексту — каретка в кінець
        const rect = inputEl.getBoundingClientRect();
        if (e.clientX > rect.right) {
          try { inputEl.setSelectionRange(inputEl.value.length, inputEl.value.length); } catch {}
          fitInput();
        }
      });

      window.addEventListener("focus", () => setTimeout(focusManualInput, 60));
    }

    // Enter у полі терміналу віддає значення програмі
    if (inputEl) {
      inputEl.onkeydown = (e) => {
        if (e.key !== "Enter" || !manualResolveInput) return;
        e.preventDefault();

        const value = inputEl.value;
        const echo = manualPendingInput;
        const resolve = manualResolveInput;

        // Скидаємо лічильник часу Skulpt, але не тоді, коли натиснуто
        // «Зупинити» — інакше зупинка скасовувалась би на кожному input().
        if (!manualStopRequested) {
          try { Sk.execStart = new Date(); } catch {}
        }

        manualPendingInput = null;
        manualResolveInput = null;

        inputEl.value = "";
        inputEl.disabled = true;
        inputEl.style.display = "none";

        const cursor = document.getElementById("smCursor");
        if (cursor) cursor.style.display = "none";

        if (echo) echo(value);
        statusEl.textContent = "Виконую";
        resolve(value);
      };
    }

    runBtn.onclick = async () => {
      if (!manualAssignmentEditor) return;

      // Друге натискання під час виконання зупиняє програму
      if (runBtn.dataset.running === "1") {
        manualStopRequested = true;

        try {
          Sk.execLimit = 1;
          Sk.execStart = new Date(Date.now() - 3600000);
        } catch {}

        if (manualResolveInput) {
          const r = manualResolveInput;
          manualResolveInput = null;
          manualPendingInput = null;
          try { r(""); } catch {}
        }

        statusEl.textContent = "Зупиняю…";
        return;
      }

      runBtn.dataset.running = "1";
      manualStopRequested = false;

      // якщо попередній запуск ще чекав вводу — знімаємо очікування
      if (manualResolveInput) {
        const r = manualResolveInput;
        manualResolveInput = null;
        manualPendingInput = null;
        try { r(""); } catch {}
      }

      runBtn.innerHTML = `<i class="ri-stop-circle-line"></i> Зупинити`;
      statusEl.textContent = "Виконую";
      const outEl = out();
      if (outEl) outEl.textContent = ">>> Запускаю програму…\n";

      // прибираємо маркер попереднього запуску
      terminalEl.querySelectorAll(".term-finish").forEach((el) => el.remove());

      const startedAt = performance.now();

      // живий відлік — видно, що програма працює, а не зависла
      const clock = setInterval(() => {
        if (manualResolveInput) return;   // під час вводу час не рахуємо
        const sec = (performance.now() - startedAt) / 1000;
        statusEl.textContent = `Виконую ${sec.toFixed(1)} с`;
      }, 100);

      const result = await runManualStudentCode(
        manualAssignmentEditor.getValue(),
        askInput,
        (chunk) => write(chunk)
      );

      clearInterval(clock);
      const seconds = (performance.now() - startedAt) / 1000;

      if (manualStopRequested) {
        write("\n>>> Програму зупинено\n");
        statusEl.textContent = "Зупинено";
      } else {
        if (!result.ok) write(`\n${result.output}`);
        appendFinishMarker(terminalEl, { ok: result.ok, seconds });
        statusEl.textContent = result.ok ? "Готово" : "Помилка";
      }

      if (inputEl) {
        inputEl.disabled = true;
        inputEl.value = "";
        inputEl.style.display = "none";
      }

      const endCursor = document.getElementById("smCursor");
      if (endCursor) endCursor.style.display = "none";

      runBtn.dataset.running = "0";
      runBtn.disabled = false;
      runBtn.innerHTML = `<i class="ri-play-fill"></i> Run`;
    };
  }
}

        mount.querySelectorAll("[data-open-manual-assignment]").forEach((btn) => {
  btn.addEventListener("click", () => {
    activeManualAssignmentId = btn.getAttribute("data-open-manual-assignment") || null;
    renderStudentAssignmentsHome();
  });
});

mount.querySelectorAll("[data-close-manual-assignment]").forEach((btn) => {
  btn.addEventListener("click", () => {
    activeManualAssignmentId = null;
    renderStudentAssignmentsHome();
  });
});

const manualOverlay = mount.querySelector("[data-manual-assignment-overlay]");
if (manualOverlay) {
  manualOverlay.addEventListener("click", (e) => {
    if (e.target === manualOverlay) {
      activeManualAssignmentId = null;
      renderStudentAssignmentsHome();
    }
  });
}

// відкриття прикріпленого файлу (сховище приватне — потрібне підписане посилання)
mount.querySelectorAll("[data-open-submission-file]").forEach((btn) => {
  btn.addEventListener("click", async () => {
    const path = btn.getAttribute("data-open-submission-file");
    if (!path) return;

    const original = btn.textContent;
    btn.textContent = "відкриваю…";

    const url = await getSubmissionFileUrl(path);
    btn.textContent = original;

    if (url) window.open(url, "_blank", "noopener");
    else alert("Не вдалося відкрити файл");
  });
});

mount.querySelectorAll("[data-student-modal-submit-form]").forEach((form) => {
  form.onsubmit = async (e) => {
    e.preventDefault();

    const assignmentId = form.getAttribute("data-student-modal-submit-form") || "";
    const formData = new FormData(form);
    const isCodeForm = form.getAttribute("data-is-code") === "1";
    const submitBtn = form.querySelector('button[type="submit"]');

    const submissionText = isCodeForm && manualAssignmentEditor
      ? String(manualAssignmentEditor.getValue() || "").trim()
      : String(formData.get("submissionText") || "").trim();

    const fileInput = form.querySelector('input[type="file"]');
    const file = fileInput?.files?.[0] || null;

    if (!submissionText && !file) {
      alert("❌ Спочатку введи відповідь або додай файл!");
      return;
    }

    if (submitBtn) {
      submitBtn.disabled = true;
      submitBtn.innerHTML = `<i class="ri-loader-4-line ri-spin"></i> ${file ? "Завантаження файлу…" : "Відправка…"}`;
    }

    try {
      await submitStudentAssignment({ assignmentId, submissionText, file });
      await renderStudentAssignmentsHome();
    } catch (err) {
      console.error(err);
      alert(err.message || "Не вдалося здати завдання");

      if (submitBtn) {
        submitBtn.disabled = false;
        submitBtn.innerHTML = `<i class="ri-send-plane-fill"></i> Надіслати вчителю`;
      }
    }
  };
});

        // ПРИВ'ЯЗКА КНОПОК "ВІДКРИТИ ТЕРМІНАЛ"
mount.querySelectorAll("[data-open-module-assignment]").forEach(btn => {
  btn.addEventListener("click", () => {
    const [cId, mId] = btn.getAttribute("data-open-module-assignment").split("|");

    // відкриваємо першу незакриту обовʼязкову задачу модуля
    const coreIds = progressApi.getCoreTaskIds(cId, mId);
    const next = coreIds.find((taskId) =>
      !progressApi.completionState(progressApi.uid(cId, mId, taskId))
    ) || coreIds[0];

    if (!next) {
      window.location.hash = `#/course/${cId}`;
      return;
    }

    // Учитель видав увесь модуль — отже, він відкритий, навіть якщо попередні ще не пройдено
    const access = (state.user.moduleAccess = state.user.moduleAccess || {});
    access[cId] = access[cId] || {};
    if (!access[cId][mId]) {
      access[cId][mId] = "unlocked";
      try { window.App.storage.save(state); } catch (err) { console.warn("Не вдалося зберегти доступ до модуля", err); }
    }

    window.location.hash = `#/lesson/${cId}/${mId}/${next}`;
  });
});

mount.querySelectorAll("[data-open-terminal]").forEach(btn => {
  btn.addEventListener("click", (e) => {
    e.preventDefault();

    const [cId, mId, tRef] = btn.getAttribute("data-open-terminal").split("|");
    const assignmentId = btn.getAttribute("data-assignment-id") || "";
    const dueAt = btn.getAttribute("data-assignment-due") || "";

    state.activeAutoAssignment = {
      assignmentId,
      courseId: cId,
      moduleId: mId,
      taskId: tRef,
      // залишаємо для сумісності зі старими записами
      taskIndex: /^\d+$/.test(String(tRef)) ? Number(tRef) : null,
      dueAt,
      openedAt: new Date().toISOString()
    };

    try {
      window.App.storage.save(state);
    } catch (err) {
      console.warn("Не вдалося зберегти activeAutoAssignment", err);
    }

    window.location.hash = `#/lesson/${cId}/${mId}/${tRef}`;
  });
});

        // ПРИВ'ЯЗКА ФОРМ ВІДПРАВЛЕННЯ (ДЛЯ РУЧНИХ ЗАВДАНЬ)
        mount.querySelectorAll("[data-student-submit-form]").forEach((form) => {
          form.onsubmit = async (e) => {
            e.preventDefault();
            const assignmentId = form.getAttribute("data-student-submit-form") || "";
            const formData = new FormData(form);
            const submissionText = String(formData.get("submissionText") || "").trim();
            const submitBtn = form.querySelector('button[type="submit"]');
            const fileInput = form.querySelector('input[type="file"]');
            const file = fileInput?.files?.[0] || null;

            if (!submissionText && !file) {
              alert("❌ Спочатку введи відповідь або додай файл!");
              return;
            }

            if (submitBtn) {
              submitBtn.disabled = true;
              submitBtn.innerHTML = `<i class="ri-loader-4-line ri-spin"></i> ${file ? "Завантаження файлу…" : "Відправка…"}`;
            }

            try {
              await submitStudentAssignment({ assignmentId, submissionText, file });
              await renderStudentAssignmentsHome();
            } catch (err) {
              console.error(err);
              alert(err.message || "Не вдалося здати завдання");

              if (submitBtn) {
                submitBtn.disabled = false;
                submitBtn.innerHTML = `<i class="ri-send-plane-fill"></i> Спробувати ще раз`;
              }
            }
          };
        });

      } catch (err) {
        console.error(err); mount.innerHTML = `<div class="teacher-empty" style="color: var(--danger); background: rgba(244,63,94,0.1); border-color: rgba(244,63,94,0.2);">Не вдалося завантажити завдання.</div>`;
      }
    }

    /**
     * Блок «Треба доробити» — задачі, які учень позначив як складні
     * або на яких застряг після багатьох спроб.
     *
     * Це головне, що робить борг не глухим кутом: задача лишається
     * на видноті, і до неї легко повернутись.
     */
    function renderDebtsBlock() {
      const mount = $("studentDebtsHome");
      if (!mount) return;

      if (typeof listActiveDebts !== "function" || !state?.user) {
        mount.innerHTML = "";
        return;
      }

      const debts = listActiveDebts();

      if (!debts.length) {
        mount.innerHTML = "";
        return;
      }

      const items = debts.slice(0, 6).map((d) => `
        <button type="button" class="debt-card"
                data-open-debt="${escapeHtml(d.courseId)}|${escapeHtml(d.moduleId)}|${escapeHtml(d.taskId)}">
          <div style="min-width:0; text-align:left;">
            <div class="debt-card__title">${escapeHtml(d.taskTitle)}</div>
            <div class="debt-card__mod">${escapeHtml(d.moduleTitle)}</div>
          </div>
          <span class="debt-card__go">
            Спробувати ще <i class="ri-arrow-right-line"></i>
          </span>
        </button>
      `).join("");

      mount.innerHTML = `
        <style>
          .debts-wrap {
            border:1px solid rgba(251,191,36,.28); background:rgba(251,191,36,.05);
            border-radius:18px; padding:18px; margin-bottom:24px;
          }
          .debts-head { display:flex; align-items:center; gap:11px; margin-bottom:13px; }
          .debts-head__ico { font-size:22px; }
          .debts-head__t { font-size:16px; font-weight:900; color:var(--text); margin:0; }
          .debts-head__s { font-size:12.5px; color:var(--text-dim); margin:2px 0 0; }
          .debt-card {
            display:flex; justify-content:space-between; align-items:center; gap:14px;
            width:100%; padding:13px 16px; margin-bottom:8px;
            border-radius:14px; cursor:pointer; font-family:inherit;
            border:1px solid var(--line-07); background:var(--shade-22);
            transition:border-color .15s ease, background .15s ease;
          }
          .debt-card:hover { border-color:rgba(251,191,36,.5); background:rgba(251,191,36,.09); }
          .debt-card__title {
            font-size:15px; font-weight:800; color:var(--text);
            white-space:nowrap; overflow:hidden; text-overflow:ellipsis;
          }
          .debt-card__mod { font-size:12px; color:var(--text-dim); margin-top:2px; }
          .debt-card__go {
            font-size:12px; font-weight:800; color:var(--ink-amber);
            white-space:nowrap; display:inline-flex; align-items:center; gap:5px;
          }
        </style>

        <section class="debts-wrap">
          <div class="debts-head">
            <span class="debts-head__ico">📌</span>
            <div>
              <h3 class="debts-head__t">Треба доробити</h3>
              <p class="debts-head__s">
                ${debts.length === 1
                  ? "Одна задача чекає на тебе. Повернешся — отримаєш свої XP."
                  : `${debts.length} задач чекають на тебе. За кожну отримаєш свої XP.`}
              </p>
            </div>
          </div>

          ${items}

          ${debts.length > 6
            ? `<div style="text-align:center; color:var(--text-dim); font-size:12px; margin-top:8px;">
                 і ще ${debts.length - 6}…
               </div>`
            : ""}
        </section>
      `;

      mount.querySelectorAll("[data-open-debt]").forEach((btn) => {
        btn.onclick = () => {
          const [cid, mid, tid] = btn.getAttribute("data-open-debt").split("|");
          if (typeof goto === "function") goto(`/lesson/${cid}/${mid}/${tid}`);
          else window.location.hash = `#/lesson/${cid}/${mid}/${tid}`;
        };
      });
    }

    function renderHome() {
      setActiveView(viewHome);
      const breadcrumbs = document.getElementById("breadcrumbs");
      if (breadcrumbs) breadcrumbs.innerHTML = `<span style="color: var(--text-dim);"><i class="ri-home-5-line"></i> Головна</span>`;
      renderSidebarHome();
      
      renderStudentAssignmentsHome().then(() => {
        renderTabsUI();
        renderDebtsBlock();
        renderCoursesGrid();
        updateHeaderStats();
        updateContentVisibility();
      });

      const coursesList = $("coursesList");
      const assignmentsHome = $("studentAssignmentsHome");

      if (coursesList && !coursesList.closest('.student-dashboard-layout')) {
        const layoutWrapper = document.createElement("div");
        layoutWrapper.className = "student-dashboard-layout";
        layoutWrapper.style.display = "flex";
        layoutWrapper.style.flexDirection = "column";
        layoutWrapper.style.width = "100%";
        
        const tabsMount = document.createElement("div");
        tabsMount.id = "studentTabsMount";

        const debtsMount = document.createElement("div");
        debtsMount.id = "studentDebtsHome";
        // та сама ширина, що й у списку завдань нижче,
        // інакше блок розтягується на весь екран
        debtsMount.style.maxWidth = "800px";
        debtsMount.style.width = "100%";
        debtsMount.style.margin = "0 auto";

        coursesList.parentNode.insertBefore(layoutWrapper, coursesList);
        layoutWrapper.appendChild(tabsMount);
        layoutWrapper.appendChild(debtsMount);
        layoutWrapper.appendChild(coursesList);
        if(assignmentsHome) layoutWrapper.appendChild(assignmentsHome);
      }
    }

    return { renderCoursesGrid, renderHome };
  }

  return { create };
})();
