import 'dotenv/config';
import express, { type NextFunction, type Request, type Response } from 'express';
import rateLimit, { type RateLimitInfo } from 'express-rate-limit';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import multer from 'multer';
import JSZip from 'jszip';
import { GoogleGenAI, Type, type Content, type Part } from '@google/genai';
import { getApp, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth, type Auth } from 'firebase-admin/auth';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = 3000;
const GEMINI_MODEL = 'gemini-4-hydrogen';
const MAX_UPLOAD_BYTES = 25 * 1024 * 1024;
const MAX_JSON_BYTES = '64kb';
const MAX_ITEMS = 50;
const MAX_MESSAGE_CHARS = 4000;
const MAX_PROMPT_TEMPLATE_CHARS = 12000;
const MAX_HISTORY_JSON_CHARS = 20000;
const MAX_HISTORY_ITEMS = 20;
const MAX_HISTORY_ENTRY_CHARS = 2000;
const MAX_FILENAME_CHARS = 255;
const MAX_EXTRACTED_TEXT_CHARS = 350000;
const MAX_ZIP_ENTRY_BYTES = 5 * 1024 * 1024;
const MAX_PPTX_SLIDES = 500;
const MAX_TEXT_FILE_BYTES = 5 * 1024 * 1024;
const MAX_ID_TOKEN_CHARS = 16384;
const RATE_LIMIT_WINDOW_MS = 15 * 60 * 1000; // 15 minutes
const LOGIN_MAX_ATTEMPTS = 5;
const API_MAX_REQUESTS = 60;
const GEMINI_MAX_REQUESTS = 15;
const COURSE_AI_MAX_REQUESTS = 40;
const COURSE_UPLOAD_MAX_REQUESTS = 15;
const GLOBAL_MAX_REQUESTS = 600;
const MAX_CODE_CHARS = 12000;
const MAX_LESSON_FIELD_CHARS = 6000;

class HttpValidationError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
    this.name = 'HttpValidationError';
  }
}

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_UPLOAD_BYTES,
    files: 1,
    fields: 12,
    fieldSize: 64 * 1024,
    parts: 15,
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

const CODE_REVIEW_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    approved: {
      type: Type.BOOLEAN,
      description:
        'True ONLY if the student code genuinely implements the requested task cleanly (not hardcoded test answers, not stubbed/broken) AND matches all requirements.',
    },
    verdictTitle: {
      type: Type.STRING,
      description:
        'Short 3-6 word verdict headline (e.g., "Solid implementation!", "Check your loop logic", "Avoid hardcoding test values").',
    },
    feedback: {
      type: Type.STRING,
      description:
        'Concise, encouraging 2-4 sentence code review evaluating how the student implemented the solution relative to the lesson example and task.',
    },
    conceptCheck: {
      type: Type.STRING,
      description:
        'One clear sentence connecting what the student wrote back to the key concept taught in the worked example.',
    },
    suggestions: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
      description:
        'Between 0 and 3 short, concrete next steps or style improvements. Never spoil the complete solution if approved is false.',
    },
  },
  required: ['approved', 'verdictTitle', 'feedback', 'conceptCheck', 'suggestions'],
};

function getApiKey(): string | null {
  const key = (process.env.GEMINI_API_KEY || '').trim();
  if (!key || key === 'MY_GEMINI_API_KEY') {
    return null;
  }
  return key;
}

function getFirebaseProjectId(): string | null {
  const fromEnv = (process.env.FIREBASE_PROJECT_ID || '').trim();
  if (fromEnv && fromEnv !== 'remixed-project-id') {
    return fromEnv;
  }
  try {
    const cfgPath = path.resolve(__dirname, 'firebase-applet-config.json');
    if (fs.existsSync(cfgPath)) {
      const parsed = JSON.parse(fs.readFileSync(cfgPath, 'utf8')) as { projectId?: unknown };
      if (typeof parsed.projectId === 'string') {
        const id = parsed.projectId.trim();
        if (id && id !== 'remixed-project-id') {
          return id;
        }
      }
    }
  } catch {
    // Ignore unreadable Firebase config file
  }
  return null;
}

function getFirebaseAdminAuth(): Auth | null {
  const projectId = getFirebaseProjectId();
  if (!projectId) {
    return null;
  }
  const adminApp = getApps().length ? getApp() : initializeApp({ projectId });
  return getAuth(adminApp);
}

function getOwnerEmails(): string[] {
  const raw = (process.env.OWNER_EMAILS || '').trim();
  if (!raw) {
    return [];
  }
  const seen = new Set<string>();
  const owners: string[] = [];
  for (const part of raw.split(/[,;\s]+/)) {
    const normalized = part.trim().toLowerCase();
    if (normalized && normalized.includes('@') && !seen.has(normalized)) {
      seen.add(normalized);
      owners.push(normalized);
    }
  }
  return owners;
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

function hasNullByte(value: string): boolean {
  return value.indexOf('\u0000') !== -1;
}

function stripUnsafeControlChars(value: string, preserveNewlines = true): string {
  if (preserveNewlines) {
    return value.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '');
  }
  return value.replace(/[\u0000-\u001F\u007F]/g, ' ');
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function findUnexpectedKeys(obj: Record<string, unknown>, allowed: readonly string[]): string[] {
  const allowedSet = new Set(allowed);
  return Object.keys(obj).filter((key) => !allowedSet.has(key));
}

function validateSafeFilename(rawName: unknown): string {
  if (typeof rawName !== 'string') {
    throw new HttpValidationError(400, 'Uploaded filename is invalid.');
  }
  if (hasNullByte(rawName)) {
    throw new HttpValidationError(400, 'Uploaded filename contains invalid null bytes.');
  }
  const trimmed = stripUnsafeControlChars(rawName, false).trim();
  if (!trimmed || trimmed.length > MAX_FILENAME_CHARS) {
    throw new HttpValidationError(
      400,
      `Uploaded filename must be between 1 and ${MAX_FILENAME_CHARS} characters.`
    );
  }
  if (trimmed.includes('..') || trimmed.includes('/') || trimmed.includes('\\')) {
    throw new HttpValidationError(400, 'Uploaded filename contains invalid path characters.');
  }
  return trimmed;
}

function hasMagicBytes(buffer: Buffer, signature: number[], offset = 0): boolean {
  if (buffer.length < offset + signature.length) {
    return false;
  }
  for (let i = 0; i < signature.length; i++) {
    if (buffer[offset + i] !== signature[i]) {
      return false;
    }
  }
  return true;
}

function isZipSignature(buffer: Buffer): boolean {
  return (
    hasMagicBytes(buffer, [0x50, 0x4b, 0x03, 0x04]) ||
    hasMagicBytes(buffer, [0x50, 0x4b, 0x05, 0x06])
  );
}

function isWebpSignature(buffer: Buffer): boolean {
  return (
    hasMagicBytes(buffer, [0x52, 0x49, 0x46, 0x46], 0) &&
    hasMagicBytes(buffer, [0x57, 0x45, 0x42, 0x50], 8)
  );
}

async function readZipEntryTextBounded(entry: JSZip.JSZipObject, entryName: string): Promise<string> {
  const internalData = (entry as unknown as { _data?: { uncompressedSize?: number } })._data;
  const declaredSize = internalData?.uncompressedSize;
  if (typeof declaredSize === 'number' && declaredSize > MAX_ZIP_ENTRY_BYTES) {
    throw new HttpValidationError(413, `Document section "${entryName}" exceeds safe size limits.`);
  }
  const bytes = await entry.async('uint8array');
  if (bytes.byteLength > MAX_ZIP_ENTRY_BYTES) {
    throw new HttpValidationError(413, `Document section "${entryName}" exceeds safe size limits.`);
  }
  return stripUnsafeControlChars(Buffer.from(bytes).toString('utf8'), true);
}

async function extractPptxText(buffer: Buffer): Promise<string> {
  let zip: JSZip;
  try {
    zip = await JSZip.loadAsync(buffer);
  } catch {
    throw new HttpValidationError(400, 'Malformed or corrupted PowerPoint (.pptx) archive.');
  }

  const slideEntries = Object.keys(zip.files)
    .filter((name) => /^ppt\/slides\/slide\d+\.xml$/i.test(name))
    .sort((a, b) => {
      const numA = Number.parseInt(a.match(/slide(\d+)\.xml/i)?.[1] || '0', 10);
      const numB = Number.parseInt(b.match(/slide(\d+)\.xml/i)?.[1] || '0', 10);
      return numA - numB;
    });

  if (slideEntries.length === 0) {
    throw new HttpValidationError(400, 'This PowerPoint (.pptx) file contains no readable slides.');
  }
  if (slideEntries.length > MAX_PPTX_SLIDES) {
    throw new HttpValidationError(
      413,
      `PowerPoint presentation has too many slides (maximum ${MAX_PPTX_SLIDES}).`
    );
  }

  const sections: string[] = [];
  let totalChars = 0;
  for (const slidePath of slideEntries) {
    const slideNum = slidePath.match(/slide(\d+)\.xml/i)?.[1] || '?';
    const xml = await readZipEntryTextBounded(zip.files[slidePath], slidePath);
    const slideText = extractXmlTagText(
      xml,
      /<a:p\b[^>]*>([\s\S]*?)<\/a:p>/gi,
      /<a:t\b[^>]*>([\s\S]*?)<\/a:t>/gi
    );

    const notesPath = `ppt/notesSlides/notesSlide${slideNum}.xml`;
    let notesText = '';
    if (zip.files[notesPath]) {
      const notesXml = await readZipEntryTextBounded(zip.files[notesPath], notesPath);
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
      totalChars += combined.length;
      if (totalChars > MAX_EXTRACTED_TEXT_CHARS) {
        sections.push(combined.slice(0, Math.max(0, MAX_EXTRACTED_TEXT_CHARS - (totalChars - combined.length))));
        break;
      }
      sections.push(combined);
    }
  }

  const output = stripUnsafeControlChars(sections.join('\n\n'), true).trim();
  if (!output) {
    throw new HttpValidationError(
      400,
      'No text could be extracted from the PowerPoint slides. If the slides are scanned images, export the presentation as PDF and upload the PDF instead.'
    );
  }
  return output;
}

async function extractDocxText(buffer: Buffer): Promise<string> {
  let zip: JSZip;
  try {
    zip = await JSZip.loadAsync(buffer);
  } catch {
    throw new HttpValidationError(400, 'Malformed or corrupted Word (.docx) archive.');
  }
  const docFile = zip.files['word/document.xml'];
  if (!docFile) {
    throw new HttpValidationError(400, 'This Word (.docx) file does not contain a readable document body.');
  }
  const xml = await readZipEntryTextBounded(docFile, 'word/document.xml');
  const text = stripUnsafeControlChars(
    extractXmlTagText(
      xml,
      /<w:p\b[^>]*>([\s\S]*?)<\/w:p>/gi,
      /<w:t\b[^>]*>([\s\S]*?)<\/w:t>/gi
    ),
    true
  ).trim();
  if (!text) {
    throw new HttpValidationError(400, 'No readable text was found inside the .docx document.');
  }
  return text.length > MAX_EXTRACTED_TEXT_CHARS ? text.slice(0, MAX_EXTRACTED_TEXT_CHARS) : text;
}

async function extractOpenDocumentText(buffer: Buffer): Promise<string> {
  let zip: JSZip;
  try {
    zip = await JSZip.loadAsync(buffer);
  } catch {
    throw new HttpValidationError(400, 'Malformed or corrupted OpenDocument archive.');
  }
  const contentFile = zip.files['content.xml'];
  if (!contentFile) {
    throw new HttpValidationError(400, 'This OpenDocument file does not contain readable content.');
  }
  const xml = await readZipEntryTextBounded(contentFile, 'content.xml');
  const stripped = stripUnsafeControlChars(
    decodeXmlEntities(
      xml
        .replace(/<\/text:p>/gi, '\n')
        .replace(/<\/text:h>/gi, '\n')
        .replace(/<[^>]+>/g, ' ')
    ),
    true
  )
    .replace(/[ \t]+/g, ' ')
    .replace(/\n\s+/g, '\n')
    .trim();

  if (!stripped) {
    throw new HttpValidationError(400, 'No readable text was found in this OpenDocument file.');
  }
  return stripped.length > MAX_EXTRACTED_TEXT_CHARS
    ? stripped.slice(0, MAX_EXTRACTED_TEXT_CHARS)
    : stripped;
}

async function fileToGeminiPart(file: Express.Multer.File): Promise<Part> {
  const safeName = validateSafeFilename(file.originalname || '');
  const lowerName = safeName.toLowerCase();
  const ext = path.extname(lowerName);
  const mime = (file.mimetype || '').toLowerCase();

  if (!file.buffer || file.buffer.length === 0 || file.size === 0) {
    throw new HttpValidationError(400, 'The uploaded file is empty.');
  }
  if (file.buffer.length > MAX_UPLOAD_BYTES) {
    throw new HttpValidationError(413, 'File is too large. Maximum supported file size is 25 MB.');
  }

  if (ext === '.ppt' || ext === '.doc') {
    throw new HttpValidationError(
      400,
      `Legacy binary ${ext} files are not supported directly. Please save/export it as .pptx, .docx, or .pdf and upload again.`
    );
  }

  if (ext === '.pdf') {
    if (!hasMagicBytes(file.buffer, [0x25, 0x50, 0x44, 0x46, 0x2d])) {
      throw new HttpValidationError(400, 'Invalid or corrupted PDF file signature.');
    }
    return {
      inlineData: {
        mimeType: 'application/pdf',
        data: file.buffer.toString('base64'),
      },
    };
  }

  if (ext === '.png' || ext === '.jpg' || ext === '.jpeg' || ext === '.webp') {
    let resolvedMime = '';
    if (ext === '.png') {
      if (!hasMagicBytes(file.buffer, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) {
        throw new HttpValidationError(400, 'Invalid or corrupted PNG image signature.');
      }
      resolvedMime = 'image/png';
    } else if (ext === '.webp') {
      if (!isWebpSignature(file.buffer)) {
        throw new HttpValidationError(400, 'Invalid or corrupted WEBP image signature.');
      }
      resolvedMime = 'image/webp';
    } else {
      if (!hasMagicBytes(file.buffer, [0xff, 0xd8, 0xff])) {
        throw new HttpValidationError(400, 'Invalid or corrupted JPEG image signature.');
      }
      resolvedMime = 'image/jpeg';
    }

    return {
      inlineData: {
        mimeType: resolvedMime,
        data: file.buffer.toString('base64'),
      },
    };
  }

  if (ext === '.pptx') {
    if (!isZipSignature(file.buffer)) {
      throw new HttpValidationError(400, 'Invalid or corrupted PowerPoint (.pptx) file signature.');
    }
    const extracted = await extractPptxText(file.buffer);
    return {
      text: `Attached PowerPoint presentation (${safeName}):\n\n${extracted}`,
    };
  }

  if (ext === '.docx') {
    if (!isZipSignature(file.buffer)) {
      throw new HttpValidationError(400, 'Invalid or corrupted Word (.docx) file signature.');
    }
    const extracted = await extractDocxText(file.buffer);
    return {
      text: `Attached Word document (${safeName}):\n\n${extracted}`,
    };
  }

  if (ext === '.odp' || ext === '.odt') {
    if (!isZipSignature(file.buffer)) {
      throw new HttpValidationError(400, `Invalid or corrupted OpenDocument (${ext}) file signature.`);
    }
    const extracted = await extractOpenDocumentText(file.buffer);
    return {
      text: `Attached OpenDocument file (${safeName}):\n\n${extracted}`,
    };
  }

  if (ext === '.txt' || ext === '.md' || ext === '.csv' || ext === '.json') {
    if (file.buffer.length > MAX_TEXT_FILE_BYTES) {
      throw new HttpValidationError(413, 'Text study files cannot exceed 5 MB.');
    }
    if (file.buffer.includes(0x00)) {
      throw new HttpValidationError(400, 'Malformed text file: binary null bytes are not allowed.');
    }
    const decoded = file.buffer.toString('utf8');
    if (decoded.includes('\uFFFD')) {
      throw new HttpValidationError(400, 'Text file must be valid UTF-8 encoded text.');
    }
    const textContent = stripUnsafeControlChars(decoded, true).replace(/^\uFEFF/, '').trim();
    if (!textContent) {
      throw new HttpValidationError(400, 'The uploaded text file is empty.');
    }
    if (ext === '.json') {
      try {
        JSON.parse(textContent);
      } catch {
        throw new HttpValidationError(400, 'Malformed JSON study file.');
      }
    }
    const clippedText =
      textContent.length > MAX_EXTRACTED_TEXT_CHARS
        ? textContent.slice(0, MAX_EXTRACTED_TEXT_CHARS)
        : textContent;
    return {
      text: `Attached study file (${safeName}):\n\n${clippedText}`,
    };
  }

  throw new HttpValidationError(
    400,
    `Unsupported file type (${ext || mime || 'unknown'}). Upload a PDF, PowerPoint (.pptx), Word (.docx), text/Markdown (.txt, .md), or slide image (.png, .jpg, .webp).`
  );
}

function cleanCell(value: unknown, maxLen = 1500): string {
  const cleaned = stripUnsafeControlChars(String(value ?? ''), false)
    .replace(/[\r\n]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return cleaned.length > maxLen ? cleaned.slice(0, maxLen) : cleaned;
}

function csvEscapeCell(value: unknown, maxLen = 1500): string {
  const cleaned = cleanCell(value, maxLen).replace(/"/g, '""');
  return `"${cleaned}"`;
}

function sanitizeFilename(raw: string | undefined, csvType: 'quiz' | 'flashcards'): string {
  const fallback = csvType === 'flashcards' ? 'flashcards.csv' : 'quiz.csv';
  if (!raw) {
    return fallback;
  }
  const base = stripUnsafeControlChars(raw, false)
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
    const question = cleanCell(item?.question, 1000);
    const optionA = cleanCell(item?.option_a, 500);
    const optionB = cleanCell(item?.option_b, 500);
    const optionC = cleanCell(item?.option_c, 500);
    const optionD = cleanCell(item?.option_d, 500);
    const answerRaw = cleanCell(item?.correct_answer, 8).toLowerCase();
    const explanation = cleanCell(item?.explanation, 1500);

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
        csvEscapeCell(q.question, 1000),
        csvEscapeCell(q.option_a, 500),
        csvEscapeCell(q.option_b, 500),
        csvEscapeCell(q.option_c, 500),
        csvEscapeCell(q.option_d, 500),
        csvEscapeCell(q.correct_answer, 8),
        csvEscapeCell(q.explanation, 1500),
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
    const front = cleanCell(item?.front, 1000);
    const back = cleanCell(item?.back, 1500);
    let hint = cleanCell(item?.hint, 1500);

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
      [
        csvEscapeCell(card.front, 1000),
        csvEscapeCell(card.back, 1500),
        csvEscapeCell(card.hint, 1500),
      ].join(',')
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

function parseHistoryStrict(rawHistory: unknown): ChatHistoryEntry[] {
  if (rawHistory === undefined || rawHistory === null || rawHistory === '') {
    return [];
  }
  if (typeof rawHistory !== 'string') {
    throw new HttpValidationError(400, 'Invalid chat history format.');
  }
  const trimmed = rawHistory.trim();
  if (!trimmed) {
    return [];
  }
  if (trimmed.length > MAX_HISTORY_JSON_CHARS) {
    throw new HttpValidationError(
      413,
      `Chat history payload exceeds maximum size (${MAX_HISTORY_JSON_CHARS} characters).`
    );
  }
  if (hasNullByte(trimmed)) {
    throw new HttpValidationError(400, 'Chat history contains invalid null bytes.');
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(trimmed);
  } catch {
    throw new HttpValidationError(400, 'Malformed JSON in chat history.');
  }

  if (!Array.isArray(parsed)) {
    throw new HttpValidationError(400, 'Chat history must be a JSON array.');
  }
  if (parsed.length > MAX_HISTORY_ITEMS) {
    throw new HttpValidationError(
      400,
      `Chat history exceeds maximum length of ${MAX_HISTORY_ITEMS} messages.`
    );
  }

  const validated: ChatHistoryEntry[] = [];
  for (let i = 0; i < parsed.length; i++) {
    const entry = parsed[i];
    if (!isPlainObject(entry)) {
      throw new HttpValidationError(400, `Chat history item #${i + 1} is malformed.`);
    }
    const unexpected = findUnexpectedKeys(entry, ['role', 'text']);
    if (unexpected.length > 0) {
      throw new HttpValidationError(400, `Chat history item #${i + 1} has unexpected fields.`);
    }
    if (entry.role !== 'user' && entry.role !== 'model') {
      throw new HttpValidationError(400, `Chat history item #${i + 1} has an invalid role.`);
    }
    if (typeof entry.text !== 'string' || hasNullByte(entry.text)) {
      throw new HttpValidationError(400, `Chat history item #${i + 1} has invalid text.`);
    }
    const cleanedText = stripUnsafeControlChars(entry.text, true).trim();
    if (!cleanedText || cleanedText.length > MAX_HISTORY_ENTRY_CHARS) {
      throw new HttpValidationError(
        400,
        `Chat history item #${i + 1} text must be between 1 and ${MAX_HISTORY_ENTRY_CHARS} characters.`
      );
    }
    validated.push({ role: entry.role, text: cleanedText });
  }
  return validated;
}

function parseConvertRequestFields(body: unknown): {
  message: string;
  targetMode: 'quiz' | 'flashcards' | 'auto';
  targetLang: 'en' | 'sq' | 'auto';
  targetCount: number;
  clientPromptTemplate: string;
  history: ChatHistoryEntry[];
} {
  const safeBody = isPlainObject(body) ? body : {};
  const unexpected = findUnexpectedKeys(safeBody, [
    'message',
    'mode',
    'language',
    'count',
    'promptTemplate',
    'history',
  ]);
  if (unexpected.length > 0) {
    throw new HttpValidationError(400, `Unexpected request field(s): ${unexpected.join(', ')}.`);
  }

  let message = '';
  if (safeBody.message !== undefined && safeBody.message !== null) {
    if (typeof safeBody.message !== 'string') {
      throw new HttpValidationError(400, 'Message must be a text string.');
    }
    if (hasNullByte(safeBody.message)) {
      throw new HttpValidationError(400, 'Message contains invalid null bytes.');
    }
    message = stripUnsafeControlChars(safeBody.message, true).trim();
    if (message.length > MAX_MESSAGE_CHARS) {
      throw new HttpValidationError(
        413,
        `Message is too long. Maximum allowed is ${MAX_MESSAGE_CHARS} characters.`
      );
    }
  }

  let targetMode: 'quiz' | 'flashcards' | 'auto' = 'quiz';
  if (safeBody.mode !== undefined && safeBody.mode !== null && safeBody.mode !== '') {
    if (
      typeof safeBody.mode !== 'string' ||
      (safeBody.mode !== 'quiz' && safeBody.mode !== 'flashcards' && safeBody.mode !== 'auto')
    ) {
      throw new HttpValidationError(400, 'Invalid conversion mode. Must be "quiz", "flashcards", or "auto".');
    }
    targetMode = safeBody.mode;
  }

  let targetLang: 'en' | 'sq' | 'auto' = 'en';
  if (safeBody.language !== undefined && safeBody.language !== null && safeBody.language !== '') {
    if (
      typeof safeBody.language !== 'string' ||
      (safeBody.language !== 'en' && safeBody.language !== 'sq' && safeBody.language !== 'auto')
    ) {
      throw new HttpValidationError(400, 'Invalid language selection. Must be "en", "sq", or "auto".');
    }
    targetLang = safeBody.language;
  }

  let targetCount = 30;
  if (safeBody.count !== undefined && safeBody.count !== null && safeBody.count !== '') {
    const countStr = typeof safeBody.count === 'string' || typeof safeBody.count === 'number'
      ? String(safeBody.count).trim()
      : '';
    if (!/^\d{1,3}$/.test(countStr)) {
      throw new HttpValidationError(400, 'Question/card count must be a whole number between 5 and 50.');
    }
    const countParsed = Number.parseInt(countStr, 10);
    if (countParsed < 5 || countParsed > MAX_ITEMS) {
      throw new HttpValidationError(400, 'Question/card count must be between 5 and 50.');
    }
    targetCount = countParsed;
  }

  let clientPromptTemplate = '';
  if (safeBody.promptTemplate !== undefined && safeBody.promptTemplate !== null) {
    if (typeof safeBody.promptTemplate !== 'string') {
      throw new HttpValidationError(400, 'promptTemplate must be a text string.');
    }
    if (hasNullByte(safeBody.promptTemplate)) {
      throw new HttpValidationError(400, 'promptTemplate contains invalid null bytes.');
    }
    clientPromptTemplate = stripUnsafeControlChars(safeBody.promptTemplate, true).trim();
    if (clientPromptTemplate.length > MAX_PROMPT_TEMPLATE_CHARS) {
      throw new HttpValidationError(
        413,
        `promptTemplate is too long. Maximum allowed is ${MAX_PROMPT_TEMPLATE_CHARS} characters.`
      );
    }
  }

  const history = parseHistoryStrict(safeBody.history);

  return {
    message,
    targetMode,
    targetLang,
    targetCount,
    clientPromptTemplate,
    history,
  };
}

function validateCourseStringField(
  value: unknown,
  label: string,
  maxLen: number,
  required = false
): string {
  if (value === undefined || value === null) {
    if (required) throw new HttpValidationError(400, `${label} is required.`);
    return '';
  }
  if (typeof value !== 'string') {
    throw new HttpValidationError(400, `${label} must be a string.`);
  }
  if (hasNullByte(value)) {
    throw new HttpValidationError(400, `${label} contains invalid null bytes.`);
  }
  const cleaned = stripUnsafeControlChars(value, true);
  if (required && !cleaned.trim()) {
    throw new HttpValidationError(400, `${label} cannot be empty.`);
  }
  if (cleaned.length > maxLen) {
    throw new HttpValidationError(413, `${label} exceeds maximum length (${maxLen} characters).`);
  }
  return cleaned;
}

interface ParsedLessonContext {
  courseTitle: string;
  lessonTitle: string;
  language: 'python' | 'javascript';
  explanation: string;
  exampleCode: string;
  task: string;
  functionName: string;
  userCode: string;
  uiLang: 'en' | 'sq';
}

function parseLessonContextPayload(raw: unknown): ParsedLessonContext {
  if (!isPlainObject(raw)) {
    throw new HttpValidationError(400, 'Lesson context object is required.');
  }
  const unexpected = findUnexpectedKeys(raw, [
    'courseTitle',
    'lessonTitle',
    'language',
    'explanation',
    'exampleCode',
    'task',
    'functionName',
    'userCode',
    'uiLang',
  ]);
  if (unexpected.length > 0) {
    throw new HttpValidationError(400, `Unexpected lesson context field(s): ${unexpected.join(', ')}.`);
  }
  const rawLang = raw.language;
  if (rawLang !== 'python' && rawLang !== 'javascript') {
    throw new HttpValidationError(400, 'Language must be "python" or "javascript".');
  }
  const uiLang = raw.uiLang === 'sq' ? 'sq' : 'en';

  return {
    courseTitle: validateCourseStringField(raw.courseTitle, 'courseTitle', 200),
    lessonTitle: validateCourseStringField(raw.lessonTitle, 'lessonTitle', 240, true),
    language: rawLang,
    explanation: validateCourseStringField(raw.explanation, 'explanation', MAX_LESSON_FIELD_CHARS),
    exampleCode: validateCourseStringField(raw.exampleCode, 'exampleCode', MAX_LESSON_FIELD_CHARS),
    task: validateCourseStringField(raw.task, 'task', MAX_LESSON_FIELD_CHARS, true),
    functionName: validateCourseStringField(raw.functionName, 'functionName', 100, true),
    userCode: validateCourseStringField(raw.userCode, 'userCode', MAX_CODE_CHARS),
    uiLang,
  };
}

function extractGeminiError(err: unknown): { status: number; message: string } {
  if (err instanceof HttpValidationError) {
    return {
      status: err.status,
      message: err.message,
    };
  }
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

type RateLimitedRequest = Request & { rateLimit?: RateLimitInfo };

function getRetryAfterSeconds(req: RateLimitedRequest, fallbackSeconds = 900): number {
  const resetTime = req.rateLimit?.resetTime;
  if (resetTime instanceof Date) {
    const diffSec = Math.ceil((resetTime.getTime() - Date.now()) / 1000);
    if (Number.isFinite(diffSec) && diffSec > 0) {
      return diffSec;
    }
  }
  return fallbackSeconds;
}

function formatRetryDuration(seconds: number): string {
  if (seconds < 60) {
    return `${seconds} second${seconds === 1 ? '' : 's'}`;
  }
  const minutes = Math.ceil(seconds / 60);
  return `${minutes} minute${minutes === 1 ? '' : 's'}`;
}

function handleLoginAttempt(req: RateLimitedRequest, res: Response): void {
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed. Use POST for login attempts.' });
    return;
  }

  const body = req.body;
  if (body !== undefined && !isPlainObject(body)) {
    res.status(400).json({ error: 'Invalid login payload.' });
    return;
  }

  const safeBody = isPlainObject(body) ? body : {};
  const unexpected = findUnexpectedKeys(safeBody, ['provider', 'context']);
  if (unexpected.length > 0) {
    res.status(400).json({ error: `Unexpected field(s) in login request: ${unexpected.join(', ')}.` });
    return;
  }

  const rawProvider = safeBody.provider;
  const rawContext = safeBody.context;

  if (rawProvider !== undefined && rawProvider !== 'google') {
    res.status(400).json({ error: 'Invalid authentication provider. Only "google" is supported.' });
    return;
  }
  if (rawContext !== undefined && rawContext !== 'user' && rawContext !== 'admin') {
    res.status(400).json({ error: 'Invalid login context. Must be "user" or "admin".' });
    return;
  }
  if (req.path.includes('admin-login') && rawContext === 'user') {
    res.status(400).json({ error: 'Invalid context for admin login route.' });
    return;
  }

  const provider = 'google';
  const context =
    rawContext === 'admin' || req.path.includes('admin-login') ? 'admin' : 'user';
  const remainingAttempts =
    typeof req.rateLimit?.remaining === 'number'
      ? Math.max(0, req.rateLimit.remaining)
      : LOGIN_MAX_ATTEMPTS - 1;

  res.json({
    allowed: true,
    provider,
    context,
    maxAttempts: LOGIN_MAX_ATTEMPTS,
    windowMinutes: 15,
    remainingAttempts,
  });
}

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  const globalEndpointLimiter = rateLimit({
    windowMs: RATE_LIMIT_WINDOW_MS,
    limit: GLOBAL_MAX_REQUESTS,
    standardHeaders: 'draft-7',
    legacyHeaders: true,
    handler: (req: Request, res: Response) => {
      const retryAfterSeconds = getRetryAfterSeconds(req as RateLimitedRequest);
      if (req.path.startsWith('/api/') || req.path === '/login') {
        res.status(429).json({
          error: `Too many requests. Please try again in ${formatRetryDuration(retryAfterSeconds)}.`,
          code: 'RATE_LIMIT_EXCEEDED',
          retryAfterSeconds,
        });
        return;
      }
      res
        .status(429)
        .type('text/plain')
        .send(`Too many requests. Please try again in ${formatRetryDuration(retryAfterSeconds)}.`);
    },
  });

  const apiLimiter = rateLimit({
    windowMs: RATE_LIMIT_WINDOW_MS,
    limit: API_MAX_REQUESTS,
    standardHeaders: 'draft-7',
    legacyHeaders: true,
    handler: (req: Request, res: Response) => {
      const retryAfterSeconds = getRetryAfterSeconds(req as RateLimitedRequest);
      res.status(429).json({
        error: `Too many API requests. Please try again in ${formatRetryDuration(retryAfterSeconds)}.`,
        code: 'API_RATE_LIMIT_EXCEEDED',
        retryAfterSeconds,
      });
    },
  });

  const geminiLimiter = rateLimit({
    windowMs: RATE_LIMIT_WINDOW_MS,
    limit: GEMINI_MAX_REQUESTS,
    standardHeaders: 'draft-7',
    legacyHeaders: true,
    handler: (req: Request, res: Response) => {
      const retryAfterSeconds = getRetryAfterSeconds(req as RateLimitedRequest);
      res.status(429).json({
        error: `Too many AI conversion requests. Please try again in ${formatRetryDuration(retryAfterSeconds)}.`,
        code: 'AI_RATE_LIMIT_EXCEEDED',
        retryAfterSeconds,
      });
    },
  });

  const loginLimiter = rateLimit({
    windowMs: RATE_LIMIT_WINDOW_MS,
    limit: LOGIN_MAX_ATTEMPTS,
    standardHeaders: 'draft-7',
    legacyHeaders: true,
    handler: (req: Request, res: Response) => {
      const retryAfterSeconds = getRetryAfterSeconds(req as RateLimitedRequest);
      res.status(429).json({
        error: `Too many login attempts. Maximum ${LOGIN_MAX_ATTEMPTS} attempts per 15 minutes allowed. Please try again in ${formatRetryDuration(retryAfterSeconds)}.`,
        code: 'LOGIN_RATE_LIMIT_EXCEEDED',
        retryAfterSeconds,
        maxAttempts: LOGIN_MAX_ATTEMPTS,
        windowMinutes: 15,
      });
    },
  });

  const courseUploadLimiter = rateLimit({
    windowMs: RATE_LIMIT_WINDOW_MS,
    limit: COURSE_UPLOAD_MAX_REQUESTS,
    standardHeaders: 'draft-7',
    legacyHeaders: true,
    handler: (req: Request, res: Response) => {
      const retryAfterSeconds = getRetryAfterSeconds(req as RateLimitedRequest);
      res.status(429).json({
        error: `Too many course uploads (max ${COURSE_UPLOAD_MAX_REQUESTS} per 15 minutes). Please try again in ${formatRetryDuration(retryAfterSeconds)}.`,
        code: 'COURSE_UPLOAD_RATE_LIMIT_EXCEEDED',
        retryAfterSeconds,
      });
    },
  });

  const courseAiLimiter = rateLimit({
    windowMs: RATE_LIMIT_WINDOW_MS,
    limit: COURSE_AI_MAX_REQUESTS,
    standardHeaders: 'draft-7',
    legacyHeaders: true,
    handler: (req: Request, res: Response) => {
      const retryAfterSeconds = getRetryAfterSeconds(req as RateLimitedRequest);
      res.status(429).json({
        error: `Too many AI review or tutor requests. Please try again in ${formatRetryDuration(retryAfterSeconds)}.`,
        code: 'COURSE_AI_RATE_LIMIT_EXCEEDED',
        retryAfterSeconds,
      });
    },
  });

  app.use(globalEndpointLimiter);
  app.use(express.json({ limit: MAX_JSON_BYTES }));
  app.use('/api', apiLimiter);

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({
      ok: true,
      geminiConfigured: Boolean(getApiKey()),
      ownersConfigured: getOwnerEmails().length > 0,
      model: GEMINI_MODEL,
    });
  });

  app.all(['/api/auth/login', '/api/auth/admin-login', '/api/login'], loginLimiter, handleLoginAttempt);
  app.post('/login', loginLimiter, handleLoginAttempt);

  app.post('/api/auth/admin-check', async (req: Request, res: Response) => {
    const authHeader = req.headers.authorization;
    if (typeof authHeader !== 'string' || !authHeader.startsWith('Bearer ')) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    const idToken = authHeader.slice('Bearer '.length).trim();
    if (
      !idToken ||
      idToken.length < 20 ||
      idToken.length > MAX_ID_TOKEN_CHARS ||
      /[\s\u0000-\u001F\u007F]/.test(idToken)
    ) {
      res.status(401).json({ error: 'Malformed authentication token.' });
      return;
    }

    const adminAuth = getFirebaseAdminAuth();
    if (!adminAuth) {
      res.status(503).json({
        error: 'Firebase project configuration is missing on the server.',
      });
      return;
    }

    try {
      const decoded = await adminAuth.verifyIdToken(idToken);
      const email = typeof decoded.email === 'string' ? decoded.email.trim().toLowerCase() : '';
      const emailVerified = Boolean(decoded.email_verified);
      const ownerEmails = getOwnerEmails();
      const ownersConfigured = ownerEmails.length > 0;
      const isOwner = Boolean(emailVerified && email && ownerEmails.includes(email));

      res.json({
        signedIn: true,
        emailVerified,
        isOwner,
        ownersConfigured,
        ownerEmails: isOwner ? ownerEmails : [],
        email,
        uid: decoded.uid,
      });
    } catch {
      res.status(401).json({ error: 'Invalid or expired authentication token.' });
    }
  });

  app.post('/api/courses/upload-gate', courseUploadLimiter, async (req: Request, res: Response) => {
    const authHeader = req.headers.authorization;
    if (typeof authHeader !== 'string' || !authHeader.startsWith('Bearer ')) {
      res.status(401).json({ error: 'Authentication required for course uploads.' });
      return;
    }
    const idToken = authHeader.slice('Bearer '.length).trim();
    if (
      !idToken ||
      idToken.length < 20 ||
      idToken.length > MAX_ID_TOKEN_CHARS ||
      /[\s\u0000-\u001F\u007F]/.test(idToken)
    ) {
      res.status(401).json({ error: 'Malformed authentication token.' });
      return;
    }

    const adminAuth = getFirebaseAdminAuth();
    if (adminAuth) {
      try {
        const decoded = await adminAuth.verifyIdToken(idToken);
        if (!decoded.email_verified) {
          res.status(403).json({ error: 'A verified email is required for course uploads.' });
          return;
        }
      } catch {
        res.status(401).json({ error: 'Invalid or expired authentication token.' });
        return;
      }
    }

    const safeBody = isPlainObject(req.body) ? req.body : {};
    const rawCount = Number(safeBody.lessonCount ?? 0);
    if (!Number.isInteger(rawCount) || rawCount < 1 || rawCount > 500) {
      res.status(400).json({ error: 'Lesson count must be an integer between 1 and 500.' });
      return;
    }

    const rlReq = req as RateLimitedRequest;
    res.json({
      allowed: true,
      maxUploadsPerWindow: COURSE_UPLOAD_MAX_REQUESTS,
      remainingUploads:
        typeof rlReq.rateLimit?.remaining === 'number'
          ? Math.max(0, rlReq.rateLimit.remaining)
          : COURSE_UPLOAD_MAX_REQUESTS - 1,
    });
  });

  app.post('/api/courses/ai-review', courseAiLimiter, async (req: Request, res: Response) => {
    try {
      const body = isPlainObject(req.body) ? req.body : null;
      if (!body) {
        res.status(400).json({ error: 'Invalid JSON request payload.' });
        return;
      }
      const unexpected = findUnexpectedKeys(body, ['lesson', 'testSummary', 'allTestsPassed', 'stdout', 'runtimeError']);
      if (unexpected.length > 0) {
        res.status(400).json({ error: `Unexpected request field(s): ${unexpected.join(', ')}.` });
        return;
      }

      const lesson = parseLessonContextPayload(body.lesson);
      if (!lesson.userCode.trim()) {
        res.status(400).json({ error: 'Write some code in the editor before requesting an AI review.' });
        return;
      }

      const allTestsPassed = Boolean(body.allTestsPassed);
      const testSummary = validateCourseStringField(body.testSummary, 'testSummary', 4000);
      const stdout = validateCourseStringField(body.stdout, 'stdout', 2000);
      const runtimeError = validateCourseStringField(body.runtimeError, 'runtimeError', 2000);

      const ai = createGeminiClient();
      if (!ai) {
        res.status(503).json({
          error: 'GEMINI_API_KEY is not configured yet. Add your Gemini API key in Settings > Secrets and retry.',
        });
        return;
      }

      const langDirective =
        lesson.uiLang === 'sq'
          ? 'Write all text fields (verdictTitle, feedback, conceptCheck, suggestions) in clear, natural Albanian (Shqip), keeping code identifiers and keywords in English.'
          : 'Write all text fields (verdictTitle, feedback, conceptCheck, suggestions) in clear, encouraging English.';

      const systemInstruction = [
        'You are the QUIZZARD AI Code Reviewer, a friendly and thorough programming instructor.',
        'Your job is to inspect a student\'s implementation of a coding lesson after they learned the worked example.',
        'Evaluate:',
        '1. Does the code genuinely implement the requested function and solve the task using general logic (NOT hardcoding specific test inputs/outputs or returning dummy constants)?',
        '2. Does it apply the concept introduced in the worked example cleanly and accurately?',
        '3. Set `approved: true` ONLY when BOTH: (a) all automated tests passed (`allTestsPassed === true`) AND (b) the implementation is genuine, general, and free of cheating/hardcoding or glaring logic flaws.',
        '4. If `allTestsPassed` is false OR if the student hardcoded test answers / left `pass` / missed a key requirement from the task, set `approved: false` and give constructive, specific guidance WITHOUT pasting the complete final answer.',
        langDirective,
        'Keep `feedback` concise (2-4 sentences) and `suggestions` to 0-3 short actionable bullet strings.',
      ].join('\n');

      const reviewPrompt = [
        `Course: ${lesson.courseTitle || 'Coding Course'} (${lesson.language})`,
        `Lesson: ${lesson.lessonTitle}`,
        `Expected function name: ${lesson.functionName}`,
        '',
        '--- LESSON EXPLANATION ---',
        lesson.explanation || '(none)',
        '',
        '--- WORKED EXAMPLE THE STUDENT STUDIED ---',
        lesson.exampleCode || '(none)',
        '',
        '--- ASSIGNED TASK ---',
        lesson.task,
        '',
        '--- STUDENT IMPLEMENTATION ---',
        lesson.userCode,
        '',
        '--- AUTOMATED TEST RUN ---',
        `All tests passed: ${allTestsPassed ? 'YES' : 'NO'}`,
        runtimeError ? `Runtime/Syntax error: ${runtimeError}` : 'Runtime/Syntax error: none',
        stdout ? `Captured output:\n${stdout}` : 'Captured output: (none)',
        testSummary ? `Test details:\n${testSummary}` : 'Test details: (not run yet)',
      ].join('\n');

      const response = await ai.models.generateContent({
        model: GEMINI_MODEL,
        contents: reviewPrompt,
        config: {
          systemInstruction,
          responseMimeType: 'application/json',
          responseSchema: CODE_REVIEW_SCHEMA,
        },
      });

      const rawText = (response.text ?? '').trim();
      if (!rawText) {
        res.status(502).json({ error: 'Gemini returned an empty code review. Please try again.' });
        return;
      }

      const parsed = JSON.parse(rawText) as {
        approved?: unknown;
        verdictTitle?: unknown;
        feedback?: unknown;
        conceptCheck?: unknown;
        suggestions?: unknown;
      };

      const approved = Boolean(parsed.approved) && allTestsPassed;
      const verdictTitle = cleanCell(parsed.verdictTitle, 140) || (approved ? 'Implementation approved!' : 'Needs a quick fix');
      const feedback = validateCourseStringField(
        typeof parsed.feedback === 'string' ? parsed.feedback : '',
        'feedback',
        2000
      ).trim() || 'Review completed.';
      const conceptCheck = cleanCell(parsed.conceptCheck, 400);
      const suggestions = Array.isArray(parsed.suggestions)
        ? parsed.suggestions
            .filter((item): item is string => typeof item === 'string')
            .map((item) => cleanCell(item, 320))
            .filter(Boolean)
            .slice(0, 3)
        : [];

      res.json({
        approved,
        verdictTitle,
        feedback,
        conceptCheck,
        suggestions,
      });
    } catch (err) {
      const mapped = extractGeminiError(err);
      res.status(mapped.status).json({ error: mapped.message });
    }
  });

  app.post('/api/courses/ai-chat', courseAiLimiter, async (req: Request, res: Response) => {
    try {
      const body = isPlainObject(req.body) ? req.body : null;
      if (!body) {
        res.status(400).json({ error: 'Invalid JSON request payload.' });
        return;
      }
      const unexpected = findUnexpectedKeys(body, ['message', 'history', 'lesson', 'latestStatus']);
      if (unexpected.length > 0) {
        res.status(400).json({ error: `Unexpected request field(s): ${unexpected.join(', ')}.` });
        return;
      }

      const message = validateCourseStringField(body.message, 'message', 2000, true).trim();
      const lesson = parseLessonContextPayload(body.lesson);
      const latestStatus = validateCourseStringField(body.latestStatus, 'latestStatus', 2000);

      // Validate multi-turn history array directly
      const rawHistory = body.history;
      const history: ChatHistoryEntry[] = [];
      if (rawHistory !== undefined && rawHistory !== null) {
        if (!Array.isArray(rawHistory)) {
          throw new HttpValidationError(400, 'Chat history must be an array.');
        }
        if (rawHistory.length > MAX_HISTORY_ITEMS) {
          throw new HttpValidationError(400, `Chat history cannot exceed ${MAX_HISTORY_ITEMS} messages.`);
        }
        for (let i = 0; i < rawHistory.length; i += 1) {
          const item = rawHistory[i];
          if (!isPlainObject(item)) {
            throw new HttpValidationError(400, `History item #${i + 1} is invalid.`);
          }
          const extra = findUnexpectedKeys(item, ['role', 'text']);
          if (extra.length > 0) {
            throw new HttpValidationError(400, `History item #${i + 1} contains unexpected fields.`);
          }
          if (item.role !== 'user' && item.role !== 'model') {
            throw new HttpValidationError(400, `History item #${i + 1} has an invalid role.`);
          }
          const text = validateCourseStringField(item.text, `history[${i}].text`, 3000, true).trim();
          history.push({ role: item.role, text });
        }
      }

      const ai = createGeminiClient();
      if (!ai) {
        res.status(503).json({
          error: 'GEMINI_API_KEY is not configured yet. Add your Gemini API key in Settings > Secrets and retry.',
        });
        return;
      }

      const langDirective =
        lesson.uiLang === 'sq'
          ? 'Reply in clear, friendly Albanian (Shqip), keeping code snippets and identifiers in English.'
          : 'Reply in clear, friendly English.';

      const systemInstruction = [
        'You are the QUIZZARD AI Coding Tutor, a patient, encouraging computer science mentor embedded inside an interactive coding lesson.',
        'Your role:',
        '- Help the student understand the worked example first (break it down line by line if asked).',
        '- Guide them as they write their own solution to the task, using their live editor code and test results below.',
        '- Explain errors clearly, give small focused hints, and encourage good coding practices.',
        '- Do NOT immediately hand over the complete final solution unless the student explicitly asks for it after trying.',
        '- Keep responses concise, structured with short paragraphs or bullet points, and easy to scan inside a chat panel.',
        langDirective,
        '',
        '=== CURRENT LESSON CONTEXT ===',
        `Course: ${lesson.courseTitle || 'Coding Course'} (${lesson.language})`,
        `Lesson: ${lesson.lessonTitle}`,
        `Function to write: ${lesson.functionName}`,
        `Explanation:\n${lesson.explanation || '(none)'}`,
        `Worked Example:\n${lesson.exampleCode || '(none)'}`,
        `Task:\n${lesson.task}`,
        `Student's Current Editor Code:\n${lesson.userCode || '(empty)'}`,
        latestStatus ? `Latest Test / AI Review Status:\n${latestStatus}` : '',
      ]
        .filter(Boolean)
        .join('\n');

      const chat = ai.chats.create({
        model: GEMINI_MODEL,
        history: history.map((entry) => ({
          role: entry.role,
          parts: [{ text: entry.text }],
        })),
        config: {
          systemInstruction,
        },
      });

      const response = await chat.sendMessage({ message });
      const reply = (response.text ?? '').trim();
      if (!reply) {
        res.status(502).json({ error: 'The AI tutor returned an empty reply. Please try again.' });
        return;
      }

      res.json({ reply });
    } catch (err) {
      const mapped = extractGeminiError(err);
      res.status(mapped.status).json({ error: mapped.message });
    }
  });

  app.post('/api/gemini/convert', geminiLimiter, (req: Request, res: Response) => {
    upload.single('file')(req, res, async (uploadErr: unknown) => {
      if (uploadErr) {
        if (uploadErr instanceof multer.MulterError) {
          if (uploadErr.code === 'LIMIT_FILE_SIZE') {
            res.status(413).json({ error: 'File is too large. Maximum supported file size is 25 MB.' });
            return;
          }
          if (uploadErr.code === 'LIMIT_FIELD_VALUE' || uploadErr.code === 'LIMIT_FIELD_COUNT' || uploadErr.code === 'LIMIT_PART_COUNT') {
            res.status(413).json({ error: 'Request form fields exceed allowed size or count limits.' });
            return;
          }
          res.status(400).json({ error: uploadErr.message || 'Malformed multipart file upload.' });
          return;
        }
        const msg = uploadErr instanceof Error ? uploadErr.message : 'File upload failed.';
        res.status(400).json({ error: msg });
        return;
      }

      let validatedFields: ReturnType<typeof parseConvertRequestFields>;
      try {
        validatedFields = parseConvertRequestFields(req.body);
      } catch (err) {
        const mapped = extractGeminiError(err);
        res.status(mapped.status).json({ error: mapped.message });
        return;
      }

      const {
        message,
        targetMode,
        targetLang,
        targetCount,
        clientPromptTemplate,
        history,
      } = validatedFields;
      const uploadedFile = req.file;

      if (!uploadedFile && !message) {
        res.status(400).json({
          error: 'Please upload a study file (PDF, PPTX, DOCX, TXT, or image) or enter a prompt.',
        });
        return;
      }

      const currentParts: Part[] = [];
      if (uploadedFile) {
        try {
          currentParts.push(await fileToGeminiPart(uploadedFile));
        } catch (err) {
          const mapped = extractGeminiError(err);
          res.status(mapped.status).json({ error: mapped.message });
          return;
        }
      }

      const ai = createGeminiClient();
      if (!ai) {
        res.status(503).json({
          error:
            'GEMINI_API_KEY is not configured yet. Add your Gemini API key in Settings > Secrets and retry.',
        });
        return;
      }

      try {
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
        const reply = cleanCell(parsed.reply, 1000) || 'Conversion complete.';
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

  app.use('/api', (_req: Request, res: Response) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  app.use((err: unknown, req: Request, res: Response, next: NextFunction) => {
    const errObj = err as { type?: string; status?: number; statusCode?: number } | null;
    if (errObj?.type === 'entity.too.large' || errObj?.status === 413 || errObj?.statusCode === 413) {
      res.status(413).json({ error: 'Request payload is too large.' });
      return;
    }
    if (errObj?.type === 'entity.parse.failed' || (err instanceof SyntaxError && 'body' in errObj!)) {
      res.status(400).json({ error: 'Malformed JSON request body.' });
      return;
    }
    if (req.path.startsWith('/api/') || req.path === '/login') {
      res.status(400).json({ error: 'Invalid or malformed request.' });
      return;
    }
    next(err);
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
      if (
        (candidate === distPath || candidate.startsWith(distPath + path.sep)) &&
        fs.existsSync(candidate) &&
        fs.statSync(candidate).isFile()
      ) {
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
