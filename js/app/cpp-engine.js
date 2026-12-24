window.App = window.App || {};

/**
 * cpp-engine.js — C++ у браузері, без сервера й без інтернету.
 *
 * Програма учня → слова → дерево → JavaScript → виконання.
 * Поводиться як справжній компілятор на шкільній частині мови:
 * int на 32 біти, ділення цілих, char як число, порожні рядки після cin тощо.
 * А ще каже по-людськи, що не так: де бракує «;», яка змінна без значення,
 * де вийшли за межі масиву, де число не влізло в int.
 *
 * Уміє: типи int, long long, unsigned, double, float, char, bool, string, auto, const;
 * масиви й vector (також двовимірні), функції з & і рекурсією, if, switch, for, while,
 * do-while, for (x : v), cin, getline, cout, setprecision, setw, printf, scanf,
 * math і algorithm (sort, reverse, min, max, swap, count, find…).
 * Поки не вміє: struct, class, вказівники, map, set — чесно про це каже.
 *
 * window.App.cpp.run(code, { input, onOutput, askLine, limitMs, stopped })
 */
window.App.cpp = (function () {
  "use strict";

  // =========================================================
  // ПОМИЛКИ
  // =========================================================
  class CppError extends Error {
    constructor(line, short, help = "", tip = "", raw = "") {
      super(raw || short);
      Object.assign(this, { line, short, help, tip });
    }
  }
  const fail = (line, short, help, tip, raw) => { throw new CppError(line, short, help, tip, raw); };

  /** Схоже слово: cuot → cout */
  function similar(word, list) {
    let best = null, bd = word.length < 4 ? 2 : 3;
    for (const w of list) {
      if (w === word) continue;
      if (w.toLowerCase() === word.toLowerCase()) return w;
      const d = distance(word.toLowerCase(), w.toLowerCase());
      if (d < bd && d < w.length - 1) { bd = d; best = w; }
    }
    return best;
  }
  function distance(a, b) { // з перестановкою сусідніх літер
    const m = a.length, n = b.length, d = Array.from({ length: m + 1 }, (_, i) => [i, ...Array(n).fill(0)]);
    for (let j = 1; j <= n; j++) d[0][j] = j;
    for (let i = 1; i <= m; i++) for (let j = 1; j <= n; j++) {
      const c = a[i - 1] === b[j - 1] ? 0 : 1;
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + c);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
    }
    return d[m][n];
  }

  // =========================================================
  // СЛОВА (лексер)
  // =========================================================
  const KEYWORDS = new Set("int long short unsigned signed double float char bool void auto const constexpr static if else for while do switch case default break continue return true false using namespace typedef struct class new delete public private template typename enum sizeof goto nullptr operator".split(" "));
  const OPS = ["<<=", ">>=", "...", "->", "::", "++", "--", "<<", ">>", "<=", ">=", "==", "!=", "&&", "||", "+=", "-=", "*=", "/=", "%=", "&=", "|=", "^=",
    "+", "-", "*", "/", "%", "=", "<", ">", "!", "&", "|", "^", "~", "?", ":", ";", ",", ".", "(", ")", "[", "]", "{", "}"];
  const HEADERS = "iostream cmath string vector algorithm iomanip cstdio cstdlib ctime climits numeric cstring cctype math.h stdio.h stdlib.h string.h time.h limits map set queue stack deque utility fstream sstream random chrono array bits/stdc++.h windows.h conio.h functional unordered_map unordered_set list tuple cassert limits.h ctype.h".split(" ");
  const LOOKS = { "а": "a", "е": "e", "і": "i", "о": "o", "р": "p", "с": "c", "у": "y", "х": "x", "к": "k", "м": "m", "т": "t", "в": "b", "н": "h", "А": "A", "В": "B", "Е": "E", "І": "I", "К": "K", "М": "M", "Н": "H", "О": "O", "Р": "P", "С": "C", "Т": "T", "Х": "X" };
  const ESC = { n: "\n", t: "\t", r: "\r", 0: "\0", "\\": "\\", "'": "'", '"': '"', a: "\x07", b: "\b", f: "\f", v: "\v", "?": "?" };
  const utf8 = new TextEncoder();
  /** C++ тримає текст байтами: «Ї» — це два символи char. Робимо так само. */
  const bytes = (s) => /^[\x00-\x7f]*$/.test(s) ? s : Array.from(utf8.encode(s), (b) => String.fromCharCode(b)).join("");

  function lex(src) {
    const out = [], heads = [], defs = new Map();
    let i = 0, line = 1;
    const s = String(src).replace(/\r\n?/g, "\n");
    const push = (t, v, extra) => out.push({ t, v, line, ...extra });
    while (i < s.length) {
      const c = s[i];
      if (c === "\n") { line++; i++; continue; }
      if (/\s/.test(c)) { i++; continue; }
      if (s.startsWith("//", i)) { while (i < s.length && s[i] !== "\n") i++; continue; }
      if (s.startsWith("/*", i)) {
        const e = s.indexOf("*/", i + 2);
        if (e < 0) fail(line, "Коментар /* не закрито", "Компілятор вважає коментарем усе до кінця програми.", "Постав */ там, де коментар закінчується.");
        line += s.slice(i, e).split("\n").length - 1; i = e + 2; continue;
      }
      if (c === "#") {
        let e = s.indexOf("\n", i); if (e < 0) e = s.length;
        directive(s.slice(i, e).replace(/\/\/.*$/, "").trim(), line, heads, defs);
        i = e; continue;
      }
      if (/[A-Za-z_]/.test(c)) {
        const m = /^[A-Za-z_]\w*/.exec(s.slice(i, i + 200))[0];
        if (/[\u0400-\u04FF]/.test(s[i + m.length] || "")) cyrillic(s, i, line);
        i += m.length;
        if (/^_{3,}$/.test(m)) fail(line, "Тут іще є пропуск ___", "", "Заміни його на потрібний код.");
        if (defs.has(m)) defs.get(m).forEach((t) => out.push({ ...t, line }));
        else if (m === "and") push("op", "&&"); else if (m === "or") push("op", "||"); else if (m === "not") push("op", "!");
        else push(KEYWORDS.has(m) ? "kw" : "id", m);
        continue;
      }
      if (/\d/.test(c) || (c === "." && /\d/.test(s[i + 1] || ""))) {
        const m = /^(0[xX][\da-fA-F']+|0[bB][01']+|(?:\d[\d']*)?\.?\d*(?:[eE][+-]?\d+)?)([a-zA-Z_]\w*)?/.exec(s.slice(i, i + 100));
        const body = m[1].replace(/'/g, ""), suf = (m[2] || "").toLowerCase();
        i += m[0].length;
        if (suf && !/^(u|l|ll|ul|ull|lu|llu|f)$/.test(suf)) fail(line, `Незрозуміле слово «${m[0]}»`, "Назва змінної не може починатися з цифри.", "Постав літеру першою: наприклад, a1 замість 1a.");
        if (/[.eE]/.test(body) && !/^0[xX]/.test(body)) push("flt", Number(body), { float: suf === "f" });
        else {
          const v = /^0\d+$/.test(body) ? (/[89]/.test(body) ? fail(line, `Число «${body}» почато з нуля`, "Числа, що починаються з 0, C++ читає у вісімковій системі, а там немає цифр 8 і 9.", "Прибери нуль на початку.") : BigInt("0o" + body.slice(1))) : BigInt(body);
          if (v > 18446744073709551615n) fail(line, "Число занадто велике", "Воно не вміщається навіть у long long.");
          push("int", v, { suf });
        }
        continue;
      }
      if (c === '"' || c === "'") {
        let j = i + 1, v = "";
        while (j < s.length && s[j] !== c && s[j] !== "\n") {
          if (s[j] === "\\") {
            const e = s[j + 1];
            if (e === "x") { const h = /^[\da-fA-F]{1,2}/.exec(s.slice(j + 2)); v += String.fromCharCode(parseInt(h?.[0] || "0", 16)); j += 2 + (h?.[0].length || 0); continue; }
            v += ESC[e] ?? e; j += 2; continue;
          }
          v += s[j++];
        }
        if (s[j] !== c) fail(line, c === '"' ? "Текст не закрито лапками" : "Символ не закрито лапкою", "Лапки мають бути з обох боків тексту.", `Постав ${c} у кінці.`);
        i = j + 1;
        if (c === '"') { push("str", bytes(v)); continue; }
        const b = bytes(v);
        if (!v) fail(line, "Порожні одинарні лапки", "В одинарних лапках має бути рівно один символ.", "Для порожнього тексту бери подвійні лапки: \"\".");
        if (b.length > 1) fail(line, v.length > 1 ? `Текст '${v}' в одинарних лапках` : `Символ '${v}' не вміщається в char`, "В одинарних лапках C++ чекає рівно один символ: 'a'.", v.length > 1 ? `Візьми текст у подвійні лапки: "${v}".` : "Українські літери тримай у string, у подвійних лапках.");
        push("chr", b.charCodeAt(0) << 24 >> 24);
        continue;
      }
      if (/[\u0400-\u04FF]/.test(c)) cyrillic(s, i, line);
      if (/[“”„«»]/.test(c)) fail(line, `Не ті лапки: ${c}`, "C++ розуміє лише прямі лапки.", 'Набери " з клавіатури.');
      if (/[‘’`ʼ]/.test(c)) fail(line, `Не та лапка: ${c}`, "C++ розуміє лише прямі лапки.", "Набери ' з клавіатури.");
      if (/[–—−]/.test(c)) fail(line, "Довге тире замість мінуса", "Мабуть, код скопійовано з документа.", "Набери звичайний мінус: -");
      const op = OPS.find((o) => s.startsWith(o, i));
      if (!op) fail(line, `Незрозумілий символ «${c}»`, "У C++ такого символу немає.", "Прибери його або візьми текст у лапки.");
      push("op", op); i += op.length;
    }
    push("eof", "кінець програми");
    return { tokens: out, heads };
  }
  function cyrillic(s, i, line) {
    let a = i; while (a > 0 && /[\w\u0400-\u04FF]/.test(s[a - 1])) a--;
    const w = /^[\w\u0400-\u04FF]+/.exec(s.slice(a))[0];
    const lat = [...w].map((ch) => LOOKS[ch] || ch).join("");
    const twin = /^[\x00-\x7f]+$/.test(lat);
    fail(line, `Українські літери в коді: «${w}»`, twin && /[A-Za-z]/.test(w) ? "Одна з літер набрана українською, хоч і схожа на англійську." : "Команди й назви змінних у C++ пишуть лише англійськими літерами.",
      twin ? `Перемкни клавіатуру й набери слово знову: ${lat}.` : "Українською можна писати в лапках і в коментарях.");
  }
  function directive(text, line, heads, defs) {
    const inc = /^#\s*include\s*(.*)$/.exec(text);
    if (inc) {
      const m = /^[<"]\s*([\w./+]+)\s*[>"]$/.exec(inc[1]);
      if (!m) fail(line, "Не так підключено бібліотеку", "Назву бібліотеки беруть у кутові дужки.", `Правильно: #include <${/[\w./+]+/.exec(inc[1])?.[0] || "iostream"}>`);
      if (!HEADERS.includes(m[1])) { const s = similar(m[1], HEADERS); fail(line, `Немає бібліотеки «${m[1]}»`, "Перевір, чи правильно написано назву.", s ? `Може, це <${s}>?` : ""); }
      heads.push(m[1]); return;
    }
    const def = /^#\s*define\s+([A-Za-z_]\w*)(\(?)\s*(.*)$/.exec(text);
    if (def) {
      if (def[2]) fail(line, "Макроси з дужками портал поки не виконує", "", "Напиши замість нього звичайну функцію.");
      defs.set(def[1], lex(def[3]).tokens.slice(0, -1)); return;
    }
    if (/^#\s*(pragma|ifdef|ifndef|endif|undef)/.test(text)) return;
    const w = /^#\s*(\w*)/.exec(text)[1], near = similar(w, ["include", "define"]);
    fail(line, `Незрозуміла команда «#${w}»`, "Після # очікується include.", near ? `Може, #${near}?` : "Правильно: #include <iostream>");
  }

  // =========================================================
  // ТИПИ
  // =========================================================
  const T = Object.fromEntries("void bool char short int uint ll ull float double string cstr ostream istream manip null".split(" ").map((k) => [k, { k }]));
  const vec = (of) => ({ k: "vector", of }), arr = (of, n) => ({ k: "arr", of, n }), iter = (of) => ({ k: "iter", of });
  const RANK = { bool: 1, char: 1, short: 1, int: 2, uint: 3, ll: 4, ull: 5, float: 6, double: 7 };
  const isNum = (t) => t.k in RANK, isBig = (t) => t.k === "ll" || t.k === "ull", isFlt = (t) => t.k === "double" || t.k === "float", isInt = (t) => isNum(t) && !isFlt(t);
  const isText = (t) => t.k === "string" || t.k === "cstr", isBox = (t) => t.k === "vector" || t.k === "arr";
  const NAME = { ll: "long long", uint: "unsigned int", ull: "unsigned long long", cstr: "текст у лапках", ostream: "cout", istream: "cin", iter: "ітератор", fn: "функція", init: "список {…}", manip: "endl" };
  const tn = (t) => t.k === "vector" ? `vector<${tn(t.of)}>` : t.k === "arr" ? `масив ${tn(t.of)}` : NAME[t.k] || t.k;
  const same = (a, b) => a.k === b.k && (!a.of || same(a.of, b.of));
  const LATER = new Set("map set pair queue stack deque unordered_map unordered_set priority_queue list tuple array multiset multimap ifstream ofstream stringstream".split(" "));

  // =========================================================
  // ДЕРЕВО (парсер)
  // =========================================================
  const STD = "cout cin cerr endl string vector sort reverse min max swap abs sqrt pow round floor ceil getline setprecision fixed setw setfill to_string stoi stoll stod count find accumulate max_element min_element fill greater less size_t boolalpha left right isdigit isalpha toupper tolower gcd lcm fabs".split(" ");

  class Parser {
    constructor(tokens) { this.k = tokens; this.i = 0; this.types = new Map(); this.usingStd = false; this.stds = new Set(); this.notes = []; }
    get c() { return this.k[this.i]; }
    get prev() { return this.k[this.i - 1] || this.k[0]; }
    at(v, o = 0) { const t = this.k[this.i + o]; return t && (t.t === "op" || t.t === "kw") && t.v === v; }
    id(v, o = 0) { const t = this.k[this.i + o]; return t?.t === "id" && (v === undefined || t.v === v); }
    eat(v) { if (this.at(v)) { this.i++; return true; } return false; }
    show(t = this.c) { return t.t === "eof" ? "кінець програми" : t.t === "str" ? "текст у лапках" : t.t === "chr" ? "символ" : `«${t.v}»`; }
    note(line, text) { this.notes.push({ line, text }); }

    need(v, where = "") {
      if (this.eat(v)) return;
      const names = { ")": "закривної дужки )", "(": "відкривної дужки (", "]": "закривної дужки ]", "}": "закривної дужки }", "{": "відкривної дужки {", ":": "двокрапки :" };
      fail(this.prev.line, `Бракує ${names[v] || v}`, where || `Після ${this.show(this.prev)} компілятор чекав ${v}, а побачив ${this.show()}.`, `Додай ${v} у рядку ${this.prev.line}.`);
    }

    semi() {
      if (this.eat(";")) return;
      const p = this.prev, n = this.c;
      if (n.t === "op" && n.v === ")") fail(n.line, "Зайва дужка )", "Закривних дужок більше, ніж відкривних.", "Порахуй дужки в цьому рядку.");
      if (n.line === p.line && n.t !== "op" && n.t !== "eof" && this.stream) {
        const [name, op] = this.stream;
        fail(n.line, `Бракує ${op} перед ${this.show()}`, `У ${name} кожна частина відділяється знаком ${op}.`, `Постав ${op} перед ${this.show()}.`);
      }
      if (n.line === p.line && n.t === "op" && n.v !== "}") fail(n.line, `Незрозумілий знак ${this.show()}`, `Після ${this.show(p)} він тут не підходить.`, "Перевір цей рядок: можливо, бракує лапки, дужки чи знака.");
      fail(p.line, "Бракує крапки з комою", "Кожна команда в C++ закінчується знаком ;", `Постав ; у кінці рядка ${p.line}.`);
    }

    // ---------- типи ----------
    typeStart(o = 0) {
      let t = this.k[this.i + o];
      if (!t) return false;
      if (t.t === "id" && t.v === "std" && this.at("::", o + 1)) { t = this.k[this.i + o + 2]; if (t.t !== "id") return false; }
      if (t.t === "kw") return /^(int|long|short|unsigned|signed|double|float|char|bool|void|auto|const|constexpr|static)$/.test(t.v);
      return t.t === "id" && (t.v === "string" || t.v === "vector" || t.v === "size_t" || this.types.has(t.v) || (LATER.has(t.v) && this.k[this.i + o + 1]?.v === "<"));
    }
    type() {
      let isConst = false, isStatic = false, base = null, u = false, longs = 0, short = false, any = false;
      for (;;) {
        const t = this.c;
        if (t.t === "kw" && /^(const|constexpr)$/.test(t.v)) { isConst = true; this.i++; continue; }
        if (this.eat("static")) { isStatic = true; continue; }
        if (base && t.t === "kw" && /^(int|long|double|float|char|bool)$/.test(t.v)) fail(t.line, "Два типи поспіль", `Після ${tn(base)} зайве слово ${t.v}.`, "Залиш один тип.");
        if (base) break;
        if (this.eat("unsigned")) { u = any = true; continue; }
        if (this.eat("signed")) { any = true; continue; }
        if (this.eat("short")) { short = any = true; continue; }
        if (this.at("long")) { this.i++; longs++; any = true; continue; }
        if (this.eat("int")) { any = true; continue; }
        if (this.at("double")) { this.i++; base = T.double; continue; }
        if (!any && !base) {
          if (t.t === "kw" && /^(float|char|bool|void|auto)$/.test(t.v)) { this.i++; base = t.v === "auto" ? { k: "auto" } : T[t.v]; continue; }
          if (t.t === "id" && t.v === "std" && this.at("::", 1)) { this.i += 2; this.stdOk = true; continue; }
          if (t.t === "id") {
            if (this.types.has(t.v)) { this.i++; base = this.types.get(t.v); continue; }
            if (t.v === "string") { this.std("string", t); this.i++; base = T.string; continue; }
            if (t.v === "size_t") { this.i++; base = T.ull; continue; }
            if (t.v === "vector") {
              this.std("vector", t);
              if (this.heads && !["vector", "bits/stdc++.h", "algorithm", "functional", "queue", "stack", "random", "regex"].some((h) => this.heads.includes(h))) fail(t.line, "Компілятор не знає, що таке vector", "Він живе в бібліотеці vector.", "Додай на самому початку: #include <vector>"); this.i++;
              if (!this.eat("<")) fail(t.line, "Не вказано, що зберігає vector", "Після vector у кутових дужках пишуть тип.", "Наприклад: vector<int> a(n);");
              const of = this.type(); this.angle(); base = vec(of.t); continue;
            }
            if (LATER.has(t.v)) fail(t.line, `«${t.v}» портал поки не вміє`, "Це справжній тип C++, але тут його ще немає.", "Спробуй обійтись масивом або vector.");
          }
        }
        break;
      }
      let t = base;
      if (any && !base) t = longs ? (u ? T.ull : T.ll) : short ? T.short : u ? T.uint : T.int;
      if (!t) fail(this.c.line, `Очікується тип, а тут ${this.show()}`, "", "Наприклад: int, double, string.");
      if (this.eat("const")) isConst = true;
      return { t, isConst, isStatic };
    }
    angle() { // vector<vector<int>> — два > злиплися в >>
      if (this.eat(">")) return;
      if (this.at(">>")) { this.k[this.i] = { ...this.c, v: ">" }; return; }
      fail(this.c.line, "Бракує закривної дужки >", "Тип у vector беруть у кутові дужки з обох боків.", "Наприклад: vector<int>");
    }
    std(name, t) {
      if (this.stdOk) { this.stdOk = false; return; }
      if (!this.usingStd) fail(t.line, `Компілятор не знає, що таке ${name}`, `${name} належить до стандартної бібліотеки std.`, "Додай нагорі рядок: using namespace std;");
    }

    // ---------- програма ----------
    program() {
      const items = [];
      while (this.c.t !== "eof") {
        const t = this.c;
        if (this.eat(";")) continue;
        if (this.at("using")) {
          this.i++;
          if (this.eat("namespace")) { if (!this.id("std")) fail(t.line, "Після namespace має бути std", "", "Правильно: using namespace std;"); this.i++; this.usingStd = true; this.semi(); continue; }
          if (this.id("std")) { this.i += 2; if (this.id()) { this.stds.add(this.c.v); if (this.c.v === "string" || this.c.v === "vector") this.usingStd = true; } this.i++; this.semi(); continue; }
          const name = this.c.v; if (similar(name, ["namespace"]) && !this.at("=", 1)) fail(t.line, `Незрозуміле слово «${name}»`, "", "Правильно: using namespace std;");
          this.i++; this.need("="); this.types.set(name, this.type().t); this.semi(); continue;
        }
        if (this.eat("typedef")) { const ty = this.type(); this.types.set(this.c.v, ty.t); this.i++; this.semi(); continue; }
        if (this.at("struct") || this.at("class") || this.at("template") || this.at("enum")) fail(t.line, `«${t.v}» портал поки не вміє`, "Це справжня можливість C++, але тут її ще немає.", "Розв’яжи задачу зі звичайними змінними, масивами й функціями.");
        if (this.at("}")) fail(t.line, "Зайва дужка }", "Закривних дужок більше, ніж відкривних.", "Кожна { має свою }. Порахуй їх.");
        if (this.id("main") && this.at("(", 1)) fail(t.line, "Перед main() немає типу", "Головна функція завжди повертає ціле число.", "Правильно: int main()");
        if (this.id("include")) fail(t.line, "Перед include бракує #", "", "Правильно: #include <iostream>");
        if (!this.typeStart()) {
          const near = t.t === "id" && similar(t.v, ["int", "using", "void", "double", "string"]);
          if (near) fail(t.line, `Незрозуміле слово «${t.v}»`, "", `Може, ${near}?`);
          fail(t.line, `Команда поза main(): ${this.show()}`, "Усі команди програми пишуть усередині фігурних дужок main().", "Перенеси цей рядок між { та }. Перевір, чи не зайва } вище.");
        }
        items.push(...this.topDecl());
      }
      return items;
    }
    topDecl() {
      const line = this.c.line, ty = this.type();
      if (this.at("*")) this.pointer();
      if ((this.id() || this.at("&")) && (this.at("(", 1) || this.at("(", 2)) && !this.varCall()) {
        if (this.eat("&")) fail(line, "Функція не може повертати посилання", "Портал цього поки не вміє.");
        const name = this.c.v; this.i++;
        return [this.func(name, ty.t, line)];
      }
      const list = this.declarators(ty, line, true); this.semi(); return [{ n: "decl", list, line, global: true }];
    }
    varCall() { // vector<int> a(100); — змінна, а не функція
      const o = this.at("(", 1) ? 2 : 3, n = this.k[this.i + o];
      return !(n.v === ")" || this.typeStart(o));
    }
    pointer() { fail(this.c.line, "Вказівники портал поки не вміє", "Зірочка після типу означає вказівник.", "Для зміни змінної у функції бери посилання: int &x."); }
    func(name, ret, line) {
      this.need("("); const params = [];
      if (name === "main" && this.at("int")) while (!this.at(")") && this.c.t !== "eof") this.i++; // int main(int argc, char* argv[])
      if (this.at("void") && this.at(")", 1)) this.i++;
      while (!this.at(")")) {
        const l = this.c.line;
        if (!this.typeStart()) fail(l, `Параметр ${this.show()} без типу`, "Перед кожним параметром функції пишуть його тип.", "Наприклад: int f(int a, int b)");
        const ty = this.type(); if (this.at("*")) this.pointer();
        const ref = this.eat("&"); let t = ty.t, pn = null, def = null;
        if (this.id()) { pn = this.c.v; this.i++; }
        const dims = []; while (this.eat("[")) { dims.push(this.at("]") ? null : this.expr()); this.need("]"); }
        dims.reverse().forEach((d) => { t = arr(t, d); });
        if (this.eat("=")) def = this.assign();
        params.push({ name: pn, t, ref: ref || dims.length > 0, isConst: ty.isConst, def, line: l });
        if (!this.eat(",")) break;
      }
      this.need(")");
      if (this.eat(";")) return { n: "proto", name, ret, params, line };
      if (!this.at("{")) fail(this.prev.line, `Після ${name}() бракує {`, "Тіло функції беруть у фігурні дужки.", "Додай { після дужок.");
      return { n: "func", name, ret, params, body: this.block(), line, end: this.prev.line };
    }
    declarators(ty, line, global = false) {
      const list = [];
      do {
        if (this.at("*")) this.pointer();
        const ref = this.eat("&"), l = this.c.line;
        if (!this.id()) {
          if (this.c.t === "kw") fail(l, `Слово «${this.c.v}» не може бути назвою`, "Це службове слово C++.", "Вигадай іншу назву змінної.");
          if (this.c.t === "int" || this.c.t === "flt") fail(l, "Назва змінної не може починатися з цифри", "", "Почни з літери.");
          fail(l, "Після типу немає назви змінної", `Компілятор чекав назву, а побачив ${this.show()}.`, "Наприклад: int a;");
        }
        const name = this.c.v; this.i++;
        const v = { name, t: ty.t, ref, isConst: ty.isConst, init: null, line: l, global, zero: global || ty.isStatic }; // глобальні й static обнулені самі
        const dims = []; while (this.eat("[")) { dims.push(this.at("]") ? null : this.expr()); this.need("]"); }
        dims.reverse().forEach((d) => { v.t = arr(v.t, d); });
        if (this.eat("=")) v.init = this.at("{") ? this.braces() : this.assign();
        else if (this.at("{")) { v.init = this.braces(); v.init.direct = true; }
        else if (this.at("(")) { this.i++; const args = []; while (!this.at(")")) { args.push(this.assign()); if (!this.eat(",")) break; } this.need(")"); v.ctor = args; }
        list.push(v);
        if (this.at(",") && (this.typeStart(1) && !this.at("&", 2)) && this.id(undefined, 2)) fail(this.c.line, "Тип пишуть один раз на рядок", "Кілька змінних одного типу перелічують через кому.", "Наприклад: int a, b;");
      } while (this.eat(","));
      return list;
    }

    // ---------- команди ----------
    block() {
      const open = this.c.line; this.need("{"); const list = [];
      while (!this.at("}")) {
        if (this.c.t === "eof") fail(open, "Фігурну дужку { не закрито", `Дужка з рядка ${open} не має пари.`, "Додай } там, де блок закінчується.");
        list.push(this.stmt());
      }
      this.i++;
      return { n: "block", list, line: open, end: this.prev.line };
    }
    cond(word) {
      if (!this.at("(")) fail(this.c.line, `Після ${word} бракує дужки (`, `Умову ${word} беруть у круглі дужки.`, `Наприклад: ${word} (a > 0)`);
      this.i++; const e = this.expr();
      if (e.n === "as" && e.op === "=") this.note(e.line, `У рядку ${e.line} в умові стоїть = замість ==. Один знак = змінює змінну, а порівнює ==.`);
      this.need(")", `Умова після ${word} має закінчуватися дужкою ).`);
      return e;
    }
    body(word) {
      const semi = this.at(";") ? this.c.line : 0, s = this.stmt();
      if (semi && (this.at("{") || word === "if")) this.note(semi, `У рядку ${semi} після ${word} (…) стоїть зайва ;. Через неї ${word} нічого не виконує.`);
      return s;
    }
    stmt() {
      const t = this.c, line = t.line; this.stream = null;
      if (this.at("{")) return this.block();
      if (this.eat(";")) return { n: "empty", line };
      if (this.eat("if")) {
        const c = this.cond("if"), a = this.body("if"); let b = null;
        if (this.eat("else")) b = this.body("else");
        return { n: "if", c, a, b, line };
      }
      if (this.at("else")) fail(line, "else без if", "Перед else має закінчитися гілка if.", "Перевір: чи не стоїть зайва ; після умови і чи взято команди if у { }.");
      if (this.eat("while")) return { n: "while", c: this.cond("while"), body: this.body("while"), line };
      if (this.eat("do")) {
        const body = this.stmt(); if (!this.eat("while")) fail(this.c.line, "Після do { } бракує while", "Цикл do закінчується умовою.", "Наприклад: do { … } while (n > 0);");
        const c = this.cond("while"); this.semi(); return { n: "do", c, body, line };
      }
      if (this.eat("for")) return this.forLoop(line);
      if (this.eat("switch")) {
        const e = this.cond("switch"), cases = []; this.need("{");
        while (!this.at("}")) {
          const l = this.c.line;
          if (this.eat("case")) { const v = this.ternary(); this.need(":"); cases.push({ v, list: [], line: l }); }
          else if (this.eat("default")) { this.need(":"); cases.push({ v: null, list: [], line: l }); }
          else if (this.c.t === "eof" || !cases.length) fail(l, "У switch очікується case", "", "Наприклад: case 1: … break;");
          else cases[cases.length - 1].list.push(this.stmt());
        }
        this.i++; return { n: "switch", e, cases, line };
      }
      if (this.at("break") || this.at("continue")) { this.i++; this.semi(); return { n: t.v, line }; }
      if (this.eat("return")) { const e = this.at(";") ? null : this.at("{") ? this.braces() : this.expr(); this.semi(); return { n: "return", e, line }; }
      if (this.at("goto") || this.at("struct") || this.at("class") || this.at("new") || this.at("delete")) fail(line, `«${t.v}» портал поки не вміє`, "", "");
      if (this.eat("using")) { while (!this.at(";") && this.c.t !== "eof") { if (this.id("std")) this.usingStd = true; this.i++; } this.semi(); return { n: "empty", line }; }
      if (this.typeStart() && !(this.typeCast())) { const ty = this.type(), list = this.declarators(ty, line); this.semi(); return { n: "decl", list, line }; }
      this.guess();
      const e = this.expr();
      if (e.n === "comma" && ["cout", "cin"].includes(this.streamOf(e.items[0]))) {
        const s = this.streamOf(e.items[0]), op = s === "cout" ? "<<" : ">>";
        this.note(line, `У рядку ${line} після ${s} стоїть кома. ${s === "cout" ? "Друкується" : "Читається"} лише перше. Між частинами став ${op}.`);
      }
      this.semi();
      return { n: "expr", e, line };
    }
    typeCast() { const o = this.id("std") ? 3 : 1; return this.at("(", o) && !this.id(undefined, o); } // int(x) посеред команди
    streamOf(e) { while (e?.n === "bin" && (e.op === "<<" || e.op === ">>")) e = e.a; return e?.n === "id" ? e.name : null; }
    guess() { // типові помилки на початку команди
      const t = this.c, n = this.k[this.i + 1];
      if (t.t !== "id") return;
      if (t.v === "print" && n.v === "(") fail(t.line, "print() — це Python", "У C++ текст виводить cout.", 'Наприклад: cout << "Привіт";');
      if (/^(cout|cin)$/.test(t.v) && n.line === t.line && !(n.t === "op" && /^(<<|>>|\.|;)$/.test(n.v))) { const op = t.v === "cout" ? "<<" : ">>"; fail(t.line, `Після ${t.v} бракує ${op}`, "", t.v === "cout" ? 'Правильно: cout << "Привіт";' : "Правильно: cin >> a;"); }
      if (t.v === "elif") fail(t.line, "elif — це Python", "У C++ пишуть два слова.", "Правильно: else if (умова)");
      if (n.t === "id" || n.t === "int" || n.t === "str" || (n.t === "kw" && n.v !== "else")) {
        const near = similar(t.v, ["int", "double", "string", "char", "bool", "return", "long", "else", "float", "cout", "cin", "void", "const", "break", "continue", "while", "for", "if"]);
        if (near && t.line === n.line) fail(t.line, `Незрозуміле слово «${t.v}»`, "", `Може, ${near}?`);
      }
    }
    forLoop(line) {
      if (!this.eat("(")) fail(line, "Після for бракує дужки (", "", "Наприклад: for (int i = 0; i < n; i++)");
      if (this.typeStart()) {
        const s = this.i, ty = this.type(), ref = this.eat("&");
        if (this.id() && this.at(":", 1)) {
          const name = this.c.v; this.i += 2; const of = this.at("{") ? this.braces() : this.expr(); this.need(")");
          return { n: "each", name, t: ty.t, ref, isConst: ty.isConst, of, body: this.body("for"), line };
        }
        this.i = s;
      }
      const parts = () => { if (!this.at(";") && !this.at(")")) return; };
      let init = null; const l = this.c.line;
      if (!this.at(";")) {
        if (this.typeStart()) { const ty = this.type(); init = { n: "decl", list: this.declarators(ty, l), line: l }; }
        else init = { n: "expr", e: this.expr(), line: l };
      }
      const sep = () => { if (this.eat(";")) return; fail(this.prev.line, "У for бракує крапки з комою", "Три частини циклу for розділяють ;", "Правильно: for (int i = 0; i < n; i++)"); };
      sep(); parts();
      const c = this.at(";") ? null : this.expr(); sep();
      const step = this.at(")") ? null : this.expr(); this.need(")", "Заголовок циклу for має закінчуватися дужкою ).");
      return { n: "for", init, c, step, body: this.body("for"), line };
    }

    // ---------- вирази ----------
    expr() {
      const e = this.assign(); if (!this.at(",")) return e;
      const items = [e]; while (this.eat(",")) items.push(this.assign());
      return { n: "comma", items, line: e.line };
    }
    assign() {
      const a = this.ternary(), t = this.c;
      if (t.t === "op" && /^(=|\+=|-=|\*=|\/=|%=|<<=|>>=|&=|\|=|\^=)$/.test(t.v)) { this.i++; const b = this.at("{") ? this.braces() : this.assign(); return { n: "as", op: t.v, a, b, line: t.line }; }
      return a;
    }
    ternary() {
      const c = this.binary(0); if (!this.at("?")) return c;
      const line = this.c.line; this.i++; const a = this.assign(); this.need(":"); const b = this.assign();
      return { n: "cond", c, a, b, line };
    }
    binary(p) {
      const L = Parser.LEVELS; if (p === L.length) return this.unary();
      let a = this.binary(p + 1);
      while (this.c.t === "op" && L[p].includes(this.c.v)) {
        const t = this.c; this.i++;
        const s = L[p][0] === "<<" && this.streamOf(a);
        if (s === "cout" || s === "cin") this.stream = [s, s === "cout" ? "<<" : ">>"];
        const n = this.c;
        if (n.t === "op" && /^(;|\)|<<|>>|=|,|\})$/.test(n.v) || n.t === "eof") fail(t.line, `Після ${t.v} нічого немає`, `Знак ${t.v} чекає значення праворуч.`, n.v === "=" || n.v === t.v ? `Може, зайвий знак ${t.v}?` : `Допиши значення або прибери ${t.v}.`);
        a = { n: "bin", op: t.v, a, b: this.binary(p + 1), line: t.line };
      }
      return a;
    }
    unary() {
      const t = this.c;
      if (t.t === "op" && ["!", "-", "+", "~", "++", "--", "*", "&"].includes(t.v)) { this.i++; return { n: "un", op: t.v, a: this.unary(), line: t.line }; }
      if (this.at("(") && this.typeStart(1)) {
        const s = this.i; this.i++; const ty = this.type();
        if (this.eat(")")) return { n: "cast", t: ty.t, a: this.unary(), line: t.line };
        this.i = s;
      }
      return this.postfix(this.primary());
    }
    args(end = ")") { const a = []; while (!this.at(end)) { a.push(this.at("{") ? this.braces() : this.assign()); if (!this.eat(",")) break; } this.need(end); return a; }
    braces() { const line = this.c.line; this.need("{"); return { n: "init", items: this.args("}"), line }; }
    postfix(e) {
      for (;;) {
        const t = this.c;
        if (this.eat("[")) { const i = this.expr(); this.need("]"); e = { n: "ix", a: e, i, line: t.line }; }
        else if (this.at("(")) { this.i++; e = { n: "call", f: e, args: this.args(), line: t.line }; }
        else if (this.at(".") || this.at("->")) { this.i++; const m = this.c; if (!this.id()) fail(t.line, "Після крапки немає назви", "", "Наприклад: s.size()"); this.i++; e = { n: "mem", o: e, m: m.v, line: t.line }; }
        else if (this.at("++") || this.at("--")) { this.i++; e = { n: "post", op: t.v, a: e, line: t.line }; }
        else return e;
      }
    }
    primary() {
      const t = this.c, line = t.line;
      if (t.t === "int") { this.i++; let ty = t.v <= 2147483647n ? T.int : t.v <= 9223372036854775807n ? T.ll : T.ull; if (/l/.test(t.suf)) ty = ty === T.int ? T.ll : ty; if (/u/.test(t.suf)) ty = ty === T.int ? T.uint : T.ull; return { n: "num", t: ty, v: t.v, line }; }
      if (t.t === "flt") { this.i++; return { n: "num", t: t.float ? T.float : T.double, v: t.v, line }; }
      if (t.t === "str") { let v = ""; while (this.c.t === "str") { v += this.c.v; this.i++; } return { n: "str", v, line }; }
      if (t.t === "chr") { this.i++; return { n: "num", t: T.char, v: t.v, line }; }
      if (this.at("true") || this.at("false")) { this.i++; return { n: "num", t: T.bool, v: t.v === "true" ? 1 : 0, line }; }
      if (this.eat("nullptr")) return { n: "num", t: T.int, v: 0n, line };
      if (this.eat("(")) { const e = this.expr(); this.need(")"); return e.n === "comma" ? e : { ...e, par: true }; }
      if (this.at("[")) return this.lambda();
      if (this.id("std") && this.at("::", 1)) { this.i += 2; this.stdOk = true; if (this.typeStart()) return this.construct(line); const n = this.c.v; this.i++; this.stdOk = false; return this.named({ n: "id", name: n, std: true, line }); }
      if (this.typeStart()) return this.construct(line);
      if (t.t === "id") {
        this.i++;
        if (t.v === "static_cast") { this.need("<"); const ty = this.type(); this.angle(); this.need("("); const a = this.expr(); this.need(")"); return { n: "cast", t: ty.t, a, line }; }
        return this.named({ n: "id", name: t.v, line });
      }
      if (t.t === "eof") fail(this.prev.line, "Програма обірвалась", "Компілятор чекав продовження.", "Перевір останній рядок і дужки }.");
      fail(t.t === "op" && (t.v === ";" || t.v === "}") ? this.prev.line : line, `Незрозуміло: тут стоїть ${this.show()}`, `Після ${this.show(this.prev)} компілятор чекав значення або команду.`, "Перевір дужки, лапки й знаки в цьому рядку.");
    }
    named(e) {
      if ((e.name === "greater" || e.name === "less") && this.at("<")) { this.i++; if (!this.at(">")) this.type(); this.angle(); this.need("("); this.need(")"); return { n: "order", name: e.name, line: e.line }; }
      if (this.at("::")) { const m = this.k[this.i + 1]; this.i += 2; if (this.at("(")) { this.i++; this.args(); } return { n: "scope", a: e.name, b: m.v, line: e.line }; }
      if (e.name === "numeric_limits" && this.at("<")) { this.i++; const ty = this.type(); this.angle(); this.need("::"); const m = this.c.v; this.i++; this.need("("); this.need(")"); return { n: "limit", t: ty.t, m, line: e.line }; }
      return e;
    }
    construct(line) { // int(x), string(3, 'a'), vector<int>(n)
      const ty = this.type();
      if (ty.t === T.string && this.at("::")) { this.i++; const m = this.c.v; this.i++; return { n: "scope", a: "string", b: m, line }; }
      if (this.at("{")) { const b = this.braces(); return { n: "make", t: ty.t, args: b.items, list: true, line }; }
      if (!this.at("(")) fail(line, "Тип посеред виразу", `Слово ${tn(ty.t)} тут зайве.`, "Тип пишуть лише тоді, коли змінну створюють.");
      this.i++; const args = this.args();
      if (isNum(ty.t) && args.length === 1) return { n: "cast", t: ty.t, a: args[0], line };
      return { n: "make", t: ty.t, args, line };
    }
    lambda() {
      const line = this.c.line; this.i++; while (!this.at("]") && this.c.t !== "eof") this.i++; this.need("]");
      const f = this.at("(") ? this.lamParams() : [];
      if (this.eat("->")) this.type();
      return { n: "lam", params: f, body: this.block(), line };
    }
    lamParams() {
      this.need("("); const p = [];
      while (!this.at(")")) { const l = this.c.line, ty = this.type(), ref = this.eat("&"); const name = this.c.v; this.i++; p.push({ name, t: ty.t, ref, isConst: ty.isConst, line: l }); if (!this.eat(",")) break; }
      this.need(")"); return p;
    }
  }
  Parser.LEVELS = [["||"], ["&&"], ["|"], ["^"], ["&"], ["==", "!="], ["<", ">", "<=", ">="], ["<<", ">>"], ["+", "-"], ["*", "/", "%"]];

  // =========================================================
  // ПЕРЕКЛАД НА JAVASCRIPT
  // =========================================================
  const MATH1 = "sqrt sin cos tan asin acos atan exp log log2 log10 floor ceil trunc cbrt".split(" ");
  /** Яка бібліотека потрібна команді (решта приходить разом з iostream) */
  const NEEDS = { sqrt: "cmath", pow: "cmath", fabs: "cmath", hypot: "cmath", round: "cmath", ...Object.fromEntries(MATH1.map((m) => [m, "cmath"])), sort: "algorithm", reverse: "algorithm", max_element: "algorithm", min_element: "algorithm", count: "algorithm", find: "algorithm", count_if: "algorithm", accumulate: "numeric", gcd: "numeric", lcm: "numeric", setprecision: "iomanip", setw: "iomanip", setfill: "iomanip", fill: "algorithm", printf: "cstdio", scanf: "cstdio", rand: "cstdlib", srand: "cstdlib", time: "ctime" };
  const ALSO = { cmath: ["math.h", "random"], cstdio: ["stdio.h", "iostream"], cstdlib: ["stdlib.h", "iostream"], ctime: ["time.h", "iostream"], numeric: [], algorithm: ["functional"], iomanip: [] };
  const CONST = { INT_MAX: [T.int, "2147483647"], INT_MIN: [T.int, "-2147483648"], LLONG_MAX: [T.ll, "9223372036854775807n"], LLONG_MIN: [T.ll, "-9223372036854775808n"], LONG_MAX: [T.ll, "9223372036854775807n"], M_PI: [T.double, "3.141592653589793"], RAND_MAX: [T.int, "2147483647"], NULL: [T.int, "0"], LC_ALL: [T.int, "6"], CP_UTF8: [T.int, "65001"] };
  const MANIP = { endl: "io.nl()", fixed: "io.fix=1", scientific: "io.fix=2", defaultfloat: "io.fix=0", boolalpha: "io.ba=1", noboolalpha: "io.ba=0", left: "io.lf=1", right: "io.lf=0", flush: "0", ends: "io.put('\\0')", showpoint: "io.sp=1" };

  class Gen {
    constructor(parser, heads) { this.p = parser; this.heads = new Set(heads); this.funcs = new Map(); this.scopes = [new Map()]; this.tmp = 0; this.notes = parser.notes; }

    has(h) { return this.heads.has("bits/stdc++.h") || this.heads.has(h) || (ALSO[h] || []).some((x) => this.heads.has(x)); }
    lookup(n) { for (let i = this.scopes.length - 1; i >= 0; i--) if (this.scopes[i].has(n)) return this.scopes[i].get(n); return null; }
    declare(name, v, line) {
      const s = this.scopes[this.scopes.length - 1], was = s.get(name);
      if (was) fail(line, `Змінну ${name} вже створено`, `Її оголошено в рядку ${was.line}.`, "Щоб змінити значення, пиши без типу: " + name + " = …;");
      s.set(name, { ...v, name, line }); return s.get(name);
    }
    t() { const n = `t${++this.tmp}`; this.fn.tmps.push(n); return n; }

    // ---------- програма ----------
    program(items) {
      // Яким функціям треба вміти призупинятись (чекати введення або не вішати вкладку в циклі)
      const defs = items.filter((x) => x.n === "func"), slow = new Set();
      const scan = (node, f) => { if (!node || typeof node !== "object") return; if (Array.isArray(node)) { node.forEach((x) => scan(x, f)); return; } f(node); for (const k in node) if (k !== "t" && k !== "line") scan(node[k], f); };
      const calls = new Map(defs.map((d) => [d.name, new Set()]));
      defs.forEach((d) => scan(d.body, (x) => {
        if (/^(while|for|do|each)$/.test(x.n) || (x.n === "id" && /^(cin|getline|scanf|getchar)$/.test(x.name))) slow.add(d.name);
        if (x.n === "call" && x.f.n === "id") calls.get(d.name).add(x.f.name);
      }));
      for (let grew = true; grew;) { grew = false; calls.forEach((c, n) => { if (!slow.has(n) && [...c].some((x) => slow.has(x))) { slow.add(n); grew = true; } }); }
      slow.add("main"); this.slow = slow;

      const main = defs.find((d) => d.name === "main");
      if (!main) {
        const near = defs.find((d) => similar(d.name, ["main"]));
        fail(near?.line || 1, "У програмі немає main()", near ? `Є функція «${near.name}», але програма починається з main.` : "Програма C++ починається з функції main().", "Правильно: int main() { … }");
      }
      if (main.ret.k !== "int") fail(main.line, "main() має повертати int", `Зараз тут ${tn(main.ret)}.`, "Правильно: int main()");

      this.fn = { tmps: [], slow: true, name: "", ret: null }; const out = [];
      for (const it of items) {
        if (it.n === "proto") { this.addFunc(it, false); continue; }
        if (it.n === "decl") { out.push(this.decl(it)); continue; }
        this.addFunc(it, true); out.push(this.func(it));
      }
      this.funcs.forEach((f) => { if (!f.done && f.used) fail(f.used, `Функцію ${f.name}() не написано`, "Є лише її заголовок, а тіла { } немає.", "Допиши функцію."); });
      return `let ${["$0", ...this.fn.tmps].join(",")};${out.join("\n")}\nreturn f_main;`;
    }
    addFunc(d, done) {
      const old = this.funcs.get(d.name);
      if (old) { if (done && old.done) fail(d.line, `Функцію ${d.name}() вже написано`, `Вона є в рядку ${old.line}.`, "Дай другій функції іншу назву."); old.done ||= done; return; }
      this.funcs.set(d.name, { name: d.name, ret: d.ret, params: d.params, line: d.line, done, slow: this.slow.has(d.name) });
    }
    func(d) {
      const outer = this.fn; this.fn = { tmps: [], slow: this.slow.has(d.name), name: d.name, ret: d.ret };
      this.scopes.push(new Map());
      const ps = d.params.map((p, i) => this.param(p, i));
      const body = d.body.list.map((s) => this.stmt(s)).join("\n");
      this.scopes.pop();
      const end = d.name === "main" ? "return 0;" : d.ret.k === "void" ? "" : `R.noret(${d.end},${JSON.stringify(d.name)});`;
      const js = `function${this.fn.slow ? "*" : ""} f_${d.name}(${ps.map((p) => p[0]).join(",")}){${this.fn.tmps.length ? `let ${this.fn.tmps.join(",")};` : ""}${ps.map((p) => p[1]).join("")}${body}\n${end}}`;
      this.fn = outer; return js;
    }
    param(p, i) {
      if (!p.name) return [`$p${i}`, ""];
      const t = this.arrType(p.t), js = `v_${p.name}`;
      const byRef = p.ref && !p.isConst && !isBox(t);
      this.declare(p.name, { t, js: byRef ? `${js}.v` : js, isConst: p.isConst, ref: byRef ? js : null }, p.line);
      return [js, ""];
    }
    arrType(t) { return t.k === "arr" ? arr(this.arrType(t.of), null) : t; }

    // ---------- команди ----------
    scoped(f) { this.scopes.push(new Map()); try { return f(); } finally { this.scopes.pop(); } }
    sub(s) { return s.n === "decl" ? `{${this.scoped(() => this.stmt(s))}}` : this.scoped(() => this.stmt(s)); }
    tick() { return this.fn.slow ? "if(++R.n>4000){R.n=0;yield}" : ""; }
    stmt(s) {
      switch (s.n) {
        case "empty": return ";";
        case "block": return `{${this.scoped(() => s.list.map((x) => this.stmt(x)).join("\n"))}}`;
        case "decl": return this.decl(s);
        case "expr": return this.exprStmt(s);
        case "if": return `if(${this.cond(s.c)})${this.sub(s.a)}${s.b ? ` else ${this.sub(s.b)}` : ""}`;
        case "while": return this.loop(() => `while(${this.cond(s.c)}){${this.tick()}${this.sub(s.body)}}`);
        case "do": return this.loop(() => { const b = this.sub(s.body); return `do{${this.tick()}${b}}while(${this.cond(s.c)});`; });
        case "for": return this.scoped(() => this.loop(() => {
          const init = s.init ? this.stmt(s.init).replace(/;$/, "") : "", c = s.c ? this.cond(s.c) : "";
          const step = s.step ? this.effect(s.step) : "";
          const simple = !init || /^(let|v_|\(|t\d)/.test(init) && !/;/.test(init);
          return `${simple ? "" : `{${init};`}for(${simple ? init : ""};${c};${step}){${this.tick()}${this.sub(s.body)}}${simple ? "" : "}"}`;
        }));
        case "each": return this.each(s);
        case "switch": return this.switch(s);
        case "break": case "continue":
          if (!this.fn.loops && !(s.n === "break" && this.fn.sw)) fail(s.line, `${s.n} поза циклом`, `Команда ${s.n} працює лише всередині циклу${s.n === "break" ? " або switch" : ""}.`, "Перевір фігурні дужки циклу.");
          return `${s.n};`;
        case "return": return this.ret(s);
        default: return ";";
      }
    }
    loop(f) { this.fn.loops = (this.fn.loops || 0) + 1; const js = f(); this.fn.loops--; return js; }
    ret(s) {
      if (!this.fn.ret) return ";";
      if (this.fn.lam) { const e = s.e ? this.expr(s.e) : null; if (e) this.fn.lam.t ||= e.t; return `return ${e ? (this.fn.lam.t.k === "bool" ? this.toCond(e, s.line) : e.js) : ""};`; }
      const r = this.fn.ret;
      if (!s.e) { if (r.k !== "void") fail(s.line, "Після return немає значення", `Функція ${this.fn.name}() має повернути ${tn(r)}.`, "Наприклад: return 0;"); return "return;"; }
      if (r.k === "void") fail(s.line, `Функція ${this.fn.name}() нічого не повертає`, "Її тип — void.", "Прибери значення після return або зміни void на потрібний тип.");
      return `return ${this.value(s.e, r, s.line, `return у функції ${this.fn.name}()`)};`;
    }
    exprStmt(s) {
      const e = s.e;
      if (e.n === "id" && !this.lookup(e.name) && this.funcs.has(e.name)) this.notes.push({ line: s.line, text: `У рядку ${s.line} функцію ${e.name} не викликано: бракує дужок ().` });
      if (e.n === "bin" && e.op === "==" ) this.notes.push({ line: s.line, text: `У рядку ${s.line} стоїть ==. Це порівняння, воно нічого не змінює. Щоб записати значення, постав один знак =.` });
      return this.effect(e) + ";";
    }
    effect(e) { // вираз, чий результат не потрібен
      if (e.n === "comma") return e.items.map((x) => this.effect(x)).join(",");
      if ((e.n === "post" || e.n === "un") && (e.op === "++" || e.op === "--")) return this.step(e, false).js;
      return this.expr(e).js;
    }
    decl(s) {
      return s.list.map((v) => {
        let t = v.t, js = `v_${v.name}`, init, uninit = false;
        if (v.global && this.funcs.has(v.name)) fail(v.line, `Назву ${v.name} вже зайнято функцією`, "", "Вигадай іншу назву.");
        if (t.k === "void") fail(v.line, "Змінна не може мати тип void", "void означає «нічого».", "Вибери тип: int, double, string…");
        if (v.ref) return this.refDecl(v, js);
        if (t.k === "auto") {
          if (!v.init) fail(v.line, `auto ${v.name} без значення`, "Тип auto визначається за значенням, яке ти записуєш.", `Наприклад: auto ${v.name} = 5;`);
          const e = this.expr(v.init); t = e.t.k === "cstr" ? T.string : e.t; if (t.k === "init") t = vec(T.int);
          init = this.keep(this.conv(e, t, v.line), e, t);
          this.declare(v.name, { t, js, isConst: v.isConst }, v.line); return `let ${js}=${init};`;
        }
        if (t.k === "arr") {
          const dims = []; let of = t; while (of.k === "arr") { dims.push(of.n); of = of.of; }
          let sizes = dims.map((d, i) => d ? this.value(d, T.int, v.line, "розмір масиву") : null);
          if (v.init) {
            const lit = v.init.n === "init" ? v.init : fail(v.line, "Масив так не заповнити", "Початкові значення масиву пишуть у фігурних дужках.", `Наприклад: ${tn(of)} ${v.name}[3] = {1, 2, 3};`);
            if (!sizes[0]) sizes[0] = String(lit.items.length);
            if (/^\d+$/.test(sizes[0]) && lit.items.length > +sizes[0]) fail(v.line, `Забагато значень для масиву ${v.name}`, `Місць ${sizes[0]}, а значень ${lit.items.length}.`, "Збільш розмір масиву.");
            init = this.arrInit(lit, sizes, of, v.line);
          } else {
            if (sizes.includes(null)) fail(v.line, `Не вказано розмір масиву ${v.name}`, "Компілятор має знати, скільки місць виділити.", `Наприклад: ${tn(of)} ${v.name}[100];`);
            init = `R.mk([${sizes.join(",")}],${v.zero || of.k === "string" || of.k === "vector" ? this.zero(of) : "undefined"},${v.line})`;
          }
          this.declare(v.name, { t, js, isConst: v.isConst }, v.line); return `let ${js}=${init};`;
        }
        if (v.ctor) init = this.make(t, v.ctor, v.line);
        else if (v.init) {
          if (v.init.n === "init" && v.init.direct && isNum(t)) init = v.init.items.length ? this.value(v.init.items[0], t, v.line, `змінна ${v.name}`) : this.zero(t);
          else if (v.init.n === "init" && !v.init.items.length) init = this.zero(t);
          else init = this.value(v.init, t, v.line, `змінна ${v.name}`);
        } else if (isNum(t) && !v.zero) {
          if (v.isConst) fail(v.line, `Константа ${v.name} без значення`, "const не можна змінити потім, тож значення потрібне одразу.", `Наприклад: const int ${v.name} = 10;`);
          uninit = true;
        } else init = this.zero(t);
        this.declare(v.name, { t, js, isConst: v.isConst, uninit }, v.line);
        return `let ${js}${init === undefined ? "" : `=${init}`};`;
      }).join("");
    }
    refDecl(v, js) {
      if (!v.init) fail(v.line, `Посилання ${v.name} ні на що не вказує`, "Посилання одразу прив’язують до змінної.", `Наприклад: int &${v.name} = a;`);
      const l = this.lv(v.init, "посилання"); const t = v.t.k === "auto" ? l.t : v.t;
      if (isBox(t)) { this.declare(v.name, { t, js, isConst: v.isConst }, v.line); return `let ${js}=${l.js};`; }
      this.declare(v.name, { t, js: `${js}.v`, ref: js, isConst: v.isConst }, v.line); return `let ${js}=${l.ref()};`;
    }
    arrInit(lit, sizes, of, line) {
      const [n, ...rest] = sizes;
      if (rest.length) return `R.pad([${lit.items.map((x) => this.arrInit(x.n === "init" ? x : { items: [x] }, rest, of, line)).join(",")}],${n},()=>R.mk([${rest.join(",")}],${this.zero(of)},${line}))`;
      return `R.pad([${lit.items.map((x) => this.value(x, of, line, "масив")).join(",")}],${n},()=>${this.zero(of)})`;
    }
    each(s) {
      return this.scoped(() => this.loop(() => {
        const c = this.expr(s.of), box = `c${++this.tmp}`, i = `i${this.tmp}`, js = `v_${s.name}`;
        if (!isBox(c.t) && c.t.k !== "string" && c.t.k !== "init") fail(s.line, "Цей for не може пройти по такому значенню", `${tn(c.t)} не є набором.`, "Після двокрапки має стояти масив, vector або string.");
        const of = c.t.k === "string" ? T.char : c.t.k === "init" ? c.of : c.t.of, t = s.t.k === "auto" ? of : s.t;
        this.scopes.push(new Map());
        let head = "";
        if (s.ref && c.t.k === "string" && !s.isConst) { const l = this.lv(s.of); this.declare(s.name, { t: T.char, js: `R.ch(${l.js},${i},${s.line})`, setter: (v) => l.set(`R.setch(${l.js},${i},${v},${s.line})`) }, s.line); }
        else if (s.ref && isBox(c.t)) this.declare(s.name, { t: of, js: `${box}[${i}]`, isConst: s.isConst }, s.line);
        else { const e = { t: of, js: c.t.k === "string" ? `R.ch(${box},${i},${s.line})` : `R.at(${box},${i},${s.line})` }; head = `let ${js}=${this.keep(this.conv(e, t, s.line), e, t)};`; this.declare(s.name, { t, js, isConst: s.isConst }, s.line); }
        const body = this.sub(s.body); this.scopes.pop();
        return `{const ${box}=${c.js};for(let ${i}=0;${i}<${box}.length;${i}++){${this.tick()}${head}${body}}}`;
      }));
    }
    switch(s) {
      const e = this.expr(s.e); if (!isInt(e.t)) fail(s.line, "switch працює лише з цілими числами і char", `А тут ${tn(e.t)}.`, "Для тексту та дробів бери if … else if.");
      const was = this.fn.sw; this.fn.sw = true;
      const js = this.scoped(() => `switch(${this.conv(e, isBig(e.t) ? e.t : T.int, s.line)}){${s.cases.map((c) => `${c.v ? `case ${this.value(c.v, isBig(e.t) ? e.t : T.int, c.line, "case")}` : "default"}:${c.list.map((x) => this.stmt(x)).join("")}`).join("\n")}}`);
      this.fn.sw = was; return js;
    }

    // ---------- значення ----------
    zero(t) { return isBig(t) ? "0n" : t.k === "string" ? '""' : t.k === "vector" ? "[]" : "0"; }
    /** Копія: у C++ vector передають і записують копією */
    dup(js, t) { return !isBox(t) ? js : isBox(t.of) ? `${js}.map(x=>${this.dup("x", t.of)})` : `${js}.slice()`; }
    keep(js, e, t) { return isBox(t) && !e.fresh ? this.dup(js, t) : js; }
    value(node, t, line, where) {
      if (node.n === "init") {
        if (t.k === "vector") return `[${node.items.map((x) => this.value(x, t.of, line, where)).join(",")}]`;
        if (isNum(t) && node.items.length === 1) return this.value(node.items[0], t, line, where);
        if (t.k === "string") return this.make(t, node.items, line);
        fail(line, "Тут не можна писати { }", `Очікується ${tn(t)}.`, "Прибери фігурні дужки.");
      }
      const e = this.expr(node);
      if (isFlt(t) && e.idiv && !/^-?[\d.]+$/.test(e.js)) this.notes.push({ line, text: `У рядку ${line} діляться два цілі числа, тому дробова частина губиться ще до запису. Помнож одне з них на 1.0.` });
      return this.keep(this.conv(e, t, line, where), e, t);
    }
    conv(e, t, line, where = "") {
      const a = e.t, js = e.js; if (same(a, t)) return js;
      if (isNum(a) && isNum(t)) {
        const lit = e.lit;
        if (t.k === "bool") return `(${js}?1:0)`;
        if (a.k === "bool" && !isBig(t)) return lit !== undefined ? js : `(+(${js}))`;
        if (t.k === "double") return isBig(a) ? (lit !== undefined ? `(${lit})` : `Number(${js})`) : js;
        if (t.k === "float") return `Math.fround(${isBig(a) ? `Number(${js})` : js})`;
        if (isBig(t)) {
          if (lit !== undefined && typeof lit === "bigint" && (t.k === "ll" ? lit <= 9223372036854775807n : lit >= 0n)) return lit < 0n ? `(${lit}n)` : `${lit}n`;
          const b = isFlt(a) ? `R.d2l(${js},${line})` : isBig(a) ? js : `BigInt(${js})`;
          return a.k === "ll" && t.k === "ll" ? b : `BigInt.as${t.k === "ll" ? "Int" : "Uint"}N(64,${b})`;
        }
        const n = isBig(a) ? `R.l2i(${js},${line})` : isFlt(a) ? `R.d2i(${js},${line})` : js;
        if (t.k === "char") return lit !== undefined && !isFlt(a) ? `(${Number(lit) << 24 >> 24})` : `(${n}<<24>>24)`;
        if (t.k === "short") return `(${n}<<16>>16)`;
        if (t.k === "uint") return lit !== undefined && Number(lit) >= 0 && !isBig(a) ? n : `(${n}>>>0)`;
        return a.k === "uint" ? `(${n}|0)` : n;
      }
      if (t.k === "string" && a.k === "cstr") return js;
      if (t.k === "string" && a.k === "char" && where === "=") return `R.c2s(${js})`;
      if (t.k === "iter" && a.k === "iter") return js;
      if (a.k === "void") fail(line, "Функція нічого не повертає", "Її тип void, тож значення взяти нема звідки.", "Зміни void на int (чи інший тип) і додай return.");
      if (a.k === "fn") fail(line, "Функцію не викликано", "", "Додай дужки після назви: f()");
      const put = where && where !== "=" ? ` (${where})` : "";
      if (isNum(t) && isText(a)) fail(line, `Текст не можна записати в ${tn(t)}`, `Очікується ${t.k === "char" ? "один символ" : "число"}${put}, а тут текст.`, t.k === "char" ? "Для одного символу бери одинарні лапки: 'a'." : a.k === "cstr" ? "Прибери лапки, якщо це число, або зміни тип на string." : "Щоб перетворити рядок на число, бери stoi(s).");
      if (t.k === "string" && isNum(a)) fail(line, "Число не можна записати в string", `Очікується текст${put}, а тут ${tn(a)}.`, a.k === "char" ? `Візьми подвійні лапки: "…".` : "Щоб перетворити число на текст, бери to_string(n).");
      fail(line, `Типи не збігаються: ${tn(t)} і ${tn(a)}`, `Очікується ${tn(t)}${put}, а тут ${tn(a)}.`, isBox(a) ? "Щоб узяти один елемент, пиши індекс у дужках: a[i]" : "");
    }
    cond(node) { return this.toCond(this.expr(node), node.line); }
    toCond(e, line) {
      if (e.t.k === "istream") return `(${e.js},io.ok)`;
      if (e.t.k === "ostream") fail(line, "Умову ? : треба взяти в дужки", "Стрілки << виконуються раніше за ? :.", 'Правильно: cout << (a > b ? "так" : "ні");');
      if (!isNum(e.t)) fail(line, "Це не умова", `В умові має бути порівняння, а тут ${tn(e.t)}.`, isText(e.t) ? 'Порівняй текст: if (s == "так")' : "Наприклад: if (a > 0)");
      return e.js;
    }

    expr(e) {
      const line = e.line;
      switch (e.n) {
        case "num": return typeof e.v === "bigint" ? { t: e.t, js: isBig(e.t) ? `${e.v}n` : String(e.v), lit: e.v } : { t: e.t, js: String(e.v), lit: e.v };
        case "str": return { t: T.cstr, js: JSON.stringify(e.v) };
        case "id": return this.ident(e);
        case "scope": {
          if (e.a === "string" && e.b === "npos") return { t: T.ull, js: "18446744073709551615n" };
          if (/^(ios|ios_base)$/.test(e.a)) { if (e.b === "fixed") return { t: T.manip, js: "io.fix=1" }; return { t: T.int, js: "0" }; }
          fail(line, `Незрозуміло: ${e.a}::${e.b}`, "", "");
        } break;
        case "limit": { const k = `${e.t.k}_${e.m}`, v = { int_max: "2147483647", int_min: "-2147483648", ll_max: "9223372036854775807n", ll_min: "-9223372036854775808n", double_max: "Number.MAX_VALUE" }[k]; if (!v) fail(line, "Такої межі портал не знає"); return { t: e.t, js: v }; }
        case "cast": { const a = this.expr(e.a); if (e.t.k === "string" && a.t.k === "char") return { t: T.string, js: `R.c2s(${a.js})` }; return { t: e.t, js: `(${this.conv(a, e.t, line, "перетворення типу")})` }; }
        case "make": return { t: e.t, js: e.list && e.t.k === "vector" ? this.value({ n: "init", items: e.args }, e.t, line) : this.make(e.t, e.args, line), fresh: true };
        case "init": { const it = e.items.map((x) => this.expr(x)); const t = it[0]?.t.k === "cstr" ? T.string : it[0]?.t || T.int; return { t: { k: "init" }, of: t, js: `[${it.map((x) => this.conv(x, t, line)).join(",")}]`, fresh: true }; }
        case "comma": { const l = e.items.map((x) => this.expr(x)); return { t: l[l.length - 1].t, js: `(${l.map((x) => x.js).join(",")})` }; }
        case "cond": {
          const c = this.cond(e.c), a = this.expr(e.a), b = this.expr(e.b);
          let t = a.t; if (isNum(a.t) && isNum(b.t)) t = same(a.t, b.t) ? a.t : this.common(a.t, b.t); else if (isText(a.t) && isText(b.t)) t = same(a.t, b.t) ? a.t : T.string;
          else if (!same(a.t, b.t)) fail(line, "У ? : значення різних типів", `Ліворуч ${tn(a.t)}, праворуч ${tn(b.t)}.`, "Обидва значення мають бути одного типу. Або візьми весь вираз ? : у дужки.");
          return { t, js: `(${c}?${this.conv(a, t, line)}:${this.conv(b, t, line)})` };
        }
        case "un": return this.unary(e);
        case "post": return this.step(e, true);
        case "bin": return this.binary(e);
        case "as": return this.assign(e);
        case "ix": { const l = this.lv(e); return { t: l.t, js: l.get || l.js }; }
        case "call": return this.call(e);
        case "mem": fail(line, `Після .${e.m} бракує дужок`, "Команди рядка й vector викликають із дужками.", `Наприклад: ${e.o.name || "s"}.${e.m}()`); break;
        case "lam": return this.lambda(e);
        case "order": return { t: { k: "fn" }, js: e.name === "greater" ? "R.gt" : "R.lt", order: true };
      }
      return { t: T.int, js: "0" };
    }
    lambda(e) {
      const outer = this.fn, lam = { t: null }; this.fn = { tmps: [], slow: true, name: "lambda", ret: T.int, lam };
      let slow = false; const see = (x) => { if (!x || typeof x !== "object") return; if (Array.isArray(x)) return x.forEach(see); if (/^(while|for|do|each)$/.test(x.n) || (x.n === "call" && x.f.n === "id" && this.slow.has(x.f.name))) slow = true; for (const k in x) if (k !== "t") see(x[k]); };
      see(e.body); this.fn.slow = slow; this.scopes.push(new Map());
      const ps = e.params.map((p, i) => this.param({ ...p, t: p.t.k === "auto" ? T.int : p.t }, i)), body = e.body.list.map((s) => this.stmt(s)).join("");
      this.scopes.pop(); const tm = this.fn.tmps; this.fn = outer;
      return { t: { k: "fn" }, js: `(function${slow ? "*" : ""}(${ps.map((p) => p[0]).join(",")}){${tm.length ? `let ${tm.join(",")};` : ""}${body}})`, slow, lam: { params: e.params, ret: lam.t || T.void } };
    }
    ident(e) {
      const v = this.lookup(e.name);
      if (v) return { t: v.t, js: v.uninit ? `R.u(${v.js},${e.line},"${e.name}")` : v.js, v };
      if (this.funcs.has(e.name)) { const f = this.funcs.get(e.name); return { t: { k: "fn" }, js: `f_${e.name}`, slow: f.slow, lam: f }; }
      if (e.name in CONST) return { t: CONST[e.name][0], js: `(${CONST[e.name][1]})` };
      if (/^(cout|cin|cerr|clog)$/.test(e.name)) { this.stdName(e, "iostream"); return { t: e.name === "cin" ? T.istream : T.ostream, js: "0" }; }
      if (e.name in MANIP) { this.stdName(e, "iostream"); return { t: T.manip, js: MANIP[e.name], name: e.name }; }
      this.unknown(e);
    }
    stdName(e, head) {
      if (head && !this.has(head)) fail(e.line, `Компілятор не знає, що таке ${e.name}`, `Ця команда живе в бібліотеці ${head}.`, `Додай на самому початку: #include <${head}>`);
      if (!e.std && !this.p.usingStd && !this.p.stds.has(e.name)) fail(e.line, `Компілятор не знає, що таке ${e.name}`, `${e.name} належить до стандартної бібліотеки std.`, "Додай нагорі рядок: using namespace std;");
    }
    unknown(e, call = false) {
      const known = [...STD, ...this.funcs.keys(), ...this.scopes.flatMap((s) => [...s.keys()]), "return", "true", "false"], near = similar(e.name, known);
      if (/^(True|False)$/.test(e.name)) fail(e.line, `«${e.name}» — це Python`, "У C++ пишуть з малої літери.", `Правильно: ${e.name.toLowerCase()}`);
      if (e.name === "input") fail(e.line, "input() — це Python", "У C++ дані читає cin.", "Наприклад: int n; cin >> n;");
      if (e.name === "len") fail(e.line, "len() — це Python", "У C++ довжину дає .size().", "Наприклад: s.size()");
      if (call) fail(e.line, `Немає функції ${e.name}()`, "Компілятор її не знає. Функцію треба написати вище, ніж вона викликається.", near ? `Може, ${near}?` : "Перевір назву.");
      fail(e.line, `Змінної ${e.name} немає`, "Перед використанням змінну треба створити, вказавши тип.", near ? `Може, ${near}?` : `Наприклад: int ${e.name};`);
    }

    // ---------- місця, куди можна записати ----------
    lv(e, what = "запис") {
      const line = e.line;
      if (e.n === "id") {
        const v = this.lookup(e.name); if (!v) { if (this.funcs.has(e.name)) fail(line, `${e.name} — це функція`, "Записати в неї значення не можна.", ""); this.ident(e); fail(line, `У ${e.name} не можна записати значення`, "", ""); }
        if (v.isConst && what !== "посилання") fail(line, `Константу ${e.name} не можна змінювати`, `Її оголошено як const у рядку ${v.line}.`, "Прибери const або створи іншу змінну.");
        return { t: v.t, js: v.js, get: v.uninit ? `R.u(${v.js},${line},"${e.name}")` : v.js, simple: true, set: v.setter || ((x) => `${v.js}=${x}`), ref: () => v.ref || `{get v(){return ${v.js}},set v(x){${v.setter ? v.setter("x") : `${v.js}=x`}}}` };
      }
      if (e.n === "ix") {
        const a = this.expr2(e.a), i = this.expr(e.i);
        if (e.i.n === "comma") fail(line, "Кома в індексі", "Рядок і стовпець беруть в окремі дужки.", "Правильно: a[i][j]");
        if (!isInt(i.t)) fail(line, "Індекс має бути цілим числом", `А тут ${tn(i.t)}.`, "Наприклад: a[0] або a[i]");
        let idx = isBig(i.t) ? `Number(${i.js})` : i.js; const name = e.a.name ? JSON.stringify(e.a.name) : "0";
        const pure = /^(v_\w+|\d+|Number\(v_\w+\))$/.test(idx);
        if (a.t.k === "string") {
          const l = e.a.n === "id" || e.a.n === "ix" ? this.lv(e.a, "посилання") : null; let pre = "";
          const mk = () => { if (pure || pre) return idx; const t = this.t(); pre = `${t}=${idx},`; idx = t; return t; };
          return { t: T.char, js: `R.ch(${a.js},${idx},${line})`, get: `R.ch(${a.js},${idx},${line})`, set: (x) => { if (!l) fail(line, "Цей символ не можна змінити", "", ""); if (this.lookup(e.a.name)?.isConst) fail(line, `Константу ${e.a.name} не можна змінювати`, "", ""); return l.set(`R.setch(${l.js},${idx},${x},${line})`); }, ref: () => { const k = this.t(); return `(${k}=${idx},(k=>({get v(){return R.ch(${l.js},k,${line})},set v(x){${l.set(`R.setch(${l.js},k,x,${line})`)}}}))(${k}))`; }, once: () => { mk(); return pre; }, now: () => ({ get: `R.ch(${a.js},${idx},${line})`, set: (x) => l.set(`R.setch(${l.js},${idx},${x},${line})`) }) };
        }
        if (!isBox(a.t)) fail(line, `${e.a.name || "Це значення"} — не масив`, `Тип ${tn(a.t)} не має індексів.`, "Квадратні дужки пишуть лише після масиву, vector або string.");
        const boxed = /^v_\w+$/.test(a.js) ? a.js : null;
        const read = `R.at(${a.js},${idx},${line},${name})`;
        const self = this;
        return {
          t: a.t.of, js: isBox(a.t.of) ? read : boxed ? `${boxed}[R.ck(${boxed},${idx},${line},${name})]` : null, get: read,
          set: (x) => { if (boxed) return `${boxed}[R.ck(${boxed},${idx},${line},${name})]=${x}`; const t = self.t(); return `(${t}=${a.js})[R.ck(${t},${idx},${line},${name})]=${x}`; },
          ref: () => `R.el(${a.js},${idx},${line},${name})`,
          once: () => { const b = this.t(), k = this.t(); this.last = [b, k]; return `${b}=${a.js},${k}=R.ck(${b},${idx},${line},${name}),`; },
          now: () => { const [b, k] = this.last; return { get: `R.at(${b},${k},${line},${name})`, set: (x) => `${b}[${k}]=${x}` }; }
        };
      }
      if (e.n === "un" && e.op === "*") { const a = this.expr(e.a); if (a.t.k !== "iter") this.star(line); return { t: a.t.of, js: `R.itget(${a.js},${line})`, get: `R.itget(${a.js},${line})`, set: (x) => `R.itset(${a.js},${x},${line})`, ref: () => fail(line, "Так портал поки не вміє") }; }
      if (e.n === "un" && (e.op === "++" || e.op === "--")) { const l = this.lv(e.a); return { ...l, js: l.js }; }
      if (e.n === "as") { return this.lv(e.a); }
      if (e.n === "call" && e.f.n === "mem" && /^(back|front|at)$/.test(e.f.m)) {
        const o = this.expr2(e.f.o); if (o.t.k === "vector") { const b = this.t(); const i = e.f.m === "back" ? `${b}.length-1` : e.f.m === "front" ? "0" : this.value(e.args[0], T.int, line); return { t: o.t.of, js: `R.at(${o.js},${i.replace(b, o.js)},${line})`, get: `R.at(${b}=${o.js},${i},${line})`, set: (x) => `(${b}=${o.js})[R.ck(${b},${i},${line})]=${x}`, ref: () => `R.el(${b}=${o.js},${i},${line})` }; }
      }
      if (what === "запис" && e.n === "bin") fail(line, "Один знак = замість двох", "= записує значення, а порівнює ==.", "Постав ==, якщо порівнюєш. Якщо записуєш, ліворуч має бути лише змінна.");
      if (e.n === "bin" || e.n === "num" || e.n === "str" || e.n === "call" || e.n === "cast") fail(line, what === "cin" ? "cin не може записати сюди" : what === "посилання" ? "Для & потрібна змінна" : "Ліворуч від = має бути змінна", what === "cin" ? "Після >> має стояти змінна." : "Значення не можна записати у вираз або число.", what === "cin" ? "Наприклад: cin >> n;" : "Наприклад: a = 5;");
      fail(line, "Сюди не можна записати значення", "", "");
    }
    expr2(e) { if (e.n === "ix") { const l = this.lv(e); return { t: l.t, js: l.get }; } return this.expr(e); }
    star(line) { fail(line, "Вказівники портал поки не вміє", "Зірочка перед змінною означає вказівник.", "Якщо це множення, перевір, чи є число ліворуч."); }

    step(e, wantOld) { // ++ і --
      const l = this.lv(e.a), line = e.line, sign = e.op === "++" ? "+" : "-";
      if (l.t.k === "iter") { const nx = `R.itadd(${l.get},${sign}1)`; if (!wantOld) return { t: l.t, js: `(${l.set(nx)})` }; const t = this.t(); return { t: l.t, js: `(${t}=${l.get},${l.set(`R.itadd(${t},${sign}1)`)},${t})` }; }
      if (!isNum(l.t) || l.t.k === "bool") fail(line, `${e.op} працює лише з числами`, `А тут ${tn(l.t)}.`, "");
      const pre = l.once ? l.once() : "", w = l.once ? l.now() : l;
      const one = { t: T.int, js: "1", lit: 1n }, next = (g) => this.conv(this.arith(sign, { t: l.t, js: g }, one, line), l.t, line);
      if (e.n === "post" && wantOld) { const t = this.t(); return { t: l.t, js: `(${pre}${t}=${w.get},${w.set(next(t))},${t})` }; }
      return { t: l.t, js: `(${pre}${w.set(next(w.get))})` };
    }
    assign(e) {
      const line = e.line, l = this.lv(e.a);
      if (e.op === "=") {
        if (l.t.k === "arr") fail(line, "Масив не можна записати цілком", "Звичайні масиви копіюють поелементно в циклі.", "Або візьми vector: його можна копіювати знаком =.");
        if (l.t.k === "vector") { const v = this.value(e.b, l.t, line, "="); return { t: l.t, js: `R.asg(${l.js},${v})` }; }
        if (e.b.n === "str" && isNum(l.t)) this.conv({ t: T.cstr, js: "" }, l.t, line, `змінна ${e.a.name || ""}`);
        const b = e.b.n === "init" ? null : this.expr(e.b);
        if (b && isFlt(l.t) && b.idiv) this.notes.push({ line, text: `У рядку ${line} діляться два цілі числа, тому дробова частина губиться ще до запису. Помнож одне з них на 1.0.` });
        return { t: l.t, js: `(${l.set(b ? this.conv(b, l.t, line, "=") : this.value(e.b, l.t, line, "="))})` };
      }
      const op = e.op.slice(0, -1), b = this.expr(e.b), pre = l.once ? l.once() : "", w = l.once ? l.now() : l;
      if (l.t.k === "string" && op === "+") {
        if (isNum(b.t) && b.t.k !== "char") fail(line, "До рядка не можна додати число", "C++ додав би символ із таким кодом, а не цифри.", "Перетвори число на текст: s += to_string(n);");
        return { t: l.t, js: `(${pre}${w.set(`${w.get}+${b.t.k === "char" ? `R.c2s(${b.js})` : this.conv(b, T.string, line)}`)})` };
      }
      const r = this.arith(op, { t: l.t, js: w.get }, b, line);
      return { t: l.t, js: `(${pre}${w.set(this.conv(r, l.t, line, "="))})` };
    }

    // ---------- арифметика ----------
    common(a, b) { const r = RANK[a.k] >= RANK[b.k] ? a : b; return RANK[r.k] < 2 ? T.int : r; }
    arith(op, a, b, line) {
      if (!isNum(a.t) || !isNum(b.t)) {
        if (op === "+" && (a.t.k === "string" || b.t.k === "string")) {
          const side = (x) => isText(x.t) ? x.js : x.t.k === "char" ? `R.c2s(${x.js})` : isNum(x.t) ? fail(line, "Текст і число не додаються", "У C++ плюс склеює лише текст із текстом.", "Перетвори число: to_string(n)") : this.conv(x, T.string, line);
          return { t: T.string, js: `(${side(a)}+${side(b)})` };
        }
        if (a.t.k === "cstr" || b.t.k === "cstr") fail(line, op === "+" ? "Плюс не склеює тексти в лапках" : `Знак ${op} не працює з текстом`, "", op === "+" ? "У cout став між частинами <<. А зі змінною string плюс працює." : "");
        if (a.t.k === "iter" && b.t.k === "iter" && op === "-") return { t: T.ll, js: `BigInt(${a.js}.i-${b.js}.i)` };
        if (a.t.k === "iter" && isInt(b.t)) return { t: a.t, js: `R.itadd(${a.js},${op}${this.conv(b, T.int, line)})` };
        if (a.t.k === "arr" && isInt(b.t) && op === "+") return { t: iter(a.t.of), js: `R.itadd({a:${a.js},i:0},${this.conv(b, T.int, line)})` };
        fail(line, `Знак ${op} тут не працює`, `Ліворуч ${tn(a.t)}, праворуч ${tn(b.t)}.`, "");
      }
      const shift = op === "<<" || op === ">>", t = shift ? this.common(a.t, T.int) : this.common(a.t, b.t);
      if (isFlt(t) && /^(%|<<|>>|&|\||\^)$/.test(op)) fail(line, `Знак ${op} працює лише з цілими числами`, `А тут є ${tn(isFlt(a.t) ? a.t : b.t)}.`, op === "%" ? "Остачу від ділення беруть від int або long long." : "");
      const x = this.conv(a, t, line), y = shift ? this.conv(b, T.int, line) : this.conv(b, t, line);
      if (isFlt(t)) { const r = `(${x}${op}${y})`; return { t, js: t.k === "float" ? `Math.fround${r}` : r }; }
      const idiv = op === "/";
      if (typeof a.lit === "bigint" && typeof b.lit === "bigint" && /^[+*-]$/.test(op) && t.k === "int") { const v = op === "+" ? a.lit + b.lit : op === "-" ? a.lit - b.lit : a.lit * b.lit; if (v >= -2147483648n && v <= 2147483647n) return { t, js: v < 0n ? `(${v})` : String(v), lit: v }; }
      if (b.lit === 0n && (op === "/" || op === "%")) fail(line, "Ділення на нуль", "На нуль ділити не можна.", "");
      if (t.k === "int") {
        const f = { "+": "add", "-": "sub", "*": "mul", "/": "div", "%": "mod" }[op];
        return { t, idiv, js: f ? `R.${f}(${x},${y},${line})` : `(${x}${op}${y})` };
      }
      if (t.k === "uint") { const f = { "*": `(Math.imul(${x},${y})>>>0)`, "/": `(R.nz(${x},${y},${line})>>>0)`, "%": `(R.nzm(${x},${y},${line})>>>0)`, ">>": `(${x}>>>${y})` }[op]; return { t, idiv, js: f || `((${x}${op}${y})>>>0)` }; }
      if (shift) return { t, js: `BigInt.as${t.k === "ll" ? "Int" : "Uint"}N(64,${x}${op}BigInt(${y}))` };
      if (/^[&|^]$/.test(op)) return { t, js: `(${x}${op}${y})` };
      if (t.k === "ll") return { t, idiv, js: `R.${{ "+": "ladd", "-": "lsub", "*": "lmul", "/": "ldiv", "%": "lmod" }[op]}(${x},${y},${line})` };
      return { t, idiv, js: `BigInt.asUintN(64,${op === "/" || op === "%" ? `R.${op === "/" ? "ldiv" : "lmod"}(${x},${y},${line})` : `${x}${op}${y}`})` };
    }
    binary(e) {
      const { op, line } = e;
      if (op === "<<" || op === ">>") {
        const s = this.p.streamOf(e);
        if (s && !this.lookup(s)) {
          if (s === "cout" || s === "cerr") { if (op === ">>") fail(line, "У cout стрілки не в той бік", "Дані йдуть до cout.", "Правильно: cout << a;"); return this.print(e); }
          if (s === "cin") { if (op === "<<") fail(line, "У cin стрілки не в той бік", "Дані йдуть від cin до змінної.", "Правильно: cin >> a;"); return this.read(e); }
          if (e.a.n === "id" && !this.funcs.has(s) && !(s in CONST) && !(s in MANIP)) this.ident(e.a);
          if (s === "endl") fail(line, "Рядок починається з endl", "Команда виведення починається з cout.", "Правильно: cout << endl;");
        }
      }
      if (op === "&&" || op === "||") {
        const chain = (x) => x.n === "bin" && x.op === "==" ; void chain;
        return { t: T.bool, js: `(${this.toCond(this.expr(e.a), line)}${op}${this.toCond(this.expr(e.b), line)}?1:0)` };
      }
      const a = this.expr(e.a), b = this.expr(e.b);
      if (/^(==|!=|<|>|<=|>=)$/.test(op)) {
        if (a.t.k === "ostream" || a.t.k === "manip" || a.t.k === "istream") fail(line, `Порівняння в ${a.t.k === "istream" ? "cin" : "cout"} без дужок`, "Стрілки << виконуються раніше за порівняння.", `Візьми порівняння в дужки: cout << (a ${op} b);`);
        const rel = op === "==" ? "===" : op === "!=" ? "!==" : op;
        if (a.t.k === "bool" && e.a.n === "bin" && !e.a.par && /^[<>]=?$/.test(e.a.op) && /^[<>]=?$/.test(op)) this.notes.push({ line, text: `У рядку ${line} подвійне порівняння. C++ не розуміє 1 < x < 5 так, як математика. Розділи на два: x > 1 && x < 5.` });
        if (isNum(a.t) && isNum(b.t)) { const t = this.common(a.t, b.t); return { t: T.bool, js: `(${this.conv(a, t, line)}${rel}${this.conv(b, t, line)}?1:0)` }; }
        if (isText(a.t) && isText(b.t)) { if (a.t.k === "cstr" && b.t.k === "cstr") fail(line, "Порівнюються два тексти в лапках", "", "Хоч один має бути змінною string."); return { t: T.bool, js: `(${a.js}${rel}${b.js}?1:0)` }; }
        if (a.t.k === "iter" && b.t.k === "iter") return { t: T.bool, js: `(${a.js}.i${rel}${b.js}.i?1:0)` };
        if (a.t.k === "vector" && same(a.t, b.t) && (op === "==" || op === "!=")) return { t: T.bool, js: `(R.eq(${a.js},${b.js})${op === "==" ? "" : "^1"})` };
        if (isText(a.t) && b.t.k === "char" || a.t.k === "char" && isText(b.t)) fail(line, "Порівнюються рядок і символ", "string беруть у подвійні лапки, char — в одинарні.", `Напиши так: ${op} "…"`);
        fail(line, "Порівнюються різні речі", `Ліворуч ${tn(a.t)}, праворуч ${tn(b.t)}.`, isText(a.t) || isText(b.t) ? "Текст порівнюють із текстом, число з числом." : "");
      }
      return this.arith(op, a, b, line);
    }
    unary(e) {
      const { op, line } = e;
      if (op === "++" || op === "--") return this.step(e, true);
      if (op === "&") fail(line, "Вказівники портал поки не вміє", "Знак & перед змінною бере її адресу.", "Якщо це «і», постав два знаки: &&.");
      if (op === "*") { const l = this.lv(e); return { t: l.t, js: l.get }; }
      const a = this.expr(e.a);
      if (op === "!") return { t: T.bool, js: `(${this.toCond(a, line)}?0:1)` };
      if (!isNum(a.t)) fail(line, `Знак ${op} працює лише з числами`, `А тут ${tn(a.t)}.`, "");
      const t = RANK[a.t.k] < 2 ? T.int : a.t, x = this.conv(a, t, line);
      if (op === "+") return { t, js: x };
      if (op === "~") return { t, js: isBig(t) ? `BigInt.as${t.k === "ll" ? "Int" : "Uint"}N(64,~${x})` : t.k === "uint" ? `(~${x}>>>0)` : `(~${x})` };
      if (typeof a.lit === "bigint" && !isFlt(t)) return { t, js: isBig(t) ? `(${-a.lit}n)` : `(${-a.lit})`, lit: -a.lit };
      if (isFlt(t)) return { t, js: `(-${x})` };
      if (isBig(t)) return { t, js: `BigInt.as${t.k === "ll" ? "Int" : "Uint"}N(64,-${x})` };
      return { t, js: t.k === "uint" ? `(-${x}>>>0)` : `R.sub(0,${x},${line})` };
    }

    // ---------- cout і cin ----------
    parts(e) { const l = []; while (e.n === "bin" && (e.op === "<<" || e.op === ">>") && !(e.par && this.p.streamOf(e) === null)) { l.unshift(e); e = e.a; } l.unshift(e); return l; }
    print(e) {
      const [head, ...rest] = this.parts(e); this.ident(head);
      const js = rest.map((x) => { if (x.op !== "<<") fail(x.line, "У cout стрілки не в той бік", "Дані йдуть до cout.", "Правильно: cout << a;"); return this.put(x.b, x.line); });
      return { t: T.ostream, js: `(${js.join(",")})` };
    }
    put(n, line) {
      if (n.n === "call" && n.f.n === "id" && !this.lookup(n.f.name) && /^(setprecision|setw|setfill)$/.test(n.f.name)) {
        this.stdName(n.f, "iomanip"); const f = n.f.name; if (n.args.length !== 1) fail(line, `У ${f} має бути одне значення`, "", `Наприклад: ${f}(2)`);
        return f === "setfill" ? `io.fc=R.c2s(${this.value(n.args[0], T.char, line, "setfill")})` : `io.${f === "setw" ? "w" : "pr"}=${this.value(n.args[0], T.int, line, f)}`;
      }
      const a = this.expr(n);
      switch (a.t.k) {
        case "string": case "cstr": return `io.s(${a.js})`;
        case "char": return `io.s(R.c2s(${a.js}))`;
        case "bool": return `io.b(${a.js})`;
        case "float": case "double": return `io.d(${a.js})`;
        case "manip": return a.js;
        case "ostream": case "istream": fail(line, "Зайве cout усередині рядка", "", "На початку команди cout пишуть один раз."); break;
        case "void": fail(line, "Функція нічого не повертає", "Її тип void, тож друкувати нема чого.", "Виклич її окремою командою або зміни тип на int."); break;
        case "fn": fail(line, "Функцію не викликано", "", "Додай дужки: f()"); break;
        case "vector": case "arr": case "init": fail(line, `cout не вміє друкувати ${a.t.k === "arr" ? "масив" : "vector"} цілком`, "Елементи друкують по одному.", "Наприклад: for (int i = 0; i < n; i++) cout << a[i] << \" \";"); break;
        case "iter": fail(line, "cout не вміє друкувати ітератор", "", "Постав зірочку, щоб узяти значення: *max_element(…)"); break;
        default: return `io.s(String(${a.js}))`;
      }
    }
    read(e) {
      const [head, ...rest] = this.parts(e); this.ident(head);
      const js = rest.map((x) => {
        if (x.op !== ">>") fail(x.line, "У cin стрілки не в той бік", "Дані йдуть від cin до змінної.", "Правильно: cin >> a;");
        if (x.b.n === "id" && x.b.name === "endl") fail(x.line, "endl не пишуть у cin", "Перехід на новий рядок потрібен лише під час виведення.", "Прибери >> endl.");
        const l = this.lv(x.b, "cin");
        if (l.t.k === "arr" && l.t.of.k === "char") fail(x.line, "Для тексту візьми string", "Масиви char портал поки не вміє читати цілком.", "Правильно: string s; cin >> s;");
        if (isBox(l.t)) fail(x.line, "cin не читає масив цілком", "Елементи читають по одному.", "Наприклад: for (int i = 0; i < n; i++) cin >> a[i];");
        const pre = l.once ? l.once() : "", w = l.once ? l.now() : l, t = this.t(), k = l.t.k;
        const get = k === "string" ? "io.word()" : k === "char" ? "io.char()" : isFlt(l.t) ? "io.real()" : `io.int(${JSON.stringify(k)})`;
        return `(${pre}${t}=yield* ${get},${t}!==undefined&&(${w.set(t)}))`;
      });
      return { t: T.istream, js: `(io.L=${e.line},${js.join(",")})` };
    }

    // ---------- виклики ----------
    call(e) {
      const line = e.line, f = e.f;
      if (f.n === "mem") return this.method(e, f, line);
      if (f.n !== "id") { if (f.n === "scope") return { t: T.int, js: "0" }; fail(line, "Це не функція", "Круглі дужки пишуть після назви функції.", "Якщо це множення, постав знак *."); }
      const v = this.lookup(f.name);
      if (v) {
        if (v.t.k === "fn") return { t: T.int, js: `R.sync(${v.js}(${e.args.map((a) => this.expr(a).js).join(",")}))` };
        fail(line, `${f.name} — змінна, а не функція`, "Після змінної не пишуть круглі дужки.", "Якщо це множення, постав *. Якщо елемент масиву, візьми квадратні дужки [ ].");
      }
      if (this.funcs.has(f.name)) return this.userCall(e, this.funcs.get(f.name), line);
      return this.builtin(e, f, line);
    }
    userCall(e, d, line) {
      d.used = line; const need = d.params.filter((p) => !p.def).length;
      if (e.args.length < need || e.args.length > d.params.length) fail(line, `${d.name}() чекає ${d.params.length} знач., а отримала ${e.args.length}`, `Параметри функції — у рядку ${d.line}.`, "Перелічи значення через кому в тому ж порядку.");
      const args = d.params.map((p, i) => {
        const t = this.arrType(p.t), n = e.args[i] || p.def;
        if (p.ref && !p.isConst) { const l = this.lv(n, "посилання"); if (isBox(t)) { if (!isBox(l.t)) fail(line, `${d.name}() чекає масив`, "", ""); return l.js; } if (!same(l.t, t)) fail(line, `Для & потрібна змінна типу ${tn(t)}`, `А ця має тип ${tn(l.t)}.`, "Типи змінної й параметра мають збігатися."); return l.ref(); }
        if (p.ref) { const x = n.n === "init" ? { t, js: this.value(n, t, line) } : this.expr(n); return this.conv(x, t, line, `параметр ${p.name}`); }
        return this.value(n, t, line, `параметр ${p.name || i + 1}`);
      });
      return { t: d.ret, fresh: true, js: d.slow ? `(yield* f_${d.name}(${args.join(",")}))` : `f_${d.name}(${args.join(",")})` };
    }
    range(e, line) { // v.begin(), v.end() або a, a + n
      const it = (n) => { const x = this.expr(n); return x.t.k === "arr" ? { t: iter(x.t.of), js: `{a:${x.js},i:0}` } : x; };
      if (e.args.length < 2) fail(line, `Не вистачає значень у ${e.f.name}()`, "Потрібні початок і кінець.", "Наприклад: sort(a.begin(), a.end()); або sort(a, a + n);");
      const a = it(e.args[0]), b = it(e.args[1]);
      if (a.t.k !== "iter" || b.t.k !== "iter") fail(line, `${e.f.name}() чекає початок і кінець`, "", "Для vector: a.begin(), a.end(). Для масиву: a, a + n.");
      return [a, b];
    }
    order(n, of, line) {
      if (!n) return ""; const x = this.expr(n); if (x.t.k !== "fn") fail(line, "Третім має бути правило порівняння", "", "Наприклад: greater<int>()");
      return `,${x.slow ? `R.un(${x.js})` : x.js}`;
    }
    builtin(e, f, line) {
      const n = f.name, A = e.args, num = (i) => this.value(A[i], T.double, line, `${n}()`);
      const want = (k, ex) => { if (A.length !== k) fail(line, `${n}() чекає ${k} знач., а отримала ${A.length}`, "", `Наприклад: ${ex}`); };
      if (NEEDS[n]) this.stdName({ ...f, std: f.std || /^(printf|scanf|rand|srand|time|pow|sqrt|fabs|floor|ceil|round|abs)$/.test(n) }, NEEDS[n]);
      if (MATH1.includes(n)) { want(1, `${n}(x)`); return { t: T.double, js: `Math.${n}(${num(0)})` }; }
      const strs = () => { const s = this.expr(A[0]); if (!isText(s.t)) fail(line, `${n}() чекає текст`, `А тут ${tn(s.t)}.`, ""); return s.js; };
      switch (n) {
        case "pow": want(2, "pow(2, 10)"); return { t: T.double, js: `Math.pow(${num(0)},${num(1)})` };
        case "hypot": want(2, "hypot(a, b)"); return { t: T.double, js: `Math.hypot(${num(0)},${num(1)})` };
        case "round": want(1, "round(x)"); return { t: T.double, js: `R.round(${num(0)})` };
        case "fabs": want(1, "fabs(x)"); return { t: T.double, js: `Math.abs(${num(0)})` };
        case "abs": case "llabs": { want(1, "abs(a)"); const a = this.expr(A[0]); if (!isNum(a.t)) this.conv(a, T.int, line, "abs()"); const t = this.common(a.t, T.int); return { t, js: isBig(t) ? `R.labs(${this.conv(a, t, line)})` : `Math.abs(${this.conv(a, t, line)})` }; }
        case "min": case "max": {
          this.stdName(f, null);
          if (A.length === 1) { this.stdName(f, "algorithm"); const l = this.expr(A[0]); if (l.t.k !== "init") fail(line, `${n}() чекає два значення`, "", `Наприклад: ${n}(a, b) або ${n}({a, b, c})`); return { t: l.of, js: `R.${n}of(${l.js})` }; }
          want(2, `${n}(a, b)`); const a = this.expr(A[0]), b = this.expr(A[1]);
          if (!same(a.t, b.t) && !(isText(a.t) && isText(b.t))) fail(line, `${n}() порівнює лише однакові типи`, `Тут ${tn(a.t)} і ${tn(b.t)}.`, isNum(a.t) && isNum(b.t) ? `Зроби типи однаковими: ${n}(a, (${tn(this.common(a.t, b.t))})b)` : "");
          return { t: a.t, js: `R.${n}2(${a.js},${b.js})` };
        }
        case "swap": { this.stdName(f, null); want(2, "swap(a, b)"); const a = this.lv(A[0]), b = this.lv(A[1]); if (!same(a.t, b.t)) fail(line, "swap() міняє змінні одного типу", `Тут ${tn(a.t)} і ${tn(b.t)}.`, ""); if (isBox(a.t)) return { t: T.void, js: `R.swp(${a.js},${b.js})` }; return { t: T.void, js: `R.swr(${a.ref()},${b.ref()})` }; }
        case "sort": case "reverse": case "stable_sort": { const [a, b] = this.range(e, line); return { t: T.void, js: `R.${n === "reverse" ? "rev" : "sort"}(${a.js},${b.js}${n === "reverse" ? "" : this.order(A[2], a.t.of, line)})` }; }
        case "max_element": case "min_element": { const [a, b] = this.range(e, line); return { t: a.t, js: `R.${n === "max_element" ? "maxe" : "mine"}(${a.js},${b.js})` }; }
        case "accumulate": { const [a, b] = this.range(e, line); if (!A[2]) fail(line, "accumulate() чекає початкове значення", "", "Наприклад: accumulate(a.begin(), a.end(), 0)"); const s = this.expr(A[2]); return { t: s.t.k === "cstr" ? T.string : s.t, js: `R.acc(${a.js},${b.js},${s.js},(p,x)=>${this.conv(isNum(s.t) ? this.arith("+", { t: s.t, js: "p" }, { t: a.t.of, js: "x" }, line) : { t: s.t, js: "p+x" }, s.t.k === "cstr" ? T.string : s.t, line)})` }; }
        case "count": { const [a, b] = this.range(e, line); return { t: T.ll, js: `BigInt(R.cnt(${a.js},${b.js},${this.value(A[2], a.t.of, line)}))` }; }
        case "count_if": { const [a, b] = this.range(e, line), c = this.expr(A[2]); return { t: T.ll, js: `BigInt(R.cntif(${a.js},${b.js},${c.slow ? `R.un(${c.js})` : c.js}))` }; }
        case "find": { const [a, b] = this.range(e, line); return { t: a.t, js: `R.find(${a.js},${b.js},${this.value(A[2], a.t.of, line)})` }; }
        case "fill": { const [a, b] = this.range(e, line); return { t: T.void, js: `R.fill(${a.js},${b.js},${this.value(A[2], a.t.of, line)})` }; }
        case "gcd": case "lcm": case "__gcd": { want(2, `${n}(a, b)`); const a = this.expr(A[0]), b = this.expr(A[1]), t = this.common(a.t, b.t); if (isFlt(t)) fail(line, `${n}() працює з цілими числами`, "", ""); return { t, js: this.conv({ t: T.ll, js: `R.${n === "lcm" ? "lcm" : "gcd"}(${this.conv(a, T.ll, line)},${this.conv(b, T.ll, line)})` }, t, line) }; }
        case "to_string": { this.stdName(f, null); want(1, "to_string(n)"); const a = this.expr(A[0]); if (!isNum(a.t)) fail(line, "to_string() чекає число", `А тут ${tn(a.t)}.`, ""); return { t: T.string, js: isFlt(a.t) ? `R.fixed(${a.js},6)` : `String(${a.t.k === "bool" ? `+${a.js}` : a.js})` }; }
        case "stoi": case "stoll": case "stol": this.stdName(f, null); want(1, `${n}(s)`); return n === "stoi" ? { t: T.int, js: `R.stoi(${strs()},${line})` } : { t: T.ll, js: `R.stoll(${strs()},${line})` };
        case "stod": case "stof": this.stdName(f, null); want(1, "stod(s)"); return { t: T.double, js: `R.stod(${strs()},${line})` };
        case "isdigit": case "isalpha": case "isupper": case "islower": case "isalnum": case "isspace": case "ispunct": want(1, `${n}(c)`); return { t: T.int, js: `R.is(${this.value(A[0], T.int, line, n)},${JSON.stringify(n)})` };
        case "toupper": case "tolower": want(1, `${n}(c)`); return { t: T.int, js: `R.${n}(${this.value(A[0], T.int, line, n)})` };
        case "getline": { this.stdName(f, "iostream"); const s = A[0]; if (s?.name !== "cin") fail(line, "getline() читає з cin", "", "Правильно: getline(cin, s);"); const l = this.lv(A[1] || fail(line, "getline() без змінної", "", "Правильно: getline(cin, s);"), "cin"); if (l.t.k !== "string") fail(line, "getline() читає лише в string", `А тут ${tn(l.t)}.`, "Для чисел бери cin >> n;"); const t = this.t(); return { t: T.istream, js: `(${t}=yield* io.line(${line}${A[2] ? `,R.c2s(${this.value(A[2], T.char, line)})` : ""}),${t}!==undefined&&(${l.set(t)}))` }; }
        case "printf": return { t: T.int, js: `io.printf(${line},[${A.map((a) => { const x = this.expr(a); return isText(x.t) ? x.js : isNum(x.t) ? (x.t.k === "bool" ? `+${x.js}` : x.js) : this.conv(x, T.int, line, "printf"); }).join(",")}])` };
        case "scanf": { const fm = A[0]?.n === "str" ? A[0].v : fail(line, "scanf() починається з формату", "", 'Наприклад: scanf("%d", &a);'); const sp = fm.match(/%(lld|ld|lf|d|f|c|s|u)/g) || []; if (sp.length !== A.length - 1) fail(line, "У scanf не збігається кількість", `У форматі ${sp.length} місць, а змінних ${A.length - 1}.`, ""); return { t: T.int, js: `(${sp.map((s, i) => { const a = A[i + 1]; if (a.n !== "un" || a.op !== "&") fail(line, "У scanf перед змінною потрібен &", "", 'Наприклад: scanf("%d", &a);'); const l = this.lv(a.a, "cin"), t = this.t(); return `(${t}=yield* ${s === "%c" ? "io.char()" : /f/.test(s) ? "io.real()" : `io.int(${JSON.stringify(l.t.k)})`},${t}!==undefined&&(${l.set(t)}))`; }).join(",")},${sp.length})` }; }
        case "rand": return { t: T.int, js: "R.rand()" };
        case "srand": A.forEach((a) => this.expr(a)); return { t: T.void, js: "0" };
        case "time": return { t: T.ll, js: "BigInt(Math.floor(Date.now()/1000))" };
        // Налаштування справжньої консолі: у браузері українські літери й так працюють
        case "system": case "_getch": case "getch": case "SetConsoleOutputCP": case "SetConsoleCP": case "setlocale": return { t: T.int, js: "0" };
        case "getchar": return { t: T.int, js: `R.or(yield* io.raw(),-1)` };
        case "setprecision": case "setw": case "setfill": return { t: T.manip, js: this.put(e, line) };
        case "exit": return { t: T.void, js: `R.exit()` };
      }
      if (f.name in MANIP) return { t: T.manip, js: MANIP[f.name] };
      this.unknown(f, true);
    }
    method(e, f, line) {
      const m = f.m, A = e.args;
      if (f.o.n === "id" && !this.lookup(f.o.name) && /^(cin|cout)$/.test(f.o.name)) {
        this.ident(f.o);
        if (m === "tie" || m === "sync_with_stdio" || m === "flush" || m === "clear") return { t: T.int, js: m === "clear" ? "(io.ok=true,0)" : "0" };
        if (m === "ignore") return { t: T.istream, js: `(yield* io.skip(${A.length ? `Number(${this.expr(A[0]).js})` : 1},${A[1] ? this.value(A[1], T.char, line) : "null"}))` };
        if (m === "get") { if (A.length) { const l = this.lv(A[0], "cin"), t = this.t(); return { t: T.istream, js: `(${t}=yield* io.raw(),${t}!==undefined&&(${l.set(t)}))` }; } return { t: T.int, js: "R.or(yield* io.raw(),-1)" }; }
        if (m === "fail" || m === "eof") return { t: T.bool, js: "(io.ok?0:1)" };
        if (m === "good") return { t: T.bool, js: "(io.ok?1:0)" };
        if (m === "precision") return { t: T.int, js: `(io.pr=${this.value(A[0], T.int, line)})` };
        if (m === "setf") return { t: T.int, js: "(io.fix=1)" };
        if (m === "width") return { t: T.int, js: `(io.w=${this.value(A[0], T.int, line)})` };
        fail(line, `cin/cout не має команди .${m}()`, "", "");
      }
      const o = f.o.n === "ix" || f.o.n === "id" ? this.lv(f.o, "посилання") : null, x = o ? { t: o.t, js: o.get } : this.expr(f.o), t = x.t;
      const change = () => { if (f.o.n === "id" && this.lookup(f.o.name)?.isConst) fail(line, `Константу ${f.o.name} не можна змінювати`, "Вона оголошена як const.", ""); if (!o) fail(line, `.${m}() змінює лише змінну`, "", ""); return o; };
      const int = (i) => this.value(A[i], T.int, line, `.${m}()`), want = (k) => { if (A.length < k) fail(line, `.${m}() чекає ${k} знач.`, `А отримала ${A.length}.`, ""); };
      if (t.k === "string") {
        const s = x.js, str = (i) => { const a = this.expr(A[i]); return a.t.k === "char" ? `R.c2s(${a.js})` : this.conv(a, T.string, line, `.${m}()`); };
        switch (m) {
          case "size": case "length": return { t: T.ull, js: `BigInt(${s}.length)` };
          case "empty": return { t: T.bool, js: `(${s}.length?0:1)` };
          case "substr": want(1); return { t: T.string, js: `R.sub_s(${s},${int(0)},${A[1] ? this.value(A[1], T.double, line) : "Infinity"},${line})` };
          case "find": want(1); return { t: T.ull, js: `R.npos(${s}.indexOf(${str(0)},${A[1] ? int(1) : 0}))` };
          case "rfind": want(1); return { t: T.ull, js: `R.npos(${s}.lastIndexOf(${str(0)}))` };
          case "back": return { t: T.char, js: `R.ch(${s},${s}.length-1,${line})` };
          case "front": return { t: T.char, js: `R.ch(${s},0,${line})` };
          case "at": want(1); return { t: T.char, js: `R.ch(${s},${int(0)},${line},1)` };
          case "c_str": return { t: T.string, js: s };
          case "push_back": want(1); return { t: T.void, js: change().set(`${s}+R.c2s(${this.value(A[0], T.char, line, ".push_back()")})`) };
          case "append": want(1); return { t: T.void, js: change().set(`${s}+${str(0)}`) };
          case "pop_back": return { t: T.void, js: change().set(`${s}.slice(0,-1)`) };
          case "clear": return { t: T.void, js: change().set('""') };
          case "insert": want(2); { const p = this.expr(A[0]); return { t: T.void, js: change().set(p.t.k === "iter" ? `R.ins(${s},${p.js}.i,R.c2s(${this.value(A[1], T.char, line)}),${line})` : A[2] ? `R.ins(${s},${int(0)},R.c2s(${this.value(A[2], T.char, line)}).repeat(${int(1)}),${line})` : `R.ins(${s},${int(0)},${str(1)},${line})`) }; }
          case "erase": want(1); { const p = this.expr(A[0]); return { t: T.void, js: change().set(p.t.k === "iter" ? `R.del(${s},${p.js}.i,1,${line})` : `R.del(${s},${int(0)},${A[1] ? int(1) : "Infinity"},${line})`) }; }
          case "replace": want(3); return { t: T.void, js: change().set(`R.rep(${s},${int(0)},${int(1)},${str(2)},${line})`) };
          case "compare": want(1); return { t: T.int, js: `R.cmp(${s},${str(0)})` };
          case "begin": return { t: iter(T.char), js: `{r:${change().ref()},i:0}` };
          case "end": return { t: iter(T.char), js: `{r:${change().ref()},i:${s}.length}` };
          case "rbegin": case "rend": return { t: iter(T.char), js: `{r:${change().ref()},i:${m === "rbegin" ? 0 : `${s}.length`},b:1}` };
        }
        const near = similar(m, "size length empty substr find back front push_back pop_back clear insert erase replace".split(" "));
        fail(line, `string не має команди .${m}()`, "", near ? `Може, .${near}()?` : "");
      }
      if (t.k === "vector") {
        const v = x.js, of = t.of, one = (i) => this.value(A[i], of, line, `.${m}()`);
        switch (m) {
          case "size": return { t: T.ull, js: `BigInt(${v}.length)` };
          case "empty": return { t: T.bool, js: `(${v}.length?0:1)` };
          case "push_back": case "emplace_back": want(1); change(); return { t: T.void, js: `${v}.push(${one(0)})` };
          case "pop_back": change(); return { t: T.void, js: `R.popb(${v},${line})` };
          case "back": return { t: of, js: `R.at(${v},${v}.length-1,${line})` };
          case "front": return { t: of, js: `R.at(${v},0,${line})` };
          case "at": want(1); return { t: of, js: `R.at(${v},${int(0)},${line})` };
          case "clear": change(); return { t: T.void, js: `${v}.length=0` };
          case "resize": case "assign": want(m === "assign" ? 2 : 1); change(); return { t: T.void, js: `R.${m}(${v},${int(0)},()=>${A[1] ? one(1) : this.zero(of)},${line})` };
          case "reserve": return { t: T.void, js: "0" };
          case "insert": want(2); change(); return { t: T.void, js: `R.vins(${v},${this.expr(A[0]).js},${one(1)},${line})` };
          case "erase": want(1); change(); { const a = this.expr(A[0]), b = A[1] ? this.expr(A[1]) : null; return { t: T.void, js: `R.vdel(${v},${a.js},${b ? b.js : "null"},${line})` }; }
          case "begin": return { t: iter(of), js: `{a:${v},i:0}` };
          case "end": return { t: iter(of), js: `{a:${v},i:${v}.length}` };
          case "rbegin": case "rend": return { t: iter(of), js: `{a:${v},i:${m === "rbegin" ? 0 : `${v}.length`},b:1}` };
        }
        const near = similar(m, "size empty push_back pop_back back front clear resize insert erase begin end".split(" "));
        fail(line, `vector не має команди .${m}()`, m === "append" || m === "add" ? "append() — це Python." : "", m === "append" || m === "add" ? "У C++ додає .push_back(x)." : near ? `Може, .${near}()?` : "");
      }
      if (t.k === "arr") fail(line, `У звичайного масиву немає .${m}()`, "Масив не знає своєї довжини.", "Тримай кількість елементів в окремій змінній n.");
      fail(line, `Після ${f.o.name || "цього значення"} не можна писати крапку`, `Тип ${tn(t)} не має команд.`, "");
    }
    make(t, A, line) {
      if (t.k === "string") {
        if (!A.length) return '""'; const a = this.expr(A[0]);
        if (A.length === 2 && isInt(a.t)) return `R.c2s(${this.value(A[1], T.char, line, "string")}).repeat(R.len(${this.conv(a, T.int, line)},${line}))`;
        if (A.length === 1 && isInt(a.t) && a.t.k !== "char") fail(line, "string так не створити", "", 'Наприклад: string s(5, \'*\');');
        return a.t.k === "char" ? `R.c2s(${a.js})` : this.conv(a, T.string, line);
      }
      if (t.k === "vector") {
        if (!A.length) return "[]"; const a = this.expr(A[0]);
        if (a.t.k === "iter") return `R.slice(${a.js},${this.expr(A[1]).js})`;
        if (a.t.k === "vector" && same(a.t, t)) return this.dup(a.js, t);
        return `R.fillv(${this.conv(a, T.int, line, "розмір vector")},()=>${A[1] ? this.value(A[1], t.of, line, "vector") : this.zero(t.of)},${line})`;
      }
      if (isNum(t) && A.length === 1) return this.value(A[0], t, line, "=");
      if (isNum(t) && !A.length) return this.zero(t);
      fail(line, `${tn(t)} так не створити`, "", "");
    }
  }

  // =========================================================
  // ВИКОНАННЯ
  // =========================================================
  const INT = (r) => r | 0;

  const show = (raw) => new TextDecoder().decode(Uint8Array.from(raw, (c) => c.charCodeAt(0)));

  function runtime(notes, io) {
    const once = new Set();
    const over = (r, line, type) => { const k = `${type}${line}`; if (!once.has(k)) { once.add(k); notes.push({ line, text: type === "int" ? `У рядку ${line} число не вмістилося в int (понад 2 мільярди) і зіпсувалося. Візьми long long.` : `У рядку ${line} число не вмістилося навіть у long long.` }); } return r; };
    const S = (r, line) => { const w = BigInt.asIntN(64, r); return w === r ? r : over(w, line, "ll"); };
    const zero = (line) => fail(line, "Ділення на нуль", "Справжня програма тут аварійно зупиняється.", "Перевір дільник перед діленням: if (b != 0)");
    const out = (a, i, line, name) => {
      const n = a.length;
      if (i >= 0 && i < n) fail(line, `Елемент ${name || "масиву"}[${i}] ще не має значення`, "У ньому випадкове сміття.", "Спершу запиши туди значення або обнули масив: int a[100] = {};");
      fail(line, `Вихід за межі: ${name || "масив"}[${i}]`, n ? `Елементів ${n}, їхні номери від 0 до ${n - 1}.` : "Тут ще немає жодного елемента.", i === n ? "Останній номер на одиницю менший за кількість. Перевір умову циклу: i < n, а не i <= n." : i < 0 ? "Номер не може бути від’ємним." : "Перевір номер елемента.");
    };
    const box = (it) => it.a || Array.from(it.r.v, (c) => c.charCodeAt(0) << 24 >> 24);
    const back = (it, arr) => { if (!it.a) it.r.v = arr.map((c) => String.fromCharCode(c & 255)).join(""); };
    const len = (n, line) => { if (n < 0) fail(line, "Від’ємний розмір", `Не можна створити ${n} елементів.`, ""); if (n > 2e7) fail(line, "Забагато пам’яті", `Просиш ${n} елементів.`, "Перевір розмір масиву: можливо, змінну ще не прочитано."); return n; };
    const pos = (s, p, line) => { if (p < 0 || p > s.length) fail(line, `Вихід за межі рядка: позиція ${p}`, `У рядку ${s.length} символів.`, "Перевір номер символу."); };
    const cmp = (a, b) => a < b ? -1 : a > b ? 1 : 0;
    /** Змінна порожня, бо cin її так і не прочитав: пояснюємо справжню причину */
    const unread = (line, name) => {
      if (io.bad) fail(io.L, `cin чекав число, а отримав «${show(io.bad)}»`, `Тому змінна ${name} лишилась без значення.`, "Перевір тип змінної: для тексту бери string.");
      if (io.starved) fail(io.L, "Дані вже скінчились, а cin ще чекає", `Змінній ${name} нічого не дісталося.`, "Порахуй, скільки чисел дано і скільки читає програма.");
    };
    const R = {
      n: 0,
      add: (a, b, l) => { const r = a + b; return INT(r) === r ? INT(r) : over(INT(r), l, "int"); },
      sub: (a, b, l) => { const r = a - b; return INT(r) === r ? INT(r) : over(INT(r), l, "int"); },
      mul: (a, b, l) => { const r = a * b; return INT(r) === r ? INT(r) : over(Math.imul(a, b), l, "int"); },
      div: (a, b, l) => b === 0 ? zero(l) : INT(a / b), mod: (a, b, l) => b === 0 ? zero(l) : INT(a % b),
      nz: (a, b, l) => b === 0 ? zero(l) : a / b, nzm: (a, b, l) => b === 0 ? zero(l) : a % b,
      ladd: (a, b, l) => S(a + b, l), lsub: (a, b, l) => S(a - b, l), lmul: (a, b, l) => S(a * b, l), ldiv: (a, b, l) => b === 0n ? zero(l) : a / b, lmod: (a, b, l) => b === 0n ? zero(l) : a % b,
      l2i: (x, l) => { const r = Number(BigInt.asIntN(32, x)); return BigInt(r) === x ? r : over(r, l, "int"); },
      d2i: (x, l) => { const r = Math.trunc(x); return r >= -2147483648 && r <= 2147483647 ? INT(r) : over(-2147483648, l, "int"); },
      d2l: (x, l) => Number.isFinite(x) && Math.abs(x) < 9.3e18 ? BigInt(Math.trunc(x)) : over(-9223372036854775808n, l, "ll"),
      labs: (x) => x < 0n ? -x : x, round: (x) => x < 0 ? -Math.round(-x) : Math.round(x),
      u: (x, line, name) => x === undefined ? unread(line, name) || fail(line, `Змінна ${name} ще не має значення`, "У ній випадкове сміття, тому відповідь щоразу інша.", `Дай їй початкове значення: ${name} = 0; або прочитай через cin.`) : x,
      or: (x, y) => x === undefined ? y : x,
      noret: (line, name) => fail(line, `Функція ${name}() нічого не повернула`, "Вона дійшла до кінця без return.", "Додай return для всіх випадків."),
      at: (a, i, line, name) => { const x = a[i]; return x === undefined ? out(a, i, line, name) : x; },
      ck: (a, i, line, name) => i >= 0 && i < a.length ? i : out(a, i, line, name),
      el: (a, i, line, name) => { R.ck(a, i, line, name); return { get v() { return R.at(a, i, line, name); }, set v(x) { a[i] = x; } }; },
      mk: (dims, z, line) => { let total = 1; dims.forEach((d) => { total *= len(d, line); }); len(total, line); const go = (k) => k === dims.length - 1 ? new Array(dims[k]).fill(z) : Array.from({ length: dims[k] }, () => go(k + 1)); return go(0); },
      pad: (a, n, z) => { while (a.length < n) a.push(z()); return a; },
      fillv: (n, z, line) => Array.from({ length: len(n, line) }, z), len,
      resize: (v, n, z, line) => { len(n, line); if (v.length > n) v.length = n; while (v.length < n) v.push(z()); },
      assign: (v, n, z, line) => { v.length = 0; R.resize(v, n, z, line); },
      asg: (a, b) => { if (a !== b) { a.length = 0; for (const x of b) a.push(x); } return a; },
      swp: (a, b) => { const c = a.slice(); R.asg(a, b.slice()); R.asg(b, c); }, swr: (a, b) => { const c = a.v; a.v = b.v; b.v = c; },
      eq: (a, b) => a.length === b.length && a.every((x, i) => Array.isArray(x) ? R.eq(x, b[i]) : x === b[i]) ? 1 : 0,
      popb: (v, line) => { if (!v.length) fail(line, "pop_back() з порожнього vector", "Видаляти вже нема чого.", "Перевір спершу: if (!v.empty())"); v.pop(); },
      vins: (v, it, x, line) => { if (it.i < 0 || it.i > v.length) out(v, it.i, line); v.splice(it.i, 0, x); }, vdel: (v, a, b, line) => { if (a.i < 0 || a.i >= v.length) { if (!b) out(v, a.i, line); return; } v.splice(a.i, b ? b.i - a.i : 1); },
      slice: (a, b) => a.b ? box(a).slice().reverse().slice(a.i, b.i) : box(a).slice(a.i, b.i),
      // рядки
      c2s: (c) => String.fromCharCode(c & 255),
      ch: (s, i, line, strict) => { if (i === s.length && !strict) return 0; pos(s, i, line); if (i >= s.length) pos(s, i + 1, line); return s.charCodeAt(i) << 24 >> 24; },
      setch: (s, i, c, line) => { if (i < 0 || i >= s.length) fail(line, `Вихід за межі рядка: символ ${i}`, s.length ? `Символів ${s.length}, їхні номери від 0 до ${s.length - 1}.` : "Рядок порожній.", "Щоб дописати символ у кінець, бери s += c;"); return s.slice(0, i) + String.fromCharCode(c & 255) + s.slice(i + 1); },
      sub_s: (s, p, n, line) => { pos(s, p, line); return n < 0 ? s.slice(p) : s.slice(p, p + n); },
      npos: (i) => i < 0 ? 18446744073709551615n : BigInt(i),
      ins: (s, p, t, line) => { pos(s, p, line); return s.slice(0, p) + t + s.slice(p); }, del: (s, p, n, line) => { pos(s, p, line); return s.slice(0, p) + (n === Infinity ? "" : s.slice(p + n)); }, rep: (s, p, n, t, line) => { pos(s, p, line); return s.slice(0, p) + t + s.slice(p + n); },
      cmp, stoi: (s, line) => { const v = R.stoll(s, line); return v > 2147483647n || v < -2147483648n ? fail(line, `Число ${s} не вміщається в int`, "stoi() працює лише з int.", "Візьми stoll().") : Number(v); },
      stoll: (s, line) => { const m = /^\s*([+-]?\d+)/.exec(s); return m ? BigInt(m[1]) : fail(line, `«${s}» — не число`, "Його не можна перетворити.", "Перевір, що в рядку справді цифри."); },
      stod: (s, line) => { const v = parseFloat(s); return Number.isNaN(v) ? fail(line, `«${s}» — не число`, "", "") : v; },
      is: (c, n) => { const s = String.fromCharCode(c & 255); return { isdigit: /\d/, isalpha: /[A-Za-z]/, isupper: /[A-Z]/, islower: /[a-z]/, isalnum: /[A-Za-z\d]/, isspace: /\s/, ispunct: /[!-/:-@[-`{-~]/ }[n].test(s) ? 1 : 0; },
      toupper: (c) => c >= 97 && c <= 122 ? c - 32 : c, tolower: (c) => c >= 65 && c <= 90 ? c + 32 : c,
      // набори
      min2: (a, b) => b < a ? b : a, max2: (a, b) => a < b ? b : a, minof: (l) => l.reduce((a, b) => b < a ? b : a), maxof: (l) => l.reduce((a, b) => a < b ? b : a),
      lt: (a, b) => a < b ? 1 : 0, gt: (a, b) => a > b ? 1 : 0, un: (f) => (...a) => R.sync(f(...a)), sync: (g) => { if (!g?.next) return g; for (;;) { const r = g.next(); if (r.done) return r.value; } },
      itadd: (it, k) => ({ ...it, i: it.i + k }), itget: (it, line) => { const a = box(it), i = it.b ? a.length - 1 - it.i : it.i; return R.at(a, i, line); }, itset: (it, x, line) => { const a = box(it), i = it.b ? a.length - 1 - it.i : it.i; a[R.ck(a, i, line)] = x; back(it, a); return x; },
      sort: (a, b, less) => { const all = box(a), p = all.slice(a.i, b.i), f = less || (a.b ? R.gt : R.lt); const at = a.b ? all.length - b.i : a.i; if (a.b) p.splice(0, p.length, ...all.slice(at, all.length - a.i)); p.sort(less && less !== R.gt && less !== R.lt ? (x, y) => f(x, y) ? -1 : f(y, x) ? 1 : 0 : f === R.gt ? (x, y) => cmp(y, x) : cmp); for (let i = 0; i < p.length; i++) all[at + i] = p[i]; back(a, all); },
      rev: (a, b) => { const all = box(a); for (let i = a.i, j = b.i - 1; i < j; i++, j--) { const c = all[i]; all[i] = all[j]; all[j] = c; } back(a, all); },
      maxe: (a, b) => { const l = box(a); let k = a.i; for (let i = a.i; i < b.i; i++) if (l[k] < l[i]) k = i; return { ...a, i: k }; }, mine: (a, b) => { const l = box(a); let k = a.i; for (let i = a.i; i < b.i; i++) if (l[i] < l[k]) k = i; return { ...a, i: k }; },
      acc: (a, b, s, f) => { const l = box(a); for (let i = a.i; i < b.i; i++) s = f(s, l[i]); return s; }, cnt: (a, b, x) => box(a).slice(a.i, b.i).filter((y) => y === x).length, cntif: (a, b, f) => box(a).slice(a.i, b.i).filter((y) => f(y)).length,
      find: (a, b, x) => { const k = box(a).slice(0, b.i).indexOf(x, a.i); return { ...a, i: k < 0 ? b.i : k }; }, fill: (a, b, x) => { const l = box(a); for (let i = a.i; i < b.i; i++) l[i] = Array.isArray(x) ? x.slice() : x; back(a, l); },
      gcd: (a, b) => { a = R.labs(a); b = R.labs(b); while (b) [a, b] = [b, a % b]; return a; }, lcm: (a, b) => a && b ? R.labs(a / R.gcd(a, b) * b) : 0n,
      rand: () => Math.floor(Math.random() * 2147483648), exit: () => { throw EXIT; }, fixed
    };
    return R;
  }
  const EXIT = { exit: true };

  /** Як друкує cout << fixed << setprecision(p): рівно посередині — до парної цифри */
  function fixed(x, p) {
    if (!Number.isFinite(x)) return Number.isNaN(x) ? (Object.is(x, NaN) ? "-nan" : "nan") : x < 0 ? "-inf" : "inf";
    const neg = x < 0 || Object.is(x, -0); x = Math.abs(x); p = Math.max(0, Math.min(p, 40));
    let s;
    if (x >= 1e21) s = BigInt(x).toString() + (p ? "." + "0".repeat(p) : "");
    else {
      s = x.toFixed(p);
      const full = x.toFixed(Math.min(100, p + 58)), tail = full.slice(full.indexOf(".") + 1 + p);
      if (/^50*$/.test(tail)) { const cut = full.slice(0, full.indexOf(".") + (p ? 1 + p : 0)), last = +cut[cut.length - 1]; if (last % 2 === 0) s = cut; }
    }
    return (neg ? "-" : "") + s;
  }
  /** toExponential, але рівно посередині — до парної цифри, як у C++ */
  function expo(x, p) {
    p = Math.min(p, 100); let [m, e] = x.toExponential(p).split("e");
    if (p < 40) {
      const [fm, fe] = x.toExponential(100).split("e"), cut = fm.slice(0, fm.indexOf(".") + (p ? 1 + p : 0)), tail = fm.slice(fm.indexOf(".") + 1 + p);
      if (/^50*$/.test(tail) && +cut[cut.length - 1] % 2 === 0) { m = cut; e = fe; }
    }
    return [m, +e];
  }
  /** Звичайний вигляд дробів у cout: 6 значущих цифр, без нулів у кінці, великі — через e */
  function general(x, p, keepZeros) {
    if (!Number.isFinite(x)) return fixed(x, 0); if (x === 0) return Object.is(x, -0) ? "-0" : "0";
    p = p || 1; const [m, e] = expo(x, p - 1);
    const strip = (s) => keepZeros || !s.includes(".") ? s : s.replace(/\.?0+$/, "");
    if (e < -4 || e >= p) return `${strip(m)}e${e < 0 ? "-" : "+"}${String(Math.abs(e)).padStart(2, "0")}`;
    return strip(fixed(x, Math.max(0, p - 1 - e)));
  }
  function sci(x, p) { const [m, e] = expo(x, p); return `${m}e${e < 0 ? "-" : "+"}${String(Math.abs(e)).padStart(2, "0")}`; }

  /** Потоки cout і cin */
  function streams(onText, notes) {
    const dec = new TextDecoder("utf-8");
    const io = {
      ok: true, fix: 0, pr: 6, w: 0, fc: " ", lf: 0, ba: 0, sp: 0, buf: "", inp: "", eof: false, total: 0, afterWord: false, starved: false,
      put(s) { io.buf += s; io.total += s.length; if (io.buf.length > 4000) io.flush(); },
      flush() { if (io.buf) { const b = Uint8Array.from(io.buf, (c) => c.charCodeAt(0)); io.buf = ""; onText(dec.decode(b, { stream: true })); } },
      s(x) { if (io.w > x.length) { const f = io.fc.repeat(io.w - x.length); x = io.lf ? x + f : f + x; } io.w = 0; io.put(x); },
      nl() { io.put("\n"); }, b(x) { io.s(io.ba ? (x ? "true" : "false") : x ? "1" : "0"); },
      d(x) { io.s(io.fix === 1 ? fixed(x, io.pr) : io.fix === 2 ? sci(x, io.pr) : general(x, io.pr, io.sp)); },
      // ---- введення ----
      *more() { if (io.eof) return false; const line = yield "input"; if (line === null || line === undefined) { io.eof = true; return false; } io.inp += bytes(String(line)) + "\n"; return true; },
      *skipWs() { for (;;) { io.inp = io.inp.replace(/^\s+/, ""); if (io.inp) return true; if (!(yield* io.more())) { io.ok = false; io.starved = true; return false; } } },
      *word() { if (!io.ok || !(yield* io.skipWs())) return undefined; const m = /^\S+/.exec(io.inp)[0]; io.inp = io.inp.slice(m.length); io.afterWord = true; return m; },
      *char() { if (!io.ok || !(yield* io.skipWs())) return undefined; const c = io.inp.charCodeAt(0) << 24 >> 24; io.inp = io.inp.slice(1); io.afterWord = true; return c; },
      *raw() { if (!io.ok) return undefined; while (!io.inp) if (!(yield* io.more())) { io.ok = false; return undefined; } const c = io.inp.charCodeAt(0) << 24 >> 24; io.inp = io.inp.slice(1); return c; },
      *int(k) {
        const big = k === "ll" || k === "ull"; if (!io.ok || !(yield* io.skipWs())) return undefined;
        const m = /^[+-]?\d+/.exec(io.inp); io.afterWord = true;
        if (!m) { io.ok = false; io.bad = /^\S+/.exec(io.inp)[0]; return big ? 0n : 0; }
        io.inp = io.inp.slice(m[0].length); let v = BigInt(m[0]);
        const lim = { ll: 9223372036854775807n, ull: 18446744073709551615n, uint: 4294967295n, short: 32767n, bool: 1n }[k] ?? 2147483647n;
        if (v > lim || v < -lim - 1n) { io.ok = false; v = v > 0n ? lim : -lim - 1n; if (k === "int") notes.push({ line: 0, text: `Число ${m[0]} не вміщається в int. Оголоси змінну як long long.` }); }
        return big ? v : Number(v);
      },
      *real() { if (!io.ok || !(yield* io.skipWs())) return undefined; const m = /^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?/.exec(io.inp); io.afterWord = true; if (!m) { io.ok = false; io.bad = /^\S+/.exec(io.inp)[0]; return 0; } io.inp = io.inp.slice(m[0].length); if (io.inp[0] === "," && /\d/.test(io.inp[1] || "")) notes.push({ line: 0, text: "Дробові числа вводь із крапкою: 2.5, а не 2,5." }); return Number(m[0]); },
      *line(ln, delim = "\n") {
        if (!io.ok) return undefined; if (!io.inp && !(yield* io.more())) { io.ok = false; return ""; }
        let i; while ((i = io.inp.indexOf(delim)) < 0) if (!(yield* io.more())) { i = io.inp.length; break; }
        const s = io.inp.slice(0, i); io.inp = io.inp.slice(i + 1);
        if (!s && io.afterWord && delim === "\n") notes.push({ line: ln, text: `У рядку ${ln} getline прочитав порожній рядок: після cin >> лишився Enter. Додай перед getline: cin.ignore();` });
        io.afterWord = false; return s;
      },
      *skip(n, delim) { for (let k = 0; k < n; k++) { if (!io.inp && !(yield* io.more())) break; const c = io.inp.charCodeAt(0); io.inp = io.inp.slice(1); if (delim !== null && c === (delim & 255)) break; } io.afterWord = false; },
      printf(line, [f, ...a]) {
        let k = 0; io.put(String(f).replace(/%([-0+ ]*)(\d*)(?:\.(\d+))?(lld|ld|lf|llu|lu|zu|[dfcsugxi%])/g, (_, fl, w, p, t) => {
          if (t === "%") return "%"; if (k >= a.length) fail(line, "У printf не вистачає значень", "Місць % більше, ніж значень після коми.", ""); const v = a[k++];
          let s = /f/.test(t) ? fixed(Number(v), p === undefined ? 6 : +p) : t === "g" ? general(Number(v), p === undefined ? 6 : +p) : t === "c" ? String.fromCharCode(Number(v) & 255) : t === "x" ? BigInt(v).toString(16) : t === "s" ? String(v).slice(0, p === undefined ? undefined : +p) : typeof v === "number" && !Number.isInteger(v) ? fail(line, "У printf %d чекає ціле число", "", "Для дробів бери %f або %.2f.") : String(v);
          if (/\+/.test(fl) && Number(v) >= 0) s = "+" + s;
          return +w > s.length ? /-/.test(fl) ? s.padEnd(+w) : /0/.test(fl) ? (s[0] === "-" ? "-" + s.slice(1).padStart(+w - 1, "0") : s.padStart(+w, "0")) : s.padStart(+w) : s;
        })); return 0;
      }
    };
    return io;
  }

  function compile(code) {
    const { tokens, heads } = lex(code);
    const parser = new Parser(tokens); parser.heads = heads;
    const items = parser.program(), gen = new Gen(parser, heads);
    return { js: gen.program(items), notes: parser.notes };
  }

  const pause = () => new Promise((r) => setTimeout(r, 0));

  /**
   * @param {string} code
   * @param {{input?:string|string[], askLine?:()=>Promise<string|null>, onOutput?:(s:string)=>void, limitMs?:number, stopped?:()=>boolean}} o
   * input — готові дані (для перевірки); askLine — питати в учня, коли дані скінчились.
   * compile: true у відповіді — програма навіть не запустилась (помилка в коді).
   */
  async function run(code, o = {}) {
    let out = "", notes = [];
    let main, io;
    const done = (extra) => ({ stdout: out, notes: notes.slice(0, 3), starved: !!io?.starved, left: io ? io.inp.trim() : "", ...extra });
    const crash = (e) => done({ ok: false, error: e.message, errorLine: e.line || null, friendly: { short: e.short, help: e.help, tip: e.tip } });
    try {
      const c = compile(code); notes = c.notes;
      io = streams((s) => { out += s; o.onOutput?.(s); }, notes);
      main = new Function("R", "io", `"use strict";${c.js}`)(runtime(notes, io), io);
    } catch (e) {
      if (e instanceof CppError) return { ...crash(e), compile: true };
      console.error("[cpp]", e); return crash(new CppError(null, "Портал не впорався з цією програмою", "Можливо, тут є щось, чого він ще не вміє.", "Спробуй записати простіше або покажи код учителю.", String(e)));
    }
    if (o.input !== undefined && o.input !== null) { const s = Array.isArray(o.input) ? o.input.join("\n") : String(o.input); io.inp = s ? bytes(s.replace(/\r/g, "")) + "\n" : ""; }
    let spent = 0, t0 = performance.now(), lastPause = t0; const limit = o.limitMs || 10000;
    try {
      const it = main(); let r = it.next();
      while (!r.done) {
        if (o.stopped?.()) return done({ ok: false, error: "stopped", errorLine: null, friendly: { short: "Програму зупинено", help: "", tip: "" } });
        const now = performance.now();
        if (r.value === "input") {
          io.flush(); spent += now - t0;
          const line = o.askLine ? await o.askLine() : null;
          t0 = lastPause = performance.now(); r = it.next(line); continue;
        }
        if (spent + now - t0 > limit) fail(null, "Програма працює надто довго", "Найчастіше так буває, коли цикл ніколи не закінчується.", "Перевір, чи змінюється в циклі те, від чого залежить умова.", "time limit");
        if (io.total > 3e6) fail(null, "Програма друкує без кінця", "Схоже, цикл не зупиняється.", "Перевір умову циклу.", "output limit");
        if (o.onOutput) io.flush();
        if (o.askLine && now - lastPause > 60) { await pause(); lastPause = performance.now(); }
        r = it.next();
      }
    } catch (e) {
      if (e !== EXIT) {
        io.flush();
        if (e instanceof CppError) return crash(e);
        if (e instanceof RangeError) return crash(new CppError(null, /BigInt/.test(e.message) ? "Число завелике" : "Функція викликає сама себе без кінця", "", /BigInt/.test(e.message) ? "" : "Перевір, чи є в рекурсії умова зупинки.", "stack overflow"));
        console.error("[cpp]", e); return crash(new CppError(null, "Портал не впорався з цією програмою", "Можливо, тут є щось, чого він ще не вміє.", "Спробуй записати простіше або покажи код учителю.", String(e)));
      }
    }
    io.flush();
    if (io.bad) notes.push({ line: 0, text: `cin чекав число, а отримав «${show(io.bad)}». Далі він уже нічого не читає.` });
    return done({ ok: true });
  }

  // Для Arduino: та сама мова, але свої типи, команди й плата (js/app/arduino/ar-engine.js)
  const kit = { lex, Parser, Gen, runtime, T, RANK, NAME, CppError, fail, similar, tn, isNum, isFlt, isText, isBox, show };

  return { run, compile, kit, version: 1 };
})();
