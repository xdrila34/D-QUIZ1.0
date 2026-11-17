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
  var activePromptLang = 'en';
  var activePromptMode = 'quiz';

  function isFlashcardsPage() {
    return document.body && document.body.getAttribute('data-page') === 'flashcards';
  }

  function isHomePage() {
    var page = document.body ? document.body.getAttribute('data-page') : '';
    return page === 'home' || page === 'tutorial' || page === 'privacy';
  }

  function getEffectiveMode() {
    if (isHomePage()) {
      return activePromptMode;
    }
    return isFlashcardsPage() ? 'flashcards' : 'quiz';
  }

  function getPromptText() {
    if (getEffectiveMode() === 'flashcards') {
      return activePromptLang === 'sq'
        ? app.PromptData.FLASHCARD_AI_PROMPT_SQ
        : app.PromptData.FLASHCARD_AI_PROMPT_EN;
    }
    return activePromptLang === 'sq'
      ? app.PromptData.AI_PROMPT_SQ
      : app.PromptData.AI_PROMPT_EN;
  }

  function setPromptMode(mode) {
    activePromptMode = mode === 'flashcards' ? 'flashcards' : 'quiz';

    var textarea = app.UI.byId('ai-prompt-textarea');
    if (textarea) {
      textarea.value = getPromptText();
    }

    var modeTabs = app.UI.byId('prompt-mode-tabs');
    if (modeTabs) {
      var buttons = modeTabs.querySelectorAll('.filter-tab');
      for (var i = 0; i < buttons.length; i++) {
        var btn = buttons[i];
        var isActive = btn.getAttribute('data-mode') === activePromptMode;
        btn.classList.toggle('is-active', isActive);
        btn.setAttribute('aria-selected', isActive ? 'true' : 'false');
      }
    }

    resetCopyButtons();
  }

  function setPromptLanguage(lang) {
    activePromptLang = lang === 'sq' ? 'sq' : 'en';

    var textarea = app.UI.byId('ai-prompt-textarea');
    if (textarea) {
      textarea.value = getPromptText();
    }

    var langTabs = app.UI.byId('prompt-lang-tabs');
    if (langTabs) {
      var buttons = langTabs.querySelectorAll('.filter-tab');
      for (var i = 0; i < buttons.length; i++) {
        var btn = buttons[i];
        var isActive = btn.getAttribute('data-lang') === activePromptLang;
        btn.classList.toggle('is-active', isActive);
        btn.setAttribute('aria-selected', isActive ? 'true' : 'false');
      }
    }

    resetCopyButtons();
  }

  function tr(key, fallback) {
    return app.I18n ? app.I18n.t(key) : fallback;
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

  function getSampleCsvConfig() {
    if (getEffectiveMode() === 'flashcards') {
      return {
        filename: 'sample-flashcards.csv',
        content: app.PromptData.SAMPLE_FLASHCARDS_CSV
      };
    }
    return {
      filename: 'sample-quiz.csv',
      content: app.PromptData.SAMPLE_CSV
    };
  }

  function init() {
    activePromptMode = isFlashcardsPage() ? 'flashcards' : 'quiz';
    var initialLang = app.I18n ? app.I18n.getLang() : 'en';
    setPromptLanguage(initialLang);

    if (app.I18n && typeof app.I18n.onChange === 'function') {
      app.I18n.onChange(function (lang) {
        setPromptLanguage(lang);
      });
    }

    var promptModal = app.UI.byId('ai-prompt-modal');
    var promptCloseBtn = app.UI.byId('modal-prompt-close');
    var copyBtn = app.UI.byId('copy-prompt-btn');
    var copyTopBtn = app.UI.byId('copy-prompt-top-btn');
    var downloadSampleBtn = app.UI.byId('download-sample-csv-btn');
    var langTabs = app.UI.byId('prompt-lang-tabs');
    var modeTabs = app.UI.byId('prompt-mode-tabs');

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

      document.addEventListener('click', function (event) {
        if (agentDropdown && !agentDropdown.contains(event.target)) {
          setAgentMenuOpen(false);
        }
      });
    }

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
    if (downloadSampleBtn) {
      downloadSampleBtn.addEventListener('click', downloadSampleCsv);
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

    document.addEventListener('keydown', function (event) {
      if (event.key !== 'Escape') {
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
    });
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
    return isPromptOpen() || isConfirmOpen();
  }

  function openPromptModal() {
    var modal = app.UI.byId('ai-prompt-modal');
    if (!modal) {
      return;
    }
    lastFocusedElement = document.activeElement;
    modal.hidden = false;
    modal.classList.remove('is-hidden');

    var copyBtn = app.UI.byId('copy-prompt-btn');
    if (copyBtn) {
      copyBtn.focus();
    }
  }

  function closePromptModal() {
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

  /**
   * Triggers a client-side download of sample-quiz.csv via Blob.
   */
  function downloadSampleCsv() {
    var sample = getSampleCsvConfig();
    var blob = new Blob([sample.content], { type: 'text/csv;charset=utf-8;' });
    var url = URL.createObjectURL(blob);

    var link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', sample.filename);
    link.style.display = 'none';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);

    window.setTimeout(function () {
      URL.revokeObjectURL(url);
    }, 1000);
  }

  app.Modal = {
    init: init,
    openPromptModal: openPromptModal,
    closePromptModal: closePromptModal,
    openConfirm: openConfirm,
    closeConfirm: closeConfirm,
    isAnyOpen: isAnyOpen,
    downloadSampleCsv: downloadSampleCsv
  };
})(window.QuizApp);
