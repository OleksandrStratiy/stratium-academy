window.App = window.App || {};

/**
 * task-formats.js — типи задач, крім звичайного «напиши код».
 *
 * У JSON задачі поле format:
 *   "predict" — передбач вивід: code + options + answer, редактора немає
 *   "parsons" — збери з рядків: lines (у правильному порядку), учень переставляє
 *   "fix"     — знайди помилку: starter (зламаний код)
 *   "fill"    — допиши код: starter з пропусками ___
 *   "modify"  — зміни програму: starter (робоча програма, яку треба доробити)
 *   "make"    — напиши сам: лише опис поведінки
 *
 * Для fix / fill / modify / make уся робота — у звичайному редакторі,
 * а перевіряють їх тестові випадки (тип тесту "cases").
 */
window.App.taskFormats = (function () {
  "use strict";

  const LABELS = {
    predict: "🔮 Передбач вивід",
    parsons: "🧩 Збери з рядків",
    fix: "🐞 Знайди помилку",
    fill: "✏️ Допиши код",
    modify: "🔧 Зміни програму",
    make: "🛠️ Напиши сам"
  };

  let predictAnswer = null;

  function label(task) {
    return LABELS[task?.format] || null;
  }

  function esc(s) {
    return String(s ?? "")
      .replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;").replaceAll("'", "&#039;");
  }

  /** Однаковий «випадковий» порядок для задачі — щоб після перезавантаження не стрибав */
  function seededShuffle(items, seedText) {
    let seed = 0;
    for (const ch of String(seedText)) seed = (seed * 31 + ch.charCodeAt(0)) >>> 0;
    const rnd = () => ((seed = (seed * 1103515245 + 12345) >>> 0) / 4294967296);

    const arr = items.slice();
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(rnd() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    // не віддаємо одразу правильний порядок
    if (arr.every((x, i) => x === items[i]) && arr.length > 1) arr.push(arr.shift());
    return arr;
  }

  function ensureStyles() {
    if (document.getElementById("taskFormatStyles")) return;
    const st = document.createElement("style");
    st.id = "taskFormatStyles";
    st.textContent = `
      #taskExtra { margin-top: 14px; padding: 0 14px 14px; }
      #taskExtra:empty { display: none; }
      .tf-code {
        margin: 0 0 14px; padding: 12px 14px; border-radius: 12px;
        background: var(--shade-28); border: 1px solid var(--border);
        font-family: var(--mono); font-size: 14px; line-height: 1.55; white-space: pre; overflow-x: auto;
      }
      .tf-q { font-weight: 800; margin-bottom: 10px; color: var(--text); }
      .tf-options { display: grid; gap: 8px; }
      .tf-option {
        text-align: left; padding: 11px 14px; border-radius: 12px; cursor: pointer;
        border: 1px solid var(--border); background: var(--fill-04);
        color: var(--text); font-family: var(--mono); font-size: 14px; white-space: pre-wrap;
        transition: background .15s, border-color .15s;
      }
      .tf-option:hover { background: rgba(14,165,233,.1); border-color: rgba(14,165,233,.4); }
      .tf-option.right { background: rgba(34,197,94,.14); border-color: rgba(34,197,94,.55); }
      .tf-option.wrong { background: rgba(248,113,113,.12); border-color: rgba(248,113,113,.5); }
      .tf-note { margin-top: 10px; font-size: 13px; color: var(--text-dim); }

      .tf-lines { display: grid; gap: 6px; }
      .tf-line {
        display: flex; align-items: center; gap: 8px; padding: 6px 8px; border-radius: 10px;
        border: 1px solid var(--border); background: var(--fill-04);
      }
      .tf-line.dragging { opacity: .4; }
      .tf-line code { flex: 1; font-family: var(--mono); font-size: 14px; white-space: pre; overflow-x: auto; cursor: grab; }
      .tf-move {
        width: 30px; height: 30px; border-radius: 8px; cursor: pointer; flex: none;
        border: 1px solid var(--border); background: var(--fill-06); color: var(--text);
      }
      .tf-move:disabled { opacity: .3; cursor: default; }
    `;
    document.head.appendChild(st);
  }

  /** «Передбач» займає місце коду, рядки «збери» — місце редактора */
  function host(format) {
    let el = document.getElementById("taskExtra");
    if (!el) {
      el = document.createElement("div");
      el.id = "taskExtra";
    }
    const code = document.querySelector("#view-lesson .code-wrap");
    if (format === "parsons" && code) code.before(el);
    else document.getElementById("wsExtra")?.appendChild(el);
    return el;
  }

  function highlight(box, code, theme, mode = "python") {
    box.classList.add(`cm-s-${theme}`);
    if (window.CodeMirror?.runMode) window.CodeMirror.runMode(code, mode, box);
    else box.textContent = code;
  }

  /**
   * Готує урок під тип задачі.
   * @param {{task:object, done:boolean, solution:string|undefined, cm:object, theme:string, run:Function}} ctx
   */
  function mount({ task, done, solution, cm, theme, run, saveDraft, mode = "python" }) {
    ensureStyles();
    predictAnswer = null;

    const format = task.format || "write";
    const box = host(format);
    box.innerHTML = "";

    const ioRow = document.querySelector("#view-lesson .io-row");
    ioRow?.classList.toggle("is-parsons", format === "parsons");
    document.getElementById("wsExtra")?.classList.toggle("on", format === "predict");

    if (ioRow) ioRow.style.display = format === "predict" ? "none" : "";
    const expected = document.querySelector("#view-lesson .expected-box");
    if (expected) expected.style.display = format === "predict" ? "none" : "";
    cm.setOption("readOnly", format === "parsons" ? "nocursor" : false);
    setTimeout(() => cm.refresh(), 0);

    if (format === "predict") mountPredict(box, task, done, solution, theme, run, cm, mode);
    if (format === "parsons") mountParsons(box, task, cm, saveDraft);
  }

  function mountPredict(box, task, done, solution, theme, run, cm, mode) {
    const options = Array.isArray(task.options) ? task.options : [];
    const answer = String(task.answer ?? "");
    const shown = seededShuffle(options, task.id);

    box.innerHTML = `
      <pre class="tf-code"></pre>
      <div class="tf-q">${esc(task.question || "Що виведе ця програма?")}</div>
      <div class="tf-options">
        ${shown.map((o) => `<button type="button" class="tf-option" data-opt="${esc(o)}">${esc(o)}</button>`).join("")}
      </div>
      <div class="tf-note"></div>
      <div class="tf-page" style="margin-top:12px"></div>
    `;
    highlight(box.querySelector(".tf-code"), String(task.code || ""), theme, mode);

    const note = box.querySelector(".tf-note");
    const buttons = [...box.querySelectorAll(".tf-option")];

    const showRight = () => {
      buttons.forEach((b) => b.classList.toggle("right", b.dataset.opt === answer));
      if (task.explain) note.innerHTML = `💡 ${task.explain}`;
      // У веб-курсі показуємо й саму сторінку: ось що зробив браузер
      if (mode === "htmlmixed") window.App.webRunner?.showSample(box.querySelector(".tf-page"), String(task.code || ""), "Ось що показує браузер");
    };

    if (done) showRight();

    buttons.forEach((btn) => {
      btn.onclick = () => {
        const choice = btn.dataset.opt;
        predictAnswer = choice;
        cm.setValue(choice);   // так вибір збережеться як рішення

        if (choice === answer) {
          showRight();
        } else {
          btn.classList.add("wrong");
          note.textContent = `Ні, не так. Прочитай код рядок за рядком, ніби ти — ${mode === "python" ? "Python" : mode === "htmlmixed" ? "браузер" : "комп’ютер"}.`;
        }
        run();
      };
    });

    // збережене рішення — це вибрана відповідь
    if (done && solution) predictAnswer = solution;
  }

  function mountParsons(box, task, cm, saveDraft) {
    const lines = Array.isArray(task.lines) ? task.lines : [];

    // відновлюємо порядок з чернетки, якщо це та сама перестановка
    const saved = String(cm.getValue() || "").split("\n");
    const isPermutation = saved.length === lines.length &&
      saved.slice().sort().join("\n") === lines.slice().sort().join("\n");

    let order = isPermutation ? saved : seededShuffle(lines, task.id);

    box.innerHTML = `
      <div class="tf-q">Переставляй рядки кнопками ▲ ▼ або перетягуй, а потім натисни «Запустити».</div>
      <div class="tf-lines"></div>
    `;
    const list = box.querySelector(".tf-lines");

    const sync = () => {
      cm.setValue(order.join("\n"));
      saveDraft?.(order.join("\n"));
      render();
    };

    let dragFrom = null;

    function render() {
      list.innerHTML = order.map((line, i) => `
        <div class="tf-line" draggable="true" data-i="${i}">
          <button type="button" class="tf-move" data-up="${i}" ${i === 0 ? "disabled" : ""} aria-label="Вище">▲</button>
          <button type="button" class="tf-move" data-down="${i}" ${i === order.length - 1 ? "disabled" : ""} aria-label="Нижче">▼</button>
          <code>${esc(line)}</code>
        </div>
      `).join("");

      list.querySelectorAll("[data-up]").forEach((b) => {
        b.onclick = () => { const i = +b.dataset.up; [order[i - 1], order[i]] = [order[i], order[i - 1]]; sync(); };
      });
      list.querySelectorAll("[data-down]").forEach((b) => {
        b.onclick = () => { const i = +b.dataset.down; [order[i + 1], order[i]] = [order[i], order[i + 1]]; sync(); };
      });
      list.querySelectorAll(".tf-line").forEach((row) => {
        row.addEventListener("dragstart", () => { dragFrom = +row.dataset.i; row.classList.add("dragging"); });
        row.addEventListener("dragend", () => row.classList.remove("dragging"));
        row.addEventListener("dragover", (e) => e.preventDefault());
        row.addEventListener("drop", (e) => {
          e.preventDefault();
          const to = +row.dataset.i;
          if (dragFrom == null || dragFrom === to) return;
          const [moved] = order.splice(dragFrom, 1);
          order.splice(to, 0, moved);
          dragFrom = null;
          sync();
        });
      });
    }

    if (!isPermutation) cm.setValue(order.join("\n"));
    render();
  }

  return {
    LABELS,
    label,
    mount,
    currentAnswer: () => predictAnswer
  };
})();
