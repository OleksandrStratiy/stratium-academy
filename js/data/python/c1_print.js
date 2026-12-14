// js/data/python/circle1/c1_print.js
//
// ЗРАЗОК МОДУЛЯ В НОВОМУ ФОРМАТІ.
//
// Це приклад структури, а не готовий контент — тексти задач ми
// доопрацюємо окремо. Дивись на поля, а не на формулювання.
//
// ГОЛОВНІ ПРАВИЛА:
//   • id модуля починається з номера кола: c1_, c2_, c3_
//   • у кожної задачі є свій id — латиницею, стабільний назавжди
//   • core: true стоїть у 4–6 задач (ядро модуля)
//   • order з кроком 10 — щоб можна було вставити модуль між іншими

(function () {
  "use strict";

  const moduleObj = {
    id: "c1_print",
    circle: 1,                    // 🟢 Основи
    order: 10,                    // перший модуль кола
    unit: "Вивід і ввід",         // розділ для групування карток

    title: "Команда print()",
    icon: "ri-terminal-box-line",
    color: "#0ea5e9",
    desc: "Перша команда Python: як показати текст і числа на екрані.",

    tasks: [

      // =====================================================
      // ЯДРО — без цих задач тема не вважається пройденою
      // =====================================================

      {
        id: "print_hello",
        core: true,
        title: "Привіт, світ!",
        xp: 30,
        kind: "practice",

        theory: `
          <h2>Що таке print()?</h2>
          <p><b>print()</b> — команда, яка показує текст на екрані.
          Усе, що написано в дужках, Python надрукує.</p>

          <p>Текст обовʼязково береться в лапки — одинарні або подвійні.</p>

          <div class="code-box">print("Привіт, світ!")</div>
          <p><b>Результат:</b></p>
          <div class="output-box">Привіт, світ!</div>
        `,

        desc: `Виведи на екран текст: <b>Привіт, світ!</b>`,
        expected: `Привіт, світ!`,
        hint: `Не забудь лапки навколо тексту.`,
        solution: `print("Привіт, світ!")`,

        tests: [
          {
            type: "stdoutEquals",
            name: "Правильний текст",
            value: "Привіт, світ!"
          },
          {
            type: "codeIncludes",
            name: "Використано print()",
            value: "print("
          }
        ]
      },

      {
        id: "print_multiline",
        core: true,
        title: "Кілька рядків",
        xp: 30,
        kind: "practice",

        theory: `
          <h2>Кілька команд підряд</h2>
          <p>Кожен print() друкує з нового рядка. Команди виконуються
          зверху вниз, одна за одною.</p>

          <div class="code-box">print("Перший")
print("Другий")</div>
        `,

        desc: `Виведи три рядки: <b>Python</b>, <b>це</b>, <b>просто</b>`,
        expected: `Python\nце\nпросто`,
        hint: `Потрібно три окремі команди print().`,
        solution: `print("Python")
print("це")
print("просто")`,

        tests: [
          {
            type: "stdoutEquals",
            name: "Три рядки в правильному порядку",
            value: "Python\nце\nпросто"
          },
          {
            type: "codeCountIncludes",
            name: "Використано print() тричі",
            value: "print(",
            min: 3
          }
        ]
      },

      {
        id: "print_numbers",
        core: true,
        title: "Числа без лапок",
        xp: 35,
        kind: "practice",

        theory: `
          <h2>Числа — не текст</h2>
          <p>Числа пишуться <b>без лапок</b>. Якщо взяти число в лапки,
          Python вважатиме його текстом.</p>

          <div class="code-box">print(2026)</div>

          <p>З числами можна рахувати прямо в print():</p>
          <div class="code-box">print(10 + 5)</div>
          <div class="output-box">15</div>
        `,

        desc: `Виведи результат виразу <b>144 + 56</b>. Порахувати має Python, а не ти.`,
        expected: `200`,
        hint: `Напиши сам вираз у дужках, не готову відповідь.`,
        solution: `print(144 + 56)`,

        tests: [
          {
            type: "stdoutEquals",
            name: "Правильна сума",
            value: "200"
          },
          {
            type: "codeRegex",
            name: "Рахує Python, а не учень",
            pattern: "144\\s*\\+\\s*56"
          },
          {
            type: "codeNotIncludes",
            name: "Немає готової відповіді в коді",
            value: "print(200)"
          }
        ]
      },

      {
        id: "print_sep",
        core: true,
        title: "Розділювач sep",
        xp: 40,
        kind: "practice",

        theory: `
          <h2>Кілька значень в одному print()</h2>
          <p>У print() можна передати кілька значень через кому —
          між ними автоматично стане пробіл.</p>

          <div class="code-box">print("Оцінка", 12)</div>
          <div class="output-box">Оцінка 12</div>

          <p>Параметр <b>sep</b> змінює те, що стоїть між значеннями:</p>
          <div class="code-box">print(1, 2, 3, sep="-")</div>
          <div class="output-box">1-2-3</div>
        `,

        desc: `Виведи числа <b>2026</b>, <b>9</b>, <b>1</b> через крапку: <code>2026.9.1</code>`,
        expected: `2026.9.1`,
        hint: `sep="." — не забудь лапки навколо крапки.`,
        solution: `print(2026, 9, 1, sep=".")`,

        tests: [
          {
            type: "stdoutEquals",
            name: "Правильний вивід",
            value: "2026.9.1"
          },
          {
            type: "codeIncludes",
            name: "Використано sep",
            value: "sep="
          }
        ]
      },

      {
        id: "print_newline",
        core: true,
        title: "Символ \\n",
        xp: 40,
        kind: "practice",

        theory: `
          <h2>Перенесення рядка всередині тексту</h2>
          <p><b>\\n</b> усередині лапок переносить текст на новий рядок.
          Один print() може надрукувати кілька рядків.</p>

          <div class="code-box">print("Рядок один\\nРядок два")</div>
          <div class="output-box">Рядок один
Рядок два</div>
        `,

        desc: `Одним print() виведи два рядки: <b>Меню:</b> і <b>1. Почати</b>`,
        expected: `Меню:\n1. Почати`,
        hint: `Використай \\n усередині лапок.`,
        solution: `print("Меню:\\n1. Почати")`,

        tests: [
          {
            type: "stdoutEquals",
            name: "Два рядки",
            value: "Меню:\n1. Почати"
          },
          {
            type: "codeCountIncludes",
            name: "Рівно один print()",
            value: "print(",
            min: 1,
            max: 1
          }
        ]
      },

      // =====================================================
      // ПРАКТИКА — не впливає на відкриття наступного модуля
      // =====================================================

      {
        id: "print_end",
        title: "Параметр end",
        xp: 45,
        kind: "practice",

        theory: `
          <h2>Що буде в кінці print()</h2>
          <p>За замовчуванням print() переходить на новий рядок.
          Параметр <b>end</b> це змінює.</p>

          <div class="code-box">print("Python", end=" ")
print("Academy")</div>
          <div class="output-box">Python Academy</div>
        `,

        desc: `Двома командами print() виведи в один рядок: <b>Готово!</b>`,
        expected: `Готово!`,
        hint: `Перший print() має закінчуватись порожнім рядком: end="".`,
        solution: `print("Готово", end="")
print("!")`,

        tests: [
          {
            type: "stdoutEquals",
            name: "Один рядок",
            value: "Готово!"
          },
          {
            type: "codeIncludes",
            name: "Використано end",
            value: "end="
          },
          {
            type: "codeCountIncludes",
            name: "Два print()",
            value: "print(",
            min: 2
          }
        ]
      },

      {
        id: "print_table",
        title: "Табуляція \\t",
        xp: 50,
        kind: "practice",

        theory: `
          <h2>Рівні стовпчики</h2>
          <p><b>\\t</b> ставить табуляцію — так зручно робити
          прості таблиці в терміналі.</p>

          <div class="code-box">print("Імʼя\\tБали")</div>
        `,

        desc: `Зроби таблицю з двох рядків:<br>
               <code>Імʼя[tab]Бали</code><br>
               <code>Анна[tab]120</code>`,
        expected: `Імʼя\tБали\nАнна\t120`,
        hint: `Між словами постав \\t, а не пробіли.`,
        solution: `print("Імʼя\\tБали")
print("Анна\\t120")`,

        tests: [
          {
            type: "stdoutEquals",
            name: "Правильна таблиця",
            value: "Імʼя\tБали\nАнна\t120",
            normalize: "soft"
          },
          {
            type: "codeIncludes",
            name: "Використано табуляцію",
            value: "\\t",
            checkRaw: true
          }
        ]
      },

      {
        id: "print_quotes_inside",
        title: "Лапки в тексті",
        xp: 50,
        kind: "practice",

        theory: `
          <h2>Коли всередині тексту є лапки</h2>
          <p>Якщо в тексті потрібні подвійні лапки — візьми весь рядок
          в одинарні, і навпаки.</p>

          <div class="code-box">print('Вона сказала: "Привіт!"')</div>
        `,

        desc: `Виведи рядок: <code>Вона сказала: "Готово!"</code>`,
        expected: `Вона сказала: "Готово!"`,
        hint: `Зовні — одинарні лапки, всередині — подвійні.`,
        solution: `print('Вона сказала: "Готово!"')`,

        tests: [
          {
            type: "stdoutEquals",
            name: "Лапки на місці",
            value: 'Вона сказала: "Готово!"',
            normalize: "strict"
          }
        ]
      }

    ]
  };

  window.addModule("python_basics", moduleObj);

})();
