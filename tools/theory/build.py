"""Збирає теорію: виконує кожен приклад з content.js справжнім Python
і записує готовий файл js/app/reference-data.js.

Запуск із кореня проєкту:  python3 tools/theory/build.py
"""
import io, json, os, random, subprocess, sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
SRC = json.loads(subprocess.check_output(
    ["node", "-e", f"process.stdout.write(JSON.stringify(require({json.dumps(HERE + '/content.js')})))"]))
problems = []


def show(v):
    return json.dumps(v, ensure_ascii=False) if isinstance(v, str) else repr(v)


def execute(code, inputs=(), seed=None, trace=False):
    """→ (вивід, назва помилки, кроки). Введене людиною позначено ⟦так⟧."""
    out, steps, state = [], [], {"line": None}
    queue = list(inputs)
    random.seed(seed)

    def fprint(*a, sep=" ", end="\n"):
        out.append(sep.join(str(x) for x in a) + end)

    def snap(line, env, wait=False):
        vs = {k: show(v) for k, v in env.items() if not k.startswith("__") and k not in ("print", "input", "random")}
        steps.append([line, vs, "".join(out)] + ([1] if wait else []))

    env = {"__name__": "__main__", "print": fprint}

    def finput(prompt=""):
        out.append(str(prompt))
        if trace:
            snap(state["line"], env, True)
        if not queue:
            raise RuntimeError("у прикладі забракло input")
        v = queue.pop(0)
        out.append(f"⟦{v}⟧\n")
        return v

    env["input"] = finput

    def tracer(frame, event, arg):
        if frame.f_code.co_filename != "<ex>":
            return None
        if event == "line":
            if state["line"] is not None:
                snap(state["line"], env)
            state["line"] = frame.f_lineno
            seen.append(frame.f_lineno)
        elif event == "return" and state["line"] is not None:
            snap(state["line"], env)
            state["line"] = None
        return tracer

    seen, err = [], None
    try:
        obj = compile(code, "<ex>", "exec")
        sys.settrace(tracer)
        try:
            exec(obj, env)
        finally:
            sys.settrace(None)
    except Exception as e:
        err = type(e).__name__
    if queue and not err:
        problems.append(f"зайвий input: {code!r}")
    return "".join(out).rstrip("\n"), err, (steps if trace else sorted(set(seen)))


def fill(where, b):
    if not isinstance(b, dict):
        return
    if "run" in b:
        r = b["run"]
        r["out"], err, _ = execute(r["code"], r.get("input", []), r.pop("seed", None))
        if "import random" in r["code"]:
            r["sample"] = True
        if err:
            problems.append(f"{where}: приклад падає з {err}")
    if "trace" in b:
        t = b["trace"]
        _, err, steps = execute(t["code"], t.get("input", []), trace=True)
        say = t.pop("say")
        if err or len(say) != len(steps):
            problems.append(f"{where}: кроків {len(steps)}, фраз {len(say)}, помилка {err}\n    " +
                            "\n    ".join(f"{i}: {s[0]} {s[1]}" for i, s in enumerate(steps)))
        t["steps"] = [[s[0], s[1], s[2], (say + [""] * 99)[i]] + s[3:] for i, s in enumerate(steps)]
        t.pop("input", None)
    if "flow" in b:
        f = b["flow"]
        f.setdefault("step", 1)
        f["runs"] = {}
        for v in range(f["from"], f["to"] + 1, f["step"]):
            o, err, lines = execute(f["code"].replace("{v}", str(v)))
            if err:
                problems.append(f"{where}: flow {err}")
            f["runs"][str(v)] = [lines, o]
    if "pick" in b:
        b["pick"]["opts"] = [[n, c, execute(c)[0]] for n, c in b["pick"]["opts"]]
    for v in b.get("vs", []):
        if v.pop("norun", False):
            continue
        o, err, _ = execute(v["code"], v.get("input", []), v.pop("seed", None))
        v["out"] = o
        if err:
            v["err"] = err
        if (v.get("ok") is False) != bool(err) and v.get("note") is None:
            problems.append(f"{where}: «{v['t']}» ok={v.get('ok')} але помилка={err}")
        v.pop("input", None)


for t in SRC["topics"]:
    for c in t["cards"]:
        w = f"{t['id']}/{c['id']}"
        for b in c.get("left", []) + c.get("right", []):
            fill(w, b)
        for q in c.get("quiz", []):
            if q.get("code") and not q.pop("norun", False):
                o, err, _ = execute(q["code"], q.pop("input", []))
                print(f"  {w}: {q['q']} → {(err or o)!r}  | відповідь: {q['a'][q['ok']]!r}")
for e in SRC["errors"]:
    norun = e.pop("norun", False)
    if not norun:
        got = execute(e["bad"])[1]
        if got != e["id"]:
            problems.append(f"помилка {e['id']}: насправді {got}")
    if execute(e["good"])[1]:
        problems.append(f"помилка {e['id']}: виправлений код теж падає")

ids = {f"{t['id']}/{c['id']}" for t in SRC["topics"] for c in t["cards"]}
for w in SRC["words"]:
    if len(w) > 3 and w[3] not in ids:
        problems.append(f"словничок: немає сторінки {w[3]}")

J = lambda x: json.dumps(x, ensure_ascii=False, separators=(",", ":"))
topics = ",\n".join(
    "{" + ",".join(f"{J(k)}:{J(v)}" for k, v in t.items() if k not in ("cards", "sheet"))
    + ',\n"cards":[\n' + ",\n".join(J(c) for c in t["cards"]) + '\n],\n"sheet":' + J(t["sheet"]) + "}"
    for t in SRC["topics"])
body = ('{"topics":[\n' + topics + '\n],\n"errors":[\n' + ",\n".join(map(J, SRC["errors"]))
        + '\n],\n"words":[\n' + ",\n".join(map(J, SRC["words"])) + "\n]}")
json.loads(body)
with open(os.path.join(ROOT, "js/app/reference-data.js"), "w", encoding="utf-8") as fh:
    fh.write("/* Згенеровано: tools/theory/build.py. Зміст редагується в tools/theory/content.js */\n"
             "window.App = window.App || {};\nwindow.App.theoryData = " + body + ";\n")
print("Сторінок:", len(ids), "| розмір:", len(body) // 1024, "КБ")
print("\n".join(["ПРОБЛЕМИ:"] + problems) if problems else "Усе гаразд.")
sys.exit(bool(problems))
