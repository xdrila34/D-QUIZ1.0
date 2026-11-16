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
  var app = (global.QuizApp = global.QuizApp || {});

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
    if (global.matchMedia && global.matchMedia('(prefers-color-scheme: dark)').matches) {
      return 'dark';
    }
    return 'light';
  }

  function readSavedLang() {
    var saved = readStorage(LANG_KEY);
    return saved === 'sq' ? 'sq' : 'en';
  }

  function getTheme() {
    return document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light';
  }

  function applyTheme(theme) {
    var resolved = theme === 'dark' ? 'dark' : 'light';
    document.documentElement.setAttribute('data-theme', resolved);
    writeStorage(THEME_KEY, resolved);
    syncSettingsUI();
    return resolved;
  }

  function toggleTheme() {
    return applyTheme(getTheme() === 'dark' ? 'light' : 'dark');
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
  }

  function init() {
    applyTheme(document.documentElement.getAttribute('data-theme') || readSavedTheme());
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
        if (event.key === 'Escape' && isPopoverOpen()) {
          closePopover();
          if (fab) {
            fab.focus();
          }
        }
      });
    }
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
    closePopover: closePopover
  };
})(window);
