window.App = window.App || {};

/**
 * css-lint.js — чому CSS «мовчить».
 *
 * Браузер не повідомляє про помилки в стилях: зіпсований рядок просто не діє.
 * Тут ми шукаємо типові описки в <style> і пояснюємо їх людською мовою.
 * Показуємо лише після невдалої перевірки, щоб не підказувати наперед.
 */
window.App.cssLint = (function () {
  "use strict";

  const known = (p) => p.startsWith("--") || CSS.supports(p, "inherit");
  const SIZE = /^(font-size|width|max-width|min-width|height|letter-spacing|border-radius|padding|margin)(-|$)/;

  /**
   * @param {string} code  увесь код сторінки
   * @param {Document} doc намальована сторінка (щоб перевірити, чи селектор когось знаходить)
   * @returns {{line:number, text:string}[]}
   */
  function check(code, doc) {
    const found = [];
    const lineAt = (i) => code.slice(0, i).split("\n").length;
    const add = (i, text) => found.push({ line: lineAt(i), text });

    const blocks = [...code.matchAll(/<style[^>]*>([\s\S]*?)(<\/style>|$)/gi)];
    if (!blocks.length && /[a-z0-9.#]\s*\{[^{}]*:[^{}]*\}/i.test(code)) {
      add(code.search(/[a-z0-9.#]\s*\{/i), "Правило CSS стоїть поза тегом <style>. Поклади його між <style> і </style>.");
    }

    blocks.forEach((m) => {
      const start = m.index + m[0].indexOf(">") + 1;
      // Нотатки замінюємо пробілами, щоб не збити номери рядків
      const css = m[1].replace(/\/\*[\s\S]*?(\*\/|$)/g, (x) => x.replace(/[^\n]/g, " "));
      if (!m[2]) add(m.index, "Тег <style> не закрито. Допиши </style>.");

      let i = 0;
      while (i < css.length) {
        const open = css.indexOf("{", i);
        const rest = css.slice(i);
        if (open < 0) {
          const extra = rest.search(/\S/);
          if (extra >= 0) add(start + i + extra, rest.trim().startsWith("}") ? "Зайва дужка }." : `Після «${rest.trim().split(/\s/)[0]}» немає дужки {.`);
          break;
        }
        const selRaw = css.slice(i, open), sel = selRaw.trim(), selAt = start + i + Math.max(0, selRaw.search(/\S/));
        if (sel.startsWith("@")) {   // @media та подібне — для старших рівнів, не розбираємо
          let d = 1, k = open + 1;
          while (k < css.length && d) { if (css[k] === "{") d++; if (css[k] === "}") d--; k++; }
          i = k; continue;
        }

        let close = css.indexOf("}", open);
        const nested = css.indexOf("{", open + 1);
        if (close < 0 || (nested >= 0 && nested < close)) {
          add(selAt, `Правило для «${sel}» не закрито. Допиши дужку }.`);
          if (close < 0 && nested < 0) close = css.length;
          else if (nested >= 0) close = css.lastIndexOf("\n", nested);
          if (close <= open) close = nested;
        }
        selector(sel, selAt);
        declarations(css.slice(open + 1, close), start + open + 1);
        i = css[close] === "}" ? close + 1 : close + (css[close] === "{" ? 1 : 0);
        if (i <= open) break;
      }
    });

    function selector(sel, at) {
      if (!sel) { add(at, "Перед дужкою { немає селектора: незрозуміло, кого фарбувати."); return; }
      sel.split(",").forEach((part) => {
        const s = part.trim(), plain = s.replace(/::?[a-z-]+(\([^)]*\))?/gi, "").trim() || "*";
        try {
          if (doc.querySelector(plain)) return;
        } catch { add(at, `Незрозумілий селектор «${s}».`); return; }
        if (/^[a-z][\w-]*$/i.test(s)) {
          if (doc.querySelector(`.${s}`)) return add(at, `«${s}» — це клас. У CSS перед ним потрібна крапка: .${s}`);
          if (doc.getElementById(s)) return add(at, `«${s}» — це id. У CSS перед ним потрібна решітка: #${s}`);
        }
        const name = s.replace(/^[.#]/, "");
        if (s.startsWith(".") && [...doc.querySelectorAll("[class]")].some((e) => e.getAttribute("class").split(/\s+/).includes(s))) {
          return add(at, `У HTML клас пишуть без крапки: class="${name}"`);
        }
        add(at, `Селектор «${s}» нікого не знайшов на сторінці. Звір його з HTML літера в літеру.`);
      });
    }

    function declarations(text, base) {
      let pos = 0;
      text.split(";").forEach((chunk) => {
        const at = base + pos + Math.max(0, chunk.search(/\S/)), s = chunk.trim();
        pos += chunk.length + 1;
        if (!s) return;
        const missed = s.match(/^([^\n]*\S)[ \t]*\n\s*[a-z-]+[ \t]*:/i);
        if (missed) { add(at, `У кінці рядка «${missed[1]}» бракує крапки з комою. Тому не діє і наступний рядок.`); return; }
        const k = s.indexOf(":");
        if (k < 0) { add(at, `У рядку «${s.split("\n")[0]}» немає двокрапки після назви.`); return; }
        const prop = s.slice(0, k).trim().toLowerCase(), value = s.slice(k + 1).replace(/!\s*important/i, "").trim();
        if (!known(prop)) { add(at, `Властивості «${prop}» не буває. Пошукай описку.`); return; }
        if (!value) { add(at, `Після «${prop}:» немає значення.`); return; }
        if (CSS.supports(prop, value)) return;
        if (/\d\s+(px|%|deg|s)\b/.test(value)) add(at, `«${value}»: одиницю пишемо впритул до числа, без пробілу.`);
        else if (/^\d+(\.\d+)?$/.test(value) && SIZE.test(prop)) add(at, `Після числа ${value} бракує px.`);
        else if (/^[0-9a-f]{6}$/i.test(value)) add(at, `Перед кодом кольору потрібна решітка: #${value}`);
        else if (/^".*"$|^'.*'$/.test(value)) add(at, `Значення ${value} пишемо без лапок.`);
        else add(at, `Значення «${value}» не підходить для ${prop}. Пошукай описку.`);
      });
    }

    return found;
  }

  return { check };
})();
