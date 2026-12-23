window.App = window.App || {};

/**
 * color-dots.js — кольоровий квадратик біля кожного кольору в редакторі.
 * Клац на квадратик — відкривається палітра, і код змінюється сам (як у VS Code).
 */
window.App.colorDots = (function () {
  "use strict";

  /** Імена кольорів CodeMirror позначає як keyword, а коди з решіткою — як atom */
  const isColor = (text, style) =>
    (/^#[0-9a-f]{3,8}$/i.test(text) && /\batom\b/.test(style || "") || /^[a-z]{3,}$/i.test(text) && /\bkeyword\b/.test(style || "")) &&
    !!window.CSS?.supports?.("color", text);

  /** @param {{enabled?:Function, className?:string}} [opts] enabled — чи показувати зараз (у спільному редакторі уроків) */
  function attach(cm, { enabled = () => true, className = "th-dot" } = {}) {
    const ctx = document.createElement("canvas").getContext("2d");
    const hex = (c) => { ctx.fillStyle = "#000"; ctx.fillStyle = c; return ctx.fillStyle; };
    let marks = [], busy = false;
    const draw = () => {
      if (busy) return;
      marks.forEach((m) => m.clear()); marks = [];
      if (!enabled()) return;
      for (let line = 0; line < cm.lineCount(); line++) cm.getLineTokens(line).forEach((t) => {
        if (!isColor(t.string, t.type)) return;
        const i = document.createElement("input");
        let end = t.end;
        i.type = "color"; i.value = hex(t.string); i.className = className; i.title = "Обрати інший колір"; i.tabIndex = -1;
        i.oninput = () => { busy = true; cm.replaceRange(i.value, { line, ch: t.start }, { line, ch: end }); end = t.start + i.value.length; };
        i.onchange = () => { busy = false; draw(); };
        marks.push(cm.setBookmark({ line, ch: t.start }, { widget: i }));
      });
    };
    cm.on("change", draw);
    draw();
    return draw;
  }

  return { isColor, attach };
})();
