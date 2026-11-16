/**
 * js/prompt-data.js
 * Responsibility: Stores the embedded bilingual (English & Shqip) AI prompt
 * constants for Quiz and Flashcards modes, plus the 5-item sample CSV strings
 * used for client-side Blob downloads.
 * Dependencies: js/state.js
 */
(function (app) {
  'use strict';

  var AI_PROMPT_EN = [
    'You are an expert in exam question design. Based ONLY on the content of the attached file (PDF/PowerPoint), create multiple-choice questions and save them to a CSV file.',
    '',
    'QUESTION GUIDELINES:',
    '1. Create [40] questions (adjust the number as needed, maximum 50).',
    '2. Language of questions, options, and explanations: English.',
    '3. Every question must have exactly 4 options (A, B, C, D) and only ONE correct answer.',
    '4. Wrong options must be plausible (realistic distractors), not silly or obvious.',
    '5. Distribute the correct answer evenly across a, b, c, and d.',
    '6. Cover all topics in the file evenly, not just the beginning.',
    '7. Mix difficulty levels: ~30% easy (definitions), ~50% medium (comprehension/comparison), ~20% hard (application/scenarios).',
    '8. Do not use options like "none of the above" or "all of the above".',
    '9. Do not invent information not found in the file. Do not include questions about the professor\'s name, date, literature, or syllabus.',
    '10. The explanation must be 1–2 sentences stating why the answer is correct.',
    '',
    'FILE REQUIREMENTS (MANDATORY):',
    '- You must create a real downloadable FILE named quiz.csv. Do NOT display the content only as text in chat.',
    '- Encode in UTF-8 with BOM (utf-8-sig) so special characters open properly in Excel.',
    '- The first line (header) must be exactly:',
    '  question,option_a,option_b,option_c,option_d,correct_answer,explanation',
    '- Each question on a single line; wrap every field in double quotes so commas inside text do not break columns.',
    '- The correct_answer column must contain only a single lowercase letter: a, b, c, or d.',
    '- No blank lines, no numbering, and no markdown inside the file.',
    '- Use Python (the csv module with quoting=csv.QUOTE_ALL) to generate the file, and before delivering verify that: the file has the exact number of rows, every row has 7 columns, and correct_answer is only a/b/c/d.',
    '- In your reply, give me only the file link and a single line with the number of questions created.'
  ].join('\n');

  var AI_PROMPT_SQ = [
    'Ti je ekspert në hartimin e pyetjeve për provime. Bazuar VETËM në përmbajtjen e file-it të bashkëngjitur (PDF/PowerPoint), krijo pyetje me zgjedhje të shumëfishtë (multiple choice) dhe ruaji në një file CSV.',
    '',
    'UDHËZIME PËR PYETJET:',
    '1. Krijo [40] pyetje (ndrysho numrin sipas nevojës, maksimumi 50).',
    '2. Gjuha e pyetjeve, opsioneve dhe shpjegimeve: shqip.',
    '3. Çdo pyetje ka saktësisht 4 opsione (A, B, C, D) dhe vetëm NJË përgjigje të saktë.',
    '4. Opsionet e gabuara duhet të jenë të besueshme (distraktorë realë), jo qesharake ose të dukshme.',
    '5. Shpërndaje përgjigjen e saktë në mënyrë të balancuar mes a, b, c dhe d.',
    '6. Mbulo të gjitha temat e file-it në mënyrë të barabartë, jo vetëm fillimin.',
    '7. Përziej nivelet: ~30% të lehta (përkufizime), ~50% të mesme (kuptim/krahasim), ~20% të vështira (aplikim/skenarë).',
    '8. Mos përdor opsione si "asnjëra nga sa më sipër" ose "të gjitha të mësipërmet".',
    '9. Mos shpik informacion që nuk gjendet në file. Mos përfshi pyetje për emrin e profesorit, datën, literaturën ose syllabusin.',
    '10. Shpjegimi (explanation) duhet të jetë 1-2 fjali që thonë pse përgjigjja është e saktë.',
    '',
    'KËRKESA PËR FILE-IN (E DETYRUESHME):',
    '- Duhet të krijosh një FILE të vërtetë me emrin pyetjet.csv dhe të ma japësh për shkarkim. MOS ma shfaq përmbajtjen vetëm si tekst në bisedë.',
    '- Koduar në UTF-8 me BOM (utf-8-sig), që shkronjat shqipe (ë, ç) të hapen saktë në Excel.',
    '- Rreshti i parë (header) duhet të jetë saktësisht:',
    '  question,option_a,option_b,option_c,option_d,correct_answer,explanation',
    '- Çdo pyetje në një rresht të vetëm; çdo fushë në thonjëza të dyfishta, që presjet brenda tekstit të mos prishin kolonat.',
    '- Kolona correct_answer përmban vetëm një shkronjë të vogël: a, b, c ose d.',
    '- Pa rreshta bosh, pa numërim, pa markdown brenda file-it.',
    '- Përdor Python (modulin csv me quoting=csv.QUOTE_ALL) për të gjeneruar file-in, dhe para dorëzimit kontrollo që: file-i ka numrin e saktë të rreshtave, secili rresht ka 7 kolona, dhe correct_answer është vetëm a/b/c/d.',
    '- Në përgjigje, jepmë vetëm linkun e file-it dhe një rresht të vetëm me numrin e pyetjeve të krijuara.'
  ].join('\n');

  var FLASHCARD_AI_PROMPT_EN = [
    'Role: You are a study assistant that creates flashcards from university lecture materials.',
    '',
    'Task: Read the attached PDF (lecture slides) and generate a CSV file with flashcards for studying.',
    '',
    'CSV FORMAT:',
    '- Exact header (first line): front,back,hint',
    '- Encoding: UTF-8 (with BOM if needed so Excel/Anki read special characters properly)',
    '- Wrap every field in double quotes "..." and escape any double quote inside text as ""',
    '- One flashcard per line, no blank lines',
    '',
    'FIELD CONTENTS:',
    '- front: short, clear, self-contained question (e.g., "What is Network Security?")',
    '- back: concise answer, 1–3 sentences, based ONLY on the PDF content',
    '- hint: short clue (3–8 words) guiding the student without giving away the answer (e.g., "Think: hardware + software against unauthorized access")',
    '',
    'RULES:',
    '1. Language: English, matching the material. Keep technical terms or acronyms in parentheses when shown that way in the slides (e.g., SOC, DDoS, Ransomware).',
    '2. Cover every important concept: definitions, types (e.g., 8 types of cybersecurity), elements (e.g., people, processes, technology in a SOC), attacker types, attack examples, and attacker goals.',
    '3. One idea = one card. Do not combine multiple concepts into a single card.',
    '4. Include "List/Enumerate" cards (e.g., "What are the types of cybersecurity?") and "Compare/Distinguish" cards (e.g., Application Security vs. Network Security).',
    '5. Do not include administrative info (syllabus, grading, literature, contact, title slide, "Thank you"), unless requested.',
    '6. Do not invent information not in the PDF. If a slide is unclear or has typos (e.g., "cL" instead of "Cloud"), fix it logically without changing the meaning.',
    '7. No duplicates. Target: 30–50 cards (or as needed by the material, maximum 50).',
    '8. The hint must not match the back and must not contain the full answer.',
    '',
    'OUTPUT:',
    '- Create the file flashcards.csv and provide it as a downloadable file.',
    '- In your message, show only: the number of cards and the first 3 examples. No other explanations.',
    '',
    'FORMAT EXAMPLE:',
    'front,back,hint',
    '"What is cybersecurity?","The practice of protecting internet-connected systems (computers, servers, mobile devices, networks) and data from malicious attacks.","Protecting systems and data from attacks"',
    '"What are the core elements of a SOC?","People, processes, and technology.","Three elements starting with P, P, T"',
    '"Who are \'script kiddies\'?","Amateur attackers with little or no skill who use existing tools or instructions from the internet to launch attacks.","Amateurs using ready-made tools"'
  ].join('\n');

  var FLASHCARD_AI_PROMPT_SQ = [
    'Roli: Je asistent mësimor që krijon flashcards nga materiale universitare.',
    '',
    'Detyra: Lexo PDF-in e bashkangjitur (slajde ligjërate) dhe gjenero një skedar CSV me flashcards për studim.',
    '',
    'FORMATI I CSV-së:',
    '- Header i saktë (rreshti i parë): front,back,hint',
    '- Kodimi: UTF-8 (me BOM nëse duhet, që Excel/Anki t\'i lexojnë shkronjat ë dhe ç)',
    '- Çdo fushë vendoset brenda thonjëzave të dyfishta "..." dhe çdo thonjëz brenda tekstit shkruhet si ""',
    '- Një flashcard për rresht, pa rreshta bosh',
    '',
    'PËRMBAJTJA E FUSHAVE:',
    '- front: pyetje e shkurtër, e qartë dhe e vetëmjaftueshme (p.sh. "Çfarë është siguria e rrjetit (Network Security)?")',
    '- back: përgjigje koncize, 1-3 fjali, e bazuar VETËM në përmbajtjen e PDF-it',
    '- hint: sugjerim i shkurtër (3-8 fjalë) që e orienton nxënësin pa e zbuluar përgjigjen (p.sh. "Mendo: harduer + softuer kundër aksesit të paautorizuar")',
    '',
    'RREGULLAT:',
    '1. Gjuha: shqip, njëlloj si në PDF. Termat teknikë i lë edhe në anglisht në kllapa kur ndodhen kështu në slajde (p.sh. SOC, DDoS, Ransomware).',
    '2. Mbulo çdo koncept të rëndësishëm: përkufizime, llojet (p.sh. 8 llojet e sigurisë kibernetike), elementet (p.sh. njerëz, procese, teknologji te SOC), llojet e sulmuesve, shembujt e sulmeve, qëllimet e sulmuesve.',
    '3. Një ide = një kartelë. Mos bashko disa koncepte në një kartelë.',
    '4. Përfshi edhe kartela të llojit "Numëro/Listo" (p.sh. "Cilat janë llojet e sigurisë kibernetike?") dhe kartela "Dallo" (p.sh. Siguria e aplikacionit vs. Siguria e rrjetit).',
    '5. Mos përfshi informacion administrativ (syllabus, notimi, literatura, kontakti, titulli, "Faleminderit"), përveç nëse kërkohet.',
    '6. Mos shpik informacion që nuk është në PDF. Nëse një slajd është i paqartë ose ka gabime shkrimore (p.sh. "cL" në vend të "Cloud"), korrigjoje në mënyrë logjike dhe mos e ndrysho kuptimin.',
    '7. Pa dublikime. Synimi: 30-50 kartela (ose sa e kërkon materiali).',
    '8. Hint-i nuk duhet të jetë i njëjtë me back-un dhe nuk duhet të përmbajë përgjigjen e plotë.',
    '',
    'DALJA:',
    '- Krijo skedarin flashcards.csv dhe ma jep si skedar të shkarkueshëm.',
    '- Në mesazh trego vetëm: numrin e kartelave dhe 3 shembuj të para. Pa shpjegime të tjera.',
    '',
    'SHEMBULL I FORMATIT:',
    'front,back,hint',
    '"Çfarë është siguria kibernetike?","Teknika e mbrojtjes së sistemeve të lidhura me internetin (kompjuterë, serverë, pajisje celulare, rrjete) dhe të dhënave nga sulmet me qëllim të keq.","Mbrojtje e sistemeve dhe të dhënave nga sulmet"',
    '"Cilat janë elementet kryesore të një SOC?","Njerëzit, proceset dhe teknologjia.","Tre elemente, fillojnë me N, P, T"',
    '"Kush janë \'script kiddies\'?","Sulmues amatorë me pak ose aspak aftësi, që përdorin mjete ose udhëzime ekzistuese nga interneti për të nisur sulme.","Amatorë që përdorin mjete të gatshme"'
  ].join('\n');

  var SAMPLE_CSV = [
    'question,option_a,option_b,option_c,option_d,correct_answer,explanation',
    '"What is the capital city of France?","Berlin","Madrid","Paris","Rome","C","Paris is the capital and largest city of France."',
    '"Which planet is commonly known as the ""Red Planet""?","Venus","Mars","Jupiter","Saturn","B","Mars has iron oxide (rust) on its surface, giving it a reddish appearance."',
    '"In web development, what does HTTP stand for?","HyperText Transfer Protocol","High Transmission Text Process","Hyperlink Terminal Transport Path","Host Transfer Text Protocol","A","HTTP stands for HyperText Transfer Protocol, the foundation of data communication on the Web."',
    '"Which gas makes up approximately 78% of Earth\'s atmosphere?","Oxygen","Carbon Dioxide","Argon","Nitrogen","D","Earth\'s atmosphere is composed of about 78% nitrogen, 21% oxygen, and 1% other gases."',
    '"How many sides does a regular hexagon have?","5","6","7","8","B","A hexagon is a six-sided polygon; ""hex"" comes from the Greek word for six."'
  ].join('\n');

  var SAMPLE_FLASHCARDS_CSV = [
    'front,back,hint',
    '"Photosynthesis","The process by which green plants convert sunlight, water, and carbon dioxide into glucose and oxygen.","Happens inside chloroplasts"',
    '"HTTP Status 404","Not Found — the requested resource could not be located on the server.","Client error in the 4xx range"',
    '"Newton\'s Second Law","Force equals mass multiplied by acceleration (F = m × a).","Relates F, m, and a"',
    '"Big O of Binary Search","O(log n) in the worst and average cases on a sorted array.","Halves the search space each step"',
    '"Mitochondria","Organelle responsible for generating most of the cell\'s ATP via cellular respiration.","Known as the ""powerhouse"" of the cell"'
  ].join('\n');

  app.PromptData = {
    AI_PROMPT: AI_PROMPT_EN,
    AI_PROMPT_EN: AI_PROMPT_EN,
    AI_PROMPT_SQ: AI_PROMPT_SQ,
    FLASHCARD_AI_PROMPT: FLASHCARD_AI_PROMPT_EN,
    FLASHCARD_AI_PROMPT_EN: FLASHCARD_AI_PROMPT_EN,
    FLASHCARD_AI_PROMPT_SQ: FLASHCARD_AI_PROMPT_SQ,
    SAMPLE_CSV: SAMPLE_CSV,
    SAMPLE_FLASHCARDS_CSV: SAMPLE_FLASHCARDS_CSV
  };
})(window.QuizApp);
