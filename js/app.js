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

  function tr(key, fallback, vars) {
    return app.I18n ? app.I18n.t(key, vars) : fallback;
  }

  function renderQuizUploadCloudStatus(statusType, message) {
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
      savedSpan.textContent = tr('cloud_csv_saved', 'Saved to your account CSV library.');
      var accLink = document.createElement('a');
      accLink.href = 'account.html';
      accLink.className = 'inline-link';
      accLink.textContent = tr('cloud_open_library', 'View Library');
      bar.appendChild(savedSpan);
      bar.appendChild(accLink);
      return;
    }

    if (statusType === 'saving') {
      var savingSpan = document.createElement('span');
      savingSpan.className = 'cloud-sync-text';
      savingSpan.textContent = tr('cloud_saving_csv', 'Saving CSV to your account...');
      bar.appendChild(savingSpan);
      return;
    }

    if (statusType === 'error') {
      bar.classList.add('is-error');
      var errSpan = document.createElement('span');
      errSpan.className = 'cloud-sync-text';
      errSpan.textContent = message || tr('cloud_save_failed', 'Could not save to your account.');
      bar.appendChild(errSpan);
      return;
    }

    var promptSpan = document.createElement('span');
    promptSpan.className = 'cloud-sync-text';
    promptSpan.textContent = tr('cloud_signin_csv_prompt', 'Sign in to save this CSV & track scores.');
    var signInBtn = document.createElement('button');
    signInBtn.type = 'button';
    signInBtn.className = 'btn btn-secondary btn-sm cloud-sync-btn';
    signInBtn.textContent = tr('nav_sign_in', 'Sign In');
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

  var savingCsvSignature = null;

  function syncQuizUploadCloud() {
    if (
      !app.Cloud ||
      typeof app.Cloud.getSnapshot !== 'function' ||
      !app.state.rawCsvText ||
      !app.state.parsedQuestions ||
      app.state.parsedQuestions.length === 0
    ) {
      renderQuizUploadCloudStatus('hidden');
      return;
    }

    var snap = app.Cloud.getSnapshot();
    if (!snap.authReady) {
      return;
    }
    if (!snap.isSignedIn) {
      renderQuizUploadCloudStatus('signed-out');
      return;
    }
    if (app.state.activeSavedCsvId) {
      renderQuizUploadCloudStatus('saved');
      return;
    }

    var fileName = (app.state.selectedFile && app.state.selectedFile.name) || 'quiz.csv';
    var rawSnapshot = app.state.rawCsvText;
    var saveSignature = fileName + '|' + rawSnapshot.length + '|' + rawSnapshot.slice(0, 64);
    if (savingCsvSignature === saveSignature) {
      renderQuizUploadCloudStatus('saving');
      return;
    }
    savingCsvSignature = saveSignature;
    renderQuizUploadCloudStatus('saving');

    app.Cloud.saveCsvFile({
      fileName: fileName,
      csvType: 'quiz',
      itemCount: app.state.parsedQuestions.length,
      csvContent: rawSnapshot
    })
      .then(function (res) {
        if (savingCsvSignature === saveSignature) {
          savingCsvSignature = null;
        }
        if (app.state.rawCsvText === rawSnapshot) {
          app.state.activeSavedCsvId = res.id;
          renderQuizUploadCloudStatus('saved');
        }
      })
      .catch(function (err) {
        if (savingCsvSignature === saveSignature) {
          savingCsvSignature = null;
        }
        if (app.state.rawCsvText === rawSnapshot) {
          renderQuizUploadCloudStatus('error', err && err.message ? err.message : null);
        }
      });
  }

  function processRawCsvText(rawText) {
    if (typeof rawText !== 'string' || rawText.trim() === '') {
      app.UI.showUploadErrors([tr('upload_empty_file', 'The selected CSV file is empty.')]);
      return false;
    }

    var parseResult = app.CSVParser.parse(rawText);
    if (parseResult.error) {
      app.UI.showUploadErrors([parseResult.error]);
      return false;
    }

    var validationResult = app.Validation.validateParsedRows(parseResult.rows);
    if (!validationResult.valid) {
      app.UI.showUploadErrors(validationResult.errors);
      return false;
    }

    app.state.rawCsvText = rawText;
    app.state.parsedQuestions = validationResult.questions;
    app.UI.showUploadSuccess(validationResult.questions.length);
    syncQuizUploadCloud();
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
    var safeName = sanitizeLocalFileName(fileName, 'quiz.csv');
    var safeText = typeof rawText === 'string' ? rawText : '';
    var byteSize = typeof Blob !== 'undefined' ? new Blob([safeText]).size : safeText.length;

    app.state.selectedFile = {
      name: safeName,
      size: byteSize
    };
    app.state.rawCsvText = null;
    app.state.activeSavedCsvId = savedCsvId || null;
    app.state.parsedQuestions = [];
    app.UI.showFileMeta(app.state.selectedFile);
    return processRawCsvText(safeText);
  }

  function handleSelectedFile(file) {
    if (!file) {
      return;
    }

    app.state.selectedFile = {
      name: file.name,
      size: file.size
    };
    app.state.rawCsvText = null;
    app.state.activeSavedCsvId = null;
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
      processRawCsvText(rawText);
    };

    reader.onerror = function () {
      app.UI.showUploadErrors([
        tr('upload_read_error', 'Failed to read the selected file. Please check file permissions and try again.')
      ]);
    };

    reader.readAsText(file, 'UTF-8');
  }

  app.loadCsvText = loadCsvText;
  app.loadQuizCsvText = function (rawText, fileName, savedCsvId) {
    return loadCsvText(fileName, rawText, savedCsvId);
  };

  function clearUploadedFile() {
    app.state.selectedFile = null;
    app.state.rawCsvText = null;
    app.state.activeSavedCsvId = null;
    app.state.parsedQuestions = [];
    renderQuizUploadCloudStatus('hidden');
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
  }

  function wireNavEvents() {
    var brandLink = app.UI.byId('nav-brand-home');
    var frontLink = app.UI.byId('nav-front-link');
    var tutorialLink = app.UI.byId('nav-tutorial-link');
    var homeBtn = app.UI.byId('nav-home-btn');
    var flashcardsLink = app.UI.byId('nav-flashcards-link');
    var accountLink = app.UI.byId('nav-account-link');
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
      tutorialLink.addEventListener(
        'click',
        confirmLeaveQuizNavigation(tutorialLink.getAttribute('href') || 'tutorial.html')
      );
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

    if (accountLink) {
      accountLink.addEventListener(
        'click',
        confirmLeaveQuizNavigation(accountLink.getAttribute('href') || 'account.html')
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
    var step2PromptBtn = app.UI.byId('tut-step2-copy-prompt-btn');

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

    if (step2PromptBtn) {
      step2PromptBtn.addEventListener('click', function () {
        app.Modal.openPromptModal();
      });
    }

    wireHeroDemoCards();
    wireContactForm();
  }

  function wireHeroDemoCards() {
    var quizCard = app.UI.byId('hero-demo-quiz-card');
    var fcCard = app.UI.byId('hero-demo-fc-card');
    if (!quizCard && !fcCard) {
      return;
    }

    function bindTilt(slotSelector, targetEl) {
      if (!targetEl) {
        return;
      }
      var slot = targetEl.closest(slotSelector);
      if (!slot) {
        return;
      }
      slot.addEventListener('mousemove', function (event) {
        var rect = slot.getBoundingClientRect();
        if (!rect.width || !rect.height) {
          return;
        }
        var xRatio = (event.clientX - rect.left) / rect.width - 0.5;
        var yRatio = (event.clientY - rect.top) / rect.height - 0.5;
        targetEl.style.setProperty('--tilt-x', (-yRatio * 9).toFixed(2) + 'deg');
        targetEl.style.setProperty('--tilt-y', (xRatio * 11).toFixed(2) + 'deg');
      });
      slot.addEventListener('mouseleave', function () {
        targetEl.style.removeProperty('--tilt-x');
        targetEl.style.removeProperty('--tilt-y');
      });
    }

    if (quizCard) {
      bindTilt('.hero-demo-slot-quiz', quizCard);
      var optionBtns = quizCard.querySelectorAll('.hero-demo-option');
      for (var i = 0; i < optionBtns.length; i++) {
        optionBtns[i].addEventListener('click', function (event) {
          var clicked = event.currentTarget;
          for (var j = 0; j < optionBtns.length; j++) {
            var isMatch = optionBtns[j] === clicked;
            optionBtns[j].classList.toggle('is-selected', isMatch);
            optionBtns[j].setAttribute('aria-checked', isMatch ? 'true' : 'false');
          }
        });
      }
    }

    if (fcCard) {
      bindTilt('.hero-demo-slot-fc', fcCard);
      fcCard.addEventListener('click', function () {
        var nextFlipped = !fcCard.classList.contains('is-flipped');
        fcCard.classList.toggle('is-flipped', nextFlipped);
        fcCard.setAttribute('aria-pressed', nextFlipped ? 'true' : 'false');
      });
    }

    var previewSection = app.UI.byId('home-preview-section');
    if (previewSection) {
      var previewVisible = true;
      var windowFocused = typeof document.hasFocus === 'function' ? document.hasFocus() : true;

      function syncPreviewAnimationState() {
        var shouldPause = document.hidden || !windowFocused || !previewVisible;
        previewSection.classList.toggle('is-preview-paused', shouldPause);
      }

      if (typeof IntersectionObserver !== 'undefined') {
        var previewObserver = new IntersectionObserver(
          function (entries) {
            for (var k = 0; k < entries.length; k++) {
              previewVisible = entries[k].isIntersecting;
            }
            syncPreviewAnimationState();
          },
          { threshold: 0.02 }
        );
        previewObserver.observe(previewSection);
      }

      document.addEventListener('visibilitychange', syncPreviewAnimationState);
      window.addEventListener('blur', function () {
        windowFocused = false;
        syncPreviewAnimationState();
      });
      window.addEventListener('focus', function () {
        windowFocused = true;
        syncPreviewAnimationState();
      });
      syncPreviewAnimationState();
    }
  }

  var syncContactCooldownUI = null;

  function wireContactForm() {
    var form = app.UI.byId('contact-form');
    if (!form) {
      return;
    }

    var COOLDOWN_MS = 5 * 60 * 1000;
    var COOLDOWN_KEY = 'quizzard_report_last_sent';
    var memoryLastSent = 0;
    var cooldownTimer = null;

    var emailInput = app.UI.byId('contact-email');
    var messageInput = app.UI.byId('contact-message');
    var emailError = app.UI.byId('contact-email-error');
    var messageError = app.UI.byId('contact-message-error');
    var successBanner = app.UI.byId('contact-success');
    var successText = app.UI.byId('contact-success-text');
    var errorBanner = app.UI.byId('contact-error');
    var errorText = app.UI.byId('contact-error-text');
    var cooldownNote = app.UI.byId('contact-cooldown-note');
    var submitBtn = app.UI.byId('contact-submit-btn');

    function readLastSent() {
      try {
        if (window.localStorage) {
          var raw = window.localStorage.getItem(COOLDOWN_KEY);
          if (raw) {
            var parsed = parseInt(raw, 10);
            if (!isNaN(parsed) && parsed > 0) {
              return parsed;
            }
          }
        }
      } catch (err) {
        // Ignore storage restrictions
      }
      return memoryLastSent;
    }

    function saveLastSent(ts) {
      memoryLastSent = ts;
      try {
        if (window.localStorage) {
          window.localStorage.setItem(COOLDOWN_KEY, String(ts));
        }
      } catch (err) {
        // Ignore storage restrictions
      }
    }

    function clearLastSent() {
      memoryLastSent = 0;
      try {
        if (window.localStorage) {
          window.localStorage.removeItem(COOLDOWN_KEY);
        }
      } catch (err) {
        // Ignore storage restrictions
      }
    }

    function getRemainingCooldownMs() {
      var lastSent = readLastSent();
      if (!lastSent) {
        return 0;
      }
      var remaining = COOLDOWN_MS - (Date.now() - lastSent);
      if (remaining <= 0) {
        clearLastSent();
        return 0;
      }
      return remaining;
    }

    function formatCooldown(ms) {
      var totalSeconds = Math.max(1, Math.ceil(ms / 1000));
      var mins = Math.floor(totalSeconds / 60);
      var secs = totalSeconds % 60;
      return String(mins) + ':' + (secs < 10 ? '0' : '') + String(secs);
    }

    function stopCooldownTimer() {
      if (cooldownTimer !== null) {
        window.clearInterval(cooldownTimer);
        cooldownTimer = null;
      }
    }

    function updateCooldownState() {
      var remaining = getRemainingCooldownMs();

      if (remaining > 0) {
        var formatted = formatCooldown(remaining);
        if (cooldownNote) {
          cooldownNote.textContent = tr(
            'contact_cooldown_msg',
            'Please wait ' + formatted + ' before sending another report.',
            { time: formatted }
          );
          cooldownNote.hidden = false;
        }
        if (submitBtn) {
          submitBtn.disabled = true;
          submitBtn.textContent = tr('contact_cooldown_btn', 'Wait ' + formatted, {
            time: formatted
          });
        }
        return true;
      }

      stopCooldownTimer();
      if (cooldownNote) {
        cooldownNote.textContent = '';
        cooldownNote.hidden = true;
      }
      if (submitBtn) {
        submitBtn.disabled = false;
        submitBtn.textContent = tr('contact_submit', 'Send Report');
      }
      return false;
    }

    function startCooldownTimer() {
      stopCooldownTimer();
      if (updateCooldownState()) {
        cooldownTimer = window.setInterval(updateCooldownState, 1000);
      }
    }

    syncContactCooldownUI = function () {
      updateCooldownState();
    };

    function setBanner(bannerEl, isVisible, messageEl, text) {
      if (!bannerEl) {
        return;
      }
      if (messageEl && typeof text === 'string') {
        messageEl.textContent = text;
      }
      bannerEl.classList.toggle('is-hidden', !isVisible);
      bannerEl.hidden = !isVisible;
    }

    function setFieldError(inputEl, errorEl, text) {
      if (errorEl) {
        if (text) {
          errorEl.textContent = text;
          errorEl.hidden = false;
        } else {
          errorEl.textContent = '';
          errorEl.hidden = true;
        }
      }
      if (inputEl) {
        if (text) {
          inputEl.setAttribute('aria-invalid', 'true');
        } else {
          inputEl.removeAttribute('aria-invalid');
        }
      }
    }

    function clearErrors() {
      setFieldError(emailInput, emailError, '');
      setFieldError(messageInput, messageError, '');
      setBanner(errorBanner, false);
      setBanner(successBanner, false);
    }

    if (emailInput) {
      emailInput.addEventListener('input', function () {
        setFieldError(emailInput, emailError, '');
      });
    }

    if (messageInput) {
      messageInput.addEventListener('input', function () {
        setFieldError(messageInput, messageError, '');
      });
    }

    // Restore active cooldown on load and when returning via browser Back/Forward cache
    startCooldownTimer();
    window.addEventListener('pageshow', startCooldownTimer);

    var areaSelect = app.UI.byId('contact-area');

    function stripControlChars(val, preserveNewlines) {
      var str = String(val || '');
      if (preserveNewlines) {
        return str.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '');
      }
      return str.replace(/[\u0000-\u001F\u007F]/g, '');
    }

    function isAllowedArea(val) {
      if (!areaSelect || !areaSelect.options) {
        return true;
      }
      for (var i = 0; i < areaSelect.options.length; i++) {
        if (areaSelect.options[i].value === val) {
          return true;
        }
      }
      return false;
    }

    form.addEventListener('submit', function (event) {
      clearErrors();

      var remaining = getRemainingCooldownMs();
      if (remaining > 0) {
        event.preventDefault();
        var formatted = formatCooldown(remaining);
        setBanner(
          errorBanner,
          true,
          errorText,
          tr(
            'contact_cooldown_msg',
            'Please wait ' + formatted + ' before sending another report.',
            { time: formatted }
          )
        );
        startCooldownTimer();
        return;
      }

      var rawEmail = emailInput ? emailInput.value : '';
      var hasEmailControlChars = /[\u0000-\u001F\u007F]/.test(rawEmail);
      var emailVal = stripControlChars(rawEmail, false).trim();
      var rawMessage = messageInput ? messageInput.value : '';
      var hasMessageNull = rawMessage.indexOf('\u0000') !== -1;
      var messageVal = stripControlChars(rawMessage, true).trim();
      var areaVal = areaSelect ? areaSelect.value : 'General / Home Page';

      var isEmailTooLong = emailVal.length > 254;
      var isEmailValid = !hasEmailControlChars && !isEmailTooLong && /^[^\s@<>()\[\]\\,;:\"]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/.test(emailVal);
      var isMessageTooLong = messageVal.length > 2000;
      var isAreaValid = isAllowedArea(areaVal);
      var hasError = false;

      if (!isEmailValid) {
        setFieldError(
          emailInput,
          emailError,
          isEmailTooLong
            ? tr('contact_error_email_long', 'Email address must be 254 characters or fewer.')
            : tr('contact_error_email', 'Please enter a valid email address.')
        );
        hasError = true;
      }

      if (hasMessageNull || !messageVal || isMessageTooLong) {
        setFieldError(
          messageInput,
          messageError,
          isMessageTooLong
            ? tr('contact_error_message_long', 'Message is too long (maximum 2,000 characters).')
            : tr('contact_error_message', 'Please describe the error before sending.')
        );
        hasError = true;
      }

      if (!isAreaValid) {
        setBanner(
          errorBanner,
          true,
          errorText,
          tr('contact_error_area', 'Please choose a valid option from the dropdown.')
        );
        hasError = true;
      }

      if (hasError) {
        event.preventDefault();
        if (!isEmailValid && emailInput) {
          emailInput.focus();
        } else if ((!messageVal || isMessageTooLong || hasMessageNull) && messageInput) {
          messageInput.focus();
        } else if (!isAreaValid && areaSelect) {
          areaSelect.focus();
        }
        return;
      }

      if (emailInput) {
        emailInput.value = emailVal;
      }
      if (messageInput) {
        messageInput.value = messageVal;
      }

      // Allow native HTML POST to Formspree (in a new tab) so Formspree's built-in
      // CAPTCHA and confirmation work inside both iframes and standalone windows.
      saveLastSent(Date.now());
      window.setTimeout(function () {
        if (submitBtn) {
          submitBtn.textContent = tr('contact_sending', 'Sending...');
        }
        startCooldownTimer();
      }, 0);
      window.setTimeout(function () {
        if (messageInput) {
          messageInput.value = '';
        }
        setBanner(
          successBanner,
          true,
          successText,
          tr('contact_success', 'Thank you! Your report has been sent.')
        );
      }, 150);
    });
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
      if (target && target.tagName !== 'INPUT' && target.tagName !== 'TEXTAREA' && target.tagName !== 'SELECT') {
        event.preventDefault();
      }
    });

    document.addEventListener('contextmenu', function (event) {
      var target = event.target;
      if (!target || (target.tagName !== 'INPUT' && target.tagName !== 'TEXTAREA' && target.tagName !== 'SELECT')) {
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
        if (app.CsvVault && app.CsvVault.refreshLanguage) {
          app.CsvVault.refreshLanguage();
        }
        if (typeof syncContactCooldownUI === 'function') {
          syncContactCooldownUI();
        }
      });
    }
    if (app.Theme) {
      app.Theme.init();
    }
    app.Modal.init();
    var page = document.body ? document.body.getAttribute('data-page') : 'quiz';
    if (page === 'home' || page === 'tutorial' || page === 'privacy' || page === 'account') {
      wireHomeEvents();
      if (app.CsvVault) {
        app.CsvVault.init();
      }
      return;
    }
    if (page === 'flashcards' && app.Flashcards) {
      app.Flashcards.init();
      if (app.CsvVault) {
        app.CsvVault.init();
      }
      return;
    }
    wireNavEvents();
    wireUploadEvents();
    wireQuizEvents();
    wireResultEvents();
    app.UI.showScreen('upload');

    window.addEventListener('quizzard:cloud-updated', function () {
      if (app.state.currentScreen === 'upload') {
        syncQuizUploadCloud();
      }
    });

    // Check pending CSV launched from Account / Retry Quiz / Converter
    try {
      var rawPending = window.sessionStorage.getItem('quizzard_pending_csv');
      if (rawPending) {
        var pending = JSON.parse(rawPending);
        if (pending && pending.targetMode === 'quiz' && pending.csvText) {
          window.sessionStorage.removeItem('quizzard_pending_csv');
          var loadedOk = loadCsvText(pending.fileName || 'quiz.csv', pending.csvText, pending.savedCsvId || null);
          if (loadedOk && pending.autoStart) {
            app.Quiz.startQuiz();
          }
        }
      }
    } catch (err) {
      // Ignore storage errors
    }

    if (app.CsvVault) {
      app.CsvVault.init();
    }
  }

  document.addEventListener('DOMContentLoaded', initApp);
})(window.QuizApp);
