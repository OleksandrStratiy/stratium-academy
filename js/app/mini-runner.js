window.App = window.App || {};

/**
 * Маленький виконавець Python для сторінки теорії.
 * Не чіпає термінал уроку: вивід і запитання input() віддає назовні.
 */
window.App.miniRunner = (function () {
  "use strict";

  const MAX_OUT = 6000;
  let job = 0;
  let cancelInput = null;

  function stop() {
    job++;
    const cancel = cancelInput;
    cancelInput = null;
    if (cancel) cancel();
  }

  /**
   * @param {string} code
   * @param {{out:(t:string)=>void, input:(prompt:string, done:(v:string)=>void, onCancel:(f:()=>void)=>void)=>void}} io
   * @returns {Promise<{ok:boolean, stopped?:boolean, error?:string, line?:number}>}
   */
  function run(code, io) {
    stop();
    const id = job;
    const dead = () => id !== job;
    if (!window.Sk) return Promise.resolve({ ok: false, error: "NoPython" });

    let size = 0;
    // Після перевірки завдань міг лишитися «підставний» random — беремо справжній
    try { Sk.sysmodules.mp$del_subscript(new Sk.builtin.str("random")); } catch {}

    Sk.configure({
      output: (t) => {
        if (dead() || size > MAX_OUT) return;
        size += t.length;
        io.out(size > MAX_OUT ? "\n… і так далі" : t);
      },
      read: (f) => {
        if (!Sk.builtinFiles || Sk.builtinFiles.files[f] === undefined) throw "File not found: '" + f + "'";
        return Sk.builtinFiles.files[f];
      },
      execLimit: 6000,
      yieldLimit: 100,
      __future__: Sk.python3,
      inputfunTakesPrompt: true,
      inputfun: (prompt) => new Promise((resolve, reject) => {
        if (dead()) return reject("stop");
        cancelInput = () => reject("stop");
        io.input(String(prompt || ""), (v) => {
          cancelInput = null;
          Sk.execStart = new Date();   // час, поки людина думає, не рахуємо
          resolve(v);
        });
      })
    });

    return Sk.misceval
      .asyncToPromise(() => Sk.importMainWithBody("<stdin>", false, code, true), { "*": () => { if (dead()) throw "stop"; } })
      .then(() => ({ ok: true }))
      .catch((e) => {
        if (dead() || e === "stop") return { ok: false, stopped: true };
        let error = e && e.toString ? e.toString() : String(e);
        const bare = code.replace(/(["'])(?:\\.|(?!\1).)*\1/g, "").replace(/#.*/g, "");
        if (/SyntaxError/.test(error) && /[\u0400-\u04FF]/.test(bare)) error = "CyrillicName: " + error;
        const line = (e && e.traceback && e.traceback[0] && e.traceback[0].lineno) || Number((error.match(/line (\d+)/) || [])[1]) || 0;
        return { ok: false, error, line: Math.min(line, code.split("\n").length) };
      });
  }

  return { run, stop };
})();
