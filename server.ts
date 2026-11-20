import 'dotenv/config';
import express, { type NextFunction, type Request, type Response } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import multer from 'multer';
import JSZip from 'jszip';
import { GoogleGenAI, Type, type Content, type Part } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const GEMINI_MODEL = 'gemini-4-hydrogen';
const MAX_UPLOAD_BYTES = 25 * 1024 * 1024;
const MAX_ITEMS = 50;

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_UPLOAD_BYTES,
    files: 1,
  },
});

interface QuizItem {
  question: string;
  option_a: string;
  option_b: string;
  option_c: string;
  option_d: string;
  correct_answer: string;
  explanation: string;
}

interface FlashcardItem {
  front: string;
  back: string;
  hint: string;
}

interface GeminiConversionPayload {
  reply: string;
  csvType: 'quiz' | 'flashcards' | 'none';
  filename?: string;
  quizItems?: QuizItem[];
  flashcardItems?: FlashcardItem[];
}

interface ChatHistoryEntry {
  role: 'user' | 'model';
  text: string;
}

const CONVERSION_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    reply: {
      type: Type.STRING,
      description:
        'A concise, helpful assistant reply summarizing the conversion result or answering the user question in the target language.',
    },
    csvType: {
      type: Type.STRING,
      enum: ['quiz', 'flashcards', 'none'],
      description:
        'Use "quiz" for multiple-choice quiz CSV, "flashcards" for flashcard CSV, or "none" only if no study material was provided yet or the user only asked a clarifying question.',
    },
    filename: {
      type: Type.STRING,
      description:
        'Short lowercase .csv filename slug matching the topic and mode (e.g. "cybersecurity-quiz.csv" or "biology-flashcards.csv").',
    },
    quizItems: {
      type: Type.ARRAY,
      description:
        'Multiple-choice questions when csvType is "quiz". Between 1 and 50 items.',
      items: {
        type: Type.OBJECT,
        properties: {
          question: { type: Type.STRING },
          option_a: { type: Type.STRING },
          option_b: { type: Type.STRING },
          option_c: { type: Type.STRING },
          option_d: { type: Type.STRING },
          correct_answer: {
            type: Type.STRING,
            enum: ['a', 'b', 'c', 'd'],
          },
          explanation: { type: Type.STRING },
        },
        required: [
          'question',
          'option_a',
          'option_b',
          'option_c',
          'option_d',
          'correct_answer',
          'explanation',
        ],
      },
    },
    flashcardItems: {
      type: Type.ARRAY,
      description:
        'Study flashcards when csvType is "flashcards". Between 1 and 50 items.',
      items: {
        type: Type.OBJECT,
        properties: {
          front: { type: Type.STRING },
          back: { type: Type.STRING },
          hint: { type: Type.STRING },
        },
        required: ['front', 'back', 'hint'],
      },
    },
  },
  required: ['reply', 'csvType'],
};

function getApiKey(): string | null {
  const key = (process.env.GEMINI_API_KEY || '').trim();
  if (!key || key === 'MY_GEMINI_API_KEY') {
    return null;
  }
  return key;
}

function createGeminiClient(): GoogleGenAI | null {
  const apiKey = getApiKey();
  if (!apiKey) {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function decodeXmlEntities(raw: string): string {
  return raw
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_match, dec: string) => {
      const code = Number.parseInt(dec, 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : '';
    })
    .replace(/&#x([0-9a-fA-F]+);/g, (_match, hex: string) => {
      const code = Number.parseInt(hex, 16);
      return Number.isFinite(code) ? String.fromCodePoint(code) : '';
    });
}

function extractXmlTagText(xml: string, paragraphTagRegex: RegExp, textTagRegex: RegExp): string {
  const paragraphs: string[] = [];
  let pMatch: RegExpExecArray | null;
  while ((pMatch = paragraphTagRegex.exec(xml)) !== null) {
    const pBody = pMatch[1] || '';
    const runs: string[] = [];
    let tMatch: RegExpExecArray | null;
    const localTextRegex = new RegExp(textTagRegex.source, 'g');
    while ((tMatch = localTextRegex.exec(pBody)) !== null) {
      const text = decodeXmlEntities(tMatch[1] || '').trim();
      if (text) {
        runs.push(text);
      }
    }
    if (runs.length > 0) {
      paragraphs.push(runs.join(' '));
    }
  }
  return paragraphs.join('\n').trim();
}

async function extractPptxText(buffer: Buffer): Promise<string> {
  const zip = await JSZip.loadAsync(buffer);
  const slideEntries = Object.keys(zip.files)
    .filter((name) => /^ppt\/slides\/slide\d+\.xml$/i.test(name))
    .sort((a, b) => {
      const numA = Number.parseInt(a.match(/slide(\d+)\.xml/i)?.[1] || '0', 10);
      const numB = Number.parseInt(b.match(/slide(\d+)\.xml/i)?.[1] || '0', 10);
      return numA - numB;
    });

  if (slideEntries.length === 0) {
    throw new Error('This PowerPoint (.pptx) file contains no readable slides.');
  }

  const sections: string[] = [];
  for (const slidePath of slideEntries) {
    const slideNum = slidePath.match(/slide(\d+)\.xml/i)?.[1] || '?';
    const xml = await zip.files[slidePath].async('string');
    const slideText = extractXmlTagText(
      xml,
      /<a:p\b[^>]*>([\s\S]*?)<\/a:p>/gi,
      /<a:t\b[^>]*>([\s\S]*?)<\/a:t>/gi
    );

    const notesPath = `ppt/notesSlides/notesSlide${slideNum}.xml`;
    let notesText = '';
    if (zip.files[notesPath]) {
      const notesXml = await zip.files[notesPath].async('string');
      notesText = extractXmlTagText(
        notesXml,
        /<a:p\b[^>]*>([\s\S]*?)<\/a:p>/gi,
        /<a:t\b[^>]*>([\s\S]*?)<\/a:t>/gi
      );
    }

    if (slideText || notesText) {
      const combined = notesText
        ? `[Slide ${slideNum}]\n${slideText}\n[Speaker Notes]\n${notesText}`
        : `[Slide ${slideNum}]\n${slideText}`;
      sections.push(combined);
    }
  }

  const output = sections.join('\n\n').trim();
  if (!output) {
    throw new Error(
      'No text could be extracted from the PowerPoint slides. If the slides are scanned images, export the presentation as PDF and upload the PDF instead.'
    );
  }
  return output;
}

async function extractDocxText(buffer: Buffer): Promise<string> {
  const zip = await JSZip.loadAsync(buffer);
  const docFile = zip.files['word/document.xml'];
  if (!docFile) {
    throw new Error('This Word (.docx) file does not contain a readable document body.');
  }
  const xml = await docFile.async('string');
  const text = extractXmlTagText(
    xml,
    /<w:p\b[^>]*>([\s\S]*?)<\/w:p>/gi,
    /<w:t\b[^>]*>([\s\S]*?)<\/w:t>/gi
  );
  if (!text) {
    throw new Error('No readable text was found inside the .docx document.');
  }
  return text;
}

async function extractOpenDocumentText(buffer: Buffer): Promise<string> {
  const zip = await JSZip.loadAsync(buffer);
  const contentFile = zip.files['content.xml'];
  if (!contentFile) {
    throw new Error('This OpenDocument file does not contain readable content.');
  }
  const xml = await contentFile.async('string');
  const stripped = decodeXmlEntities(
    xml
      .replace(/<\/text:p>/gi, '\n')
      .replace(/<\/text:h>/gi, '\n')
      .replace(/<[^>]+>/g, ' ')
  )
    .replace(/[ \t]+/g, ' ')
    .replace(/\n\s+/g, '\n')
    .trim();

  if (!stripped) {
    throw new Error('No readable text was found in this OpenDocument file.');
  }
  return stripped;
}

async function fileToGeminiPart(file: Express.Multer.File): Promise<Part> {
  const originalName = (file.originalname || '').toLowerCase();
  const ext = path.extname(originalName);
  const mime = (file.mimetype || '').toLowerCase();

  if (ext === '.ppt' || ext === '.doc') {
    throw new Error(
      `Legacy binary ${ext} files are not supported directly. Please save/export it as .pptx, .docx, or .pdf and upload again.`
    );
  }

  if (ext === '.pdf' || mime === 'application/pdf') {
    return {
      inlineData: {
        mimeType: 'application/pdf',
        data: file.buffer.toString('base64'),
      },
    };
  }

  if (
    ext === '.png' ||
    ext === '.jpg' ||
    ext === '.jpeg' ||
    ext === '.webp' ||
    mime.startsWith('image/')
  ) {
    const resolvedMime =
      mime === 'image/png' || mime === 'image/jpeg' || mime === 'image/webp'
        ? mime
        : ext === '.png'
          ? 'image/png'
          : ext === '.webp'
            ? 'image/webp'
            : 'image/jpeg';

    return {
      inlineData: {
        mimeType: resolvedMime,
        data: file.buffer.toString('base64'),
      },
    };
  }

  if (ext === '.pptx') {
    const extracted = await extractPptxText(file.buffer);
    return {
      text: `Attached PowerPoint presentation (${file.originalname}):\n\n${extracted}`,
    };
  }

  if (ext === '.docx') {
    const extracted = await extractDocxText(file.buffer);
    return {
      text: `Attached Word document (${file.originalname}):\n\n${extracted}`,
    };
  }

  if (ext === '.odp' || ext === '.odt') {
    const extracted = await extractOpenDocumentText(file.buffer);
    return {
      text: `Attached OpenDocument file (${file.originalname}):\n\n${extracted}`,
    };
  }

  if (
    ext === '.txt' ||
    ext === '.md' ||
    ext === '.csv' ||
    ext === '.json' ||
    mime.startsWith('text/')
  ) {
    const textContent = file.buffer.toString('utf8').replace(/^\uFEFF/, '').trim();
    if (!textContent) {
      throw new Error('The uploaded text file is empty.');
    }
    return {
      text: `Attached study file (${file.originalname}):\n\n${textContent}`,
    };
  }

  throw new Error(
    `Unsupported file type (${ext || mime || 'unknown'}). Upload a PDF, PowerPoint (.pptx), Word (.docx), text/Markdown (.txt, .md), or slide image (.png, .jpg, .webp).`
  );
}

function cleanCell(value: unknown): string {
  return String(value ?? '')
    .replace(/[\r\n]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function csvEscapeCell(value: unknown): string {
  const cleaned = cleanCell(value).replace(/"/g, '""');
  return `"${cleaned}"`;
}

function sanitizeFilename(raw: string | undefined, csvType: 'quiz' | 'flashcards'): string {
  const fallback = csvType === 'flashcards' ? 'flashcards.csv' : 'quiz.csv';
  if (!raw) {
    return fallback;
  }
  const base = raw
    .trim()
    .toLowerCase()
    .replace(/\.csv$/i, '')
    .replace(/[^a-z0-9-_]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  return base ? `${base}.csv` : fallback;
}

function serializeQuizCsv(rawItems: QuizItem[]): {
  csvContent: string;
  itemCount: number;
  previewItems: QuizItem[];
} {
  const validItems: QuizItem[] = [];

  for (const item of rawItems) {
    if (validItems.length >= MAX_ITEMS) {
      break;
    }
    const question = cleanCell(item?.question);
    const optionA = cleanCell(item?.option_a);
    const optionB = cleanCell(item?.option_b);
    const optionC = cleanCell(item?.option_c);
    const optionD = cleanCell(item?.option_d);
    const answerRaw = cleanCell(item?.correct_answer).toLowerCase();
    const explanation = cleanCell(item?.explanation);

    if (!question || !optionA || !optionB) {
      continue;
    }

    const answer =
      answerRaw === 'a' || answerRaw === 'b' || answerRaw === 'c' || answerRaw === 'd'
        ? answerRaw
        : 'a';

    // Keep columns consistent with validation.js (if D is filled, C must be filled)
    const finalC = optionD && !optionC ? optionB : optionC;
    const finalAnswer =
      (answer === 'c' && !finalC) || (answer === 'd' && !optionD) ? 'a' : answer;

    validItems.push({
      question,
      option_a: optionA,
      option_b: optionB,
      option_c: finalC,
      option_d: optionD,
      correct_answer: finalAnswer,
      explanation,
    });
  }

  if (validItems.length === 0) {
    throw new Error('Gemini returned quiz items, but none passed structural validation. Please try again.');
  }

  const lines = ['question,option_a,option_b,option_c,option_d,correct_answer,explanation'];
  for (const q of validItems) {
    lines.push(
      [
        csvEscapeCell(q.question),
        csvEscapeCell(q.option_a),
        csvEscapeCell(q.option_b),
        csvEscapeCell(q.option_c),
        csvEscapeCell(q.option_d),
        csvEscapeCell(q.correct_answer),
        csvEscapeCell(q.explanation),
      ].join(',')
    );
  }

  return {
    csvContent: `\uFEFF${lines.join('\n')}`,
    itemCount: validItems.length,
    previewItems: validItems.slice(0, 3),
  };
}

function serializeFlashcardsCsv(rawItems: FlashcardItem[]): {
  csvContent: string;
  itemCount: number;
  previewItems: FlashcardItem[];
} {
  const validItems: FlashcardItem[] = [];

  for (const item of rawItems) {
    if (validItems.length >= MAX_ITEMS) {
      break;
    }
    const front = cleanCell(item?.front);
    const back = cleanCell(item?.back);
    let hint = cleanCell(item?.hint);

    if (!front || !back) {
      continue;
    }
    if (hint && hint.toLowerCase() === back.toLowerCase()) {
      hint = '';
    }

    validItems.push({ front, back, hint });
  }

  if (validItems.length === 0) {
    throw new Error(
      'Gemini returned flashcards, but none passed structural validation. Please try again.'
    );
  }

  const lines = ['front,back,hint'];
  for (const card of validItems) {
    lines.push(
      [csvEscapeCell(card.front), csvEscapeCell(card.back), csvEscapeCell(card.hint)].join(',')
    );
  }

  return {
    csvContent: `\uFEFF${lines.join('\n')}`,
    itemCount: validItems.length,
    previewItems: validItems.slice(0, 3),
  };
}

const PROMPT_TEMPLATES = {
  quiz_en: [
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
    "9. Do not invent information not found in the file. Do not include questions about the professor's name, date, literature, or syllabus.",
    '10. The explanation must be 1–2 sentences stating why the answer is correct.',
    '',
    'FILE REQUIREMENTS (MANDATORY):',
    '- The first line (header) must be exactly:',
    '  question,option_a,option_b,option_c,option_d,correct_answer,explanation',
    '- The correct_answer column must contain only a single lowercase letter: a, b, c, or d.',
  ].join('\n'),
  quiz_sq: [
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
    '- Rreshti i parë (header) duhet të jetë saktësisht:',
    '  question,option_a,option_b,option_c,option_d,correct_answer,explanation',
    '- Kolona correct_answer përmban vetëm një shkronjë të vogël: a, b, c ose d.',
  ].join('\n'),
  flashcards_en: [
    'Role: You are a study assistant that creates flashcards from university lecture materials.',
    '',
    'Task: Read the attached PDF (lecture slides) and generate a CSV file with flashcards for studying.',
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
    '7. No duplicates. Create [40] cards (adjust the number as needed, maximum 50).',
    '8. The hint must not match the back and must not contain the full answer.',
  ].join('\n'),
  flashcards_sq: [
    'Roli: Je asistent mësimor që krijon flashcards nga materiale universitare.',
    '',
    'Detyra: Lexo PDF-in e bashkangjitur (slajde ligjërate) dhe gjenero një skedar CSV me flashcards për studim.',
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
    '7. Pa dublikime. Krijo [40] kartela (ndrysho numrin sipas nevojës, maksimumi 50).',
    '8. Hint-i nuk duhet të jetë i njëjtë me back-un dhe nuk duhet të përmbajë përgjigjen e plotë.',
  ].join('\n'),
};

function resolveCanonicalPrompt(
  targetMode: string,
  targetLang: string,
  targetCount: number,
  clientPromptTemplate?: string
): string {
  const cleanedClient =
    typeof clientPromptTemplate === 'string' ? clientPromptTemplate.trim().slice(0, 8000) : '';
  if (cleanedClient) {
    return cleanedClient.replace('[40]', `[${targetCount}]`);
  }

  const modeKey = targetMode === 'flashcards' ? 'flashcards' : 'quiz';
  const langKey = targetLang === 'sq' ? 'sq' : 'en';
  const raw = PROMPT_TEMPLATES[`${modeKey}_${langKey}`];
  return raw.replace('[40]', `[${targetCount}]`);
}

function buildSystemInstruction(
  targetMode: string,
  targetLang: string,
  targetCount: number,
  clientPromptTemplate?: string
): string {
  const canonicalPrompt = resolveCanonicalPrompt(
    targetMode,
    targetLang,
    targetCount,
    clientPromptTemplate
  );

  const modeDirective =
    targetMode === 'flashcards'
      ? 'Selected mode: "flashcards". You MUST populate `flashcardItems` and set `csvType: "flashcards"`.'
      : targetMode === 'quiz'
        ? 'Selected mode: "quiz". You MUST populate `quizItems` and set `csvType: "quiz"`.'
        : 'Choose either "quiz" or "flashcards" based on the user message.';

  return [
    'Follow the exact QUIZZARD by D.L prompt instructions below when generating items from the user study material:',
    '',
    '--- BEGIN QUIZZARD PROMPT ---',
    canonicalPrompt,
    '--- END QUIZZARD PROMPT ---',
    '',
    'EXECUTION & RESPONSE SCHEMA NOTES:',
    `- ${modeDirective}`,
    `- Target item count: ${targetCount} (strictly between 1 and 50 items).`,
    '- Do NOT execute Python or fabricate file download links in text; instead, output the structured items cleanly in `quizItems` or `flashcardItems` matching the JSON schema so the server packages the real downloadable UTF-8 BOM `.csv` file automatically.',
    '- In `reply`, briefly confirm the count generated and any key note for the student (matching the selected language).',
    '- Set `csvType` to "none" ONLY if the user has not attached a file and has not provided any study material/topic yet (invite them to upload a PDF, PPTX, DOCX, TXT, or slide image).',
  ].join('\n');
}

function parseHistory(rawHistory: unknown): ChatHistoryEntry[] {
  if (typeof rawHistory !== 'string' || !rawHistory.trim()) {
    return [];
  }
  try {
    const parsed = JSON.parse(rawHistory);
    if (!Array.isArray(parsed)) {
      return [];
    }
    return parsed
      .filter(
        (entry): entry is ChatHistoryEntry =>
          Boolean(entry) &&
          (entry.role === 'user' || entry.role === 'model') &&
          typeof entry.text === 'string' &&
          entry.text.trim().length > 0
      )
      .slice(-16);
  } catch {
    return [];
  }
}

function extractGeminiError(err: unknown): { status: number; message: string } {
  const errObj = err as { status?: number; message?: string } | null;
  const status = typeof errObj?.status === 'number' ? errObj.status : 500;
  const rawMessage = errObj?.message || 'Unexpected error communicating with Gemini.';

  if (status === 401 || status === 403 || /api key|permission|unauthenticated/i.test(rawMessage)) {
    return {
      status: status === 401 || status === 403 ? status : 403,
      message:
        'Gemini API authentication failed. Please check that GEMINI_API_KEY is configured cleanly in Settings > Secrets.',
    };
  }
  if (status === 429 || /quota|rate limit|resource exhausted/i.test(rawMessage)) {
    return {
      status: 429,
      message: 'Gemini API rate or quota limit reached. Wait a moment or check Settings > Secrets.',
    };
  }
  return {
    status: status >= 400 && status < 600 ? status : 500,
    message: rawMessage,
  };
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '2mb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({
      ok: true,
      geminiConfigured: Boolean(getApiKey()),
      model: GEMINI_MODEL,
    });
  });

  app.post('/api/gemini/convert', (req: Request, res: Response) => {
    upload.single('file')(req, res, async (uploadErr: unknown) => {
      if (uploadErr) {
        const msg =
          uploadErr instanceof multer.MulterError && uploadErr.code === 'LIMIT_FILE_SIZE'
            ? 'File is too large. Maximum supported file size is 25 MB.'
            : uploadErr instanceof Error
              ? uploadErr.message
              : 'File upload failed.';
        res.status(400).json({ error: msg });
        return;
      }

      const ai = createGeminiClient();
      if (!ai) {
        res.status(503).json({
          error:
            'GEMINI_API_KEY is not configured yet. Add your Gemini API key in Settings > Secrets and retry.',
        });
        return;
      }

      const message = typeof req.body?.message === 'string' ? req.body.message.trim() : '';
      const modeRaw = typeof req.body?.mode === 'string' ? req.body.mode : 'quiz';
      const targetMode = modeRaw === 'flashcards' ? 'flashcards' : modeRaw === 'quiz' ? 'quiz' : 'auto';
      const langRaw = typeof req.body?.language === 'string' ? req.body.language : 'en';
      const targetLang = langRaw === 'sq' ? 'sq' : langRaw === 'en' ? 'en' : 'auto';
      const countParsed = Number.parseInt(String(req.body?.count || '30'), 10);
      const targetCount = Number.isFinite(countParsed)
        ? Math.min(MAX_ITEMS, Math.max(5, countParsed))
        : 30;
      const clientPromptTemplate =
        typeof req.body?.promptTemplate === 'string' ? req.body.promptTemplate : '';
      const history = parseHistory(req.body?.history);
      const uploadedFile = req.file;

      if (!uploadedFile && !message) {
        res.status(400).json({
          error: 'Please upload a study file (PDF, PPTX, DOCX, TXT, or image) or enter a prompt.',
        });
        return;
      }

      try {
        const currentParts: Part[] = [];
        if (uploadedFile) {
          currentParts.push(await fileToGeminiPart(uploadedFile));
        }

        const effectivePrompt =
          message ||
          (targetMode === 'flashcards'
            ? `Convert this study material into ${targetCount} flashcards following the QUIZZARD prompt rules.`
            : `Convert this study material into ${targetCount} multiple-choice quiz questions following the QUIZZARD prompt rules.`);
        currentParts.push({ text: effectivePrompt });

        const contents: Content[] = history.map((entry) => ({
          role: entry.role,
          parts: [{ text: entry.text }],
        }));
        contents.push({
          role: 'user',
          parts: currentParts,
        });

        const response = await ai.models.generateContent({
          model: GEMINI_MODEL,
          contents,
          config: {
            systemInstruction: buildSystemInstruction(
              targetMode,
              targetLang,
              targetCount,
              clientPromptTemplate
            ),
            responseMimeType: 'application/json',
            responseSchema: CONVERSION_SCHEMA,
          },
        });

        const rawJson = response.text;
        if (!rawJson) {
          res.status(502).json({
            error: 'Gemini returned an empty response. Please try again with a clearer file or prompt.',
          });
          return;
        }

        const parsed = JSON.parse(rawJson) as GeminiConversionPayload;
        const reply = cleanCell(parsed.reply) || 'Conversion complete.';
        const csvType =
          parsed.csvType === 'quiz' || parsed.csvType === 'flashcards' ? parsed.csvType : 'none';

        if (csvType === 'quiz' && Array.isArray(parsed.quizItems) && parsed.quizItems.length > 0) {
          const serialized = serializeQuizCsv(parsed.quizItems);
          res.json({
            reply,
            csvType: 'quiz',
            filename: sanitizeFilename(parsed.filename, 'quiz'),
            csvContent: serialized.csvContent,
            itemCount: serialized.itemCount,
            previewItems: serialized.previewItems,
          });
          return;
        }

        if (
          csvType === 'flashcards' &&
          Array.isArray(parsed.flashcardItems) &&
          parsed.flashcardItems.length > 0
        ) {
          const serialized = serializeFlashcardsCsv(parsed.flashcardItems);
          res.json({
            reply,
            csvType: 'flashcards',
            filename: sanitizeFilename(parsed.filename, 'flashcards'),
            csvContent: serialized.csvContent,
            itemCount: serialized.itemCount,
            previewItems: serialized.previewItems,
          });
          return;
        }

        res.status(422).json({
          error:
            reply && reply !== 'Conversion complete.'
              ? reply
              : 'Could not extract enough study items from this file to build a CSV. Try another file or format.',
        });
      } catch (err) {
        const mapped = extractGeminiError(err);
        res.status(mapped.status).json({ error: mapped.message });
      }
    });
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'mpa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.use((req: Request, res: Response, next: NextFunction) => {
      if (req.path.startsWith('/api/')) {
        next();
        return;
      }
      const requested = req.path === '/' ? 'index.html' : req.path.replace(/^\/+/, '');
      const candidate = path.resolve(distPath, requested);
      if (candidate.startsWith(distPath) && fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
        res.sendFile(candidate);
        return;
      }
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`QUIZZARD server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
