# CSV Quiz Maker

A purely front-end, zero-dependency interactive study suite featuring a **Front Page & Tutorial** (`index.html`), a **Multiple-Choice Quiz Maker** (`quiz.html`), and a **Flashcards Study Mode** (`flashcards.html`). Upload any properly formatted CSV file to take a shuffled, timed quiz or study with 3D flip flashcards and self-rating. Works directly from the local filesystem (`file://`) with no build step, backend, or external libraries.

## Folder Structure

```text
quiz-maker/
├── index.html
├── quiz.html
├── flashcards.html
├── css/
│   └── styles.css
├── js/
│   ├── state.js
│   ├── csv-parser.js
│   ├── validation.js
│   ├── prompt-data.js
│   ├── timer.js
│   ├── ui.js
│   ├── quiz.js
│   ├── results.js
│   ├── modal.js
│   ├── flashcards.js
│   └── app.js
├── sample-quiz.csv
├── sample-flashcards.csv
├── ai-prompt.txt
├── flashcards-ai-prompt.txt
└── README.md
```

## How to Run

1. Keep all files and folders in their exact relative structure.
2. Double-click `index.html` to view the Front Page and step-by-step tutorial, or open `quiz.html` / `flashcards.html` directly.
3. Click **AI Prompt** in the top navigation bar (supports **Quiz** and **Flashcards**, in **English** and **Shqip**) or upload `sample-quiz.csv` / `sample-flashcards.csv`.

## CSV Format Summary

### Quiz CSV (`quiz.html` and `flashcards.html`)
- **Required Header Row:**
  ```csv
  question,option_a,option_b,option_c,option_d,correct_answer,explanation
  ```
- `question`, `option_a`, `option_b`, `correct_answer` (`A`–`D`, case-insensitive) are required; `option_c`, `option_d`, and `explanation` are optional.
- Maximum **50** questions per file.

### Flashcards CSV (`flashcards.html`)
- **Required Header Row:**
  ```csv
  front,back,hint
  ```
- `front` and `back` are required; `hint` is optional.
- `flashcards.html` also automatically accepts and converts any valid 7-column Quiz CSV into flashcards.
- Maximum **50** cards per file.
