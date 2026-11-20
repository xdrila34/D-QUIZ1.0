/**
 * js/theme.js
 * Responsibility: Applies saved Light or Dark theme (defaulting to Dark by itself)
 * and saved language before first paint, and controls the footer Theme selector
 * and navbar Language dropdown menu.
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
    if (saved === 'light' || saved === 'dark') {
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

  function isLangMenuOpen() {
    var menu = document.getElementById('nav-lang-menu');
    return Boolean(menu && !menu.classList.contains('is-hidden'));
  }

  function openLangMenu() {
    var menu = document.getElementById('nav-lang-menu');
    var btn = document.getElementById('nav-lang-btn');
    if (!menu || !btn) {
      return;
    }
    menu.hidden = false;
    menu.classList.remove('is-hidden');
    btn.setAttribute('aria-expanded', 'true');
    btn.classList.add('is-open');
  }

  function closeLangMenu() {
    var menu = document.getElementById('nav-lang-menu');
    var btn = document.getElementById('nav-lang-btn');
    if (!menu || !btn) {
      return;
    }
    menu.classList.add('is-hidden');
    menu.hidden = true;
    btn.setAttribute('aria-expanded', 'false');
    btn.classList.remove('is-open');
  }

  function toggleLangMenu() {
    if (isLangMenuOpen()) {
      closeLangMenu();
    } else {
      openLangMenu();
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
    var activeOptionFlag = null;
    for (var j = 0; j < langButtons.length; j++) {
      var lbtn = langButtons[j];
      var lActive = lbtn.getAttribute('data-lang-choice') === lang;
      lbtn.classList.toggle('is-active', lActive);
      if (lbtn.getAttribute('role') === 'menuitemradio') {
        lbtn.setAttribute('aria-checked', lActive ? 'true' : 'false');
      } else {
        lbtn.setAttribute('aria-pressed', lActive ? 'true' : 'false');
      }
      if (lActive) {
        activeOptionFlag = lbtn.querySelector('.flag-icon svg');
      }
    }

    var activeLabel = document.getElementById('nav-lang-active-label');
    if (activeLabel) {
      activeLabel.setAttribute('data-i18n', lang === 'sq' ? 'lang_abbr_sq' : 'lang_abbr_en');
      activeLabel.textContent = lang === 'sq' ? 'ALB' : 'ENG';
    }

    var activeFlagSlot = document.getElementById('nav-lang-active-flag');
    if (activeFlagSlot && activeOptionFlag) {
      while (activeFlagSlot.firstChild) {
        activeFlagSlot.removeChild(activeFlagSlot.firstChild);
      }
      var clonedSvg = activeOptionFlag.cloneNode(true);
      clonedSvg.setAttribute('width', '18');
      clonedSvg.setAttribute('height', '12');
      activeFlagSlot.appendChild(clonedSvg);
    }
  }

  function init() {
    var resolvedTheme = readSavedTheme();
    document.documentElement.setAttribute('data-theme', resolvedTheme);
    syncSettingsUI();

    var langBtn = document.getElementById('nav-lang-btn');
    var langDropdown = document.getElementById('nav-lang-dropdown');
    if (langBtn && !langBtn.getAttribute('data-lang-dropdown-wired')) {
      langBtn.setAttribute('data-lang-dropdown-wired', 'true');
      langBtn.addEventListener('click', function (event) {
        event.stopPropagation();
        toggleLangMenu();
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
            closeLangMenu();
          });
        }
      })(langButtons[j]);
    }

    if (!document.documentElement.getAttribute('data-lang-doc-wired')) {
      document.documentElement.setAttribute('data-lang-doc-wired', 'true');
      document.addEventListener('click', function (event) {
        if (!isLangMenuOpen()) {
          return;
        }
        var currentDropdown = document.getElementById('nav-lang-dropdown') || langDropdown;
        if (currentDropdown && !currentDropdown.contains(event.target)) {
          closeLangMenu();
        }
      });
      document.addEventListener('keydown', function (event) {
        if (event.key === 'Escape' && isLangMenuOpen()) {
          closeLangMenu();
          var currentBtn = document.getElementById('nav-lang-btn');
          if (currentBtn) {
            currentBtn.focus();
          }
        }
      });
    }
  }

  // Apply immediately in <head> before paint (defaults to dark theme by itself)
  document.documentElement.setAttribute('data-theme', readSavedTheme());
  document.documentElement.setAttribute('lang', readSavedLang());

  app.Theme = {
    init: init,
    apply: applyTheme,
    get: getTheme,
    toggle: toggleTheme,
    syncSettingsUI: syncSettingsUI,
    closeLangMenu: closeLangMenu
  };
})(window);
