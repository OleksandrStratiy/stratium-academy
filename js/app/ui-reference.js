window.App = window.App || {};

window.App.uiReference = (function () {
  "use strict";

  function create(deps) {
    const {
      $,
      setActiveView,
      viewReference,
      renderSidebarHome,
      escapeHtml,
      toast
    } = deps;

    const safe = typeof escapeHtml === "function"
      ? escapeHtml
      : (value) => String(value ?? "")
          .replaceAll("&", "&amp;")
          .replaceAll("<", "&lt;")
          .replaceAll(">", "&gt;")
          .replaceAll('"', "&quot;")
          .replaceAll("'", "&#039;");

    const categories = [
      { id: "all", label: "Усі", icon: "ri-apps-line" },
      { id: "print", label: "Вивід", icon: "ri-terminal-box-line" },
      { id: "input", label: "Ввід", icon: "ri-keyboard-line" },
      { id: "variables", label: "Змінні", icon: "ri-box-3-line" },
      { id: "if", label: "Умови", icon: "ri-git-branch-line" },
      { id: "while", label: "while", icon: "ri-loop-left-line" },
      { id: "loops", label: "Цикли", icon: "ri-repeat-line" },
      { id: "strings", label: "Рядки", icon: "ri-double-quotes-l" },
      { id: "lists", label: "Списки", icon: "ri-list-check" },
      { id: "errors", label: "Помилки", icon: "ri-bug-line" }
    ];

    let activeCategory = "all";
    let searchText = "";
    let activeItemId = "";

    function getData() {
      return Array.isArray(window.App.pythonReferenceData)
        ? window.App.pythonReferenceData
        : [];
    }

    function normalize(value) {
      return String(value || "")
        .toLowerCase()
        .replace(/[’ʼ`´]/g, "'")
        .trim();
    }

    function getFilteredItems() {
      const q = normalize(searchText);

      return getData().filter((item) => {
        const matchCategory = activeCategory === "all" || item.category === activeCategory;

        const haystack = normalize([
          item.title,
          item.summary,
          item.level,
          item.category,
          ...(item.tags || [])
        ].join(" "));

        const matchSearch = !q || haystack.includes(q);

        return matchCategory && matchSearch;
      });
    }

    function ensureActiveItem(items) {
      if (!items.length) {
        activeItemId = "";
        return null;
      }

      const found = items.find((item) => item.id === activeItemId);
      if (found) return found;

      activeItemId = items[0].id;
      return items[0];
    }

    function copyText(text) {
      const value = String(text || "");

      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(value)
          .then(() => toast && toast("📋 Код скопійовано"))
          .catch(() => fallbackCopy(value));
        return;
      }

      fallbackCopy(value);
    }

    function fallbackCopy(value) {
      const ta = document.createElement("textarea");
      ta.value = value;
      ta.style.position = "fixed";
      ta.style.left = "-9999px";
      document.body.appendChild(ta);
      ta.select();

      try {
        document.execCommand("copy");
        toast && toast("📋 Код скопійовано");
      } catch {
        toast && toast("Не вдалося скопіювати");
      }

      ta.remove();
    }

    function renderCategoryButtons() {
      return categories.map((cat) => `
        <button
          type="button"
          class="ref-chip ${cat.id === activeCategory ? "active" : ""}"
          data-ref-category="${safe(cat.id)}"
        >
          <i class="${safe(cat.icon)}"></i>
          <span>${safe(cat.label)}</span>
        </button>
      `).join("");
    }

    function renderList(items) {
      if (!items.length) {
        return `
          <div class="ref-empty">
            <i class="ri-search-eye-line"></i>
            <strong>Нічого не знайдено</strong>
            <span>Спробуй інше слово: print, input, while, змінна.</span>
          </div>
        `;
      }

      return items.map((item) => `
        <button
          type="button"
          class="ref-topic ${item.id === activeItemId ? "active" : ""}"
          data-ref-open="${safe(item.id)}"
        >
          <span class="ref-topic__title">${safe(item.title)}</span>
          <span class="ref-topic__meta">
            <span>${safe(item.level || "Junior")}</span>
            <span>•</span>
            <span>${safe((item.tags || []).slice(0, 2).join(", "))}</span>
          </span>
        </button>
      `).join("");
    }

    function renderTags(item) {
      return (item.tags || []).map((tag) => `
        <span class="ref-tag">#${safe(tag)}</span>
      `).join("");
    }

    function renderDetail(item) {
      if (!item) {
        return `
          <section class="ref-detail ref-detail--empty">
            <i class="ri-book-open-line"></i>
            <h2>Обери тему</h2>
            <p>Зліва буде список підказок, а тут — приклад і типова помилка.</p>
          </section>
        `;
      }

      return `
        <section class="ref-detail">
          <div class="ref-detail__head">
            <div>
              <div class="ref-level">${safe(item.level || "Junior")}</div>
              <h2>${safe(item.title)}</h2>
              <p>${safe(item.summary)}</p>
            </div>
            <button type="button" class="ref-copy-main" data-ref-copy="${safe(item.id)}">
              <i class="ri-file-copy-line"></i>
              Скопіювати код
            </button>
          </div>

          <div class="ref-tags">
            ${renderTags(item)}
          </div>

          <div class="ref-block">
            <div class="ref-block__label">
              <i class="ri-code-s-slash-line"></i>
              Приклад коду
            </div>
            <pre class="ref-code"><code>${safe(item.code)}</code></pre>
          </div>

          ${item.output ? `
            <div class="ref-block ref-block--output">
              <div class="ref-block__label">
                <i class="ri-terminal-line"></i>
                Результат
              </div>
              <pre class="ref-output"><code>${safe(item.output)}</code></pre>
            </div>
          ` : ""}

          ${item.mistake ? `
            <div class="ref-warning">
              <div class="ref-warning__title">
                <i class="ri-error-warning-line"></i>
                Типова помилка
              </div>
              <pre><code>${safe(item.mistake)}</code></pre>
            </div>
          ` : ""}

          ${item.note ? `
            <div class="ref-note">
              <i class="ri-lightbulb-flash-line"></i>
              <span>${safe(item.note)}</span>
            </div>
          ` : ""}
        </section>
      `;
    }

    function renderReference() {
      if (!viewReference) return;

      setActiveView(viewReference);

      if (typeof renderSidebarHome === "function") {
        renderSidebarHome();
      }

      const breadcrumbs = $("breadcrumbs");
      if (breadcrumbs) {
        breadcrumbs.innerHTML = `<span style="color: var(--text-dim);"><i class="ri-book-open-line"></i> Довідник Python</span>`;
      }

      const root = $("referenceApp");
      if (!root) return;

      const items = getFilteredItems();
      const activeItem = ensureActiveItem(items);

      root.innerHTML = `
        <section class="ref-shell">
          <div class="ref-hero">
            <div class="ref-hero__icon">
              <i class="ri-book-open-line"></i>
            </div>
            <div>
              <h1>Довідник Python</h1>
              <p>Короткі підказки, приклади коду та типові помилки для учнів.</p>
            </div>
          </div>

          <div class="ref-toolbar">
            <label class="ref-search">
              <i class="ri-search-line"></i>
              <input
                id="referenceSearch"
                type="text"
                value="${safe(searchText)}"
                placeholder="Знайти: print, input, while, змінна..."
                autocomplete="off"
              >
            </label>

            <div class="ref-chips">
              ${renderCategoryButtons()}
            </div>
          </div>

          <div class="ref-layout">
            <aside class="ref-list">
              <div class="ref-list__head">
                <span>Теми</span>
                <b>${items.length}</b>
              </div>
              ${renderList(items)}
            </aside>

            <div class="ref-main">
              ${renderDetail(activeItem)}
            </div>
          </div>
        </section>
      `;

      bindEvents();
    }

    function bindEvents() {
      const root = $("referenceApp");
      if (!root) return;

      const search = $("referenceSearch");
      if (search) {
        search.focus();
        const end = search.value.length;
        search.setSelectionRange(end, end);

        search.oninput = () => {
          searchText = search.value || "";
          activeItemId = "";
          renderReference();
        };
      }

      root.querySelectorAll("[data-ref-category]").forEach((btn) => {
        btn.addEventListener("click", () => {
          activeCategory = btn.getAttribute("data-ref-category") || "all";
          activeItemId = "";
          renderReference();
        });
      });

      root.querySelectorAll("[data-ref-open]").forEach((btn) => {
        btn.addEventListener("click", () => {
          activeItemId = btn.getAttribute("data-ref-open") || "";
          renderReference();
        });
      });

      root.querySelectorAll("[data-ref-copy]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const id = btn.getAttribute("data-ref-copy") || "";
          const item = getData().find((x) => x.id === id);
          if (item) copyText(item.code || "");
        });
      });
    }

    return {
      renderReference
    };
  }

  return { create };
})();
