/**
 * js/theme.js
 * Responsibility: Applies saved/system Light or Dark theme and saved language
 * before first paint, and controls the bottom-right Gear Settings popover
 * (Theme: Light/Dark + Language: English/Shqip).
 * Dependencies: None (gracefully integrates with window.QuizApp.I18n once loaded).
 */
(function (global) {
  'use strict';

  var THEME_KEY = 'csv_quiz_maker_theme';
  var LANG_KEY = 'csv_quiz_maker_lang';
  var GEAR_HINT_DELAY_MS = 10000;
  var GEAR_HINT_DURATION_MS = 3000;
  var app = (global.QuizApp = global.QuizApp || {});
  var gearHintTimer = null;
  var gearHintHideTimer = null;
  var gearHintDismissedSession = false;

  function readStorage(key) {
    try {
      return global.localStorage ? global.localStorage.getItem(key) : null;
    } catch (err) {
      return null;
    }
  }

  function writeStorage(key, value) {
    try {
      if (global.localStorage) {
        global.localStorage.setItem(key, value);
      }
    } catch (err) {
      // Ignore storage restrictions
    }
  }

  function readSavedTheme() {
    var saved = readStorage(THEME_KEY);
    if (saved === 'dark' || saved === 'light') {
      return saved;
    }
    return 'dark';
  }

  function readSavedLang() {
    var saved = readStorage(LANG_KEY);
    return saved === 'sq' ? 'sq' : 'en';
  }

  function getTheme() {
    return document.documentElement.getAttribute('data-theme') === 'light' ? 'light' : 'dark';
  }

  function applyTheme(theme) {
    var resolved = theme === 'light' ? 'light' : 'dark';
    document.documentElement.setAttribute('data-theme', resolved);
    writeStorage(THEME_KEY, resolved);
    syncSettingsUI();
    return resolved;
  }

  function toggleTheme() {
    return applyTheme(getTheme() === 'dark' ? 'light' : 'dark');
  }

  function cancelGearHintTimer() {
    if (gearHintTimer !== null) {
      global.clearTimeout(gearHintTimer);
      gearHintTimer = null;
    }
    if (gearHintHideTimer !== null) {
      global.clearTimeout(gearHintHideTimer);
      gearHintHideTimer = null;
    }
  }

  function dismissGearHint() {
    cancelGearHintTimer();
    gearHintDismissedSession = true;
    var existing = document.getElementById('settings-hint-bubble');
    if (existing && existing.parentNode) {
      existing.parentNode.removeChild(existing);
    }
  }

  function translateText(key, fallback) {
    if (app.I18n && typeof app.I18n.t === 'function') {
      var val = app.I18n.t(key);
      if (val && val !== key) {
        return val;
      }
    }
    return fallback;
  }

  function showGearHint() {
    gearHintTimer = null;
    if (gearHintDismissedSession || isPopoverOpen()) {
      return;
    }

    var widget = document.getElementById('settings-widget');
    var fab = document.getElementById('settings-fab-btn');
    if (!widget || !fab || document.getElementById('settings-hint-bubble')) {
      return;
    }

    var bubble = document.createElement('div');
    bubble.id = 'settings-hint-bubble';
    bubble.className = 'settings-hint-bubble';
    bubble.setAttribute('role', 'status');
    bubble.setAttribute('aria-live', 'polite');

    var header = document.createElement('div');
    header.className = 'settings-hint-header';

    var title = document.createElement('span');
    title.className = 'settings-hint-title';
    title.setAttribute('data-i18n', 'settings_hint_title');
    title.textContent = translateText('settings_hint_title', 'Theme & Language');

    var closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.id = 'settings-hint-close';
    closeBtn.className = 'settings-hint-close';
    closeBtn.setAttribute('aria-label', translateText('settings_hint_close', 'Dismiss tip'));
    closeBtn.textContent = '\u00d7';
    closeBtn.addEventListener('click', function (event) {
      event.stopPropagation();
      dismissGearHint();
    });

    header.appendChild(title);
    header.appendChild(closeBtn);

    var text = document.createElement('p');
    text.className = 'settings-hint-text';
    text.setAttribute('data-i18n', 'settings_hint_body');
    text.textContent = translateText(
      'settings_hint_body',
      'Use this settings tab anytime to switch between Dark and Light mode or change the language (English / Shqip).'
    );

    bubble.appendChild(header);
    bubble.appendChild(text);

    widget.insertBefore(bubble, fab);

    if (app.I18n && typeof app.I18n.applyDomTranslations === 'function') {
      app.I18n.applyDomTranslations();
    }

    gearHintHideTimer = global.setTimeout(dismissGearHint, GEAR_HINT_DURATION_MS);
  }

  function scheduleGearHint() {
    if (gearHintDismissedSession || gearHintTimer !== null || document.getElementById('settings-hint-bubble')) {
      return;
    }
    var widget = document.getElementById('settings-widget');
    var fab = document.getElementById('settings-fab-btn');
    if (!widget || !fab) {
      return;
    }
    gearHintTimer = global.setTimeout(showGearHint, GEAR_HINT_DELAY_MS);
  }

  function isPopoverOpen() {
    var popover = document.getElementById('settings-popover');
    return Boolean(popover && !popover.classList.contains('is-hidden'));
  }

  function openPopover() {
    var popover = document.getElementById('settings-popover');
    var fab = document.getElementById('settings-fab-btn');
    if (!popover || !fab) {
      return;
    }
    dismissGearHint();
    popover.hidden = false;
    popover.classList.remove('is-hidden');
    fab.setAttribute('aria-expanded', 'true');
    fab.classList.add('is-open');
  }

  function closePopover() {
    var popover = document.getElementById('settings-popover');
    var fab = document.getElementById('settings-fab-btn');
    if (!popover || !fab) {
      return;
    }
    popover.classList.add('is-hidden');
    popover.hidden = true;
    fab.setAttribute('aria-expanded', 'false');
    fab.classList.remove('is-open');
  }

  function togglePopover() {
    if (isPopoverOpen()) {
      closePopover();
    } else {
      openPopover();
    }
  }

  function syncSettingsUI() {
    var theme = getTheme();
    var themeButtons = document.querySelectorAll('[data-theme-choice]');
    for (var i = 0; i < themeButtons.length; i++) {
      var btn = themeButtons[i];
      var isActive = btn.getAttribute('data-theme-choice') === theme;
      btn.classList.toggle('is-active', isActive);
      btn.setAttribute('aria-pressed', isActive ? 'true' : 'false');
    }

    var lang = app.I18n ? app.I18n.getLang() : readSavedLang();
    var langButtons = document.querySelectorAll('[data-lang-choice]');
    for (var j = 0; j < langButtons.length; j++) {
      var lbtn = langButtons[j];
      var lActive = lbtn.getAttribute('data-lang-choice') === lang;
      lbtn.classList.toggle('is-active', lActive);
      lbtn.setAttribute('aria-pressed', lActive ? 'true' : 'false');
    }

    var hintCloseBtn = document.getElementById('settings-hint-close');
    if (hintCloseBtn) {
      hintCloseBtn.setAttribute('aria-label', translateText('settings_hint_close', 'Dismiss tip'));
    }
  }

  function init() {
    var resolvedTheme = readSavedTheme();
    document.documentElement.setAttribute('data-theme', resolvedTheme);
    syncSettingsUI();

    var fab = document.getElementById('settings-fab-btn');
    var widget = document.getElementById('settings-widget');
    if (fab && !fab.getAttribute('data-settings-wired')) {
      fab.setAttribute('data-settings-wired', 'true');
      fab.addEventListener('click', function (event) {
        event.stopPropagation();
        togglePopover();
      });
    }

    var themeButtons = document.querySelectorAll('[data-theme-choice]');
    for (var i = 0; i < themeButtons.length; i++) {
      (function (btn) {
        if (!btn.getAttribute('data-theme-wired')) {
          btn.setAttribute('data-theme-wired', 'true');
          btn.addEventListener('click', function () {
            applyTheme(btn.getAttribute('data-theme-choice'));
          });
        }
      })(themeButtons[i]);
    }

    var langButtons = document.querySelectorAll('[data-lang-choice]');
    for (var j = 0; j < langButtons.length; j++) {
      (function (btn) {
        if (!btn.getAttribute('data-lang-wired')) {
          btn.setAttribute('data-lang-wired', 'true');
          btn.addEventListener('click', function () {
            var nextLang = btn.getAttribute('data-lang-choice');
            if (app.I18n) {
              app.I18n.setLang(nextLang);
            } else {
              writeStorage(LANG_KEY, nextLang === 'sq' ? 'sq' : 'en');
              document.documentElement.setAttribute('lang', nextLang === 'sq' ? 'sq' : 'en');
            }
            syncSettingsUI();
          });
        }
      })(langButtons[j]);
    }

    if (!document.documentElement.getAttribute('data-settings-doc-wired')) {
      document.documentElement.setAttribute('data-settings-doc-wired', 'true');
      document.addEventListener('click', function (event) {
        if (!isPopoverOpen()) {
          return;
        }
        if (widget && !widget.contains(event.target)) {
          closePopover();
        }
      });
      document.addEventListener('keydown', function (event) {
        if (event.key === 'Escape') {
          if (isPopoverOpen()) {
            closePopover();
            if (fab) {
              fab.focus();
            }
          } else if (document.getElementById('settings-hint-bubble')) {
            dismissGearHint();
          }
        }
      });
    }

    scheduleGearHint();
  }

  // Apply immediately in <head> before paint
  document.documentElement.setAttribute('data-theme', readSavedTheme());
  document.documentElement.setAttribute('lang', readSavedLang());

  app.Theme = {
    init: init,
    apply: applyTheme,
    get: getTheme,
    toggle: toggleTheme,
    syncSettingsUI: syncSettingsUI,
    closePopover: closePopover,
    dismissGearHint: dismissGearHint
  };
})(window);
