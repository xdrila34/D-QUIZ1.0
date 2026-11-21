import {
  OWNER_EMAILS,
  subscribe,
  signOut,
  openLoginScreen,
  checkAdminAccess,
  fetchAdminDirectory,
  fetchUserDetailAsAdmin,
  deleteUserCsvAsAdmin,
  deleteUserAttemptAsAdmin,
  grantDelegatedAdmin,
  revokeDelegatedAdmin,
  type AdminAccessResult,
  type AdminDirectoryData,
  type AdminUserDetail,
  type AdminUserSummary,
} from './firebase-client';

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

function formatDuration(ms: number): string {
  const safeMs = Number.isFinite(ms) && ms > 0 ? ms : 0;
  const totalSec = Math.floor(safeMs / 1000);
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function setVisible(el: HTMLElement | null, visible: boolean): void {
  if (!el) return;
  el.hidden = !visible;
  el.classList.toggle('is-hidden', !visible);
}

let directory: AdminDirectoryData | null = null;
let selectedUid: string | null = null;
let selectedDetail: AdminUserDetail | null = null;
let currentAccess: AdminAccessResult | null = null;
let searchText = '';
let sortMode: 'recent' | 'quizzes' | 'csvs' | 'best' = 'recent';
let isEvaluating = false;

function showAdminBanner(msg: string, isError = false): void {
  const banner = document.getElementById('admin-banner');
  if (!banner) return;
  if (!msg) {
    banner.textContent = '';
    banner.classList.remove('is-error', 'is-success');
    setVisible(banner, false);
    return;
  }
  banner.textContent = msg;
  banner.classList.toggle('is-error', isError);
  banner.classList.toggle('is-success', !isError);
  setVisible(banner, true);
}

function triggerCsvDownload(fileName: string, content: string): void {
  const blob = new Blob([content], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName.endsWith('.csv') ? fileName : `${fileName}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

function openCsvPreviewModal(title: string, content: string): void {
  const modal = document.getElementById('admin-csv-preview-modal');
  const titleEl = document.getElementById('admin-csv-preview-title');
  const preEl = document.getElementById('admin-csv-preview-pre');
  if (!modal || !titleEl || !preEl) return;
  titleEl.textContent = title;
  preEl.textContent = content;
  setVisible(modal, true);
}

function closeCsvPreviewModal(): void {
  const modal = document.getElementById('admin-csv-preview-modal');
  if (!modal) return;
  setVisible(modal, false);
}

function renderSummaryMetrics(): void {
  const usersEl = document.getElementById('adm-stat-users');
  const csvsEl = document.getElementById('adm-stat-csvs');
  const attemptsEl = document.getElementById('adm-stat-attempts');
  const avgEl = document.getElementById('adm-stat-avg');
  if (!directory) return;
  if (usersEl) usersEl.textContent = String(directory.users.length);
  if (csvsEl) csvsEl.textContent = String(directory.totalCsvs);
  if (attemptsEl) attemptsEl.textContent = String(directory.totalAttempts);
  if (avgEl) avgEl.textContent = `${directory.globalAvgScore}%`;
}

function renderOwnersAndAdmins(): void {
  const ownersList = document.getElementById('admin-primary-owners-list');
  const delegatedList = document.getElementById('admin-delegated-list');
  if (!ownersList || !delegatedList || !directory) return;

  ownersList.textContent = '';
  OWNER_EMAILS.forEach((email) => {
    const chip = document.createElement('span');
    chip.className = 'admin-owner-chip';
    const badge = document.createElement('span');
    badge.className = 'admin-role-badge is-owner';
    badge.textContent = tr('adm_badge_owner', 'Owner');
    const txt = document.createElement('span');
    txt.textContent = email;
    chip.appendChild(badge);
    chip.appendChild(txt);
    ownersList.appendChild(chip);
  });

  delegatedList.textContent = '';
  if (directory.admins.length === 0) {
    const empty = document.createElement('span');
    empty.className = 'settings-hint-text';
    empty.textContent = tr(
      'adm_no_delegated',
      'No delegated admins added yet. Select a user in the inspector to grant admin access.'
    );
    delegatedList.appendChild(empty);
    return;
  }

  directory.admins.forEach((adm) => {
    const chip = document.createElement('span');
    chip.className = 'admin-owner-chip';
    const badge = document.createElement('span');
    badge.className = 'admin-role-badge is-admin';
    badge.textContent = tr('adm_badge_admin', 'Admin');
    const txt = document.createElement('span');
    txt.textContent = adm.email;
    const revokeBtn = document.createElement('button');
    revokeBtn.type = 'button';
    revokeBtn.className = 'btn btn-secondary btn-sm admin-chip-btn';
    revokeBtn.textContent = tr('adm_revoke_admin', 'Revoke Admin');
    revokeBtn.addEventListener('click', () => {
      void revokeDelegatedAdmin(adm.uid)
        .then(() => refreshDirectory(true))
        .catch((err) => showAdminBanner(err instanceof Error ? err.message : 'Failed.', true));
    });
    chip.appendChild(badge);
    chip.appendChild(txt);
    chip.appendChild(revokeBtn);
    delegatedList.appendChild(chip);
  });
}

function getFilteredSortedUsers(): AdminUserSummary[] {
  if (!directory) return [];
  const q = searchText.trim().toLowerCase();
  const filtered = directory.users.filter((u) => {
    if (!q) return true;
    return (
      u.profile.displayName.toLowerCase().includes(q) ||
      u.email.toLowerCase().includes(q) ||
      u.profile.uid.toLowerCase().includes(q)
    );
  });

  return filtered.sort((a, b) => {
    if (sortMode === 'quizzes') {
      return b.profile.totalQuizzes - a.profile.totalQuizzes;
    }
    if (sortMode === 'csvs') {
      return b.profile.savedCsvCount - a.profile.savedCsvCount;
    }
    if (sortMode === 'best') {
      return b.profile.bestScore - a.profile.bestScore;
    }
    return b.updatedAtMs - a.updatedAtMs;
  });
}

function renderUsersTable(): void {
  const tbody = document.getElementById('admin-users-tbody');
  const emptyEl = document.getElementById('admin-users-empty');
  if (!tbody) return;

  tbody.textContent = '';
  const rows = getFilteredSortedUsers();
  setVisible(emptyEl, rows.length === 0);

  rows.forEach((u) => {
    const trEl = document.createElement('tr');
    if (u.profile.uid === selectedUid) {
      trEl.classList.add('is-selected');
    }

    const userTd = document.createElement('td');
    const userCell = document.createElement('div');
    userCell.className = 'admin-user-cell';

    const topRow = document.createElement('div');
    topRow.className = 'admin-user-name-row';
    const nameStrong = document.createElement('strong');
    nameStrong.textContent = u.profile.displayName;
    topRow.appendChild(nameStrong);

    if (u.isOwner) {
      const ownerBadge = document.createElement('span');
      ownerBadge.className = 'admin-role-badge is-owner';
      ownerBadge.textContent = tr('adm_badge_owner', 'Owner');
      topRow.appendChild(ownerBadge);
    } else if (u.isDelegatedAdmin) {
      const adminBadge = document.createElement('span');
      adminBadge.className = 'admin-role-badge is-admin';
      adminBadge.textContent = tr('adm_badge_admin', 'Admin');
      topRow.appendChild(adminBadge);
    }

    const emailSpan = document.createElement('span');
    emailSpan.className = 'admin-user-email';
    emailSpan.textContent = u.email || u.profile.uid;

    userCell.appendChild(topRow);
    userCell.appendChild(emailSpan);
    userTd.appendChild(userCell);

    const qTd = document.createElement('td');
    qTd.className = 'is-num';
    qTd.textContent = String(u.profile.totalQuizzes);

    const avgTd = document.createElement('td');
    avgTd.className = 'is-num';
    avgTd.textContent = `${u.profile.averageScore}%`;

    const bestTd = document.createElement('td');
    bestTd.className = 'is-num';
    bestTd.textContent = `${u.profile.bestScore}%`;

    const csvTd = document.createElement('td');
    csvTd.className = 'is-num';
    csvTd.textContent = String(u.profile.savedCsvCount);

    const actionTd = document.createElement('td');
    actionTd.className = 'is-action';
    const inspectBtn = document.createElement('button');
    inspectBtn.type = 'button';
    inspectBtn.className = 'btn btn-secondary btn-sm';
    inspectBtn.textContent = tr('adm_inspect_btn', 'Inspect');
    inspectBtn.addEventListener('click', () => {
      void selectUser(u.profile.uid);
    });
    actionTd.appendChild(inspectBtn);

    trEl.appendChild(userTd);
    trEl.appendChild(qTd);
    trEl.appendChild(avgTd);
    trEl.appendChild(bestTd);
    trEl.appendChild(csvTd);
    trEl.appendChild(actionTd);
    tbody.appendChild(trEl);
  });
}

function renderInspector(): void {
  const emptyEl = document.getElementById('admin-inspector-empty');
  const bodyEl = document.getElementById('admin-inspector-body');
  const metaEl = document.getElementById('admin-inspector-meta');
  const csvTitleEl = document.getElementById('admin-inspector-csvs-title');
  const csvListEl = document.getElementById('admin-inspector-csvs-list');
  const attTitleEl = document.getElementById('admin-inspector-attempts-title');
  const attListEl = document.getElementById('admin-inspector-attempts-list');
  const roleBtn = document.getElementById('admin-toggle-role-btn') as HTMLButtonElement | null;

  if (!selectedUid || !selectedDetail || !selectedDetail.profile) {
    setVisible(emptyEl, true);
    setVisible(bodyEl, false);
    if (roleBtn) setVisible(roleBtn, false);
    return;
  }

  setVisible(emptyEl, false);
  setVisible(bodyEl, true);

  const summary = directory?.users.find((u) => u.profile.uid === selectedUid);
  const prof = selectedDetail.profile;
  const userEmail = selectedDetail.email || summary?.email || '';

  if (roleBtn) {
    if (summary && !summary.isOwner && userEmail) {
      setVisible(roleBtn, true);
      roleBtn.textContent = summary.isDelegatedAdmin
        ? tr('adm_revoke_admin', 'Revoke Admin')
        : tr('adm_grant_admin', 'Grant Admin');
      roleBtn.onclick = () => {
        const op = summary.isDelegatedAdmin
          ? revokeDelegatedAdmin(prof.uid)
          : grantDelegatedAdmin(prof.uid, userEmail);
        void op
          .then(() => refreshDirectory(true))
          .catch((err) => showAdminBanner(err instanceof Error ? err.message : 'Role update failed.', true));
      };
    } else {
      setVisible(roleBtn, false);
    }
  }

  if (metaEl) {
    metaEl.textContent = '';
    const title = document.createElement('strong');
    title.className = 'admin-inspector-name';
    title.textContent = prof.displayName;
    const emailRow = document.createElement('span');
    emailRow.className = 'admin-inspector-email';
    emailRow.textContent = userEmail || 'No verified email stored';
    const uidRow = document.createElement('code');
    uidRow.className = 'admin-inspector-uid';
    uidRow.textContent = `UID: ${prof.uid}`;
    const statsRow = document.createElement('span');
    statsRow.className = 'admin-inspector-stats';
    statsRow.textContent = `${prof.totalQuizzes} quizzes · Avg ${prof.averageScore}% · Best ${prof.bestScore}% · ${prof.savedCsvCount} CSVs`;
    metaEl.appendChild(title);
    metaEl.appendChild(emailRow);
    metaEl.appendChild(uidRow);
    metaEl.appendChild(statsRow);
  }

  if (csvTitleEl) {
    csvTitleEl.textContent = tr('adm_user_csvs', 'Saved CSV Files ({count})', {
      count: selectedDetail.savedCsvs.length,
    });
  }

  if (csvListEl) {
    csvListEl.textContent = '';
    if (selectedDetail.savedCsvs.length === 0) {
      const p = document.createElement('p');
      p.className = 'settings-hint-text';
      p.textContent = tr('adm_no_csvs', 'This user has no saved CSV files.');
      csvListEl.appendChild(p);
    } else {
      selectedDetail.savedCsvs.forEach((csv) => {
        const item = document.createElement('div');
        item.className = 'admin-detail-card';

        const top = document.createElement('div');
        top.className = 'admin-detail-top';
        const name = document.createElement('strong');
        name.textContent = csv.title;
        const badge = document.createElement('span');
        badge.className = `account-type-badge ${csv.csvType === 'flashcards' ? 'is-fc' : 'is-quiz'}`;
        badge.textContent = csv.csvType === 'flashcards' ? 'Flashcards' : 'Quiz';
        top.appendChild(name);
        top.appendChild(badge);

        const sub = document.createElement('div');
        sub.className = 'admin-detail-meta';
        sub.textContent = `${csv.fileName} · ${csv.itemCount} items · ${formatBytes(csv.fileSizeBytes)} · Best ${csv.bestPercentage}%`;

        const btns = document.createElement('div');
        btns.className = 'admin-detail-actions';

        const prevBtn = document.createElement('button');
        prevBtn.type = 'button';
        prevBtn.className = 'btn btn-secondary btn-sm';
        prevBtn.textContent = tr('adm_preview_csv', 'Preview');
        prevBtn.addEventListener('click', () => openCsvPreviewModal(csv.fileName, csv.csvContent));

        const dlBtn = document.createElement('button');
        dlBtn.type = 'button';
        dlBtn.className = 'btn btn-secondary btn-sm';
        dlBtn.textContent = tr('adm_download_csv', 'Download');
        dlBtn.addEventListener('click', () => triggerCsvDownload(csv.fileName, csv.csvContent));

        const delBtn = document.createElement('button');
        delBtn.type = 'button';
        delBtn.className = 'btn btn-secondary btn-sm account-delete-btn';
        delBtn.textContent = tr('adm_delete_csv', 'Delete CSV');
        delBtn.addEventListener('click', () => {
          const confirmFn = getQuizApp().Modal?.openConfirm;
          const runDelete = () => {
            void deleteUserCsvAsAdmin(prof.uid, csv.id)
              .then(() => refreshDirectory(true))
              .catch((err) => showAdminBanner(err instanceof Error ? err.message : 'Delete failed.', true));
          };
          if (typeof confirmFn === 'function') {
            confirmFn({
              title: tr('adm_confirm_del_csv_title', 'Delete User CSV?'),
              message: tr(
                'adm_confirm_del_csv_msg',
                'Permanently delete "{title}" from this user account?',
                { title: csv.title }
              ),
              confirmLabel: tr('acc_delete', 'Delete'),
              cancelLabel: tr('confirm_cancel', 'Cancel'),
              onConfirm: runDelete,
            });
          } else {
            runDelete();
          }
        });

        btns.appendChild(prevBtn);
        btns.appendChild(dlBtn);
        btns.appendChild(delBtn);

        item.appendChild(top);
        item.appendChild(sub);
        item.appendChild(btns);
        csvListEl.appendChild(item);
      });
    }
  }

  if (attTitleEl) {
    attTitleEl.textContent = tr('adm_user_attempts', 'Quiz Attempts ({count})', {
      count: selectedDetail.quizAttempts.length,
    });
  }

  if (attListEl) {
    attListEl.textContent = '';
    if (selectedDetail.quizAttempts.length === 0) {
      const p = document.createElement('p');
      p.className = 'settings-hint-text';
      p.textContent = tr('adm_no_attempts', 'This user has no recorded quiz attempts.');
      attListEl.appendChild(p);
    } else {
      selectedDetail.quizAttempts.forEach((att) => {
        const item = document.createElement('div');
        item.className = 'admin-detail-card';

        const top = document.createElement('div');
        top.className = 'admin-detail-top';
        const name = document.createElement('strong');
        name.textContent = `${att.quizTitle} (${att.percentage}%)`;
        const dateSpan = document.createElement('span');
        dateSpan.className = 'admin-detail-meta';
        dateSpan.textContent = formatDate(att.createdAtMs);
        top.appendChild(name);
        top.appendChild(dateSpan);

        const sub = document.createElement('div');
        sub.className = 'admin-detail-meta';
        sub.textContent = `${att.correctCount}/${att.totalQuestions} correct · ${formatDuration(att.elapsedMs)} · ${att.fileName}`;

        const btns = document.createElement('div');
        btns.className = 'admin-detail-actions';

        const delBtn = document.createElement('button');
        delBtn.type = 'button';
        delBtn.className = 'btn btn-secondary btn-sm account-delete-btn';
        delBtn.textContent = tr('adm_delete_attempt', 'Delete Score');
        delBtn.addEventListener('click', () => {
          const confirmFn = getQuizApp().Modal?.openConfirm;
          const runDelete = () => {
            void deleteUserAttemptAsAdmin(prof.uid, att.id)
              .then(() => refreshDirectory(true))
              .catch((err) => showAdminBanner(err instanceof Error ? err.message : 'Delete failed.', true));
          };
          if (typeof confirmFn === 'function') {
            confirmFn({
              title: tr('adm_confirm_del_att_title', 'Delete User Quiz Attempt?'),
              message: tr(
                'adm_confirm_del_att_msg',
                'Remove this {pct}% attempt for "{title}" and recalculate their aggregate scores?',
                { pct: att.percentage, title: att.quizTitle }
              ),
              confirmLabel: tr('acc_delete', 'Delete'),
              cancelLabel: tr('confirm_cancel', 'Cancel'),
              onConfirm: runDelete,
            });
          } else {
            runDelete();
          }
        });

        btns.appendChild(delBtn);
        item.appendChild(top);
        item.appendChild(sub);
        item.appendChild(btns);
        attListEl.appendChild(item);
      });
    }
  }
}

async function selectUser(uid: string): Promise<void> {
  selectedUid = uid;
  renderUsersTable();
  try {
    selectedDetail = await fetchUserDetailAsAdmin(uid);
    renderInspector();
  } catch (err) {
    showAdminBanner(err instanceof Error ? err.message : 'Could not inspect user.', true);
  }
}

async function refreshDirectory(keepSelected = false): Promise<void> {
  try {
    showAdminBanner('');
    directory = await fetchAdminDirectory();
    renderSummaryMetrics();
    renderOwnersAndAdmins();
    if (!keepSelected && directory.users.length > 0 && !selectedUid) {
      selectedUid = directory.users[0].profile.uid;
    }
    renderUsersTable();
    if (selectedUid) {
      const stillExists = directory.users.some((u) => u.profile.uid === selectedUid);
      if (stillExists) {
        selectedDetail = await fetchUserDetailAsAdmin(selectedUid);
      } else {
        selectedUid = null;
        selectedDetail = null;
      }
      renderInspector();
    }
  } catch (err) {
    showAdminBanner(err instanceof Error ? err.message : 'Could not load owner console data.', true);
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
      directory = null;
      selectedDetail = null;
      setVisible(loadingEl, false);
      setVisible(deniedEl, false);
      setVisible(consoleEl, false);
      setVisible(signedOutEl, true);
      return;
    }

    if (!access.isAuthorized) {
      directory = null;
      selectedDetail = null;
      const deniedMsg = document.getElementById('admin-denied-message');
      if (deniedMsg) {
        deniedMsg.textContent = tr(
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
    await refreshDirectory(false);
  } finally {
    isEvaluating = false;
  }
}

function exportDirectoryCsv(): void {
  if (!directory) return;
  const esc = (v: string | number) => {
    const s = String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const header = ['uid', 'displayName', 'email', 'role', 'totalQuizzes', 'averageScore', 'bestScore', 'savedCsvCount'];
  const lines = [header.join(',')];
  directory.users.forEach((u) => {
    const role = u.isOwner ? 'owner' : u.isDelegatedAdmin ? 'admin' : 'user';
    lines.push(
      [
        esc(u.profile.uid),
        esc(u.profile.displayName),
        esc(u.email),
        esc(role),
        esc(u.profile.totalQuizzes),
        esc(u.profile.averageScore),
        esc(u.profile.bestScore),
        esc(u.profile.savedCsvCount),
      ].join(',')
    );
  });
  triggerCsvDownload('quizzard-users-directory.csv', lines.join('\n'));
}

function initAdminPage(): void {
  const qApp = getQuizApp();
  qApp.I18n?.init?.();
  qApp.Theme?.init?.();
  qApp.Modal?.init?.();

  const promptBtn = document.getElementById('nav-prompt-btn');
  if (promptBtn) {
    promptBtn.addEventListener('click', () => {
      qApp.Modal?.openPromptModal?.();
    });
  }

  document.getElementById('admin-signin-btn')?.addEventListener('click', () => {
    openLoginScreen({
      onSuccess: () => {
        void evaluateGate();
      },
    });
  });

  document.getElementById('admin-switch-btn')?.addEventListener('click', () => {
    void signOut().then(() => {
      openLoginScreen({
        onSuccess: () => {
          void evaluateGate();
        },
      });
    });
  });

  document.getElementById('admin-refresh-btn')?.addEventListener('click', () => {
    void refreshDirectory(true);
  });

  document.getElementById('admin-export-btn')?.addEventListener('click', exportDirectoryCsv);

  document.getElementById('admin-user-search')?.addEventListener('input', (event) => {
    searchText = (event.target as HTMLInputElement).value;
    renderUsersTable();
  });

  document.getElementById('admin-user-sort')?.addEventListener('change', (event) => {
    const val = (event.target as HTMLSelectElement).value;
    sortMode = val === 'quizzes' || val === 'csvs' || val === 'best' ? val : 'recent';
    renderUsersTable();
  });

  document.getElementById('admin-csv-preview-close')?.addEventListener('click', closeCsvPreviewModal);
  document.getElementById('admin-csv-preview-modal')?.addEventListener('click', (event) => {
    if (event.target === event.currentTarget) {
      closeCsvPreviewModal();
    }
  });

  qApp.I18n?.onChange?.(() => {
    if (currentAccess?.isAuthorized && directory) {
      const badge = document.getElementById('admin-actor-badge');
      if (badge) {
        badge.textContent = `${tr('adm_badge_owner', 'Owner')} · ${currentAccess.email}`;
      }
      renderOwnersAndAdmins();
      renderUsersTable();
      renderInspector();
    }
  });

  subscribe(() => {
    void evaluateGate();
  });

  void evaluateGate();
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initAdminPage);
} else {
  initAdminPage();
}
