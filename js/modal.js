/**
 * js/modal.js
 * Responsibility: Controls the AI Prompt modal and the in-app Confirmation
 * modal (Escape key, outside click, focus restoration), handles copying the
 * AI prompt with clipboard + execCommand fallback, and generates the Sample
 * CSV download via Blob.
 * Dependencies: js/state.js, js/prompt-data.js, js/ui.js
 */
(function (app) {
  'use strict';

  var copyResetTimeout = null;
  var confirmCallback = null;
  var lastFocusedElement = null;
  var activePromptLang = null;
  var activePromptMode = null;
  var DEFAULT_QUESTION_COUNT = '40';
  var activeQuestionCount = DEFAULT_QUESTION_COUNT;
  var secretChord = { aDown: false, dDown: false, aTime: 0 };
  var secretTap = { count: 0, lastTime: 0 };

  function resetSecretChord() {
    secretChord.aDown = false;
    secretChord.dDown = false;
    secretChord.aTime = 0;
    secretTap.count = 0;
    secretTap.lastTime = 0;
  }

  function triggerHiddenAdminAccess() {
    resetSecretChord();
    if (!isPromptOpen()) {
      return;
    }
    closePromptModal();
    if (app.state && app.state.isQuizActive && app.state.currentScreen === 'quiz') {
      openConfirm({
        title: tr('confirm_leave_quiz_title', 'Leave Current Quiz?'),
        message: tr(
          'confirm_leave_quiz_page',
          'A quiz is currently in progress. Leaving this page will discard your answers and stop the timer.'
        ),
        confirmLabel: tr('confirm_leave_btn', 'Leave Quiz'),
        cancelLabel: tr('confirm_continue_btn', 'Continue Quiz'),
        onConfirm: function () {
          if (app.Timer && typeof app.Timer.reset === 'function') {
            app.Timer.reset();
          }
          app.state.isQuizActive = false;
          window.location.href = 'admin.html';
        }
      });
      return;
    }
    window.location.href = 'admin.html';
  }

  function isFlashcardsPage() {
    return document.body && document.body.getAttribute('data-page') === 'flashcards';
  }

  function hasModeSelector() {
    return Boolean(app.UI.byId('prompt-mode-tabs'));
  }

  function getEffectiveMode() {
    if (hasModeSelector()) {
      return activePromptMode;
    }
    return isFlashcardsPage() ? 'flashcards' : 'quiz';
  }

  function isPromptReady() {
    return Boolean(getEffectiveMode() && (activePromptLang === 'en' || activePromptLang === 'sq'));
  }

  function getPromptText() {
    if (!isPromptReady()) {
      return '';
    }
    var mode = getEffectiveMode();
    if (mode === 'course') {
      return activePromptLang === 'sq'
        ? app.PromptData.CODING_COURSE_AI_PROMPT_SQ
        : app.PromptData.CODING_COURSE_AI_PROMPT_EN;
    }
    if (mode === 'flashcards') {
      var baseFcPrompt = activePromptLang === 'sq'
        ? app.PromptData.FLASHCARD_AI_PROMPT_SQ
        : app.PromptData.FLASHCARD_AI_PROMPT_EN;
      return baseFcPrompt.replace('[40]', '[' + activeQuestionCount + ']');
    }
    var basePrompt = activePromptLang === 'sq'
      ? app.PromptData.AI_PROMPT_SQ
      : app.PromptData.AI_PROMPT_EN;
    return basePrompt.replace('[40]', '[' + activeQuestionCount + ']');
  }

  function tr(key, fallback) {
    if (app.I18n && typeof app.I18n.t === 'function') {
      var val = app.I18n.t(key);
      if (val && val !== key) {
        return val;
      }
    }
    return fallback;
  }

  function syncPromptTabs() {
    var modeTabs = app.UI.byId('prompt-mode-tabs');
    if (modeTabs) {
      var mButtons = modeTabs.querySelectorAll('.filter-tab');
      for (var i = 0; i < mButtons.length; i++) {
        var mBtn = mButtons[i];
        var mActive = activePromptMode !== null && mBtn.getAttribute('data-mode') === activePromptMode;
        mBtn.classList.toggle('is-active', mActive);
        mBtn.setAttribute('aria-selected', mActive ? 'true' : 'false');
      }
    }

    var langTabs = app.UI.byId('prompt-lang-tabs');
    if (langTabs) {
      var lButtons = langTabs.querySelectorAll('.filter-tab');
      for (var j = 0; j < lButtons.length; j++) {
        var lBtn = lButtons[j];
        var lActive = activePromptLang !== null && lBtn.getAttribute('data-lang') === activePromptLang;
        lBtn.classList.toggle('is-active', lActive);
        lBtn.setAttribute('aria-selected', lActive ? 'true' : 'false');
      }
    }
  }

  function syncPromptVisibility() {
    var ready = isPromptReady();
    var effectiveMode = getEffectiveMode();
    var hasMode = Boolean(effectiveMode);
    var hasLang = activePromptLang === 'en' || activePromptLang === 'sq';

    var textarea = app.UI.byId('ai-prompt-textarea');
    var contentLayout = app.UI.byId('prompt-content-layout');
    var gateNotice = app.UI.byId('prompt-gate-notice');
    var gateText = app.UI.byId('prompt-gate-text');
    var toolbarActions = app.UI.byId('prompt-toolbar-actions');
    var copyBtn = app.UI.byId('copy-prompt-btn');
    var copyTopBtn = app.UI.byId('copy-prompt-top-btn');
    var agentBtn = app.UI.byId('agent-dropdown-btn');

    var countPair = app.UI.byId('prompt-count-pair');
    var countSelect = app.UI.byId('prompt-question-count');
    var countInfoBtn = app.UI.byId('prompt-count-info-btn');

    if (countPair) {
      var hideCount = effectiveMode === 'course';
      countPair.hidden = hideCount;
      countPair.classList.toggle('is-hidden', hideCount);
    }

    if (countSelect && countSelect.value !== activeQuestionCount) {
      countSelect.value = activeQuestionCount;
    }

    if (countInfoBtn) {
      countInfoBtn.setAttribute('aria-label', tr('modal_question_count_aria', 'Question count tip'));
    }

    if (gateText) {
      if (!hasMode && !hasLang) {
        gateText.textContent = tr(
          'prompt_gate_both',
          'Choose a Version (Quiz or Flashcards) and a Language (English or Shqip) above to generate your AI prompt.'
        );
      } else if (!hasMode) {
        gateText.textContent = tr(
          'prompt_gate_mode',
          'Choose a Version (Quiz or Flashcards) above to reveal your AI prompt.'
        );
      } else {
        gateText.textContent = tr(
          'prompt_gate_lang',
          'Choose a Language (English or Shqip) above to reveal your AI prompt.'
        );
      }
    }

    if (gateNotice) {
      gateNotice.hidden = ready;
      gateNotice.classList.toggle('is-hidden', ready);
    }

    if (contentLayout) {
      contentLayout.hidden = !ready;
      contentLayout.classList.toggle('is-hidden', !ready);
    }

    if (textarea) {
      textarea.value = ready ? getPromptText() : '';
      textarea.hidden = !ready;
      textarea.classList.toggle('is-hidden', !ready);
    }

    if (toolbarActions) {
      toolbarActions.hidden = !ready;
      toolbarActions.classList.toggle('is-hidden', !ready);
    }

    if (copyBtn) {
      copyBtn.disabled = !ready;
    }
    if (copyTopBtn) {
      copyTopBtn.disabled = !ready;
    }
    if (agentBtn) {
      agentBtn.disabled = !ready;
    }

    resetCopyButtons();
  }

  function setCountInfoOpen(open) {
    var infoWrap = app.UI.byId('prompt-count-info');
    var infoBtn = app.UI.byId('prompt-count-info-btn');
    if (!infoWrap || !infoBtn) {
      return;
    }
    infoWrap.classList.toggle('is-open', Boolean(open));
    infoBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
  }

  function resetPromptSelections() {
    activePromptLang = null;
    activePromptMode = hasModeSelector() ? null : isFlashcardsPage() ? 'flashcards' : 'quiz';
    activeQuestionCount = DEFAULT_QUESTION_COUNT;
    setCountInfoOpen(false);
    syncPromptTabs();
    syncPromptVisibility();
  }

  function setPromptMode(mode) {
    if (mode === 'course') {
      activePromptMode = 'course';
    } else if (mode === 'flashcards') {
      activePromptMode = 'flashcards';
    } else {
      activePromptMode = 'quiz';
    }
    syncPromptTabs();
    syncPromptVisibility();
  }

  function setPromptLanguage(lang) {
    activePromptLang = lang === 'sq' ? 'sq' : 'en';
    syncPromptTabs();
    syncPromptVisibility();
  }

  function setQuestionCount(count) {
    var allowed = ['10', '20', '30', '40', '50'];
    activeQuestionCount = allowed.indexOf(String(count)) !== -1 ? String(count) : DEFAULT_QUESTION_COUNT;
    syncPromptVisibility();
  }

  function resetCopyButtons() {
    if (copyResetTimeout !== null) {
      window.clearTimeout(copyResetTimeout);
      copyResetTimeout = null;
    }
    var label = tr('copy_prompt', 'Copy Prompt');
    var copyBtn = app.UI.byId('copy-prompt-btn');
    var topCopyText = app.UI.byId('copy-prompt-top-text');
    if (copyBtn) {
      copyBtn.textContent = label;
    }
    if (topCopyText) {
      topCopyText.textContent = label;
    }
  }

  function init() {
    resetPromptSelections();

    if (app.I18n && typeof app.I18n.onChange === 'function') {
      app.I18n.onChange(function () {
        syncPromptVisibility();
      });
    }

    var promptModal = app.UI.byId('ai-prompt-modal');
    var promptCloseBtn = app.UI.byId('modal-prompt-close');
    var copyBtn = app.UI.byId('copy-prompt-btn');
    var copyTopBtn = app.UI.byId('copy-prompt-top-btn');
    var langTabs = app.UI.byId('prompt-lang-tabs');
    var modeTabs = app.UI.byId('prompt-mode-tabs');
    var countSelect = app.UI.byId('prompt-question-count');
    var countInfoWrap = app.UI.byId('prompt-count-info');
    var countInfoBtn = app.UI.byId('prompt-count-info-btn');

    if (modeTabs) {
      modeTabs.addEventListener('click', function (event) {
        var btn = event.target.closest('.filter-tab');
        if (!btn) {
          return;
        }
        var mode = btn.getAttribute('data-mode');
        if (mode) {
          setPromptMode(mode);
        }
      });
    }

    if (langTabs) {
      langTabs.addEventListener('click', function (event) {
        var btn = event.target.closest('.filter-tab');
        if (!btn) {
          return;
        }
        var lang = btn.getAttribute('data-lang');
        if (lang) {
          setPromptLanguage(lang);
        }
      });
    }

    if (countSelect) {
      countSelect.addEventListener('change', function () {
        setQuestionCount(countSelect.value);
      });
    }

    if (countInfoBtn && countInfoWrap) {
      countInfoBtn.addEventListener('click', function (event) {
        event.stopPropagation();
        var isOpen = countInfoWrap.classList.contains('is-open');
        setCountInfoOpen(!isOpen);
      });
    }

    var agentDropdown = app.UI.byId('agent-dropdown');
    var agentBtn = app.UI.byId('agent-dropdown-btn');
    var agentMenu = app.UI.byId('agent-dropdown-menu');

    function setAgentMenuOpen(open) {
      if (!agentBtn || !agentMenu) {
        return;
      }
      agentBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
      if (open) {
        agentMenu.hidden = false;
        agentMenu.classList.remove('is-hidden');
      } else {
        agentMenu.classList.add('is-hidden');
        agentMenu.hidden = true;
      }
    }

    if (agentBtn && agentMenu) {
      agentBtn.addEventListener('click', function (event) {
        event.stopPropagation();
        if (!isPromptReady()) {
          return;
        }
        var isOpen = agentBtn.getAttribute('aria-expanded') === 'true';
        setAgentMenuOpen(!isOpen);
      });

      agentMenu.addEventListener('click', function (event) {
        var item = event.target.closest('.agent-menu-item');
        if (!item) {
          return;
        }
        copyPrompt();
        setAgentMenuOpen(false);
      });
    }

    document.addEventListener('click', function (event) {
      if (agentDropdown && !agentDropdown.contains(event.target)) {
        setAgentMenuOpen(false);
      }
      if (countInfoWrap && !countInfoWrap.contains(event.target)) {
        setCountInfoOpen(false);
      }
    });

    if (promptCloseBtn) {
      promptCloseBtn.addEventListener('click', function () {
        setAgentMenuOpen(false);
        closePromptModal();
      });
    }
    if (promptModal) {
      promptModal.addEventListener('click', function (event) {
        if (event.target === promptModal) {
          setAgentMenuOpen(false);
          closePromptModal();
        }
      });
    }
    if (copyBtn) {
      copyBtn.addEventListener('click', copyPrompt);
    }
    if (copyTopBtn) {
      copyTopBtn.addEventListener('click', copyPrompt);
    }

    var confirmModal = app.UI.byId('confirm-modal');
    var confirmCloseBtn = app.UI.byId('confirm-modal-close');
    var confirmCancelBtn = app.UI.byId('confirm-cancel-btn');
    var confirmAcceptBtn = app.UI.byId('confirm-accept-btn');

    if (confirmCloseBtn) {
      confirmCloseBtn.addEventListener('click', closeConfirm);
    }
    if (confirmCancelBtn) {
      confirmCancelBtn.addEventListener('click', closeConfirm);
    }
    if (confirmAcceptBtn) {
      confirmAcceptBtn.addEventListener('click', function () {
        var cb = confirmCallback;
        closeConfirm();
        if (typeof cb === 'function') {
          cb();
        }
      });
    }
    if (confirmModal) {
      confirmModal.addEventListener('click', function (event) {
        if (event.target === confirmModal) {
          closeConfirm();
        }
      });
    }

    var promptTitleEl = app.UI.byId('modal-prompt-title');
    if (promptTitleEl) {
      promptTitleEl.addEventListener('click', function () {
        if (!isPromptOpen()) {
          return;
        }
        var now = Date.now();
        if (now - secretTap.lastTime > 2500) {
          secretTap.count = 0;
        }
        secretTap.count += 1;
        secretTap.lastTime = now;
        if (secretTap.count >= 5) {
          triggerHiddenAdminAccess();
        }
      });
    }

    document.addEventListener('keydown', function (event) {
      if (isPromptOpen() && event.ctrlKey && !event.shiftKey && !event.altKey && !event.metaKey) {
        var keyLower = (event.key || '').toLowerCase();
        var code = event.code || '';
        var isA = keyLower === 'a' || code === 'KeyA';
        var isD = keyLower === 'd' || code === 'KeyD';
        if (isA) {
          secretChord.aDown = true;
          secretChord.aTime = Date.now();
          if (secretChord.dDown) {
            event.preventDefault();
            event.stopPropagation();
            triggerHiddenAdminAccess();
            return;
          }
        } else if (isD) {
          secretChord.dDown = true;
          if (secretChord.aDown || (secretChord.aTime && Date.now() - secretChord.aTime <= 1500)) {
            event.preventDefault();
            event.stopPropagation();
            triggerHiddenAdminAccess();
            return;
          }
        }
      } else if (!event.ctrlKey || !isPromptOpen()) {
        resetSecretChord();
      }

      if (event.key !== 'Escape') {
        return;
      }
      if (countInfoWrap && countInfoWrap.classList.contains('is-open')) {
        event.preventDefault();
        setCountInfoOpen(false);
        if (countInfoBtn) {
          countInfoBtn.focus();
        }
        return;
      }
      if (agentBtn && agentBtn.getAttribute('aria-expanded') === 'true') {
        event.preventDefault();
        setAgentMenuOpen(false);
        agentBtn.focus();
        return;
      }
      if (isConfirmOpen()) {
        event.preventDefault();
        closeConfirm();
      } else if (isPromptOpen()) {
        event.preventDefault();
        closePromptModal();
      }
    }, true);

    document.addEventListener('keyup', function (event) {
      var keyLower = (event.key || '').toLowerCase();
      var code = event.code || '';
      if (!event.ctrlKey) {
        resetSecretChord();
        return;
      }
      if (keyLower === 'a' || code === 'KeyA') {
        secretChord.aDown = false;
      }
      if (keyLower === 'd' || code === 'KeyD') {
        secretChord.dDown = false;
      }
    });

    window.addEventListener('blur', resetSecretChord);
  }

  function isPromptOpen() {
    var modal = app.UI.byId('ai-prompt-modal');
    return Boolean(modal && !modal.classList.contains('is-hidden'));
  }

  function isConfirmOpen() {
    var modal = app.UI.byId('confirm-modal');
    return Boolean(modal && !modal.classList.contains('is-hidden'));
  }

  function isAnyOpen() {
    return isPromptOpen() || isConfirmOpen() || Boolean(app.CsvVault && app.CsvVault.isOpen());
  }

  function openPromptModal() {
    var modal = app.UI.byId('ai-prompt-modal');
    if (!modal) {
      return;
    }
    lastFocusedElement = document.activeElement;
    resetPromptSelections();
    modal.hidden = false;
    modal.classList.remove('is-hidden');

    var firstTab =
      document.querySelector('#prompt-mode-tabs .filter-tab') ||
      document.querySelector('#prompt-lang-tabs .filter-tab');
    if (firstTab) {
      firstTab.focus();
    }
  }

  function closePromptModal() {
    resetSecretChord();
    var modal = app.UI.byId('ai-prompt-modal');
    if (!modal) {
      return;
    }
    var agentBtn = app.UI.byId('agent-dropdown-btn');
    var agentMenu = app.UI.byId('agent-dropdown-menu');
    if (agentBtn && agentMenu) {
      agentBtn.setAttribute('aria-expanded', 'false');
      agentMenu.classList.add('is-hidden');
      agentMenu.hidden = true;
    }
    modal.classList.add('is-hidden');
    modal.hidden = true;
    restoreFocus();
  }

  /**
   * Opens the reusable confirmation modal.
   *
   * @param {{ title: string, message: string, confirmLabel?: string, cancelLabel?: string, onConfirm: Function }} options
   */
  function openConfirm(options) {
    var modal = app.UI.byId('confirm-modal');
    if (!modal) {
      return;
    }
    lastFocusedElement = document.activeElement;
    confirmCallback = options.onConfirm || null;

    var titleEl = app.UI.byId('confirm-modal-title');
    var msgEl = app.UI.byId('confirm-modal-message');
    var acceptBtn = app.UI.byId('confirm-accept-btn');
    var cancelBtn = app.UI.byId('confirm-cancel-btn');

    if (titleEl) {
      titleEl.textContent = options.title || tr('confirm_default_title', 'Confirm Action');
    }
    if (msgEl) {
      msgEl.textContent = options.message || '';
    }
    if (acceptBtn) {
      acceptBtn.textContent = options.confirmLabel || tr('confirm_accept', 'Confirm');
    }
    if (cancelBtn) {
      cancelBtn.textContent = options.cancelLabel || tr('confirm_cancel', 'Cancel');
    }

    modal.hidden = false;
    modal.classList.remove('is-hidden');

    if (cancelBtn) {
      cancelBtn.focus();
    }
  }

  function closeConfirm() {
    var modal = app.UI.byId('confirm-modal');
    if (!modal) {
      return;
    }
    modal.classList.add('is-hidden');
    modal.hidden = true;
    confirmCallback = null;
    restoreFocus();
  }

  function restoreFocus() {
    if (lastFocusedElement && typeof lastFocusedElement.focus === 'function') {
      lastFocusedElement.focus();
    }
    lastFocusedElement = null;
  }

  /**
   * Copies the embedded AI prompt to the clipboard using navigator.clipboard
   * with a document.execCommand('copy') fallback, updating the button label
   * to "Copied ✓" for 2 seconds.
   */
  function copyPrompt() {
    if (!isPromptReady()) {
      return;
    }
    var text = getPromptText();

    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      navigator.clipboard.writeText(text).then(
        function () {
          showCopiedState();
        },
        function () {
          fallbackCopy(text);
        }
      );
    } else {
      fallbackCopy(text);
    }
  }

  function fallbackCopy(text) {
    var textarea = app.UI.byId('ai-prompt-textarea');
    if (textarea && isPromptOpen()) {
      textarea.focus();
      textarea.select();
      textarea.setSelectionRange(0, textarea.value.length);
      try {
        if (document.execCommand('copy')) {
          showCopiedState();
          return;
        }
      } catch (err) {
        // Continue to off-screen fallback below
      }
    }

    var temp = document.createElement('textarea');
    temp.value = text;
    temp.setAttribute('readonly', '');
    temp.style.position = 'fixed';
    temp.style.left = '-9999px';
    document.body.appendChild(temp);
    temp.select();
    try {
      document.execCommand('copy');
      showCopiedState();
    } finally {
      document.body.removeChild(temp);
    }
  }

  function showCopiedState() {
    var copyBtn = app.UI.byId('copy-prompt-btn');
    var topCopyText = app.UI.byId('copy-prompt-top-text');
    if (!copyBtn && !topCopyText) {
      return;
    }
    if (copyResetTimeout !== null) {
      window.clearTimeout(copyResetTimeout);
    }
    var copiedLabel = tr('copied_prompt', 'Copied \u2713');
    if (copyBtn) {
      copyBtn.textContent = copiedLabel;
    }
    if (topCopyText) {
      topCopyText.textContent = copiedLabel;
    }
    copyResetTimeout = window.setTimeout(function () {
      resetCopyButtons();
    }, 2000);
  }

  app.Modal = {
    init: init,
    openPromptModal: openPromptModal,
    closePromptModal: closePromptModal,
    openConfirm: openConfirm,
    closeConfirm: closeConfirm,
    isAnyOpen: isAnyOpen
  };
})(window.QuizApp);
