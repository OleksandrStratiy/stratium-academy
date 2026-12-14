// Конвертер старих модулів (difficulty) у нові (кола + стабільні id)
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const SRC = "/mnt/user-data/uploads";
const OUT = "/mnt/user-data/outputs/modules";

// модуль -> { short, unit, order }
const META = {
  m_print:     { short: "print",  unit: "Вивід і ввід",   order: 10 },
  m_input:     { short: "input",  unit: "Вивід і ввід",   order: 20 },
  m_variables: { short: "vars",   unit: "Змінні та типи", order: 30 },
  m_types:     { short: "types",  unit: "Змінні та типи", order: 40 },
  m_if_else:   { short: "ifelse", unit: "Розгалуження",   order: 50 },
  m_while:     { short: "while",  unit: "Цикли",          order: 60 },
  m_for:       { short: "forloop",unit: "Цикли",          order: 70 }
};

const CIRCLE_BY_DIFF = { Junior: 1, Middle: 2, Senior: 3 };
const CORE_COUNT = 5;

// ---------- завантаження старого модуля ----------
function loadModule(file) {
  const code = fs.readFileSync(path.join(SRC, file), "utf8").replace(/\r/g, "");
  let captured = null;

  const sandbox = {
    window: { addModule: (_c, m) => { captured = m; } },
    console
  };
  sandbox.addModule = sandbox.window.addModule;

  vm.createContext(sandbox);
  vm.runInContext(code, sandbox);

  return captured;
}

// ---------- генерація JSON ----------
fs.mkdirSync(OUT, { recursive: true });

const CIRCLE_SUFFIX = { 1: "", 2: " · рівень 2", 3: " · рівень 3" };
const report = [];
const manifest = { course: "python_basics", modules: [] };

const TASK_FIELDS = ["id", "core", "title", "xp", "kind", "theory", "desc", "hint", "expected", "solution", "tests"];

Object.keys(META).forEach(name => {
  const file = `${name}.js`;
  if (!fs.existsSync(path.join(SRC, file))) return;

  const old = loadModule(file);
  if (!old) { report.push(`${file}: не вдалося прочитати`); return; }

  const meta = META[name];
  const buckets = { 1: [], 2: [], 3: [] };

  (old.tasks || []).forEach(t => {
    const circle = CIRCLE_BY_DIFF[t.difficulty] || 1;
    buckets[circle].push(t);
  });

  [1, 2, 3].forEach(circle => {
    const tasks = buckets[circle];
    if (!tasks.length) return;

    const prepared = tasks.map((t, i) => {
      const out = {};
      out.id = `${meta.short}_${circle}_${String(i + 1).padStart(2, "0")}`;
      if (i < CORE_COUNT) out.core = true;

      TASK_FIELDS.forEach(f => {
        if (f === "id" || f === "core") return;
        if (t[f] !== undefined && t[f] !== "") out[f] = t[f];
      });

      if (!out.kind) out.kind = "practice";
      if (!out.xp) out.xp = 30;
      return out;
    });

    const mod = {
      id: `c${circle}_${meta.short}`,
      circle,
      order: meta.order,
      unit: meta.unit,
      title: old.title + (CIRCLE_SUFFIX[circle] || ""),
      icon: old.icon || "ri-folder-line",
      color: old.color || "#0ea5e9",
      desc: old.desc || "",
      tasks: prepared
    };

    const outName = `${mod.id}.json`;
    fs.writeFileSync(path.join(OUT, outName), JSON.stringify(mod, null, 2), "utf8");

    manifest.modules.push({ id: mod.id, circle, order: meta.order, file: outName, tasks: prepared.length });
    report.push(`${outName.padEnd(18)} ${String(tasks.length).padStart(3)} задач · ядро ${Math.min(CORE_COUNT, tasks.length)}`);
  });
});

manifest.modules.sort((a, b) => a.circle - b.circle || a.order - b.order);
fs.writeFileSync(path.join(OUT, "manifest.json"), JSON.stringify(manifest, null, 2), "utf8");

console.log(report.join("\n"));
console.log(`\nМодулів: ${manifest.modules.length}, задач: ${manifest.modules.reduce((s,m)=>s+m.tasks,0)}`);
