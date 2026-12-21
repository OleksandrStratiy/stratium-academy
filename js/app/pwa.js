window.App = window.App || {};

/**
 * pwa.js — встановлення порталу як програми і робота без інтернету.
 * Реєструє sw.js і показує, коли зник або повернувся інтернет.
 */
window.App.pwa = (function () {
  "use strict";

  function register() {
    if (!("serviceWorker" in navigator) || location.protocol === "file:") return;

    window.addEventListener("load", async () => {
      try {
        await navigator.serviceWorker.register("sw.js");
        const reg = await navigator.serviceWorker.ready;

        // Усе, що сторінка вже завантажила, теж кладемо в кеш —
        // інакше після першого візиту офлайн не працював би.
        // Другий раз — через кілька секунд: частина задач (практикум)
        // підвантажується вже після події load.
        const sendList = () => {
          const urls = performance.getEntriesByType("resource")
            .map((e) => e.name)
            .concat(location.href.split("#")[0]);
          (navigator.serviceWorker.controller || reg.active)?.postMessage({ type: "precache", urls });
        };

        sendList();
        setTimeout(sendList, 6000);
      } catch (e) {
        console.warn("[pwa] Service worker не зареєстровано:", e);
      }
    });
  }

  /** @param {{ toast: Function, onOnline: Function }} deps */
  function watchConnection({ toast, onOnline }) {
    window.addEventListener("offline", () => {
      toast("📴 Немає інтернету — прогрес зберігається на цьому пристрої");
    });

    window.addEventListener("online", () => {
      toast("🌐 Інтернет є — синхронізую прогрес");
      try { onOnline(); } catch {}
    });
  }

  register();

  return { watchConnection };
})();
