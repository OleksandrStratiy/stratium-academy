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

  // ===========================
  // Кнопка «Встановити як програму»
  // ===========================
  let deferredPrompt = null;
  let installedNow = false;

  const isStandalone = () =>
    window.matchMedia?.("(display-mode: standalone)").matches || navigator.standalone === true;

  const isIOS = () =>
    /iphone|ipad|ipod/i.test(navigator.userAgent) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);

  /** "installed" | "ready" | "ios" | "unavailable" */
  function installStatus() {
    if (isStandalone() || installedNow) return "installed";
    if (deferredPrompt) return "ready";
    if (isIOS()) return "ios";
    return "unavailable";
  }

  function paintInstall() {
    const row = document.getElementById("settingsInstallRow");
    const btn = document.getElementById("btnInstallApp");
    const hint = document.getElementById("installHint");
    if (!row || !btn || !hint) return;

    const status = installStatus();
    row.style.display = "flex";
    btn.style.display = status === "ready" ? "" : "none";

    hint.innerHTML = {
      installed: "✅ Портал уже встановлено на цьому пристрої",
      ready: "Ярлик на робочому столі, окреме вікно, працює без інтернету",
      ios: "У Safari натисни «Поділитися» <b>⬆︎</b>, а потім «На початковий екран»",
      unavailable: "Відкрий портал у Chrome або Edge — там зʼявиться кнопка встановлення"
    }[status];
  }

  async function install() {
    if (!deferredPrompt) return false;
    deferredPrompt.prompt();
    const choice = await deferredPrompt.userChoice.catch(() => null);
    deferredPrompt = null;
    if (choice?.outcome === "accepted") installedNow = true;
    paintInstall();
    return installedNow;
  }

  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();          // свою кнопку показуємо самі
    deferredPrompt = e;
    paintInstall();
  });

  window.addEventListener("appinstalled", () => {
    deferredPrompt = null;
    installedNow = true;
    paintInstall();
    window.App.mascot?.say("Ура, тепер я живу у тебе на робочому столі! 🐍", { mood: "celebrate" });
  });

  document.addEventListener("DOMContentLoaded", () => {
    const btn = document.getElementById("btnInstallApp");
    if (btn) btn.onclick = () => install();
    paintInstall();
  });

  register();

  return { watchConnection, install, installStatus, paintInstall };
})();
