/**
 * js/results.js
 * Responsibility: Computes quiz score, renders the circular SVG score ring,
 * displays timing and accuracy metrics, builds the filterable Answer Review
 * list (XSS-safe via textContent), and handles Retry / Upload New actions.
 * Dependencies: js/state.js, js/timer.js, js/ui.js, js/quiz.js
 */
(function (app) {
  'use strict';

  var RING_RADIUS = 52;
  var RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;
  var HIGH_SCORE_THRESHOLD = 80;
  var lastSavedAttemptToken = null;
  var savingAttemptToken = null;
  var lastResultsSummary = null;
  var confettiRafId = null;
  var confettiCanvasEl = null;

  /**
   * Computes quiz summary statistics and review items.
   */
  function computeResults() {
    var questions = app.state.quizQuestions;
    var answers = app.state.answers;
    var total = questions.length;
    var correct = 0;
    var incorrect = 0;
    var unanswered = 0;
    var items = [];

    for (var i = 0; i < total; i++) {
      var q = questions[i];
      var userAnswer = answers[i];
      var status = 'unanswered';

      if (userAnswer === null || userAnswer === undefined) {
        unanswered++;
        status = 'unanswered';
      } else if (userAnswer === q.correctAnswer) {
        correct++;
        status = 'correct';
      } else {
        incorrect++;
        status = 'incorrect';
      }

      items.push({
        quizNumber: i + 1,
        question: q,
        userAnswer: userAnswer,
        status: status
      });
    }

    var percentage = total > 0 ? Math.round((correct / total) * 100) : 0;
    var avgMs = total > 0 ? app.state.elapsedMs / total : 0;

    return {
      total: total,
      correct: correct,
      incorrect: incorrect,
      unanswered: unanswered,
      percentage: percentage,
      elapsedMs: app.state.elapsedMs,
      avgMs: avgMs,
      items: items
    };
  }

  function tr(key, vars, fallback) {
    return app.I18n ? app.I18n.t(key, vars) : fallback || key;
  }

  function getFeedbackMessage(percentage) {
    if (percentage >= 90) {
      return tr('fb_90', null, 'Excellent! You demonstrated outstanding mastery of this quiz.');
    }
    if (percentage >= 70) {
      return tr('fb_70', null, 'Good job! You have a solid grasp of the material.');
    }
    if (percentage >= 50) {
      return tr('fb_50', null, 'Keep practicing! Review the missed questions below to improve.');
    }
    return tr('fb_0', null, "Don't give up, try again! Review the explanations and give it another shot.");
  }

  function stopCelebrationConfetti() {
    if (confettiRafId !== null) {
      window.cancelAnimationFrame(confettiRafId);
      confettiRafId = null;
    }
    if (confettiCanvasEl && confettiCanvasEl.parentNode) {
      confettiCanvasEl.parentNode.removeChild(confettiCanvasEl);
    }
    confettiCanvasEl = null;
  }

  function prefersReducedMotion() {
    return Boolean(
      window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches
    );
  }

  /**
   * Launches a subtle, brand-matched confetti burst on high quiz scores.
   * Automatically cleans up its canvas overlay once all particles settle.
   */
  function launchCelebrationConfetti(percentage) {
    stopCelebrationConfetti();
    if (prefersReducedMotion()) {
      return;
    }

    var canvas = document.createElement('canvas');
    canvas.className = 'results-confetti-canvas';
    canvas.setAttribute('aria-hidden', 'true');
    document.body.appendChild(canvas);
    confettiCanvasEl = canvas;

    var ctx = canvas.getContext('2d');
    if (!ctx) {
      stopCelebrationConfetti();
      return;
    }

    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    var width = window.innerWidth || 800;
    var height = window.innerHeight || 600;
    canvas.width = Math.floor(width * dpr);
    canvas.height = Math.floor(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    var isDark = document.documentElement.getAttribute('data-theme') === 'dark';
    var palette = isDark
      ? ['#b88cc7', '#f59e0b', '#34d399', '#fbbf24', '#d8b4fe', '#f2f0f5']
      : ['#724d7e', '#b45309', '#059669', '#f59e0b', '#9b6dad', '#10b981'];

    // Anchor burst near the score ring if visible, otherwise upper center
    var originX = width * 0.5;
    var originY = Math.min(height * 0.34, 280);
    var ringWrap = document.querySelector('#screen-results .score-ring-wrap');
    if (ringWrap) {
      var rect = ringWrap.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        originX = rect.left + rect.width * 0.5;
        originY = rect.top + rect.height * 0.45;
      }
    }

    var count = percentage >= 90 ? 74 : 52;
    var particles = [];

    for (var i = 0; i < count; i++) {
      // Spread particles in an upward celebratory fan from around the score ring & upper edges
      var fromSide = i % 3 === 0;
      var sideDir = i % 2 === 0 ? -1 : 1;
      var px = fromSide
        ? Math.max(24, Math.min(width - 24, originX + sideDir * (60 + Math.random() * 140)))
        : originX + (Math.random() - 0.5) * 90;
      var py = originY + (Math.random() - 0.5) * 40;

      var angle = -Math.PI / 2 + (Math.random() - 0.5) * 1.45;
      var speed = 4.2 + Math.random() * 5.8;
      var isDot = i % 5 === 0;

      particles.push({
        x: px,
        y: py,
        vx: Math.cos(angle) * speed + (fromSide ? sideDir * 0.6 : 0),
        vy: Math.sin(angle) * speed - 1.2,
        w: isDot ? 5 + Math.random() * 2.5 : 6 + Math.random() * 5,
        h: isDot ? 5 + Math.random() * 2.5 : 3.5 + Math.random() * 3,
        isDot: isDot,
        color: palette[i % palette.length],
        rotation: Math.random() * Math.PI * 2,
        rotSpeed: (Math.random() - 0.5) * 0.16,
        tiltPhase: Math.random() * Math.PI * 2,
        tiltSpeed: 0.08 + Math.random() * 0.08,
        drag: 0.986 + Math.random() * 0.006,
        gravity: 0.14 + Math.random() * 0.07,
        alpha: 1,
        life: 0,
        maxLife: 115 + Math.floor(Math.random() * 55)
      });
    }

    var lastTime = performance.now();

    function step(now) {
      if (confettiCanvasEl !== canvas) {
        return;
      }
      var dt = Math.min((now - lastTime) / 16.667, 2.2);
      lastTime = now;

      ctx.clearRect(0, 0, width, height);
      var alive = 0;

      for (var j = 0; j < particles.length; j++) {
        var p = particles[j];
        p.life += dt;
        if (p.life >= p.maxLife || p.y > height + 24) {
          continue;
        }
        alive++;

        var dragFactor = Math.pow(p.drag, dt);
        p.vx *= dragFactor;
        p.vy = p.vy * dragFactor + p.gravity * dt;
        p.x += p.vx * dt + Math.sin(p.tiltPhase) * 0.45 * dt;
        p.y += p.vy * dt;
        p.rotation += p.rotSpeed * dt;
        p.tiltPhase += p.tiltSpeed * dt;

        var fadeStart = p.maxLife * 0.65;
        if (p.life > fadeStart) {
          p.alpha = Math.max(0, 1 - (p.life - fadeStart) / (p.maxLife - fadeStart));
        }

        ctx.save();
        ctx.globalAlpha = p.alpha;
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rotation);
        ctx.fillStyle = p.color;

        if (p.isDot) {
          ctx.beginPath();
          ctx.arc(0, 0, p.w * 0.5, 0, Math.PI * 2);
          ctx.fill();
        } else {
          var flutter = Math.max(0.22, Math.abs(Math.cos(p.tiltPhase)));
          ctx.fillRect(-p.w * 0.5, (-p.h * flutter) * 0.5, p.w, p.h * flutter);
        }
        ctx.restore();
      }

      if (alive > 0) {
        confettiRafId = window.requestAnimationFrame(step);
      } else {
        stopCelebrationConfetti();
      }
    }

    confettiRafId = window.requestAnimationFrame(step);
  }

  /**
   * Populates the Result Screen and switches to it.
   */
  function showResults() {
    var summary = computeResults();

    var headingEl = app.UI.byId('results-heading');
    var feedbackEl = app.UI.byId('results-feedback');
    var percentageEl = app.UI.byId('results-percentage');
    var ringEl = app.UI.byId('score-ring-progress');

    var statCorrectEl = app.UI.byId('stat-correct');
    var statIncorrectEl = app.UI.byId('stat-incorrect');
    var statUnansweredEl = app.UI.byId('stat-unanswered');
    var statTotalTimeEl = app.UI.byId('stat-total-time');
    var statAvgTimeEl = app.UI.byId('stat-avg-time');

    if (headingEl) {
      headingEl.textContent = tr(
        'quiz_results_score',
        { correct: summary.correct, total: summary.total },
        'You scored ' + summary.correct + ' / ' + summary.total
      );
    }
    if (feedbackEl) {
      feedbackEl.textContent = getFeedbackMessage(summary.percentage);
    }
    if (percentageEl) {
      percentageEl.textContent = summary.percentage + '%';
    }
    if (ringEl) {
      ringEl.classList.remove('tier-high', 'tier-mid', 'tier-low');
      if (summary.percentage >= 70) {
        ringEl.classList.add('tier-high');
      } else if (summary.percentage >= 50) {
        ringEl.classList.add('tier-mid');
      } else {
        ringEl.classList.add('tier-low');
      }

      ringEl.style.strokeDasharray = RING_CIRCUMFERENCE.toFixed(2);
      ringEl.style.strokeDashoffset = RING_CIRCUMFERENCE.toFixed(2);

      // Trigger animated ring fill after screen becomes visible
      var targetOffset = RING_CIRCUMFERENCE * (1 - summary.percentage / 100);
      window.requestAnimationFrame(function () {
        window.requestAnimationFrame(function () {
          ringEl.style.strokeDashoffset = targetOffset.toFixed(2);
        });
      });
    }

    if (statCorrectEl) {
      statCorrectEl.textContent = String(summary.correct);
    }
    if (statIncorrectEl) {
      statIncorrectEl.textContent = String(summary.incorrect);
    }
    if (statUnansweredEl) {
      statUnansweredEl.textContent = String(summary.unanswered);
    }
    if (statTotalTimeEl) {
      statTotalTimeEl.textContent = app.Timer.formatDuration(summary.elapsedMs);
    }
    if (statAvgTimeEl) {
      statAvgTimeEl.textContent = app.Timer.formatAverage(summary.avgMs);
    }

    updateTabCounts(summary);
    setFilter('all', summary.items);

    lastResultsSummary = summary;
    app.UI.showScreen('results');

    var summaryCard = document.querySelector('#screen-results .results-summary-card');
    if (summaryCard) {
      summaryCard.classList.remove('is-high-score');
      if (summary.percentage >= HIGH_SCORE_THRESHOLD) {
        void summaryCard.offsetWidth;
        summaryCard.classList.add('is-high-score');
      }
    }

    if (summary.percentage >= HIGH_SCORE_THRESHOLD) {
      window.requestAnimationFrame(function () {
        launchCelebrationConfetti(summary.percentage);
      });
    } else {
      stopCelebrationConfetti();
    }

    syncResultCloudStatus(summary);
  }

  function renderResultCloudBar(stateType, errorMessage) {
    var bar = app.UI.byId('results-cloud-status');
    if (!bar) {
      return;
    }
    bar.textContent = '';
    bar.hidden = false;
    bar.classList.remove('is-hidden', 'is-success', 'is-error');

    if (stateType === 'saving') {
      var savingSpan = document.createElement('span');
      savingSpan.className = 'cloud-sync-text';
      savingSpan.textContent = tr('cloud_saving_score', null, 'Saving score to your account...');
      bar.appendChild(savingSpan);
      return;
    }

    if (stateType === 'saved') {
      bar.classList.add('is-success');
      var savedSpan = document.createElement('span');
      savedSpan.className = 'cloud-sync-text';
      savedSpan.textContent = tr('cloud_score_saved', null, 'Score & CSV saved to your account.');
      var viewLink = document.createElement('a');
      viewLink.href = 'account.html';
      viewLink.className = 'inline-link';
      viewLink.textContent = tr('cloud_view_scores', null, 'View Score History');
      bar.appendChild(savedSpan);
      bar.appendChild(viewLink);
      return;
    }

    if (stateType === 'error') {
      bar.classList.add('is-error');
      var errSpan = document.createElement('span');
      errSpan.className = 'cloud-sync-text';
      errSpan.textContent = errorMessage || tr('cloud_save_failed', null, 'Could not save score to account.');
      bar.appendChild(errSpan);
      return;
    }

    // Signed-out prompt
    var promptSpan = document.createElement('span');
    promptSpan.className = 'cloud-sync-text';
    promptSpan.textContent = tr(
      'cloud_signin_score_prompt',
      null,
      'Sign in to save this score & CSV to your account.'
    );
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

  function syncResultCloudStatus(summary) {
    if (!app.Cloud || typeof app.Cloud.getSnapshot !== 'function' || !summary) {
      return;
    }
    var snap = app.Cloud.getSnapshot();
    if (!snap.authReady) {
      return;
    }
    if (!snap.isSignedIn) {
      renderResultCloudBar('signed-out');
      return;
    }

    var token = app.state.attemptToken || 'default';
    if (lastSavedAttemptToken === token) {
      renderResultCloudBar('saved');
      return;
    }
    if (savingAttemptToken === token) {
      renderResultCloudBar('saving');
      return;
    }

    savingAttemptToken = token;
    renderResultCloudBar('saving');

    var fileName = (app.state.selectedFile && app.state.selectedFile.name) || 'quiz.csv';
    app.Cloud.recordQuizAttempt({
      savedCsvId: app.state.activeSavedCsvId || null,
      fileName: fileName,
      csvContent: app.state.rawCsvText || null,
      itemCount: app.state.parsedQuestions ? app.state.parsedQuestions.length : summary.total,
      totalQuestions: summary.total,
      correctCount: summary.correct,
      incorrectCount: summary.incorrect,
      unansweredCount: summary.unanswered,
      percentage: summary.percentage,
      elapsedMs: summary.elapsedMs,
      avgMs: summary.avgMs
    })
      .then(function (res) {
        savingAttemptToken = null;
        lastSavedAttemptToken = token;
        if (res && res.savedCsvId) {
          app.state.activeSavedCsvId = res.savedCsvId;
        }
        if (app.state.currentScreen === 'results') {
          renderResultCloudBar('saved');
        }
      })
      .catch(function (err) {
        savingAttemptToken = null;
        if (app.state.currentScreen === 'results') {
          renderResultCloudBar('error', err && err.message ? err.message : null);
        }
      });
  }

  window.addEventListener('quizzard:cloud-updated', function () {
    if (app.state.currentScreen === 'results' && lastResultsSummary) {
      syncResultCloudStatus(lastResultsSummary);
    }
  });

  function updateTabCounts(summary) {
    var allEl = app.UI.byId('tab-count-all');
    var correctEl = app.UI.byId('tab-count-correct');
    var incorrectEl = app.UI.byId('tab-count-incorrect');
    var unansweredEl = app.UI.byId('tab-count-unanswered');

    if (allEl) allEl.textContent = String(summary.total);
    if (correctEl) correctEl.textContent = String(summary.correct);
    if (incorrectEl) incorrectEl.textContent = String(summary.incorrect);
    if (unansweredEl) unansweredEl.textContent = String(summary.unanswered);
  }

  /**
   * Updates active review filter tab and re-renders the review list.
   *
   * @param {'all'|'correct'|'incorrect'|'unanswered'} filter
   * @param {Array} [precomputedItems]
   */
  function setFilter(filter, precomputedItems) {
    app.state.activeFilter = filter;

    var tabsContainer = app.UI.byId('review-filter-tabs');
    if (tabsContainer) {
      var tabs = tabsContainer.querySelectorAll('.filter-tab');
      for (var i = 0; i < tabs.length; i++) {
        var tab = tabs[i];
        var isMatch = tab.getAttribute('data-filter') === filter;
        if (isMatch) {
          tab.classList.add('is-active');
          tab.setAttribute('aria-selected', 'true');
        } else {
          tab.classList.remove('is-active');
          tab.setAttribute('aria-selected', 'false');
        }
      }
    }

    var items = precomputedItems || computeResults().items;
    renderReviewList(items, filter);
  }

  function findOptionText(questionObj, key) {
    if (!key) {
      return '';
    }
    for (var i = 0; i < questionObj.options.length; i++) {
      if (questionObj.options[i].key === key) {
        return questionObj.options[i].text;
      }
    }
    return '';
  }

  function createStatusIcon(status) {
    var ns = 'http://www.w3.org/2000/svg';
    var svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('width', '16');
    svg.setAttribute('height', '16');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('aria-hidden', 'true');

    var path = document.createElementNS(ns, 'path');
    path.setAttribute('stroke', 'currentColor');
    path.setAttribute('stroke-width', '2.2');
    path.setAttribute('stroke-linecap', 'round');
    path.setAttribute('stroke-linejoin', 'round');

    if (status === 'correct') {
      path.setAttribute('d', 'M5 13L9 17L19 7');
    } else if (status === 'incorrect') {
      path.setAttribute('d', 'M6 6L18 18M18 6L6 18');
    } else {
      path.setAttribute('d', 'M5 12H19');
    }

    svg.appendChild(path);
    return svg;
  }

  /**
   * Renders the filtered review cards safely using DOM creation and textContent.
   */
  function renderReviewList(items, filter) {
    var listEl = app.UI.byId('review-list');
    if (!listEl) {
      return;
    }

    listEl.textContent = '';

    var filtered = items.filter(function (item) {
      return filter === 'all' || item.status === filter;
    });

    if (filtered.length === 0) {
      var emptyDiv = document.createElement('div');
      emptyDiv.className = 'review-empty';
      var labelMap = {
        all: tr('review_empty_all', null, 'No questions to review.'),
        correct: tr('review_empty_correct', null, 'No correct answers in this attempt.'),
        incorrect: tr('review_empty_incorrect', null, 'No incorrect answers to review.'),
        unanswered: tr('review_empty_unanswered', null, 'No unanswered questions.')
      };
      emptyDiv.textContent = labelMap[filter] || tr('review_empty_all', null, 'No matching questions.');
      listEl.appendChild(emptyDiv);
      return;
    }

    for (var i = 0; i < filtered.length; i++) {
      var item = filtered[i];
      var q = item.question;

      var card = document.createElement('article');
      card.className = 'review-card status-' + item.status;

      // Top row: question index + status label
      var topRow = document.createElement('div');
      topRow.className = 'review-card-top';

      var qNumSpan = document.createElement('span');
      qNumSpan.className = 'review-q-number';
      qNumSpan.textContent = tr('review_q_num', { num: item.quizNumber }, 'Question ' + item.quizNumber);

      var statusSpan = document.createElement('span');
      statusSpan.className = 'review-status-label';
      statusSpan.appendChild(createStatusIcon(item.status));

      var statusText = document.createElement('span');
      if (item.status === 'correct') {
        statusText.textContent = tr('stat_correct', null, 'Correct');
      } else if (item.status === 'incorrect') {
        statusText.textContent = tr('stat_incorrect', null, 'Incorrect');
      } else {
        statusText.textContent = tr('stat_unanswered', null, 'Unanswered');
      }
      statusSpan.appendChild(statusText);

      topRow.appendChild(qNumSpan);
      topRow.appendChild(statusSpan);
      card.appendChild(topRow);

      // Question text
      var qHeading = document.createElement('h3');
      qHeading.className = 'review-question';
      qHeading.textContent = q.question;
      card.appendChild(qHeading);

      // Answers grid
      var answersGrid = document.createElement('div');
      answersGrid.className = 'review-answers-grid';

      var userBox = document.createElement('div');
      userBox.className = 'review-answer-box is-user-' + item.status;
      var userLabel = document.createElement('span');
      userLabel.className = 'review-answer-label';
      userLabel.textContent = tr('review_your_answer', null, 'Your Answer');
      var userVal = document.createElement('span');
      userVal.className = 'review-answer-value';
      if (item.userAnswer) {
        userVal.textContent = item.userAnswer + ') ' + findOptionText(q, item.userAnswer);
      } else {
        userVal.textContent = tr('review_not_answered', null, 'Not answered');
      }
      userBox.appendChild(userLabel);
      userBox.appendChild(userVal);
      answersGrid.appendChild(userBox);

      var correctBox = document.createElement('div');
      correctBox.className = 'review-answer-box is-correct-answer';
      var correctLabel = document.createElement('span');
      correctLabel.className = 'review-answer-label';
      correctLabel.textContent = tr('review_correct_answer', null, 'Correct Answer');
      var correctVal = document.createElement('span');
      correctVal.className = 'review-answer-value';
      correctVal.textContent = q.correctAnswer + ') ' + findOptionText(q, q.correctAnswer);
      correctBox.appendChild(correctLabel);
      correctBox.appendChild(correctVal);
      answersGrid.appendChild(correctBox);

      card.appendChild(answersGrid);

      // Optional explanation
      if (q.explanation) {
        var expP = document.createElement('p');
        expP.className = 'review-explanation';
        var strongLabel = document.createElement('strong');
        strongLabel.textContent = tr('review_explanation', null, 'Explanation: ');
        expP.appendChild(strongLabel);
        expP.appendChild(document.createTextNode(q.explanation));
        card.appendChild(expP);
      }

      listEl.appendChild(card);
    }
  }

  /**
   * Reshuffles the same uploaded questions and starts a fresh timed attempt.
   */
  function retryQuiz() {
    stopCelebrationConfetti();
    app.Timer.reset();
    app.Quiz.startQuiz();
  }

  /**
   * Clears quiz state and returns to the Upload Screen.
   */
  function uploadNew() {
    stopCelebrationConfetti();
    app.Timer.reset();
    app.resetAllState();
    app.UI.resetUploadView();
    app.UI.showScreen('upload');
  }

  function refreshLanguage() {
    if (app.state.currentScreen === 'results') {
      var summary = computeResults();
      var headingEl = app.UI.byId('results-heading');
      var feedbackEl = app.UI.byId('results-feedback');
      if (headingEl) {
        headingEl.textContent = tr(
          'quiz_results_score',
          { correct: summary.correct, total: summary.total },
          'You scored ' + summary.correct + ' / ' + summary.total
        );
      }
      if (feedbackEl) {
        feedbackEl.textContent = getFeedbackMessage(summary.percentage);
      }
      renderReviewList(summary.items, app.state.activeFilter || 'all');
      if (lastResultsSummary) {
        syncResultCloudStatus(lastResultsSummary);
      }
    }
  }

  app.Results = {
    showResults: showResults,
    setFilter: setFilter,
    retryQuiz: retryQuiz,
    uploadNew: uploadNew,
    refreshLanguage: refreshLanguage
  };
})(window.QuizApp);
