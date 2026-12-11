import {
  subscribe,
  signOut,
  openLoginScreen,
  checkAdminAccess,
  type AdminAccessResult,
} from './firebase-client';
import {
  listAllCoursesAsAdmin,
  listCourseLessonsAsAdmin,
  saveCourseAsAdmin,
  deleteCourseAsAdmin,
  saveLessonAsAdmin,
  deleteLessonAsAdmin,
  reorderLessonsAsAdmin,
  bulkImportLessonsAsAdmin,
  seedPythonBasicsToFirestore,
  type SaveLessonInput,
} from './courses/courses-db';
import {
  parseCourseCsvText,
  validateCourseCsvRow,
  parseTestsSpec,
  formatTestsSpec,
  serializeCourseLessonsToCsv,
} from './courses/csv-utils';
import { getSeedPythonBasicsLessons } from './courses/seed-python-basics';
import type {
  CodingCourseRecord,
  CourseCsvRowDraft,
  CourseLanguage,
  CourseLessonRecord,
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
  CsvVault?: {
    init?: () => void;
  };
  Modal?: {
    init?: () => void;
    openPromptModal?: () => void;
    openConfirm: (opts: {
      title: string;
      message: string;
      confirmLabel?: string;
      cancelLabel?: string;
      onConfirm: () => void;
    }) => void;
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

function triggerCsvDownload(fileName: string, content: string): void {
  const safeName = fileName.replace(/[^a-zA-Z0-9._-]+/g, '-').slice(0, 100) || 'course-lessons.csv';
  const blob = new Blob([content], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = safeName.endsWith('.csv') ? safeName : `${safeName}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

// --- State ---
let currentAccess: AdminAccessResult | null = null;
let courses: CodingCourseRecord[] = [];
let selectedCourseId: string | null = null;
let selectedLessons: CourseLessonRecord[] = [];
let csvDraftRows: CourseCsvRowDraft[] = [];
let editingCsvRowIndex: number | null = null;
let isEvaluating = false;

function showBanner(msg: string, isError = false): void {
  const banner = document.getElementById('admin-courses-banner');
  if (!banner) return;
  if (!msg) {
    banner.textContent = '';
    banner.classList.remove('is-error', 'is-success', 'account-banner--error', 'account-banner--success');
    setVisible(banner, false);
    return;
  }
  banner.textContent = msg;
  banner.classList.toggle('is-error', isError);
  banner.classList.toggle('is-success', !isError);
  banner.classList.toggle('account-banner--error', isError);
  banner.classList.toggle('account-banner--success', !isError);
  setVisible(banner, true);
}

function getSelectedCourse(): CodingCourseRecord | null {
  if (!selectedCourseId) return null;
  return courses.find((c) => c.id === selectedCourseId) || null;
}

function renderStats(): void {
  const totalEl = document.getElementById('adm-course-stat-total');
  const pubEl = document.getElementById('adm-course-stat-pub');
  const draftEl = document.getElementById('adm-course-stat-draft');
  const lessonsEl = document.getElementById('adm-course-stat-lessons');

  const publishedCount = courses.filter((c) => c.published).length;
  const totalLessons = courses.reduce((sum, c) => sum + Math.max(0, c.lessonCount), 0);

  if (totalEl) totalEl.textContent = String(courses.length);
  if (pubEl) pubEl.textContent = String(publishedCount);
  if (draftEl) draftEl.textContent = String(courses.length - publishedCount);
  if (lessonsEl) lessonsEl.textContent = String(totalLessons);
}

function renderCoursesList(): void {
  const listEl = document.getElementById('admin-courses-list');
  const emptyEl = document.getElementById('admin-courses-empty');
  const countEl = document.getElementById('adm-course-list-count');
  if (!listEl) return;

  if (countEl) {
    countEl.textContent = tr('adm_course_count', '{n} courses', { n: courses.length });
  }

  listEl.textContent = '';
  setVisible(emptyEl, courses.length === 0);

  courses.forEach((course) => {
    const row = document.createElement('div');
    row.className = 'admin-course-row';
    if (course.id === selectedCourseId) row.classList.add('is-selected');

    const info = document.createElement('div');
    info.className = 'admin-course-row-info';

    const titleLine = document.createElement('div');
    titleLine.className = 'admin-course-row-title-line';
    const emoji = document.createElement('span');
    emoji.textContent = course.emoji || '🐍';
    const titleStrong = document.createElement('strong');
    titleStrong.textContent = course.title;
    const langBadge = document.createElement('span');
    langBadge.className = `course-lang-badge is-${course.language}`;
    langBadge.textContent = course.language === 'javascript' ? 'JS' : 'Python';
    const pubBadge = document.createElement('span');
    pubBadge.className = `admin-pub-badge ${course.published ? 'is-published' : 'is-draft'}`;
    pubBadge.textContent = course.published
      ? tr('adm_course_published', 'Published')
      : tr('adm_course_draft', 'Draft');

    titleLine.appendChild(emoji);
    titleLine.appendChild(titleStrong);
    titleLine.appendChild(langBadge);
    titleLine.appendChild(pubBadge);

    const meta = document.createElement('div');
    meta.className = 'admin-course-row-meta';
    meta.textContent = `${course.lessonCount} ${tr('code_lessons_word', 'lessons')} · ${course.description}`;

    info.appendChild(titleLine);
    info.appendChild(meta);

    const actions = document.createElement('div');
    actions.className = 'admin-course-row-actions';

    const manageBtn = document.createElement('button');
    manageBtn.type = 'button';
    manageBtn.className = course.id === selectedCourseId ? 'btn btn-primary btn-sm' : 'btn btn-secondary btn-sm';
    manageBtn.textContent = tr('adm_course_manage_lessons', 'Lessons');
    manageBtn.addEventListener('click', () => {
      void selectCourse(course.id);
    });

    const editBtn = document.createElement('button');
    editBtn.type = 'button';
    editBtn.className = 'btn btn-secondary btn-sm';
    editBtn.textContent = tr('adm_edit', 'Edit');
    editBtn.addEventListener('click', () => populateCourseFormForEdit(course));

    const delBtn = document.createElement('button');
    delBtn.type = 'button';
    delBtn.className = 'btn btn-secondary btn-sm admin-btn-danger';
    delBtn.textContent = tr('adm_delete', 'Delete');
    delBtn.addEventListener('click', () => confirmDeleteCourse(course));

    actions.appendChild(manageBtn);
    actions.appendChild(editBtn);
    actions.appendChild(delBtn);

    row.appendChild(info);
    row.appendChild(actions);
    listEl.appendChild(row);
  });
}

function populateCourseFormForEdit(course: CodingCourseRecord): void {
  const idInput = document.getElementById('course-edit-id') as HTMLInputElement | null;
  const emojiInput = document.getElementById('course-emoji-input') as HTMLInputElement | null;
  const titleInput = document.getElementById('course-title-input') as HTMLInputElement | null;
  const descInput = document.getElementById('course-desc-input') as HTMLTextAreaElement | null;
  const langSelect = document.getElementById('course-lang-select') as HTMLSelectElement | null;
  const pubCheck = document.getElementById('course-published-check') as HTMLInputElement | null;
  const heading = document.getElementById('course-form-heading');
  const cancelBtn = document.getElementById('course-form-reset-btn');

  if (idInput) idInput.value = course.id;
  if (emojiInput) emojiInput.value = course.emoji;
  if (titleInput) titleInput.value = course.title;
  if (descInput) descInput.value = course.description;
  if (langSelect) langSelect.value = course.language;
  if (pubCheck) pubCheck.checked = course.published;
  if (heading) heading.textContent = tr('adm_course_edit_title', 'Edit Course');
  setVisible(cancelBtn, true);
  titleInput?.focus();
}

function resetCourseForm(): void {
  const form = document.getElementById('admin-course-form') as HTMLFormElement | null;
  form?.reset();
  const idInput = document.getElementById('course-edit-id') as HTMLInputElement | null;
  const emojiInput = document.getElementById('course-emoji-input') as HTMLInputElement | null;
  const pubCheck = document.getElementById('course-published-check') as HTMLInputElement | null;
  const heading = document.getElementById('course-form-heading');
  const cancelBtn = document.getElementById('course-form-reset-btn');
  if (idInput) idInput.value = '';
  if (emojiInput) emojiInput.value = '🐍';
  if (pubCheck) pubCheck.checked = true;
  if (heading) heading.textContent = tr('adm_course_create_title', 'Create New Course');
  setVisible(cancelBtn, false);
}

function confirmDeleteCourse(course: CodingCourseRecord): void {
  const runDelete = () => {
    void deleteCourseAsAdmin(course.id)
      .then(() => {
        if (selectedCourseId === course.id) {
          selectedCourseId = null;
          selectedLessons = [];
          setVisible(document.getElementById('admin-lessons-workspace'), false);
        }
        showBanner(tr('adm_course_deleted', 'Deleted course "{title}".', { title: course.title }));
        return refreshCourses();
      })
      .catch((err) => {
        showBanner(err instanceof Error ? err.message : 'Failed to delete course.', true);
      });
  };

  const modal = getQuizApp().Modal;
  if (modal && typeof modal.openConfirm === 'function') {
    modal.openConfirm({
      title: tr('adm_course_delete_title', 'Delete Course?'),
      message: tr(
        'adm_course_delete_msg',
        'Permanently delete "{title}" and all {count} of its lessons?',
        { title: course.title, count: course.lessonCount }
      ),
      confirmLabel: tr('adm_delete', 'Delete'),
      onConfirm: runDelete,
    });
  } else {
    runDelete();
  }
}

// --- Lessons Management ---

async function selectCourse(courseId: string): Promise<void> {
  selectedCourseId = courseId;
  renderCoursesList();
  clearCsvPreview();
  resetLessonForm();

  const course = getSelectedCourse();
  const workspace = document.getElementById('admin-lessons-workspace');
  if (!course) {
    setVisible(workspace, false);
    return;
  }

  setVisible(workspace, true);
  const emojiEl = document.getElementById('selected-course-emoji');
  const titleEl = document.getElementById('selected-course-title');
  const langEl = document.getElementById('selected-course-lang-badge');
  if (emojiEl) emojiEl.textContent = course.emoji;
  if (titleEl) titleEl.textContent = course.title;
  if (langEl) {
    langEl.textContent = course.language === 'javascript' ? 'JavaScript' : 'Python';
    langEl.className = `course-lang-badge is-${course.language}`;
  }

  try {
    selectedLessons = await listCourseLessonsAsAdmin(courseId);
    renderLessonsList();
    setDefaultNextLessonOrder();
  } catch (err) {
    showBanner(err instanceof Error ? err.message : 'Failed to load course lessons.', true);
  }
}

function setDefaultNextLessonOrder(): void {
  const orderInput = document.getElementById('lesson-order-input') as HTMLInputElement | null;
  const editId = (document.getElementById('lesson-edit-id') as HTMLInputElement | null)?.value || '';
  if (orderInput && !editId) {
    orderInput.value = String(selectedLessons.length + 1);
  }
}

function renderLessonsList(): void {
  const listEl = document.getElementById('admin-lessons-list');
  const emptyEl = document.getElementById('admin-lessons-empty');
  if (!listEl) return;

  listEl.textContent = '';
  setVisible(emptyEl, selectedLessons.length === 0);

  selectedLessons.forEach((lesson, idx) => {
    const row = document.createElement('div');
    row.className = 'admin-lesson-row';

    const left = document.createElement('div');
    left.className = 'admin-lesson-row-info';

    const num = document.createElement('span');
    num.className = 'admin-lesson-order-pill';
    num.textContent = `#${lesson.order}`;

    const copy = document.createElement('div');
    const title = document.createElement('strong');
    title.textContent = lesson.title;
    const sub = document.createElement('div');
    sub.className = 'admin-course-row-meta';
    sub.textContent = `fn: ${lesson.functionName}() · ${lesson.tests.length} tests`;
    copy.appendChild(title);
    copy.appendChild(sub);

    left.appendChild(num);
    left.appendChild(copy);

    const actions = document.createElement('div');
    actions.className = 'admin-course-row-actions';

    const upBtn = document.createElement('button');
    upBtn.type = 'button';
    upBtn.className = 'btn btn-secondary btn-sm';
    upBtn.textContent = '↑';
    upBtn.title = 'Move up';
    upBtn.disabled = idx === 0;
    upBtn.addEventListener('click', () => void moveLesson(idx, -1));

    const downBtn = document.createElement('button');
    downBtn.type = 'button';
    downBtn.className = 'btn btn-secondary btn-sm';
    downBtn.textContent = '↓';
    downBtn.title = 'Move down';
    downBtn.disabled = idx === selectedLessons.length - 1;
    downBtn.addEventListener('click', () => void moveLesson(idx, 1));

    const editBtn = document.createElement('button');
    editBtn.type = 'button';
    editBtn.className = 'btn btn-secondary btn-sm';
    editBtn.textContent = tr('adm_edit', 'Edit');
    editBtn.addEventListener('click', () => populateLessonFormForEdit(lesson));

    const delBtn = document.createElement('button');
    delBtn.type = 'button';
    delBtn.className = 'btn btn-secondary btn-sm admin-btn-danger';
    delBtn.textContent = tr('adm_delete', 'Delete');
    delBtn.addEventListener('click', () => confirmDeleteLesson(lesson));

    actions.appendChild(upBtn);
    actions.appendChild(downBtn);
    actions.appendChild(editBtn);
    actions.appendChild(delBtn);

    row.appendChild(left);
    row.appendChild(actions);
    listEl.appendChild(row);
  });
}

async function moveLesson(index: number, delta: -1 | 1): Promise<void> {
  const course = getSelectedCourse();
  if (!course) return;
  const target = index + delta;
  if (target < 0 || target >= selectedLessons.length) return;

  const reordered = [...selectedLessons];
  const [moved] = reordered.splice(index, 1);
  reordered.splice(target, 0, moved);
  reordered.forEach((l, i) => {
    l.order = i + 1;
  });
  selectedLessons = reordered;
  renderLessonsList();

  try {
    await reorderLessonsAsAdmin(course.id, selectedLessons);
    showBanner(tr('adm_lessons_reordered', 'Lesson order updated.'));
  } catch (err) {
    showBanner(err instanceof Error ? err.message : 'Failed to reorder lessons.', true);
    await selectCourse(course.id);
  }
}

function populateLessonFormForEdit(lesson: CourseLessonRecord): void {
  (document.getElementById('lesson-edit-id') as HTMLInputElement).value = lesson.id;
  (document.getElementById('lesson-order-input') as HTMLInputElement).value = String(lesson.order);
  (document.getElementById('lesson-title-input') as HTMLInputElement).value = lesson.title;
  (document.getElementById('lesson-fn-input') as HTMLInputElement).value = lesson.functionName;
  (document.getElementById('lesson-explanation-input') as HTMLTextAreaElement).value = lesson.explanation;
  (document.getElementById('lesson-task-input') as HTMLTextAreaElement).value = lesson.task;
  (document.getElementById('lesson-example-input') as HTMLTextAreaElement).value = lesson.exampleCode;
  (document.getElementById('lesson-starter-input') as HTMLTextAreaElement).value = lesson.starterCode;
  (document.getElementById('lesson-tests-input') as HTMLInputElement).value = formatTestsSpec(lesson.tests);
  (document.getElementById('lesson-hint-input') as HTMLTextAreaElement).value = lesson.hint || '';
  (document.getElementById('lesson-solution-input') as HTMLTextAreaElement).value = lesson.solution || '';

  const heading = document.getElementById('lesson-form-heading');
  if (heading) heading.textContent = tr('adm_lesson_form_edit', 'Edit Lesson');
  setVisible(document.getElementById('lesson-form-cancel-btn'), true);
  document.getElementById('admin-lesson-form-panel')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}

function resetLessonForm(): void {
  const form = document.getElementById('admin-lesson-form') as HTMLFormElement | null;
  form?.reset();
  const editId = document.getElementById('lesson-edit-id') as HTMLInputElement | null;
  if (editId) editId.value = '';
  const heading = document.getElementById('lesson-form-heading');
  if (heading) heading.textContent = tr('adm_lesson_form_add', 'Add Lesson');
  setVisible(document.getElementById('lesson-form-cancel-btn'), false);
  setDefaultNextLessonOrder();
}

function confirmDeleteLesson(lesson: CourseLessonRecord): void {
  const course = getSelectedCourse();
  if (!course) return;
  const runDelete = () => {
    const remaining = selectedLessons.filter((l) => l.id !== lesson.id);
    void deleteLessonAsAdmin(course.id, lesson.id, remaining)
      .then(() => {
        showBanner(tr('adm_lesson_deleted', 'Deleted lesson "{title}".', { title: lesson.title }));
        return refreshCourses(course.id);
      })
      .catch((err) => {
        showBanner(err instanceof Error ? err.message : 'Failed to delete lesson.', true);
      });
  };

  const modal = getQuizApp().Modal;
  if (modal && typeof modal.openConfirm === 'function') {
    modal.openConfirm({
      title: tr('adm_lesson_delete_title', 'Delete Lesson?'),
      message: tr('adm_lesson_delete_msg', 'Delete lesson "{title}" from this course?', {
        title: lesson.title,
      }),
      confirmLabel: tr('adm_delete', 'Delete'),
      onConfirm: runDelete,
    });
  } else {
    runDelete();
  }
}

// --- Bulk CSV Upload, Preview, Inline Fix, and Skip ---

function clearCsvPreview(): void {
  csvDraftRows = [];
  editingCsvRowIndex = null;
  const input = document.getElementById('course-csv-file-input') as HTMLInputElement | null;
  if (input) input.value = '';
  setVisible(document.getElementById('course-csv-file-errors'), false);
  setVisible(document.getElementById('course-csv-preview-wrap'), false);
  setVisible(document.getElementById('course-csv-row-editor'), false);
}

function renderCsvPreviewTable(): void {
  const wrap = document.getElementById('course-csv-preview-wrap');
  const summaryEl = document.getElementById('course-csv-preview-summary');
  const tbody = document.getElementById('course-csv-preview-tbody');
  const importBtn = document.getElementById('course-csv-import-btn') as HTMLButtonElement | null;

  if (!wrap || !tbody || !summaryEl) return;
  if (csvDraftRows.length === 0) {
    setVisible(wrap, false);
    return;
  }

  setVisible(wrap, true);

  let readyCount = 0;
  let errorActiveCount = 0;
  let skippedCount = 0;

  csvDraftRows.forEach((row) => {
    if (row.skip) {
      skippedCount += 1;
    } else if (row.errors.length === 0) {
      readyCount += 1;
    } else {
      errorActiveCount += 1;
    }
  });

  summaryEl.textContent = tr(
    'adm_csv_summary',
    '{total} rows parsed · {ready} valid & ready · {errors} with errors · {skipped} skipped',
    {
      total: csvDraftRows.length,
      ready: readyCount,
      errors: errorActiveCount,
      skipped: skippedCount,
    }
  );

  if (importBtn) {
    importBtn.disabled = readyCount === 0 || errorActiveCount > 0;
    importBtn.textContent =
      errorActiveCount > 0
        ? tr('adm_csv_fix_or_skip', 'Fix or Skip {n} Bad Row(s) First', { n: errorActiveCount })
        : tr('adm_csv_import_count', 'Import {n} Valid Lesson(s)', { n: readyCount });
  }

  tbody.textContent = '';
  csvDraftRows.forEach((row, idx) => {
    const trEl = document.createElement('tr');
    if (row.skip) trEl.classList.add('is-skipped');
    else if (row.errors.length > 0) trEl.classList.add('is-error');
    else trEl.classList.add('is-valid');

    const skipTd = document.createElement('td');
    const skipCheck = document.createElement('input');
    skipCheck.type = 'checkbox';
    skipCheck.checked = row.skip;
    skipCheck.setAttribute('aria-label', `Skip row ${row.rowIndex}`);
    skipCheck.addEventListener('change', () => {
      csvDraftRows[idx].skip = skipCheck.checked;
      renderCsvPreviewTable();
    });
    skipTd.appendChild(skipCheck);

    const idxTd = document.createElement('td');
    idxTd.textContent = String(row.rowIndex);

    const orderTd = document.createElement('td');
    orderTd.textContent = row.lesson_order || '—';

    const titleTd = document.createElement('td');
    titleTd.textContent = row.title || '(missing)';

    const fnTd = document.createElement('td');
    const fnCode = document.createElement('code');
    fnCode.textContent = row.function_name || '—';
    fnTd.appendChild(fnCode);

    const testsTd = document.createElement('td');
    testsTd.textContent = String(row.parsedTests.length);

    const statusTd = document.createElement('td');
    if (row.skip) {
      const badge = document.createElement('span');
      badge.className = 'admin-pub-badge is-draft';
      badge.textContent = tr('adm_csv_skipped', 'Skipped');
      statusTd.appendChild(badge);
    } else if (row.errors.length === 0) {
      const badge = document.createElement('span');
      badge.className = 'admin-pub-badge is-published';
      badge.textContent = tr('adm_csv_valid', 'Valid');
      statusTd.appendChild(badge);
    } else {
      const errList = document.createElement('ul');
      errList.className = 'csv-row-errors-list';
      row.errors.forEach((msg) => {
        const li = document.createElement('li');
        li.textContent = msg;
        errList.appendChild(li);
      });
      statusTd.appendChild(errList);
    }

    const actTd = document.createElement('td');
    const fixBtn = document.createElement('button');
    fixBtn.type = 'button';
    fixBtn.className = 'btn btn-secondary btn-sm';
    fixBtn.textContent = row.errors.length > 0 ? tr('adm_csv_fix_btn', 'Fix') : tr('adm_edit', 'Edit');
    fixBtn.addEventListener('click', () => openCsvRowEditor(idx));
    actTd.appendChild(fixBtn);

    trEl.appendChild(skipTd);
    trEl.appendChild(idxTd);
    trEl.appendChild(orderTd);
    trEl.appendChild(titleTd);
    trEl.appendChild(fnTd);
    trEl.appendChild(testsTd);
    trEl.appendChild(statusTd);
    trEl.appendChild(actTd);
    tbody.appendChild(trEl);
  });
}

function openCsvRowEditor(idx: number): void {
  const row = csvDraftRows[idx];
  if (!row) return;
  editingCsvRowIndex = idx;

  const titleEl = document.getElementById('csv-row-editor-title');
  if (titleEl) titleEl.textContent = `Edit Row #${row.rowIndex}`;

  (document.getElementById('csv-fix-order') as HTMLInputElement).value = row.lesson_order;
  (document.getElementById('csv-fix-title') as HTMLInputElement).value = row.title;
  (document.getElementById('csv-fix-fn') as HTMLInputElement).value = row.function_name;
  (document.getElementById('csv-fix-tests') as HTMLInputElement).value = row.tests;
  (document.getElementById('csv-fix-explanation') as HTMLTextAreaElement).value = row.explanation;
  (document.getElementById('csv-fix-task') as HTMLTextAreaElement).value = row.task;
  (document.getElementById('csv-fix-example') as HTMLTextAreaElement).value = row.example_code;
  (document.getElementById('csv-fix-starter') as HTMLTextAreaElement).value = row.starter_code;
  (document.getElementById('csv-fix-hint') as HTMLInputElement).value = row.hint;
  (document.getElementById('csv-fix-solution') as HTMLTextAreaElement).value = row.solution;

  const panel = document.getElementById('course-csv-row-editor');
  setVisible(panel, true);
  panel?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}

function applyCsvRowFix(): void {
  if (editingCsvRowIndex === null || !csvDraftRows[editingCsvRowIndex]) return;
  const existing = csvDraftRows[editingCsvRowIndex];
  const updated: CourseCsvRowDraft = {
    ...existing,
    lesson_order: (document.getElementById('csv-fix-order') as HTMLInputElement).value.trim(),
    title: (document.getElementById('csv-fix-title') as HTMLInputElement).value,
    function_name: (document.getElementById('csv-fix-fn') as HTMLInputElement).value.trim(),
    tests: (document.getElementById('csv-fix-tests') as HTMLInputElement).value,
    explanation: (document.getElementById('csv-fix-explanation') as HTMLTextAreaElement).value,
    task: (document.getElementById('csv-fix-task') as HTMLTextAreaElement).value,
    example_code: (document.getElementById('csv-fix-example') as HTMLTextAreaElement).value,
    starter_code: (document.getElementById('csv-fix-starter') as HTMLTextAreaElement).value,
    hint: (document.getElementById('csv-fix-hint') as HTMLInputElement).value,
    solution: (document.getElementById('csv-fix-solution') as HTMLTextAreaElement).value,
  };
  csvDraftRows[editingCsvRowIndex] = validateCourseCsvRow(updated);
  editingCsvRowIndex = null;
  setVisible(document.getElementById('course-csv-row-editor'), false);
  renderCsvPreviewTable();
}

async function handleCsvFileSelected(file: File): Promise<void> {
  const errBox = document.getElementById('course-csv-file-errors');
  setVisible(errBox, false);

  if (!file) return;
  if (file.size > 15 * 1024 * 1024) {
    if (errBox) errBox.textContent = 'CSV file is too large (max 15 MB).';
    setVisible(errBox, true);
    return;
  }

  const text = await file.text();
  const parsed = parseCourseCsvText(text);
  if (parsed.fileErrors.length > 0) {
    if (errBox) errBox.textContent = parsed.fileErrors.join(' · ');
    setVisible(errBox, true);
  }
  csvDraftRows = parsed.rows;
  renderCsvPreviewTable();
}

async function handleImportCsvRows(): Promise<void> {
  const course = getSelectedCourse();
  if (!course) return;

  const activeRows = csvDraftRows.filter((r) => !r.skip);
  const badRows = activeRows.filter((r) => r.errors.length > 0);
  if (badRows.length > 0) {
    showBanner('Please fix or skip all rows with errors before importing.', true);
    return;
  }
  if (activeRows.length === 0) {
    showBanner('No rows selected to import.', true);
    return;
  }

  const replaceCheck = document.getElementById('course-csv-replace-check') as HTMLInputElement | null;
  const replaceExisting = Boolean(replaceCheck?.checked);

  const inputs: SaveLessonInput[] = activeRows.map((row) => ({
    order: row.parsedOrder || 1,
    title: row.title,
    explanation: row.explanation,
    exampleCode: row.example_code,
    task: row.task,
    starterCode: row.starter_code || (course.language === 'javascript' ? `function ${row.function_name}() {\n  \n}` : `def ${row.function_name}():\n    pass`),
    functionName: row.function_name,
    tests: row.parsedTests,
    hint: row.hint,
    solution: row.solution,
  }));

  const importBtn = document.getElementById('course-csv-import-btn') as HTMLButtonElement | null;
  if (importBtn) importBtn.disabled = true;

  try {
    const res = await bulkImportLessonsAsAdmin(course, inputs, replaceExisting, selectedLessons);
    clearCsvPreview();
    showBanner(
      tr('adm_csv_imported_ok', 'Successfully imported {n} lesson(s) into "{title}".', {
        n: res.importedCount,
        title: course.title,
      })
    );
    await refreshCourses(course.id);
  } catch (err) {
    showBanner(err instanceof Error ? err.message : 'Failed to import CSV lessons.', true);
  } finally {
    if (importBtn) importBtn.disabled = false;
  }
}

// --- Refresh & Access Gate ---

async function refreshCourses(keepSelectedId?: string | null): Promise<void> {
  try {
    courses = await listAllCoursesAsAdmin();
    renderStats();
    renderCoursesList();

    const targetId = keepSelectedId ?? selectedCourseId;
    if (targetId && courses.some((c) => c.id === targetId)) {
      await selectCourse(targetId);
    } else if (courses.length > 0 && !selectedCourseId) {
      await selectCourse(courses[0].id);
    } else {
      setVisible(document.getElementById('admin-lessons-workspace'), false);
    }
  } catch (err) {
    showBanner(err instanceof Error ? err.message : 'Failed to load courses.', true);
  }
}

async function evaluateAccess(): Promise<void> {
  if (isEvaluating) return;
  isEvaluating = true;

  const loadingView = document.getElementById('admin-loading-view');
  const signedOutView = document.getElementById('admin-signed-out-view');
  const deniedView = document.getElementById('admin-denied-view');
  const consoleView = document.getElementById('admin-console-view');

  try {
    const access = await checkAdminAccess();
    currentAccess = access;
    setVisible(loadingView, false);

    if (!access.signedIn) {
      setVisible(signedOutView, true);
      setVisible(deniedView, false);
      setVisible(consoleView, false);
      return;
    }

    if (!access.canManageCourses) {
      setVisible(signedOutView, false);
      setVisible(deniedView, true);
      setVisible(consoleView, false);
      const msgEl = document.getElementById('admin-denied-message');
      if (msgEl) {
        msgEl.textContent = tr(
          'adm_course_denied_msg',
          'Signed in as {email}, which does not have role = "admin". Ask an owner to grant admin access.',
          { email: access.email || access.uid }
        );
      }
      return;
    }

    setVisible(signedOutView, false);
    setVisible(deniedView, false);
    setVisible(consoleView, true);

    // Hide owner-only subnav tabs if the user is a delegated admin (keeps navigation clean)
    setVisible(document.getElementById('subnav-users-link'), access.isOwner);
    setVisible(document.getElementById('subnav-library-link'), access.isOwner);

    const badge = document.getElementById('admin-actor-badge');
    if (badge) {
      badge.textContent = access.isOwner
        ? `${tr('adm_badge_owner', 'Owner')} · ${access.email}`
        : `${tr('adm_badge_admin', 'Admin')} · ${access.email}`;
    }

    await refreshCourses();
  } finally {
    isEvaluating = false;
  }
}

function bindEvents(): void {
  document.getElementById('admin-signin-btn')?.addEventListener('click', () => openLoginScreen({ context: 'admin' }));
  document.getElementById('admin-switch-btn')?.addEventListener('click', () => {
    void signOut().then(() => openLoginScreen({ context: 'admin' }));
  });
  document.getElementById('nav-prompt-btn')?.addEventListener('click', () => {
    getQuizApp().Modal?.openPromptModal?.();
  });

  document.getElementById('adm-courses-refresh-btn')?.addEventListener('click', () => {
    showBanner('');
    void refreshCourses();
  });

  document.getElementById('adm-seed-python-btn')?.addEventListener('click', () => {
    const btn = document.getElementById('adm-seed-python-btn') as HTMLButtonElement | null;
    if (btn) btn.disabled = true;
    void seedPythonBasicsToFirestore()
      .then((course) => {
        showBanner(tr('adm_course_seeded', 'Python Basics (5 lessons) saved to Firestore!'));
        return refreshCourses(course.id);
      })
      .catch((err) => {
        showBanner(err instanceof Error ? err.message : 'Failed to seed Python Basics.', true);
      })
      .finally(() => {
        if (btn) btn.disabled = false;
      });
  });

  document.getElementById('adm-download-sample-csv-btn')?.addEventListener('click', () => {
    const sampleLessons = getSeedPythonBasicsLessons();
    const csv = serializeCourseLessonsToCsv(sampleLessons);
    triggerCsvDownload('sample-python-basics-course.csv', csv);
  });

  document.getElementById('adm-export-course-csv-btn')?.addEventListener('click', () => {
    const course = getSelectedCourse();
    if (!course) return;
    if (selectedLessons.length === 0) {
      showBanner('This course has no lessons to export yet.', true);
      return;
    }
    const csv = serializeCourseLessonsToCsv(selectedLessons);
    triggerCsvDownload(`${course.id}-lessons.csv`, csv);
  });

  document.getElementById('course-form-reset-btn')?.addEventListener('click', resetCourseForm);

  document.getElementById('admin-course-form')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const editId = (document.getElementById('course-edit-id') as HTMLInputElement).value.trim();
    const emoji = (document.getElementById('course-emoji-input') as HTMLInputElement).value.trim() || '🐍';
    const title = (document.getElementById('course-title-input') as HTMLInputElement).value.trim();
    const description = (document.getElementById('course-desc-input') as HTMLTextAreaElement).value.trim();
    const language = (document.getElementById('course-lang-select') as HTMLSelectElement).value as CourseLanguage;
    const published = (document.getElementById('course-published-check') as HTMLInputElement).checked;

    const btn = document.getElementById('course-save-btn') as HTMLButtonElement | null;
    if (btn) btn.disabled = true;

    void saveCourseAsAdmin({
      id: editId || undefined,
      title,
      description,
      language,
      emoji,
      published,
    })
      .then((saved) => {
        resetCourseForm();
        showBanner(
          editId
            ? tr('adm_course_updated', 'Updated course "{title}".', { title: saved.title })
            : tr('adm_course_created', 'Created course "{title}".', { title: saved.title })
        );
        return refreshCourses(saved.id);
      })
      .catch((err) => {
        showBanner(err instanceof Error ? err.message : 'Failed to save course.', true);
      })
      .finally(() => {
        if (btn) btn.disabled = false;
      });
  });

  document.getElementById('adm-new-lesson-btn')?.addEventListener('click', () => {
    resetLessonForm();
    document.getElementById('admin-lesson-form-panel')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    (document.getElementById('lesson-title-input') as HTMLInputElement | null)?.focus();
  });

  document.getElementById('lesson-form-cancel-btn')?.addEventListener('click', resetLessonForm);

  document.getElementById('admin-lesson-form')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const course = getSelectedCourse();
    if (!course) return;

    const editId = (document.getElementById('lesson-edit-id') as HTMLInputElement).value.trim();
    const order = Number.parseInt((document.getElementById('lesson-order-input') as HTMLInputElement).value, 10);
    const title = (document.getElementById('lesson-title-input') as HTMLInputElement).value.trim();
    const functionName = (document.getElementById('lesson-fn-input') as HTMLInputElement).value.trim();
    const explanation = (document.getElementById('lesson-explanation-input') as HTMLTextAreaElement).value;
    const task = (document.getElementById('lesson-task-input') as HTMLTextAreaElement).value;
    const exampleCode = (document.getElementById('lesson-example-input') as HTMLTextAreaElement).value;
    const starterCode = (document.getElementById('lesson-starter-input') as HTMLTextAreaElement).value;
    const testsRaw = (document.getElementById('lesson-tests-input') as HTMLInputElement).value;
    const hint = (document.getElementById('lesson-hint-input') as HTMLTextAreaElement).value;
    const solution = (document.getElementById('lesson-solution-input') as HTMLTextAreaElement).value;

    const parsedTests = parseTestsSpec(testsRaw);
    if (parsedTests.error) {
      showBanner(parsedTests.error, true);
      return;
    }

    const btn = document.getElementById('lesson-save-btn') as HTMLButtonElement | null;
    if (btn) btn.disabled = true;

    void saveLessonAsAdmin(
      course,
      {
        id: editId || undefined,
        order,
        title,
        explanation,
        exampleCode,
        task,
        starterCode,
        functionName,
        tests: parsedTests.tests,
        hint,
        solution,
      },
      selectedLessons.length
    )
      .then((saved) => {
        resetLessonForm();
        showBanner(
          editId
            ? tr('adm_lesson_updated', 'Updated lesson "{title}".', { title: saved.title })
            : tr('adm_lesson_created', 'Added lesson "{title}".', { title: saved.title })
        );
        return refreshCourses(course.id);
      })
      .catch((err) => {
        showBanner(err instanceof Error ? err.message : 'Failed to save lesson.', true);
      })
      .finally(() => {
        if (btn) btn.disabled = false;
      });
  });

  // Bulk CSV dropzone
  const dropzone = document.getElementById('course-csv-dropzone');
  const fileInput = document.getElementById('course-csv-file-input') as HTMLInputElement | null;
  if (dropzone && fileInput) {
    dropzone.addEventListener('click', () => fileInput.click());
    dropzone.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        fileInput.click();
      }
    });
    dropzone.addEventListener('dragover', (e) => {
      e.preventDefault();
      dropzone.classList.add('is-dragover');
    });
    dropzone.addEventListener('dragleave', () => {
      dropzone.classList.remove('is-dragover');
    });
    dropzone.addEventListener('drop', (e) => {
      e.preventDefault();
      dropzone.classList.remove('is-dragover');
      const file = e.dataTransfer?.files?.[0];
      if (file) void handleCsvFileSelected(file);
    });
    fileInput.addEventListener('change', () => {
      const file = fileInput.files?.[0];
      if (file) void handleCsvFileSelected(file);
    });
  }

  document.getElementById('course-csv-clear-btn')?.addEventListener('click', clearCsvPreview);
  document.getElementById('course-csv-import-btn')?.addEventListener('click', () => {
    void handleImportCsvRows();
  });
  document.getElementById('csv-row-editor-close')?.addEventListener('click', () => {
    editingCsvRowIndex = null;
    setVisible(document.getElementById('course-csv-row-editor'), false);
  });
  document.getElementById('csv-row-editor-apply')?.addEventListener('click', applyCsvRowFix);
}

function init(): void {
  const qa = getQuizApp();
  qa.Theme?.init?.();
  qa.I18n?.init?.();
  qa.Modal?.init?.();
  qa.CsvVault?.init?.();

  bindEvents();

  let lastKey = '';
  subscribe((snap) => {
    if (!snap.authReady) return;
    const key = snap.isSignedIn && snap.user ? `${snap.user.uid}:${snap.user.emailVerified}` : 'out';
    if (key !== lastKey) {
      lastKey = key;
      void evaluateAccess();
    }
  });
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', init);
} else {
  init();
}
