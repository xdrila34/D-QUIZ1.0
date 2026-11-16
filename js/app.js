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
        app.UI.showUploadErrors(['The selected CSV file is empty.']);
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
      app.UI.showUploadErrors(['Failed to read the selected file. Please check file permissions and try again.']);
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
        title: 'Leave Current Quiz?',
        message: 'A quiz is currently in progress. Returning Home will discard your answers and stop the timer.',
        confirmLabel: 'Leave Quiz',
        cancelLabel: 'Continue Quiz',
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
  }

  function wireNavEvents() {
    var brandLink = app.UI.byId('nav-brand');
    var homeBtn = app.UI.byId('nav-home-btn');
    var flashcardsLink = app.UI.byId('nav-flashcards-link');
    var promptBtn = app.UI.byId('nav-prompt-btn');

    if (brandLink) {
      brandLink.addEventListener('click', function (event) {
        event.preventDefault();
        navigateHome();
      });
    }

    if (homeBtn) {
      homeBtn.addEventListener('click', navigateHome);
    }

    if (flashcardsLink) {
      flashcardsLink.addEventListener('click', function (event) {
        if (app.state.isQuizActive && app.state.currentScreen === 'quiz') {
          event.preventDefault();
          app.Modal.openConfirm({
            title: 'Leave Current Quiz?',
            message: 'A quiz is currently in progress. Switching to Flashcards will discard your answers and stop the timer.',
            confirmLabel: 'Go to Flashcards',
            cancelLabel: 'Continue Quiz',
            onConfirm: function () {
              app.Timer.reset();
              app.state.isQuizActive = false;
              window.location.href = flashcardsLink.getAttribute('href') || 'flashcards.html';
            }
          });
        }
      });
    }

    if (promptBtn) {
      promptBtn.addEventListener('click', function () {
        app.Modal.openPromptModal();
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

  function initApp() {
    app.Modal.init();
    var isFlashcards = document.body && document.body.getAttribute('data-page') === 'flashcards';
    if (isFlashcards && app.Flashcards) {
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
