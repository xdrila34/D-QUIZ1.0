/**
 * js/flashcards.js
 * Responsibility: Controller for flashcards.html. Handles CSV upload/validation
 * (both Flashcard CSV and Quiz CSV), 3D flip state, hints, Fisher-Yates deck
 * shuffle, self-rating (Know It / Study Again), keyboard shortcuts, deck
 * navigator, and summary screen with "Study Missed Cards Only" loop.
 * Dependencies: state.js, csv-parser.js, validation.js, prompt-data.js, ui.js, modal.js
 */
(function (app) {
  'use strict';

  var RING_RADIUS = 52;
  var RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;

  function fcState() {
    return app.state.flashcards;
  }

  function shuffleDeckArray(items) {
    var copy = items.slice();
    for (var i = copy.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var temp = copy[i];
      copy[i] = copy[j];
      copy[j] = temp;
    }
    return copy;
  }

  function renderFcCloudStatus(statusType, message) {
    var bar = app.UI.byId('upload-cloud-status');
    if (!bar) {
      return;
    }
    if (statusType === 'hidden') {
      bar.textContent = '';
      bar.classList.add('is-hidden');
      bar.classList.remove('is-success', 'is-error');
      bar.hidden = true;
      return;
    }

    bar.textContent = '';
    bar.hidden = false;
    bar.classList.remove('is-hidden', 'is-success', 'is-error');

    if (statusType === 'saved') {
      bar.classList.add('is-success');
      var savedSpan = document.createElement('span');
      savedSpan.className = 'cloud-sync-text';
      savedSpan.textContent = tr('cloud_csv_saved', null, 'Saved to your account CSV library.');
      var accLink = document.createElement('a');
      accLink.href = 'account.html';
      accLink.className = 'inline-link';
      accLink.textContent = tr('cloud_open_library', null, 'View Library');
      bar.appendChild(savedSpan);
      bar.appendChild(accLink);
      return;
    }

    if (statusType === 'saving') {
      var savingSpan = document.createElement('span');
      savingSpan.className = 'cloud-sync-text';
      savingSpan.textContent = tr('cloud_saving_csv', null, 'Saving CSV to your account...');
      bar.appendChild(savingSpan);
      return;
    }

    if (statusType === 'error') {
      bar.classList.add('is-error');
      var errSpan = document.createElement('span');
      errSpan.className = 'cloud-sync-text';
      errSpan.textContent = message || tr('cloud_save_failed', null, 'Could not save to your account.');
      bar.appendChild(errSpan);
      return;
    }

    var promptSpan = document.createElement('span');
    promptSpan.className = 'cloud-sync-text';
    promptSpan.textContent = tr('cloud_signin_csv_prompt', null, 'Sign in to save this CSV & track scores.');
    var signInBtn = document.createElement('button');
    signInBtn.type = 'button';
    signInBtn.className = 'btn btn-secondary btn-sm cloud-sync-btn';
    signInBtn.textContent = tr('nav_sign_in', null, 'Sign In');
    signInBtn.addEventListener('click', function () {
      if (app.Cloud && typeof app.Cloud.openLoginScreen === 'function') {
        app.Cloud.openLoginScreen();
      } else if (app.Cloud && typeof app.Cloud.signInWithGoogle === 'function') {
        app.Cloud.signInWithGoogle().catch(function () {
          // Handled cleanly
        });
      }
    });
    bar.appendChild(promptSpan);
    bar.appendChild(signInBtn);
  }

  var savingFcSignature = null;

  function syncFcUploadCloud() {
    var state = fcState();
    if (
      !app.Cloud ||
      typeof app.Cloud.getSnapshot !== 'function' ||
      !state.rawCsvText ||
      !state.parsedCards ||
      state.parsedCards.length === 0
    ) {
      renderFcCloudStatus('hidden');
      return;
    }

    var snap = app.Cloud.getSnapshot();
    if (!snap.authReady) {
      return;
    }
    if (!snap.isSignedIn) {
      renderFcCloudStatus('signed-out');
      return;
    }
    if (state.activeSavedCsvId) {
      renderFcCloudStatus('saved');
      return;
    }

    var fileName = (app.state.selectedFile && app.state.selectedFile.name) || 'flashcards.csv';
    var rawSnapshot = state.rawCsvText;
    var csvType = state.sourceFormat === 'quiz' ? 'quiz' : 'flashcards';
    var saveSignature = csvType + '|' + fileName + '|' + rawSnapshot.length + '|' + rawSnapshot.slice(0, 64);
    if (savingFcSignature === saveSignature) {
      renderFcCloudStatus('saving');
      return;
    }
    savingFcSignature = saveSignature;
    renderFcCloudStatus('saving');

    app.Cloud.saveCsvFile({
      fileName: fileName,
      csvType: csvType,
      itemCount: state.parsedCards.length,
      csvContent: rawSnapshot
    })
      .then(function (res) {
        if (savingFcSignature === saveSignature) {
          savingFcSignature = null;
        }
        if (fcState().rawCsvText === rawSnapshot) {
          fcState().activeSavedCsvId = res.id;
          renderFcCloudStatus('saved');
        }
      })
      .catch(function (err) {
        if (savingFcSignature === saveSignature) {
          savingFcSignature = null;
        }
        if (fcState().rawCsvText === rawSnapshot) {
          renderFcCloudStatus('error', err && err.message ? err.message : null);
        }
      });
  }

  function processRawCsvText(rawText) {
    var state = fcState();
    if (typeof rawText !== 'string' || rawText.trim() === '') {
      app.UI.showUploadErrors([tr('upload_empty_file', null, 'The selected CSV file is empty.')]);
      return false;
    }

    var parseResult = app.CSVParser.parse(rawText);
    if (parseResult.error) {
      app.UI.showUploadErrors([parseResult.error]);
      return false;
    }

    var validationResult = app.Validation.validateFlashcardRows(parseResult.rows);
    if (!validationResult.valid) {
      app.UI.showUploadErrors(validationResult.errors);
      return false;
    }

    state.rawCsvText = rawText;
    state.parsedCards = validationResult.cards;
    state.sourceFormat = validationResult.sourceFormat;
    app.UI.showFlashcardUploadSuccess(validationResult.cards.length, validationResult.sourceFormat);
    syncFcUploadCloud();
    return true;
  }

  function sanitizeLocalFileName(name, fallback) {
    var cleaned = String(name || '')
      .replace(/[\u0000-\u001F\u007F\\/]/g, '')
      .trim()
      .slice(0, 140);
    return cleaned || fallback;
  }

  function loadCsvText(fileName, rawText, savedCsvId) {
    var state = fcState();
    var safeName = sanitizeLocalFileName(fileName, 'flashcards.csv');
    var safeText = typeof rawText === 'string' ? rawText : '';
    var byteSize = typeof Blob !== 'undefined' ? new Blob([safeText]).size : safeText.length;

    app.resetFlashcardsState();
    app.state.selectedFile = {
      name: safeName,
      size: byteSize
    };
    state.rawCsvText = null;
    state.activeSavedCsvId = savedCsvId || null;
    state.parsedCards = [];
    state.sourceFormat = null;
    app.UI.showFileMeta(app.state.selectedFile);
    return processRawCsvText(safeText);
  }

  function handleSelectedFile(file) {
    if (!file) {
      return;
    }

    var state = fcState();
    app.state.selectedFile = {
      name: file.name,
      size: file.size
    };
    state.rawCsvText = null;
    state.activeSavedCsvId = null;
    state.parsedCards = [];
    state.sourceFormat = null;
    app.UI.showFileMeta(app.state.selectedFile);

    var metaError = app.Validation.validateFileMeta(file);
    if (metaError) {
      app.UI.showUploadErrors([metaError]);
      return;
    }

    var reader = new FileReader();

    reader.onload = function (event) {
      var rawText = event.target ? event.target.result : '';
      processRawCsvText(rawText);
    };

    reader.onerror = function () {
      app.UI.showUploadErrors(['Failed to read the selected file. Please check file permissions and try again.']);
    };

    reader.readAsText(file, 'UTF-8');
  }

  function clearUploadedFile() {
    app.resetFlashcardsState();
    renderFcCloudStatus('hidden');
    app.UI.resetUploadView();
  }

  /**
   * Starts a study session with the provided card array (or parsedCards).
   *
   * @param {Array} [cards]
   * @param {boolean} [shouldShuffle]
   */
  function startSession(cards, shouldShuffle) {
    var state = fcState();
    var sourceCards = cards && cards.length > 0 ? cards : state.parsedCards;
    if (!sourceCards || sourceCards.length === 0) {
      return;
    }

    state.deckCards = shouldShuffle ? shuffleDeckArray(sourceCards) : sourceCards.slice();
    state.cardStatuses = new Array(state.deckCards.length);
    for (var i = 0; i < state.cardStatuses.length; i++) {
      state.cardStatuses[i] = 'unreviewed';
    }
    state.currentIndex = 0;
    state.isFlipped = false;
    state.isHintVisible = false;
    state.isSessionActive = true;

    app.UI.showScreen('fc-study');
    renderCard();
  }

  function countStatuses() {
    var statuses = fcState().cardStatuses;
    var known = 0;
    var again = 0;
    var unreviewed = 0;

    for (var i = 0; i < statuses.length; i++) {
      if (statuses[i] === 'known') {
        known++;
      } else if (statuses[i] === 'again') {
        again++;
      } else {
        unreviewed++;
      }
    }

    return { known: known, again: again, unreviewed: unreviewed };
  }

  function tr(key, vars, fallback) {
    return app.I18n ? app.I18n.t(key, vars) : fallback || key;
  }

  function renderCard() {
    var state = fcState();
    var total = state.deckCards.length;
    var idx = state.currentIndex;
    var card = state.deckCards[idx];
    if (!card) {
      return;
    }

    var progressText = app.UI.byId('fc-progress-text');
    var countsEl = app.UI.byId('fc-mastery-counts');
    var progressBar = app.UI.byId('fc-progressbar');
    var progressFill = app.UI.byId('fc-progress-fill');

    var counts = countStatuses();

    if (progressText) {
      progressText.textContent = tr(
        'fc_progress_of',
        { current: idx + 1, total: total },
        'Card ' + (idx + 1) + ' of ' + total
      );
    }
    if (countsEl) {
      countsEl.textContent = tr(
        'fc_mastery_counts',
        { known: counts.known, again: counts.again },
        counts.known + ' known \u00b7 ' + counts.again + ' study again'
      );
    }

    var exactPercent = ((idx + 1) / total) * 100;
    var percent = Math.round(exactPercent);
    if (progressBar) {
      progressBar.setAttribute('aria-valuenow', String(percent));
    }
    if (progressFill) {
      var prevPercent = parseFloat(progressFill.style.width) || 0;
      progressFill.style.width = exactPercent.toFixed(2) + '%';
      if (exactPercent > prevPercent) {
        progressFill.classList.remove('is-advancing');
        void progressFill.offsetWidth;
        progressFill.classList.add('is-advancing');
      }
    }

    var frontTextEl = app.UI.byId('fc-card-front-text');
    var backTextEl = app.UI.byId('fc-card-back-text');
    var explanationEl = app.UI.byId('fc-card-explanation');
    var hintWrap = app.UI.byId('fc-hint-wrap');
    var hintToggleBtn = app.UI.byId('fc-hint-toggle-btn');
    var hintTextEl = app.UI.byId('fc-hint-text');

    if (frontTextEl) {
      frontTextEl.textContent = card.front;
    }
    if (backTextEl) {
      backTextEl.textContent = card.back;
    }

    if (explanationEl) {
      if (card.explanation) {
        explanationEl.textContent = card.explanation;
        explanationEl.classList.remove('is-hidden');
      } else {
        explanationEl.textContent = '';
        explanationEl.classList.add('is-hidden');
      }
    }

    if (hintWrap && hintTextEl && hintToggleBtn) {
      if (card.hint) {
        hintWrap.classList.remove('is-hidden');
        hintTextEl.textContent = card.hint;
        if (state.isHintVisible) {
          hintTextEl.classList.remove('is-hidden');
          hintToggleBtn.textContent = tr('fc_hide_hint', null, 'Hide Hint (H)');
        } else {
          hintTextEl.classList.add('is-hidden');
          hintToggleBtn.textContent = tr('fc_show_hint', null, 'Show Hint (H)');
        }
      } else {
        hintWrap.classList.add('is-hidden');
        hintTextEl.textContent = '';
      }
    }

    syncFlipUI();
    syncCardStatusLabels();

    var prevBtn = app.UI.byId('fc-prev-btn');
    var nextBtn = app.UI.byId('fc-next-btn');
    if (prevBtn) {
      prevBtn.disabled = idx === 0;
    }
    if (nextBtn) {
      nextBtn.disabled = idx === total - 1;
    }

    renderNavigator();
  }

  function syncFlipUI() {
    var state = fcState();
    var flipper = app.UI.byId('fc-card-flipper');
    if (!flipper) {
      return;
    }
    if (state.isFlipped) {
      flipper.classList.add('is-flipped');
      flipper.setAttribute('aria-pressed', 'true');
    } else {
      flipper.classList.remove('is-flipped');
      flipper.setAttribute('aria-pressed', 'false');
    }
  }

  function syncCardStatusLabels() {
    var state = fcState();
    var status = state.cardStatuses[state.currentIndex] || 'unreviewed';
    var frontLabel = app.UI.byId('fc-status-text-front');
    var backLabel = app.UI.byId('fc-status-text-back');
    var againBtn = app.UI.byId('fc-rate-again-btn');
    var knownBtn = app.UI.byId('fc-rate-known-btn');

    var labelText = '';
    if (status === 'known') {
      labelText = tr('fc_status_known', null, 'Known');
    } else if (status === 'again') {
      labelText = tr('fc_status_again', null, 'Study Again');
    }

    [frontLabel, backLabel].forEach(function (el) {
      if (!el) return;
      el.classList.remove('is-known', 'is-again');
      el.textContent = labelText;
      if (status === 'known') el.classList.add('is-known');
      if (status === 'again') el.classList.add('is-again');
    });

    if (againBtn) {
      againBtn.classList.toggle('is-active', status === 'again');
    }
    if (knownBtn) {
      knownBtn.classList.toggle('is-active', status === 'known');
    }
  }

  function flipCard() {
    var state = fcState();
    state.isFlipped = !state.isFlipped;
    syncFlipUI();
  }

  function toggleHint() {
    var state = fcState();
    var card = state.deckCards[state.currentIndex];
    if (!card || !card.hint) {
      return;
    }
    state.isHintVisible = !state.isHintVisible;
    var hintTextEl = app.UI.byId('fc-hint-text');
    var hintToggleBtn = app.UI.byId('fc-hint-toggle-btn');

    if (hintTextEl) {
      hintTextEl.classList.toggle('is-hidden', !state.isHintVisible);
    }
    if (hintToggleBtn) {
      hintToggleBtn.textContent = state.isHintVisible
        ? tr('fc_hide_hint', null, 'Hide Hint (H)')
        : tr('fc_show_hint', null, 'Show Hint (H)');
    }
  }

  function goToCard(index) {
    var state = fcState();
    if (index < 0 || index >= state.deckCards.length) {
      return;
    }
    state.currentIndex = index;
    state.isFlipped = false;
    state.isHintVisible = false;
    renderCard();
  }

  function goPrevious() {
    var idx = fcState().currentIndex;
    if (idx > 0) {
      goToCard(idx - 1);
    }
  }

  function goNext() {
    var state = fcState();
    if (state.currentIndex < state.deckCards.length - 1) {
      goToCard(state.currentIndex + 1);
    }
  }

  /**
   * Rates the current card ('known' | 'again') and advances through the deck.
   */
  function rateCard(status) {
    var state = fcState();
    var total = state.deckCards.length;
    if (total === 0) {
      return;
    }

    state.cardStatuses[state.currentIndex] = status;

    if (state.currentIndex < total - 1) {
      goToCard(state.currentIndex + 1);
      return;
    }

    // On the last card: if all cards are rated, show summary; otherwise refresh UI
    var counts = countStatuses();
    if (counts.unreviewed === 0) {
      showSummary();
    } else {
      syncCardStatusLabels();
      renderNavigator();
      var countsEl = app.UI.byId('fc-mastery-counts');
      if (countsEl) {
        countsEl.textContent = tr(
          'fc_mastery_counts',
          { known: counts.known, again: counts.again },
          counts.known + ' known \u00b7 ' + counts.again + ' study again'
        );
      }
    }
  }

  function shuffleActiveDeck() {
    var state = fcState();
    if (state.deckCards.length <= 1) {
      return;
    }

    // Keep card statuses paired with their respective cards during shuffle
    var paired = [];
    for (var i = 0; i < state.deckCards.length; i++) {
      paired.push({
        card: state.deckCards[i],
        status: state.cardStatuses[i]
      });
    }
    var shuffled = shuffleDeckArray(paired);
    for (var j = 0; j < shuffled.length; j++) {
      state.deckCards[j] = shuffled[j].card;
      state.cardStatuses[j] = shuffled[j].status;
    }
    goToCard(0);
  }

  function renderNavigator() {
    var navEl = app.UI.byId('fc-navigator');
    if (!navEl) {
      return;
    }
    navEl.textContent = '';

    var state = fcState();
    var total = state.deckCards.length;

    for (var i = 0; i < total; i++) {
      (function (cardIdx) {
        var status = state.cardStatuses[cardIdx];
        var isCurrent = cardIdx === state.currentIndex;

        var btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'nav-circle';
        if (status === 'known') {
          btn.classList.add('is-known');
        } else if (status === 'again') {
          btn.classList.add('is-again');
        }
        if (isCurrent) {
          btn.classList.add('is-current');
          btn.setAttribute('aria-current', 'step');
        }

        btn.textContent = String(cardIdx + 1);
        var statusDesc =
          status === 'known' ? 'known' : status === 'again' ? 'study again' : 'unreviewed';
        btn.setAttribute('aria-label', 'Card ' + (cardIdx + 1) + ', ' + statusDesc);

        btn.addEventListener('click', function () {
          goToCard(cardIdx);
        });

        navEl.appendChild(btn);
      })(i);
    }
  }

  function showSummary() {
    var state = fcState();
    state.isSessionActive = false;

    var total = state.deckCards.length;
    var counts = countStatuses();
    var knownPct = total > 0 ? Math.round((counts.known / total) * 100) : 0;

    var headingEl = app.UI.byId('fc-summary-heading');
    var feedbackEl = app.UI.byId('fc-summary-feedback');
    var pctEl = app.UI.byId('fc-summary-percentage');
    var ringEl = app.UI.byId('fc-ring-progress');
    var statTotalEl = app.UI.byId('fc-stat-total');
    var statKnownEl = app.UI.byId('fc-stat-known');
    var statAgainEl = app.UI.byId('fc-stat-again');
    var statUnreviewedEl = app.UI.byId('fc-stat-unreviewed');
    var missedBtn = app.UI.byId('fc-study-missed-btn');

    if (headingEl) {
      headingEl.textContent = tr(
        'fc_summary_title_pct',
        { pct: knownPct },
        counts.known + ' of ' + total + ' cards marked Know It'
      );
    }

    if (feedbackEl) {
      if (counts.again === 0 && counts.unreviewed === 0) {
        feedbackEl.textContent = tr(
          'fc_summary_fb_all_known',
          null,
          'Great work! You marked every card in this deck as known.'
        );
      } else if (counts.again > 0) {
        feedbackEl.textContent = tr(
          'fc_summary_fb_good',
          null,
          'Review the cards marked Study Again to lock them in.'
        );
      } else {
        feedbackEl.textContent = tr(
          'fc_summary_fb_keep_going',
          null,
          'Keep drilling until every concept clicks.'
        );
      }
    }

    if (pctEl) {
      pctEl.textContent = knownPct + '%';
    }

    if (ringEl) {
      ringEl.classList.remove('tier-high', 'tier-mid', 'tier-low');
      if (knownPct >= 70) {
        ringEl.classList.add('tier-high');
      } else if (knownPct >= 50) {
        ringEl.classList.add('tier-mid');
      } else {
        ringEl.classList.add('tier-low');
      }
      ringEl.style.strokeDasharray = RING_CIRCUMFERENCE.toFixed(2);
      ringEl.style.strokeDashoffset = RING_CIRCUMFERENCE.toFixed(2);
      var targetOffset = RING_CIRCUMFERENCE * (1 - knownPct / 100);
      window.requestAnimationFrame(function () {
        window.requestAnimationFrame(function () {
          ringEl.style.strokeDashoffset = targetOffset.toFixed(2);
        });
      });
    }

    if (statTotalEl) statTotalEl.textContent = String(total);
    if (statKnownEl) statKnownEl.textContent = String(counts.known);
    if (statAgainEl) statAgainEl.textContent = String(counts.again);
    if (statUnreviewedEl) statUnreviewedEl.textContent = String(counts.unreviewed);

    if (missedBtn) {
      if (counts.again > 0) {
        missedBtn.textContent = tr(
          'fc_study_missed',
          { count: counts.again },
          'Study Missed Cards Only (' + counts.again + ')'
        );
        missedBtn.classList.remove('is-hidden');
      } else {
        missedBtn.classList.add('is-hidden');
      }
    }

    app.UI.showScreen('fc-summary');
  }

  function studyMissedCards() {
    var state = fcState();
    var missed = [];
    for (var i = 0; i < state.deckCards.length; i++) {
      if (state.cardStatuses[i] === 'again') {
        missed.push(state.deckCards[i]);
      }
    }
    if (missed.length > 0) {
      startSession(missed, true);
    }
  }

  function handleKeydown(event) {
    var state = fcState();
    if (state.currentScreen !== 'fc-study' || !state.isSessionActive) {
      return;
    }
    if (app.Modal && app.Modal.isAnyOpen()) {
      return;
    }
    if (event.ctrlKey || event.metaKey || event.altKey) {
      return;
    }

    var target = event.target;
    if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) {
      return;
    }

    var isInteractiveBtn =
      target && (target.tagName === 'BUTTON' || target.tagName === 'A') && target.id !== 'fc-card-flipper';

    var key = event.key;
    if (key === ' ' || key === 'Enter') {
      if (isInteractiveBtn) {
        return;
      }
      event.preventDefault();
      flipCard();
      return;
    }

    if (key === 'ArrowUp' || key === 'ArrowDown') {
      event.preventDefault();
      flipCard();
      return;
    }

    if (key === 'ArrowLeft') {
      event.preventDefault();
      goPrevious();
    } else if (key === 'ArrowRight') {
      event.preventDefault();
      goNext();
    } else if (key === '1') {
      event.preventDefault();
      rateCard('again');
    } else if (key === '2') {
      event.preventDefault();
      rateCard('known');
    } else if (key === 'h' || key === 'H') {
      event.preventDefault();
      toggleHint();
    }
  }

  function wireEvents() {
    var dropZone = app.UI.byId('drop-zone');
    var fileInput = app.UI.byId('csv-file-input');
    var browseBtn = app.UI.byId('browse-file-btn');
    var removeBtn = app.UI.byId('remove-file-btn');
    var startBtn = app.UI.byId('fc-start-btn');
    var openPromptBtn = app.UI.byId('upload-open-prompt-btn');
    var navFlashcardsBtn = app.UI.byId('nav-flashcards-btn');
    var navPromptBtn = app.UI.byId('nav-prompt-btn');

    if (browseBtn && fileInput) {
      browseBtn.addEventListener('click', function (event) {
        event.stopPropagation();
        fileInput.click();
      });
    }

    if (dropZone && fileInput) {
      dropZone.addEventListener('click', function (event) {
        if (event.target === browseBtn) {
          return;
        }
        fileInput.click();
      });

      dropZone.addEventListener('keydown', function (event) {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          fileInput.click();
        }
      });

      ['dragenter', 'dragover'].forEach(function (evtName) {
        dropZone.addEventListener(evtName, function (event) {
          event.preventDefault();
          event.stopPropagation();
          dropZone.classList.add('is-dragover');
        });
      });

      ['dragleave', 'drop'].forEach(function (evtName) {
        dropZone.addEventListener(evtName, function (event) {
          event.preventDefault();
          event.stopPropagation();
          dropZone.classList.remove('is-dragover');
        });
      });

      dropZone.addEventListener('drop', function (event) {
        var files = event.dataTransfer ? event.dataTransfer.files : null;
        if (files && files.length > 0) {
          handleSelectedFile(files[0]);
        }
      });
    }

    if (fileInput) {
      fileInput.addEventListener('change', function () {
        if (fileInput.files && fileInput.files.length > 0) {
          handleSelectedFile(fileInput.files[0]);
        }
      });
    }

    if (removeBtn) {
      removeBtn.addEventListener('click', clearUploadedFile);
    }

    if (startBtn) {
      startBtn.addEventListener('click', function () {
        startSession(fcState().parsedCards, false);
      });
    }

    if (openPromptBtn) {
      openPromptBtn.addEventListener('click', function () {
        app.Modal.openPromptModal();
      });
    }

    if (navPromptBtn) {
      navPromptBtn.addEventListener('click', function () {
        app.Modal.openPromptModal();
      });
    }

    if (navFlashcardsBtn) {
      navFlashcardsBtn.addEventListener('click', function () {
        fcState().isSessionActive = false;
        app.UI.showScreen('fc-upload');
      });
    }

    // Study screen controls
    var cardFlipper = app.UI.byId('fc-card-flipper');
    var flipBtn = app.UI.byId('fc-flip-btn');
    var hintToggleBtn = app.UI.byId('fc-hint-toggle-btn');
    var againBtn = app.UI.byId('fc-rate-again-btn');
    var knownBtn = app.UI.byId('fc-rate-known-btn');
    var prevBtn = app.UI.byId('fc-prev-btn');
    var nextBtn = app.UI.byId('fc-next-btn');
    var shuffleBtn = app.UI.byId('fc-shuffle-btn');
    var finishBtn = app.UI.byId('fc-finish-btn');

    if (cardFlipper) {
      cardFlipper.addEventListener('click', function (event) {
        if (event.target && event.target.closest('#fc-hint-toggle-btn')) {
          return;
        }
        flipCard();
      });
    }

    if (flipBtn) {
      flipBtn.addEventListener('click', flipCard);
    }

    if (hintToggleBtn) {
      hintToggleBtn.addEventListener('click', function (event) {
        event.stopPropagation();
        toggleHint();
      });
    }

    if (againBtn) {
      againBtn.addEventListener('click', function () {
        rateCard('again');
      });
    }

    if (knownBtn) {
      knownBtn.addEventListener('click', function () {
        rateCard('known');
      });
    }

    if (prevBtn) {
      prevBtn.addEventListener('click', goPrevious);
    }

    if (nextBtn) {
      nextBtn.addEventListener('click', goNext);
    }

    if (shuffleBtn) {
      shuffleBtn.addEventListener('click', shuffleActiveDeck);
    }

    if (finishBtn) {
      finishBtn.addEventListener('click', showSummary);
    }

    // Summary screen controls
    var studyMissedBtn = app.UI.byId('fc-study-missed-btn');
    var restartDeckBtn = app.UI.byId('fc-restart-deck-btn');
    var uploadNewBtn = app.UI.byId('fc-upload-new-btn');

    if (studyMissedBtn) {
      studyMissedBtn.addEventListener('click', studyMissedCards);
    }

    if (restartDeckBtn) {
      restartDeckBtn.addEventListener('click', function () {
        startSession(fcState().parsedCards, true);
      });
    }

    if (uploadNewBtn) {
      uploadNewBtn.addEventListener('click', function () {
        clearUploadedFile();
        app.UI.showScreen('fc-upload');
      });
    }

    document.addEventListener('keydown', handleKeydown);
  }

  function refreshLanguage() {
    var state = fcState();
    if (state.currentScreen === 'fc-study' && state.isSessionActive) {
      renderCard();
    } else if (state.currentScreen === 'fc-summary') {
      showSummary();
    }
  }

  function init() {
    wireEvents();
    app.UI.showScreen('fc-upload');

    window.addEventListener('quizzard:cloud-updated', function () {
      if (fcState().currentScreen === 'fc-upload') {
        syncFcUploadCloud();
      }
    });

    try {
      var rawPending = window.sessionStorage.getItem('quizzard_pending_csv');
      if (rawPending) {
        var pending = JSON.parse(rawPending);
        if (pending && pending.targetMode === 'flashcards' && pending.csvText) {
          window.sessionStorage.removeItem('quizzard_pending_csv');
          var loadedOk = loadCsvText(
            pending.fileName || 'flashcards.csv',
            pending.csvText,
            pending.savedCsvId || null
          );
          if (loadedOk && pending.autoStart) {
            startSession(fcState().parsedCards, false);
          }
        }
      }
    } catch (err) {
      // Ignore storage errors
    }
  }

  app.Flashcards = {
    init: init,
    refreshLanguage: refreshLanguage,
    loadCsvText: loadCsvText
  };
})(window.QuizApp);
