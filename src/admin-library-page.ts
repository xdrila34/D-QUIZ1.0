import {
  subscribe,
  signOut,
  openLoginScreen,
  checkAdminAccess,
  listCsvLibrary,
  listHiddenBuiltInCsvIds,
  uploadCsvLibraryEntry,
  deleteCsvLibraryEntry,
  hideBuiltInCsvLibraryEntry,
  restoreBuiltInCsvLibraryEntry,
  launchLibraryCsv,
  type AdminAccessResult,
  type CsvLibraryRecord,
} from './firebase-client';

interface VaultEntry {
  id: string;
  title: string;
  fileName: string;
  downloadName?: string;
  type: 'quiz' | 'flashcards';
  itemCount: number;
  description?: string;
  path?: string;
  fallbackPath?: string;
  csvContent?: string;
  isCloud?: boolean;
}

interface QuizAppGlobals {
  I18n?: {
    init?: () => void;
    t: (key: string, vars?: Record<string, unknown>) => string;
    onChange?: (fn: () => void) => void;
    getLang?: () => string;
  };
  Theme?: {
    init?: () => void;
  };
  CSVParser?: {
    parse: (text: string) => { rows?: Array<{ lineNumber: number; fields: string[] }>; error?: string };
  };
  Validation?: {
    validateFileMeta: (file: File) => string | null;
    validateParsedRows: (rows: Array<{ lineNumber: number; fields: string[] }>) => {
      valid: boolean;
      questions: unknown[];
      errors: string[];
    };
    validateFlashcardRows: (rows: Array<{ lineNumber: number; fields: string[] }>) => {
      valid: boolean;
      cards: unknown[];
      errors: string[];
    };
  };
  CsvVault?: {
    init?: () => void;
    open?: () => void;
    getAll?: () => VaultEntry[];
    getBuiltInAll?: () => VaultEntry[];
    refreshCloudEntries?: () => Promise<VaultEntry[]>;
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

interface PendingLibraryUpload {
  fileName: string;
  csvType: 'quiz' | 'flashcards';
  itemCount: number;
  csvContent: string;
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

function stripControlChars(value: unknown): string {
  if (typeof value !== 'string') return '';
  return value.replace(/[\u0000-\u001F\u007F]/g, '');
}

function sanitizeDownloadName(value: unknown, fallback = 'export.csv'): string {
  const cleaned = stripControlChars(value)
    .replace(/[/\\?%*:|"<>]/g, '_')
    .replace(/\.{2,}/g, '.')
    .trim()
    .slice(0, 140);
  if (!cleaned) return fallback;
  return /\.csv$/i.test(cleaned) ? cleaned : `${cleaned}.csv`;
}

function triggerCsvDownload(fileName: string, content: string): void {
  const blob = new Blob([content], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = sanitizeDownloadName(fileName, 'export.csv');
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

function deriveTitleFromFileName(fileName: string): string {
  return stripControlChars(fileName)
    .replace(/\.csv$/i, '')
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 140);
}

let currentAccess: AdminAccessResult | null = null;
let isEvaluating = false;
let cloudLibraryEntries: CsvLibraryRecord[] = [];
let hiddenBuiltInIds = new Set<string>();
let librarySearchText = '';
let libraryTypeFilter: 'all' | 'quiz' | 'flashcards' = 'all';
let pendingLibraryUpload: PendingLibraryUpload | null = null;
let isUploadingLibraryCsv = false;

function showLibraryBanner(msg: string, isError = false): void {
  const banner = document.getElementById('admin-library-banner');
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

function setLibraryFileStatus(msg: string, type: 'idle' | 'valid' | 'error'): void {
  const statusEl = document.getElementById('admin-library-file-status');
  if (!statusEl) return;
  if (!msg || type === 'idle') {
    statusEl.textContent = '';
    statusEl.classList.remove('is-valid', 'is-error');
    setVisible(statusEl, false);
    return;
  }
  statusEl.textContent = msg;
  statusEl.classList.toggle('is-valid', type === 'valid');
  statusEl.classList.toggle('is-error', type === 'error');
  setVisible(statusEl, true);
}

function clearLibraryUploadForm(): void {
  pendingLibraryUpload = null;
  const fileInput = document.getElementById('admin-library-file-input') as HTMLInputElement | null;
  const titleInput = document.getElementById('admin-library-title') as HTMLInputElement | null;
  const descInput = document.getElementById('admin-library-desc') as HTMLInputElement | null;
  const submitBtn = document.getElementById('admin-library-submit-btn') as HTMLButtonElement | null;
  const clearBtn = document.getElementById('admin-library-clear-btn') as HTMLButtonElement | null;
  if (fileInput) fileInput.value = '';
  if (titleInput) titleInput.value = '';
  if (descInput) descInput.value = '';
  if (submitBtn) {
    submitBtn.disabled = true;
    submitBtn.textContent = tr('adm_lib_upload_btn', 'Upload to Library');
  }
  setVisible(clearBtn, false);
  setLibraryFileStatus('', 'idle');
}

async function handleLibraryFileSelection(file: File | null | undefined): Promise<void> {
  if (!file) return;
  showLibraryBanner('');
  const { CSVParser, Validation } = getQuizApp();
  if (!CSVParser || !Validation) {
    setLibraryFileStatus('CSV validator is unavailable. Please reload the page.', 'error');
    return;
  }

  const submitBtn = document.getElementById('admin-library-submit-btn') as HTMLButtonElement | null;
  const clearBtn = document.getElementById('admin-library-clear-btn') as HTMLButtonElement | null;
  const titleInput = document.getElementById('admin-library-title') as HTMLInputElement | null;

  const metaErr = Validation.validateFileMeta(file);
  if (metaErr) {
    pendingLibraryUpload = null;
    if (submitBtn) submitBtn.disabled = true;
    setVisible(clearBtn, true);
    setLibraryFileStatus(metaErr, 'error');
    return;
  }

  try {
    const rawText = await file.text();
    const parsed = CSVParser.parse(rawText);
    if (parsed.error || !parsed.rows) {
      pendingLibraryUpload = null;
      if (submitBtn) submitBtn.disabled = true;
      setVisible(clearBtn, true);
      setLibraryFileStatus(parsed.error || tr('upload_read_error', 'Could not parse CSV file.'), 'error');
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
        pendingLibraryUpload = null;
        if (submitBtn) submitBtn.disabled = true;
        setVisible(clearBtn, true);
        setLibraryFileStatus(
          quizRes.errors[0] ||
            fcRes.errors[0] ||
            tr('acc_upload_invalid', 'This file does not match Quiz CSV or Flashcard CSV format.'),
          'error'
        );
        return;
      }
    }

    pendingLibraryUpload = {
      fileName: file.name,
      csvType,
      itemCount,
      csvContent: rawText,
    };

    if (titleInput && !titleInput.value.trim()) {
      titleInput.value = deriveTitleFromFileName(file.name);
    }

    const formatLabel =
      csvType === 'flashcards'
        ? tr('vault_badge_fc', 'Flashcards CSV')
        : tr('vault_badge_quiz', 'Quiz CSV');
    const unitLabel =
      csvType === 'flashcards'
        ? itemCount === 1
          ? tr('unit_card_one', 'card')
          : tr('unit_card_many', 'cards')
        : itemCount === 1
          ? tr('unit_question_one', 'question')
          : tr('unit_question_many', 'questions');

    setLibraryFileStatus(
      tr('adm_lib_file_ready', 'Ready: {fileName} ({format} · {count} {unit})', {
        fileName: file.name,
        format: formatLabel,
        count: itemCount,
        unit: unitLabel,
      }),
      'valid'
    );
    if (submitBtn) submitBtn.disabled = false;
    setVisible(clearBtn, true);
  } catch (err) {
    pendingLibraryUpload = null;
    if (submitBtn) submitBtn.disabled = true;
    setVisible(clearBtn, true);
    setLibraryFileStatus(
      err instanceof Error ? err.message : tr('upload_read_error', 'Failed to read the selected file.'),
      'error'
    );
  }
}

function getAllBuiltInEntries(): VaultEntry[] {
  const vault = getQuizApp().CsvVault;
  if (!vault) return [];
  if (typeof vault.getBuiltInAll === 'function') {
    return vault.getBuiltInAll();
  }
  if (typeof vault.getAll === 'function') {
    return vault.getAll().filter((entry) => !entry.isCloud);
  }
  return [];
}

function getActiveCombinedEntries(): VaultEntry[] {
  const builtInVisible = getAllBuiltInEntries().filter((entry) => !hiddenBuiltInIds.has(entry.id));
  const cloudMapped: VaultEntry[] = cloudLibraryEntries.map((rec) => ({
    id: rec.id,
    title: rec.title,
    fileName: rec.fileName,
    downloadName: rec.fileName,
    type: rec.csvType,
    itemCount: rec.itemCount,
    description: rec.description,
    csvContent: rec.csvContent,
    isCloud: true,
  }));

  const seen = new Set<string>();
  const combined: VaultEntry[] = [];
  [...cloudMapped, ...builtInVisible].forEach((entry) => {
    if (!seen.has(entry.id)) {
      seen.add(entry.id);
      combined.push(entry);
    }
  });
  return combined;
}

function renderSummaryMetrics(entries: VaultEntry[]): void {
  const totalEl = document.getElementById('adm-lib-stat-total');
  const quizEl = document.getElementById('adm-lib-stat-quiz');
  const fcEl = document.getElementById('adm-lib-stat-fc');
  const itemsEl = document.getElementById('adm-lib-stat-items');

  let quizCount = 0;
  let fcCount = 0;
  let totalItems = 0;
  entries.forEach((e) => {
    if (e.type === 'flashcards') {
      fcCount += 1;
    } else {
      quizCount += 1;
    }
    totalItems += Math.max(0, Number(e.itemCount) || 0);
  });

  if (totalEl) totalEl.textContent = String(entries.length);
  if (quizEl) quizEl.textContent = String(quizCount);
  if (fcEl) fcEl.textContent = String(fcCount);
  if (itemsEl) itemsEl.textContent = String(totalItems);
}

function renderRestoreBar(): void {
  const bar = document.getElementById('admin-library-restore-bar');
  if (!bar) return;

  const hiddenBuiltIns = getAllBuiltInEntries().filter((entry) => hiddenBuiltInIds.has(entry.id));
  bar.textContent = '';

  if (hiddenBuiltIns.length === 0) {
    setVisible(bar, false);
    return;
  }

  const label = document.createElement('span');
  label.className = 'admin-library-restore-text';
  label.textContent = tr('adm_lib_removed_notice', 'Deleted built-in CSVs:');
  bar.appendChild(label);

  hiddenBuiltIns.forEach((entry) => {
    const restoreBtn = document.createElement('button');
    restoreBtn.type = 'button';
    restoreBtn.className = 'btn btn-secondary btn-sm';
    restoreBtn.textContent = tr('adm_lib_restore_builtin', 'Restore "{title}"', { title: entry.title });
    restoreBtn.addEventListener('click', () => {
      restoreBtn.disabled = true;
      void restoreBuiltInCsvLibraryEntry(entry.id)
        .then(() => refreshLibraryData())
        .then(() => {
          showLibraryBanner(
            tr('adm_lib_restored_msg', 'Restored "{title}" to the shared CSV Library.', {
              title: entry.title,
            }),
            false
          );
        })
        .catch((err) => {
          restoreBtn.disabled = false;
          showLibraryBanner(err instanceof Error ? err.message : 'Failed to restore CSV.', true);
        });
    });
    bar.appendChild(restoreBtn);
  });

  setVisible(bar, true);
}

function renderCsvLibraryList(): void {
  const listEl = document.getElementById('admin-library-list');
  const emptyEl = document.getElementById('admin-library-empty');
  const countEl = document.getElementById('admin-library-count');
  if (!listEl) return;

  const allActive = getActiveCombinedEntries();
  renderSummaryMetrics(allActive);
  renderRestoreBar();

  const q = librarySearchText.trim().toLowerCase();
  const filtered = allActive.filter((entry) => {
    if (libraryTypeFilter !== 'all' && entry.type !== libraryTypeFilter) {
      return false;
    }
    if (!q) return true;
    const haystack = [entry.title, entry.fileName, entry.description || '', entry.type].join(' ').toLowerCase();
    return haystack.includes(q);
  });

  if (countEl) {
    countEl.textContent =
      filtered.length === 1
        ? tr('vault_count_one', '1 CSV file', { count: 1 })
        : tr('vault_count_many', '{count} CSV files', { count: filtered.length });
  }

  listEl.textContent = '';
  setVisible(emptyEl, filtered.length === 0);

  filtered.forEach((entry) => {
    const card = document.createElement('article');
    card.className = 'vault-item admin-library-item';

    const topRow = document.createElement('div');
    topRow.className = 'vault-item-top';

    const titleWrap = document.createElement('div');
    titleWrap.className = 'vault-item-heading';

    const title = document.createElement('h3');
    title.className = 'vault-item-title';
    title.textContent = entry.title;

    const metaRow = document.createElement('div');
    metaRow.className = 'vault-item-meta';

    const typeBadge = document.createElement('span');
    typeBadge.className = `vault-badge ${entry.type === 'flashcards' ? 'vault-badge--fc' : 'vault-badge--quiz'}`;
    typeBadge.textContent =
      entry.type === 'flashcards'
        ? tr('vault_badge_fc', 'Flashcards CSV')
        : tr('vault_badge_quiz', 'Quiz CSV');

    const sourceBadge = document.createElement('span');
    sourceBadge.className = `admin-role-badge ${entry.isCloud ? 'is-owner' : 'is-admin'}`;
    sourceBadge.textContent = entry.isCloud
      ? tr('adm_lib_badge_cloud', 'Uploaded')
      : tr('adm_lib_badge_builtin', 'Built-in');

    const countBadge = document.createElement('span');
    countBadge.className = 'vault-meta-text';
    const unit =
      entry.type === 'flashcards'
        ? entry.itemCount === 1
          ? tr('unit_card_one', 'card')
          : tr('unit_card_many', 'cards')
        : entry.itemCount === 1
          ? tr('unit_question_one', 'question')
          : tr('unit_question_many', 'questions');
    countBadge.textContent = `${entry.itemCount} ${unit}`;

    const fileBadge = document.createElement('code');
    fileBadge.className = 'vault-file-code';
    fileBadge.textContent = entry.fileName;

    metaRow.appendChild(typeBadge);
    metaRow.appendChild(sourceBadge);
    metaRow.appendChild(countBadge);
    metaRow.appendChild(fileBadge);

    titleWrap.appendChild(title);
    titleWrap.appendChild(metaRow);
    topRow.appendChild(titleWrap);
    card.appendChild(topRow);

    if (entry.description) {
      const desc = document.createElement('p');
      desc.className = 'vault-item-desc';
      desc.textContent = entry.description;
      card.appendChild(desc);
    }

    const actions = document.createElement('div');
    actions.className = 'vault-item-actions';

    if (entry.type === 'quiz') {
      const quizBtn = document.createElement('button');
      quizBtn.type = 'button';
      quizBtn.className = 'btn btn-primary btn-sm';
      quizBtn.textContent = tr('vault_open_quiz', 'Open in Quiz');
      quizBtn.addEventListener('click', () => {
        if (entry.csvContent) {
          launchLibraryCsv({ fileName: entry.fileName, csvContent: entry.csvContent }, 'quiz', false);
        } else {
          window.location.href = `quiz.html?vault=${encodeURIComponent(entry.id)}`;
        }
      });
      actions.appendChild(quizBtn);
    }

    const fcBtn = document.createElement('button');
    fcBtn.type = 'button';
    fcBtn.className = entry.type === 'flashcards' ? 'btn btn-primary btn-sm' : 'btn btn-secondary btn-sm';
    fcBtn.textContent = tr('vault_open_fc', 'Open in Flashcards');
    fcBtn.addEventListener('click', () => {
      if (entry.csvContent) {
        launchLibraryCsv({ fileName: entry.fileName, csvContent: entry.csvContent }, 'flashcards', false);
      } else {
        window.location.href = `flashcards.html?vault=${encodeURIComponent(entry.id)}`;
      }
    });
    actions.appendChild(fcBtn);

    const dlBtn = document.createElement('button');
    dlBtn.type = 'button';
    dlBtn.className = 'btn btn-secondary btn-sm';
    dlBtn.textContent = tr('vault_download', 'Download CSV');
    dlBtn.addEventListener('click', () => {
      if (entry.csvContent) {
        triggerCsvDownload(entry.downloadName || entry.fileName, entry.csvContent);
        return;
      }
      if (entry.path) {
        void fetch(entry.path)
          .then((res) =>
            res.ok
              ? res.text()
              : entry.fallbackPath
                ? fetch(entry.fallbackPath).then((r) => r.text())
                : Promise.reject(new Error('Fetch failed'))
          )
          .then((raw) => triggerCsvDownload(entry.downloadName || entry.fileName, raw))
          .catch(() => showLibraryBanner(tr('vault_load_error', 'Could not load the selected CSV file.'), true));
      }
    });
    actions.appendChild(dlBtn);

    // Every CSV in the library (both uploaded and built-in) can be deleted by a verified Owner
    const delBtn = document.createElement('button');
    delBtn.type = 'button';
    delBtn.className = 'btn btn-danger btn-sm';
    delBtn.textContent = tr('adm_lib_delete_btn', 'Delete');
    delBtn.addEventListener('click', () => {
      const modal = getQuizApp().Modal;
      if (!modal || typeof modal.openConfirm !== 'function') {
        showLibraryBanner('Confirmation dialog unavailable. Please reload the page.', true);
        return;
      }
      modal.openConfirm({
        title: tr('adm_lib_confirm_delete_title', 'Delete library CSV?'),
        message: tr(
          'adm_lib_confirm_delete_msg',
          'Permanently remove "{title}" ({fileName}) from the shared CSV Library? Users will no longer see it.',
          { title: entry.title, fileName: entry.fileName }
        ),
        confirmLabel: tr('adm_lib_delete_btn', 'Delete'),
        cancelLabel: tr('confirm_cancel', 'Cancel'),
        onConfirm: () => {
          delBtn.disabled = true;
          delBtn.textContent = tr('adm_deleting_user', 'Deleting...');
          const deleteOp = entry.isCloud
            ? deleteCsvLibraryEntry(entry.id)
            : hideBuiltInCsvLibraryEntry(entry.id);
          void deleteOp
            .then(() => refreshLibraryData())
            .then(() => {
              showLibraryBanner(
                tr('adm_lib_deleted_msg', 'Deleted "{title}" from the shared CSV Library.', {
                  title: entry.title,
                }),
                false
              );
            })
            .catch((err) => {
              delBtn.disabled = false;
              delBtn.textContent = tr('adm_lib_delete_btn', 'Delete');
              showLibraryBanner(
                err instanceof Error ? err.message : 'Failed to delete library CSV.',
                true
              );
            });
        },
      });
    });
    actions.appendChild(delBtn);

    card.appendChild(actions);
    listEl.appendChild(card);
  });
}

async function refreshLibraryData(): Promise<void> {
  try {
    const [entries, hiddenIds] = await Promise.all([
      listCsvLibrary(),
      listHiddenBuiltInCsvIds().catch(() => [] as string[]),
    ]);
    cloudLibraryEntries = entries;
    hiddenBuiltInIds = new Set(hiddenIds);
    renderCsvLibraryList();
    await getQuizApp().CsvVault?.refreshCloudEntries?.();
  } catch (err) {
    renderCsvLibraryList();
    showLibraryBanner(
      err instanceof Error ? err.message : 'Could not load shared CSV Library.',
      true
    );
  }
}

async function evaluateGate(): Promise<void> {
  if (isEvaluating) return;
  isEvaluating = true;

  const loadingEl = document.getElementById('admin-loading-view');
  const signedOutEl = document.getElementById('admin-signed-out-view');
  const deniedEl = document.getElementById('admin-denied-view');
  const consoleEl = document.getElementById('admin-console-view');

  try {
    const access = await checkAdminAccess();
    currentAccess = access;

    if (!access.signedIn) {
      setVisible(loadingEl, false);
      setVisible(deniedEl, false);
      setVisible(consoleEl, false);
      setVisible(signedOutEl, true);
      return;
    }

    if (!access.isAuthorized) {
      const deniedMsg = document.getElementById('admin-denied-message');
      if (deniedMsg) {
        deniedMsg.textContent = !access.ownersConfigured
          ? tr(
              'adm_owners_unconfigured',
              'Primary owner access is not configured yet on the server. Add OWNER_EMAILS in Settings > Secrets, then reload.'
            )
          : tr(
              'adm_denied_desc',
              'The signed-in account ({email}) does not have owner privileges for this console.',
              { email: access.email || 'Unknown' }
            );
      }
      setVisible(loadingEl, false);
      setVisible(signedOutEl, false);
      setVisible(consoleEl, false);
      setVisible(deniedEl, true);
      return;
    }

    const badge = document.getElementById('admin-actor-badge');
    if (badge) {
      badge.textContent = `${tr('adm_badge_owner', 'Owner')} · ${access.email}`;
    }

    setVisible(loadingEl, false);
    setVisible(signedOutEl, false);
    setVisible(deniedEl, false);
    setVisible(consoleEl, true);
    await refreshLibraryData();
  } finally {
    isEvaluating = false;
  }
}

function initAdminLibraryPage(): void {
  const qApp = getQuizApp();
  qApp.I18n?.init?.();
  qApp.Theme?.init?.();
  qApp.Modal?.init?.();
  qApp.CsvVault?.init?.();

  document.getElementById('nav-prompt-btn')?.addEventListener('click', () => {
    qApp.Modal?.openPromptModal?.();
  });

  document.getElementById('admin-signin-btn')?.addEventListener('click', () => {
    openLoginScreen({
      context: 'admin',
      onSuccess: () => {
        void evaluateGate();
      },
    });
  });

  document.getElementById('admin-switch-btn')?.addEventListener('click', () => {
    void signOut().then(() => {
      openLoginScreen({
        context: 'admin',
        onSuccess: () => {
          void evaluateGate();
        },
      });
    });
  });

  document.getElementById('admin-open-library-btn')?.addEventListener('click', () => {
    qApp.CsvVault?.open?.();
  });

  document.getElementById('admin-library-refresh-btn')?.addEventListener('click', () => {
    showLibraryBanner('');
    void refreshLibraryData();
  });

  // Wire Shared CSV Library Upload Form
  const dropzone = document.getElementById('admin-library-dropzone');
  const fileInput = document.getElementById('admin-library-file-input') as HTMLInputElement | null;
  const uploadForm = document.getElementById('admin-library-upload-form') as HTMLFormElement | null;
  const clearBtn = document.getElementById('admin-library-clear-btn');

  if (dropzone && fileInput) {
    dropzone.addEventListener('click', () => {
      fileInput.click();
    });
    dropzone.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        fileInput.click();
      }
    });
    dropzone.addEventListener('dragover', (event) => {
      event.preventDefault();
      dropzone.classList.add('is-dragover');
    });
    dropzone.addEventListener('dragleave', () => {
      dropzone.classList.remove('is-dragover');
    });
    dropzone.addEventListener('drop', (event) => {
      event.preventDefault();
      dropzone.classList.remove('is-dragover');
      const droppedFile = event.dataTransfer?.files?.[0];
      void handleLibraryFileSelection(droppedFile);
    });
    fileInput.addEventListener('change', () => {
      const selectedFile = fileInput.files?.[0];
      void handleLibraryFileSelection(selectedFile);
    });
  }

  clearBtn?.addEventListener('click', () => {
    clearLibraryUploadForm();
    showLibraryBanner('');
  });

  uploadForm?.addEventListener('submit', (event) => {
    event.preventDefault();
    if (!pendingLibraryUpload || isUploadingLibraryCsv) return;

    const titleInput = document.getElementById('admin-library-title') as HTMLInputElement | null;
    const descInput = document.getElementById('admin-library-desc') as HTMLInputElement | null;
    const submitBtn = document.getElementById('admin-library-submit-btn') as HTMLButtonElement | null;

    const titleVal =
      stripControlChars(titleInput?.value || '').trim() ||
      deriveTitleFromFileName(pendingLibraryUpload.fileName);
    const descVal = stripControlChars(descInput?.value || '').trim().slice(0, 300);

    isUploadingLibraryCsv = true;
    showLibraryBanner('');
    if (submitBtn) {
      submitBtn.disabled = true;
      submitBtn.textContent = tr('adm_lib_uploading_btn', 'Uploading...');
    }

    const payload = {
      title: titleVal,
      fileName: pendingLibraryUpload.fileName,
      description: descVal,
      csvType: pendingLibraryUpload.csvType,
      itemCount: pendingLibraryUpload.itemCount,
      csvContent: pendingLibraryUpload.csvContent,
    };

    void uploadCsvLibraryEntry(payload)
      .then((created) => {
        clearLibraryUploadForm();
        return refreshLibraryData().then(() => {
          showLibraryBanner(
            tr('adm_lib_uploaded_msg', 'Uploaded "{title}" to the shared CSV Library.', {
              title: created.title,
            }),
            false
          );
        });
      })
      .catch((err) => {
        if (submitBtn) {
          submitBtn.disabled = false;
          submitBtn.textContent = tr('adm_lib_upload_btn', 'Upload to Library');
        }
        showLibraryBanner(
          err instanceof Error ? err.message : 'Failed to upload CSV to the library.',
          true
        );
      })
      .finally(() => {
        isUploadingLibraryCsv = false;
      });
  });

  const libSearchInput = document.getElementById('admin-library-search') as HTMLInputElement | null;
  if (libSearchInput) {
    libSearchInput.maxLength = 100;
    libSearchInput.addEventListener('input', () => {
      const cleaned = stripControlChars(libSearchInput.value || '').slice(0, 100);
      if (cleaned !== libSearchInput.value) {
        libSearchInput.value = cleaned;
      }
      librarySearchText = cleaned;
      renderCsvLibraryList();
    });
  }

  document.getElementById('admin-library-type-filter')?.addEventListener('change', (event) => {
    const val = (event.target as HTMLSelectElement).value;
    libraryTypeFilter = val === 'quiz' || val === 'flashcards' ? val : 'all';
    renderCsvLibraryList();
  });

  qApp.I18n?.onChange?.(() => {
    if (currentAccess?.isAuthorized) {
      const badge = document.getElementById('admin-actor-badge');
      if (badge) {
        badge.textContent = `${tr('adm_badge_owner', 'Owner')} · ${currentAccess.email}`;
      }
      renderCsvLibraryList();
    }
  });

  subscribe(() => {
    void evaluateGate();
  });

  void evaluateGate();
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initAdminLibraryPage);
} else {
  initAdminLibraryPage();
}
