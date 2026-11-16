/**
 * js/app.js
 * Responsibility: Application entry point. Wires all DOM event listeners
 * (navbar actions, file upload, drag & drop, quiz navigation, keyboard
 * controls, and result actions) and initializes the app on DOMContentLoaded.
 * Dependencies: state.js, csv-parser.js, validation.js, prompt-data.js,
 * timer.js, ui.js, quiz.js, results.js, modal.js
 */
(function (app) {
  'use strict';

  function tr(key, fallback) {
    return app.I18n ? app.I18n.t(key) : fallback;
  }

  function handleSelectedFile(file) {
    if (!file) {
      return;
    }

    app.state.selectedFile = {
      name: file.name,
      size: file.size
    };
    app.state.parsedQuestions = [];
    app.UI.showFileMeta(app.state.selectedFile);

    var metaError = app.Validation.validateFileMeta(file);
    if (metaError) {
      app.UI.showUploadErrors([metaError]);
      return;
    }

    var reader = new FileReader();

    reader.onload = function (event) {
      var rawText = event.target ? event.target.result : '';
      if (typeof rawText !== 'string' || rawText.trim() === '') {
        app.UI.showUploadErrors([tr('upload_empty_file', 'The selected CSV file is empty.')]);
        return;
      }

      var parseResult = app.CSVParser.parse(rawText);
      if (parseResult.error) {
        app.UI.showUploadErrors([parseResult.error]);
        return;
      }

      var validationResult = app.Validation.validateParsedRows(parseResult.rows);
      if (!validationResult.valid) {
        app.UI.showUploadErrors(validationResult.errors);
        return;
      }

      app.state.parsedQuestions = validationResult.questions;
      app.UI.showUploadSuccess(validationResult.questions.length);
    };

    reader.onerror = function () {
      app.UI.showUploadErrors([
        tr('upload_read_error', 'Failed to read the selected file. Please check file permissions and try again.')
      ]);
    };

    reader.readAsText(file, 'UTF-8');
  }

  function clearUploadedFile() {
    app.state.selectedFile = null;
    app.state.parsedQuestions = [];
    app.UI.resetUploadView();
  }

  function navigateHome() {
    if (app.state.isQuizActive && app.state.currentScreen === 'quiz') {
      app.Modal.openConfirm({
        title: tr('confirm_leave_quiz_title', 'Leave Current Quiz?'),
        message: tr(
          'confirm_leave_quiz_home',
          'A quiz is currently in progress. Returning Home will discard your answers and stop the timer.'
        ),
        confirmLabel: tr('confirm_leave_btn', 'Leave Quiz'),
        cancelLabel: tr('confirm_continue_btn', 'Continue Quiz'),
        onConfirm: function () {
          app.Timer.reset();
          app.state.isQuizActive = false;
          app.state.quizQuestions = [];
          app.state.answers = [];
          app.state.currentIndex = 0;
          app.UI.showScreen('upload');
        }
      });
      return;
    }

    app.Timer.reset();
    app.state.isQuizActive = false;
    app.UI.showScreen('upload');
  }

  function wireUploadEvents() {
    var dropZone = app.UI.byId('drop-zone');
    var fileInput = app.UI.byId('csv-file-input');
    var browseBtn = app.UI.byId('browse-file-btn');
    var removeBtn = app.UI.byId('remove-file-btn');
    var startQuizBtn = app.UI.byId('start-quiz-btn');
    var openPromptBtn = app.UI.byId('upload-open-prompt-btn');
    var downloadSampleBtn = app.UI.byId('upload-download-sample-btn');
    var tutorialPromptBtn = app.UI.byId('tutorial-open-prompt-btn');
    var tutorialSampleBtn = app.UI.byId('tutorial-download-sample-btn');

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

    if (startQuizBtn) {
      startQuizBtn.addEventListener('click', function () {
        app.Quiz.startQuiz();
      });
    }

    if (openPromptBtn) {
      openPromptBtn.addEventListener('click', function () {
        app.Modal.openPromptModal();
      });
    }

    if (downloadSampleBtn) {
      downloadSampleBtn.addEventListener('click', function () {
        app.Modal.downloadSampleCsv();
      });
    }

    if (tutorialPromptBtn) {
      tutorialPromptBtn.addEventListener('click', function () {
        app.Modal.openPromptModal();
      });
    }

    if (tutorialSampleBtn) {
      tutorialSampleBtn.addEventListener('click', function () {
        app.Modal.downloadSampleCsv();
      });
    }
  }

  function scrollToTutorial() {
    var tutorialEl = app.UI.byId('tutorial');
    if (tutorialEl && typeof tutorialEl.scrollIntoView === 'function') {
      tutorialEl.scrollIntoView({ behavior: 'smooth' });
    }
  }

  function wireNavEvents() {
    var brandLink = app.UI.byId('nav-brand-home');
    var frontLink = app.UI.byId('nav-front-link');
    var tutorialLink = app.UI.byId('nav-tutorial-link');
    var homeBtn = app.UI.byId('nav-home-btn');
    var flashcardsLink = app.UI.byId('nav-flashcards-link');
    var promptBtn = app.UI.byId('nav-prompt-btn');

    function confirmLeaveQuizNavigation(targetHref) {
      return function (event) {
        if (app.state.isQuizActive && app.state.currentScreen === 'quiz') {
          event.preventDefault();
          app.Modal.openConfirm({
            title: tr('confirm_leave_quiz_title', 'Leave Current Quiz?'),
            message: tr(
              'confirm_leave_quiz_page',
              'A quiz is currently in progress. Leaving this page will discard your answers and stop the timer.'
            ),
            confirmLabel: tr('confirm_leave_btn', 'Leave Quiz'),
            cancelLabel: tr('confirm_continue_btn', 'Continue Quiz'),
            onConfirm: function () {
              app.Timer.reset();
              app.state.isQuizActive = false;
              window.location.href = targetHref;
            }
          });
        }
      };
    }

    if (brandLink) {
      brandLink.addEventListener(
        'click',
        confirmLeaveQuizNavigation(brandLink.getAttribute('href') || 'index.html')
      );
    }

    if (frontLink) {
      frontLink.addEventListener(
        'click',
        confirmLeaveQuizNavigation(frontLink.getAttribute('href') || 'index.html')
      );
    }

    if (tutorialLink) {
      tutorialLink.addEventListener('click', function (event) {
        event.preventDefault();
        if (app.state.isQuizActive && app.state.currentScreen === 'quiz') {
          app.Modal.openConfirm({
            title: tr('confirm_leave_quiz_title', 'Leave Current Quiz?'),
            message: tr(
              'confirm_leave_quiz_tut',
              'A quiz is currently in progress. Viewing the tutorial will discard your answers and stop the timer.'
            ),
            confirmLabel: tr('confirm_leave_btn', 'Leave Quiz'),
            cancelLabel: tr('confirm_continue_btn', 'Continue Quiz'),
            onConfirm: function () {
              app.Timer.reset();
              app.state.isQuizActive = false;
              app.state.quizQuestions = [];
              app.state.answers = [];
              app.state.currentIndex = 0;
              app.UI.showScreen('upload');
              scrollToTutorial();
            }
          });
          return;
        }
        app.Timer.reset();
        app.state.isQuizActive = false;
        app.UI.showScreen('upload');
        scrollToTutorial();
      });
    }

    if (homeBtn) {
      homeBtn.addEventListener('click', navigateHome);
    }

    if (flashcardsLink) {
      flashcardsLink.addEventListener(
        'click',
        confirmLeaveQuizNavigation(flashcardsLink.getAttribute('href') || 'flashcards.html')
      );
    }

    if (promptBtn) {
      promptBtn.addEventListener('click', function () {
        app.Modal.openPromptModal();
      });
    }
  }

  function wireHomeEvents() {
    var navPromptBtn = app.UI.byId('nav-prompt-btn');
    var openPromptBtn = app.UI.byId('home-open-prompt-btn');
    var downloadQuizBtn = app.UI.byId('home-download-quiz-sample-btn');
    var downloadFcBtn = app.UI.byId('home-download-fc-sample-btn');

    if (navPromptBtn) {
      navPromptBtn.addEventListener('click', function () {
        app.Modal.openPromptModal();
      });
    }

    if (openPromptBtn) {
      openPromptBtn.addEventListener('click', function () {
        app.Modal.openPromptModal();
      });
    }

    function downloadTextFile(filename, content) {
      var blob = new Blob([content], { type: 'text/csv;charset=utf-8;' });
      var url = URL.createObjectURL(blob);
      var link = document.createElement('a');
      link.href = url;
      link.setAttribute('download', filename);
      link.style.display = 'none';
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      window.setTimeout(function () {
        URL.revokeObjectURL(url);
      }, 1000);
    }

    if (downloadQuizBtn) {
      downloadQuizBtn.addEventListener('click', function () {
        downloadTextFile('sample-quiz.csv', app.PromptData.SAMPLE_CSV);
      });
    }

    if (downloadFcBtn) {
      downloadFcBtn.addEventListener('click', function () {
        downloadTextFile('sample-flashcards.csv', app.PromptData.SAMPLE_FLASHCARDS_CSV);
      });
    }
  }

  function wireQuizEvents() {
    var prevBtn = app.UI.byId('quiz-prev-btn');
    var nextBtn = app.UI.byId('quiz-next-btn');
    var finishBtn = app.UI.byId('quiz-finish-btn');

    if (prevBtn) {
      prevBtn.addEventListener('click', function () {
        app.Quiz.goPrevious();
      });
    }

    if (nextBtn) {
      nextBtn.addEventListener('click', function () {
        app.Quiz.goNext();
      });
    }

    if (finishBtn) {
      finishBtn.addEventListener('click', function () {
        app.Quiz.attemptFinish();
      });
    }

    document.addEventListener('keydown', function (event) {
      app.Quiz.handleKeydown(event);
    });
  }

  function wireResultEvents() {
    var retryBtn = app.UI.byId('retry-quiz-btn');
    var uploadNewBtn = app.UI.byId('upload-new-btn');
    var filterTabs = app.UI.byId('review-filter-tabs');

    if (retryBtn) {
      retryBtn.addEventListener('click', function () {
        app.Results.retryQuiz();
      });
    }

    if (uploadNewBtn) {
      uploadNewBtn.addEventListener('click', function () {
        app.Results.uploadNew();
      });
    }

    if (filterTabs) {
      filterTabs.addEventListener('click', function (event) {
        var btn = event.target.closest('.filter-tab');
        if (!btn) {
          return;
        }
        var filter = btn.getAttribute('data-filter');
        if (filter) {
          app.Results.setFilter(filter);
        }
      });
    }
  }

  function resolveAssetFallbacks() {
    var imgs = document.querySelectorAll('img[data-file-fallback]');
    for (var i = 0; i < imgs.length; i++) {
      (function (img) {
        img.addEventListener('error', function onAssetError() {
          var fallback = img.getAttribute('data-file-fallback');
          if (fallback && img.getAttribute('src') !== fallback) {
            img.setAttribute('src', fallback);
          }
          img.removeEventListener('error', onAssetError);
        });
        if (img.complete && img.naturalWidth === 0) {
          var fallbackNow = img.getAttribute('data-file-fallback');
          if (fallbackNow && img.getAttribute('src') !== fallbackNow) {
            img.setAttribute('src', fallbackNow);
          }
        }
      })(imgs[i]);
    }
  }

  function initContentProtection() {
    var imgs = document.querySelectorAll('img');
    for (var i = 0; i < imgs.length; i++) {
      imgs[i].setAttribute('draggable', 'false');
    }

    document.addEventListener('dragstart', function (event) {
      var target = event.target;
      if (target && target.tagName !== 'INPUT' && target.tagName !== 'TEXTAREA') {
        event.preventDefault();
      }
    });

    document.addEventListener('contextmenu', function (event) {
      var target = event.target;
      if (!target || (target.tagName !== 'INPUT' && target.tagName !== 'TEXTAREA')) {
        event.preventDefault();
      }
    });
  }

  function initApp() {
    initContentProtection();
    resolveAssetFallbacks();
    if (app.I18n) {
      app.I18n.init();
      app.I18n.onChange(function () {
        if (app.UI && app.UI.refreshLanguage) {
          app.UI.refreshLanguage();
        }
        if (app.Quiz && app.Quiz.refreshLanguage) {
          app.Quiz.refreshLanguage();
        }
        if (app.Results && app.Results.refreshLanguage) {
          app.Results.refreshLanguage();
        }
        if (app.Flashcards && app.Flashcards.refreshLanguage) {
          app.Flashcards.refreshLanguage();
        }
      });
    }
    if (app.Theme) {
      app.Theme.init();
    }
    app.Modal.init();
    var page = document.body ? document.body.getAttribute('data-page') : 'quiz';
    if (page === 'home') {
      wireHomeEvents();
      return;
    }
    if (page === 'flashcards' && app.Flashcards) {
      app.Flashcards.init();
      return;
    }
    wireNavEvents();
    wireUploadEvents();
    wireQuizEvents();
    wireResultEvents();
    app.UI.showScreen('upload');
  }

  document.addEventListener('DOMContentLoaded', initApp);
})(window.QuizApp);
