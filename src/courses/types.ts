import type { Timestamp } from 'firebase/firestore';

export type CourseLanguage = 'python' | 'javascript';

export interface LessonTestCase {
  args: unknown[];
  expected: unknown;
}

export interface CodingCourseRecord {
  id: string;
  title: string;
  description: string;
  language: CourseLanguage;
  emoji: string;
  published: boolean;
  lessonCount: number;
  createdByUid: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
  createdAtMs: number;
  updatedAtMs: number;
  isBuiltInSeed?: boolean;
}

export interface CourseLessonRecord {
  id: string;
  courseId: string;
  order: number;
  title: string;
  explanation: string;
  exampleCode: string;
  task: string;
  starterCode: string;
  functionName: string;
  tests: LessonTestCase[];
  testsJson: string;
  hint: string;
  solution: string;
  language: CourseLanguage;
  coursePublished: boolean;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface CourseProgressRecord {
  id: string;
  ownerId: string;
  courseId: string;
  lessonId: string;
  completed: boolean;
  attempts: number;
  lastCode: string;
  updatedAtMs: number;
}

export interface CourseCsvRowDraft {
  rowIndex: number;
  lesson_order: string;
  title: string;
  explanation: string;
  example_code: string;
  task: string;
  starter_code: string;
  function_name: string;
  tests: string;
  hint: string;
  solution: string;
  parsedOrder: number | null;
  parsedTests: LessonTestCase[];
  errors: string[];
  skip: boolean;
}

export interface CourseCsvParseResult {
  rows: CourseCsvRowDraft[];
  fileErrors: string[];
}

export interface TestCaseRunResult {
  index: number;
  args: unknown[];
  expected: unknown;
  got: unknown;
  passed: boolean;
  error?: string;
}

export interface CodeRunResult {
  ok: boolean;
  mode: 'example' | 'tests';
  stdout: string;
  error: string | null;
  timedOut: boolean;
  tests: TestCaseRunResult[];
  allPassed: boolean;
}

export const COURSE_LIMITS = {
  MAX_LESSONS_PER_COURSE: 500,
  MAX_CELL_BYTES: 100_000,
  MAX_TITLE_CHARS: 140,
  MAX_LESSON_TITLE_CHARS: 180,
  MAX_DESCRIPTION_CHARS: 600,
  MAX_EMOJI_CHARS: 16,
  MAX_FUNCTION_NAME_CHARS: 100,
  CODE_RUN_TIMEOUT_MS: 5_000,
  FLOAT_TOLERANCE: 1e-6,
} as const;

export const FUNCTION_NAME_REGEX = /^[a-zA-Z_][a-zA-Z0-9_]*$/;
