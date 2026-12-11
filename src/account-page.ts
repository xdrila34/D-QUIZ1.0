import {
  subscribe,
  signInWithGoogle,
  signOut,
  deleteMyAccount,
  saveCsvFile,
  renameSavedCsv,
  deleteSavedCsv,
  deleteQuizAttempt,
  launchSavedCsv,
  checkAdminAccess,
  type CloudSnapshot,
  type SavedCsvRecord,
  type QuizAttemptRecord,
} from './firebase-client';

interface QuizAppGlobals {
  I18n?: {
    t: (key: string, vars?: Record<string, unknown>) => string;
    onChange?: (fn: () => void) => void;
    getLang?: () => string;
  };
  CSVParser?: {
    parse: (raw: string) => { error?: string; rows?: unknown[] };
  };
  Validation?: {
    validateFileMeta: (file: File) => string | null;
    validateParsedRows: (rows: unknown[]) => {
      valid: boolean;
      errors: string[];
      questions: unknown[];
    };
    validateFlashcardRows: (rows: unknown[]) => {
      valid: boolean;
      errors: string[];
      cards: unknown[];
      sourceFormat: 'flashcard' | 'quiz';
    };
  };
  Modal?: {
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

function formatDuration(ms: number): string {
  const safeMs = Number.isFinite(ms) && ms > 0 ? ms : 0;
  const totalSec = Math.floor(safeMs / 1000);
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function formatAverage(ms: number): string {
  const safeMs = Number.isFinite(ms) && ms > 0 ? ms : 0;
  const secs = safeMs / 1000;
  return `${secs < 10 ? secs.toFixed(1) : Math.round(secs)}s`;
}

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function formatDate(ms: number): string {
  try {
    const lang = getQuizApp().I18n?.getLang?.() === 'sq' ? 'sq-AL' : 'en-US';
    return new Intl.DateTimeFormat(lang, {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(ms));
  } catch {
    return new Date(ms).toLocaleDateString();
  }
}

function createEl<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className = '',
  text?: string
): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  if (className) el.className = className;
  if (typeof text === 'string') el.textContent = text;
  return el;
}

function createSvgIcon(paths: string[], size = 16): SVGSVGElement {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('width', String(size));
  svg.setAttribute('height', String(size));
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('aria-hidden', 'true');
  paths.forEach((d) => {
    const p = document.createElementNS(ns, 'path');
    p.setAttribute('d', d);
    p.setAttribute('stroke', 'currentColor');
    p.setAttribute('stroke-width', '2');
    p.setAttribute('stroke-linecap', 'round');
    p.setAttribute('stroke-linejoin', 'round');
    svg.appendChild(p);
  });
  return svg;
}

let activeTab: 'csvs' | 'scores' = 'csvs';
let csvSearchQuery = '';
let csvTypeFilter: 'all' | 'quiz' | 'flashcards' = 'all';
let editingCsvId: string | null = null;
let uploadMessage: { type: 'success' | 'error'; text: string } | null = null;
let latestSnap: CloudSnapshot | null = null;

function stripControlChars(value: unknown): string {
  if (typeof value !== 'string') return '';
  return value.replace(/[\u0000-\u001F\u007F]/g, '');
}

function sanitizeSafeHttpUrl(value: unknown): string {
  if (typeof value !== 'string') return '';
  const trimmed = value.trim();
  if (!trimmed || /[\u0000-\u001F\u007F]/.test(trimmed) || trimmed.length > 500) {
    return '';
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.href;
    }
  } catch {
    return '';
  }
  return '';
}

function sanitizeDownloadName(value: unknown, fallback = 'study.csv'): string {
  const cleaned = stripControlChars(value)
    .replace(/[/\\?%*:|"<>]/g, '_')
    .replace(/\.{2,}/g, '.')
    .trim()
    .slice(0, 140);
  if (!cleaned) return fallback;
  return /\.csv$/i.test(cleaned) ? cleaned : `${cleaned}.csv`;
}

function setFeedbackBanner(
  banner: HTMLElement | null,
  msg: { type: 'success' | 'error'; text: string } | null
): void {
  if (!banner) return;
  if (!msg || !msg.text) {
    banner.textContent = '';
    banner.className = 'account-banner is-hidden';
    banner.hidden = true;
    return;
  }
  banner.textContent = msg.text;
  banner.className = `account-banner ${
    msg.type === 'error' ? 'account-banner--error' : 'account-banner--success'
  }`;
  banner.hidden = false;
}

function triggerCsvDownload(csv: SavedCsvRecord): void {
  const blob = new Blob([csv.csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = sanitizeDownloadName(csv.fileName, 'study.csv');
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function handleDirectCsvUpload(file: File): Promise<void> {
  const { CSVParser, Validation } = getQuizApp();
  if (!CSVParser || !Validation) return;

  const metaErr = Validation.validateFileMeta(file);
  if (metaErr) {
    uploadMessage = { type: 'error', text: metaErr };
    if (latestSnap) renderAccount(latestSnap);
    return;
  }

  try {
    const rawText = await file.text();
    const parsed = CSVParser.parse(rawText);
    if (parsed.error || !parsed.rows) {
      uploadMessage = {
        type: 'error',
        text: parsed.error || tr('upload_read_error', 'Could not parse CSV file.'),
      };
      if (latestSnap) renderAccount(latestSnap);
      return;
    }

    const quizRes = Validation.validateParsedRows(parsed.rows);
    let csvType: 'quiz' | 'flashcards' = 'quiz';
    let itemCount = 0;

    if (quizRes.valid && quizRes.questions.length > 0) {
      csvType = 'quiz';
      itemCount = quizRes.questions.length;
    } else {
      const fcRes = Validation.validateFlashcardRows(parsed.rows);
      if (fcRes.valid && fcRes.cards.length > 0) {
        csvType = 'flashcards';
        itemCount = fcRes.cards.length;
      } else {
        uploadMessage = {
          type: 'error',
          text:
            quizRes.errors[0] ||
            fcRes.errors[0] ||
            tr('acc_upload_invalid', 'This file does not match Quiz CSV or Flashcard CSV format.'),
        };
        if (latestSnap) renderAccount(latestSnap);
        return;
      }
    }

    const res = await saveCsvFile({
      fileName: file.name,
      csvType,
      itemCount,
      csvContent: rawText,
    });

    uploadMessage = {
      type: 'success',
      text: res.alreadyExisted
        ? tr('acc_csv_already_saved', 'This CSV is already in your saved library.')
        : tr('acc_csv_saved_success', 'CSV file saved to your account library.'),
    };
  } catch (err) {
    uploadMessage = {
      type: 'error',
      text: err instanceof Error ? err.message : tr('acc_save_error', 'Could not save CSV file.'),
    };
  }

  if (latestSnap) renderAccount(latestSnap);
}

function renderCsvLibrary(snap: CloudSnapshot): void {
  const listEl = document.getElementById('account-csv-list');
  const emptyEl = document.getElementById('account-csv-empty');
  const countBadge = document.getElementById('account-tab-csv-count');
  if (!listEl) return;

  if (countBadge) countBadge.textContent = String(snap.savedCsvs.length);

  const q = csvSearchQuery.trim().toLowerCase();
  const filtered = snap.savedCsvs.filter((csv) => {
    if (csvTypeFilter !== 'all' && csv.csvType !== csvTypeFilter) return false;
    if (!q) return true;
    return `${csv.title} ${csv.fileName} ${csv.csvType}`.toLowerCase().includes(q);
  });

  listEl.textContent = '';

  if (filtered.length === 0) {
    if (emptyEl) {
      emptyEl.hidden = false;
      emptyEl.classList.remove('is-hidden');
      const msgEl = emptyEl.querySelector('[data-empty-msg]');
      if (msgEl) {
        msgEl.textContent =
          snap.savedCsvs.length === 0
            ? tr(
                'acc_csv_empty_all',
                'No CSV files saved yet. Upload a CSV above or take a quiz to automatically save it here.'
              )
            : tr('acc_csv_empty_filter', 'No saved CSV files match your current filter.');
      }
    }
    return;
  }

  if (emptyEl) {
    emptyEl.hidden = true;
    emptyEl.classList.add('is-hidden');
  }

  filtered.forEach((csv) => {
    const card = createEl('article', 'card account-item-card');

    const header = createEl('div', 'account-item-header');
    const titleArea = createEl('div', 'account-item-title-area');

    if (editingCsvId === csv.id) {
      const renameForm = createEl('form', 'account-rename-form');
      const input = createEl('input', 'form-control account-rename-input') as HTMLInputElement;
      input.type = 'text';
      input.value = csv.title;
      input.maxLength = 140;
      input.setAttribute('aria-label', tr('acc_rename_label', 'CSV Title'));

      const saveBtn = createEl('button', 'btn btn-primary btn-sm', tr('acc_save', 'Save'));
      saveBtn.type = 'submit';
      const cancelBtn = createEl('button', 'btn btn-secondary btn-sm', tr('confirm_cancel', 'Cancel'));
      cancelBtn.type = 'button';

      cancelBtn.addEventListener('click', () => {
        editingCsvId = null;
        if (latestSnap) renderCsvLibrary(latestSnap);
      });

      input.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') {
          editingCsvId = null;
          if (latestSnap) renderCsvLibrary(latestSnap);
        }
      });

      renameForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        const rawValue = input.value;
        if (/[\u0000-\u001F\u007F]/.test(rawValue)) {
          uploadMessage = {
            type: 'error',
            text: tr('acc_rename_invalid', 'Title contains invalid control characters.'),
          };
          setFeedbackBanner(document.getElementById('account-upload-feedback'), uploadMessage);
          return;
        }
        const nextTitle = rawValue.trim();
        if (!nextTitle) {
          uploadMessage = {
            type: 'error',
            text: tr('acc_rename_empty', 'Please enter a valid title before saving.'),
          };
          setFeedbackBanner(document.getElementById('account-upload-feedback'), uploadMessage);
          return;
        }
        if (nextTitle.length > 140) {
          uploadMessage = {
            type: 'error',
            text: tr('acc_rename_long', 'Title must be 140 characters or less.'),
          };
          setFeedbackBanner(document.getElementById('account-upload-feedback'), uploadMessage);
          return;
        }
        saveBtn.disabled = true;
        try {
          await renameSavedCsv(csv.id, nextTitle);
          editingCsvId = null;
          uploadMessage = null;
          setFeedbackBanner(document.getElementById('account-upload-feedback'), null);
        } catch (err) {
          uploadMessage = {
            type: 'error',
            text: err instanceof Error ? err.message : 'Rename failed.',
          };
          setFeedbackBanner(document.getElementById('account-upload-feedback'), uploadMessage);
        } finally {
          saveBtn.disabled = false;
        }
      });

      renameForm.appendChild(input);
      renameForm.appendChild(saveBtn);
      renameForm.appendChild(cancelBtn);
      titleArea.appendChild(renameForm);
      window.setTimeout(() => input.focus(), 0);
    } else {
      const titleRow = createEl('div', 'account-item-title-row');
      const titleEl = createEl('h3', 'account-item-title', csv.title);
      const badge = createEl(
        'span',
        `vault-badge ${csv.csvType === 'flashcards' ? 'vault-badge--fc' : 'vault-badge--quiz'}`,
        csv.csvType === 'flashcards'
          ? tr('vault_badge_fc', 'Flashcards CSV')
          : tr('vault_badge_quiz', 'Quiz CSV')
      );
      titleRow.appendChild(titleEl);
      titleRow.appendChild(badge);
      titleArea.appendChild(titleRow);
    }

    const metaRow = createEl('div', 'account-item-meta');
    const fileCode = createEl('code', 'vault-file-code', csv.fileName);
    const unit =
      csv.csvType === 'flashcards'
        ? csv.itemCount === 1
          ? tr('unit_card_one', 'card')
          : tr('unit_card_many', 'cards')
        : csv.itemCount === 1
          ? tr('unit_question_one', 'question')
          : tr('unit_question_many', 'questions');
    const itemsSpan = createEl('span', 'account-meta-chip', `${csv.itemCount} ${unit}`);
    const sizeSpan = createEl('span', 'account-meta-chip', formatBytes(csv.fileSizeBytes));
    const dateSpan = createEl('span', 'account-meta-chip', formatDate(csv.updatedAtMs));

    metaRow.appendChild(fileCode);
    metaRow.appendChild(itemsSpan);
    metaRow.appendChild(sizeSpan);
    metaRow.appendChild(dateSpan);

    titleArea.appendChild(metaRow);
    header.appendChild(titleArea);

    if (csv.csvType === 'quiz' && csv.attemptCount > 0) {
      const scoreChip = createEl('div', 'account-csv-score-summary');
      const bestLabel = createEl(
        'span',
        'account-score-pill',
        tr('acc_best_short', 'Best: {pct}%', { pct: csv.bestPercentage })
      );
      const lastLabel = createEl(
        'span',
        'account-score-sub',
        tr('acc_attempts_short', '{count} attempts · Last {last}%', {
          count: csv.attemptCount,
          last: csv.lastScorePercentage,
        })
      );
      scoreChip.appendChild(bestLabel);
      scoreChip.appendChild(lastLabel);
      header.appendChild(scoreChip);
    }

    card.appendChild(header);

    const actions = createEl('div', 'account-item-actions');

    if (csv.csvType === 'quiz') {
      const quizBtn = createEl('button', 'btn btn-primary btn-sm');
      quizBtn.type = 'button';
      quizBtn.appendChild(
        createSvgIcon(['M4 4v5h5', 'M20 20v-5h-5', 'M20 9A8 8 0 0 0 6.3 5.3L4 9', 'M4 15a8 8 0 0 0 13.7 3.7L20 15'], 14)
      );
      quizBtn.appendChild(
        createEl(
          'span',
          '',
          csv.attemptCount > 0
            ? tr('quiz_retry', 'Retry Quiz')
            : tr('acc_start_quiz', 'Start Quiz')
        )
      );
      quizBtn.addEventListener('click', () => launchSavedCsv(csv, 'quiz', true));
      actions.appendChild(quizBtn);
    }

    const fcBtn = createEl(
      'button',
      csv.csvType === 'flashcards' ? 'btn btn-primary btn-sm' : 'btn btn-secondary btn-sm',
      tr('vault_open_fc', 'Open in Flashcards')
    );
    fcBtn.type = 'button';
    fcBtn.addEventListener('click', () => launchSavedCsv(csv, 'flashcards', true));
    actions.appendChild(fcBtn);

    const dlBtn = createEl('button', 'btn btn-secondary btn-sm');
    dlBtn.type = 'button';
    dlBtn.appendChild(
      createSvgIcon([
        'M21 15V19C21 20.1046 20.1046 21 19 21H5C3.89543 21 3 20.1046 3 19V15',
        'M7 10L12 15L17 10',
        'M12 15V3',
      ], 14)
    );
    dlBtn.appendChild(createEl('span', '', tr('vault_download', 'Download CSV')));
    dlBtn.addEventListener('click', () => triggerCsvDownload(csv));
    actions.appendChild(dlBtn);

    const renameBtn = createEl('button', 'btn btn-secondary btn-sm', tr('acc_rename', 'Rename'));
    renameBtn.type = 'button';
    renameBtn.addEventListener('click', () => {
      editingCsvId = csv.id;
      if (latestSnap) renderCsvLibrary(latestSnap);
    });
    actions.appendChild(renameBtn);

    const deleteBtn = createEl('button', 'btn-text-danger account-delete-btn', tr('acc_delete', 'Delete'));
    deleteBtn.type = 'button';
    deleteBtn.addEventListener('click', () => {
      const modal = getQuizApp().Modal;
      const doDelete = () => {
        void deleteSavedCsv(csv.id).catch((err) => {
          uploadMessage = {
            type: 'error',
            text: err instanceof Error ? err.message : 'Delete failed.',
          };
          setFeedbackBanner(document.getElementById('account-upload-feedback'), uploadMessage);
        });
      };
      if (modal) {
        modal.openConfirm({
          title: tr('acc_confirm_delete_csv_title', 'Delete Saved CSV?'),
          message: tr(
            'acc_confirm_delete_csv_msg',
            '"{title}" will be permanently removed from your account library.',
            { title: csv.title }
          ),
          confirmLabel: tr('acc_delete', 'Delete'),
          cancelLabel: tr('confirm_cancel', 'Cancel'),
          onConfirm: doDelete,
        });
      } else {
        doDelete();
      }
    });
    actions.appendChild(deleteBtn);

    card.appendChild(actions);
    listEl.appendChild(card);
  });
}

function renderScoreHistory(snap: CloudSnapshot): void {
  const listEl = document.getElementById('account-score-list');
  const emptyEl = document.getElementById('account-score-empty');
  const countBadge = document.getElementById('account-tab-scores-count');
  if (!listEl) return;

  if (countBadge) countBadge.textContent = String(snap.quizAttempts.length);

  listEl.textContent = '';

  if (snap.quizAttempts.length === 0) {
    if (emptyEl) {
      emptyEl.hidden = false;
      emptyEl.classList.remove('is-hidden');
    }
    return;
  }

  if (emptyEl) {
    emptyEl.hidden = true;
    emptyEl.classList.add('is-hidden');
  }

  const csvMap = new Map<string, SavedCsvRecord>();
  snap.savedCsvs.forEach((c) => csvMap.set(c.id, c));

  snap.quizAttempts.forEach((attempt: QuizAttemptRecord) => {
    const linkedCsv = csvMap.get(attempt.savedCsvId);
    const tierClass =
      attempt.percentage >= 70 ? 'tier-high' : attempt.percentage >= 50 ? 'tier-mid' : 'tier-low';

    const card = createEl('article', 'card account-item-card account-score-card');

    const topRow = createEl('div', 'account-score-top');
    const scoreBadge = createEl('div', `account-score-badge ${tierClass}`, `${attempt.percentage}%`);

    const infoWrap = createEl('div', 'account-item-title-area');
    const titleEl = createEl('h3', 'account-item-title', attempt.quizTitle);
    const metaRow = createEl('div', 'account-item-meta');
    metaRow.appendChild(createEl('code', 'vault-file-code', attempt.fileName));
    metaRow.appendChild(createEl('span', 'account-meta-chip', formatDate(attempt.createdAtMs)));
    infoWrap.appendChild(titleEl);
    infoWrap.appendChild(metaRow);

    topRow.appendChild(scoreBadge);
    topRow.appendChild(infoWrap);
    card.appendChild(topRow);

    const statsStrip = createEl('div', 'account-attempt-stats');
    const addStat = (label: string, val: string, extraClass = '') => {
      const box = createEl('div', 'account-attempt-stat');
      box.appendChild(createEl('span', 'account-attempt-label', label));
      box.appendChild(createEl('span', `account-attempt-val ${extraClass}`.trim(), val));
      statsStrip.appendChild(box);
    };

    addStat(
      tr('acc_score_ratio', 'Score'),
      `${attempt.correctCount} / ${attempt.totalQuestions}`
    );
    addStat(tr('stat_correct', 'Correct'), String(attempt.correctCount), 'stat-correct');
    addStat(tr('stat_incorrect', 'Incorrect'), String(attempt.incorrectCount), 'stat-incorrect');
    addStat(tr('stat_unanswered', 'Unanswered'), String(attempt.unansweredCount), 'stat-unanswered');
    addStat(tr('stat_total_time', 'Total Time'), formatDuration(attempt.elapsedMs));
    addStat(tr('stat_avg_time', 'Avg / Question'), formatAverage(attempt.avgMs));

    card.appendChild(statsStrip);

    const actions = createEl('div', 'account-item-actions');

    const retryBtn = createEl('button', 'btn btn-primary btn-sm');
    retryBtn.type = 'button';
    if (linkedCsv) {
      retryBtn.appendChild(
        createSvgIcon(['M4 4v5h5', 'M20 20v-5h-5', 'M20 9A8 8 0 0 0 6.3 5.3L4 9', 'M4 15a8 8 0 0 0 13.7 3.7L20 15'], 14)
      );
      retryBtn.appendChild(createEl('span', '', tr('quiz_retry', 'Retry Quiz')));
      retryBtn.addEventListener('click', () => launchSavedCsv(linkedCsv, 'quiz', true));
    } else {
      retryBtn.disabled = true;
      retryBtn.textContent = tr('acc_csv_removed', 'Source CSV Removed');
    }
    actions.appendChild(retryBtn);

    const deleteBtn = createEl('button', 'btn-text-danger account-delete-btn', tr('acc_delete', 'Delete'));
    deleteBtn.type = 'button';
    deleteBtn.addEventListener('click', () => {
      const modal = getQuizApp().Modal;
      const doDelete = () => {
        void deleteQuizAttempt(attempt.id).catch(() => {
          // Handled cleanly in cloud listener
        });
      };
      if (modal) {
        modal.openConfirm({
          title: tr('acc_confirm_delete_score_title', 'Delete Score Record?'),
          message: tr(
            'acc_confirm_delete_score_msg',
            'Remove this {pct}% attempt for "{title}" from your score history?',
            { pct: attempt.percentage, title: attempt.quizTitle }
          ),
          confirmLabel: tr('acc_delete', 'Delete'),
          cancelLabel: tr('confirm_cancel', 'Cancel'),
          onConfirm: doDelete,
        });
      } else {
        doDelete();
      }
    });
    actions.appendChild(deleteBtn);

    card.appendChild(actions);
    listEl.appendChild(card);
  });
}

function syncTabsUI(): void {
  const csvTabBtn = document.getElementById('account-tab-csvs');
  const scoreTabBtn = document.getElementById('account-tab-scores');
  const csvPanel = document.getElementById('account-panel-csvs');
  const scorePanel = document.getElementById('account-panel-scores');

  if (csvTabBtn) {
    csvTabBtn.classList.toggle('is-active', activeTab === 'csvs');
    csvTabBtn.setAttribute('aria-selected', activeTab === 'csvs' ? 'true' : 'false');
  }
  if (scoreTabBtn) {
    scoreTabBtn.classList.toggle('is-active', activeTab === 'scores');
    scoreTabBtn.setAttribute('aria-selected', activeTab === 'scores' ? 'true' : 'false');
  }
  if (csvPanel) {
    csvPanel.hidden = activeTab !== 'csvs';
    csvPanel.classList.toggle('is-hidden', activeTab !== 'csvs');
  }
  if (scorePanel) {
    scorePanel.hidden = activeTab !== 'scores';
    scorePanel.classList.toggle('is-hidden', activeTab !== 'scores');
  }
}

function renderAccount(snap: CloudSnapshot): void {
  latestSnap = snap;
  const loadingEl = document.getElementById('account-loading-view');
  const signedOutEl = document.getElementById('account-signed-out-view');
  const dashboardEl = document.getElementById('account-dashboard-view');

  if (!snap.authReady) {
    if (loadingEl) {
      loadingEl.hidden = false;
      loadingEl.classList.remove('is-hidden');
    }
    if (signedOutEl) {
      signedOutEl.hidden = true;
      signedOutEl.classList.add('is-hidden');
    }
    if (dashboardEl) {
      dashboardEl.hidden = true;
      dashboardEl.classList.add('is-hidden');
    }
    return;
  }

  if (loadingEl) {
    loadingEl.hidden = true;
    loadingEl.classList.add('is-hidden');
  }

  if (!snap.isSignedIn || !snap.user) {
    const adminLink = document.getElementById('account-admin-link');
    if (adminLink) {
      adminLink.hidden = true;
      adminLink.classList.add('is-hidden');
    }
    if (signedOutEl) {
      signedOutEl.hidden = false;
      signedOutEl.classList.remove('is-hidden');
    }
    if (dashboardEl) {
      dashboardEl.hidden = true;
      dashboardEl.classList.add('is-hidden');
    }
    const authErrEl = document.getElementById('account-auth-error');
    if (authErrEl) {
      if (snap.lastError) {
        setFeedbackBanner(authErrEl, { type: 'error', text: snap.lastError });
      } else if (uploadMessage && uploadMessage.type === 'success') {
        setFeedbackBanner(authErrEl, uploadMessage);
      } else {
        setFeedbackBanner(authErrEl, null);
      }
    }
    return;
  }

  if (signedOutEl) {
    signedOutEl.hidden = true;
    signedOutEl.classList.add('is-hidden');
  }
  if (dashboardEl) {
    dashboardEl.hidden = false;
    dashboardEl.classList.remove('is-hidden');
  }

  void checkAdminAccess()
    .then((access) => {
      const adminLink = document.getElementById('account-admin-link');
      if (!adminLink) return;
      const showAdmin = Boolean(access.signedIn && access.isAuthorized);
      adminLink.hidden = !showAdmin;
      adminLink.classList.toggle('is-hidden', !showAdmin);
    })
    .catch(() => {
      // Keep admin link hidden if access check fails
    });

  // Profile Header
  const avatarWrap = document.getElementById('account-avatar-wrap');
  const nameEl = document.getElementById('account-display-name');
  const emailEl = document.getElementById('account-email-text');

  if (nameEl) nameEl.textContent = snap.profile?.displayName || snap.user.displayName;
  if (emailEl) emailEl.textContent = snap.user.email;

  if (avatarWrap) {
    avatarWrap.textContent = '';
    const photo = sanitizeSafeHttpUrl(snap.profile?.photoUrl || snap.user.photoUrl);
    if (photo) {
      const img = document.createElement('img');
      img.src = photo;
      img.alt = snap.user.displayName;
      img.className = 'account-avatar-img';
      img.referrerPolicy = 'no-referrer';
      img.addEventListener('error', () => {
        avatarWrap.textContent = (snap.user?.displayName || 'U').slice(0, 2).toUpperCase();
      });
      avatarWrap.appendChild(img);
    } else {
      avatarWrap.textContent = snap.user.displayName.slice(0, 2).toUpperCase();
    }
  }

  // Aggregate Stats
  const totalEl = document.getElementById('acc-stat-quizzes');
  const avgEl = document.getElementById('acc-stat-average');
  const bestEl = document.getElementById('acc-stat-best');
  const csvsEl = document.getElementById('acc-stat-csvs');

  const totalQuizzes = snap.profile?.totalQuizzes ?? snap.quizAttempts.length;
  const averageScore = snap.profile?.averageScore ?? 0;
  const bestScore = snap.profile?.bestScore ?? 0;
  const savedCsvCount = snap.savedCsvs.length;

  if (totalEl) totalEl.textContent = String(totalQuizzes);
  if (avgEl) avgEl.textContent = `${averageScore}%`;
  if (bestEl) bestEl.textContent = `${bestScore}%`;
  if (csvsEl) csvsEl.textContent = String(savedCsvCount);

  setFeedbackBanner(document.getElementById('account-upload-feedback'), uploadMessage);

  syncTabsUI();
  renderCsvLibrary(snap);
  renderScoreHistory(snap);
}

function initAccountPage(): void {
  const googleBtn = document.getElementById('account-google-signin-btn');
  const signOutBtn = document.getElementById('account-signout-btn');
  const csvTabBtn = document.getElementById('account-tab-csvs');
  const scoreTabBtn = document.getElementById('account-tab-scores');
  const searchInput = document.getElementById('account-csv-search') as HTMLInputElement | null;
  const filterGroup = document.getElementById('account-csv-type-filter');
  const uploadInput = document.getElementById('account-csv-upload-input') as HTMLInputElement | null;
  const uploadBtn = document.getElementById('account-csv-upload-btn');

  googleBtn?.addEventListener('click', () => {
    void signInWithGoogle().catch((err) => {
      const msg = err instanceof Error ? err.message : 'Sign-in failed.';
      if (!msg.includes('popup-closed-by-user') && !msg.includes('cancelled-popup-request')) {
        setFeedbackBanner(document.getElementById('account-auth-error'), {
          type: 'error',
          text: msg,
        });
      }
    });
  });

  signOutBtn?.addEventListener('click', () => {
    uploadMessage = null;
    editingCsvId = null;
    void signOut();
  });

  const deleteAccountBtn = document.getElementById('account-delete-btn') as HTMLButtonElement | null;
  deleteAccountBtn?.addEventListener('click', () => {
    const dangerBanner = document.getElementById('account-danger-feedback');
    setFeedbackBanner(dangerBanner, null);

    const runDelete = () => {
      if (!deleteAccountBtn) return;
      deleteAccountBtn.disabled = true;
      const originalText = deleteAccountBtn.textContent || '';
      deleteAccountBtn.textContent = tr('acc_deleting_account', 'Deleting account...');

      void deleteMyAccount()
        .then(() => {
          editingCsvId = null;
          uploadMessage = {
            type: 'success',
            text: tr(
              'acc_delete_acc_success',
              'Your account and all Firebase cloud data have been permanently deleted.'
            ),
          };
          const authErrEl = document.getElementById('account-auth-error');
          setFeedbackBanner(authErrEl, uploadMessage);
        })
        .catch((err) => {
          const msg =
            err instanceof Error
              ? err.message
              : tr('acc_delete_acc_error', 'Could not delete your account. Please sign in again and try once more.');
          setFeedbackBanner(dangerBanner, { type: 'error', text: msg });
        })
        .finally(() => {
          deleteAccountBtn.disabled = false;
          deleteAccountBtn.textContent = originalText || tr('acc_delete_account_btn', 'Delete My Account');
        });
    };

    const modal = getQuizApp().Modal;
    if (modal) {
      modal.openConfirm({
        title: tr('acc_confirm_delete_acc_title', 'Delete Your Account Permanently?'),
        message: tr(
          'acc_confirm_delete_acc_msg',
          'This will permanently erase your profile, all saved CSV files, quiz scores, and coding course progress stored in Firebase. You may be asked to re-confirm with Google. This cannot be undone.'
        ),
        confirmLabel: tr('acc_delete_account_btn', 'Delete My Account'),
        cancelLabel: tr('confirm_cancel', 'Cancel'),
        onConfirm: runDelete,
      });
    } else {
      runDelete();
    }
  });

  csvTabBtn?.addEventListener('click', () => {
    activeTab = 'csvs';
    syncTabsUI();
  });

  scoreTabBtn?.addEventListener('click', () => {
    activeTab = 'scores';
    syncTabsUI();
  });

  if (searchInput) {
    searchInput.maxLength = 100;
    searchInput.addEventListener('input', () => {
      const cleaned = stripControlChars(searchInput.value || '').slice(0, 100);
      if (cleaned !== searchInput.value) {
        searchInput.value = cleaned;
      }
      csvSearchQuery = cleaned;
      if (latestSnap) renderCsvLibrary(latestSnap);
    });
  }

  filterGroup?.addEventListener('click', (e) => {
    const btn = (e.target as HTMLElement | null)?.closest('.filter-tab');
    if (!btn) return;
    const typeVal = btn.getAttribute('data-type');
    if (typeVal === 'all' || typeVal === 'quiz' || typeVal === 'flashcards') {
      csvTypeFilter = typeVal;
      const buttons = filterGroup.querySelectorAll('.filter-tab');
      buttons.forEach((b) => {
        const match = b.getAttribute('data-type') === typeVal;
        b.classList.toggle('is-active', match);
        b.setAttribute('aria-selected', match ? 'true' : 'false');
      });
      if (latestSnap) renderCsvLibrary(latestSnap);
    }
  });

  uploadBtn?.addEventListener('click', () => {
    uploadMessage = null;
    uploadInput?.click();
  });

  uploadInput?.addEventListener('change', () => {
    const file = uploadInput.files?.[0];
    if (file) {
      void handleDirectCsvUpload(file);
      uploadInput.value = '';
    }
  });

  subscribe(renderAccount);

  getQuizApp().I18n?.onChange?.(() => {
    if (latestSnap) renderAccount(latestSnap);
  });
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initAccountPage);
} else {
  initAccountPage();
}
