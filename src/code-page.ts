import {
  subscribe,
  openLoginScreen,
  type CloudSnapshot,
} from './firebase-client';
import {
  listPublishedCourses,
  getPublishedCourseWithLessons,
  listUserCourseProgress,
  saveUserLessonProgress,
  loadGuestProgressMap,
  saveGuestLessonProgress,
} from './courses/courses-db';
import {
  runCodeInWorker,
  preloadPythonRuntime,
  onPythonStatusChange,
  getPythonStatus,
  disposeCodeRunners,
  type PythonRuntimeStatus,
} from './courses/code-runner';
import { createCodeEditor, type CodeEditorHandle } from './courses/editor';
import { renderSafeMarkdown } from './courses/markdown';
import {
  buildLessonAiContext,
  requestAiCodeReview,
  sendAiTutorChatMessage,
  summarizeTestRunForAi,
  type AiCodeReviewResult,
  type AiTutorMessage,
} from './courses/ai-tutor';
import type {
  CodeRunResult,
  CodingCourseRecord,
  CourseLessonRecord,
  CourseProgressRecord,
} from './courses/types';

interface QuizAppGlobals {
  I18n?: {
    init?: () => void;
    t: (key: string, vars?: Record<string, unknown>) => string;
    onChange?: (fn: () => void) => void;
  };
  Theme?: {
    init?: () => void;
  };
  Modal?: {
    init?: () => void;
    openPromptModal?: () => void;
    openConfirm?: (opts: {
      title: string;
      message: string;
      confirmLabel?: string;
      cancelLabel?: string;
      onConfirm: () => void;
    }) => void;
  };
  CsvVault?: {
    init?: () => void;
  };
}

function getQuizApp(): QuizAppGlobals {
  return ((window as unknown as { QuizApp?: QuizAppGlobals }).QuizApp || {}) as QuizAppGlobals;
}

function tr(key: string, fallback: string, vars?: Record<string, unknown>): string {
  const i18n = getQuizApp().I18n;
  if (i18n && typeof i18n.t === 'function') {
    const val = i18n.t(key, vars);
    if (val && val !== key) return val;
  }
  if (vars && fallback) {
    return fallback.replace(/\{(\w+)\}/g, (_, k) =>
      Object.prototype.hasOwnProperty.call(vars, k) ? String(vars[k]) : `{${k}}`
    );
  }
  return fallback;
}

function setVisible(el: HTMLElement | null, visible: boolean): void {
  if (!el) return;
  el.hidden = !visible;
  el.classList.toggle('is-hidden', !visible);
}

function isDarkTheme(): boolean {
  return document.documentElement.getAttribute('data-theme') !== 'light';
}

function formatVal(val: unknown): string {
  if (val === undefined) return 'undefined';
  if (typeof val === 'string') return JSON.stringify(val);
  try {
    return JSON.stringify(val);
  } catch {
    return String(val);
  }
}

function formatArgs(args: unknown[]): string {
  if (!Array.isArray(args)) return '()';
  return `(${args.map((a) => formatVal(a)).join(', ')})`;
}

// --- State ---
const LEARNED_EXAMPLES_STORAGE_KEY = 'quizzard_learned_examples_v1';

let cloudSnap: CloudSnapshot | null = null;
let publishedCourses: CodingCourseRecord[] = [];
let langFilter: 'all' | 'python' | 'javascript' = 'all';
let progressMap = new Map<string, CourseProgressRecord>();
let activeCourse: CodingCourseRecord | null = null;
let activeLessons: CourseLessonRecord[] = [];
let activeLessonIndex = 0;
let activeLessonStage: 'learn' | 'practice' = 'learn';
let editor: CodeEditorHandle | null = null;
let isRunning = false;
let isAiReviewing = false;
let isTutorSending = false;
let lastCodeSaveTimer: number | null = null;
let latestTestResult: CodeRunResult | null = null;
let latestAiReview: AiCodeReviewResult | null = null;
const learnedExamples = loadLearnedExamples();
const tutorHistoryByLesson = new Map<string, AiTutorMessage[]>();

function loadLearnedExamples(): Set<string> {
  try {
    const raw = window.sessionStorage.getItem(LEARNED_EXAMPLES_STORAGE_KEY);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return new Set(parsed.filter((item): item is string => typeof item === 'string'));
    }
  } catch {
    // Ignore storage errors
  }
  return new Set();
}

function saveLearnedExamples(): void {
  try {
    window.sessionStorage.setItem(
      LEARNED_EXAMPLES_STORAGE_KEY,
      JSON.stringify(Array.from(learnedExamples))
    );
  } catch {
    // Ignore storage errors
  }
}

function getCurrentUiLang(): 'en' | 'sq' {
  const htmlLang = (document.documentElement.getAttribute('lang') || '').toLowerCase();
  return htmlLang.startsWith('sq') ? 'sq' : 'en';
}

function getLessonKey(courseId: string, lessonId: string): string {
  return `${courseId}::${lessonId}`;
}

function isExampleLearned(courseId: string, lesson: CourseLessonRecord): boolean {
  if (!lesson.exampleCode || !lesson.exampleCode.trim()) return true;
  if (learnedExamples.has(getLessonKey(courseId, lesson.id))) return true;
  const progress = getProgress(courseId, lesson.id);
  if (progress?.completed) return true;
  if (
    progress &&
    typeof progress.lastCode === 'string' &&
    progress.lastCode.trim().length > 0 &&
    progress.lastCode.trim() !== lesson.starterCode.trim()
  ) {
    return true;
  }
  return false;
}

function markExampleLearned(courseId: string, lessonId: string): void {
  learnedExamples.add(getLessonKey(courseId, lessonId));
  saveLearnedExamples();
}

function getProgress(courseId: string, lessonId: string): CourseProgressRecord | undefined {
  return progressMap.get(`${courseId}::${lessonId}`);
}

function isSignedIn(): boolean {
  return Boolean(cloudSnap?.isSignedIn && cloudSnap?.user?.emailVerified);
}

function countCompletedInCourse(courseId: string, lessons?: CourseLessonRecord[]): number {
  if (lessons) {
    return lessons.filter((l) => getProgress(courseId, l.id)?.completed).length;
  }
  let count = 0;
  progressMap.forEach((rec) => {
    if (rec.courseId === courseId && rec.completed) count += 1;
  });
  return count;
}

function isLessonUnlocked(index: number): boolean {
  if (index <= 0) return true;
  if (!isSignedIn()) return false;
  if (!activeCourse) return false;
  const prevLesson = activeLessons[index - 1];
  if (!prevLesson) return true;
  return Boolean(getProgress(activeCourse.id, prevLesson.id)?.completed);
}

function updateUrlParams(courseId: string | null, lessonId?: string | null): void {
  const url = new URL(window.location.href);
  if (courseId) {
    url.searchParams.set('course', courseId);
    if (lessonId) {
      url.searchParams.set('lesson', lessonId);
    } else {
      url.searchParams.delete('lesson');
    }
  } else {
    url.searchParams.delete('course');
    url.searchParams.delete('lesson');
  }
  window.history.replaceState({}, '', url.toString());
}

// --- Catalog Rendering ---

function renderCatalog(): void {
  const grid = document.getElementById('courses-grid');
  const loading = document.getElementById('courses-loading');
  const empty = document.getElementById('courses-empty');
  const guestBanner = document.getElementById('courses-guest-note');

  setVisible(loading, false);
  setVisible(guestBanner, !isSignedIn());

  const filtered = publishedCourses.filter((c) => langFilter === 'all' || c.language === langFilter);
  if (!grid) return;

  grid.textContent = '';
  if (filtered.length === 0) {
    setVisible(grid, false);
    setVisible(empty, true);
    return;
  }

  setVisible(empty, false);
  setVisible(grid, true);

  filtered.forEach((course) => {
    const total = Math.max(0, course.lessonCount);
    const done = Math.min(total, countCompletedInCourse(course.id));
    const pct = total > 0 ? Math.round((done / total) * 100) : 0;

    const card = document.createElement('article');
    card.className = 'card course-card';

    const top = document.createElement('div');
    top.className = 'course-card-top';

    const emojiSpan = document.createElement('span');
    emojiSpan.className = 'course-card-emoji';
    emojiSpan.setAttribute('aria-hidden', 'true');
    emojiSpan.textContent = course.emoji || '🐍';

    const langBadge = document.createElement('span');
    langBadge.className = `course-lang-badge is-${course.language}`;
    langBadge.textContent = course.language === 'javascript' ? 'JavaScript' : 'Python';

    top.appendChild(emojiSpan);
    top.appendChild(langBadge);

    const titleEl = document.createElement('h2');
    titleEl.className = 'course-card-title';
    titleEl.textContent = course.title;

    const descEl = document.createElement('p');
    descEl.className = 'course-card-desc';
    descEl.textContent = course.description;

    const progressSection = document.createElement('div');
    progressSection.className = 'course-card-progress';

    const metaRow = document.createElement('div');
    metaRow.className = 'course-card-meta-row';
    const lessonsLabel = document.createElement('span');
    lessonsLabel.textContent = tr('code_lessons_count', '{n} lessons', { n: total });
    const progressLabel = document.createElement('span');
    progressLabel.textContent = tr('code_completed_ratio', '{done}/{total} done', {
      done,
      total,
    });
    metaRow.appendChild(lessonsLabel);
    metaRow.appendChild(progressLabel);

    const track = document.createElement('div');
    track.className = 'course-progress-track';
    const fill = document.createElement('div');
    fill.className = 'course-progress-fill';
    fill.style.width = `${pct}%`;
    track.appendChild(fill);

    progressSection.appendChild(metaRow);
    progressSection.appendChild(track);

    const actionRow = document.createElement('div');
    actionRow.className = 'course-card-actions';
    const startBtn = document.createElement('button');
    startBtn.type = 'button';
    startBtn.className = 'btn btn-primary btn-sm course-open-btn';
    startBtn.textContent =
      done > 0 && done < total
        ? tr('code_continue_course', 'Continue Course')
        : done >= total && total > 0
          ? tr('code_review_course', 'Review Course')
          : tr('code_start_course', 'Start Course');
    startBtn.addEventListener('click', () => {
      void openCourse(course.id);
    });
    actionRow.appendChild(startBtn);

    card.appendChild(top);
    card.appendChild(titleEl);
    card.appendChild(descEl);
    card.appendChild(progressSection);
    card.appendChild(actionRow);

    grid.appendChild(card);
  });
}

// --- Studio Rendering ---

function updatePythonStatusUI(status: PythonRuntimeStatus, errorMsg = ''): void {
  const pill = document.getElementById('studio-pyodide-status');
  const txt = document.getElementById('studio-pyodide-status-text');
  if (!pill || !txt) return;

  if (!activeCourse || activeCourse.language !== 'python') {
    setVisible(pill, false);
    return;
  }

  setVisible(pill, true);
  pill.classList.toggle('is-loading', status === 'loading' || status === 'idle');
  pill.classList.toggle('is-ready', status === 'ready');
  pill.classList.toggle('is-error', status === 'error');

  if (status === 'ready') {
    txt.textContent = tr('code_python_ready', 'Python ready');
  } else if (status === 'error') {
    txt.textContent = errorMsg || tr('code_python_error', 'Python load failed');
  } else {
    txt.textContent = tr('code_python_loading', 'Loading Python runtime...');
  }
}

function renderStudioHeader(): void {
  if (!activeCourse) return;
  const emojiEl = document.getElementById('studio-course-emoji');
  const titleEl = document.getElementById('studio-course-title');
  const langEl = document.getElementById('studio-course-lang');
  const progressTxt = document.getElementById('studio-course-progress-text');
  const progressFill = document.getElementById('studio-course-progress-fill');
  const countBadge = document.getElementById('studio-lesson-count-badge');

  const total = activeLessons.length;
  const done = countCompletedInCourse(activeCourse.id, activeLessons);
  const pct = total > 0 ? Math.round((done / total) * 100) : 0;

  if (emojiEl) emojiEl.textContent = activeCourse.emoji || '🐍';
  if (titleEl) titleEl.textContent = activeCourse.title;
  if (langEl) {
    langEl.textContent = activeCourse.language === 'javascript' ? 'JavaScript' : 'Python';
    langEl.className = `course-lang-badge is-${activeCourse.language}`;
  }
  if (progressTxt) {
    progressTxt.textContent = tr('code_completed_progress', '{done} / {total} completed', {
      done,
      total,
    });
  }
  if (progressFill) {
    progressFill.style.width = `${pct}%`;
  }
  if (countBadge) {
    countBadge.textContent = String(total);
  }
}

function renderSidebar(): void {
  const listEl = document.getElementById('course-lesson-list');
  if (!listEl || !activeCourse) return;
  listEl.textContent = '';

  activeLessons.forEach((lesson, idx) => {
    const progress = getProgress(activeCourse!.id, lesson.id);
    const completed = Boolean(progress?.completed);
    const unlocked = isLessonUnlocked(idx);
    const isCurrent = idx === activeLessonIndex;

    const li = document.createElement('li');
    li.className = 'course-lesson-item';

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'course-lesson-btn';
    if (isCurrent) btn.classList.add('is-active');
    if (completed) btn.classList.add('is-completed');
    if (!unlocked) btn.classList.add('is-locked');
    btn.setAttribute('aria-current', isCurrent ? 'step' : 'false');

    const icon = document.createElement('span');
    icon.className = 'course-lesson-status-icon';
    icon.setAttribute('aria-hidden', 'true');
    icon.textContent = completed ? '✓' : unlocked ? String(idx + 1) : '🔒';

    const textWrap = document.createElement('span');
    textWrap.className = 'course-lesson-btn-text';
    const titleSpan = document.createElement('span');
    titleSpan.className = 'course-lesson-btn-title';
    titleSpan.textContent = lesson.title;
    textWrap.appendChild(titleSpan);

    if (!unlocked && idx > 0 && !isSignedIn()) {
      const sub = document.createElement('span');
      sub.className = 'course-lesson-btn-sub';
      sub.textContent = tr('code_signin_required_short', 'Sign in to unlock');
      textWrap.appendChild(sub);
    }

    btn.appendChild(icon);
    btn.appendChild(textWrap);

    btn.addEventListener('click', () => {
      if (!unlocked && isSignedIn()) {
        return;
      }
      selectLesson(idx);
    });

    li.appendChild(btn);
    listEl.appendChild(li);
  });
}

function ensureEditor(code: string, language: 'python' | 'javascript'): void {
  const mount = document.getElementById('lesson-editor-mount');
  if (!mount) return;
  if (!editor) {
    editor = createCodeEditor({
      parent: mount,
      initialCode: code,
      language,
      isDark: isDarkTheme(),
      onRun: () => {
        void handleRunTests();
      },
      onChange: (newCode) => {
        scheduleDraftCodeSave(newCode);
      },
    });
  } else {
    editor.setLanguage(language);
    editor.setDark(isDarkTheme());
    editor.setCode(code);
  }
}

function scheduleDraftCodeSave(code: string): void {
  if (!activeCourse) return;
  const lesson = activeLessons[activeLessonIndex];
  if (!lesson) return;
  if (lastCodeSaveTimer !== null) {
    window.clearTimeout(lastCodeSaveTimer);
  }
  lastCodeSaveTimer = window.setTimeout(() => {
    lastCodeSaveTimer = null;
    const prev = getProgress(activeCourse!.id, lesson.id);
    const payload = {
      courseId: activeCourse!.id,
      lessonId: lesson.id,
      completed: Boolean(prev?.completed),
      attempts: prev?.attempts ?? 0,
      lastCode: code,
    };
    if (isSignedIn()) {
      void saveUserLessonProgress(payload)
        .then((rec) => {
          progressMap.set(`${rec.courseId}::${rec.lessonId}`, rec);
        })
        .catch(() => {
          // Non-fatal background draft save error
        });
    } else if (activeLessonIndex === 0) {
      const rec = saveGuestLessonProgress(payload);
      progressMap.set(`${rec.courseId}::${rec.lessonId}`, rec);
    }
  }, 1400);
}

function resetResultsUI(): void {
  latestTestResult = null;
  latestAiReview = null;
  setVisible(document.getElementById('lesson-results-area'), false);
  setVisible(document.getElementById('lesson-run-error'), false);
  setVisible(document.getElementById('lesson-stdout-wrap'), false);
  setVisible(document.getElementById('lesson-tests-wrap'), false);
  setVisible(document.getElementById('lesson-example-output-wrap'), false);
  setVisible(document.getElementById('lesson-hint-box'), false);
  setVisible(document.getElementById('lesson-solution-box'), false);
  setVisible(document.getElementById('lesson-guest-passed-banner'), false);
  setVisible(document.getElementById('lesson-ai-review-card'), false);
}

function setLessonStage(stage: 'learn' | 'practice'): void {
  if (!activeCourse) return;
  const lesson = activeLessons[activeLessonIndex];
  if (!lesson) return;

  const unlocked = isExampleLearned(activeCourse.id, lesson);
  const nextStage: 'learn' | 'practice' = stage === 'practice' && unlocked ? 'practice' : 'learn';
  activeLessonStage = nextStage;

  const learnCard = document.getElementById('lesson-learn-card');
  const practiceCard = document.getElementById('lesson-editor-card');
  const stepLearnBtn = document.getElementById('lesson-step-learn-btn') as HTMLButtonElement | null;
  const stepPracticeBtn = document.getElementById('lesson-step-practice-btn') as HTMLButtonElement | null;
  const step1Sub = document.getElementById('lesson-step1-sub');
  const step2Sub = document.getElementById('lesson-step2-sub');
  const continueBtn = document.getElementById('continue-to-task-btn') as HTMLButtonElement | null;
  const step1Hint = document.getElementById('lesson-step1-hint');
  const doneBadge = document.getElementById('lesson-example-done-badge');

  setVisible(learnCard, nextStage === 'learn');
  setVisible(practiceCard, nextStage === 'practice');

  if (stepLearnBtn) {
    stepLearnBtn.classList.toggle('is-active', nextStage === 'learn');
    stepLearnBtn.classList.toggle('is-done', unlocked);
    stepLearnBtn.setAttribute('aria-selected', nextStage === 'learn' ? 'true' : 'false');
  }

  if (stepPracticeBtn) {
    stepPracticeBtn.disabled = !unlocked;
    stepPracticeBtn.classList.toggle('is-locked', !unlocked);
    stepPracticeBtn.classList.toggle('is-active', nextStage === 'practice');
    stepPracticeBtn.setAttribute('aria-selected', nextStage === 'practice' ? 'true' : 'false');
  }

  if (step1Sub) {
    step1Sub.textContent = unlocked
      ? tr('code_step1_done_sub', 'Example learned ✓')
      : tr('code_step1_sub', 'Read & run the worked example first');
  }

  if (step2Sub) {
    step2Sub.textContent = unlocked
      ? tr('code_step2_ready_sub', 'Implement task & verify with AI')
      : tr('code_step2_locked_sub', 'Complete Step 1 to unlock task');
  }

  setVisible(doneBadge, unlocked && Boolean(lesson.exampleCode && lesson.exampleCode.trim()));

  if (continueBtn) {
    continueBtn.disabled = !unlocked;
  }
  if (step1Hint) {
    step1Hint.textContent = unlocked
      ? tr(
          'code_step1_ready_prompt',
          'Great! You saw the example run. Now continue to Step 2 to write your own implementation.'
        )
      : tr(
          'code_step1_run_prompt',
          'Step 1: Run the worked example above to see how it works, then continue to your coding task.'
        );
  }

  if (nextStage === 'practice') {
    window.setTimeout(() => {
      editor?.focus();
    }, 30);
  }
}

function selectLesson(index: number): void {
  if (!activeCourse || activeLessons.length === 0) return;
  activeLessonIndex = Math.max(0, Math.min(activeLessons.length - 1, index));
  const lesson = activeLessons[activeLessonIndex];

  updateUrlParams(activeCourse.id, lesson.id);
  renderSidebar();
  resetResultsUI();

  const guestGate = document.getElementById('lesson-guest-gate');
  const mainContent = document.getElementById('lesson-main-content');

  // Guests can only access Lesson 1 (index 0)
  if (activeLessonIndex > 0 && !isSignedIn()) {
    setVisible(guestGate, true);
    setVisible(mainContent, false);
    return;
  }

  setVisible(guestGate, false);
  setVisible(mainContent, true);

  const progress = getProgress(activeCourse.id, lesson.id);
  const completed = Boolean(progress?.completed);

  const stepEl = document.getElementById('lesson-step-label');
  const titleEl = document.getElementById('lesson-title');
  const statusEl = document.getElementById('lesson-status-badge');
  const attemptsEl = document.getElementById('lesson-attempts-badge');
  const explEl = document.getElementById('lesson-explanation');
  const exampleSection = document.getElementById('lesson-example-section');
  const exampleCodeEl = document.getElementById('lesson-example-code');
  const taskEl = document.getElementById('lesson-task-desc');
  const fnNameEl = document.getElementById('lesson-fn-name');
  const editorLangEl = document.getElementById('editor-lang-label');
  const hintBtn = document.getElementById('toggle-hint-btn');
  const hintText = document.getElementById('lesson-hint-text');
  const solutionBtn = document.getElementById('toggle-solution-btn');
  const solutionCodeEl = document.getElementById('lesson-solution-code');
  const nextBtn = document.getElementById('next-lesson-btn') as HTMLButtonElement | null;

  if (stepEl) {
    stepEl.textContent = tr('code_lesson_step', 'Lesson {n} of {total}', {
      n: activeLessonIndex + 1,
      total: activeLessons.length,
    });
  }
  if (titleEl) titleEl.textContent = lesson.title;
  if (statusEl) {
    statusEl.textContent = completed
      ? tr('code_status_completed', 'Completed')
      : tr('code_status_in_progress', 'In Progress');
    statusEl.classList.toggle('is-completed', completed);
  }
  if (attemptsEl) {
    const attempts = progress?.attempts ?? 0;
    if (attempts > 0) {
      attemptsEl.textContent = tr('code_attempts_count', '{n} attempts', { n: attempts });
      setVisible(attemptsEl, true);
    } else {
      setVisible(attemptsEl, false);
    }
  }

  // Sanitized Markdown via DOMPurify
  if (explEl) {
    explEl.innerHTML = renderSafeMarkdown(lesson.explanation);
  }

  if (lesson.exampleCode && lesson.exampleCode.trim()) {
    setVisible(exampleSection, true);
    if (exampleCodeEl) exampleCodeEl.textContent = lesson.exampleCode;
  } else {
    setVisible(exampleSection, false);
  }

  if (taskEl) {
    taskEl.innerHTML = renderSafeMarkdown(lesson.task);
  }
  if (fnNameEl) {
    fnNameEl.textContent = lesson.functionName;
  }
  if (editorLangEl) {
    editorLangEl.textContent = lesson.language === 'javascript' ? 'JavaScript' : 'Python';
  }

  if (lesson.hint && lesson.hint.trim()) {
    setVisible(hintBtn, true);
    if (hintText) hintText.innerHTML = renderSafeMarkdown(lesson.hint);
  } else {
    setVisible(hintBtn, false);
  }

  if (lesson.solution && lesson.solution.trim()) {
    setVisible(solutionBtn, true);
    if (solutionCodeEl) solutionCodeEl.textContent = lesson.solution;
  } else {
    setVisible(solutionBtn, false);
  }

  const initialCode =
    progress && typeof progress.lastCode === 'string' && progress.lastCode.trim().length > 0
      ? progress.lastCode
      : lesson.starterCode;
  ensureEditor(initialCode, lesson.language);

  // Always start in Step 1 (Learn the Example) unless the lesson has no example
  setLessonStage(lesson.exampleCode && lesson.exampleCode.trim() ? 'learn' : 'practice');
  renderTutorThread();

  updateNextButtonState();

  if (completed && !isSignedIn() && activeLessonIndex === 0 && activeLessons.length > 1) {
    setVisible(document.getElementById('lesson-guest-passed-banner'), true);
  }

  if (nextBtn) {
    const isLast = activeLessonIndex >= activeLessons.length - 1;
    nextBtn.textContent = isLast
      ? tr('code_finish_course', 'Back to Courses')
      : `${tr('code_next_lesson', 'Next lesson')} →`;
  }
}

function updateNextButtonState(): void {
  const nextBtn = document.getElementById('next-lesson-btn') as HTMLButtonElement | null;
  if (!nextBtn || !activeCourse) return;
  const lesson = activeLessons[activeLessonIndex];
  if (!lesson) {
    nextBtn.disabled = true;
    return;
  }
  const completed = Boolean(getProgress(activeCourse.id, lesson.id)?.completed);
  nextBtn.disabled = !completed;
}

// --- Code Execution Handlers ---

async function handleRunExample(): Promise<void> {
  if (isRunning || !activeCourse) return;
  const lesson = activeLessons[activeLessonIndex];
  if (!lesson || !lesson.exampleCode.trim()) return;

  const btn = document.getElementById('run-example-btn') as HTMLButtonElement | null;
  const wrap = document.getElementById('lesson-example-output-wrap');
  const pre = document.getElementById('lesson-example-output');

  isRunning = true;
  if (btn) btn.disabled = true;
  setVisible(wrap, true);
  if (pre) {
    pre.classList.remove('is-error');
    pre.textContent = tr('code_running', 'Running...');
  }

  try {
    const result = await runCodeInWorker({
      language: lesson.language,
      mode: 'example',
      code: lesson.exampleCode,
    });

    if (pre) {
      if (result.error) {
        pre.classList.add('is-error');
        pre.textContent = result.stdout ? `${result.stdout}\n\n${result.error}` : result.error;
      } else {
        pre.classList.remove('is-error');
        pre.textContent = result.stdout || tr('code_no_output', '(no output)');
      }
    }

    // Running the worked example unlocks Step 2 (Practice & AI Review)
    markExampleLearned(activeCourse.id, lesson.id);
    setLessonStage(activeLessonStage);
  } finally {
    isRunning = false;
    if (btn) btn.disabled = false;
  }
}

function renderAiReviewState(
  mode: 'loading' | 'result' | 'error',
  payload?: { review?: AiCodeReviewResult; errorMessage?: string }
): void {
  const card = document.getElementById('lesson-ai-review-card');
  const verdictEl = document.getElementById('lesson-ai-review-verdict');
  const badgeEl = document.getElementById('lesson-ai-review-badge');
  const feedbackEl = document.getElementById('lesson-ai-review-feedback');
  const conceptEl = document.getElementById('lesson-ai-review-concept');
  const suggList = document.getElementById('lesson-ai-review-suggestions');
  if (!card) return;

  setVisible(card, true);
  card.classList.remove('is-loading', 'is-approved', 'is-revise', 'is-error');

  if (mode === 'loading') {
    card.classList.add('is-loading');
    if (verdictEl) verdictEl.textContent = tr('code_ai_review_checking', 'AI is reviewing your implementation...');
    if (badgeEl) badgeEl.textContent = tr('code_ai_review_checking_badge', 'Reviewing');
    if (feedbackEl) feedbackEl.textContent = '';
    setVisible(conceptEl, false);
    setVisible(suggList, false);
    return;
  }

  if (mode === 'error') {
    card.classList.add('is-error');
    if (verdictEl) verdictEl.textContent = tr('code_ai_review_label', 'AI Implementation Review');
    if (badgeEl) badgeEl.textContent = tr('code_ai_review_error_badge', 'Unavailable');
    if (feedbackEl) {
      feedbackEl.textContent =
        payload?.errorMessage || 'Could not reach the AI code reviewer right now.';
    }
    setVisible(conceptEl, false);
    setVisible(suggList, false);
    return;
  }

  const review = payload?.review;
  if (!review) return;

  card.classList.add(review.approved ? 'is-approved' : 'is-revise');
  if (verdictEl) verdictEl.textContent = review.verdictTitle;
  if (badgeEl) {
    badgeEl.textContent = review.approved
      ? tr('code_ai_review_approved_badge', 'Approved ✓')
      : tr('code_ai_review_revise_badge', 'Needs Revision');
  }
  if (feedbackEl) feedbackEl.textContent = review.feedback;

  if (conceptEl && review.conceptCheck) {
    conceptEl.textContent = `${tr('code_ai_review_concept_prefix', 'Concept link:')} ${review.conceptCheck}`;
    setVisible(conceptEl, true);
  } else {
    setVisible(conceptEl, false);
  }

  if (suggList && review.suggestions.length > 0) {
    suggList.textContent = '';
    review.suggestions.forEach((tip) => {
      const li = document.createElement('li');
      li.textContent = tip;
      suggList.appendChild(li);
    });
    setVisible(suggList, true);
  } else {
    setVisible(suggList, false);
  }
}

function renderTestResults(result: CodeRunResult): void {
  const resultsArea = document.getElementById('lesson-results-area');
  const errorBox = document.getElementById('lesson-run-error');
  const stdoutWrap = document.getElementById('lesson-stdout-wrap');
  const stdoutPre = document.getElementById('lesson-stdout-pre');
  const testsWrap = document.getElementById('lesson-tests-wrap');
  const summaryEl = document.getElementById('lesson-tests-summary');
  const tbody = document.getElementById('lesson-tests-tbody');

  setVisible(resultsArea, true);

  if (result.error) {
    if (errorBox) errorBox.textContent = result.error;
    setVisible(errorBox, true);
  } else {
    setVisible(errorBox, false);
  }

  if (result.stdout && result.stdout.trim().length > 0) {
    if (stdoutPre) stdoutPre.textContent = result.stdout;
    setVisible(stdoutWrap, true);
  } else {
    setVisible(stdoutWrap, false);
  }

  if (result.tests.length > 0 && tbody && summaryEl) {
    setVisible(testsWrap, true);
    const passedCount = result.tests.filter((t) => t.passed).length;
    summaryEl.className = `lesson-tests-summary ${result.allPassed ? 'is-pass' : 'is-fail'}`;
    summaryEl.textContent = result.allPassed
      ? tr('code_all_tests_passed', 'All {total} tests passed!', { total: result.tests.length })
      : tr('code_some_tests_failed', '{passed} of {total} tests passed', {
          passed: passedCount,
          total: result.tests.length,
        });

    tbody.textContent = '';
    result.tests.forEach((tc) => {
      const trEl = document.createElement('tr');
      trEl.className = tc.passed ? 'is-pass' : 'is-fail';

      const idxTd = document.createElement('td');
      idxTd.textContent = String(tc.index + 1);

      const inTd = document.createElement('td');
      const inCode = document.createElement('code');
      inCode.textContent = formatArgs(tc.args);
      inTd.appendChild(inCode);

      const expTd = document.createElement('td');
      const expCode = document.createElement('code');
      expCode.textContent = formatVal(tc.expected);
      expTd.appendChild(expCode);

      const gotTd = document.createElement('td');
      const gotCode = document.createElement('code');
      gotCode.textContent = tc.error ? tc.error : formatVal(tc.got);
      gotTd.appendChild(gotCode);

      const statusTd = document.createElement('td');
      const pill = document.createElement('span');
      pill.className = `test-status-pill ${tc.passed ? 'is-pass' : 'is-fail'}`;
      pill.textContent = tc.passed
        ? tr('code_pass', 'Pass')
        : tr('code_fail', 'Fail');
      statusTd.appendChild(pill);

      trEl.appendChild(idxTd);
      trEl.appendChild(inTd);
      trEl.appendChild(expTd);
      trEl.appendChild(gotTd);
      trEl.appendChild(statusTd);
      tbody.appendChild(trEl);
    });
  } else {
    setVisible(testsWrap, false);
  }
}

async function runAiImplementationCheck(
  course: CodingCourseRecord,
  lesson: CourseLessonRecord,
  code: string,
  testResult: CodeRunResult | null
): Promise<{ review: AiCodeReviewResult | null; hadError: boolean }> {
  const aiBtn = document.getElementById('ai-review-only-btn') as HTMLButtonElement | null;
  isAiReviewing = true;
  if (aiBtn) aiBtn.disabled = true;
  renderAiReviewState('loading');

  try {
    const ctx = buildLessonAiContext(course, lesson, code, getCurrentUiLang());
    const review = await requestAiCodeReview({ lesson: ctx, testResult });
    latestAiReview = review;
    renderAiReviewState('result', { review });
    return { review, hadError: false };
  } catch (err) {
    latestAiReview = null;
    const msg = err instanceof Error ? err.message : 'AI review failed.';
    renderAiReviewState('error', { errorMessage: msg });
    return { review: null, hadError: true };
  } finally {
    isAiReviewing = false;
    if (aiBtn) aiBtn.disabled = false;
  }
}

async function handleAiReviewOnly(): Promise<void> {
  if (isRunning || isAiReviewing || !activeCourse || !editor) return;
  const lesson = activeLessons[activeLessonIndex];
  if (!lesson) return;
  const code = editor.getCode();
  await runAiImplementationCheck(activeCourse, lesson, code, latestTestResult);
}

async function handleRunTests(): Promise<void> {
  if (isRunning || isAiReviewing || !activeCourse || !editor) return;
  const lesson = activeLessons[activeLessonIndex];
  if (!lesson) return;

  const runBtn = document.getElementById('run-tests-btn') as HTMLButtonElement | null;
  const code = editor.getCode();

  isRunning = true;
  if (runBtn) runBtn.disabled = true;

  try {
    const result = await runCodeInWorker({
      language: lesson.language,
      mode: 'tests',
      code,
      functionName: lesson.functionName,
      tests: lesson.tests,
    });

    latestTestResult = result;
    renderTestResults(result);

    // Ask Gemini AI to inspect the student's actual implementation against the example & task
    const { review, hadError } = await runAiImplementationCheck(activeCourse, lesson, code, result);

    // Lesson passes when tests pass AND AI approves implementation (or if AI service is unavailable, tests passing still unblocks progress)
    const implementationApproved = result.allPassed && (hadError || Boolean(review?.approved));

    const prev = getProgress(activeCourse.id, lesson.id);
    const completed = Boolean(prev?.completed || implementationApproved);
    const attempts = (prev?.attempts ?? 0) + 1;

    const savePayload = {
      courseId: activeCourse.id,
      lessonId: lesson.id,
      completed,
      attempts,
      lastCode: code,
    };

    if (isSignedIn()) {
      try {
        const rec = await saveUserLessonProgress(savePayload);
        progressMap.set(`${rec.courseId}::${rec.lessonId}`, rec);
      } catch {
        progressMap.set(`${activeCourse.id}::${lesson.id}`, {
          id: `${activeCourse.id}__${lesson.id}`,
          ownerId: cloudSnap?.user?.uid || '',
          ...savePayload,
          updatedAtMs: Date.now(),
        });
      }
    } else if (activeLessonIndex === 0) {
      const rec = saveGuestLessonProgress(savePayload);
      progressMap.set(`${rec.courseId}::${rec.lessonId}`, rec);
      if (completed && activeLessons.length > 1) {
        setVisible(document.getElementById('lesson-guest-passed-banner'), true);
      }
    }

    const statusEl = document.getElementById('lesson-status-badge');
    const attemptsEl = document.getElementById('lesson-attempts-badge');
    if (statusEl && completed) {
      statusEl.textContent = tr('code_status_completed', 'Completed');
      statusEl.classList.add('is-completed');
    }
    if (attemptsEl) {
      attemptsEl.textContent = tr('code_attempts_count', '{n} attempts', { n: attempts });
      setVisible(attemptsEl, true);
    }

    renderStudioHeader();
    renderSidebar();
    updateNextButtonState();
  } finally {
    isRunning = false;
    if (runBtn) runBtn.disabled = false;
  }
}

// --- Multi-Turn Gemini AI Coding Tutor Chat ---

function getActiveLessonHistory(): AiTutorMessage[] {
  if (!activeCourse) return [];
  const lesson = activeLessons[activeLessonIndex];
  if (!lesson) return [];
  const key = getLessonKey(activeCourse.id, lesson.id);
  let hist = tutorHistoryByLesson.get(key);
  if (!hist) {
    hist = [];
    tutorHistoryByLesson.set(key, hist);
  }
  return hist;
}

function buildLatestStatusSummary(): string {
  const parts: string[] = [];
  if (latestTestResult) {
    parts.push(summarizeTestRunForAi(latestTestResult));
  }
  if (latestAiReview) {
    parts.push(
      `AI Review (${latestAiReview.approved ? 'APPROVED' : 'NEEDS REVISION'}): ${latestAiReview.verdictTitle} — ${latestAiReview.feedback}`
    );
  }
  return parts.join('\n');
}

function renderTutorThread(extraStatus?: { thinking?: boolean; error?: string }): void {
  const container = document.getElementById('ai-tutor-messages');
  if (!container || !activeCourse) return;
  const lesson = activeLessons[activeLessonIndex];
  if (!lesson) return;

  container.textContent = '';

  const welcomeMsg = document.createElement('div');
  welcomeMsg.className = 'ai-tutor-msg is-model is-welcome';
  const welcomeRole = document.createElement('div');
  welcomeRole.className = 'ai-tutor-msg-role';
  welcomeRole.textContent = tr('code_tutor_kicker', 'AI Coding Tutor');
  const welcomeBody = document.createElement('div');
  welcomeBody.className = 'ai-tutor-msg-body lesson-markdown';
  welcomeBody.innerHTML = renderSafeMarkdown(
    tr(
      'code_tutor_welcome',
      'Hi! I am your **AI Coding Tutor** for **{title}**. Start by running the worked example in Step 1—ask me anything about how it works, or ask for feedback as you write `{fn}`!',
      { title: lesson.title, fn: lesson.functionName }
    )
  );
  welcomeMsg.appendChild(welcomeRole);
  welcomeMsg.appendChild(welcomeBody);
  container.appendChild(welcomeMsg);

  const history = getActiveLessonHistory();
  history.forEach((entry) => {
    const bubble = document.createElement('div');
    bubble.className = `ai-tutor-msg ${entry.role === 'user' ? 'is-user' : 'is-model'}`;

    const roleLabel = document.createElement('div');
    roleLabel.className = 'ai-tutor-msg-role';
    roleLabel.textContent =
      entry.role === 'user'
        ? tr('nav_account', 'You')
        : tr('code_tutor_kicker', 'AI Coding Tutor');

    const body = document.createElement('div');
    body.className = 'ai-tutor-msg-body lesson-markdown';
    if (entry.role === 'user') {
      body.textContent = entry.text;
    } else {
      body.innerHTML = renderSafeMarkdown(entry.text);
    }

    bubble.appendChild(roleLabel);
    bubble.appendChild(body);
    container.appendChild(bubble);
  });

  if (extraStatus?.thinking) {
    const thinking = document.createElement('div');
    thinking.className = 'ai-tutor-msg is-model is-thinking';
    thinking.textContent = tr('code_tutor_thinking', 'Tutor is thinking...');
    container.appendChild(thinking);
  }

  if (extraStatus?.error) {
    const errDiv = document.createElement('div');
    errDiv.className = 'ai-tutor-msg is-error';
    errDiv.setAttribute('role', 'alert');
    errDiv.textContent = extraStatus.error;
    container.appendChild(errDiv);
  }

  container.scrollTop = container.scrollHeight;
}

async function sendTutorPrompt(rawText: string): Promise<void> {
  if (isTutorSending || !activeCourse) return;
  const lesson = activeLessons[activeLessonIndex];
  if (!lesson) return;

  const text = rawText.trim();
  if (!text) return;

  const input = document.getElementById('ai-tutor-input') as HTMLTextAreaElement | null;
  const sendBtn = document.getElementById('ai-tutor-send-btn') as HTMLButtonElement | null;
  const history = getActiveLessonHistory();
  const priorHistory = history.slice();

  history.push({ role: 'user', text });
  if (input) input.value = '';
  isTutorSending = true;
  if (sendBtn) sendBtn.disabled = true;
  renderTutorThread({ thinking: true });

  try {
    const userCode = editor ? editor.getCode() : lesson.starterCode;
    const ctx = buildLessonAiContext(activeCourse, lesson, userCode, getCurrentUiLang());
    const res = await sendAiTutorChatMessage({
      message: text,
      history: priorHistory,
      lesson: ctx,
      latestStatus: buildLatestStatusSummary(),
    });
    history.push({ role: 'model', text: res.reply });
    renderTutorThread();
  } catch (err) {
    // Keep user message visible, show honest error without fabricating a reply
    const msg = err instanceof Error ? err.message : 'Failed to reach AI Coding Tutor.';
    renderTutorThread({ error: msg });
  } finally {
    isTutorSending = false;
    if (sendBtn) sendBtn.disabled = false;
  }
}

// --- Navigation Between Catalog & Studio ---

async function openCourse(courseId: string, preferredLessonId?: string | null): Promise<void> {
  const catalogView = document.getElementById('courses-catalog-view');
  const studioView = document.getElementById('course-studio-view');

  const data = await getPublishedCourseWithLessons(courseId);
  if (!data || data.lessons.length === 0) {
    closeCourse();
    return;
  }

  activeCourse = data.course;
  activeLessons = data.lessons;

  setVisible(catalogView, false);
  setVisible(studioView, true);

  if (activeCourse.language === 'python') {
    const py = getPythonStatus();
    updatePythonStatusUI(py.status, py.error);
    preloadPythonRuntime();
  } else {
    updatePythonStatusUI('idle');
  }

  let startIdx = 0;
  if (preferredLessonId) {
    const foundIdx = activeLessons.findIndex((l) => l.id === preferredLessonId);
    if (foundIdx >= 0 && isLessonUnlocked(foundIdx)) {
      startIdx = foundIdx;
    }
  } else if (isSignedIn()) {
    // Open the first uncompleted unlocked lesson for convenience
    const firstTodo = activeLessons.findIndex(
      (l, i) => isLessonUnlocked(i) && !getProgress(activeCourse!.id, l.id)?.completed
    );
    if (firstTodo >= 0) {
      startIdx = firstTodo;
    }
  }

  renderStudioHeader();
  selectLesson(startIdx);
}

function closeCourse(): void {
  activeCourse = null;
  activeLessons = [];
  activeLessonIndex = 0;
  updateUrlParams(null);
  setVisible(document.getElementById('course-studio-view'), false);
  setVisible(document.getElementById('courses-catalog-view'), true);
  renderCatalog();
}

async function refreshProgressForCurrentUser(): Promise<void> {
  if (isSignedIn() && cloudSnap?.user?.uid) {
    try {
      progressMap = await listUserCourseProgress(cloudSnap.user.uid);
    } catch {
      progressMap = new Map();
    }
  } else {
    progressMap = loadGuestProgressMap();
  }

  if (activeCourse) {
    renderStudioHeader();
    renderSidebar();
    selectLesson(activeLessonIndex);
  } else {
    renderCatalog();
  }
}

// --- Wiring ---

function bindEvents(): void {
  document.querySelectorAll<HTMLButtonElement>('[data-course-lang]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const val = btn.getAttribute('data-course-lang');
      langFilter = val === 'python' || val === 'javascript' ? val : 'all';
      document.querySelectorAll<HTMLButtonElement>('[data-course-lang]').forEach((b) => {
        const active = b.getAttribute('data-course-lang') === langFilter;
        b.classList.toggle('active', active);
        b.setAttribute('aria-pressed', active ? 'true' : 'false');
      });
      renderCatalog();
    });
  });

  document.getElementById('course-back-btn')?.addEventListener('click', () => closeCourse());
  document.getElementById('lesson-step-learn-btn')?.addEventListener('click', () => {
    setLessonStage('learn');
  });
  document.getElementById('lesson-step-practice-btn')?.addEventListener('click', () => {
    setLessonStage('practice');
  });
  document.getElementById('continue-to-task-btn')?.addEventListener('click', () => {
    setLessonStage('practice');
  });
  document.getElementById('back-to-example-btn')?.addEventListener('click', () => {
    setLessonStage('learn');
  });

  document.getElementById('run-example-btn')?.addEventListener('click', () => {
    void handleRunExample();
  });
  document.getElementById('run-tests-btn')?.addEventListener('click', () => {
    void handleRunTests();
  });
  document.getElementById('ai-review-only-btn')?.addEventListener('click', () => {
    void handleAiReviewOnly();
  });

  // Multi-turn AI Coding Tutor chat bindings
  const tutorForm = document.getElementById('ai-tutor-form') as HTMLFormElement | null;
  const tutorInput = document.getElementById('ai-tutor-input') as HTMLTextAreaElement | null;
  tutorForm?.addEventListener('submit', (e) => {
    e.preventDefault();
    if (tutorInput) {
      void sendTutorPrompt(tutorInput.value);
    }
  });
  tutorInput?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      void sendTutorPrompt(tutorInput.value);
    }
  });
  document.getElementById('ai-tutor-clear-btn')?.addEventListener('click', () => {
    if (!activeCourse) return;
    const lesson = activeLessons[activeLessonIndex];
    if (!lesson) return;
    tutorHistoryByLesson.set(getLessonKey(activeCourse.id, lesson.id), []);
    renderTutorThread();
  });
  document.querySelectorAll<HTMLButtonElement>('[data-tutor-prompt-key]').forEach((chip) => {
    chip.addEventListener('click', () => {
      const promptText = (chip.textContent || '').trim();
      if (promptText) {
        void sendTutorPrompt(promptText);
      }
    });
  });

  document.getElementById('toggle-hint-btn')?.addEventListener('click', () => {
    const box = document.getElementById('lesson-hint-box');
    if (box) setVisible(box, Boolean(box.hidden));
  });

  document.getElementById('toggle-solution-btn')?.addEventListener('click', () => {
    const box = document.getElementById('lesson-solution-box');
    if (box) setVisible(box, Boolean(box.hidden));
  });

  document.getElementById('use-solution-btn')?.addEventListener('click', () => {
    const lesson = activeLessons[activeLessonIndex];
    if (lesson && lesson.solution && editor) {
      editor.setCode(lesson.solution);
      editor.focus();
    }
  });

  document.getElementById('reset-code-btn')?.addEventListener('click', () => {
    const lesson = activeLessons[activeLessonIndex];
    if (!lesson || !editor) return;
    const modal = getQuizApp().Modal;
    if (modal && typeof modal.openConfirm === 'function') {
      modal.openConfirm({
        title: tr('code_reset_confirm_title', 'Reset starter code?'),
        message: tr(
          'code_reset_confirm_msg',
          'This will replace your current code in the editor with the original starter code.'
        ),
        confirmLabel: tr('code_reset_btn', 'Reset'),
        onConfirm: () => {
          editor?.setCode(lesson.starterCode);
          editor?.focus();
        },
      });
    } else {
      editor.setCode(lesson.starterCode);
    }
  });

  document.getElementById('next-lesson-btn')?.addEventListener('click', () => {
    if (!activeCourse) return;
    if (activeLessonIndex >= activeLessons.length - 1) {
      closeCourse();
      return;
    }
    const nextIdx = activeLessonIndex + 1;
    if (!isSignedIn()) {
      selectLesson(nextIdx);
      return;
    }
    if (isLessonUnlocked(nextIdx)) {
      selectLesson(nextIdx);
    }
  });

  const openSignIn = () => openLoginScreen({ context: 'user' });
  document.getElementById('courses-guest-signin-btn')?.addEventListener('click', openSignIn);
  document.getElementById('lesson-guest-signin-btn')?.addEventListener('click', openSignIn);
  document.getElementById('lesson-guest-passed-signin-btn')?.addEventListener('click', openSignIn);
  document.getElementById('lesson-guest-back-l1-btn')?.addEventListener('click', () => {
    selectLesson(0);
  });

  document.getElementById('nav-prompt-btn')?.addEventListener('click', () => {
    getQuizApp().Modal?.openPromptModal?.();
  });
  document.getElementById('footer-prompt-link')?.addEventListener('click', (e) => {
    e.preventDefault();
    getQuizApp().Modal?.openPromptModal?.();
  });

  // Sync CodeMirror dark/light theme when footer theme toggle changes data-theme
  const observer = new MutationObserver(() => {
    editor?.setDark(isDarkTheme());
  });
  observer.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ['data-theme'],
  });

  onPythonStatusChange((status, err) => {
    updatePythonStatusUI(status, err);
  });

  window.addEventListener('beforeunload', () => {
    disposeCodeRunners();
  });
}

async function init(): Promise<void> {
  const qa = getQuizApp();
  qa.Theme?.init?.();
  qa.I18n?.init?.();
  qa.Modal?.init?.();
  qa.CsvVault?.init?.();

  bindEvents();

  qa.I18n?.onChange?.(() => {
    if (activeCourse) {
      renderStudioHeader();
      renderSidebar();
      setLessonStage(activeLessonStage);
      renderTutorThread();
      const py = getPythonStatus();
      updatePythonStatusUI(py.status, py.error);
    } else {
      renderCatalog();
    }
  });

  publishedCourses = await listPublishedCourses();
  progressMap = loadGuestProgressMap();

  const params = new URLSearchParams(window.location.search);
  const initialCourseId = params.get('course') || params.get('id');
  const initialLessonId = params.get('lesson');

  if (initialCourseId) {
    await openCourse(initialCourseId, initialLessonId);
  } else {
    renderCatalog();
  }

  let lastUid: string | null = null;
  subscribe((snap) => {
    cloudSnap = snap;
    const currentUid = snap.isSignedIn && snap.user?.emailVerified ? snap.user.uid : null;
    if (snap.authReady && currentUid !== lastUid) {
      lastUid = currentUid;
      void refreshProgressForCurrentUser();
    } else if (snap.authReady && !activeCourse) {
      renderCatalog();
    }
  });
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', () => {
    void init();
  });
} else {
  void init();
}
