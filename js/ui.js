/**
 * js/ui.js
 * Responsibility: DOM helper utilities, screen switching with smooth CSS
 * transitions, and safe rendering of upload status/errors using textContent only.
 * Dependencies: js/state.js
 */
(function (app) {
  'use strict';

  function byId(id) {
    return document.getElementById(id);
  }

  /**
   * Switches the active visible screen across either index.html or flashcards.html.
   *
   * @param {'upload'|'quiz'|'results'|'fc-upload'|'fc-study'|'fc-summary'} screenName
   */
  function showScreen(screenName) {
    var screenMap = {
      upload: byId('screen-upload'),
      quiz: byId('screen-quiz'),
      results: byId('screen-results'),
      'fc-upload': byId('screen-fc-upload'),
      'fc-study': byId('screen-fc-study'),
      'fc-summary': byId('screen-fc-summary')
    };

    Object.keys(screenMap).forEach(function (key) {
      var el = screenMap[key];
      if (!el) {
        return;
      }
      if (key === screenName) {
        el.hidden = false;
        // Force reflow so the CSS transition replays cleanly
        void el.offsetWidth;
        el.classList.add('is-active');
      } else {
        el.classList.remove('is-active');
        el.hidden = true;
      }
    });

    if (screenName.indexOf('fc-') === 0) {
      app.state.flashcards.currentScreen = screenName;
    } else {
      app.state.currentScreen = screenName;
    }

    var homeNavBtn = byId('nav-home-btn');
    if (homeNavBtn) {
      if (screenName === 'upload') {
        homeNavBtn.classList.add('is-active');
      } else {
        homeNavBtn.classList.remove('is-active');
      }
    }

    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  /**
   * Formats byte counts into readable B, KB, or MB strings.
   *
   * @param {number} bytes
   * @returns {string}
   */
  function formatFileSize(bytes) {
    if (typeof bytes !== 'number' || bytes < 0) {
      return '0 B';
    }
    if (bytes < 1024) {
      return bytes + ' B';
    }
    if (bytes < 1024 * 1024) {
      return (bytes / 1024).toFixed(1) + ' KB';
    }
    return (bytes / (1024 * 1024)).toFixed(2) + ' MB';
  }

  /**
   * Displays the selected file's name and size.
   *
   * @param {{ name: string, size: number }} fileInfo
   */
  function showFileMeta(fileInfo) {
    var bar = byId('file-info-bar');
    var nameEl = byId('selected-file-name');
    var sizeEl = byId('selected-file-size');

    if (nameEl) {
      nameEl.textContent = fileInfo.name;
    }
    if (sizeEl) {
      sizeEl.textContent = formatFileSize(fileInfo.size);
    }
    if (bar) {
      bar.classList.remove('is-hidden');
    }
  }

  var lastUploadFeedback = null;

  function tr(key, vars, fallback) {
    if (app.I18n) {
      return app.I18n.t(key, vars);
    }
    return fallback || key;
  }

  /**
   * Shows green validation success message and reveals the Start Quiz button.
   *
   * @param {number} questionCount
   */
  function showUploadSuccess(questionCount) {
    lastUploadFeedback = { type: 'quiz-success', count: questionCount };
    var errorBox = byId('upload-errors');
    var successBox = byId('upload-success');
    var successText = byId('upload-success-text');
    var startWrap = byId('start-quiz-wrap');

    if (errorBox) {
      errorBox.classList.add('is-hidden');
    }
    if (successText) {
      var unitKey = questionCount === 1 ? 'unit_question_one' : 'unit_question_many';
      var unit = tr(unitKey, null, questionCount === 1 ? 'question' : 'questions');
      successText.textContent = tr(
        'upload_success_quiz',
        { count: questionCount, unit: unit },
        'File loaded successfully \u2013 ' + questionCount + ' ' + unit + ' detected'
      );
    }
    if (successBox) {
      successBox.classList.remove('is-hidden');
    }
    if (startWrap) {
      startWrap.classList.remove('is-hidden');
    }
  }

  /**
   * Shows green validation success message for Flashcards mode.
   *
   * @param {number} cardCount
   * @param {'flashcard'|'quiz'} sourceFormat
   */
  function showFlashcardUploadSuccess(cardCount, sourceFormat) {
    lastUploadFeedback = { type: 'fc-success', count: cardCount, sourceFormat: sourceFormat };
    var errorBox = byId('upload-errors');
    var successBox = byId('upload-success');
    var successText = byId('upload-success-text');
    var startWrap = byId('start-quiz-wrap');

    if (errorBox) {
      errorBox.classList.add('is-hidden');
    }
    if (successText) {
      var unitKey = cardCount === 1 ? 'upload_fc_unit_one' : 'upload_fc_unit_many';
      var unit = tr(unitKey, null, cardCount === 1 ? 'flashcard' : 'flashcards');
      var formatNote =
        sourceFormat === 'quiz'
          ? tr('upload_fc_from_quiz', null, 'converted from Quiz CSV')
          : tr('upload_fc_from_fc', null, 'Flashcard CSV');
      successText.textContent = tr(
        'upload_success_fc',
        { count: cardCount, unit: unit, format: formatNote },
        'File loaded successfully \u2013 ' + cardCount + ' ' + unit + ' detected (' + formatNote + ')'
      );
    }
    if (successBox) {
      successBox.classList.remove('is-hidden');
    }
    if (startWrap) {
      startWrap.classList.remove('is-hidden');
    }
  }

  /**
   * Displays validation errors cleanly using textContent (XSS-safe)
   * and keeps the Start button hidden.
   *
   * @param {string[]} errors
   */
  function showUploadErrors(errors) {
    lastUploadFeedback = { type: 'error', errors: errors };
    var successBox = byId('upload-success');
    var startWrap = byId('start-quiz-wrap');
    var errorBox = byId('upload-errors');
    var summaryEl = byId('upload-error-summary');
    var listEl = byId('upload-error-list');

    if (successBox) {
      successBox.classList.add('is-hidden');
    }
    if (startWrap) {
      startWrap.classList.add('is-hidden');
    }
    if (summaryEl) {
      var count = errors.length;
      summaryEl.textContent =
        count === 1
          ? tr('upload_error_one', null, 'Could not load CSV file (1 issue found)')
          : tr('upload_error_many', { count: count }, 'Could not load CSV file (' + count + ' issues found)');
    }
    if (listEl) {
      listEl.textContent = '';
      for (var i = 0; i < errors.length; i++) {
        var li = document.createElement('li');
        li.textContent = errors[i];
        listEl.appendChild(li);
      }
    }
    if (errorBox) {
      errorBox.classList.remove('is-hidden');
    }
  }

  /**
   * Clears upload UI feedback and resets the file input element.
   */
  function resetUploadView() {
    lastUploadFeedback = null;
    var fileInput = byId('csv-file-input');
    var fileBar = byId('file-info-bar');
    var successBox = byId('upload-success');
    var errorBox = byId('upload-errors');
    var errorList = byId('upload-error-list');
    var startWrap = byId('start-quiz-wrap');

    if (fileInput) {
      fileInput.value = '';
    }
    if (fileBar) {
      fileBar.classList.add('is-hidden');
    }
    if (successBox) {
      successBox.classList.add('is-hidden');
    }
    if (errorBox) {
      errorBox.classList.add('is-hidden');
    }
    if (errorList) {
      errorList.textContent = '';
    }
    if (startWrap) {
      startWrap.classList.add('is-hidden');
    }
  }

  function refreshLanguage() {
    if (!lastUploadFeedback) {
      return;
    }
    if (lastUploadFeedback.type === 'quiz-success') {
      showUploadSuccess(lastUploadFeedback.count);
    } else if (lastUploadFeedback.type === 'fc-success') {
      showFlashcardUploadSuccess(lastUploadFeedback.count, lastUploadFeedback.sourceFormat);
    } else if (lastUploadFeedback.type === 'error') {
      showUploadErrors(lastUploadFeedback.errors);
    }
  }

  app.UI = {
    byId: byId,
    showScreen: showScreen,
    formatFileSize: formatFileSize,
    showFileMeta: showFileMeta,
    showUploadSuccess: showUploadSuccess,
    showFlashcardUploadSuccess: showFlashcardUploadSuccess,
    showUploadErrors: showUploadErrors,
    resetUploadView: resetUploadView,
    refreshLanguage: refreshLanguage
  };
})(window.QuizApp);
