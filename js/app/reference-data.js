window.App = window.App || {};

window.App.pythonReferenceData = [
  {
    id: "print-basic",
    category: "print",
    title: "print() — вивід на екран",
    level: "Junior",
    tags: ["print", "вивід", "текст"],
    summary: "Команда print() показує текст або значення в терміналі.",
    code: `print("Привіт, Python!")`,
    output: `Привіт, Python!`,
    mistake: `print(Привіт)  # ❌ текст без лапок`,
    note: "Текст у Python потрібно брати в лапки: одинарні або подвійні."
  },
  {
    id: "print-sep",
    category: "print",
    title: "sep — розділювач між значеннями",
    level: "Junior",
    tags: ["print", "sep", "розділювач"],
    summary: "Параметр sep змінює те, що Python ставить між кількома значеннями у print().",
    code: `print(1, 2, 3, 4, sep="|")`,
    output: `1|2|3|4`,
    mistake: `print(1, 2, 3, 4, sep=|)  # ❌ розділювач без лапок`,
    note: "sep зручно використовувати для таблиць, меню, дат і коротких форматованих рядків."
  },
  {
    id: "print-end",
    category: "print",
    title: "end — що буде в кінці print()",
    level: "Junior",
    tags: ["print", "end", "рядок"],
    summary: "За замовчуванням print() переходить на новий рядок. end дозволяє це змінити.",
    code: `print("Python", end=" ")
print("Academy")`,
    output: `Python Academy`,
    mistake: `print("Python", end= )
# ❌ пробіл треба взяти в лапки`,
    note: "end=' ' часто використовують, щоб кілька print() вивели текст в один рядок."
  },
  {
    id: "escape-n-t",
    category: "print",
    title: "\\n та \\t — новий рядок і табуляція",
    level: "Junior",
    tags: ["print", "\\n", "\\t", "таблиця"],
    summary: "\\n переносить текст на новий рядок, а \\t додає відступ.",
    code: `print("Ім'я\\tXP")
print("Анна\\t120")
print("Олег\\t95")`,
    output: `Ім'я	XP
Анна	120
Олег	95`,
    mistake: `print("Ім'я\tXP")
# ⚠️ якщо завдання просить саме \\t у коді, не замінюй його звичайними пробілами`,
    note: "Це корисно для міні-таблиць у терміналі."
  },
  {
    id: "quotes",
    category: "strings",
    title: "Лапки в тексті",
    level: "Junior",
    tags: ["рядки", "лапки", "текст"],
    summary: "Рядок можна записати в одинарних або подвійних лапках.",
    code: `print("I'm learning Python")
print('Вона сказала: "Привіт!"')`,
    output: `I'm learning Python
Вона сказала: "Привіт!"`,
    mistake: `print("Вона сказала: "Привіт!"")  # ❌ лапки конфліктують`,
    note: "Якщо всередині тексту є подвійні лапки, зовні зручно використати одинарні."
  },
  {
    id: "variables-basic",
    category: "variables",
    title: "Змінні",
    level: "Junior",
    tags: ["змінні", "name", "score"],
    summary: "Змінна зберігає значення, щоб його можна було використати пізніше.",
    code: `name = "Марко"
score = 100

print(name)
print(score)`,
    output: `Марко
100`,
    mistake: `print(nam)  # ❌ змінна називається name, а не nam`,
    note: "Назва змінної має бути написана всюди однаково."
  },
  {
    id: "variables-update",
    category: "variables",
    title: "Зміна значення змінної",
    level: "Junior",
    tags: ["змінні", "+=", "накопичення"],
    summary: "Змінну можна оновлювати: збільшувати, зменшувати або замінювати значення.",
    code: `score = 0
score = score + 10
score += 5

print(score)`,
    output: `15`,
    mistake: `score + 10
# ❌ це не змінює score, якщо не записати результат назад`,
    note: "score += 5 — це короткий запис для score = score + 5."
  },
  {
    id: "input-basic",
    category: "input",
    title: "input() — введення з клавіатури",
    level: "Junior",
    tags: ["input", "ввід", "рядок"],
    summary: "input() чекає, поки користувач введе текст.",
    code: `name = input("Як тебе звати? ")
print("Привіт,", name)`,
    output: `Як тебе звати? Марія
Привіт, Марія`,
    mistake: `name = input(Як тебе звати?)  # ❌ prompt має бути в лапках`,
    note: "input() завжди повертає текст, навіть якщо користувач ввів число."
  },
  {
    id: "input-int",
    category: "input",
    title: "int(input()) — введення числа",
    level: "Junior",
    tags: ["input", "int", "числа"],
    summary: "Щоб працювати з введеним числом як з числом, використай int().",
    code: `age = int(input("Скільки тобі років? "))
print(age + 1)`,
    output: `Скільки тобі років? 12
13`,
    mistake: `age = input("Вік: ")
print(age + 1)  # ❌ age є текстом, а не числом`,
    note: "Для цілих чисел використовуй int(), для дробових — float()."
  },
  {
    id: "if-basic",
    category: "if",
    title: "if — умова",
    level: "Junior",
    tags: ["if", "умова", "порівняння"],
    summary: "if виконує код тільки тоді, коли умова правдива.",
    code: `score = 80

if score >= 60:
    print("Зараховано")`,
    output: `Зараховано`,
    mistake: `if score >= 60
    print("Зараховано")
# ❌ після умови потрібна двокрапка`,
    note: "Після if обов'язково став двокрапку, а наступний рядок пиши з відступом."
  },
  {
    id: "if-else",
    category: "if",
    title: "if / else",
    level: "Junior",
    tags: ["if", "else", "умова"],
    summary: "else виконується тоді, коли умова в if не спрацювала.",
    code: `fuel = 20

if fuel > 0:
    print("Можна летіти")
else:
    print("Потрібна заправка")`,
    output: `Можна летіти`,
    mistake: `else fuel == 0:
    print("Потрібна заправка")
# ❌ else не має умови`,
    note: "Якщо потрібна ще одна умова, використовуй elif."
  },
  {
    id: "while-basic",
    category: "while",
    title: "while — цикл з умовою",
    level: "Junior",
    tags: ["while", "цикл", "повторення"],
    summary: "while повторює блок коду, поки умова правдива.",
    code: `count = 1

while count <= 3:
    print("Крок", count)
    count += 1`,
    output: `Крок 1
Крок 2
Крок 3`,
    mistake: `while count <= 3:
    print("Крок", count)
# ❌ count не змінюється, цикл може стати нескінченним`,
    note: "У циклі має бути дія, яка поступово змінює умову."
  },
  {
    id: "while-accumulator",
    category: "while",
    title: "Накопичувач у циклі",
    level: "Junior",
    tags: ["while", "акумулятор", "сума", "+="],
    summary: "Накопичувач збирає суму або інший результат під час повторень.",
    code: `fuel = 0
steps = 0

while fuel < 100:
    fuel += 25
    steps += 1

print("Повний бак! Кроків:", steps)`,
    output: `Повний бак! Кроків: 4`,
    mistake: `fuel = 0
while fuel < 100:
    steps += 1
# ❌ fuel не збільшується`,
    note: "Окремо змінюй і накопичувач, і лічильник, якщо вони потрібні."
  },
  {
    id: "for-range",
    category: "loops",
    title: "for і range()",
    level: "Middle",
    tags: ["for", "range", "цикл"],
    summary: "for з range() зручно використовувати, коли кількість повторень відома наперед.",
    code: `for i in range(1, 4):
    print("Раунд", i)`,
    output: `Раунд 1
Раунд 2
Раунд 3`,
    mistake: `for i range(1, 4):
    print(i)
# ❌ пропущено in`,
    note: "range(1, 4) дає числа 1, 2, 3. Останнє число не входить."
  },
  {
    id: "lists-basic",
    category: "lists",
    title: "Списки",
    level: "Middle",
    tags: ["list", "список", "append"],
    summary: "Список зберігає кілька значень в одному місці.",
    code: `items = ["меч", "щит"]
items.append("зілля")

print(items[0])
print(items)`,
    output: `меч
['меч', 'щит', 'зілля']`,
    mistake: `print(items[2])
# ⚠️ індекси починаються з 0, тому перевір довжину списку`,
    note: "Перший елемент має індекс 0, другий — 1."
  },
  {
    id: "errors-syntax",
    category: "errors",
    title: "SyntaxError",
    level: "Junior",
    tags: ["помилка", "SyntaxError", "синтаксис"],
    summary: "SyntaxError означає, що Python не зміг прочитати код.",
    code: `if 5 > 3:
    print("Так")`,
    output: `Так`,
    mistake: `if 5 > 3
    print("Так")
# ❌ пропущено двокрапку`,
    note: "Перевір лапки, дужки, двокрапки та коми."
  },
  {
    id: "errors-name",
    category: "errors",
    title: "NameError",
    level: "Junior",
    tags: ["помилка", "NameError", "змінна"],
    summary: "NameError часто означає, що змінна або команда написана неправильно.",
    code: `score = 10
print(score)`,
    output: `10`,
    mistake: `score = 10
print(scroe)  # ❌ помилка в назві`,
    note: "Python вважає score і scroe різними назвами."
  },
  {
    id: "indentation",
    category: "errors",
    title: "Відступи в Python",
    level: "Junior",
    tags: ["відступ", "IndentationError", "if", "while"],
    summary: "Відступ показує, який код належить до if, while, for або іншого блоку.",
    code: `x = 5

if x > 0:
    print("Додатне число")`,
    output: `Додатне число`,
    mistake: `if x > 0:
print("Додатне число")
# ❌ немає відступу після if`,
    note: "У твоєму порталі краще використовувати 4 пробіли для одного рівня відступу."
  }
];
