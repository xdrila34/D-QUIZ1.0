# CSV Quiz Maker

A purely front-end, zero-dependency interactive multiple-choice quiz web application. Upload any properly formatted CSV file to take a shuffled, timed quiz with instant scoring and detailed answer review. Works directly from the local filesystem (`file://`) with no build step, backend, or external libraries.

## Folder Structure

```text
quiz-maker/
├── index.html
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
│   └── app.js
├── sample-quiz.csv
├── ai-prompt.txt
└── README.md
```

## How to Run

1. Keep all files and folders in their exact relative structure.
2. Double-click `index.html` (or open it directly in any modern browser via `File -> Open File`).
3. Upload `sample-quiz.csv` (or generate a new CSV using the **AI Prompt** button in the top navigation bar) and click **Ready – Start Quiz**.

## CSV Format Summary

- **Delimiter & Encoding:** Comma (`,`), UTF-8 (UTF-8 BOM supported).
- **Required Header Row** (case-insensitive, column order flexible):
  ```csv
  question,option_a,option_b,option_c,option_d,correct_answer,explanation
  ```
- **Rules:**
  - `question`, `option_a`, `option_b`: Required, non-empty text.
  - `option_c`, `option_d`: Optional (supports 2, 3, or 4 choices). If `option_d` is provided, `option_c` must also be filled.
  - `correct_answer`: Required single letter `A`, `B`, `C`, or `D` (case-insensitive) pointing to an existing option.
  - `explanation`: Optional explanation shown on the Result Screen.
  - **Quoting:** Wrap fields containing commas, double quotes, or line breaks in `"..."`, and escape internal quotes as `""`.
  - **Limits:** Minimum **1** question, maximum **50** questions per file.
