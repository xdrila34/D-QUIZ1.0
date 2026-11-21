/**
 * js/quiz.js
 * Responsibility: Manages the interactive quiz session: Fisher-Yates question
 * shuffling (keeping A/B/C/D options in original order), question rendering,
 * answer selection, question navigator, keyboard shortcuts, and finish confirmation.
 * Dependencies: js/state.js, js/timer.js, js/ui.js, js/results.js, js/modal.js
 */
(function (app) {
  'use strict';

  /**
   * Returns a newly shuffled shallow copy of an array using Fisher-Yates.
   */
  function shuffleArray(items) {
    var copy = items.slice();
    for (var i = copy.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var temp = copy[i];
      copy[i] = copy[j];
      copy[j] = temp;
    }
    return copy;
  }

  /**
   * Initializes and starts a new quiz attempt from parsedQuestions.
   */
  function startQuiz() {
    var parsed = app.state.parsedQuestions;
    if (!parsed || parsed.length === 0) {
      return;
    }

    app.state.quizQuestions = shuffleArray(parsed);
    app.state.answers = new Array(app.state.quizQuestions.length);
    for (var i = 0; i < app.state.answers.length; i++) {
      app.state.answers[i] = null;
    }
    app.state.currentIndex = 0;
    app.state.isQuizActive = true;
    app.state.elapsedMs = 0;
    app.state.attemptToken =
      'tok_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 8);

    app.UI.showScreen('quiz');

    var initialFill = app.UI.byId('quiz-progress-fill');
    if (initialFill) {
      initialFill.classList.remove('is-advancing');
      initialFill.style.width = '0%';
      void initialFill.offsetWidth;
    }

    renderQuestion();

    var timerDisplay = app.UI.byId('quiz-timer-display');
    app.Timer.start(function (formatted) {
      if (timerDisplay) {
        timerDisplay.textContent = formatted;
      }
    });
  }

  function tr(key, vars, fallback) {
    return app.I18n ? app.I18n.t(key, vars) : fallback || key;
  }

  /**
   * Renders the current question card, progress bar, controls, and navigator.
   */
  function renderQuestion() {
    var questions = app.state.quizQuestions;
    var index = app.state.currentIndex;
    var total = questions.length;
    var currentQ = questions[index];

    if (!currentQ) {
      return;
    }

    var progressText = app.UI.byId('quiz-progress-text');
    var progressFill = app.UI.byId('quiz-progress-fill');
    var progressBar = app.UI.byId('quiz-progressbar');
    var questionTextEl = app.UI.byId('quiz-question-text');
    var optionsContainer = app.UI.byId('quiz-options');
    var prevBtn = app.UI.byId('quiz-prev-btn');
    var nextBtn = app.UI.byId('quiz-next-btn');
    var finishBtn = app.UI.byId('quiz-finish-btn');

    if (progressText) {
      progressText.textContent = tr(
        'quiz_progress_of',
        { current: index + 1, total: total },
        'Question ' + (index + 1) + ' of ' + total
      );
    }

    var exactPercent = ((index + 1) / total) * 100;
    var percent = Math.round(exactPercent);
    if (progressFill) {
      var prevPercent = parseFloat(progressFill.style.width) || 0;
      progressFill.style.width = exactPercent.toFixed(2) + '%';
      if (exactPercent > prevPercent) {
        progressFill.classList.remove('is-advancing');
        void progressFill.offsetWidth;
        progressFill.classList.add('is-advancing');
      }
    }
    if (progressBar) {
      progressBar.setAttribute('aria-valuenow', String(percent));
    }

    updateAnsweredCount();

    if (questionTextEl) {
      questionTextEl.textContent = currentQ.question;
    }

    if (optionsContainer) {
      optionsContainer.textContent = '';
      var selectedKey = app.state.answers[index];

      for (var i = 0; i < currentQ.options.length; i++) {
        (function (opt) {
          var isSelected = selectedKey === opt.key;
          var btn = document.createElement('button');
          btn.type = 'button';
          btn.className = isSelected ? 'option-btn is-selected' : 'option-btn';
          btn.setAttribute('role', 'radio');
          btn.setAttribute('aria-checked', isSelected ? 'true' : 'false');
          btn.setAttribute('data-option-key', opt.key);

          var letterSpan = document.createElement('span');
          letterSpan.className = 'option-letter';
          letterSpan.textContent = opt.key;

          var textSpan = document.createElement('span');
          textSpan.className = 'option-text';
          textSpan.textContent = opt.text;

          btn.appendChild(letterSpan);
          btn.appendChild(textSpan);

          btn.addEventListener('click', function () {
            selectOption(opt.key);
          });

          optionsContainer.appendChild(btn);
        })(currentQ.options[i]);
      }
    }

    var prevLabel = tr('quiz_prev', null, 'Previous');
    var nextLabel = tr('quiz_next', null, 'Next');
    if (prevBtn) {
      prevBtn.disabled = index === 0;
      prevBtn.setAttribute('aria-label', prevLabel);
      prevBtn.title = prevLabel;
    }

    var isLast = index === total - 1;
    var finishRow = app.UI.byId('quiz-finish-row');
    if (nextBtn) {
      nextBtn.disabled = isLast;
      nextBtn.classList.remove('is-hidden');
      nextBtn.setAttribute('aria-label', nextLabel);
      nextBtn.title = nextLabel;
    }
    if (finishRow) {
      finishRow.classList.toggle('is-hidden', !isLast);
    }
    if (finishBtn) {
      finishBtn.classList.toggle('is-hidden', !isLast);
    }

    renderNavigator();
  }

  /**
   * Selects an answer option for the current question without discarding focus.
   *
   * @param {string} optionKey - 'A' | 'B' | 'C' | 'D'
   */
  function selectOption(optionKey) {
    var questions = app.state.quizQuestions;
    var index = app.state.currentIndex;
    var currentQ = questions[index];
    if (!currentQ) {
      return;
    }

    var optionExists = false;
    for (var i = 0; i < currentQ.options.length; i++) {
      if (currentQ.options[i].key === optionKey) {
        optionExists = true;
        break;
      }
    }
    if (!optionExists) {
      return;
    }

    app.state.answers[index] = optionKey;

    var optionsContainer = app.UI.byId('quiz-options');
    if (optionsContainer) {
      var buttons = optionsContainer.querySelectorAll('.option-btn');
      for (var b = 0; b < buttons.length; b++) {
        var btn = buttons[b];
        var key = btn.getAttribute('data-option-key');
        var selected = key === optionKey;
        if (selected) {
          btn.classList.add('is-selected');
        } else {
          btn.classList.remove('is-selected');
        }
        btn.setAttribute('aria-checked', selected ? 'true' : 'false');
      }
    }

    updateAnsweredCount();
    renderNavigator();
  }

  function updateAnsweredCount() {
    var countEl = app.UI.byId('quiz-answered-count');
    if (!countEl) {
      return;
    }
    var answered = 0;
    for (var i = 0; i < app.state.answers.length; i++) {
      if (app.state.answers[i] !== null) {
        answered++;
      }
    }
    countEl.textContent = tr('quiz_answered_count', { count: answered }, answered + ' answered');
  }

  /**
   * Renders the numbered question navigator circles.
   */
  function renderNavigator() {
    var navContainer = app.UI.byId('quiz-navigator');
    if (!navContainer) {
      return;
    }

    navContainer.textContent = '';
    var total = app.state.quizQuestions.length;

    for (var i = 0; i < total; i++) {
      (function (qIndex) {
        var isAnswered = app.state.answers[qIndex] !== null;
        var isCurrent = qIndex === app.state.currentIndex;

        var circleBtn = document.createElement('button');
        circleBtn.type = 'button';
        circleBtn.className = 'nav-circle';
        if (isAnswered) {
          circleBtn.classList.add('is-answered');
        }
        if (isCurrent) {
          circleBtn.classList.add('is-current');
          circleBtn.setAttribute('aria-current', 'step');
        }
        circleBtn.textContent = String(qIndex + 1);
        circleBtn.setAttribute(
          'aria-label',
          'Question ' + (qIndex + 1) + (isAnswered ? ', answered' : ', unanswered')
        );

        circleBtn.addEventListener('click', function () {
          app.state.currentIndex = qIndex;
          renderQuestion();
        });

        navContainer.appendChild(circleBtn);
      })(i);
    }
  }

  function goPrevious() {
    if (app.state.currentIndex > 0) {
      app.state.currentIndex--;
      renderQuestion();
    }
  }

  function goNext() {
    if (app.state.currentIndex < app.state.quizQuestions.length - 1) {
      app.state.currentIndex++;
      renderQuestion();
    }
  }

  /**
   * Checks for unanswered questions before finishing the quiz.
   */
  function attemptFinish() {
    var unanswered = 0;
    for (var i = 0; i < app.state.answers.length; i++) {
      if (app.state.answers[i] === null) {
        unanswered++;
      }
    }

    if (unanswered > 0) {
      var unitKey = unanswered === 1 ? 'unit_question_one' : 'unit_question_many';
      var unit = tr(unitKey, null, unanswered === 1 ? 'question' : 'questions');
      app.Modal.openConfirm({
        title: tr('confirm_finish_title', null, 'Finish Quiz?'),
        message: tr(
          'confirm_finish_msg',
          { count: unanswered, unit: unit },
          'You have ' + unanswered + ' unanswered ' + unit + '. Finish anyway?'
        ),
        confirmLabel: tr('quiz_finish', null, 'Finish Quiz'),
        cancelLabel: tr('confirm_keep_answering', null, 'Keep Answering'),
        onConfirm: completeQuiz
      });
      return;
    }

    completeQuiz();
  }

  /**
   * Stops the stopwatch, marks the quiz complete, and transitions to Results.
   */
  function completeQuiz() {
    app.state.elapsedMs = app.Timer.stop();
    app.state.isQuizActive = false;
    app.Results.showResults();
  }

  /**
   * Handles keyboard shortcuts (1-4, A-D, ArrowLeft, ArrowRight) during quiz.
   *
   * @param {KeyboardEvent} event
   */
  function handleKeydown(event) {
    if (app.state.currentScreen !== 'quiz' || !app.state.isQuizActive) {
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

    var key = event.key;
    var keyMap = {
      '1': 'A',
      '2': 'B',
      '3': 'C',
      '4': 'D',
      a: 'A',
      A: 'A',
      b: 'B',
      B: 'B',
      c: 'C',
      C: 'C',
      d: 'D',
      D: 'D'
    };

    if (Object.prototype.hasOwnProperty.call(keyMap, key)) {
      event.preventDefault();
      selectOption(keyMap[key]);
      return;
    }

    if (key === 'ArrowLeft') {
      event.preventDefault();
      goPrevious();
    } else if (key === 'ArrowRight') {
      event.preventDefault();
      goNext();
    }
  }

  function refreshLanguage() {
    if (app.state.currentScreen === 'quiz' && app.state.isQuizActive) {
      renderQuestion();
    }
  }

  app.Quiz = {
    startQuiz: startQuiz,
    goPrevious: goPrevious,
    goNext: goNext,
    attemptFinish: attemptFinish,
    handleKeydown: handleKeydown,
    refreshLanguage: refreshLanguage
  };
})(window.QuizApp);
