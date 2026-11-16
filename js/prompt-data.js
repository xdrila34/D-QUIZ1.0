/**
 * js/prompt-data.js
 * Responsibility: Stores the embedded AI prompt constant (used in the AI Prompt
 * modal and copy action) and the 5-question sample CSV content (used for
 * client-side Blob downloads).
 * Dependencies: js/state.js
 */
(function (app) {
  'use strict';

  var AI_PROMPT = [
    'You are a quiz content generator. Your job is to create a CSV file with multiple-choice quiz questions on the topic I give you. The CSV will be uploaded to a website, so you MUST follow the format below EXACTLY or the upload will fail.',
    '',
    'TOPIC: [WRITE YOUR TOPIC HERE]',
    'NUMBER OF QUESTIONS: [WRITE A NUMBER FROM 1 TO 50]',
    'DIFFICULTY: [Easy / Medium / Hard]',
    'LANGUAGE: [e.g., English]',
    '',
    'STRICT FORMAT RULES:',
    '1. Output ONLY the raw CSV content inside a single code block. No extra text before or after.',
    '2. The first line must be exactly this header (no changes, no extra spaces):',
    'question,option_a,option_b,option_c,option_d,correct_answer,explanation',
    '3. Use a comma as the delimiter and UTF-8 encoding.',
    '4. Create exactly the number of questions I requested. NEVER exceed 50 questions.',
    '5. Every question must have 4 options (option_a, option_b, option_c, option_d), all filled in.',
    '6. The column correct_answer must contain ONLY one capital letter: A, B, C, or D.',
    '7. The explanation column must contain a short (1–2 sentence) explanation of why the answer is correct.',
    '8. If any field contains a comma, a quotation mark, or a line break, wrap the entire field in double quotes, and escape inner double quotes by doubling them (""). To be safe, wrap ALL text fields in double quotes.',
    '9. Do not use line breaks inside fields. Each question must be on exactly ONE line.',
    '10. Do not add numbering, bullet points, markdown tables, or blank lines.',
    '11. Distribute the correct answers evenly across A, B, C, and D (do not make most answers the same letter).',
    '12. Make wrong options plausible, and make sure there is only ONE clearly correct answer per question.',
    '13. Do not repeat questions.',
    '',
    'EXAMPLE OF THE EXACT OUTPUT FORMAT:',
    'question,option_a,option_b,option_c,option_d,correct_answer,explanation',
    '"What is the capital of France?","Berlin","Madrid","Paris","Rome","C","Paris is the capital and largest city of France."',
    '"Which planet is known as the Red Planet?","Venus","Mars","Jupiter","Saturn","B","Mars appears red because of iron oxide on its surface."',
    '',
    'After generating the CSV, the user will save it as a file with the .csv extension (UTF-8) and upload it to the quiz website.'
  ].join('\n');

  var SAMPLE_CSV = [
    'question,option_a,option_b,option_c,option_d,correct_answer,explanation',
    '"What is the capital city of France?","Berlin","Madrid","Paris","Rome","C","Paris is the capital and largest city of France."',
    '"Which planet is commonly known as the ""Red Planet""?","Venus","Mars","Jupiter","Saturn","B","Mars has iron oxide (rust) on its surface, giving it a reddish appearance."',
    '"In web development, what does HTTP stand for?","HyperText Transfer Protocol","High Transmission Text Process","Hyperlink Terminal Transport Path","Host Transfer Text Protocol","A","HTTP stands for HyperText Transfer Protocol, the foundation of data communication on the Web."',
    '"Which gas makes up approximately 78% of Earth\'s atmosphere?","Oxygen","Carbon Dioxide","Argon","Nitrogen","D","Earth\'s atmosphere is composed of about 78% nitrogen, 21% oxygen, and 1% other gases."',
    '"How many sides does a regular hexagon have?","5","6","7","8","B","A hexagon is a six-sided polygon; ""hex"" comes from the Greek word for six."'
  ].join('\n');

  app.PromptData = {
    AI_PROMPT: AI_PROMPT,
    SAMPLE_CSV: SAMPLE_CSV
  };
})(window.QuizApp);
