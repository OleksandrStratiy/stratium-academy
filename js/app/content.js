window.App = window.App || {};

/**
 * content.js — завантажувач контенту з JSON
 *
 * Навіщо це потрібно:
 *   Задачі більше не лежать усередині JavaScript-файлів, а в звичайних
 *   .json. Це означає, що контент не привʼязаний до цього порталу —
 *   його можна віддати колезі, відкрити в редакторі, згенерувати з нього
 *   друкований посібник або перенести на інший рушій.
 *
 * Як влаштовано:
 *   data/python/manifest.json  — список модулів
 *   data/python/c1_print.json  — сам модуль із задачами
 *
 * ВАЖЛИВО: завантаження працює через http(s).
 * Якщо відкрити index.html подвійним кліком (протокол file://),
 * браузер заблокує читання JSON. Для локальної роботи запусти
 * простий сервер, наприклад:
 *     python -m http.server 8000
 * і відкрий http://localhost:8000
 */
window.App.content = (function () {
  "use strict";

  const BASE = "data/python/";
  const EXTRA_COURSES = ["data/web/", "data/cpp/", "data/game/", "data/pygame/", "data/arduino/"];
  const BANK_BASE = "data/";
  const PRACTICE_BASE = "data/practice/";

  let loaded = false;
  let lastError = null;

  function statusEl() {
    return document.getElementById("contentLoadStatus");
  }

  function showFatal(message) {
    const host = document.getElementById("app") || document.body;

    const box = document.createElement("div");
    box.style.cssText = `
      max-width: 640px; margin: 60px auto; padding: 24px;
      border-radius: 16px; border: 1px solid rgba(239,68,68,.35);
      background: rgba(239,68,68,.08); color: var(--ink-red);
      font-family: system-ui, sans-serif; line-height: 1.6;
    `;
    box.innerHTML = `
      <div style="font-size:20px; font-weight:900; margin-bottom:10px;">
        Не вдалося завантажити завдання
      </div>
      <div style="color:var(--ink-red2); font-size:14px;">${message}</div>
      <div style="margin-top:14px; font-size:13px; color:var(--ink-red);">
        Якщо портал відкритий подвійним кліком по index.html — запусти локальний сервер:
        <code style="display:block; margin-top:8px; padding:8px 10px; border-radius:8px;
                     background:var(--shade-30); color:var(--text);">python -m http.server 8000</code>
        і відкрий <b>http://localhost:8000</b>
      </div>
    `;

    host.prepend(box);
  }

  /**
   * @param {string} url
   * @param {boolean} revalidate — true для manifest (треба знати про зміни),
   *        false для модулів (беремо з кешу браузера, поки не зміниться версія)
   */
  async function fetchJson(url, revalidate = false) {
    const res = await fetch(url, { cache: revalidate ? "no-cache" : "default" });
    if (!res.ok) throw new Error(`${url} — ${res.status}`);
    return res.json();
  }

  /**
   * Завантажує всі модулі з manifest.json і реєструє їх у курсі.
   * @returns {Promise<boolean>} чи вдалося завантажити
   */
  async function loadAll() {
    if (loaded) return true;

    const el = statusEl();
    if (el) el.textContent = "Завантаження завдань…";

    try {
      // Додаткові курси (веб-розробка тощо): якщо папки немає — просто пропускаємо
      for (const extra of EXTRA_COURSES) {
        try {
          const m = await fetchJson(`${extra}manifest.json`, true);
          const ev = encodeURIComponent(String(m.version ?? "1"));
          const mods = await Promise.all((m.modules || []).map((entry) =>
            fetchJson(`${extra}${entry.file}?v=${ev}`).catch(() => null)));
          mods.forEach((mod) => { if (mod?.id) window.addModule(m.course, mod); });
        } catch (e) {
          console.info(`[content] Курс ${extra} не завантажено:`, e?.message || e);
        }
      }

      // Маніфест маленький — читаємо завжди свіжий, щоб дізнатись версію
      const manifest = await fetchJson(`${BASE}manifest.json`, true);
      const courseId = manifest.course || "python_basics";

      // Версія в адресі: поки вона не змінилась, браузер бере файли
      // з власного кешу і взагалі не звертається до сервера.
      // Змінив задачі — підніми "version" у manifest.json.
      const v = encodeURIComponent(String(manifest.version ?? "1"));

      const modules = await Promise.all(
        (manifest.modules || []).map((entry) =>
          fetchJson(`${BASE}${entry.file}?v=${v}`).catch((e) => {
            console.error(`[content] Не завантажився ${entry.file}:`, e);
            return null;
          })
        )
      );

      let ok = 0;
      modules.forEach((mod) => {
        if (!mod || !mod.id) return;
        window.addModule(courseId, mod);
        ok++;
      });

      loaded = true;

      const tasks = modules.reduce((sum, m) => sum + (m?.tasks?.length || 0), 0);
      console.log(`[content] Завантажено модулів: ${ok}, задач: ${tasks} (версія ${v})`);

      // Практикум — окремі задачі, які вчитель видає адресно.
      // Живуть поза курсом, тому учень не бачить їх у модулях.
      try {
        const pm = await fetchJson(`${PRACTICE_BASE}manifest.json`, true);
        const pv = encodeURIComponent(String(pm.version ?? "1"));

        const practice = await Promise.all(
          (pm.modules || []).map((entry) =>
            fetchJson(`${PRACTICE_BASE}${entry.file}?v=${pv}`).catch((e) => {
              console.error(`[content] Не завантажився ${entry.file}:`, e);
              return null;
            })
          )
        );

        let pOk = 0;
        practice.forEach((mod) => {
          if (!mod || !mod.id) return;
          window.addPracticeModule(mod);
          pOk++;
        });

        const pTasks = practice.reduce((sum, m) => sum + (m?.tasks?.length || 0), 0);
        console.log(`[content] Практикум: модулів ${pOk}, задач ${pTasks}`);
      } catch {
        console.info("[content] Практикуму немає (data/practice/manifest.json не знайдено)");
      }

      // Готові завдання для вчителів (практичні, контрольні тощо).
      // Не критичні: якщо файлу немає — портал працює далі.
      try {
        const bank = await fetchJson(`${BANK_BASE}teacher-bank.json?v=${v}`);
        window.TEACHER_BANK = bank || null;
        console.log(`[content] Готових завдань: ${bank?.tasks?.length || 0}`);
      } catch {
        window.TEACHER_BANK = null;
        console.info("[content] Готових завдань немає (teacher-bank.json не знайдено)");
      }

      if (el) el.textContent = "";
      return true;

    } catch (e) {
      lastError = e;
      console.error("[content] Помилка завантаження:", e);
      showFatal(String(e.message || e));
      if (el) el.textContent = "";
      return false;
    }
  }

  function isLoaded() {
    return loaded;
  }

  function getError() {
    return lastError;
  }

  return { loadAll, isLoaded, getError };
})();
