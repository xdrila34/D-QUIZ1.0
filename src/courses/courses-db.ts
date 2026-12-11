import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type Timestamp,
} from 'firebase/firestore';
import {
  auth,
  checkAdminAccess,
  db,
  handleFirestoreError,
  OperationType,
} from '../firebase-client';
import {
  COURSE_LIMITS,
  FUNCTION_NAME_REGEX,
  type CodingCourseRecord,
  type CourseLanguage,
  type CourseLessonRecord,
  type CourseProgressRecord,
  type LessonTestCase,
} from './types';
import {
  getBuiltInSeedCourses,
  getBuiltInSeedCourseWithLessons,
  getSeedPythonBasicsCourse,
  getSeedPythonBasicsLessons,
  SEED_PYTHON_COURSE_ID,
  SEED_JS_COURSE_ID,
} from './seed-python-basics';

const DOC_ID_RE = /^[a-zA-Z0-9_\-]{1,128}$/;
const UNSAFE_MULTILINE_RE = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/;
const SINGLE_LINE_CONTROL_RE = /[\u0000-\u001F\u007F]/;
const GUEST_PROGRESS_STORAGE_KEY = 'quizzard_guest_course_progress_v1';
const CLIENT_UPLOAD_WINDOW_MS = 15 * 60 * 1000;
const CLIENT_UPLOAD_MAX = 15;

let clientUploadTimestamps: number[] = [];
let staticHostingNoUploadGate = false;

function timestampToMs(ts: unknown): number {
  if (ts && typeof (ts as Timestamp).toMillis === 'function') {
    return (ts as Timestamp).toMillis();
  }
  return Date.now();
}

function byteLength(str: string): number {
  return new TextEncoder().encode(str).length;
}

function assertValidDocId(id: string, label = 'ID'): string {
  const cleaned = String(id || '').trim();
  if (!DOC_ID_RE.test(cleaned)) {
    throw new Error(`Invalid ${label}.`);
  }
  return cleaned;
}

function makeSlugId(raw: string, fallbackPrefix: string): string {
  const base = raw
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 42);
  const randBytes = new Uint8Array(4);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(randBytes);
  } else {
    for (let i = 0; i < randBytes.length; i += 1) {
      randBytes[i] = Math.floor(Math.random() * 256);
    }
  }
  const suffix = Array.from(randBytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
  return `${base || fallbackPrefix}-${suffix}`.slice(0, 64);
}

function makeProgressDocId(courseId: string, lessonId: string): string {
  const safeCourse = courseId.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 56);
  const safeLesson = lessonId.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 56);
  return `${safeCourse}__${safeLesson}`.slice(0, 128);
}

function parseTestsJsonSafe(raw: unknown): LessonTestCase[] {
  if (typeof raw !== 'string') return [];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item): item is LessonTestCase => Boolean(item && typeof item === 'object' && Array.isArray((item as LessonTestCase).args)))
      .map((item) => ({ args: item.args, expected: item.expected }));
  } catch {
    return [];
  }
}

function mapCourseDoc(id: string, data: Record<string, unknown>): CodingCourseRecord {
  return {
    id,
    title: typeof data.title === 'string' ? data.title : 'Untitled Course',
    description: typeof data.description === 'string' ? data.description : '',
    language: data.language === 'javascript' ? 'javascript' : 'python',
    emoji: typeof data.emoji === 'string' && data.emoji.trim() ? data.emoji : '🐍',
    published: Boolean(data.published),
    lessonCount: typeof data.lessonCount === 'number' && Number.isFinite(data.lessonCount) ? Math.max(0, Math.round(data.lessonCount)) : 0,
    createdByUid: typeof data.createdByUid === 'string' ? data.createdByUid : '',
    createdAt: (data.createdAt as Timestamp | null) ?? null,
    updatedAt: (data.updatedAt as Timestamp | null) ?? null,
    createdAtMs: timestampToMs(data.createdAt),
    updatedAtMs: timestampToMs(data.updatedAt),
  };
}

function mapLessonDoc(id: string, courseId: string, data: Record<string, unknown>): CourseLessonRecord {
  const testsJson = typeof data.testsJson === 'string' ? data.testsJson : '[]';
  return {
    id,
    courseId: typeof data.courseId === 'string' ? data.courseId : courseId,
    order: typeof data.order === 'number' && Number.isFinite(data.order) ? Math.round(data.order) : 1,
    title: typeof data.title === 'string' ? data.title : 'Untitled Lesson',
    explanation: typeof data.explanation === 'string' ? data.explanation : '',
    exampleCode: typeof data.exampleCode === 'string' ? data.exampleCode : '',
    task: typeof data.task === 'string' ? data.task : '',
    starterCode: typeof data.starterCode === 'string' ? data.starterCode : '',
    functionName: typeof data.functionName === 'string' ? data.functionName : 'solve',
    testsJson,
    tests: parseTestsJsonSafe(testsJson),
    hint: typeof data.hint === 'string' ? data.hint : '',
    solution: typeof data.solution === 'string' ? data.solution : '',
    language: data.language === 'javascript' ? 'javascript' : 'python',
    coursePublished: Boolean(data.coursePublished),
    createdAt: (data.createdAt as Timestamp | null) ?? null,
    updatedAt: (data.updatedAt as Timestamp | null) ?? null,
  };
}

function cleanSingleLine(value: string, maxLen: number, label: string, required = true): string {
  const cleaned = String(value ?? '').replace(SINGLE_LINE_CONTROL_RE, ' ').trim();
  if (required && !cleaned) {
    throw new Error(`${label} is required.`);
  }
  if (cleaned.length > maxLen) {
    throw new Error(`${label} cannot exceed ${maxLen} characters.`);
  }
  return cleaned;
}

function cleanMultilineCell(value: string, label: string, required = false): string {
  const cleaned = String(value ?? '').replace(UNSAFE_MULTILINE_RE, '');
  if (required && !cleaned.trim()) {
    throw new Error(`${label} is required.`);
  }
  if (byteLength(cleaned) > COURSE_LIMITS.MAX_CELL_BYTES) {
    throw new Error(`${label} exceeds the 100 KB cell limit.`);
  }
  return cleaned;
}

async function requireCourseAdmin(): Promise<{ uid: string }> {
  const access = await checkAdminAccess();
  if (!access.signedIn || !access.emailVerified || !access.canManageCourses) {
    throw new Error('Admin privileges (role = "admin") are required to manage courses.');
  }
  return { uid: access.uid };
}

export async function verifyCourseUploadRateLimit(lessonCount: number): Promise<void> {
  const now = Date.now();
  clientUploadTimestamps = clientUploadTimestamps.filter((ts) => now - ts < CLIENT_UPLOAD_WINDOW_MS);
  if (clientUploadTimestamps.length >= CLIENT_UPLOAD_MAX) {
    throw new Error('Upload rate limit reached (max 15 bulk uploads per 15 minutes). Please wait a few minutes.');
  }

  const user = auth.currentUser;
  if (!user) {
    throw new Error('You must be signed in as an admin to upload lessons.');
  }

  if (!staticHostingNoUploadGate) {
    try {
      const idToken = await user.getIdToken();
      const res = await fetch('/api/courses/upload-gate', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({ lessonCount }),
      });
      const contentType = (res.headers.get('content-type') || '').toLowerCase();
      const isJson = contentType.includes('application/json');
      if (res.status === 404 || res.status === 405 || res.status === 501 || !isJson) {
        staticHostingNoUploadGate = true;
      } else if (res.status === 429) {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(data.error || 'Too many course uploads. Please wait before trying again.');
      } else if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(data.error || `Upload rejected (${res.status}).`);
      }
    } catch (err) {
      if (err instanceof Error && /rate limit|too many|rejected|authentication|verified|between 1 and 500/i.test(err.message)) {
        throw err;
      }
      // Network/offline fallback still guarded by Firestore security rules and client window
    }
  }

  clientUploadTimestamps.push(now);
}

// --- Public / Student Reads ---

export async function listPublishedCourses(): Promise<CodingCourseRecord[]> {
  const courses: CodingCourseRecord[] = [];

  try {
    const snap = await getDocs(
      query(collection(db, 'courses'), where('published', '==', true))
    );
    snap.forEach((docSnap) => {
      const rec = mapCourseDoc(docSnap.id, docSnap.data() as Record<string, unknown>);
      courses.push(rec);
    });
  } catch (err) {
    console.warn('Could not load courses from Firestore, using built-in seed courses fallback.', err);
  }

  const existingIds = new Set(courses.map((c) => c.id));
  const builtInSeeds = getBuiltInSeedCourses();
  for (let i = builtInSeeds.length - 1; i >= 0; i -= 1) {
    const seed = builtInSeeds[i];
    if (!existingIds.has(seed.id)) {
      courses.unshift(seed);
    }
  }

  const seedOrder = (id: string): number => {
    if (id === SEED_PYTHON_COURSE_ID) return 0;
    if (id === SEED_JS_COURSE_ID) return 1;
    return 2;
  };

  courses.sort((a, b) => {
    const orderDiff = seedOrder(a.id) - seedOrder(b.id);
    if (orderDiff !== 0) return orderDiff;
    return b.updatedAtMs - a.updatedAtMs;
  });

  return courses;
}

export async function getPublishedCourseWithLessons(
  courseId: string
): Promise<{ course: CodingCourseRecord; lessons: CourseLessonRecord[] } | null> {
  const safeCourseId = assertValidDocId(courseId, 'Course ID');
  const builtInFallback = getBuiltInSeedCourseWithLessons(safeCourseId);

  try {
    const courseSnap = await getDoc(doc(db, 'courses', safeCourseId));
    if (courseSnap.exists()) {
      const course = mapCourseDoc(courseSnap.id, courseSnap.data() as Record<string, unknown>);
      if (!course.published) {
        return null;
      }
      const lessonsSnap = await getDocs(
        query(
          collection(db, 'courses', safeCourseId, 'lessons'),
          where('coursePublished', '==', true)
        )
      );
      const lessons: CourseLessonRecord[] = [];
      lessonsSnap.forEach((docSnap) => {
        lessons.push(mapLessonDoc(docSnap.id, safeCourseId, docSnap.data() as Record<string, unknown>));
      });
      lessons.sort((a, b) => a.order - b.order);
      return { course, lessons };
    }
  } catch (err) {
    if (!builtInFallback) {
      throw err;
    }
  }

  if (builtInFallback) {
    return builtInFallback;
  }

  return null;
}

// --- Student Progress (Firestore for signed-in users, localStorage for guest Lesson 1) ---

export async function listUserCourseProgress(uid: string): Promise<Map<string, CourseProgressRecord>> {
  const safeUid = assertValidDocId(uid, 'User ID');
  const map = new Map<string, CourseProgressRecord>();
  const path = `users/${safeUid}/courseProgress`;
  try {
    const snap = await getDocs(
      query(collection(db, 'users', safeUid, 'courseProgress'), where('ownerId', '==', safeUid))
    );
    snap.forEach((docSnap) => {
      const d = docSnap.data() as Record<string, unknown>;
      const record: CourseProgressRecord = {
        id: docSnap.id,
        ownerId: safeUid,
        courseId: typeof d.courseId === 'string' ? d.courseId : '',
        lessonId: typeof d.lessonId === 'string' ? d.lessonId : '',
        completed: Boolean(d.completed),
        attempts: typeof d.attempts === 'number' && Number.isFinite(d.attempts) ? Math.max(0, Math.round(d.attempts)) : 0,
        lastCode: typeof d.lastCode === 'string' ? d.lastCode : '',
        updatedAtMs: timestampToMs(d.updatedAt),
      };
      if (record.courseId && record.lessonId) {
        map.set(`${record.courseId}::${record.lessonId}`, record);
      }
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
  return map;
}

export interface SaveLessonProgressParams {
  courseId: string;
  lessonId: string;
  completed: boolean;
  attempts: number;
  lastCode: string;
}

export async function saveUserLessonProgress(params: SaveLessonProgressParams): Promise<CourseProgressRecord> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) {
    throw new Error('Sign in with a verified account to save course progress.');
  }
  const safeUid = assertValidDocId(user.uid, 'User ID');
  const safeCourseId = assertValidDocId(params.courseId, 'Course ID');
  const safeLessonId = assertValidDocId(params.lessonId, 'Lesson ID');
  const safeCode = cleanMultilineCell(params.lastCode, 'Last code', false);
  const safeAttempts = Math.max(0, Math.min(1_000_000, Math.round(params.attempts || 0)));

  const docId = makeProgressDocId(safeCourseId, safeLessonId);
  const progressPath = `users/${safeUid}/courseProgress/${docId}`;
  const progressRef = doc(db, 'users', safeUid, 'courseProgress', docId);

  try {
    await setDoc(progressRef, {
      ownerId: safeUid,
      courseId: safeCourseId,
      lessonId: safeLessonId,
      completed: Boolean(params.completed),
      attempts: safeAttempts,
      lastCode: safeCode,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, progressPath);
  }

  return {
    id: docId,
    ownerId: safeUid,
    courseId: safeCourseId,
    lessonId: safeLessonId,
    completed: Boolean(params.completed),
    attempts: safeAttempts,
    lastCode: safeCode,
    updatedAtMs: Date.now(),
  };
}

export function loadGuestProgressMap(): Map<string, CourseProgressRecord> {
  const map = new Map<string, CourseProgressRecord>();
  try {
    const raw = window.localStorage.getItem(GUEST_PROGRESS_STORAGE_KEY);
    if (!raw) return map;
    const parsed = JSON.parse(raw) as Record<string, CourseProgressRecord>;
    if (!parsed || typeof parsed !== 'object') return map;
    Object.entries(parsed).forEach(([k, v]) => {
      if (v && typeof v === 'object' && typeof v.courseId === 'string' && typeof v.lessonId === 'string') {
        map.set(k, v);
      }
    });
  } catch {
    // Ignore storage read errors
  }
  return map;
}

export function saveGuestLessonProgress(params: SaveLessonProgressParams): CourseProgressRecord {
  const map = loadGuestProgressMap();
  const key = `${params.courseId}::${params.lessonId}`;
  const record: CourseProgressRecord = {
    id: makeProgressDocId(params.courseId, params.lessonId),
    ownerId: 'guest',
    courseId: params.courseId,
    lessonId: params.lessonId,
    completed: Boolean(params.completed),
    attempts: Math.max(0, Math.round(params.attempts || 0)),
    lastCode: params.lastCode,
    updatedAtMs: Date.now(),
  };
  map.set(key, record);
  try {
    const obj: Record<string, CourseProgressRecord> = {};
    map.forEach((v, k) => {
      obj[k] = v;
    });
    window.localStorage.setItem(GUEST_PROGRESS_STORAGE_KEY, JSON.stringify(obj));
  } catch {
    // Ignore storage quota errors
  }
  return record;
}

// --- Admin Course & Lesson CRUD ---

export async function listAllCoursesAsAdmin(): Promise<CodingCourseRecord[]> {
  await requireCourseAdmin();
  try {
    const snap = await getDocs(collection(db, 'courses'));
    const items: CodingCourseRecord[] = [];
    snap.forEach((docSnap) => {
      items.push(mapCourseDoc(docSnap.id, docSnap.data() as Record<string, unknown>));
    });
    items.sort((a, b) => b.updatedAtMs - a.updatedAtMs);
    return items;
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'courses');
  }
}

export async function listCourseLessonsAsAdmin(courseId: string): Promise<CourseLessonRecord[]> {
  await requireCourseAdmin();
  const safeCourseId = assertValidDocId(courseId, 'Course ID');
  const path = `courses/${safeCourseId}/lessons`;
  try {
    const snap = await getDocs(collection(db, 'courses', safeCourseId, 'lessons'));
    const lessons: CourseLessonRecord[] = [];
    snap.forEach((docSnap) => {
      lessons.push(mapLessonDoc(docSnap.id, safeCourseId, docSnap.data() as Record<string, unknown>));
    });
    lessons.sort((a, b) => a.order - b.order);
    return lessons;
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export interface SaveCourseInput {
  id?: string;
  title: string;
  description: string;
  language: CourseLanguage;
  emoji: string;
  published: boolean;
}

export async function saveCourseAsAdmin(input: SaveCourseInput): Promise<CodingCourseRecord> {
  const { uid } = await requireCourseAdmin();
  const safeTitle = cleanSingleLine(input.title, COURSE_LIMITS.MAX_TITLE_CHARS, 'Course title', true);
  const safeDesc = cleanSingleLine(input.description, COURSE_LIMITS.MAX_DESCRIPTION_CHARS, 'Course description', true);
  const safeEmoji = cleanSingleLine(input.emoji || '🐍', COURSE_LIMITS.MAX_EMOJI_CHARS, 'Cover emoji', true);
  const safeLang: CourseLanguage = input.language === 'javascript' ? 'javascript' : 'python';
  const safePublished = Boolean(input.published);

  if (input.id) {
    const safeId = assertValidDocId(input.id, 'Course ID');
    const courseRef = doc(db, 'courses', safeId);
    const coursePath = `courses/${safeId}`;
    const existingSnap = await getDoc(courseRef);
    if (!existingSnap.exists()) {
      throw new Error('Course not found.');
    }
    const existing = mapCourseDoc(existingSnap.id, existingSnap.data() as Record<string, unknown>);
    const publishedChanged = existing.published !== safePublished;
    const langChanged = existing.language !== safeLang;

    try {
      await updateDoc(courseRef, {
        title: safeTitle,
        description: safeDesc,
        language: safeLang,
        emoji: safeEmoji,
        published: safePublished,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, coursePath);
    }

    if (publishedChanged || langChanged) {
      const lessonsSnap = await getDocs(collection(db, 'courses', safeId, 'lessons'));
      const refs = lessonsSnap.docs.map((d) => d.ref);
      for (let i = 0; i < refs.length; i += 400) {
        const batch = writeBatch(db);
        refs.slice(i, i + 400).forEach((ref) => {
          batch.update(ref, {
            coursePublished: safePublished,
            language: safeLang,
            updatedAt: serverTimestamp(),
          });
        });
        await batch.commit();
      }
    }

    return {
      ...existing,
      title: safeTitle,
      description: safeDesc,
      language: safeLang,
      emoji: safeEmoji,
      published: safePublished,
      updatedAtMs: Date.now(),
    };
  }

  const newId = makeSlugId(safeTitle, 'course');
  const courseRef = doc(db, 'courses', newId);
  const coursePath = `courses/${newId}`;

  try {
    await setDoc(courseRef, {
      title: safeTitle,
      description: safeDesc,
      language: safeLang,
      emoji: safeEmoji,
      published: safePublished,
      lessonCount: 0,
      createdByUid: uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, coursePath);
  }

  return {
    id: newId,
    title: safeTitle,
    description: safeDesc,
    language: safeLang,
    emoji: safeEmoji,
    published: safePublished,
    lessonCount: 0,
    createdByUid: uid,
    createdAtMs: Date.now(),
    updatedAtMs: Date.now(),
  };
}

export async function deleteCourseAsAdmin(courseId: string): Promise<void> {
  await requireCourseAdmin();
  const safeId = assertValidDocId(courseId, 'Course ID');
  const coursePath = `courses/${safeId}`;

  const lessonsSnap = await getDocs(collection(db, 'courses', safeId, 'lessons'));
  const refs = lessonsSnap.docs.map((d) => d.ref);
  for (let i = 0; i < refs.length; i += 400) {
    const batch = writeBatch(db);
    refs.slice(i, i + 400).forEach((ref) => batch.delete(ref));
    try {
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `${coursePath}/lessons`);
    }
  }

  try {
    await deleteDoc(doc(db, 'courses', safeId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, coursePath);
  }
}

export interface SaveLessonInput {
  id?: string;
  order: number;
  title: string;
  explanation: string;
  exampleCode: string;
  task: string;
  starterCode: string;
  functionName: string;
  tests: LessonTestCase[];
  hint?: string;
  solution?: string;
}

function validateLessonInput(input: SaveLessonInput): {
  order: number;
  title: string;
  explanation: string;
  exampleCode: string;
  task: string;
  starterCode: string;
  functionName: string;
  testsJson: string;
  hint: string;
  solution: string;
} {
  if (!Number.isInteger(input.order) || input.order < 1 || input.order > COURSE_LIMITS.MAX_LESSONS_PER_COURSE) {
    throw new Error(`Lesson order must be an integer between 1 and ${COURSE_LIMITS.MAX_LESSONS_PER_COURSE}.`);
  }
  const title = cleanSingleLine(input.title, COURSE_LIMITS.MAX_LESSON_TITLE_CHARS, 'Lesson title', true);
  const explanation = cleanMultilineCell(input.explanation, 'Explanation', true);
  const exampleCode = cleanMultilineCell(input.exampleCode, 'Example code', false);
  const task = cleanMultilineCell(input.task, 'Task', true);
  const starterCode = cleanMultilineCell(input.starterCode, 'Starter code', true);
  const functionName = cleanSingleLine(input.functionName, COURSE_LIMITS.MAX_FUNCTION_NAME_CHARS, 'Function name', true);
  if (!FUNCTION_NAME_REGEX.test(functionName)) {
    throw new Error('Function name must be a valid identifier (letters, numbers, underscores; cannot start with a digit).');
  }
  if (!Array.isArray(input.tests) || input.tests.length === 0) {
    throw new Error('At least one test case is required.');
  }
  const testsJson = JSON.stringify(input.tests);
  if (byteLength(testsJson) > COURSE_LIMITS.MAX_CELL_BYTES) {
    throw new Error('Tests payload exceeds the 100 KB limit.');
  }
  const hint = cleanMultilineCell(input.hint || '', 'Hint', false);
  const solution = cleanMultilineCell(input.solution || '', 'Solution', false);

  return {
    order: input.order,
    title,
    explanation,
    exampleCode,
    task,
    starterCode,
    functionName,
    testsJson,
    hint,
    solution,
  };
}

export async function saveLessonAsAdmin(
  course: CodingCourseRecord,
  input: SaveLessonInput,
  currentLessonCount: number
): Promise<CourseLessonRecord> {
  await requireCourseAdmin();
  const safeCourseId = assertValidDocId(course.id, 'Course ID');
  const validated = validateLessonInput(input);

  const isUpdate = Boolean(input.id);
  if (!isUpdate && currentLessonCount >= COURSE_LIMITS.MAX_LESSONS_PER_COURSE) {
    throw new Error(`A course cannot exceed ${COURSE_LIMITS.MAX_LESSONS_PER_COURSE} lessons.`);
  }

  const lessonId = isUpdate
    ? assertValidDocId(input.id!, 'Lesson ID')
    : makeSlugId(`lesson-${validated.order}-${validated.title}`, 'lesson');
  const lessonRef = doc(db, 'courses', safeCourseId, 'lessons', lessonId);
  const courseRef = doc(db, 'courses', safeCourseId);
  const lessonPath = `courses/${safeCourseId}/lessons/${lessonId}`;

  try {
    if (isUpdate) {
      await updateDoc(lessonRef, {
        order: validated.order,
        title: validated.title,
        explanation: validated.explanation,
        exampleCode: validated.exampleCode,
        task: validated.task,
        starterCode: validated.starterCode,
        functionName: validated.functionName,
        testsJson: validated.testsJson,
        hint: validated.hint,
        solution: validated.solution,
        language: course.language,
        coursePublished: course.published,
        updatedAt: serverTimestamp(),
      });
    } else {
      const batch = writeBatch(db);
      batch.set(lessonRef, {
        courseId: safeCourseId,
        order: validated.order,
        title: validated.title,
        explanation: validated.explanation,
        exampleCode: validated.exampleCode,
        task: validated.task,
        starterCode: validated.starterCode,
        functionName: validated.functionName,
        testsJson: validated.testsJson,
        hint: validated.hint,
        solution: validated.solution,
        language: course.language,
        coursePublished: course.published,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      batch.update(courseRef, {
        lessonCount: Math.min(COURSE_LIMITS.MAX_LESSONS_PER_COURSE, currentLessonCount + 1),
        updatedAt: serverTimestamp(),
      });
      await batch.commit();
    }
  } catch (err) {
    handleFirestoreError(err, isUpdate ? OperationType.UPDATE : OperationType.CREATE, lessonPath);
  }

  return {
    id: lessonId,
    courseId: safeCourseId,
    order: validated.order,
    title: validated.title,
    explanation: validated.explanation,
    exampleCode: validated.exampleCode,
    task: validated.task,
    starterCode: validated.starterCode,
    functionName: validated.functionName,
    testsJson: validated.testsJson,
    tests: input.tests,
    hint: validated.hint,
    solution: validated.solution,
    language: course.language,
    coursePublished: course.published,
  };
}

export async function deleteLessonAsAdmin(
  courseId: string,
  lessonId: string,
  remainingLessons: CourseLessonRecord[]
): Promise<void> {
  await requireCourseAdmin();
  const safeCourseId = assertValidDocId(courseId, 'Course ID');
  const safeLessonId = assertValidDocId(lessonId, 'Lesson ID');
  const lessonPath = `courses/${safeCourseId}/lessons/${safeLessonId}`;

  try {
    const batch = writeBatch(db);
    batch.delete(doc(db, 'courses', safeCourseId, 'lessons', safeLessonId));
    batch.update(doc(db, 'courses', safeCourseId), {
      lessonCount: Math.max(0, remainingLessons.length),
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, lessonPath);
  }
}

export async function reorderLessonsAsAdmin(
  courseId: string,
  orderedLessons: CourseLessonRecord[]
): Promise<void> {
  await requireCourseAdmin();
  const safeCourseId = assertValidDocId(courseId, 'Course ID');

  for (let i = 0; i < orderedLessons.length; i += 400) {
    const chunk = orderedLessons.slice(i, i + 400);
    const batch = writeBatch(db);
    chunk.forEach((lesson, idx) => {
      const newOrder = i + idx + 1;
      batch.update(doc(db, 'courses', safeCourseId, 'lessons', lesson.id), {
        order: newOrder,
        updatedAt: serverTimestamp(),
      });
    });
    try {
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `courses/${safeCourseId}/lessons`);
    }
  }
}

export async function bulkImportLessonsAsAdmin(
  course: CodingCourseRecord,
  lessonsToImport: SaveLessonInput[],
  replaceExisting: boolean,
  existingLessons: CourseLessonRecord[]
): Promise<{ importedCount: number }> {
  await requireCourseAdmin();
  const safeCourseId = assertValidDocId(course.id, 'Course ID');

  if (lessonsToImport.length === 0) {
    throw new Error('No valid lessons selected to import.');
  }

  const finalCount = replaceExisting
    ? lessonsToImport.length
    : existingLessons.length + lessonsToImport.length;

  if (finalCount > COURSE_LIMITS.MAX_LESSONS_PER_COURSE) {
    throw new Error(
      `Importing ${lessonsToImport.length} lessons would exceed the maximum of ${COURSE_LIMITS.MAX_LESSONS_PER_COURSE} lessons per course.`
    );
  }

  await verifyCourseUploadRateLimit(lessonsToImport.length);

  const validatedList = lessonsToImport.map((item) => validateLessonInput(item));

  if (replaceExisting && existingLessons.length > 0) {
    for (let i = 0; i < existingLessons.length; i += 400) {
      const batch = writeBatch(db);
      existingLessons.slice(i, i + 400).forEach((l) => {
        batch.delete(doc(db, 'courses', safeCourseId, 'lessons', l.id));
      });
      try {
        await batch.commit();
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, `courses/${safeCourseId}/lessons`);
      }
    }
  }

  for (let i = 0; i < validatedList.length; i += 400) {
    const chunk = validatedList.slice(i, i + 400);
    const batch = writeBatch(db);
    chunk.forEach((item) => {
      const lessonId = makeSlugId(`lesson-${item.order}-${item.title}`, 'lesson');
      batch.set(doc(db, 'courses', safeCourseId, 'lessons', lessonId), {
        courseId: safeCourseId,
        order: item.order,
        title: item.title,
        explanation: item.explanation,
        exampleCode: item.exampleCode,
        task: item.task,
        starterCode: item.starterCode,
        functionName: item.functionName,
        testsJson: item.testsJson,
        hint: item.hint,
        solution: item.solution,
        language: course.language,
        coursePublished: course.published,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    });
    if (i + 400 >= validatedList.length) {
      batch.update(doc(db, 'courses', safeCourseId), {
        lessonCount: finalCount,
        updatedAt: serverTimestamp(),
      });
    }
    try {
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `courses/${safeCourseId}/lessons`);
    }
  }

  return { importedCount: validatedList.length };
}

export async function seedPythonBasicsToFirestore(): Promise<CodingCourseRecord> {
  const { uid } = await requireCourseAdmin();
  const seedCourse = getSeedPythonBasicsCourse();
  const seedLessons = getSeedPythonBasicsLessons();

  const courseRef = doc(db, 'courses', SEED_PYTHON_COURSE_ID);
  const existing = await getDoc(courseRef);

  const batch = writeBatch(db);
  if (!existing.exists()) {
    batch.set(courseRef, {
      title: seedCourse.title,
      description: seedCourse.description,
      language: seedCourse.language,
      emoji: seedCourse.emoji,
      published: true,
      lessonCount: seedLessons.length,
      createdByUid: uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } else {
    batch.update(courseRef, {
      title: seedCourse.title,
      description: seedCourse.description,
      language: seedCourse.language,
      emoji: seedCourse.emoji,
      published: true,
      lessonCount: seedLessons.length,
      updatedAt: serverTimestamp(),
    });
  }

  seedLessons.forEach((lesson) => {
    batch.set(doc(db, 'courses', SEED_PYTHON_COURSE_ID, 'lessons', lesson.id), {
      courseId: SEED_PYTHON_COURSE_ID,
      order: lesson.order,
      title: lesson.title,
      explanation: lesson.explanation,
      exampleCode: lesson.exampleCode,
      task: lesson.task,
      starterCode: lesson.starterCode,
      functionName: lesson.functionName,
      testsJson: lesson.testsJson,
      hint: lesson.hint,
      solution: lesson.solution,
      language: lesson.language,
      coursePublished: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  });

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `courses/${SEED_PYTHON_COURSE_ID}`);
  }

  return {
    ...seedCourse,
    createdByUid: uid,
    isBuiltInSeed: false,
    updatedAtMs: Date.now(),
  };
}
