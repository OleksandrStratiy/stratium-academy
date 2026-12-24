window.App = window.App || {};

/**
 * py-errors.js — пояснює помилки початківця в Python.
 * Python у браузері каже лише «bad input», а забуту дужку помічає аж наприкінці програми й показує не той рядок.
 * Тут код читаємо самі й кажемо точно: у якому рядку і чого бракує. Для всіх курсів на Python.
 */
window.App.pyErrors = (function () {
  "use strict";

  const PAIR = { ")": "(", "]": "[", "}": "{" }, BACK = { "(": ")", "[": "]", "{": "}" };
  const BLOCK = ["if", "elif", "else", "for", "while", "def", "class", "try", "except", "finally", "with"];
  const KEYWORDS = [...BLOCK, "import", "from", "return", "break", "continue", "pass", "print"];
  const MODULES = ["pygame", "random", "math", "time", "turtle", "datetime"];
  const GLUE = new Set(["and", "or", "not", "in", "is", "if", "else", "for", "lambda", "as", "import", "from", "return", "yield", "global", "del", "assert", "raise", "async", "await", "nonlocal", ...BLOCK]);
  const BUILTINS = ["print", "input", "range", "len", "int", "str", "float", "bool", "list", "dict", "set", "tuple", "round", "max", "min", "sum", "abs", "sorted", "enumerate", "zip", "type", "True", "False", "None"];
  const INSIDE = { random: ["randint", "choice", "shuffle", "uniform", "sample", "randrange", "random", "choices"], math: ["sqrt", "pi", "sin", "cos", "tan", "ceil", "floor", "pow", "factorial"], time: ["sleep", "time"] };
  const HOME = Object.fromEntries(Object.entries(INSIDE).flatMap(([m, list]) => list.filter((n) => !MODULES.includes(n) && n !== "pow").map((n) => [n, m])));

  const GAP = ["Лишилась прогалина ___", "Заміни ___ на потрібне слово, число чи знак."];

  /** Найсхожіше слово зі списку: «cirle» → «circle». Переставлені сусідні літери — одна помилка: «form» → «from» */
  function closest(word, list) {
    const dist = (a, b) => {
      const d = Array.from({ length: a.length + 1 }, (_, i) => [i]); for (let j = 0; j <= b.length; j++) d[0][j] = j;
      for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) {
        d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] !== b[j - 1]));
        if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
      }
      return d[a.length][b.length];
    };
    const start = list.find((x) => word.length > 3 && x.length > word.length && x.toLowerCase().startsWith(String(word).toLowerCase())); if (start) return start; // «collide» → «colliderect»
    const w = String(word).toLowerCase(), best = list.map((x) => [dist(w, x.toLowerCase()), x]).sort((a, b) => a[0] - b[0])[0];
    return best && best[0] <= Math.max(1, Math.floor(w.length / 3)) ? best[1] : "";
  }

  const UA = /[А-Яа-яЄєІіЇїҐґ]/;

  /** Рядки коду без коментарів, замість тексту в лапках — "". Разом із ними — перша проблема з дужками чи лапками */
  function read(code) {
    const rows = [], stack = []; let triple = "", problem = null;
    const bad = (line, short, help) => { problem = problem || { line, short, help }; };
    code.split("\n").forEach((s, k) => {
      const n = k + 1, depth = stack.length; let t = "", i = 0;
      while (i < s.length) {
        if (triple) { const j = s.indexOf(triple, i); if (j < 0) break; i = j + 3; triple = ""; t += '""'; continue; }
        const c = s[i];
        if (c === "#") break;
        if (/['’ʼ]/.test(c) && UA.test(s[i - 1] || "") && UA.test(s[i + 1] || "")) { t += "ʼ"; i++; continue; } // апостроф у назві: ім’я
        if (c === '"' || c === "'") {
          if (s.startsWith(c.repeat(3), i)) { triple = c.repeat(3); i += 3; continue; }
          let j = i + 1; while (j < s.length && s[j] !== c) j += s[j] === "\\" ? 2 : 1;
          if (j >= s.length) { bad(n, "Не закрито лапки", `Текст починається й закінчується однаковими лапками. Тут відкрито ${c}, а закрити забуто.`); t += '""'; break; }
          t += '""'; i = j + 1; continue;
        }
        if (BACK[c]) stack.push({ c, n });
        else if (PAIR[c]) {
          const top = stack.pop();
          if (!top) bad(n, `Зайва дужка ${c}`, "Скільки дужок відкрито, стільки має бути й закрито.");
          else if (top.c !== PAIR[c]) bad(n, "Дужки не збігаються", `Відкрито ${top.c}, а закрито ${c}. Має бути ${BACK[top.c]}.`);
        } else if (/[“”„«»‘’`]/.test(c) && c !== "ʼ") bad(n, "Лапки не ті", `Python розуміє лише прямі лапки: "текст" або 'текст'.`);
        t += c; i++;
      }
      rows.push({ n, t: t.trim(), pad: /^\s*/.exec(t)[0].replace(/\t/g, "    ").length, depth, after: stack.length, top: stack[stack.length - 1] });
    });
    // Дужку не закрито: наступний рядок починає вже іншу команду або програма скінчилась
    const open = (r) => bad(r.top.n, `Не закрито дужку ${r.top.c}`, `У цьому рядку бракує ${BACK[r.top.c]}. Скільки дужок відкрито, стільки має бути й закрито.`);
    if (!problem) for (let k = 0; k < rows.length && !problem; k++) {
      const r = rows[k]; if (!r.after || !r.t) continue; const next = rows.slice(k + 1).find((x) => x.t);
      if (!next) open(r);
      else if (!/([,([{=+\-*/%<>:\\]|\b(and|or|not|in|if|else|for))$/.test(r.t) && /^[A-Za-z_]/.test(next.t) && !/^(and|or|not|in|is|if|else|for)\b/.test(next.t)) open(r);
    }
    return { rows, problem };
  }

  /** Що в дужках — для пошуку двокрапки й «=» не важить */
  const flat = (t) => { let was; do { was = t; t = t.replace(/\([^()[\]{}]*\)|\[[^()[\]{}]*\]|\{[^()[\]{}]*\}/g, "@"); } while (t !== was); return t; };
  const words = (t) => [...t.matchAll(/""|[\p{L}_][\p{L}\p{N}_]*|\d[\d.]*|[^\s]/gu)].map((m) => m[0]);

  /**
   * Чому Python не може прочитати програму.
   * @param {string} code
   * @returns {{line:number, short:string, help:string, tip:string}|null}
   */
  function syntax(code) {
    const { rows, problem } = read(String(code)); let found = problem;
    const bad = (line, short, help) => { if (!found || line < found.line) found = { line, short, help }; };
    // відступи: рядок випав із блоку, зайвий пробіл або порожньо після двокрапки
    const lines = rows.filter((r) => r.t && !r.depth), pads = [0]; let before = [0]; // before — які відступи були чинні до попереднього рядка
    lines.forEach((r, k) => {
      const prev = lines[k - 1], opens = prev && /:$/.test(prev.t), next = lines[k + 1];
      if (!prev && r.pad) bad(r.n, "Зайвий відступ на початку рядка", "Перша команда програми починається від самого лівого краю.");
      if (opens && r.pad <= prev.pad) bad(r.n, "Після двокрапки потрібен відступ", `Рядок ${r.n} має належати до «${words(prev.t)[0]}», тож постав на його початку 4 пробіли.`);
      else if (!opens && prev && r.pad > prev.pad) {
        // сусіди згори й знизу стоять однаково, а рядок між ними — ні: винен він
        bad(...(before.includes(r.pad) ? [prev.n, "Рядок випав із блоку", `Рядки навколо мають відступ, а цей — ні. Додай на початку пробіли, щоб їх стало ${r.pad}.`] : [r.n, "Зайвий відступ на початку рядка", "Такий відступ буває лише після рядка з двокрапкою."]));
      } else if (!opens && prev && r.pad < prev.pad && !pads.includes(r.pad)) bad(r.n, "Відступ не такий, як у сусідів", `Пробілів на початку ${r.pad}, а вище — ${prev.pad}. В одному блоці їх має бути порівну.`);
      before = pads.slice(); while (pads[pads.length - 1] > r.pad) pads.pop(); if (pads[pads.length - 1] < r.pad) pads.push(r.pad);
      if (!next && /:$/.test(r.t)) bad(r.n, "Після двокрапки нічого немає", "Нижче має бути хоча б один рядок із відступом.");
    });
    for (const r of rows) {
      if (!r.t || (found && found.line <= r.n)) continue;
      if (/___/.test(r.t)) { bad(r.n, ...GAP); continue; }
      const alien = (r.t.replace(/""/g, " ").match(/[\p{L}\p{N}_ʼ]+/gu) || []).find((x) => UA.test(x));
      if (alien && /[A-Za-z]/.test(alien)) { bad(r.n, `У слові ${alien} є українська літера`, `Це ${[...new Set(alien.match(new RegExp(UA, "g")))].map((x) => `«${x}»`).join(", ")}: вона лише схожа на англійську. Перемкни мову й набери слово заново.`); continue; }
      if (alien) { bad(r.n, `Слово ${alien} написане українськими літерами`, "Якщо це текст — візьми його в лапки. Якщо змінна — назви її англійськими літерами: вік → age, ім’я → name."); continue; }
      const f = flat(r.t), w = words(r.t), first = w[0], head = !r.depth && !r.after;
      if (head) {
        if (/^else\s+if\b/.test(f)) { bad(r.n, "У Python пишемо elif", "«else if» тут одне слово: elif."); continue; }
        if (BLOCK.includes(first) && !f.includes(":")) { bad(r.n, "Бракує двокрапки в кінці рядка", `Після ${first} завжди ставимо двокрапку, а нижче — рядки з відступом.`); continue; }
        if (/^(if|elif|while)\b/.test(f) && /[^=!<>:]=(?!=)/.test(f)) { bad(r.n, "Для порівняння потрібні два знаки: ==", "Один знак = кладе значення у змінну, а два — порівнюють."); continue; }
        if (first === "for" && !w.includes("in")) { bad(r.n, "У циклі for бракує слова in", "Пишемо так: for i in range(5):"); continue; }
        if (/(\+|-|\*|\/|%|=|<|>|\.|\b(and|or|not))$/.test(f)) { bad(r.n, "Рядок обірвано", `Після ${w[w.length - 1]} має щось стояти: число, змінна або текст.`); continue; }
        if (first === "print" && w.length > 1 && !/^[(=.,)]$/.test(w[1])) { bad(r.n, "Після print потрібні дужки", "Наприклад: print(\"Привіт\")"); continue; }
        const second = w[1], operand = /^(""|[\p{L}\p{N}_].*)$/u;
        if (/^[A-Za-z_]\w*$/.test(first) && !GLUE.has(first) && !KEYWORDS.includes(first) && second && ((operand.test(second) && !GLUE.has(second)) || (second === ":" && w.length === 2) || (second === "in" && w.length > 2) || ["import", "in"].includes(w[2]))) {
          const like = closest(first, w.includes("import") ? ["from", "import"] : w.includes("in") ? ["for"] : KEYWORDS); if (like) { bad(r.n, `Схоже на описку: ${first}`, `Можливо, ${like}?`); continue; }
        }
      }
      // між двома значеннями в дужках нічого немає: (500 80)
      let level = r.depth;
      for (let k = 0; k < w.length; k++) {
        const a = w[k], b = w[k + 1]; if (BACK[a]) level++; if (PAIR[a]) level--;
        if (!level || !b || GLUE.has(a) || GLUE.has(b)) continue;
        const ends = /^(""|[\p{L}\p{N}_].*|[)\]}])$/u.test(a), starts = /^(""|[\p{L}\p{N}_].*)$/u.test(b);
        if (ends && starts && !(a === '""' && b === '""') && !(/^[fFrRbBuU]$/.test(a) && b === '""')) { bad(r.n, "Бракує коми", `Значення в дужках відділяємо комами. Тут ${a === '""' ? "після тексту" : `після ${a}`} коми немає.`); break; }
      }
    }
    return found ? { tip: "", ...found } : null;
  }

  /** Назви, які є в програмі: змінні, лічильники циклів, функції та їхні параметри */
  function names(code) {
    const list = new Map(), put = (s, n) => String(s).split(",").forEach((x) => { const v = x.trim().replace(/[=:].*$/, "").trim(); if (/^[\p{L}_][\p{L}\p{N}_]*$/u.test(v) && !list.has(v)) list.set(v, n); });
    read(code).rows.forEach(({ t, n }) => {
      let m;
      if ((m = /^([\p{L}\p{N}_,\s]+?)\s*(?:[-+*/%]|\/\/|\*\*)?=(?!=)/u.exec(t))) put(m[1], n);
      for (const x of t.matchAll(/\bfor\s+([\p{L}\p{N}_,\s]+?)\s+in\b/gu)) put(x[1], n);
      if ((m = /^def\s+(\w+)\s*\(([^)]*)/.exec(t))) { put(m[1], n); put(m[2], n); }
      if ((m = /^class\s+(\w+)/.exec(t))) put(m[1], n);
      if ((m = /^(?:from\s+\w+\s+)?import\s+(.+)$/.exec(t))) put(m[1].replace(/[\w.]+\s+as\s+/g, ""), n);
    });
    return list;
  }

  /**
   * Python не знає такої назви: кажемо, чого бракує — import, змінної вище чи правильної літери.
   * @param {string} name
   * @param {string} code
   * @param {number} [line] рядок, де сталася помилка
   */
  function unknown(name, code, line = 0) {
    const say = (short, help = "") => ({ short, help, tip: "" });
    if (/^_{2,}$/.test(name)) return say(...GAP);
    if (MODULES.includes(name)) return say(`Бракує рядка import ${name}`, "Він має стояти на самому початку програми.");
    if (HOME[name]) return say(`Бракує рядка from ${HOME[name]} import ${name}`, "Він має стояти на самому початку програми.");
    const known = names(code), at = known.get(name), twin = [...known.keys(), ...BUILTINS].find((k) => k !== name && k.toLowerCase() === name.toLowerCase());
    if (twin) return say(`Python не знає, що таке ${name}`, `Великі й малі літери — різні: тут має бути ${twin}.`);
    if (at && at === line) return say(`Змінної ${name} ще немає`, `Рядок ${line} бере її старе значення, а його ніхто не дав. Спершу, до циклу, напиши, наприклад: ${name} = 0`);
    if (at && line && at > line) return say(`Змінної ${name} тут ще немає`, `Вона з’являється лише в рядку ${at}. Програма виконується згори вниз, тож створи її раніше.`);
    if (at) return say(`Змінної ${name} ще немає`, "Рядок, де їй дають значення, поки не виконався. Створи її вище.");
    const like = closest(name, [...[...known.keys()].filter((k) => known.get(k) !== line), ...BUILTINS]);
    if (like) return say(`Python не знає, що таке ${name}`, `Можливо, ${like}?`);
    return say(`Python не знає, що таке ${name}`, "Якщо це змінна, спершу дай їй значення. Якщо текст — візьми його в лапки.");
  }

  /**
   * Точне пояснення помилки або null, якщо досить загального.
   * @param {string} error що сказав Python
   * @param {string} code
   * @param {number} [line]
   */
  function explain(error, code, line = 0) {
    const text = String(error || ""); let m;
    if (/SyntaxError|IndentationError/.test(text)) return syntax(code);
    if ((m = /name '([^']+)' is not defined/.exec(text))) return unknown(m[1], code, line);
    if ((m = /No module named '?([\w.]+)/.exec(text))) {
      const like = closest(m[1], MODULES);
      return { short: `Модуля ${m[1]} тут немає`, help: like && like !== m[1] ? `Можливо, ${like}?` : "Програми на порталі працюють у браузері, тож модулі є не всі. На комп’ютері цей модуль може бути.", tip: "" };
    }
    if ((m = /module '(random|math|time)' has no attribute '(\w+)'/.exec(text))) {
      const like = closest(m[2], INSIDE[m[1]]);
      return { short: `У модулі ${m[1]} немає ${m[2]}`, help: like ? `Можливо, ${like}?` : `Є, наприклад: ${INSIDE[m[1]].slice(0, 4).join(", ")}.`, tip: "" };
    }
    return null;
  }

  return { explain, syntax, unknown, closest };
})();
