import {
  subscribe,
  signOut,
  openLoginScreen,
  checkAdminAccess,
  fetchAdminDirectory,
  grantDelegatedAdmin,
  revokeDelegatedAdmin,
  deleteUserAsAdmin,
  type AdminAccessResult,
  type AdminDirectoryData,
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
  CsvVault?: {
    init?: () => void;
    open?: () => void;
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

let directory: AdminDirectoryData | null = null;
let currentAccess: AdminAccessResult | null = null;
let searchText = '';
let sortMode: 'recent' | 'quizzes' | 'csvs' | 'best' = 'recent';
let isEvaluating = false;

function showAdminBanner(msg: string, isError = false): void {
  const banner = document.getElementById('admin-banner');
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
  directory.ownerEmails.forEach((email) => {
    const chip = document.createElement('span');
    chip.className = 'admin-owner-chip';
    const badge = document.createElement('span');
    badge.className = 'admin-role-badge is-owner';
    badge.textContent = tr('adm_badge_owner', 'Owner');
    const txt = document.createElement('span');
    txt.className = 'admin-owner-email';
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
      'No delegated admins added yet. Use Grant Admin on any user row above.'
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
    txt.className = 'admin-owner-email';
    txt.textContent = adm.email;
    const revokeBtn = document.createElement('button');
    revokeBtn.type = 'button';
    revokeBtn.className = 'btn btn-secondary btn-sm admin-chip-btn';
    revokeBtn.textContent = tr('adm_revoke_admin', 'Revoke Admin');
    revokeBtn.addEventListener('click', () => {
      revokeBtn.disabled = true;
      void revokeDelegatedAdmin(adm.uid)
        .then(() => refreshDirectory())
        .catch((err) => {
          revokeBtn.disabled = false;
          showAdminBanner(err instanceof Error ? err.message : 'Failed to revoke admin.', true);
        });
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

  const labelQuizzes = tr('adm_col_quizzes', 'Quizzes');
  const labelAvg = tr('adm_col_avg', 'Avg Score');
  const labelBest = tr('adm_col_best', 'Best Score');
  const labelCsvs = tr('adm_col_csvs', 'CSVs');
  const labelActions = tr('adm_col_actions', 'Actions');

  rows.forEach((u) => {
    const trEl = document.createElement('tr');

    const userTd = document.createElement('td');
    userTd.className = 'admin-col-user';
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
    qTd.className = 'is-num admin-col-stat';
    qTd.setAttribute('data-label', labelQuizzes);
    qTd.textContent = String(u.profile.totalQuizzes);

    const avgTd = document.createElement('td');
    avgTd.className = 'is-num admin-col-stat';
    avgTd.setAttribute('data-label', labelAvg);
    avgTd.textContent = `${u.profile.averageScore}%`;

    const bestTd = document.createElement('td');
    bestTd.className = 'is-num admin-col-stat';
    bestTd.setAttribute('data-label', labelBest);
    bestTd.textContent = `${u.profile.bestScore}%`;

    const csvTd = document.createElement('td');
    csvTd.className = 'is-num admin-col-stat';
    csvTd.setAttribute('data-label', labelCsvs);
    csvTd.textContent = String(u.profile.savedCsvCount);

    const actionTd = document.createElement('td');
    actionTd.className = 'is-action admin-col-action';
    actionTd.setAttribute('data-label', labelActions);

    const isSelf = Boolean(currentAccess?.uid && u.profile.uid === currentAccess.uid);

    if (u.isOwner || isSelf) {
      const ownerText = document.createElement('span');
      ownerText.className = 'admin-role-static';
      ownerText.textContent = tr('adm_badge_owner', 'Owner');
      actionTd.appendChild(ownerText);
    } else {
      const actionGroup = document.createElement('div');
      actionGroup.className = 'admin-row-actions';

      let roleBtn: HTMLButtonElement | null = null;
      if (u.email) {
        roleBtn = document.createElement('button');
        roleBtn.type = 'button';
        roleBtn.className = 'btn btn-secondary btn-sm admin-row-action-btn';
        roleBtn.textContent = u.isDelegatedAdmin
          ? tr('adm_revoke_admin', 'Revoke Admin')
          : tr('adm_grant_admin', 'Grant Admin');
        roleBtn.addEventListener('click', () => {
          if (roleBtn) roleBtn.disabled = true;
          const op = u.isDelegatedAdmin
            ? revokeDelegatedAdmin(u.profile.uid)
            : grantDelegatedAdmin(u.profile.uid, u.email);
          void op
            .then(() => refreshDirectory())
            .catch((err) => {
              if (roleBtn) roleBtn.disabled = false;
              showAdminBanner(err instanceof Error ? err.message : 'Role update failed.', true);
            });
        });
        actionGroup.appendChild(roleBtn);
      }

      const deleteBtn = document.createElement('button');
      deleteBtn.type = 'button';
      deleteBtn.className = 'btn btn-danger btn-sm admin-row-action-btn';
      deleteBtn.textContent = tr('adm_delete_user', 'Delete User');
      deleteBtn.addEventListener('click', () => {
        const userLabel = u.email || u.profile.displayName || u.profile.uid;
        const modal = getQuizApp().Modal;
        if (!modal || typeof modal.openConfirm !== 'function') {
          showAdminBanner('Confirmation dialog unavailable. Please reload the page.', true);
          return;
        }
        modal.openConfirm({
          title: tr('adm_confirm_delete_title', 'Delete user data?'),
          message: tr(
            'adm_confirm_delete_msg',
            'Permanently delete all cloud data for {user} (profile, {csvs} saved CSVs, {attempts} quiz attempts, and any delegated admin access)? This cannot be undone.',
            {
              user: userLabel,
              csvs: u.profile.savedCsvCount,
              attempts: u.profile.totalQuizzes,
            }
          ),
          confirmLabel: tr('adm_delete_user', 'Delete User'),
          cancelLabel: tr('confirm_cancel', 'Cancel'),
          onConfirm: () => {
            deleteBtn.disabled = true;
            if (roleBtn) roleBtn.disabled = true;
            deleteBtn.textContent = tr('adm_deleting_user', 'Deleting...');
            void deleteUserAsAdmin(u.profile.uid)
              .then(() => refreshDirectory())
              .then(() => {
                showAdminBanner(
                  tr('adm_user_deleted_msg', 'Deleted all cloud data for {user}.', {
                    user: userLabel,
                  }),
                  false
                );
              })
              .catch((err) => {
                deleteBtn.disabled = false;
                if (roleBtn) roleBtn.disabled = false;
                deleteBtn.textContent = tr('adm_delete_user', 'Delete User');
                showAdminBanner(
                  err instanceof Error ? err.message : 'Failed to delete user data.',
                  true
                );
              });
          },
        });
      });
      actionGroup.appendChild(deleteBtn);
      actionTd.appendChild(actionGroup);
    }

    trEl.appendChild(userTd);
    trEl.appendChild(qTd);
    trEl.appendChild(avgTd);
    trEl.appendChild(bestTd);
    trEl.appendChild(csvTd);
    trEl.appendChild(actionTd);
    tbody.appendChild(trEl);
  });
}

async function refreshDirectory(): Promise<void> {
  try {
    showAdminBanner('');
    directory = await fetchAdminDirectory();
    renderSummaryMetrics();
    renderOwnersAndAdmins();
    renderUsersTable();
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
      setVisible(loadingEl, false);
      setVisible(deniedEl, false);
      setVisible(consoleEl, false);
      setVisible(signedOutEl, true);
      return;
    }

    if (!access.isAuthorized) {
      if (access.canManageCourses) {
        window.location.replace('admin-courses.html');
        return;
      }
      directory = null;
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
    await refreshDirectory();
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
  qApp.CsvVault?.init?.();

  const promptBtn = document.getElementById('nav-prompt-btn');
  if (promptBtn) {
    promptBtn.addEventListener('click', () => {
      qApp.Modal?.openPromptModal?.();
    });
  }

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

  document.getElementById('admin-refresh-btn')?.addEventListener('click', () => {
    void refreshDirectory();
  });

  document.getElementById('admin-export-btn')?.addEventListener('click', exportDirectoryCsv);

  const adminSearchInput = document.getElementById('admin-user-search') as HTMLInputElement | null;
  if (adminSearchInput) {
    adminSearchInput.maxLength = 100;
    adminSearchInput.addEventListener('input', () => {
      const cleaned = stripControlChars(adminSearchInput.value || '').slice(0, 100);
      if (cleaned !== adminSearchInput.value) {
        adminSearchInput.value = cleaned;
      }
      searchText = cleaned;
      renderUsersTable();
    });
  }

  document.getElementById('admin-user-sort')?.addEventListener('change', (event) => {
    const val = (event.target as HTMLSelectElement).value;
    sortMode = val === 'quizzes' || val === 'csvs' || val === 'best' ? val : 'recent';
    renderUsersTable();
  });

  qApp.I18n?.onChange?.(() => {
    if (currentAccess?.isAuthorized && directory) {
      const badge = document.getElementById('admin-actor-badge');
      if (badge) {
        badge.textContent = `${tr('adm_badge_owner', 'Owner')} · ${currentAccess.email}`;
      }
      renderOwnersAndAdmins();
      renderUsersTable();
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
