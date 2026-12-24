window.App = window.App || {};

/**
 * ar-engine.js — скетч Arduino просто в браузері.
 *
 * Мова та сама, що в cpp-engine.js, але типи — як на справжній платі Uno: int на 16 бітів, long на 32, дроби лише float.
 * Плата віртуальна: ніжки, ШІМ, звук, сервомотор, датчики, монітор порту, а для робота ще й поле з рухом і стінами.
 * Час теж віртуальний: під час перевірки хвилина роботи минає за мить, а наживо він іде разом із годинником.
 *
 *   App.ar.compile(code)                      → { ok, uses } або { ok:false, error, errorLine, friendly }
 *   App.ar.simulate(code, { circuit, world, ms, play, seed })  → журнал: що було на ніжках, у моніторі, де їздив робот
 *   App.ar.live(code, { circuit, world, onFrame, onSerial, onError, play, loopMs })  → плата, яка працює зараз
 *
 * Схема (circuit) — список деталей: { type:"led", pin:13 }, { type:"button", pin:2, id:"b1" }, { type:"pot", pin:"A0" }…
 * Дії (play) — [мс, назва деталі, значення]: [500, "b1", 1] — натиснули кнопку, [2000, "pot", 800] — покрутили.
 */
window.App.ar = (function () {
  "use strict";

  const { lex, Parser, Gen, runtime, T, RANK, NAME, CppError, fail, similar, tn, isNum, isFlt, isText, show } = window.App.cpp.kit;

  // =========================================================
  // ТИПИ ПЛАТИ UNO
  // =========================================================
  Object.assign(RANK, { u8: 1, i16: 1.4, u16: 1.6 });
  Object.assign(NAME, { u8: "byte", i16: "int", u16: "unsigned int", servo: "Servo", serial: "Serial" });
  const INT = { k: "i16" }, UINT = { k: "u16" }, BYTE = { k: "u8" }, LONG = { k: "int" }, ULONG = { k: "uint" }, SERVO = { k: "servo" };
  /** Слова мови на комп’ютері й на платі означають різне: long тут на 32 біти, double — той самий float */
  const HERE = new Map([[T.int, INT], [T.short, INT], [T.uint, UINT], [T.ll, LONG], [T.ull, ULONG], [T.double, T.float]]);
  const TYPES = { byte: BYTE, boolean: T.bool, word: UINT, String: T.string, Servo: SERVO, uint8_t: BYTE, int8_t: T.char, int16_t: INT, uint16_t: UINT, int32_t: LONG, uint32_t: ULONG };
  const LIMITS = { i16: [-32768n, 32767n], u16: [0n, 65535n], u8: [0n, 255n] };
  const small = (t) => t.k in LIMITS;

  /** Частину повідомлень дає спільний із C++ розбирач: перекладаємо їх на Arduino, а поради про cout чи vector прибираємо */
  const SWAP = [[/У cout став між частинами <<.*/, "Друкуй по черзі: Serial.print(…); Serial.println(…);"], [/int, double, string/g, "int, float, String"], [/у string,/, "у String,"], [/\bstring\b(?!,)/g, "String"], [/int a;$/, "int a = 0;"], [/C\+\+/g, "Arduino"], [/Функцію треба написати вище.*/, ""], [/Справжня програма тут аварійно зупиняється\./, "На платі вийшло б випадкове число."]];
  const mine = (s) => SWAP.reduce((x, [a, b]) => x.replace(a, b), s || "");
  const advice = (s) => { const x = mine(s); return /\b(cout|cin|vector|iostream|main|std|to_string|stoi|stoll|endl)\b/.test(x) ? "" : x; };

  const PIN = { LED_BUILTIN: 13, A0: 14, A1: 15, A2: 16, A3: 17, A4: 18, A5: 19 };
  const WORDS = { HIGH: 1, LOW: 0, INPUT: 0, OUTPUT: 1, INPUT_PULLUP: 2, DEC: 10, HEX: 16, BIN: 2, OCT: 8, ...PIN };
  const REALS = { PI: "3.1415927410125732", HALF_PI: "1.5707963705062866", TWO_PI: "6.2831854820251465" };
  const PWM = new Set([3, 5, 6, 9, 10, 11]);
  const pinName = (p) => p > 13 ? `A${p - 14}` : String(p);
  const pinOf = (p) => typeof p === "string" ? 14 + Number(p.slice(1)) : p;

  /** Команди: що чекають (i — int, l — long, u — unsigned long, ? — можна без нього), що повертають, приклад */
  const CALLS = {
    pinMode: ["ii", T.void, (a, l) => `B.pinMode(${a},${l})`, "pinMode(13, OUTPUT)"],
    digitalWrite: ["ii", T.void, (a, l) => `B.write(${a},${l})`, "digitalWrite(13, HIGH)"],
    digitalRead: ["i", INT, (a, l) => `B.read(${a},${l})`, "digitalRead(2)"],
    analogRead: ["i", INT, (a, l) => `B.analog(${a},${l})`, "analogRead(A0)"],
    analogWrite: ["ii", T.void, (a, l) => `B.pwm(${a},${l})`, "analogWrite(9, 128)"],
    delay: ["u", T.void, (a) => `(yield* B.wait(${a}*1000))`, "delay(1000)"],
    delayMicroseconds: ["u", T.void, (a) => `(yield* B.wait(${a}))`, "delayMicroseconds(10)"],
    millis: ["", ULONG, () => "B.millis()", "millis()"],
    micros: ["", ULONG, () => "B.micros()", "micros()"],
    tone: ["iiu?", T.void, (a, l) => `B.tone(${l},${a})`, "tone(8, 440)"],
    noTone: ["i", T.void, (a, l) => `B.noTone(${a},${l})`, "noTone(8)"],
    pulseIn: ["iiu?", ULONG, (a, l) => `B.pulseIn(${l},${a})`, "pulseIn(11, HIGH)"],
    map: ["lllll", LONG, (a, l) => `R.map(${a},${l})`, "map(value, 0, 1023, 0, 255)"],
    random: ["ll?", LONG, (a) => `B.random(${a})`, "random(1, 7)"],
    randomSeed: ["u", T.void, (a) => `B.seedIt(${a})`, "randomSeed(analogRead(A0))"]
  };
  const ARG = { i: INT, l: LONG, u: ULONG };
  const MACROS = ["abs", "min", "max", "constrain", "sq", "round", "sqrt", "pow", "sin", "cos", "tan", "floor", "ceil", "F"];
  const ON_BOARD = new Set("attachInterrupt detachInterrupt digitalPinToInterrupt interrupts noInterrupts shiftOut shiftIn analogReference pulseInLong bitRead bitWrite bitSet bitClear bit highByte lowByte isnan sprintf dtostrf memset strcpy strlen strcmp atoi itoa isDigit isAlpha yield radians degrees Wire SPI EEPROM Serial1 lcd".split(" "));
  const LIBS = ["Servo.h", "Arduino.h"];
  const ELSEWHERE = /^(Wire|LiquidCrystal(_I2C)?|SPI|EEPROM|SoftwareSerial|DHT|IRremote|Adafruit_\w+|Stepper|AFMotor|NewPing|Keypad|SD|Ultrasonic|Tone|FastLED|TM1637\w*)\.h$/;

  // =========================================================
  // МОВА
  // =========================================================
  /** Рядки #include і #define розбираємо самі: у початківця тут свої помилки */
  function heads(code) {
    const list = [];
    const text = String(code).replace(/\r\n?/g, "\n").split("\n").map((row, i) => {
      const line = i + 1, bare = row.replace(/\/\/.*$/, "").trim();
      const d = /^#\s*define\s+([A-Za-z_]\w*)\s+(.+)$/.exec(bare);
      if (d && /^=/.test(d[2])) fail(line, "Після #define не пишуть знак =", "Тут просто назва й число через пробіл.", `Правильно: #define ${d[1]} ${d[2].slice(1).replace(/;$/, "").trim()}`);
      if (d && /;$/.test(d[2])) fail(line, "Після #define не ставлять крапку з комою", "Вона потрапить у кожне місце, де стоїть ця назва.", `Правильно: #define ${d[1]} ${d[2].slice(0, -1).trim()}`);
      const sec = /\bdelay\s*\(\s*([\d.]+)\s*(s|ms|с|мс|сек)\s*\)/.exec(bare);
      if (sec) fail(line, `У delay() пишуть лише число: ${sec[1]}${sec[2]} не підходить`, "Це мілісекунди: 1000 — одна секунда.", `Правильно: delay(${/^m|^м/.test(sec[2]) ? sec[1] : Math.round(sec[1] * 1000)});`);
      const m = /^#\s*include\b\s*(.*)$/.exec(bare); if (!m) return row;
      const h = /^[<"]\s*([\w./+]+)\s*[>"]\s*(;?)$/.exec(m[1]), name = h?.[1] || /[\w./+]+/.exec(m[1])?.[0] || "Servo.h";
      if (!h) fail(line, "Не так підключено бібліотеку", "Назву бібліотеки беруть у кутові дужки.", `Правильно: #include <${name}>`);
      if (h[2]) fail(line, "Після #include не ставлять крапку з комою", "", `Правильно: #include <${name}>`);
      if (!LIBS.includes(name)) {
        if (ELSEWHERE.test(name)) fail(line, `Бібліотеки ${name} на порталі поки немає`, "На справжній платі вона працює.", "Тут є Servo.h, а решту зроби звичайними командами.");
        const near = similar(name, LIBS); fail(line, `Немає бібліотеки «${name}»`, "Перевір, чи правильно написано назву.", near ? `Може, <${near}>?` : "На порталі є Servo.h.");
      }
      list.push(name); return "";
    }).join("\n");
    return { text, list };
  }

  class ArParser extends Parser {
    constructor(tokens) { super(tokens); this.usingStd = true; Object.entries(TYPES).forEach(([n, t]) => this.types.set(n, t)); }
    type() {
      const t = this.c, line = t.line;
      if (this.id("string")) fail(line, "Не string, а String", "Великі й малі літери для плати — різні.", 'Правильно: String s = "Привіт";');
      if (this.at("const") && this.id(undefined, 1) && this.at("=", 2) && !this.types.has(this.k[this.i + 1].v)) fail(line, "Після const бракує типу", "Плата має знати, що зберігає змінна.", `Правильно: const int ${this.k[this.i + 1].v} = …;`);
      const r = super.type(); r.t = HERE.get(r.t) || r.t; return r;
    }
    /** a => 5: стрілку навпаки пишуть у JavaScript, а «більше або дорівнює» — це >= */
    ternary() { const e = super.ternary(); if (this.at("=") && this.at(">", 1)) fail(this.c.line, "Не =>, а >=", "«Більше або дорівнює» пишуть так: спершу >, тоді =.", "Правильно: a >= 5"); return e; }
    body(word) {
      if (word === "else" && this.at("(")) { let d = 0, j = this.i; do { d += this.k[j].v === "(" ? 1 : this.k[j].v === ")" ? -1 : 0; j++; } while (d && this.k[j]); if (this.k[j]?.v === "{") fail(this.c.line, "Після else не пишуть умову", "else спрацьовує сам, коли умова в if не справдилась.", "Для ще однієї перевірки пиши: else if (умова)"); }
      return super.body(word);
    }
    primary() {
      const t = this.c, line = t.line;
      if (t.t === "int") {
        this.i++; const v = t.v, long = /l/.test(t.suf), uns = /u/.test(t.suf);
        return { n: "num", v, line, t: uns ? (long || v > 65535n ? ULONG : UINT) : !long && v <= 32767n ? INT : v <= 2147483647n ? LONG : ULONG };
      }
      if (t.t === "flt") { this.i++; return { n: "num", t: T.float, v: Math.fround(t.v), line }; }
      if (this.at("sizeof")) {
        this.i++; const par = this.eat("("); let e;
        if (par && this.typeStart()) e = { n: "sizeof", of: this.type().t, line }; else e = { n: "sizeof", a: this.unary(), line };
        if (par) this.need(")"); return e;
      }
      return super.primary();
    }
    declarators(ty, line, global = false) { const l = super.declarators(ty, line, global); if (ty.isStatic && !global) l.forEach((v) => { v.fixed = true; }); const t = this.c, v = l[l.length - 1]; if (this.at("==")) fail(t.line, "Тут досить одного знака =", "= записує значення, а == порівнює.", `Правильно: ${tn(v.t)} ${v.name} = …;`); if (["int", "flt", "str"].includes(t.t) && t.line === this.prev.line && !v.init) fail(t.line, "Бракує знака =", "Значення записують у змінну знаком =.", `Правильно: ${tn(v.t)} ${v.name} = ${t.t === "str" ? '"…"' : t.v};`); return l; }

    /** digitalWrite(13 HIGH) — між значеннями забули кому */
    args(end = ")") {
      const a = [];
      while (!this.at(end)) {
        a.push(this.at("{") ? this.braces() : this.assign()); if (this.eat(",")) continue;
        const t = this.c; if (["id", "int", "flt", "str"].includes(t.t) && t.line === this.prev.line) fail(t.line, "Між значеннями бракує коми", `Після ${this.show(this.prev)} одразу стоїть ${this.show()}.`, `Постав кому: ${this.prev.v}, ${t.t === "str" ? "…" : t.v}`);
        if (this.at(";") && end === ")" && this.k[this.i + 1]?.line === t.line && this.k.slice(this.i + 1, this.i + 6).some((x) => x.v === ")" && x.line === t.line) && !this.k.slice(this.i + 1, this.i + 6).some((x) => x.v === "(")) fail(t.line, "У дужках стоїть ; замість коми", "Значення в дужках розділяють комами.", `Правильно: ${this.prev.v}, …`);
        break;
      }
      this.need(end); return a;
    }
    stmt() {
      // Функція всередині функції: майже завжди це забута } попередньої
      if (this.typeStart()) { let k = 1; while (this.k[this.i + k]?.t === "kw") k++; if (this.id(undefined, k) && this.at("(", k + 1)) { let d = 0, j = this.i + k + 1; do { d += this.k[j].v === "(" ? 1 : this.k[j].v === ")" ? -1 : 0; j++; } while (d && this.k[j]); if (this.k[j]?.t === "op" && this.k[j].v === "{") fail(this.c.line, `Перед ${this.k[this.i + k].v}() бракує }`, "Одна функція не може лежати всередині іншої.", "Закрий попередню функцію фігурною дужкою }."); } }
      return super.stmt();
    }
    topDecl() {
      if (this.at("void") && this.id(undefined, 1) && this.at("{", 2)) { const n = this.k[this.i + 1]; fail(n.line, `Після ${n.v} бракує дужок ()`, "Назву функції завжди закінчують круглі дужки.", `Правильно: void ${n.v}() {`); }
      return super.topDecl();
    }

    program() {
      const items = [];
      while (this.c.t !== "eof") {
        const t = this.c;
        if (this.eat(";")) continue;
        if (["struct", "class", "template", "enum", "using", "typedef"].some((w) => this.at(w))) fail(t.line, `«${t.v}» портал поки не вміє`, "На справжній платі це працює.", "Тут обійдись звичайними змінними, масивами й функціями.");
        if (this.at("}")) fail(t.line, "Зайва дужка }", "Закривних дужок більше, ніж відкривних.", "Кожна { має свою }. Порахуй їх.");
        if (!this.typeStart()) this.stray(t);
        items.push(...this.topDecl());
      }
      return items;
    }
    /** Команда, що стоїть поза функціями */
    stray(t) {
      const next = this.k[this.i + 1];
      if (t.t === "id" && /^(setup|loop)$/.test(t.v) && next?.v === "(") fail(t.line, `Перед ${t.v}() бракує void`, "Слово void каже, що функція нічого не повертає.", `Правильно: void ${t.v}()`);
      const pr = this.k[this.i - 1], bp = this.k[this.i - 2];
      if (t.v === "{" && pr?.v === ";" && bp?.v === ")") fail(pr.line, "Зайва ; після дужок ()", "Через неї функція закінчується, не почавшись.", "Прибери ; перед дужкою {.");
      const near = t.t === "id" && next?.t === "id" && similar(t.v, ["void", "int", "const", "long", "byte", "float", "bool", "String", "Servo", "unsigned"]);
      if (near) fail(t.line, `Незрозуміле слово «${t.v}»`, "", `Може, ${near}?`);
      if (this.id("include") || this.id("define")) fail(t.line, `Перед ${t.v} бракує #`, "", `Правильно: #${t.v} …`);
      fail(t.line, `Команда поза setup() і loop(): ${this.show()}`, "Плата виконує лише те, що стоїть у фігурних дужках setup() або loop().", "Перенеси цей рядок між { та }. Перевір, чи не зайва } вище.");
    }
    guess() {
      const t = this.c, n = this.k[this.i + 1]; if (t.t !== "id") return;
      if (/^(print|println)$/.test(t.v) && n.v === "(") fail(t.line, `${t.v}() пишуть разом із Serial`, "Саме Serial надсилає текст на комп’ютер.", `Правильно: Serial.${t.v}(…);`);
      if (/^(cout|cin)$/.test(t.v)) fail(t.line, `${t.v} на платі немає`, "Текст на комп’ютер надсилає Serial.", 'Правильно: Serial.println("Привіт");');
      if (t.v === "elif") fail(t.line, "elif — це Python", "Тут пишуть два слова.", "Правильно: else if (умова)");
      if (t.v in CALLS && n.line === t.line && !(n.t === "op" && n.v === "(")) fail(t.line, `Після ${t.v} бракує дужок`, "Те, з чим працює команда, беруть у круглі дужки.", `Правильно: ${CALLS[t.v][3]};`);
      if (["id", "int", "str"].includes(n.t) || (n.t === "kw" && n.v !== "else")) {
        const near = similar(t.v, ["int", "float", "String", "char", "bool", "byte", "return", "long", "else", "void", "const", "break", "continue", "while", "for", "if", "Servo", "unsigned"]);
        if (near && t.line === n.line) fail(t.line, `Незрозуміле слово «${t.v}»`, "", `Може, ${near}?`);
      }
    }
  }

  class ArGen extends Gen {
    constructor(p, h) { super(p, h); this.statics = []; this.uses = new Set(); }
    has() { return true; }
    stdName() {}
    tick() { return "if((B.us+=4)>=B.until)yield;"; }

    program(items) {
      const defs = items.filter((x) => x.n === "func"); this.slow = new Set(defs.map((d) => d.name)); // чекати delay() може будь-яка функція
      for (const [name, why] of [["setup", "Вона виконується один раз, коли плата вмикається."], ["loop", "Її плата повторює без упину."]]) {
        const d = defs.find((x) => x.name === name);
        if (!d) { const near = defs.find((x) => similar(x.name, [name])); fail(near?.line || null, `У скетчі немає ${name}()`, near ? `Є функція «${near.name}», але плата шукає саме ${name}.` : why, `Правильно: void ${name}() { … }`); }
        if (d.ret.k !== "void" || d.params.length) fail(d.line, `Функцію ${name}() записано не так`, d.params.length ? "У її дужках нічого не має бути." : `Перед нею має стояти void, а не ${tn(d.ret)}.`, `Правильно: void ${name}()`);
      }
      defs.forEach((d) => this.addFunc(d, false)); // Arduino IDE сама збирає заголовки, тож функція може стояти й нижче
      this.fn = { tmps: [], slow: true, name: "", ret: null }; const out = [];
      for (const it of items) {
        if (it.n === "proto") { this.addFunc(it, false); continue; }
        if (it.n === "decl") { out.push(this.decl(it)); continue; }
        this.addFunc(it, true); out.push(this.func(it));
      }
      this.funcs.forEach((f) => { if (!f.done && f.used) fail(f.used, `Функцію ${f.name}() не написано`, "Є лише її заголовок, а тіла { } немає.", "Допиши функцію."); });
      return `let ${["$0", ...this.fn.tmps].join(",")};${this.statics.join("")}${out.join("\n")}\nreturn{setup:f_setup,loop:f_loop};`;
    }
    addFunc(d, done) { if (d.name in CALLS) fail(d.line, `Назву ${d.name} вже зайнято`, "Така команда вже є в Arduino.", "Дай своїй функції іншу назву."); super.addFunc(d, done); }

    /** static у функції: змінна одна на весь час і пам’ятає значення між викликами */
    decl(s) {
      return s.list.map((v) => {
        if (v.t.k === "arr" && v.t.of.k === "servo") { const n = v.t.n ? this.value(v.t.n, INT, v.line, "розмір масиву") : fail(v.line, `Не вказано розмір масиву ${v.name}`, "", `Наприклад: Servo ${v.name}[2];`); this.declare(v.name, { t: v.t, js: `v_${v.name}` }, v.line); return `let v_${v.name}=Array.from({length:${n}},()=>B.servo());`; }
        if (!v.fixed) return super.decl({ ...s, list: [v] });
        const js = `s${++this.tmp}_${v.name}`, made = super.decl({ ...s, list: [v] });
        this.statics.push(made.replace(`let v_${v.name}`, `let ${js}`)); this.lookup(v.name).js = js; return "";
      }).join("");
    }
    lv(e, what) {
      if (e.n === "call" && /^(digital|analog)Read$/.test(e.f.name)) fail(e.line, "Один знак = замість двох", "= записує значення, а порівнює ==.", `Правильно: ${e.f.name}(…) == …`);
      return super.lv(e, what);
    }
    stmt(s) {
      if (s.n === "for" && s.step?.n === "bin") this.notes.push({ line: s.line, text: `У рядку ${s.line} третя частина for нічого не змінює, тож цикл не закінчиться. Напиши i++ або i += 2.` });
      return super.stmt(s);
    }
    exprStmt(s) {
      if (s.e.n === "bin" && /^[-+*/%]$/.test(s.e.op)) this.notes.push({ line: s.line, text: `У рядку ${s.line} результат пораховано, але нікуди не записано. Може, ${s.e.a.name || "x"} = ${s.e.a.name || "x"} ${s.e.op} …;` });
      return super.exprStmt(s);
    }
    zero(t) { return t.k === "servo" ? "B.servo()" : super.zero(t); }
    toCond(e, line) { return e.t.k === "serial" ? "1" : super.toCond(e, line); } // while (!Serial) {}
    /** String вміє приклеїти число: s += 5 */
    assign(e) {
      if (e.op === "+=" && this.lv(e.a).t.k === "string") { const b = this.expr(e.b); if (isNum(b.t) && b.t.k !== "char") return super.assign({ ...e, b: { n: "txt", js: this.text(b), line: e.line } }); }
      return super.assign(e);
    }

    expr(e) {
      if (e.n === "txt") return { t: T.string, js: e.js };
      if (e.n === "sizeof") {
        const size = (t) => ({ bool: 1, char: 1, u8: 1, i16: 2, u16: 2 }[t.k] || (t.k === "string" ? 6 : 4));
        if (e.of) return { t: UINT, js: String(size(e.of)), lit: BigInt(size(e.of)) };
        const x = this.expr(e.a); let of = x.t; while (of.k === "arr") of = of.of;
        return x.t.k === "arr" ? { t: UINT, js: `(${x.t.of.k === "arr" ? `${x.js}.length*${x.js}[0].length` : `${x.js}.length`}*${size(of)})` } : { t: UINT, js: String(size(x.t)), lit: BigInt(size(x.t)) };
      }
      if (e.n === "mem") fail(e.line, `Після .${e.m} бракує дужок`, "Команду викликають із круглими дужками.", `Наприклад: ${e.o.name || "Serial"}.${e.m}()`);
      return super.expr(e);
    }
    ident(e) {
      const n = e.name;
      if (this.lookup(n) || this.funcs.has(n)) return super.ident(e);
      if (n in WORDS) return { t: INT, js: String(WORDS[n]), lit: BigInt(WORDS[n]) };
      if (n in REALS) return { t: T.float, js: REALS[n] };
      if (n === "Serial") return { t: { k: "serial" }, js: "0" };
      if (n in CALLS) return { t: { k: "fn" }, js: "0" };
      this.unknown(e);
    }
    unknown(e, call = false) {
      const mine = [...this.funcs.keys(), ...this.scopes.flatMap((s) => [...s.keys()])];
      const near = similar(e.name, [...mine, ...Object.keys(CALLS), ...Object.keys(WORDS), ...MACROS, "Serial", "Servo", "true", "false", "return"]);
      if (/^(ON|on|On|OFF|off|Off)$/.test(e.name)) fail(e.line, `Слова ${e.name} плата не знає`, "Увімкнути — це HIGH, вимкнути — LOW.", `Правильно: ${/n$/i.test(e.name) ? "HIGH" : "LOW"}`);
      if (near && near.toLowerCase() === e.name.toLowerCase()) fail(e.line, `Не ${e.name}, а ${near}`, "Великі й малі літери для плати — різні.", `Правильно: ${near}`);
      if (ON_BOARD.has(e.name)) fail(e.line, `${e.name} портал поки не вміє`, "На справжній платі це працює.", "Тут спробуй обійтись простішими командами.");
      if (call) fail(e.line, `Немає функції ${e.name}()`, "Плата такої команди не знає.", near ? `Може, ${near}?` : "Перевір назву або напиши таку функцію.");
      if (near && !mine.includes(near)) fail(e.line, `Незрозуміле слово «${e.name}»`, "", `Може, ${near}?`);
      fail(e.line, `Змінної ${e.name} немає`, "Перед використанням змінну треба створити, вказавши тип.", near ? `Може, ${near}?` : `Наприклад: int ${e.name} = 0;`);
    }

    // ---------- числа ----------
    common(a, b) { const r = RANK[a.k] >= RANK[b.k] ? a : b; return RANK[r.k] < RANK.i16 ? INT : r; }
    conv(e, t, line, where = "") {
      const a = e.t;
      if (isNum(a) && small(t) && a.k !== t.k) {
        const [lo, hi] = LIMITS[t.k];
        if (typeof e.lit === "bigint") {
          if (e.lit >= lo && e.lit <= hi) return e.lit < 0n ? `(${e.lit})` : String(e.lit);
          this.notes.push({ line, text: `У рядку ${line} число ${e.lit} не вміщується в ${tn(t)}: там ${e.lit < 0n && !lo ? "немає від’ємних" : `найбільше ${hi}`}. Візьми ${t.k === "u8" ? "int" : e.lit > 0n ? "unsigned long" : "long"}.` });
          return String(t.k === "i16" ? BigInt.asIntN(16, e.lit) : e.lit & hi);
        }
        const n = isFlt(a) ? `R.d2i(${e.js},${line})` : a.k === "bool" ? `(+(${e.js}))` : e.js;
        if (t.k === "i16") return /^(bool|char|u8)$/.test(a.k) ? n : `R.i16(${n},${line})`;
        return `((${n})&${hi})`;
      }
      if (t.k === "string" && isNum(a) && a.k !== "char") fail(line, "Число не можна записати в String", `Очікується текст, а тут ${tn(a)}.`, "Щоб перетворити число на текст, пиши String(число).");
      if (a.k === "servo" && t.k === "servo") return e.js;
      if (a.k === "servo" || a.k === "serial" || t.k === "servo") fail(line, `Тут не може стояти ${tn(a.k === "servo" || a.k === "serial" ? a : t)}`, "Це пристрій, а не число.", a.k === "serial" ? "Наприклад: Serial.println(5);" : "Наприклад: servo.write(90);");
      return super.conv(e, t, line, where);
    }
    arith(op, a, b, line) {
      if (op === "+" && (a.t.k === "string" || b.t.k === "string") && (isNum(a.t) || isNum(b.t))) { // String вміє приклеїти число
        const side = (x) => isText(x.t) ? x.js : this.text(x); return { t: T.string, js: `(${side(a)}+${side(b)})` };
      }
      if (op === "+" && (a.t.k === "cstr" && isNum(b.t) || b.t.k === "cstr" && isNum(a.t))) fail(line, "Плюс не склеює текст у лапках із числом", "Плата спробувала б додати число до адреси тексту.", 'Друкуй по черзі: Serial.print("x = "); Serial.println(x);');
      if (isNum(a.t) && isNum(b.t)) {
        const shift = op === "<<" || op === ">>", t = this.common(a.t, shift ? INT : b.t);
        if (small(t)) {
          const x = this.conv(a, t, line), y = this.conv(b, shift ? INT : t, line), [lo, hi] = LIMITS[t.k], idiv = op === "/";
          if (typeof a.lit === "bigint" && typeof b.lit === "bigint" && /^[+*-]$/.test(op)) {
            const v = op === "+" ? a.lit + b.lit : op === "-" ? a.lit - b.lit : a.lit * b.lit;
            if (v >= lo && v <= hi) return { t, js: v < 0n ? `(${v})` : String(v), lit: v };
            this.notes.push({ line, text: `У рядку ${line} ${a.lit} ${op} ${b.lit} не вміщується в int (найбільше ${hi}), тож вийде зовсім інше число. Допиши L: ${a.lit}L ${op} ${b.lit}.` });
            const w = t.k === "i16" ? BigInt.asIntN(16, v) : v & hi; return { t, js: `(${w})`, lit: w };
          }
          if (b.lit === 0n && (op === "/" || op === "%")) fail(line, "Ділення на нуль", "На нуль ділити не можна.", "");
          if (op === "/") return { t, idiv, js: `R.div(${x},${y},${line})` };
          if (op === "%") return { t, js: `R.mod(${x},${y},${line})` };
          if (t.k === "u16") return { t, js: `((${x}${op === ">>" ? ">>>" : op}${y})&65535)` };
          return { t, js: /^[&|^]$|^>>$/.test(op) ? `(${x}${op}${y})` : `R.i16(${op === "*" ? `Math.imul(${x},${y})` : `${x}${op}${y}`},${line})` };
        }
      }
      return super.arith(op, a, b, line);
    }
    unary(e) {
      if (/^[-+~]$/.test(e.op)) {
        const a = this.expr(e.a);
        if (isNum(a.t) && RANK[a.t.k] < 2) {
          const t = a.t.k === "u16" ? a.t : INT, x = this.conv(a, t, e.line);
          if (e.op === "+") return { t, js: x };
          if (e.op === "-" && typeof a.lit === "bigint") return { t, js: `(${-a.lit})`, lit: -a.lit };
          return { t, js: t.k === "u16" ? `((${e.op}${x})&65535)` : e.op === "-" ? `R.i16(-${x},${e.line})` : `(~${x})` };
        }
        if (isFlt(a.t)) return { t: a.t, js: `(${e.op}${a.js})` };
      }
      return super.unary(e);
    }
    /** Число як текст: так його друкує Serial і склеює String */
    text(x, extra) {
      if (isText(x.t)) return x.js;
      if (x.t.k === "char") return `R.c2s(${x.js})`;
      if (isFlt(x.t)) return `R.flt(${x.js}${extra ? `,${extra}` : ""})`;
      return extra ? `R.base(${x.js},${extra})` : `String(${x.t.k === "bool" ? `+${x.js}` : x.js})`;
    }

    // ---------- команди ----------
    builtin(e, f, line) {
      const n = f.name, A = e.args, sig = CALLS[n];
      const count = (lo, hi, ex) => { if (A.length < lo || A.length > hi) fail(line, `${n}() чекає ${lo === hi ? lo : `${lo} або ${hi}`} знач., а отримала ${A.length}`, "Значення в дужках розділяють комами.", `Наприклад: ${ex}`); };
      if (sig) {
        const [spec, ret, js, ex] = sig, need = spec.replace(/.\?/g, "").length, all = spec.replace(/\?/g, "");
        count(need, all.length, ex); this.uses.add(n);
        A.forEach((a) => {
          if (a.n === "str" && (a.v in WORDS || /^\d+$/.test(a.v))) fail(line, `${a.v} пишуть без лапок`, "У лапках це просто текст, а плата чекає число або своє слово.", `Правильно: ${a.v}`);
          if (/^(digital|analog)Read$/.test(n) && a.n === "bin" && /^[=!<>]=?$/.test(a.op)) this.notes.push({ line, text: `У рядку ${line} порівняння потрапило в дужки ${n}(). Закрий дужку раніше: ${n}(2) ${a.op} …` });
        });
        return { t: ret, js: js(A.map((a, i) => this.value(a, ARG[all[i]], line, `${n}()`)).join(","), line), fresh: true };
      }
      const num = (i) => { const x = this.expr(A[i]); if (!isNum(x.t)) this.conv(x, INT, line, `${n}()`); return x; };
      const same = (list) => { const t = list.map((x) => x.t).reduce((p, q) => this.common(p, q)); return [t, ...list.map((x) => this.conv(x, t, line))]; };
      switch (n) {
        case "abs": { count(1, 1, "abs(x)"); const [t, x] = same([num(0), num(0)]); return { t, js: `Math.abs(${x})` }; }
        case "sq": { count(1, 1, "sq(x)"); return this.arith("*", num(0), num(0), line); }
        case "min": case "max": { count(2, 2, `${n}(a, b)`); const [t, x, y] = same([num(0), num(1)]); return { t, js: `R.${n}2(${x},${y})` }; }
        case "constrain": { count(3, 3, "constrain(x, 0, 255)"); const [t, x, lo, hi] = same([num(0), num(1), num(2)]); return { t, js: `R.clamp(${x},${lo},${hi})` }; }
        case "round": count(1, 1, "round(x)"); return { t: LONG, js: `R.d2i(R.round(${this.conv(num(0), T.float, line)}),${line})` };
        case "F": count(1, 1, 'F("текст")'); return this.expr(A[0]);
      }
      if (MACROS.includes(n)) { const r = super.builtin(e, f, line); return { t: T.float, js: `Math.fround(${r.js})` }; }
      this.unknown(f, true);
    }
    make(t, A, line) {
      if (t.k === "string" && A.length) { const x = this.expr(A[0]); if (isNum(x.t)) return this.text(x, A[1] ? this.value(A[1], INT, line, "String()") : "") + (A[1] && !isFlt(x.t) ? ".toLowerCase()" : ""); }
      if (t.k === "servo") fail(line, "Servo створюють без дужок", "", "Правильно: Servo servo;");
      return super.make(t, A, line);
    }
    method(e, f, line) {
      const m = f.m, A = e.args, o = f.o;
      const count = (lo, hi, ex) => { if (A.length < lo || A.length > hi) fail(line, `.${m}() чекає ${lo === hi ? lo : `${lo} або ${hi}`} знач., а отримала ${A.length}`, "", `Наприклад: ${ex}`); };
      const none = (list, who, tip = "") => { const near = similar(m, list); fail(line, `${who} не має команди .${m}()`, tip, near ? `Може, .${near}()?` : `Є такі: ${list.slice(0, 4).map((x) => `.${x}()`).join(", ")}.`); };
      if (o.n === "id" && o.name === "Serial" && !this.lookup("Serial")) {
        this.uses.add("Serial");
        switch (m) {
          case "begin": count(1, 1, "Serial.begin(9600)"); return { t: T.void, js: `B.begin(${this.value(A[0], ULONG, line, "Serial.begin()")})` };
          case "print": case "println": case "write": {
            count(m === "println" ? 0 : 1, 2, `Serial.${m}(x)`); if (A[1] && A[0].n === "str") fail(line, `${m}() друкує лише одне значення`, "Кома тут не склеює.", 'Друкуй по черзі: Serial.print("x = "); Serial.println(x);'); if (!A.length) return { t: T.void, js: `B.print("",1,${line})` };
            const x = this.expr(A[0]); if (x.t.k === "arr" || x.t.k === "init") fail(line, "Serial не друкує масив цілком", "Елементи друкують по одному.", "Наприклад: Serial.println(a[i]);");
            if (!isText(x.t) && !isNum(x.t)) this.conv(x, INT, line, `Serial.${m}()`);
            const s = m === "write" && isNum(x.t) ? `R.c2s(${x.js})` : this.text(x, A[1] ? this.value(A[1], INT, line, `Serial.${m}()`) : "");
            return { t: T.void, js: `B.print(${s},${m === "println" ? 1 : 0},${line})` };
          }
          case "available": this.uses.add("ask"); return { t: INT, js: "B.available()" };
          case "read": case "peek": this.uses.add("ask"); return { t: INT, js: `B.${m}Byte()` };
          case "parseInt": this.uses.add("ask"); return { t: LONG, js: "B.parseInt()" };
          case "readString": case "readStringUntil": this.uses.add("ask"); return { t: T.string, js: "B.readAll()" };
          case "flush": case "end": case "setTimeout": return { t: T.void, js: "0" };
        }
        none(["println", "print", "begin", "available", "read", "parseInt", "readString", "write"], "Serial", m === "printIn" ? "Тут мала літера l (ел), а не велика I." : "");
      }
      const l = o.n === "id" || o.n === "ix" ? this.lv(o, "посилання") : null, x = l ? { t: l.t, js: l.get } : this.expr(o);
      if (x.t.k === "servo") {
        this.uses.add("Servo"); const int = (i) => this.value(A[i], INT, line, `.${m}()`);
        switch (m) {
          case "attach": count(1, 3, `${o.name || "servo"}.attach(9)`); return { t: BYTE, js: `${x.js}.attach(${int(0)},${line})` };
          case "write": count(1, 1, `${o.name || "servo"}.write(90)`); return { t: T.void, js: `${x.js}.write(${int(0)},${line})` };
          case "writeMicroseconds": count(1, 1, "servo.writeMicroseconds(1500)"); return { t: T.void, js: `${x.js}.write(R.clamp(Math.round((${int(0)}-544)/1856*180),0,180),${line})` };
          case "read": return { t: INT, js: `${x.js}.want` };
          case "attached": return { t: T.bool, js: `(${x.js}.pin<0?0:1)` };
          case "detach": return { t: T.void, js: `${x.js}.detach()` };
        }
        none(["write", "attach", "read", "detach"], "Сервомотор");
      }
      if (x.t.k === "string") {
        const s = x.js, str = (i) => { const a = this.expr(A[i]); return this.text(a); }, int = (i) => this.value(A[i], INT, line, `.${m}()`);
        const change = (v) => { if (!l) fail(line, `.${m}() змінює лише змінну`, "", ""); return { t: T.void, js: `(${l.set(v)})` }; };
        switch (m) {
          case "length": return { t: UINT, js: `(${s}).length` };
          case "charAt": count(1, 1, "s.charAt(0)"); return { t: T.char, js: `R.chr(${s},${int(0)})` };
          case "indexOf": count(1, 1, 's.indexOf("a")'); return { t: INT, js: `(${s}).indexOf(${str(0)})` };
          case "substring": count(1, 2, "s.substring(0, 3)"); return { t: T.string, js: `(${s}).substring(${int(0)}${A[1] ? `,${int(1)}` : ""})` };
          case "toInt": return { t: LONG, js: `(parseInt(${s},10)|0)` };
          case "toFloat": return { t: T.float, js: `Math.fround(parseFloat(${s})||0)` };
          case "equals": count(1, 1, 's.equals("так")'); return { t: T.bool, js: `(${s}===${str(0)}?1:0)` };
          case "startsWith": count(1, 1, 's.startsWith("а")'); return { t: T.bool, js: `((${s}).startsWith(${str(0)})?1:0)` };
          case "endsWith": count(1, 1, 's.endsWith("а")'); return { t: T.bool, js: `((${s}).endsWith(${str(0)})?1:0)` };
          case "concat": count(1, 1, 's.concat("!")'); return change(`${s}+${str(0)}`);
          case "trim": return change(`(${s}).trim()`);
          case "toUpperCase": return change(`(${s}).toUpperCase()`);
          case "toLowerCase": return change(`(${s}).toLowerCase()`);
          case "replace": count(2, 2, 's.replace("а", "о")'); return change(`(${s}).split(${str(0)}).join(${str(1)})`);
        }
        none(["length", "charAt", "indexOf", "substring", "toInt", "toFloat", "trim", "equals", "concat", "replace"], "String");
      }
      fail(line, `Після ${o.name || "цього значення"} не можна писати крапку`, `Тип ${tn(x.t)} не має команд.`, "");
    }
  }

  /** Скетч → функція, що збирає програму для однієї плати */
  const cache = new Map(), Later = Object.getPrototypeOf(function* () {}).constructor;
  function translate(code) {
    if (cache.has(code)) return cache.get(code);
    const { text, list } = heads(code), { tokens } = lex(text), was = { ...NAME };
    Object.assign(NAME, { int: "long", uint: "unsigned long", string: "String", double: "float" });
    try {
      const parser = new ArParser(tokens), items = parser.program(), gen = new ArGen(parser, list), js = gen.program(items);
      if (gen.uses.has("Servo") && !list.includes("Servo.h")) fail(1, "Плата не знає, що таке Servo", "Ця команда живе в бібліотеці.", "Додай на самому початку: #include <Servo.h>");
      const seen = new Set(), notes = parser.notes.map((n) => ({ ...n, text: mine(n.text) })).filter((n) => !seen.has(n.text) && seen.add(n.text));
      const r = { make: new Later("R", "B", `"use strict";${js}`), notes, uses: gen.uses };
      if (cache.size > 30) cache.clear(); cache.set(code, r); return r;
    } finally { delete NAME.string; delete NAME.double; Object.assign(NAME, was); if (!("int" in was)) delete NAME.int; }
  }

  /** Що сталося — словами для учня */
  function crash(e) {
    let x = e;
    if (!(e instanceof CppError)) {
      if (e instanceof RangeError) x = new CppError(null, "Функція викликає сама себе без кінця", "На платі скінчилась би пам’ять.", "Перевір, чи є в рекурсії умова зупинки.");
      else { console.error("[arduino]", e); x = new CppError(null, "Портал не впорався з цим скетчем", "Можливо, тут є щось, чого він ще не вміє.", "Спробуй записати простіше або покажи код учителю.", String(e)); }
    }
    return { ok: false, error: x.message, errorLine: x.line || null, friendly: { short: mine(x.short), help: advice(x.help), tip: advice(x.tip) } };
  }
  function compile(code) { try { return { ok: true, uses: translate(code).uses }; } catch (e) { return { ...crash(e), compile: true }; } }

  /** Дії над числами: ті, що в C++, плюс 16-бітні */
  function numbers(notes) {
    const seen = new Set(), once = (line, text) => { const k = text.slice(-20) + line; if (!seen.has(k)) { seen.add(k); notes.push({ line, text }); } };
    const R = runtime({ push: (n) => once(n.line, n.text.replace(/в int \(понад 2 мільярди\) і зіпсувалося.*/, "навіть у long (понад 2 мільярди) і зіпсувалося.")) }, {});
    return Object.assign(R, {
      i16: (x, line) => { const r = x << 16 >> 16; if (r !== x) once(line, `У рядку ${line} число ${x} не вмістилося в int: на Arduino там найбільше 32767. Візьми long або unsigned long.`); return r; },
      u: (x, line, name) => x === undefined ? fail(line, `Змінна ${name} ще не має значення`, "У ній випадкове сміття, тому плата щоразу робитиме інше.", `Дай їй початкове значення: ${name} = 0;`) : x,
      div: (a, b, line) => b === 0 ? fail(line, "Ділення на нуль", "На платі вийшло б випадкове число.", "Перевір дільник перед діленням: if (b != 0)") : (a / b) | 0,
      mod: (a, b, line) => b === 0 ? fail(line, "Ділення на нуль", "На платі вийшло б випадкове число.", "Перевір дільник перед діленням: if (b != 0)") : a % b,
      map: (x, a, b, c, d, line) => { if (a === b) fail(line, "У map() однакові межі", `Від ${a} до ${b} — порожній проміжок.`, "Правильно: map(value, 0, 1023, 0, 255)"); return (((Math.imul(x - a, d - c) / (b - a)) | 0) + c) | 0; },
      clamp: (x, a, b) => x < a ? a : x > b ? b : x, chr: (s, i) => i < 0 || i >= s.length ? 0 : s.charCodeAt(i) << 24 >> 24,
      base: (x, b) => b === 10 || b < 2 ? String(x) : (x < 0 ? x >>> 0 : x).toString(b).toUpperCase(),
      /** Дріб друкується так само, як у print() на платі */
      flt(x, digits = 2) {
        const f = Math.fround; if (Number.isNaN(x)) return "nan"; if (!Number.isFinite(x)) return "inf"; if (Math.abs(x) > 4294967040) return "ovf";
        let s = "", v = x; if (v < 0) { s = "-"; v = -v; } let half = .5; for (let i = 0; i < digits; i++) half = f(half / 10);
        v = f(v + half); let whole = Math.floor(v), rest = f(v - f(whole)); s += whole; if (digits > 0) s += ".";
        for (let i = 0; i < digits; i++) { rest = f(rest * 10); const d = Math.floor(rest); s += d; rest = f(rest - d); } return s;
      }
    });
  }

  // =========================================================
  // ПЛАТА
  // =========================================================
  // мкс на команду: трохи дорожче, ніж насправді, щоб перевірка була швидкою (поле робота рухається кроками по 5 мс, тож там можна ще дорожче)
  const COST = { read: 20, write: 20, loop: 30, analog: 112 }, SLOW = { read: 70, write: 70, loop: 60, analog: 112 };
  const TX = 1042; // мкс на один символ за 9600 бод

  class Board {
    constructor(circuit, o = {}) {
      circuit = parts(circuit);
      this.us = 0; this.until = 0; this.notes = o.notes || []; this.seen = new Set(); this.rng = (o.seed || 7) * 7919;
      this.modes = new Uint8Array(20); this.out = new Uint8Array(20); this.duty = new Int16Array(20).fill(-1); this.vals = new Int16Array(20); this.acc = new Float64Array(20); this.since = new Float64Array(20); this.seenAt = new Float64Array(20);
      this.freq = 0; this.tonePin = -1; this.toneEnd = Infinity; this.servos = []; this.log = []; this.lines = []; this.row = ""; this.baud = 0; this.tx = 0; this.txAt = -1e9; this.rx = "";
      this.parts = circuit; this.inputs = {}; this.on = o; this.trigAt = -1;
      this.pins = Array.from({ length: 20 }, () => null);
      circuit.forEach((p) => {
        const id = p.id || p.type;
        if (p.type === "button") { this.inputs[id] = 0; this.pins[pinOf(p.pin)] = { kind: "button", id }; }
        else if (["pot", "light", "temp"].includes(p.type)) { this.inputs[id] = p.value ?? 512; this.pins[pinOf(p.pin)] = { kind: "analog", id }; }
        else if (p.type === "motion") { this.inputs[id] = 0; this.pins[pinOf(p.pin)] = { kind: "level", id }; }
        else if (p.type === "sonar") { this.inputs[id] = p.value ?? 50; this.pins[p.echo] = { kind: "echo", id }; this.pins[p.trig] = { kind: "trig", id }; }
        else if (p.type === "robot") { if (p.lineL !== undefined) { this.pins[p.lineL] = { kind: "line", side: -1 }; this.pins[p.lineR] = { kind: "line", side: 1 }; } if (p.trig !== undefined) { this.pins[p.trig] = { kind: "trig" }; this.pins[p.echo] = { kind: "echo" }; } }
        else for (const q of p.pins || [p.pin]) if (q !== undefined) this.pins[pinOf(q)] = { kind: "out", type: p.type };
      });
      const robot = circuit.find((p) => p.type === "robot"); this.cost = robot ? SLOW : COST;
      this.world = robot && o.world ? new World(o.world, this, robot) : null;
    }
    note(line, text, key = text) { if (this.seen.has(key)) return; this.seen.add(key); this.notes.push({ line, text }); }
    /** Ніжка порожня, а деталь чекає на іншій: найчастіше помилилися числом */
    empty(p, line, types, what) { if (this.pins[p] || this.world) return; const q = this.parts.find((c) => types.includes(c.type)); if (q) this.note(line, `До ніжки ${pinName(p)} нічого не під’єднано. ${what} — на ніжці ${pinName(pinOf(q.pin ?? q.pins?.[0] ?? q.trig))}.`, "empty" + p); }
    /** Те, що залежить від часу: звук із тривалістю, рух робота */
    settle() {
      if (this.toneEnd <= this.us) { const t = this.toneEnd; this.toneEnd = Infinity; this.freq = 0; if (!this.on.nolog) this.log.push([t, "tone", 0]); this.on.onSound?.(0); }
      this.world?.go(this.us);
    }
    *wait(us) {
      const end = this.us + us;
      for (;;) { const to = Math.min(end, this.until); if (to > this.us) this.us = to; this.settle(); if (this.us >= end) return; yield; }
    }
    millis() { this.us += 2; return Math.floor(this.us / 1000) % 4294967296; }
    micros() { this.us += 4; return Math.floor(this.us / 4) * 4 % 4294967296; }

    pin(p, line) {
      if (p < 0 || p > 19) fail(line, `Ніжки ${p} на платі немає`, "Цифрові ніжки — від 0 до 13, аналогові — від A0 до A5.", "Перевір номер.");
      return p;
    }
    /** Наскільки сильно ніжка живить деталь: 0…255 */
    level(p) {
      if (this.modes[p] === 1) return this.duty[p] >= 0 ? this.duty[p] : this.out[p] ? 255 : 0;
      return this.modes[p] === 2 || this.out[p] ? 5 : 0; // крізь внутрішній резистор струм ледь тече
    }
    changed(p) {
      const v = this.level(p); if (v === this.vals[p]) return;
      this.acc[p] += this.vals[p] * (this.us - this.since[p]); this.since[p] = this.us; this.vals[p] = v; this.put(p, v);
      for (const r of this.on.react || []) if (r.pin === p && v > 60 && !r.done) { r.done = true; this.on.plan.add(this.us / 1000 + r.after, r.id, r.value); }
    }
    put(what, v) { if (!this.on.nolog) this.log.push([this.us, what, v]); }
    /** Середній рівень на ніжці від попереднього кадру: блимання, швидше за око, виглядає як тьмяне світло */
    glow(p) { const t = this.us - this.seenAt[p], v = t > 0 ? (this.acc[p] + this.vals[p] * (this.us - this.since[p])) / t : this.vals[p]; this.acc[p] = 0; this.since[p] = this.seenAt[p] = this.us; return v; }
    pinMode(p, m, line) { this.pin(p, line); this.us += this.cost.write; this.modes[p] = m; if (m === 2) this.out[p] = 1; else if (m === 0) this.out[p] = 0; this.changed(p); }
    write(p, v, line) {
      this.pin(p, line); this.us += this.cost.write; const at = this.pins[p];
      if (at === null) { if (this.world) this.world.go(this.us); else if (v) this.empty(p, line, ["led"], "Світлодіод"); }
      this.duty[p] = -1; this.out[p] = v ? 1 : 0;
      if (this.modes[p] !== 1 && at?.kind === "out") this.note(line, `Ніжку ${pinName(p)} не налаштовано на вихід, тому деталь майже не світить. Додай у setup(): pinMode(${pinName(p)}, OUTPUT);`);
      if (at?.kind === "trig" && !v && this.modes[p] === 1) this.trigAt = this.us;
      this.changed(p);
    }
    pwm(p, v, line) {
      this.pin(p, line); this.us += this.cost.write; this.world?.go(this.us); this.modes[p] = 1;
      if (v < 0 || v > 255) this.note(line, `У рядку ${line} analogWrite отримав ${v}, а має бути від 0 до 255.`, "pwm" + line); this.empty(p, line, ["led", "rgb"], "Світлодіод");
      const servo = (p === 9 || p === 10) && this.servos.some((s) => s.pin >= 0);
      if (!PWM.has(p) || servo) { if (this.pins[p] && v > 0 && v < 255) this.note(line, servo ? `Поки працює Servo, ніжки 9 і 10 не вміють плавно міняти яскравість. Візьми 3, 5, 6 або 11.` : `Ніжка ${pinName(p)} вміє лише вмикати й вимикати. Плавно можуть 3, 5, 6, 9, 10, 11 — ті, що зі значком ~.`); this.duty[p] = -1; this.out[p] = v < 128 ? 0 : 1; }
      else if (v === 0 || v === 255) { this.duty[p] = -1; this.out[p] = v ? 1 : 0; }
      else this.duty[p] = v & 255;
      this.changed(p);
    }
    read(p, line) {
      this.pin(p, line); this.us += this.cost.read; if (this.modes[p] === 1) return this.out[p];
      const at = this.pins[p]; let v = null;
      if (at?.kind === "button") v = this.inputs[at.id] ? 0 : null; else if (at?.kind === "level") v = this.inputs[at.id] ? 1 : 0; else if (at?.kind === "line") { this.world.go(this.us); v = this.world.black(at.side) ? 1 : 0; }
      if (v !== null) return v; if (this.modes[p] === 2 || this.out[p]) return 1;
      this.empty(p, line, ["button"], "Кнопка"); if (at?.kind === "button") this.note(line, `Поки кнопку відпущено, ніжка ${pinName(p)} «висить у повітрі» й ловить випадкові значення. Додай у setup(): pinMode(${pinName(p)}, INPUT_PULLUP);`);
      return this.noise(9000) & 1; // ніжка ні до чого не під’єднана
    }
    noise(period) { let x = Math.floor(this.us / period) * 2654435761 + this.rng | 0; x ^= x >>> 15; x = Math.imul(x, 2246822519); return (x ^ x >>> 13) >>> 0; }
    analog(p, line) {
      if (p >= 0 && p < 6) p += 14; this.pin(p, line); if (p < 14) fail(line, `Ніжка ${p} не вміє міряти напругу`, "analogRead працює лише з ніжками A0–A5.", "Наприклад: analogRead(A0)");
      this.us += this.cost.analog; const at = this.pins[p]; if (p !== 19) this.empty(p, line, ["pot", "light"], "Датчик"); return at?.kind === "analog" ? Math.max(0, Math.min(1023, Math.round(this.inputs[at.id]))) : 300 + this.noise(20000) % 200;
    }
    tone(line, p, f, ms) {
      this.pin(p, line); this.us += this.cost.write; this.settle(); this.modes[p] = 1; this.tonePin = p; this.empty(p, line, ["buzzer"], "П’єзопищалка"); this.toneEnd = ms === undefined || ms === 0 ? Infinity : this.us + ms * 1000;
      if (f !== this.freq) { this.freq = f; this.put("tone", f); this.on.onSound?.(f, p); }
    }
    noTone(p, line) { this.pin(p, line); this.us += this.cost.write; this.settle(); this.toneEnd = Infinity; if (this.freq) { this.freq = 0; this.put("tone", 0); this.on.onSound?.(0); } }
    /** Луна: датчик відстані відповідає імпульсом, довжина якого — час польоту звуку туди й назад */
    pulseIn(line, p, v, limit = 1000000) {
      this.pin(p, line); const at = this.pins[p];
      if (at?.kind !== "echo" || this.trigAt < 0) {
        this.note(line, at?.kind !== "echo" ? `На ніжці ${pinName(p)} немає датчика, тож pulseIn нічого не дочекався.` : "Датчик мовчить: спершу дай йому короткий імпульс на ніжку TRIG, а тоді слухай ECHO.");
        this.us += limit; this.settle(); return 0;
      }
      this.trigAt = -1; this.heard = this.us; this.us += 450; this.settle(); const cm = at.id ? this.inputs[at.id] : this.world.distance();
      if (cm > 400) { this.us += Math.min(limit, 38000); this.settle(); return limit < 38000 ? 0 : 38000; }
      const t = Math.max(120, Math.round(cm * 58.3)); this.us += Math.min(t, limit); this.settle(); return t > limit ? 0 : t;
    }
    random(a, b) { if (b === undefined) { b = a; a = 0; } if (a >= b) return a; this.rng = Math.imul(this.rng ^ this.rng >>> 15, 2246822519) + 1013904223 | 0; const x = (this.rng ^ this.rng >>> 13) >>> 0; return a + x % (b - a); }
    seedIt(x) { if (x) this.rng = x * 7919 | 0; }

    servo() {
      const B = this, s = { pin: -1, want: 93, from: 90, at: 0 };
      s.angle = () => { const d = s.want - s.from, t = (B.us - s.at) / 1e6 * 380; return Math.abs(d) <= t ? s.want : s.from + Math.sign(d) * t; }; // 380 градусів за секунду, як у SG90
      s.attach = (p, line) => { B.pin(p, line); B.empty(p, line, ["servo"], "Сервомотор"); s.from = s.angle(); s.at = B.us; if (s.want === 93) s.want = 90; s.pin = p; B.modes[p] = 1; B.put("s" + p, s.want); return 1; };
      s.write = (a, line) => { a = Math.max(0, Math.min(180, a)); if (s.pin < 0) B.note(line, "Сервомотор ще не під’єднано. Додай у setup(): servo.attach(9);"); if (a !== s.want) { s.from = s.angle(); s.at = B.us; s.want = a; if (s.pin >= 0) B.put("s" + s.pin, a); } };
      s.detach = () => { s.pin = -1; }; this.servos.push(s); return s;
    }

    begin(baud) { this.baud = baud; this.us += 100; }
    print(s, ln, line) {
      if (!this.baud) { this.note(line, "Монітор порту мовчить, бо його не ввімкнено. Додай у setup(): Serial.begin(9600);"); return; }
      const n = s.length + (ln ? 2 : 0), per = TX * 9600 / this.baud;
      this.tx = Math.max(this.tx, this.us) + n * per; if (this.tx - this.us > 64 * per) this.us = this.tx - 64 * per; // буфер повний — плата чекає
      this.txAt = this.us; this.row += s; if (ln) { this.lines.push([this.us, show(this.row).replace(/\r/g, "")]); if (this.lines.length > 4000) this.lines.splice(0, 1000); this.row = ""; }
      this.on.onSerial?.(s + (ln ? "\n" : ""));
    }
    available() { this.us += 4; return this.rx.length; } readByte() { const c = this.rx.charCodeAt(0); this.rx = this.rx.slice(1); return Number.isNaN(c) ? -1 : c; } peekByte() { const c = this.rx.charCodeAt(0); return Number.isNaN(c) ? -1 : c; }
    parseInt() { const m = /-?\d+/.exec(this.rx); this.rx = m ? this.rx.slice(m.index + m[0].length) : ""; return m ? Number(m[0]) | 0 : 0; } readAll() { const s = this.rx; this.rx = ""; return s; }
  }

  // =========================================================
  // ПОЛЕ ДЛЯ РОБОТА (сантиметри, кут 0 — праворуч, вісь y донизу)
  // =========================================================
  const ROBOT = { len: 16, wid: 13, base: 11, r: 8, eye: 8, line: [9.4, 2] };
  /** Плавна крива крізь точки — траса для робота */
  function curve(pts, closed) {
    const out = [], n = pts.length, at = (i) => closed ? pts[(i + n) % n] : pts[Math.max(0, Math.min(n - 1, i))];
    for (let i = 0; i < (closed ? n : n - 1); i++) for (let k = 0; k < 12; k++) {
      const t = k / 12, [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)], q = (j) => .5 * (2 * b[j] + (c[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t * t + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t * t * t);
      out.push([q(0), q(1)]);
    }
    out.push(closed ? out[0] : pts[n - 1]); return out;
  }
  const toSeg = (x, y, [ax, ay], [bx, by]) => { const dx = bx - ax, dy = by - ay, l = dx * dx + dy * dy, t = l ? Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / l)) : 0; return [Math.hypot(x - ax - t * dx, y - ay - t * dy), ax + t * dx, ay + t * dy]; };

  class World {
    constructor(w, B, robot) {
      this.B = B; this.robot = robot; this.w = w.w || 180; this.h = w.h || 120; this.def = w; [this.x, this.y] = w.start; this.a = (w.start[2] || 0) * Math.PI / 180;
      this.vl = this.vr = 0; this.us = 0; this.track = []; this.hits = 0; this.touch = false;
      this.path = w.line ? curve(w.line, w.closed) : null; this.width = w.lineWidth || 2.4;
      const box = ([x, y, bw, bh]) => [[[x, y], [x + bw, y]], [[x + bw, y], [x + bw, y + bh]], [[x + bw, y + bh], [x, y + bh]], [[x, y + bh], [x, y]]];
      this.segs = [...(w.open ? [] : box([0, 0, this.w, this.h])), ...(w.boxes || []).flatMap(box)];
      this.opp = w.opp ? { x: w.opp[0], y: w.opp[1], a: (w.opp[2] || 0) * Math.PI / 180, out: 0 } : null; this.out = 0; this.cone = w.cone ?? .42;
    }
    speed(en, a, b) { const B = this.B, d = B.level(en), k = (B.modes[a] === 1 && B.out[a] ? 1 : 0) - (B.modes[b] === 1 && B.out[b] ? 1 : 0); return d < 45 ? 0 : k * (d - 20) / 235 * 38; } // замалої напруги мотору не досить, щоб зрушити
    go(us) { while (this.us + 5000 <= us) { this.us += 5000; this.step(.005); } }
    step(dt) {
      const r = this.robot, L = this.speed(r.ena, r.in1, r.in2), R = this.speed(r.enb, r.in3, r.in4), k = dt / .06;
      this.vl += (L - this.vl) * k; this.vr += (R - this.vr) * k; if (Math.abs(this.vl) < .05 && !L) this.vl = 0; if (Math.abs(this.vr) < .05 && !R) this.vr = 0;
      const o = this.opp; let v = (this.vl + this.vr) / 2, push = false;
      if (o) { // суперник сидить на передньому щиті: їде разом із роботом, а не зісковзує вбік
        const dx = o.x - this.x, dy = o.y - this.y, d = Math.hypot(dx, dy) || 1, near = ROBOT.r + 7, k = (dx * Math.cos(this.a) + dy * Math.sin(this.a)) / d * v;
        if (d < near + .4 && k > 0) { push = true; v *= .6; o.x += Math.cos(this.a) * v * dt; o.y += Math.sin(this.a) * v * dt; }
        if (d < near) { o.x += dx / d * (near - d) * .2; o.y += dy / d * (near - d) * .2; }
      }
      this.a += (this.vl - this.vr) / ROBOT.base * dt; this.x += Math.cos(this.a) * v * dt; this.y += Math.sin(this.a) * v * dt;
      let touch = false; const go = v < 0 ? -1 : 1; // удар — це коли в перешкоду їдуть; чиркнути боком — не біда
      for (const s of this.segs) { const [d, px, py] = toSeg(this.x, this.y, s[0], s[1]); if (d < ROBOT.r) { if (((px - this.x) * Math.cos(this.a) + (py - this.y) * Math.sin(this.a)) * go > d * .55) touch = true; const n = d || .01; this.x = px + (this.x - px) / n * ROBOT.r; this.y = py + (this.y - py) / n * ROBOT.r; } }
      if (touch && !this.touch) this.hits++; this.touch = touch; this.push = push;
      const g = this.def.ring; if (g) { if (!this.out && Math.hypot(this.x - g[0], this.y - g[1]) > g[2]) this.out = this.us; if (o && !o.out && Math.hypot(o.x - g[0], o.y - g[1]) > g[2] - 3) o.out = this.us; }
      if (this.us % 40000 === 0) this.track.push([this.us, this.x, this.y, this.a, this.vl, this.vr, touch ? 1 : 0]);
    }
    spot(side) { const [f, s] = ROBOT.line, c = Math.cos(this.a), n = Math.sin(this.a); return [this.x + c * f - n * s * side, this.y + n * f + c * s * side]; }
    /** Відстань до середини лінії: рахуємо тисячі разів за перевірку, тож без зайвих масивів */
    off(x, y) {
      const P = this.path; let m = 1e9, [ax, ay] = P[0];
      for (let i = 1; i < P.length; i++) { const bx = P[i][0], by = P[i][1], dx = bx - ax, dy = by - ay, l = dx * dx + dy * dy; let t = l ? ((x - ax) * dx + (y - ay) * dy) / l : 0; if (t < 0) t = 0; else if (t > 1) t = 1; const ex = x - ax - t * dx, ey = y - ay - t * dy, d = ex * ex + ey * ey; if (d < m) m = d; ax = bx; ay = by; }
      return Math.sqrt(m);
    }
    /** Чи чорно під датчиком. Робот рухається кроками по 5 мс, тож між ними відповідь та сама */
    black(side) { if (this.sawAt !== this.us) { this.sawAt = this.us; this.saw = [null, null]; } const i = side < 0 ? 0 : 1; return this.saw[i] ??= this.dark(side); }
    /** Лінія на білому полі або чорний круг для сумо з білим краєм */
    dark(side) {
      const [x, y] = this.spot(side), d = this.def; if (d.ring) { const q = Math.hypot(x - d.ring[0], y - d.ring[1]); return q < d.ring[2] - (d.edge || 4) || q > d.ring[2]; }
      if ((d.marks || []).some(([mx, my, mw, mh]) => x >= mx && x <= mx + mw && y >= my && y <= my + mh)) return true;
      return this.path ? this.off(x, y) < this.width / 2 : false;
    }
    /** Відстань до найближчої перешкоди в конусі попереду датчика */
    distance() { if (this.metAt !== this.us) { this.metAt = this.us; this.met = this.ahead(); } return this.met; }
    ahead() {
      let best = 401; const ex = this.x + Math.cos(this.a) * ROBOT.eye, ey = this.y + Math.sin(this.a) * ROBOT.eye;
      for (let i = -3; i <= 3; i++) {
        const k = i / 3 * this.cone;
        const dx = Math.cos(this.a + k), dy = Math.sin(this.a + k);
        for (const [[ax, ay], [bx, by]] of this.segs) { const sx = bx - ax, sy = by - ay, q = dx * sy - dy * sx; if (Math.abs(q) < 1e-9) continue; const t = ((ax - ex) * sy - (ay - ey) * sx) / q, u = ((ax - ex) * dy - (ay - ey) * dx) / q; if (t > 0 && u >= 0 && u <= 1 && t < best) best = t; }
        if (this.opp) { const ox = this.opp.x - ex, oy = this.opp.y - ey, t = ox * dx + oy * dy, h = Math.abs(ox * dy - oy * dx); if (t > 0 && h < 7) best = Math.min(best, Math.max(1, t - Math.sqrt(49 - h * h))); }
      }
      return best;
    }
  }

  // =========================================================
  // ЗАПУСК
  // =========================================================
  function* main(make, B) { B.us += 100; const p = yield* make; yield* p.setup(); for (;;) { yield* p.loop(); if ((B.us += B.cost.loop) >= B.until) yield; } }
  const start = (code, o) => {
    const t = translate(code), notes = t.notes.slice(), B = new Board(o.circuit, { ...o, notes, react: (o.react || []).map((r) => ({ ...r })) }), R = numbers(notes);
    B.on.plan = planOf(o.play, B.inputs); return { B, it: main(t.make(R, B), B), notes, uses: t.uses, plan: B.on.plan };
  };
  /** Веде плату до часу end (мкс), по дорозі виконуючи дії учня: натиснув, покрутив, підніс руку */
  function advance(s, end, plan) {
    const { B, it } = s;
    for (;;) {
      while (plan.i < plan.list.length && plan.list[plan.i][0] * 1000 <= B.us) { const [, id, v] = plan.list[plan.i++]; B.inputs[id] = v; B.on.onInput?.(id, v); }
      if (B.us >= end) break;
      B.until = Math.min(end, plan.i < plan.list.length ? plan.list[plan.i][0] * 1000 : Infinity); it.next();
    }
    B.settle();
  }
  function planOf(play, inputs) {
    const list = [], last = { ...inputs };
    for (const [at, id, v, time] of (play || []).slice().sort((a, b) => a[0] - b[0])) { const from = last[id] ?? 0, n = time ? Math.max(1, Math.round(time / 40)) : 1; for (let k = 1; k <= n; k++) list.push([at + (time || 0) * k / n, id, from + (v - from) * k / n]); last[id] = v; }
    list.sort((a, b) => a[0] - b[0]);
    return { i: 0, list, add(at, id, v) { let k = this.i; while (k < list.length && list[k][0] <= at) k++; list.splice(k, 0, [at, id, v]); } };
  }

  function simulate(code, o = {}) {
    let s;
    try { s = start(code, o); const { plan } = s, ms = o.ms || 3000, t0 = performance.now(); for (let t = 0; t < ms;) { t = Math.min(ms, t + 250); advance(s, t * 1000, plan); if (performance.now() - t0 > 4000) break; } }
    catch (e) { return { ...crash(e), notes: s?.notes || [], lines: s?.B.lines || [], log: [], compile: !s }; }
    const { B } = s;
    return { ok: true, notes: s.notes, log: B.log, lines: B.lines, text: B.lines.map((l) => l[1]).join("\n") + (B.row ? "\n" + show(B.row) : ""), board: B, world: B.world, uses: s.uses, ms: o.ms || 3000 };
  }

  /** Плата, що працює просто зараз. visible() — чи видно її на сторінці: сховані зразки не гріють комп’ютер */
  function live(code, o = {}) {
    let s, plan, dead = false, skew = null, raf = 0; const me = { board: null, stop() { dead = true; cancelAnimationFrame(raf); o.onSound?.(0); }, input(id, v) { if (me.board) me.board.inputs[id] = v; }, send(text) { if (me.board) me.board.rx += text; }, restart() { o.onSound?.(0); boot(); skew = null; o.onReset?.(); } };
    const boot = () => { const was = me.board?.inputs; s = start(code, { ...o, nolog: true }); plan = s.plan; me.board = s.B; if (was && !o.play) Object.assign(s.B.inputs, was); me.uses = s.uses; me.notes = s.notes; };
    const frame = (now) => {
      if (dead) return;
      if (o.visible && !o.visible()) { skew = null; return void setTimeout(() => { raf = requestAnimationFrame(frame); }, 250); }
      if (skew === null || now * 1000 - skew - s.B.us > 200000) skew = now * 1000 - s.B.us - 16000; // вкладка спала — не наздоганяємо
      try { advance(s, now * 1000 - skew, plan); } catch (e) { dead = true; o.onSound?.(0); o.onError?.(crash(e)); return; }
      o.onFrame?.(s.B);
      if (o.loopMs && s.B.us >= o.loopMs * 1000) me.restart();
      raf = requestAnimationFrame(frame);
    };
    try { boot(); } catch (e) { return { ...crash(e), failed: true }; }
    raf = requestAnimationFrame(frame); return me;
  }

  /**
   * Схему в завданнях пишемо одним рядком: "led:13:red, button:2:green, pot:A0, rgb:11:10:9, servo:9:gate, sonar:3:2, buzzer:8, light:A0, robot"
   * Кнопки дістають назви b1, b2… за порядком у рядку, решта деталей — за своїм видом.
   */
  function parts(circuit) {
    if (Array.isArray(circuit)) return circuit; let n = 0; const num = (x) => /^\d+$/.test(x) ? Number(x) : x;
    return String(circuit || "").split(",").map((s) => s.trim()).filter(Boolean).map((s) => {
      const [type, ...a] = s.split(":");
      if (type === "led") return { type, pin: num(a[0]), color: a[1] || "red" }; if (type === "button") return { type, pin: num(a[0]), color: a[1] || "blue", id: `b${++n}` };
      if (type === "rgb") return { type, pins: a.map(num) }; if (type === "servo") return { type, pin: num(a[0]), ...(a[1] ? { arm: a[1] } : {}) }; if (type === "sonar") return { type, trig: num(a[0]), echo: num(a[1]), value: +a[2] || 60 };
      if (type === "robot") return { type, ena: 5, in1: 7, in2: 8, in3: 9, in4: 10, enb: 6, trig: 12, echo: 11, lineL: 2, lineR: 3 };
      return { type, pin: num(a[0]), ...(a[1] ? { value: +a[1] } : {}) };
    });
  }

  return { compile, simulate, live, parts, curve, pinOf, pinName, PWM, ROBOT, CALLS: Object.keys(CALLS) };
})();
