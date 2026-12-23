/**
 * Skulpt (Python у браузері) не знає українських літер: "кіт".isalpha() давало False, "кіт".title() не змінювало слова,
 * а число 9.8 друкувалось як 9.800000000000001. Тут ці команди поводяться, як у справжньому Python.
 * Підключається одразу після skulpt-stdlib.js і діє скрізь: в уроках, іспитах і теорії.
 */
(function () {
  "use strict";
  const Sk = window.Sk;
  if (!Sk?.builtin?.str) return;

  const str = Sk.builtin.str, low = (c) => c !== c.toUpperCase(), up = (c) => c !== c.toLowerCase();
  const bool = (x) => (x ? Sk.builtin.bool.true$ : Sk.builtin.bool.false$);

  const methods = {
    title: (s) => { let word = false; return [...s].map((c) => { const r = word ? c.toLowerCase() : c.toUpperCase(); word = low(c) || up(c); return r; }).join(""); },
    swapcase: (s) => [...s].map((c) => (low(c) ? c.toUpperCase() : c.toLowerCase())).join(""),
    isalpha: (s) => /^\p{L}+$/u.test(s),
    isalnum: (s) => /^[\p{L}\p{N}]+$/u.test(s),
    isupper: (s) => [...s].some(up) && ![...s].some(low),
    islower: (s) => [...s].some(low) && ![...s].some(up),
    istitle: (s) => ([...s].some(up) || [...s].some(low)) && methods.title(s) === s
  };
  try {
    Object.keys(methods).forEach((name) => {
      const old = str.prototype[name];
      const def = Object.assign({}, old.d$def, {
        $meth: function () { const r = methods[name](this.v); return typeof r === "string" ? new str(r) : bool(r); }
      });
      str.prototype[name] = new old.constructor(str, def);
    });

    const num = Sk.builtin.float_.prototype, round = num.round$, text = num.str$;
    num.round$ = function (digits) {
      const k = digits === undefined ? 0 : Sk.misceval.asIndexSized(digits);
      return k > 0 && k <= 20 && Math.abs(this.v) < 1e15 ? new Sk.builtin.float_(Number(this.v.toFixed(k))) : round.call(this, digits);
    };
    // 99.99 друкувалось як 99.98999999999999: беремо коротший точний запис
    num.str$ = function (base, sign) {
      const was = text.call(this, base, sign), v = sign === false ? Math.abs(this.v) : this.v, now = String(v);
      return (base === undefined || base === 10) && /^-?\d+\.\d+$/.test(now) && /^-?\d+\.\d+$/.test(was) && now.length < was.length ? now : was;
    };
  } catch (e) {
    console.warn("skulpt-fixes:", e);
  }
})();
