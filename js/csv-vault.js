/**
 * js/csv-vault.js
 * Responsibility: Hidden CSV Library modal triggered by Ctrl+Shift+A from any
 * page. Stores bundled CSV file entries and lets the user load any file
 * directly into Quiz Mode or Flashcards Mode, or download the raw CSV.
 * Dependencies: js/state.js, js/ui.js, js/i18n.js (optional)
 */
(function (app) {
  'use strict';

  /**
   * Registry of bundled CSV files available via Ctrl+Shift+A.
   * Add new entries here whenever additional CSV files are provided.
   */
  var VAULT_FILES = [
    {
      id: 'linux-commands-quiz',
      title: 'Linux Commands Basics',
      fileName: 'quiz_1a796701.csv',
      downloadName: 'linux-commands-quiz.csv',
      type: 'quiz',
      itemCount: 20,
      description:
        'Essential Linux CLI commands including whoami, pwd, cd, ls options, mkdir, usermod, apt-get, sudo, clear/reset, and rmdir.',
      path: 'assets/aistudio/quiz_1a796701.csv',
      fallbackPath: 'public/assets/aistudio/quiz_1a796701.csv'
    }
  ];

  var MODAL_ID = 'csv-vault-modal';
  var lastFocusedElement = null;
  var searchQuery = '';
  var isWired = false;
  var isLoading = false;
  var cloudEntries = [];
  var hiddenBuiltInIds = {};
  var cloudLoadedOnce = false;
  var cloudLoading = false;
  var pendingVaultId = null;

  function tr(key, fallback, vars) {
    if (app.I18n && typeof app.I18n.t === 'function') {
      var val = app.I18n.t(key, vars);
      if (val && val !== key) {
        return val;
      }
    }
    if (vars && fallback) {
      return fallback.replace(/\{(\w+)\}/g, function (_, k) {
        return Object.prototype.hasOwnProperty.call(vars, k) ? String(vars[k]) : '{' + k + '}';
      });
    }
    return fallback;
  }

  function getPageType() {
    return document.body ? document.body.getAttribute('data-page') || 'quiz' : 'quiz';
  }

  function mapCloudEntry(rec) {
    return {
      id: rec.id,
      title: rec.title,
      fileName: rec.fileName,
      downloadName: rec.fileName,
      type: rec.csvType === 'flashcards' ? 'flashcards' : 'quiz',
      itemCount: rec.itemCount,
      description: rec.description || '',
      csvContent: rec.csvContent,
      isCloud: true
    };
  }

  function getBuiltInAll() {
    return VAULT_FILES.slice();
  }

  function getMergedEntries() {
    var seen = {};
    var merged = [];
    var i;
    for (i = 0; i < cloudEntries.length; i++) {
      if (cloudEntries[i] && cloudEntries[i].id && !seen[cloudEntries[i].id]) {
        seen[cloudEntries[i].id] = true;
        merged.push(cloudEntries[i]);
      }
    }
    for (i = 0; i < VAULT_FILES.length; i++) {
      var builtIn = VAULT_FILES[i];
      if (builtIn && builtIn.id && !seen[builtIn.id] && !hiddenBuiltInIds[builtIn.id]) {
        seen[builtIn.id] = true;
        merged.push(builtIn);
      }
    }
    return merged;
  }

  function getById(id) {
    var all = getMergedEntries();
    for (var i = 0; i < all.length; i++) {
      if (all[i].id === id) {
        return all[i];
      }
    }
    return null;
  }

  function getAll() {
    return getMergedEntries();
  }

  function refreshCloudEntries() {
    if (!app.Cloud || typeof app.Cloud.listCsvLibrary !== 'function') {
      return Promise.resolve(getMergedEntries());
    }
    if (cloudLoading) {
      return Promise.resolve(getMergedEntries());
    }
    cloudLoading = true;
    var listHiddenPromise =
      typeof app.Cloud.listHiddenBuiltInCsvIds === 'function'
        ? app.Cloud.listHiddenBuiltInCsvIds().catch(function () {
            return [];
          })
        : Promise.resolve([]);

    return Promise.all([app.Cloud.listCsvLibrary(), listHiddenPromise])
      .then(function (results) {
        var records = results[0];
        var hiddenIds = results[1];
        cloudLoading = false;
        cloudLoadedOnce = true;
        cloudEntries = Array.isArray(records) ? records.map(mapCloudEntry) : [];
        hiddenBuiltInIds = {};
        if (Array.isArray(hiddenIds)) {
          for (var i = 0; i < hiddenIds.length; i++) {
            hiddenBuiltInIds[hiddenIds[i]] = true;
          }
        }
        if (isOpen()) {
          renderList();
        }
        return getMergedEntries();
      })
      .catch(function () {
        cloudLoading = false;
        return getMergedEntries();
      });
  }

  function fetchCsvText(entry) {
    if (entry && typeof entry.csvContent === 'string' && entry.csvContent.length > 0) {
      return Promise.resolve(entry.csvContent);
    }
    return fetch(entry.path)
      .then(function (response) {
        if (!response.ok) {
          throw new Error('Primary fetch failed with status ' + response.status);
        }
        return response.text();
      })
      .catch(function () {
        if (!entry.fallbackPath) {
          throw new Error('Could not load CSV file.');
        }
        return fetch(entry.fallbackPath).then(function (fallbackRes) {
          if (!fallbackRes.ok) {
            throw new Error('Fallback fetch failed with status ' + fallbackRes.status);
          }
          return fallbackRes.text();
        });
      });
  }

  function setVaultError(message) {
    var errEl = document.getElementById('csv-vault-error');
    if (!errEl) {
      return;
    }
    if (!message) {
      errEl.textContent = '';
      errEl.classList.add('is-hidden');
      errEl.hidden = true;
    } else {
      errEl.textContent = message;
      errEl.classList.remove('is-hidden');
      errEl.hidden = false;
    }
  }

  function triggerDownload(entry) {
    setVaultError('');
    fetchCsvText(entry)
      .then(function (rawText) {
        var blob = new Blob([rawText], { type: 'text/csv;charset=utf-8;' });
        var url = URL.createObjectURL(blob);
        var link = document.createElement('a');
        link.href = url;
        link.download = entry.downloadName || entry.fileName;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        setTimeout(function () {
          URL.revokeObjectURL(url);
        }, 1000);
      })
      .catch(function () {
        setVaultError(tr('vault_load_error', 'Could not load the selected CSV file. Please try again.'));
      });
  }

  function loadEntryIntoMode(entry, targetMode) {
    if (!entry || isLoading) {
      return;
    }

    var page = getPageType();

    // Cross-page navigation when user isn't currently on the target page
    if (targetMode === 'quiz' && page !== 'quiz') {
      close();
      if (entry.csvContent && app.Cloud && typeof app.Cloud.launchLibraryCsv === 'function') {
        app.Cloud.launchLibraryCsv({ fileName: entry.downloadName || entry.fileName, csvContent: entry.csvContent }, 'quiz', false);
        return;
      }
      window.location.href = 'quiz.html?vault=' + encodeURIComponent(entry.id);
      return;
    }
    if (targetMode === 'flashcards' && page !== 'flashcards') {
      close();
      if (entry.csvContent && app.Cloud && typeof app.Cloud.launchLibraryCsv === 'function') {
        app.Cloud.launchLibraryCsv({ fileName: entry.downloadName || entry.fileName, csvContent: entry.csvContent }, 'flashcards', false);
        return;
      }
      window.location.href = 'flashcards.html?vault=' + encodeURIComponent(entry.id);
      return;
    }

    isLoading = true;
    setVaultError('');

    fetchCsvText(entry)
      .then(function (rawText) {
        isLoading = false;
        close();
        var displayName = entry.downloadName || entry.fileName;

        if (targetMode === 'quiz') {
          if (app.Timer) {
            app.Timer.reset();
          }
          app.state.isQuizActive = false;
          if (app.UI) {
            app.UI.showScreen('upload');
          }
          if (typeof app.loadCsvText === 'function') {
            app.loadCsvText(displayName, rawText);
          }
        } else if (targetMode === 'flashcards') {
          if (app.Flashcards && typeof app.Flashcards.loadCsvText === 'function') {
            if (app.UI) {
              app.UI.showScreen('fc-upload');
            }
            app.Flashcards.loadCsvText(displayName, rawText);
          }
        }
      })
      .catch(function () {
        isLoading = false;
        setVaultError(tr('vault_load_error', 'Could not load the selected CSV file. Please try again.'));
      });
  }

  function createSvgIcon(paths) {
    var ns = 'http://www.w3.org/2000/svg';
    var svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('width', '16');
    svg.setAttribute('height', '16');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('aria-hidden', 'true');
    for (var i = 0; i < paths.length; i++) {
      var p = document.createElementNS(ns, 'path');
      p.setAttribute('d', paths[i]);
      p.setAttribute('stroke', 'currentColor');
      p.setAttribute('stroke-width', '2');
      p.setAttribute('stroke-linecap', 'round');
      p.setAttribute('stroke-linejoin', 'round');
      svg.appendChild(p);
    }
    return svg;
  }

  function renderList() {
    var listEl = document.getElementById('csv-vault-list');
    var countEl = document.getElementById('csv-vault-count');
    if (!listEl) {
      return;
    }

    var query = searchQuery.trim().toLowerCase();
    var allEntries = getMergedEntries();
    var filtered = allEntries.filter(function (entry) {
      if (!query) {
        return true;
      }
      var haystack = [entry.title, entry.fileName, entry.downloadName, entry.description, entry.type]
        .join(' ')
        .toLowerCase();
      return haystack.indexOf(query) !== -1;
    });

    if (countEl) {
      var countText = filtered.length === 1
        ? tr('vault_count_one', '1 CSV file', { count: 1 })
        : tr('vault_count_many', '{count} CSV files', { count: filtered.length });
      countEl.textContent = countText;
    }

    listEl.textContent = '';

    if (filtered.length === 0) {
      var empty = document.createElement('p');
      empty.className = 'vault-empty';
      empty.textContent = tr('vault_empty', 'No CSV files match your search.');
      listEl.appendChild(empty);
      return;
    }

    for (var i = 0; i < filtered.length; i++) {
      (function (entry) {
        var card = document.createElement('article');
        card.className = 'vault-item';

        var topRow = document.createElement('div');
        topRow.className = 'vault-item-top';

        var titleWrap = document.createElement('div');
        titleWrap.className = 'vault-item-heading';

        var title = document.createElement('h3');
        title.className = 'vault-item-title';
        title.textContent = entry.title;

        var metaRow = document.createElement('div');
        metaRow.className = 'vault-item-meta';

        var typeBadge = document.createElement('span');
        typeBadge.className = 'vault-badge ' + (entry.type === 'flashcards' ? 'vault-badge--fc' : 'vault-badge--quiz');
        typeBadge.textContent =
          entry.type === 'flashcards'
            ? tr('vault_badge_fc', 'Flashcards CSV')
            : tr('vault_badge_quiz', 'Quiz CSV');

        var countBadge = document.createElement('span');
        countBadge.className = 'vault-meta-text';
        var unit =
          entry.type === 'flashcards'
            ? entry.itemCount === 1
              ? tr('unit_card_one', 'card')
              : tr('unit_card_many', 'cards')
            : entry.itemCount === 1
              ? tr('unit_question_one', 'question')
              : tr('unit_question_many', 'questions');
        countBadge.textContent = entry.itemCount + ' ' + unit;

        var fileBadge = document.createElement('code');
        fileBadge.className = 'vault-file-code';
        fileBadge.textContent = entry.fileName;

        metaRow.appendChild(typeBadge);
        metaRow.appendChild(countBadge);
        metaRow.appendChild(fileBadge);

        titleWrap.appendChild(title);
        titleWrap.appendChild(metaRow);
        topRow.appendChild(titleWrap);
        card.appendChild(topRow);

        if (entry.description) {
          var desc = document.createElement('p');
          desc.className = 'vault-item-desc';
          desc.textContent = entry.description;
          card.appendChild(desc);
        }

        var actions = document.createElement('div');
        actions.className = 'vault-item-actions';

        if (entry.type === 'quiz') {
          var quizBtn = document.createElement('button');
          quizBtn.type = 'button';
          quizBtn.className = 'btn btn-primary btn-sm';
          quizBtn.textContent = tr('vault_open_quiz', 'Open in Quiz');
          quizBtn.addEventListener('click', function () {
            loadEntryIntoMode(entry, 'quiz');
          });
          actions.appendChild(quizBtn);
        }

        var fcBtn = document.createElement('button');
        fcBtn.type = 'button';
        fcBtn.className = entry.type === 'flashcards' ? 'btn btn-primary btn-sm' : 'btn btn-secondary btn-sm';
        fcBtn.textContent = tr('vault_open_fc', 'Open in Flashcards');
        fcBtn.addEventListener('click', function () {
          loadEntryIntoMode(entry, 'flashcards');
        });
        actions.appendChild(fcBtn);

        var dlBtn = document.createElement('button');
        dlBtn.type = 'button';
        dlBtn.className = 'btn btn-secondary btn-sm vault-dl-btn';
        dlBtn.appendChild(
          createSvgIcon([
            'M21 15V19C21 20.1046 20.1046 21 19 21H5C3.89543 21 3 20.1046 3 19V15',
            'M7 10L12 15L17 10',
            'M12 15V3'
          ])
        );
        var dlText = document.createElement('span');
        dlText.textContent = tr('vault_download', 'Download CSV');
        dlBtn.appendChild(dlText);
        dlBtn.addEventListener('click', function () {
          triggerDownload(entry);
        });
        actions.appendChild(dlBtn);

        card.appendChild(actions);
        listEl.appendChild(card);
      })(filtered[i]);
    }
  }

  function ensureModalMounted() {
    var existing = document.getElementById(MODAL_ID);
    if (existing) {
      return existing;
    }

    var backdrop = document.createElement('div');
    backdrop.id = MODAL_ID;
    backdrop.className = 'modal-backdrop is-hidden';
    backdrop.setAttribute('role', 'dialog');
    backdrop.setAttribute('aria-modal', 'true');
    backdrop.setAttribute('aria-labelledby', 'csv-vault-title');
    backdrop.hidden = true;

    var dialog = document.createElement('div');
    dialog.className = 'modal-dialog modal-dialog-lg vault-dialog';

    // Header
    var header = document.createElement('div');
    header.className = 'modal-header';

    var titleGroup = document.createElement('div');
    titleGroup.className = 'vault-header-group';

    var title = document.createElement('h2');
    title.id = 'csv-vault-title';
    title.className = 'modal-title';
    title.textContent = tr('vault_title', 'Saved CSV Library');

    var countPill = document.createElement('span');
    countPill.id = 'csv-vault-count';
    countPill.className = 'vault-count-label';

    titleGroup.appendChild(title);
    titleGroup.appendChild(countPill);

    var closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.id = 'csv-vault-close';
    closeBtn.className = 'modal-close-btn';
    closeBtn.setAttribute('aria-label', tr('vault_close', 'Close CSV Library'));
    closeBtn.appendChild(createSvgIcon(['M6 6L18 18', 'M18 6L6 18']));

    header.appendChild(titleGroup);
    header.appendChild(closeBtn);

    // Body
    var body = document.createElement('div');
    body.className = 'modal-body';

    var desc = document.createElement('p');
    desc.id = 'csv-vault-desc';
    desc.className = 'modal-description';
    desc.textContent = tr(
      'vault_desc',
      'Quickly load any bundled CSV directly into Quiz or Flashcards mode, or download a copy.'
    );

    var searchWrap = document.createElement('div');
    searchWrap.className = 'vault-search-wrap';

    var searchInput = document.createElement('input');
    searchInput.type = 'search';
    searchInput.id = 'csv-vault-search';
    searchInput.className = 'form-control vault-search-input';
    searchInput.maxLength = 100;
    searchInput.setAttribute('autocomplete', 'off');
    searchInput.placeholder = tr('vault_search_ph', 'Filter CSV files by topic or filename...');
    searchInput.setAttribute('aria-label', tr('vault_search_ph', 'Filter CSV files by topic or filename...'));
    searchWrap.appendChild(searchInput);

    var errBanner = document.createElement('div');
    errBanner.id = 'csv-vault-error';
    errBanner.className = 'contact-banner contact-banner-error is-hidden';
    errBanner.setAttribute('role', 'alert');
    errBanner.hidden = true;

    var listEl = document.createElement('div');
    listEl.id = 'csv-vault-list';
    listEl.className = 'vault-list';

    body.appendChild(desc);
    body.appendChild(searchWrap);
    body.appendChild(errBanner);
    body.appendChild(listEl);

    dialog.appendChild(header);
    dialog.appendChild(body);
    backdrop.appendChild(dialog);
    document.body.appendChild(backdrop);

    closeBtn.addEventListener('click', close);
    backdrop.addEventListener('click', function (event) {
      if (event.target === backdrop) {
        close();
      }
    });
    searchInput.addEventListener('input', function () {
      searchQuery = String(searchInput.value || '')
        .replace(/[\u0000-\u001F\u007F]/g, '')
        .slice(0, 100);
      renderList();
    });

    return backdrop;
  }

  function isOpen() {
    var modal = document.getElementById(MODAL_ID);
    return Boolean(modal && !modal.classList.contains('is-hidden'));
  }

  function syncStaticLabels() {
    var titleEl = document.getElementById('csv-vault-title');
    var descEl = document.getElementById('csv-vault-desc');
    var searchEl = document.getElementById('csv-vault-search');
    var closeBtn = document.getElementById('csv-vault-close');

    if (titleEl) {
      titleEl.textContent = tr('vault_title', 'Saved CSV Library');
    }
    if (descEl) {
      descEl.textContent = tr(
        'vault_desc',
        'Quickly load any bundled CSV directly into Quiz or Flashcards mode, or download a copy.'
      );
    }
    if (searchEl) {
      var ph = tr('vault_search_ph', 'Filter CSV files by topic or filename...');
      searchEl.placeholder = ph;
      searchEl.setAttribute('aria-label', ph);
    }
    if (closeBtn) {
      closeBtn.setAttribute('aria-label', tr('vault_close', 'Close CSV Library'));
    }
  }

  function open() {
    var modal = ensureModalMounted();
    if (app.Theme && typeof app.Theme.closePopover === 'function') {
      app.Theme.closePopover();
    }
    lastFocusedElement = document.activeElement;
    setVaultError('');
    syncStaticLabels();
    renderList();

    modal.hidden = false;
    modal.classList.remove('is-hidden');
    document.body.style.overflow = 'hidden';

    refreshCloudEntries();

    var searchInput = document.getElementById('csv-vault-search');
    if (searchInput) {
      searchInput.focus();
    }
  }

  function close() {
    var modal = document.getElementById(MODAL_ID);
    if (!modal || modal.classList.contains('is-hidden')) {
      return;
    }
    modal.classList.add('is-hidden');
    modal.hidden = true;
    document.body.style.overflow = '';

    if (lastFocusedElement && typeof lastFocusedElement.focus === 'function') {
      lastFocusedElement.focus();
    }
    lastFocusedElement = null;
  }

  function toggle() {
    if (isOpen()) {
      close();
    } else {
      open();
    }
  }

  function refreshLanguage() {
    if (!document.getElementById(MODAL_ID)) {
      return;
    }
    syncStaticLabels();
    renderList();
  }

  function resolvePendingVaultId(vaultId) {
    if (!vaultId) {
      return;
    }
    var page = getPageType();
    if (page !== 'quiz' && page !== 'flashcards') {
      return;
    }

    var localEntry = getById(vaultId);
    if (localEntry) {
      pendingVaultId = null;
      loadEntryIntoMode(localEntry, page);
      return;
    }

    if (app.Cloud && typeof app.Cloud.getCsvLibraryEntry === 'function') {
      pendingVaultId = null;
      app.Cloud.getCsvLibraryEntry(vaultId)
        .then(function (rec) {
          if (rec) {
            loadEntryIntoMode(mapCloudEntry(rec), page);
          }
        })
        .catch(function () {
          // Ignore unavailable cloud library entry
        });
    } else {
      pendingVaultId = vaultId;
    }
  }

  function loadPendingFromUrl() {
    var params;
    try {
      params = new URLSearchParams(window.location.search);
    } catch (err) {
      return;
    }

    var vaultId = params.get('vault');
    if (!vaultId || !/^[a-zA-Z0-9_\-]{1,128}$/.test(vaultId)) {
      return;
    }

    // Clean ?vault=... from URL so reloads behave normally
    if (window.history && typeof window.history.replaceState === 'function') {
      params.delete('vault');
      var remaining = params.toString();
      var cleanUrl = window.location.pathname + (remaining ? '?' + remaining : '') + window.location.hash;
      window.history.replaceState({}, document.title, cleanUrl);
    }

    resolvePendingVaultId(vaultId);
  }

  function handleGlobalKeydown(event) {
    // Ctrl+Shift+A toggles the CSV Library modal from anywhere in the app
    var isA =
      event.code === 'KeyA' ||
      (typeof event.key === 'string' && event.key.toLowerCase() === 'a');

    if (event.ctrlKey && event.shiftKey && !event.altKey && !event.metaKey && isA) {
      event.preventDefault();
      event.stopPropagation();
      toggle();
      return;
    }

    if (event.key === 'Escape' && isOpen()) {
      event.preventDefault();
      event.stopPropagation();
      close();
    }
  }

  function init() {
    if (!isWired) {
      isWired = true;
      document.addEventListener('keydown', handleGlobalKeydown, true);
      window.addEventListener('quizzard:cloud-ready', function () {
        if (!cloudLoadedOnce) {
          refreshCloudEntries();
        }
        if (pendingVaultId) {
          resolvePendingVaultId(pendingVaultId);
        }
      });
    }
    if (app.Cloud && !cloudLoadedOnce) {
      refreshCloudEntries();
    }
    loadPendingFromUrl();
  }

  app.CsvVault = {
    init: init,
    open: open,
    close: close,
    toggle: toggle,
    isOpen: isOpen,
    getAll: getAll,
    getBuiltInAll: getBuiltInAll,
    getById: getById,
    refreshCloudEntries: refreshCloudEntries,
    refreshLanguage: refreshLanguage
  };
})(window.QuizApp);
