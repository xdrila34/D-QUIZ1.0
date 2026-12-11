import type { CodingCourseRecord, CourseLanguage, CourseLessonRecord, LessonTestCase } from './types';

function makeSeedLesson(
  courseId: string,
  language: CourseLanguage,
  id: string,
  order: number,
  title: string,
  explanation: string,
  exampleCode: string,
  task: string,
  starterCode: string,
  functionName: string,
  tests: LessonTestCase[],
  hint: string,
  solution: string
): CourseLessonRecord {
  return {
    id,
    courseId,
    order,
    title,
    explanation,
    exampleCode,
    task,
    starterCode,
    functionName,
    tests,
    testsJson: JSON.stringify(tests),
    hint,
    solution,
    language,
    coursePublished: true,
  };
}

export const SEED_PYTHON_COURSE_ID = 'python-basics';
export const SEED_JS_COURSE_ID = 'javascript-essentials';

export const SEED_PYTHON_BASICS_COURSE: CodingCourseRecord = {
  id: SEED_PYTHON_COURSE_ID,
  title: 'Python Basics',
  description:
    'Master Python fundamentals across 10 guided lessons—learn each worked example first, write your own implementation, and get instant test + AI code review.',
  language: 'python',
  emoji: '🐍',
  published: true,
  lessonCount: 10,
  createdByUid: 'seed',
  createdAtMs: 0,
  updatedAtMs: 0,
  isBuiltInSeed: true,
};

export const SEED_PYTHON_BASICS_LESSONS: CourseLessonRecord[] = [
  makeSeedLesson(
    SEED_PYTHON_COURSE_ID,
    'python',
    'lesson-1-print-and-strings',
    1,
    'Print & Greeting Strings',
    [
      'In Python, **`print()`** displays output to the console, while **`return`** sends a value back from a function so it can be reused or tested.',
      '',
      'You can combine text using **f-strings** like `f"Hello, {name}!"`. Notice the `f` right before the opening quote.',
    ].join('\n'),
    [
      'name = "Ada"',
      'greeting = f"Hello, {name}!"',
      'print(greeting)',
      'print("Welcome to Python Basics!")',
    ].join('\n'),
    'Write a function `greet(name)` that prints `"Greeting " + name` (or an f-string) and **returns** the string `"Hello, <name>!"` (for example, `greet("Ada")` returns `"Hello, Ada!"`).',
    ['def greet(name):', '    # Print a message and return "Hello, <name>!"', '    pass'].join('\n'),
    'greet',
    [
      { args: ['Ada'], expected: 'Hello, Ada!' },
      { args: ['Drilon'], expected: 'Hello, Drilon!' },
      { args: ['World'], expected: 'Hello, World!' },
    ],
    'Use an f-string: `return f"Hello, {name}!"` after calling `print(f"Greeting {name}")`.',
    ['def greet(name):', '    print(f"Greeting {name}")', '    return f"Hello, {name}!"'].join('\n')
  ),
  makeSeedLesson(
    SEED_PYTHON_COURSE_ID,
    'python',
    'lesson-2-variables-and-math',
    2,
    'Variables & Arithmetic',
    [
      'Variables store values in memory using `=`. Python supports standard arithmetic operators:',
      '',
      '- `+` addition, `-` subtraction',
      '- `*` multiplication, `/` division (always returns a float)',
      '- `**` exponentiation',
      '',
      'Assigning intermediate results to clearly named variables makes formulas easy to read and debug.',
    ].join('\n'),
    [
      'width = 6',
      'height = 4',
      'area = width * height',
      'perimeter = 2 * (width + height)',
      'print(f"Area: {area}, Perimeter: {perimeter}")',
    ].join('\n'),
    'Write a function `rectangle_area(width, height)` that calculates the product into a variable and returns the area of the rectangle.',
    ['def rectangle_area(width, height):', '    # Calculate and return the area', '    pass'].join(
      '\n'
    ),
    'rectangle_area',
    [
      { args: [5, 3], expected: 15 },
      { args: [10, 4], expected: 40 },
      { args: [2.5, 4], expected: 10 },
      { args: [0, 9], expected: 0 },
    ],
    'Multiply `width` by `height` using the `*` operator and return the result.',
    ['def rectangle_area(width, height):', '    area = width * height', '    return area'].join(
      '\n'
    )
  ),
  makeSeedLesson(
    SEED_PYTHON_COURSE_ID,
    'python',
    'lesson-3-functions',
    3,
    'Functions & Formulas',
    [
      'Functions let you package reusable logic with **`def`** and parameters. Every time you call the function with new arguments, Python executes the indented body and returns the result.',
      '',
      'Converting Celsius `c` to Fahrenheit uses the formula:',
      '',
      '`F = (c * 9 / 5) + 32`',
    ].join('\n'),
    [
      'def double(n):',
      '    return n * 2',
      '',
      'print("double(7) =", double(7))',
      'print("double(2.5) =", double(2.5))',
    ].join('\n'),
    'Write a function `celsius_to_fahrenheit(c)` that converts a temperature from Celsius to Fahrenheit and returns the numeric result.',
    [
      'def celsius_to_fahrenheit(c):',
      '    # Apply the formula (c * 9 / 5) + 32',
      '    pass',
    ].join('\n'),
    'celsius_to_fahrenheit',
    [
      { args: [0], expected: 32 },
      { args: [100], expected: 212 },
      { args: [-40], expected: -40 },
      { args: [37], expected: 98.6 },
    ],
    'Use `return (c * 9 / 5) + 32`. Parentheses keep the order of operations crystal clear.',
    ['def celsius_to_fahrenheit(c):', '    return (c * 9 / 5) + 32'].join('\n')
  ),
  makeSeedLesson(
    SEED_PYTHON_COURSE_ID,
    'python',
    'lesson-4-conditionals',
    4,
    'Conditionals (if / elif / else)',
    [
      'Conditional statements let your code make decisions based on boolean expressions (`>=`, `>`, `==`, `<`).',
      '',
      'Python checks `if` first, then each `elif` in order, and finally `else` if none of the earlier conditions matched.',
    ].join('\n'),
    [
      'temperature = 24',
      'if temperature >= 30:',
      '    print("Hot")',
      'elif temperature >= 18:',
      '    print("Pleasant")',
      'else:',
      '    print("Cold")',
    ].join('\n'),
    'Write a function `classify_score(score)` that returns `"Excellent"` for scores `>= 90`, `"Pass"` for scores `>= 60` and `< 90`, and `"Retry"` for scores `< 60`.',
    [
      'def classify_score(score):',
      '    # Return "Excellent", "Pass", or "Retry"',
      '    pass',
    ].join('\n'),
    'classify_score',
    [
      { args: [95], expected: 'Excellent' },
      { args: [90], expected: 'Excellent' },
      { args: [75], expected: 'Pass' },
      { args: [60], expected: 'Pass' },
      { args: [42], expected: 'Retry' },
    ],
    'Start with `if score >= 90:`, then `elif score >= 60:`, and finish with `else:`.',
    [
      'def classify_score(score):',
      '    if score >= 90:',
      '        return "Excellent"',
      '    elif score >= 60:',
      '        return "Pass"',
      '    else:',
      '        return "Retry"',
    ].join('\n')
  ),
  makeSeedLesson(
    SEED_PYTHON_COURSE_ID,
    'python',
    'lesson-5-loops',
    5,
    'Loops & Lists',
    [
      'A **`for`** loop visits each item in a list one at a time. Combining a loop with an **accumulator** variable (starting at `0`) lets you compute sums, counts, or filtered totals.',
      '',
      'Use the modulo operator `%` to test whether a number is even: `num % 2 == 0`.',
    ].join('\n'),
    [
      'numbers = [3, 6, 9, 12]',
      'total = 0',
      'for n in numbers:',
      '    total += n',
      'print("Total:", total)',
    ].join('\n'),
    'Write a function `sum_even(numbers)` that loops through a list of integers and returns the sum of all **even** numbers in the list.',
    [
      'def sum_even(numbers):',
      '    # Sum only the even numbers in the list',
      '    pass',
    ].join('\n'),
    'sum_even',
    [
      { args: [[1, 2, 3, 4, 5, 6]], expected: 12 },
      { args: [[10, 15, 20]], expected: 30 },
      { args: [[1, 3, 5]], expected: 0 },
      { args: [[]], expected: 0 },
    ],
    'Initialize `total = 0`, iterate `for n in numbers:`, and add `n` only when `n % 2 == 0`.',
    [
      'def sum_even(numbers):',
      '    total = 0',
      '    for n in numbers:',
      '        if n % 2 == 0:',
      '            total += n',
      '    return total',
    ].join('\n')
  ),
  makeSeedLesson(
    SEED_PYTHON_COURSE_ID,
    'python',
    'lesson-6-string-methods',
    6,
    'String Methods & Cleaning Text',
    [
      'Python strings come with built-in methods that return a new cleaned copy without modifying the original:',
      '',
      '- `.strip()` removes leading and trailing spaces',
      '- `.lower()` converts all letters to lowercase',
      '- `.replace(old, new)` replaces every occurrence of a substring',
      '',
      'You can chain methods together in order, like `text.strip().lower()`.',
    ].join('\n'),
    [
      'raw_title = "   Python 101 Course  "',
      'slug = raw_title.strip().lower().replace(" ", "-")',
      'print("Before:", repr(raw_title))',
      'print("After:", slug)',
    ].join('\n'),
    'Write a function `clean_username(raw)` that trims outer spaces, converts the string to lowercase, and replaces internal spaces with underscores `"_"`.',
    [
      'def clean_username(raw):',
      '    # Strip spaces, lowercase, and replace spaces with "_"',
      '    pass',
    ].join('\n'),
    'clean_username',
    [
      { args: ['  Ada Lovelace  '], expected: 'ada_lovelace' },
      { args: ['Drilon L'], expected: 'drilon_l' },
      { args: ['  QUIZZARD '], expected: 'quizzard' },
    ],
    'Chain `.strip().lower().replace(" ", "_")` on `raw` and return it.',
    ['def clean_username(raw):', '    return raw.strip().lower().replace(" ", "_")'].join('\n')
  ),
  makeSeedLesson(
    SEED_PYTHON_COURSE_ID,
    'python',
    'lesson-7-lists-indexing',
    7,
    'Lists, Indexing & Edge Cases',
    [
      'Lists are ordered collections indexed from `0`. Python also supports **negative indexing**: `items[-1]` accesses the last element.',
      '',
      'Always check if a list is empty (`if not items:` or `len(items) == 0`) before indexing so your function never raises an `IndexError`.',
    ].join('\n'),
    [
      'colors = ["purple", "indigo", "gold"]',
      'print("First:", colors[0])',
      'print("Last:", colors[-1])',
      'print("Count:", len(colors))',
    ].join('\n'),
    'Write a function `first_and_last(items)` that returns a 2-element list `[first, last]` containing the first and last items of `items`. If `items` is empty, return `[]`.',
    [
      'def first_and_last(items):',
      '    # Handle empty list, otherwise return [first, last]',
      '    pass',
    ].join('\n'),
    'first_and_last',
    [
      { args: [[10, 20, 30, 40]], expected: [10, 40] },
      { args: [['a', 'b']], expected: ['a', 'b'] },
      { args: [[7]], expected: [7, 7] },
      { args: [[]], expected: [] },
    ],
    'Check `if len(items) == 0: return []`, then `return [items[0], items[-1]]`.',
    [
      'def first_and_last(items):',
      '    if not items:',
      '        return []',
      '    return [items[0], items[-1]]',
    ].join('\n')
  ),
  makeSeedLesson(
    SEED_PYTHON_COURSE_ID,
    'python',
    'lesson-8-dictionaries',
    8,
    'Dictionaries & Counting Frequencies',
    [
      'A **dictionary** (`dict`) maps keys to values, such as `{"apple": 2, "banana": 1}`.',
      '',
      'A classic Python pattern is counting occurrences using `counts.get(key, 0) + 1`, which safely defaults to `0` the first time a key appears.',
    ].join('\n'),
    [
      'votes = ["yes", "no", "yes", "yes"]',
      'tally = {}',
      'for v in votes:',
      '    tally[v] = tally.get(v, 0) + 1',
      'print(tally)',
    ].join('\n'),
    'Write a function `count_words(words)` that takes a list of strings and returns a dictionary mapping each word to how many times it appears.',
    [
      'def count_words(words):',
      '    # Build and return a dictionary of word counts',
      '    pass',
    ].join('\n'),
    'count_words',
    [
      { args: [['py', 'js', 'py']], expected: { py: 2, js: 1 } },
      { args: [['a', 'a', 'a']], expected: { a: 3 } },
      { args: [[]], expected: {} },
    ],
    'Start with `counts = {}`, loop `for w in words:`, and set `counts[w] = counts.get(w, 0) + 1`.',
    [
      'def count_words(words):',
      '    counts = {}',
      '    for w in words:',
      '        counts[w] = counts.get(w, 0) + 1',
      '    return counts',
    ].join('\n')
  ),
  makeSeedLesson(
    SEED_PYTHON_COURSE_ID,
    'python',
    'lesson-9-while-loops',
    9,
    'While Loops & Factorial',
    [
      'A **`while`** loop keeps repeating as long as a condition stays `True`. Always make sure the loop variable changes on every iteration so the loop terminates!',
      '',
      'The **factorial** of a non-negative integer `n` (`n!`) is the product of all integers from `1` to `n`, with `0! = 1`.',
    ].join('\n'),
    [
      'countdown = 4',
      'while countdown > 0:',
      '    print("T-minus", countdown)',
      '    countdown -= 1',
      'print("Liftoff!")',
    ].join('\n'),
    'Write a function `factorial(n)` that computes and returns `n!` using a loop (`factorial(0)` should return `1`, `factorial(5)` should return `120`).',
    [
      'def factorial(n):',
      '    # Multiply 1 * 2 * ... * n using a loop',
      '    pass',
    ].join('\n'),
    'factorial',
    [
      { args: [0], expected: 1 },
      { args: [1], expected: 1 },
      { args: [4], expected: 24 },
      { args: [5], expected: 120 },
    ],
    'Start with `result = 1` and `current = 2`, then while `current <= n`, multiply `result *= current` and increment `current += 1`.',
    [
      'def factorial(n):',
      '    result = 1',
      '    current = 2',
      '    while current <= n:',
      '        result *= current',
      '        current += 1',
      '    return result',
    ].join('\n')
  ),
  makeSeedLesson(
    SEED_PYTHON_COURSE_ID,
    'python',
    'lesson-10-list-comprehensions',
    10,
    'List Comprehensions & Filtering',
    [
      '**List comprehensions** build a new list in one expressive line by combining a loop, an optional `if` filter, and a transformation:',
      '',
      '`[expression for item in items if condition]`',
      '',
      'They are idiomatic, concise, and widely used across real-world Python code.',
    ].join('\n'),
    [
      'nums = [1, 2, 3, 4, 5, 6]',
      'doubled_evens = [n * 2 for n in nums if n % 2 == 0]',
      'print("Doubled evens:", doubled_evens)',
    ].join('\n'),
    'Write a function `square_positives(numbers)` that returns a new list containing the square (`n * n`) of every strictly positive number (`n > 0`) in `numbers`.',
    [
      'def square_positives(numbers):',
      '    # Return squares of numbers > 0 (try a list comprehension!)',
      '    pass',
    ].join('\n'),
    'square_positives',
    [
      { args: [[-3, 0, 2, 4]], expected: [4, 16] },
      { args: [[1, 3, 5]], expected: [1, 9, 25] },
      { args: [[-5, -1, 0]], expected: [] },
      { args: [[]], expected: [] },
    ],
    'Use `[n * n for n in numbers if n > 0]` and return the resulting list.',
    [
      'def square_positives(numbers):',
      '    return [n * n for n in numbers if n > 0]',
    ].join('\n')
  ),
];

export const SEED_JS_ESSENTIALS_COURSE: CodingCourseRecord = {
  id: SEED_JS_COURSE_ID,
  title: 'JavaScript Essentials',
  description:
    'Learn modern JavaScript across 6 hands-on lessons—template literals, functions, conditionals, arrays, and objects—with live execution and AI code review.',
  language: 'javascript',
  emoji: '⚡',
  published: true,
  lessonCount: 6,
  createdByUid: 'seed',
  createdAtMs: 0,
  updatedAtMs: 0,
  isBuiltInSeed: true,
};

export const SEED_JS_ESSENTIALS_LESSONS: CourseLessonRecord[] = [
  makeSeedLesson(
    SEED_JS_COURSE_ID,
    'javascript',
    'js-1-template-literals',
    1,
    'Template Literals & Console Output',
    [
      'In JavaScript, **template literals** use backticks (`` ` ``) and `${...}` to embed variables cleanly inside text.',
      '',
      'Use `console.log()` to print messages and `return` to send a value back from a function.',
    ].join('\n'),
    [
      'const user = "Luna";',
      'const msg = `Welcome back, ${user}!`;',
      'console.log(msg);',
    ].join('\n'),
    'Write a function `greetUser(name)` that logs a message with `console.log` and returns `"Hello, <name>!"` using a template literal.',
    [
      'function greetUser(name) {',
      '  // Log a greeting and return "Hello, <name>!"',
      '}',
    ].join('\n'),
    'greetUser',
    [
      { args: ['Luna'], expected: 'Hello, Luna!' },
      { args: ['Arben'], expected: 'Hello, Arben!' },
      { args: ['Coder'], expected: 'Hello, Coder!' },
    ],
    'Return `` `Hello, ${name}!` `` after logging with `console.log(...)`.',
    [
      'function greetUser(name) {',
      '  const msg = `Hello, ${name}!`;',
      '  console.log(msg);',
      '  return msg;',
      '}',
    ].join('\n')
  ),
  makeSeedLesson(
    SEED_JS_COURSE_ID,
    'javascript',
    'js-2-variables-math',
    2,
    'Variables, const & Math',
    [
      'Prefer `const` for values that will not be reassigned and `let` for values that change.',
      '',
      'JavaScript provides the built-in `Math` object, including `Math.PI` and `Math.round()` (or `**` for exponents).',
    ].join('\n'),
    [
      'const side = 5;',
      'const squareArea = side ** 2;',
      'console.log("Square area:", squareArea);',
    ].join('\n'),
    'Write a function `circleArea(radius)` that computes the area of a circle (`Math.PI * radius * radius`) and returns it rounded to 2 decimal places (`Number(area.toFixed(2))`).',
    [
      'function circleArea(radius) {',
      '  // Compute Math.PI * radius ** 2 rounded to 2 decimals',
      '}',
    ].join('\n'),
    'circleArea',
    [
      { args: [1], expected: 3.14 },
      { args: [3], expected: 28.27 },
      { args: [0], expected: 0 },
    ],
    'Compute `const area = Math.PI * radius * radius;` and return `Number(area.toFixed(2))`.',
    [
      'function circleArea(radius) {',
      '  const area = Math.PI * radius * radius;',
      '  return Number(area.toFixed(2));',
      '}',
    ].join('\n')
  ),
  makeSeedLesson(
    SEED_JS_COURSE_ID,
    'javascript',
    'js-3-booleans-functions',
    3,
    'Booleans & Modulo Checks',
    [
      'Comparison operators like `===` (strict equality) always return a boolean: `true` or `false`.',
      '',
      'With the remainder operator `%`, an integer is even whenever `n % 2 === 0`.',
    ].join('\n'),
    [
      'function isPositive(n) {',
      '  return n > 0;',
      '}',
      'console.log("isPositive(5):", isPositive(5));',
      'console.log("isPositive(-2):", isPositive(-2));',
    ].join('\n'),
    'Write a function `isEven(n)` that returns `true` if `n` is evenly divisible by 2 and `false` otherwise.',
    [
      'function isEven(n) {',
      '  // Return true if n is even, false otherwise',
      '}',
    ].join('\n'),
    'isEven',
    [
      { args: [4], expected: true },
      { args: [7], expected: false },
      { args: [0], expected: true },
      { args: [-6], expected: true },
    ],
    'You can return the boolean expression directly: `return n % 2 === 0;`.',
    ['function isEven(n) {', '  return n % 2 === 0;', '}'].join('\n')
  ),
  makeSeedLesson(
    SEED_JS_COURSE_ID,
    'javascript',
    'js-4-conditionals',
    4,
    'Conditionals (if / else if / else)',
    [
      'JavaScript branches logic using `if (...) { ... } else if (...) { ... } else { ... }`.',
      '',
      'Order your threshold checks cleanly from smallest to largest (or largest to smallest) so every range is unambiguous.',
    ].join('\n'),
    [
      'function weatherAdvice(temp) {',
      '  if (temp < 10) return "Wear a coat";',
      '  if (temp < 22) return "Light jacket";',
      '  return "T-shirt weather";',
      '}',
      'console.log(weatherAdvice(15));',
    ].join('\n'),
    'Write a function `ticketPrice(age)` that returns `0` if `age < 6`, `10` if `age < 18` or `age >= 65`, and `20` for all other ages.',
    [
      'function ticketPrice(age) {',
      '  // Return 0, 10, or 20 based on age',
      '}',
    ].join('\n'),
    'ticketPrice',
    [
      { args: [4], expected: 0 },
      { args: [12], expected: 10 },
      { args: [30], expected: 20 },
      { args: [65], expected: 10 },
      { args: [72], expected: 10 },
    ],
    'Check `if (age < 6) return 0;`, then `if (age < 18 || age >= 65) return 10;`, else `return 20;`.',
    [
      'function ticketPrice(age) {',
      '  if (age < 6) {',
      '    return 0;',
      '  } else if (age < 18 || age >= 65) {',
      '    return 10;',
      '  } else {',
      '    return 20;',
      '  }',
      '}',
    ].join('\n')
  ),
  makeSeedLesson(
    SEED_JS_COURSE_ID,
    'javascript',
    'js-5-arrays-loops',
    5,
    'Arrays & for...of Loops',
    [
      'A `for (const item of array)` loop iterates cleanly through every element in a JavaScript array without managing manual indices.',
      '',
      'Accumulate values into a `let total = 0` variable and return it after the loop finishes.',
    ].join('\n'),
    [
      'const scores = [10, 20, 30];',
      'let sum = 0;',
      'for (const s of scores) {',
      '  sum += s;',
      '}',
      'console.log("Sum:", sum);',
    ].join('\n'),
    'Write a function `sumArray(numbers)` that loops over an array of numbers and returns their total sum (returning `0` for an empty array).',
    [
      'function sumArray(numbers) {',
      '  // Return the sum of all numbers in the array',
      '}',
    ].join('\n'),
    'sumArray',
    [
      { args: [[1, 2, 3, 4]], expected: 10 },
      { args: [[10, -2, 7]], expected: 15 },
      { args: [[]], expected: 0 },
    ],
    'Initialize `let total = 0;`, loop `for (const n of numbers) { total += n; }`, and `return total;`.',
    [
      'function sumArray(numbers) {',
      '  let total = 0;',
      '  for (const n of numbers) {',
      '    total += n;',
      '  }',
      '  return total;',
      '}',
    ].join('\n')
  ),
  makeSeedLesson(
    SEED_JS_COURSE_ID,
    'javascript',
    'js-6-objects-filtering',
    6,
    'Arrays of Objects & Filtering',
    [
      'Real JavaScript apps constantly work with arrays of objects like `{ name: "Ada", score: 92 }`.',
      '',
      'You can access properties with dot notation (`student.score`) inside a loop or `.filter(...)` call.',
    ].join('\n'),
    [
      'const items = [{ price: 5 }, { price: 18 }, { price: 25 }];',
      'const expensive = items.filter((item) => item.price >= 15);',
      'console.log("Expensive count:", expensive.length);',
    ].join('\n'),
    'Write a function `countPassing(students)` that receives an array of objects with a `.score` property and returns how many students have `score >= 60`.',
    [
      'function countPassing(students) {',
      '  // Count how many students have score >= 60',
      '}',
    ].join('\n'),
    'countPassing',
    [
      { args: [[{ name: 'A', score: 80 }, { name: 'B', score: 55 }, { name: 'C', score: 60 }]], expected: 2 },
      { args: [[{ name: 'X', score: 40 }]], expected: 0 },
      { args: [[]], expected: 0 },
    ],
    'Use `students.filter((s) => s.score >= 60).length` or increment a counter inside a `for...of` loop.',
    [
      'function countPassing(students) {',
      '  return students.filter((student) => student.score >= 60).length;',
      '}',
    ].join('\n')
  ),
];

function cloneLessons(lessons: CourseLessonRecord[]): CourseLessonRecord[] {
  return lessons.map((lesson) => ({
    ...lesson,
    tests: lesson.tests.map((tc) => ({
      args: Array.isArray(tc.args) ? [...tc.args] : [],
      expected: tc.expected,
    })),
  }));
}

export function getSeedPythonBasicsCourse(): CodingCourseRecord {
  return { ...SEED_PYTHON_BASICS_COURSE };
}

export function getSeedPythonBasicsLessons(): CourseLessonRecord[] {
  return cloneLessons(SEED_PYTHON_BASICS_LESSONS);
}

export function getSeedJsEssentialsCourse(): CodingCourseRecord {
  return { ...SEED_JS_ESSENTIALS_COURSE };
}

export function getSeedJsEssentialsLessons(): CourseLessonRecord[] {
  return cloneLessons(SEED_JS_ESSENTIALS_LESSONS);
}

export function getBuiltInSeedCourses(): CodingCourseRecord[] {
  return [getSeedPythonBasicsCourse(), getSeedJsEssentialsCourse()];
}

export function getBuiltInSeedCourseWithLessons(
  courseId: string
): { course: CodingCourseRecord; lessons: CourseLessonRecord[] } | null {
  if (courseId === SEED_PYTHON_COURSE_ID) {
    return { course: getSeedPythonBasicsCourse(), lessons: getSeedPythonBasicsLessons() };
  }
  if (courseId === SEED_JS_COURSE_ID) {
    return { course: getSeedJsEssentialsCourse(), lessons: getSeedJsEssentialsLessons() };
  }
  return null;
}
