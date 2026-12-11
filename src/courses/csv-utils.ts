import Papa from 'papaparse';
import {
  COURSE_LIMITS,
  FUNCTION_NAME_REGEX,
  type CourseCsvParseResult,
  type CourseCsvRowDraft,
  type CourseLessonRecord,
  type LessonTestCase,
} from './types';

export const COURSE_CSV_COLUMNS = [
  'lesson_order',
  'title',
  'explanation',
  'example_code',
  'task',
  'starter_code',
  'function_name',
  'tests',
  'hint',
  'solution',
] as const;

function utf8ByteLength(value: string): number {
  return new TextEncoder().encode(value).length;
}

/**
 * Splits a string on a single-character separator (like "|") while respecting
 * JSON double-quoted strings and nested brackets/braces.
 */
function splitOutsideJson(input: string, separator: string): string[] {
  const parts: string[] = [];
  let current = '';
  let inString = false;
  let escaped = false;
  let depth = 0;

  for (let i = 0; i < input.length; i++) {
    const ch = input[i];
    if (inString) {
      current += ch;
      if (escaped) {
        escaped = false;
      } else if (ch === '\\') {
        escaped = true;
      } else if (ch === '"') {
        inString = false;
      }
      continue;
    }

    if (ch === '"') {
      inString = true;
      current += ch;
      continue;
    }

    if (ch === '[' || ch === '{') {
      depth += 1;
      current += ch;
      continue;
    }
    if (ch === ']' || ch === '}') {
      depth = Math.max(0, depth - 1);
      current += ch;
      continue;
    }

    if (ch === separator && depth === 0) {
      parts.push(current.trim());
      current = '';
      continue;
    }

    current += ch;
  }

  if (current.trim().length > 0 || parts.length > 0) {
    parts.push(current.trim());
  }
  return parts;
}

/**
 * Finds the top-level "=>" separator outside JSON strings and brackets/braces.
 */
function splitArrowOutsideJson(segment: string): [string, string] | null {
  let inString = false;
  let escaped = false;
  let depth = 0;

  for (let i = 0; i < segment.length - 1; i++) {
    const ch = segment[i];
    if (inString) {
      if (escaped) {
        escaped = false;
      } else if (ch === '\\') {
        escaped = true;
      } else if (ch === '"') {
        inString = false;
      }
      continue;
    }

    if (ch === '"') {
      inString = true;
      continue;
    }
    if (ch === '[' || ch === '{') {
      depth += 1;
      continue;
    }
    if (ch === ']' || ch === '}') {
      depth = Math.max(0, depth - 1);
      continue;
    }
    if (depth === 0 && ch === '=' && segment[i + 1] === '>') {
      return [segment.slice(0, i).trim(), segment.slice(i + 2).trim()];
    }
  }
  return null;
}

/**
 * Parses the admin CSV tests string:
 *   [2,3] => 5 | [10,20] => 30
 * Also supports raw JSON array [{"args":[2,3],"expected":5}] as a convenience fallback.
 */
export function parseTestsSpec(raw: string): { tests: LessonTestCase[]; error: string | null } {
  const trimmed = (raw || '').trim();
  if (!trimmed) {
    return { tests: [], error: 'tests column is required (e.g. [2,3] => 5 | [10,20] => 30).' };
  }

  if (utf8ByteLength(trimmed) > COURSE_LIMITS.MAX_CELL_BYTES) {
    return { tests: [], error: 'tests cell exceeds 100 KB limit.' };
  }

  // Fallback: raw JSON array of {args, expected}
  if (trimmed.startsWith('[{') && trimmed.endsWith('}]')) {
    try {
      const parsed = JSON.parse(trimmed) as unknown;
      if (Array.isArray(parsed) && parsed.length > 0) {
        const tests: LessonTestCase[] = [];
        for (let i = 0; i < parsed.length; i++) {
          const item = parsed[i] as { args?: unknown; expected?: unknown };
          if (!item || !Array.isArray(item.args) || !('expected' in item)) {
            return { tests: [], error: `Test #${i + 1} must have an "args" array and "expected" value.` };
          }
          tests.push({ args: item.args, expected: item.expected });
        }
        if (tests.length > 50) {
          return { tests: [], error: 'Maximum 50 test cases per lesson.' };
        }
        return { tests, error: null };
      }
    } catch {
      // Fall through to pipe format parsing
    }
  }

  const segments = splitOutsideJson(trimmed, '|').filter((s) => s.length > 0);
  if (segments.length === 0) {
    return { tests: [], error: 'At least one test case is required (e.g. [2,3] => 5).' };
  }
  if (segments.length > 50) {
    return { tests: [], error: 'Maximum 50 test cases per lesson.' };
  }

  const tests: LessonTestCase[] = [];
  for (let i = 0; i < segments.length; i++) {
    const seg = segments[i];
    const arrowParts = splitArrowOutsideJson(seg);
    if (!arrowParts) {
      return {
        tests: [],
        error: `Test #${i + 1} is missing "=>" separator (expected format: [args] => expected).`,
      };
    }
    const [argsRaw, expectedRaw] = arrowParts;
    if (!argsRaw || !expectedRaw) {
      return {
        tests: [],
        error: `Test #${i + 1} must include both [args] and expected value around "=>".`,
      };
    }
    let parsedArgs: unknown;
    try {
      parsedArgs = JSON.parse(argsRaw);
    } catch {
      return {
        tests: [],
        error: `Test #${i + 1} args must be a valid JSON array (e.g. [2, 3] or ["Ada"]).`,
      };
    }
    if (!Array.isArray(parsedArgs)) {
      return {
        tests: [],
        error: `Test #${i + 1} args must be a JSON array wrapped in [ ... ].`,
      };
    }

    let parsedExpected: unknown;
    try {
      parsedExpected = JSON.parse(expectedRaw);
    } catch {
      return {
        tests: [],
        error: `Test #${i + 1} expected value must be valid JSON (wrap strings in double quotes).`,
      };
    }

    tests.push({ args: parsedArgs, expected: parsedExpected });
  }

  return { tests, error: null };
}

export function formatTestsSpec(tests: LessonTestCase[]): string {
  return tests.map((t) => `${JSON.stringify(t.args)} => ${JSON.stringify(t.expected)}`).join(' | ');
}

export function validateCourseCsvRow(draft: CourseCsvRowDraft): CourseCsvRowDraft {
  const errors: string[] = [];

  const checkCellSize = (field: string, val: string) => {
    if (utf8ByteLength(val) > COURSE_LIMITS.MAX_CELL_BYTES) {
      errors.push(`${field} exceeds the 100 KB cell limit.`);
    }
  };

  checkCellSize('title', draft.title);
  checkCellSize('explanation', draft.explanation);
  checkCellSize('example_code', draft.example_code);
  checkCellSize('task', draft.task);
  checkCellSize('starter_code', draft.starter_code);
  checkCellSize('function_name', draft.function_name);
  checkCellSize('tests', draft.tests);
  checkCellSize('hint', draft.hint);
  checkCellSize('solution', draft.solution);

  const orderTrimmed = draft.lesson_order.trim();
  const parsedOrder = /^\d+$/.test(orderTrimmed) ? Number.parseInt(orderTrimmed, 10) : NaN;
  if (!Number.isInteger(parsedOrder) || parsedOrder < 1 || parsedOrder > COURSE_LIMITS.MAX_LESSONS_PER_COURSE) {
    errors.push(`lesson_order must be an integer between 1 and ${COURSE_LIMITS.MAX_LESSONS_PER_COURSE}.`);
  }

  const titleTrimmed = draft.title.trim();
  if (!titleTrimmed) {
    errors.push('title is required.');
  } else if (titleTrimmed.length > COURSE_LIMITS.MAX_LESSON_TITLE_CHARS) {
    errors.push(`title must be ${COURSE_LIMITS.MAX_LESSON_TITLE_CHARS} characters or fewer.`);
  }

  if (!draft.explanation.trim()) {
    errors.push('explanation is required.');
  }

  if (!draft.task.trim()) {
    errors.push('task is required.');
  }

  const fnTrimmed = draft.function_name.trim();
  if (!fnTrimmed) {
    errors.push('function_name is required.');
  } else if (fnTrimmed.length > COURSE_LIMITS.MAX_FUNCTION_NAME_CHARS || !FUNCTION_NAME_REGEX.test(fnTrimmed)) {
    errors.push('function_name must be a valid identifier (letters, digits, underscore; cannot start with a digit).');
  }

  const testsRes = parseTestsSpec(draft.tests);
  if (testsRes.error) {
    errors.push(testsRes.error);
  } else {
    const serialized = JSON.stringify(testsRes.tests);
    if (utf8ByteLength(serialized) > COURSE_LIMITS.MAX_CELL_BYTES) {
      errors.push('Serialized tests exceed 100 KB.');
    }
  }

  return {
    ...draft,
    parsedOrder: Number.isInteger(parsedOrder) ? parsedOrder : null,
    parsedTests: testsRes.tests,
    errors,
  };
}

export function parseCourseCsvText(csvText: string): CourseCsvParseResult {
  const fileErrors: string[] = [];
  const cleaned = csvText.replace(/^\uFEFF/, '');
  if (!cleaned.trim()) {
    return { rows: [], fileErrors: ['The CSV file is empty.'] };
  }

  const parsed = Papa.parse<Record<string, string>>(cleaned, {
    header: true,
    skipEmptyLines: 'greedy',
    transformHeader: (header) => header.trim().toLowerCase(),
  });

  const headers = parsed.meta.fields || [];
  const missingHeaders = COURSE_CSV_COLUMNS.filter((col) => !headers.includes(col));
  if (missingHeaders.length > 0) {
    fileErrors.push(`Missing required CSV column(s): ${missingHeaders.join(', ')}`);
    return { rows: [], fileErrors };
  }

  if (parsed.errors.length > 0) {
    const fatal = parsed.errors
      .filter((e) => e.type === 'Quotes' || e.type === 'Delimiter')
      .slice(0, 5);
    fatal.forEach((e) => {
      fileErrors.push(`Row ${(e.row ?? 0) + 2}: ${e.message}`);
    });
  }

  const rawRows = parsed.data || [];
  if (rawRows.length === 0) {
    fileErrors.push('CSV contains a header row but no lesson rows.');
    return { rows: [], fileErrors };
  }

  if (rawRows.length > COURSE_LIMITS.MAX_LESSONS_PER_COURSE) {
    fileErrors.push(
      `CSV has ${rawRows.length} lessons, which exceeds the maximum of ${COURSE_LIMITS.MAX_LESSONS_PER_COURSE} lessons per course.`
    );
  }

  const capped = rawRows.slice(0, COURSE_LIMITS.MAX_LESSONS_PER_COURSE);
  const drafts: CourseCsvRowDraft[] = capped.map((raw, idx) => {
    const draft: CourseCsvRowDraft = {
      rowIndex: idx + 1,
      lesson_order: String(raw.lesson_order ?? '').trim(),
      title: String(raw.title ?? ''),
      explanation: String(raw.explanation ?? ''),
      example_code: String(raw.example_code ?? ''),
      task: String(raw.task ?? ''),
      starter_code: String(raw.starter_code ?? ''),
      function_name: String(raw.function_name ?? '').trim(),
      tests: String(raw.tests ?? ''),
      hint: String(raw.hint ?? ''),
      solution: String(raw.solution ?? ''),
      parsedOrder: null,
      parsedTests: [],
      errors: [],
      skip: false,
    };
    return validateCourseCsvRow(draft);
  });

  return { rows: drafts, fileErrors };
}

export function serializeCourseLessonsToCsv(lessons: CourseLessonRecord[]): string {
  const sorted = [...lessons].sort((a, b) => a.order - b.order);
  const data = sorted.map((lesson) => ({
    lesson_order: lesson.order,
    title: lesson.title,
    explanation: lesson.explanation,
    example_code: lesson.exampleCode,
    task: lesson.task,
    starter_code: lesson.starterCode,
    function_name: lesson.functionName,
    tests: formatTestsSpec(lesson.tests),
    hint: lesson.hint || '',
    solution: lesson.solution || '',
  }));

  const csv = Papa.unparse(
    {
      fields: [...COURSE_CSV_COLUMNS],
      data: data.map((row) => COURSE_CSV_COLUMNS.map((col) => row[col])),
    },
    {
      quotes: true,
      newline: '\n',
    }
  );

  return `\uFEFF${csv}`;
}
