window.App = window.App || {};

window.App.uiLeaderboard = (function () {
  "use strict";

  function escapeHtml(value) {
    return String(value ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function create(deps) {
const {
  $,
  state,
  supa,
  toast,
  setActiveView,
  viewLeaderboard,
  renderSidebarHome
} = deps;

    /**
     * Точність = відсоток задач, розвʼязаних з 1–3 спроб.
     * Задачі з відкритим рішенням не враховуються.
     */
    function calcAccuracy(user) {
      const completed = user?.completed || {};
      const attempts = user?.attempts || {};
      const spoiled = user?.spoiled || {};

      let solved = 0;
      let clean = 0;

      Object.keys(completed).forEach((id) => {
        if (spoiled[id]) return;
        solved++;
        if (Number(attempts[id] || 0) <= 3) clean++;
      });

      return { solved, clean, pct: solved ? Math.round((clean / solved) * 100) : 0 };
    }

    /** Рейтинг за точністю: мінімум задач, щоб не перемагали випадкові 1/1 */
    const ACCURACY_MIN_TASKS = 10;

    function sortByAccuracy(rows) {
      return rows
        .filter((u) => (u.solved || 0) >= ACCURACY_MIN_TASKS)
        .sort((a, b) => {
          if ((b.accuracy || 0) !== (a.accuracy || 0)) return (b.accuracy || 0) - (a.accuracy || 0);
          if ((b.solved || 0) !== (a.solved || 0)) return (b.solved || 0) - (a.solved || 0);
          return String(a.name || "").localeCompare(String(b.name || ""), "uk");
        })
        .slice(0, 100);
    }

    function sortBoard(rows) {
      return rows
        .slice()
        .sort((a, b) => {
          if ((b.xp || 0) !== (a.xp || 0)) return (b.xp || 0) - (a.xp || 0);
          if ((b.streak || 0) !== (a.streak || 0)) return (b.streak || 0) - (a.streak || 0);
          return String(a.name || "").localeCompare(String(b.name || ""), "uk");
        })
        .slice(0, 100);
    }

    function dedupeRows(rows) {
      const merged = new Map();

      rows.forEach((u) => {
        const key = u.id || `${String(u.name || "").trim().toLowerCase()}|${String(u.class_code || "")}`;

        const prev = merged.get(key);
        if (
          !prev ||
          (u.xp || 0) > (prev.xp || 0) ||
          ((u.xp || 0) === (prev.xp || 0) && (u.streak || 0) > (prev.streak || 0))
        ) {
          merged.set(key, u);
        }
      });

      return [...merged.values()];
    }

    function normalizeLocalRows() {
      if (!state.user) return [];

      const acc = calcAccuracy(state.user);
      const xpValue = typeof state.user.xp === "number"
        ? state.user.xp
        : Number(state.user.xp?.total || 0);

      return [{
        id: "local-me",
        name: state.user.name || "Я",
        xp: xpValue,
        accuracy: acc.pct,
        solved: acc.solved,
        streak: Number(state.user.streak || 1),
        class_code: state.user.class_code || null,
        class_name: null,
        school_name: null,
        show_class_in_global: false,
        show_school_in_global: false,
        show_school_in_class: false
      }];
    }

    function renderTags(user, mode) {
      const tags = [];

      if (mode === "global") {
        if (user.class_name && user.show_class_in_global) {
          tags.push(`<div class="tag">🏫 ${escapeHtml(user.class_name)}</div>`);
        }
        if (user.school_name && user.show_school_in_global) {
          tags.push(`<div class="tag">🎓 ${escapeHtml(user.school_name)}</div>`);
        }
      }

      if (mode === "class") {
        if (user.school_name && user.show_school_in_class) {
          tags.push(`<div class="tag">🎓 ${escapeHtml(user.school_name)}</div>`);
        }
      }

      return tags.join("");
    }

    function renderBoardList(rows, meId, mode) {
      if (!rows.length) {
        return `
          <div style="text-align:center; padding:40px 20px; color:var(--text-dim); font-weight:700;">
            ${mode === "accuracy"
              ? `Тут зʼявляться учні, які розвʼязали щонайменше ${ACCURACY_MIN_TASKS} задач.`
              : "Рейтинг поки порожній."}
          </div>
        `;
      }

      return rows.map((u, i) => {
        const medal =
          i === 0 ? "🥇" :
          i === 1 ? "🥈" :
          i === 2 ? "🥉" : `#${i + 1}`;

        const isMe = !!(meId && u.id && meId === u.id);

        return `
          <div class="rowBoard ${isMe ? "me" : ""}">
            <div style="display:flex; align-items:center; gap:12px; min-width:0;">
              <div style="min-width:52px; font-weight:900; color:var(--primary);">${medal}</div>
              <div style="min-width:0;">
                <div style="font-weight:900; color:var(--text); white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">
                  ${escapeHtml(u.name)}
                </div>
                <div style="display:flex; gap:8px; flex-wrap:wrap; margin-top:4px;">
                  <div class="tag">🔥 ${u.streak || 1} дн. стріку</div>
                  ${renderTags(u, mode)}
                </div>
              </div>
            </div>

            <div style="font-weight:900; color:var(--text); white-space:nowrap; text-align:right;">
              ${mode === "accuracy"
                ? `${u.accuracy || 0}%<div style="font-size:11px; font-weight:700; color:var(--text-dim); margin-top:2px;">${u.solved || 0} задач</div>`
                : `${u.xp || 0} XP`}
            </div>
          </div>
        `;
      }).join("");
    }

    async function renderLeaderboard() {
      if (typeof renderSidebarHome === "function") {
  renderSidebarHome();
}
      setActiveView(viewLeaderboard);
      $("breadcrumbs").innerText = "🏆 Рейтинг Академії";

      const listEl = $("leaderboardList");
      if (!listEl) return;

      listEl.innerHTML = `
        <div style="text-align:center; padding:40px 20px; color:var(--text-dim); font-weight:700; font-size:16px;">
          Завантаження рейтингу... ⏳
        </div>
      `;

      try {
        let meId = null;
        let rows = [];
        let classesMap = {};

        if (supa) {
          // Читаємо з подання leaderboard_view: там уже пораховані
          // XP і точність, і немає жодних приватних даних учнів.
          const [{ data: authData }, board] = await Promise.all([
            supa.auth.getUser(),
            supa
              .from("leaderboard_view")
              .select("id, name, xp, streak, accuracy, solved, class_code, class_name, school_name, show_class_in_global, show_school_in_global, show_school_in_class")
          ]);

          meId = authData?.user?.id || null;

          if (board.error) throw board.error;

          rows = (board.data || []).map((r) => ({
            id: r.id,
            name: r.name || "Анонім",
            xp: Number(r.xp || 0),
            streak: Number(r.streak || 1),
            accuracy: Number(r.accuracy || 0),
            solved: Number(r.solved || 0),
            class_code: r.class_code || null,
            class_name: r.class_name || null,
            school_name: r.school_name || null,
            show_class_in_global: !!r.show_class_in_global,
            show_school_in_global: !!r.show_school_in_global,
            show_school_in_class: !!r.show_school_in_class
          }));

          // мапа класів потрібна лише для назви вкладки «мій клас»
          rows.forEach((r) => {
            if (r.class_code && !classesMap[r.class_code]) {
              classesMap[r.class_code] = {
                name: r.class_name,
                school_name: r.school_name,
                show_class_in_global: r.show_class_in_global,
                show_school_in_global: r.show_school_in_global,
                show_school_in_class: r.show_school_in_class
              };
            }
          });

          if (state.user?.role === "local") {
            meId = "local-me";
            rows = rows.concat(normalizeLocalRows());
          }
        } else {
          meId = "local-me";
          rows = normalizeLocalRows();
        }

        const merged = dedupeRows(rows);
        const globalBoard = sortBoard(merged);

        const myClassCode = state.user?.class_code || null;
        const myClassMeta = myClassCode ? classesMap[myClassCode] || {} : {};
        const myClassTitle = myClassMeta.name || (myClassCode ? `Клас ${myClassCode}` : "Мій клас");

        const classBoard = myClassCode
          ? sortBoard(merged.filter((u) => (u.class_code || null) === myClassCode))
          : [];

        const accuracyBoard = sortByAccuracy(merged);

        const hasClassBoard = !!myClassCode;

        listEl.innerHTML = `
          <div style="display:flex; gap:10px; flex-wrap:wrap; margin-bottom:16px;">
            <button id="lbTabGlobal" class="menu-btn active" style="width:auto; padding:10px 16px;">
              🌍 Загальний рейтинг
            </button>
            ${
              hasClassBoard
                ? `
                  <button id="lbTabClass" class="menu-btn" style="width:auto; padding:10px 16px;">
                    🏫 ${escapeHtml(myClassTitle)}
                  </button>
                `
                : ""
            }
            <button id="lbTabAccuracy" class="menu-btn" style="width:auto; padding:10px 16px;">
              🎯 За точністю
            </button>
          </div>

          <div id="leaderboardMeta" class="mutedish tiny" style="margin-bottom:12px;"></div>
          <div id="leaderboardInner"></div>
        `;

        const inner = $("leaderboardInner");
        const meta = $("leaderboardMeta");
        const btnGlobal = $("lbTabGlobal");
        const btnClass = $("lbTabClass");
        const btnAccuracy = $("lbTabAccuracy");

        function activate(which) {
          if (btnGlobal) btnGlobal.classList.toggle("active", which === "global");
          if (btnClass) btnClass.classList.toggle("active", which === "class");
          if (btnAccuracy) btnAccuracy.classList.toggle("active", which === "accuracy");

          if (which === "accuracy") {
            meta.innerHTML = `Відсоток задач, розвʼязаних з 1–3 спроб. ` +
              `У рейтингу — від ${ACCURACY_MIN_TASKS} задач.`;
            inner.innerHTML = renderBoardList(accuracyBoard, meId, "accuracy");
          } else if (which === "class" && hasClassBoard) {
            meta.textContent = `Учнів у рейтингу класу: ${classBoard.length}`;
            inner.innerHTML = renderBoardList(classBoard, meId, "class");
          } else {
            meta.textContent = `Усього учнів у рейтингу: ${globalBoard.length}`;
            inner.innerHTML = renderBoardList(globalBoard, meId, "global");
          }
        }

        if (btnGlobal) btnGlobal.onclick = () => activate("global");
        if (btnClass) btnClass.onclick = () => activate("class");
        if (btnAccuracy) btnAccuracy.onclick = () => activate("accuracy");

        activate("global");
      } catch (e) {
        console.error(e);
        listEl.innerHTML = `
          <div style="text-align:center; padding:40px 20px; color:var(--danger); font-weight:700;">
            Не вдалося завантажити рейтинг.
          </div>
        `;
        toast("Не вдалося завантажити рейтинг");
      }
    }

    return { renderLeaderboard };
  }

  return { create };
})();
