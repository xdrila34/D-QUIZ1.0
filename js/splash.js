/**
 * js/splash.js
 * Responsibility: Displays a theme-aware animated brand splash screen when
 * the website starts or refreshes, with zero flash of unstyled content,
 * instant click/keyboard skip, prefers-reduced-motion support, and smart
 * internal-link detection so navigating between pages stays instantaneous.
 * Dependencies: Loaded synchronously in <head> right after js/theme.js.
 */
(function (global) {
  'use strict';

  var INTERNAL_NAV_KEY = 'quizzard_internal_nav_ts';
  var INTERNAL_NAV_WINDOW_MS = 5000;
  var HOLD_DURATION_MS = 2950;
  var REDUCED_DURATION_MS = 820;
  var EXIT_DURATION_MS = 520;
  var IMAGE_WAIT_CAP_MS = 320;
  var PLAY_FAILSAFE_MS = 4600;

  var ASSETS = {
    icon: {
      src: 'assets/aistudio/quizzard_icon_ef4b3154.png',
      fallback: 'public/assets/aistudio/quizzard_icon_ef4b3154.png'
    },
    wordmarkLight: {
      src: 'assets/aistudio/2quizzard-d_f2d07bfd.png',
      fallback: 'public/assets/aistudio/2quizzard-d_f2d07bfd.png'
    },
    wordmarkDark: {
      src: 'assets/aistudio/2quizzard-w_2ed8ea64.png',
      fallback: 'public/assets/aistudio/2quizzard-w_2ed8ea64.png'
    }
  };

  var TAGLINES = {
    en: 'Quizzes & Flashcards from CSV',
    sq: 'Kuize & Kartela nga CSV'
  };

  var app = (global.QuizApp = global.QuizApp || {});
  var activeOverlay = null;
  var activeCleanup = null;

  function readSession(key) {
    try {
      return global.sessionStorage ? global.sessionStorage.getItem(key) : null;
    } catch (err) {
      return null;
    }
  }

  function writeSession(key, value) {
    try {
      if (global.sessionStorage) {
        global.sessionStorage.setItem(key, value);
      }
    } catch (err) {
      // Ignore restricted storage contexts
    }
  }

  function removeSession(key) {
    try {
      if (global.sessionStorage) {
        global.sessionStorage.removeItem(key);
      }
    } catch (err) {
      // Ignore restricted storage contexts
    }
  }

  function getNavType() {
    try {
      if (global.performance && typeof global.performance.getEntriesByType === 'function') {
        var entries = global.performance.getEntriesByType('navigation');
        if (entries && entries.length > 0 && entries[0].type) {
          return entries[0].type;
        }
      }
    } catch (err) {
      // Fallback safely
    }
    return 'navigate';
  }

  function hasForceParam() {
    try {
      var search = (global.location && global.location.search) || '';
      return /(?:^\?|&)splash=1(?:&|$)/.test(search);
    } catch (err) {
      return false;
    }
  }

  function prefersReducedMotion() {
    try {
      return Boolean(
        global.matchMedia && global.matchMedia('(prefers-reduced-motion: reduce)').matches
      );
    } catch (err) {
      return false;
    }
  }

  function isRecentInternalLinkClick() {
    var raw = readSession(INTERNAL_NAV_KEY);
    removeSession(INTERNAL_NAV_KEY);
    if (!raw) {
      return false;
    }
    var ts = parseInt(raw, 10);
    if (isNaN(ts)) {
      return false;
    }
    return Date.now() - ts >= 0 && Date.now() - ts <= INTERNAL_NAV_WINDOW_MS;
  }

  function isSameOriginReferrer() {
    try {
      if (!document.referrer || !global.location || !global.location.origin) {
        return false;
      }
      if (global.location.origin === 'null') {
        return false;
      }
      var refUrl = new URL(document.referrer);
      return refUrl.origin === global.location.origin;
    } catch (err) {
      return false;
    }
  }

  function shouldShowSplash() {
    if (hasForceParam()) {
      return true;
    }

    var navType = getNavType();
    var clickedInternalLink = isRecentInternalLinkClick();

    // Always play on explicit browser reload/refresh
    if (navType === 'reload') {
      return true;
    }

    // Skip on browser Back/Forward history traversal
    if (navType === 'back_forward') {
      return false;
    }

    // Skip when moving between pages via an internal link on this site
    if (clickedInternalLink || isSameOriginReferrer()) {
      return false;
    }

    // Otherwise (first visit, direct URL entry, bookmark, external referrer,
    // or preview iframe load) play the splash screen
    return true;
  }

  function wireInternalLinkTracker() {
    document.addEventListener(
      'click',
      function (event) {
        if (event.defaultPrevented || event.button !== 0) {
          return;
        }
        if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
          return;
        }
        var target = event.target;
        var anchor = target && typeof target.closest === 'function' ? target.closest('a[href]') : null;
        if (!anchor) {
          return;
        }
        var href = anchor.getAttribute('href');
        if (!href || href.charAt(0) === '#' || anchor.target === '_blank' || anchor.hasAttribute('download')) {
          return;
        }
        try {
          var dest = new URL(anchor.href, global.location.href);
          if (dest.origin === global.location.origin) {
            writeSession(INTERNAL_NAV_KEY, String(Date.now()));
          }
        } catch (err) {
          // Ignore malformed href
        }
      },
      true
    );
  }

  function getActiveLang() {
    return document.documentElement.getAttribute('lang') === 'sq' ? 'sq' : 'en';
  }

  function getActiveTheme() {
    return document.documentElement.getAttribute('data-theme') === 'light' ? 'light' : 'dark';
  }

  function preloadImage(asset) {
    return new Promise(function (resolve) {
      var img = new Image();
      var triedFallback = false;
      img.onload = function () {
        resolve(true);
      };
      img.onerror = function () {
        if (!triedFallback && asset.fallback && img.src.indexOf(asset.fallback) === -1) {
          triedFallback = true;
          img.src = asset.fallback;
          return;
        }
        resolve(false);
      };
      img.src = asset.src;
    });
  }

  function attachFallbackHandler(imgEl, fallbackSrc) {
    imgEl.addEventListener('error', function () {
      if (imgEl.getAttribute('data-splash-fallback-used') === '1') {
        imgEl.classList.add('is-broken');
        return;
      }
      imgEl.setAttribute('data-splash-fallback-used', '1');
      imgEl.src = fallbackSrc;
    });
  }

  function createSplashDom() {
    var lang = getActiveLang();
    var overlay = document.createElement('div');
    overlay.id = 'quizzard-splash';
    overlay.className = 'quizzard-splash';
    overlay.setAttribute('role', 'status');
    overlay.setAttribute('aria-live', 'polite');
    overlay.setAttribute('aria-label', 'QUIZZARD by D.L');

    // Ambient radial glow backdrop
    var glow = document.createElement('div');
    glow.className = 'splash-ambient-glow';
    glow.setAttribute('aria-hidden', 'true');
    overlay.appendChild(glow);

    // Center animation stage
    var stage = document.createElement('div');
    stage.className = 'splash-stage';

    // Subtle rising geometric motes (6 compositor-only particles)
    var motes = document.createElement('div');
    motes.className = 'splash-motes';
    motes.setAttribute('aria-hidden', 'true');
    for (var i = 1; i <= 6; i++) {
      var mote = document.createElement('span');
      mote.className = 'splash-mote splash-mote--' + i;
      motes.appendChild(mote);
    }
    stage.appendChild(motes);

    // Phase 1: Iconic Quizzard Q-Hat Crest with expanding hairline rings
    var crestPhase = document.createElement('div');
    crestPhase.className = 'splash-crest-phase';
    crestPhase.setAttribute('aria-hidden', 'true');

    var ringOuter = document.createElement('span');
    ringOuter.className = 'splash-ring splash-ring--outer';
    crestPhase.appendChild(ringOuter);

    var ringInner = document.createElement('span');
    ringInner.className = 'splash-ring splash-ring--inner';
    crestPhase.appendChild(ringInner);

    var iconWrap = document.createElement('div');
    iconWrap.className = 'splash-icon-frame';

    var iconImg = document.createElement('img');
    iconImg.src = ASSETS.icon.src;
    iconImg.setAttribute('data-file-fallback', ASSETS.icon.fallback);
    iconImg.alt = 'Quizzard Icon';
    iconImg.className = 'splash-icon-img';
    iconImg.width = 116;
    iconImg.height = 116;
    iconImg.decoding = 'async';
    iconImg.setAttribute('referrerpolicy', 'no-referrer');
    attachFallbackHandler(iconImg, ASSETS.icon.fallback);
    iconWrap.appendChild(iconImg);

    crestPhase.appendChild(iconWrap);
    stage.appendChild(crestPhase);

    // Phase 2: Full stacked Quizzard BY D.L Wordmark (Light & Dark variants)
    var wordmarkPhase = document.createElement('div');
    wordmarkPhase.className = 'splash-wordmark-phase';

    var wordmarkWrap = document.createElement('div');
    wordmarkWrap.className = 'splash-wordmark-wrap';

    var lightImg = document.createElement('img');
    lightImg.src = ASSETS.wordmarkLight.src;
    lightImg.setAttribute('data-file-fallback', ASSETS.wordmarkLight.fallback);
    lightImg.alt = 'Quizzard by D.L';
    lightImg.className = 'splash-wordmark-img logo-for-light';
    lightImg.width = 1920;
    lightImg.height = 720;
    lightImg.decoding = 'async';
    lightImg.setAttribute('referrerpolicy', 'no-referrer');
    attachFallbackHandler(lightImg, ASSETS.wordmarkLight.fallback);

    var darkImg = document.createElement('img');
    darkImg.src = ASSETS.wordmarkDark.src;
    darkImg.setAttribute('data-file-fallback', ASSETS.wordmarkDark.fallback);
    darkImg.alt = 'Quizzard by D.L';
    darkImg.className = 'splash-wordmark-img logo-for-dark';
    darkImg.width = 1920;
    darkImg.height = 720;
    darkImg.decoding = 'async';
    darkImg.setAttribute('referrerpolicy', 'no-referrer');
    attachFallbackHandler(darkImg, ASSETS.wordmarkDark.fallback);

    var sheen = document.createElement('span');
    sheen.className = 'splash-wordmark-sheen';
    sheen.setAttribute('aria-hidden', 'true');

    wordmarkWrap.appendChild(lightImg);
    wordmarkWrap.appendChild(darkImg);
    wordmarkWrap.appendChild(sheen);
    wordmarkPhase.appendChild(wordmarkWrap);

    var tagline = document.createElement('p');
    tagline.className = 'splash-tagline';
    tagline.textContent = TAGLINES[lang] || TAGLINES.en;
    wordmarkPhase.appendChild(tagline);

    var progressTrack = document.createElement('div');
    progressTrack.className = 'splash-progress-track';
    progressTrack.setAttribute('aria-hidden', 'true');
    var progressFill = document.createElement('span');
    progressFill.className = 'splash-progress-fill';
    progressTrack.appendChild(progressFill);
    wordmarkPhase.appendChild(progressTrack);

    stage.appendChild(wordmarkPhase);
    overlay.appendChild(stage);

    return overlay;
  }

  function removeRootClasses() {
    document.documentElement.classList.remove('is-splash-pending');
    document.documentElement.classList.remove('is-splash-active');
  }

  function waitUntilVisible(callback) {
    if (!document.visibilityState || document.visibilityState === 'visible') {
      callback();
      return function () {};
    }
    function onVisibility() {
      if (document.visibilityState === 'visible') {
        document.removeEventListener('visibilitychange', onVisibility);
        callback();
      }
    }
    document.addEventListener('visibilitychange', onVisibility);
    return function () {
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }

  function launchSplash() {
    if (activeCleanup) {
      activeCleanup(true);
    }

    var reduced = prefersReducedMotion();
    var holdMs = reduced ? REDUCED_DURATION_MS : HOLD_DURATION_MS;
    var exitMs = reduced ? 240 : EXIT_DURATION_MS;
    var dismissed = false;
    var started = false;
    var holdTimer = null;
    var exitTimer = null;
    var failsafeTimer = null;
    var cancelVisibilityWait = null;

    var overlay = createSplashDom();
    activeOverlay = overlay;

    if (document.body.firstChild) {
      document.body.insertBefore(overlay, document.body.firstChild);
    } else {
      document.body.appendChild(overlay);
    }

    // Overlay is now mounted over the viewport; release pre-body cover pseudo-element
    document.documentElement.classList.remove('is-splash-pending');
    document.documentElement.classList.add('is-splash-active');

    function finalize() {
      if (cancelVisibilityWait) {
        cancelVisibilityWait();
        cancelVisibilityWait = null;
      }
      if (holdTimer) {
        clearTimeout(holdTimer);
        holdTimer = null;
      }
      if (exitTimer) {
        clearTimeout(exitTimer);
        exitTimer = null;
      }
      if (failsafeTimer) {
        clearTimeout(failsafeTimer);
        failsafeTimer = null;
      }
      document.removeEventListener('keydown', onKeyDown, true);
      if (overlay && overlay.parentNode) {
        overlay.parentNode.removeChild(overlay);
      }
      if (activeOverlay === overlay) {
        activeOverlay = null;
      }
      activeCleanup = null;
      removeRootClasses();
    }

    function dismiss(immediate) {
      if (dismissed) {
        return;
      }
      dismissed = true;
      if (cancelVisibilityWait) {
        cancelVisibilityWait();
        cancelVisibilityWait = null;
      }
      if (holdTimer) {
        clearTimeout(holdTimer);
        holdTimer = null;
      }
      if (immediate) {
        finalize();
        return;
      }
      overlay.classList.add('is-leaving');
      exitTimer = setTimeout(finalize, exitMs);
    }

    function onKeyDown(event) {
      if (
        event.key === 'Escape' ||
        event.key === 'Enter' ||
        event.key === ' ' ||
        event.code === 'Space'
      ) {
        event.preventDefault();
        dismiss(false);
      }
    }

    overlay.addEventListener('click', function () {
      dismiss(false);
    });
    document.addEventListener('keydown', onKeyDown, true);
    activeCleanup = dismiss;

    function startAnimation() {
      if (dismissed || started) {
        return;
      }
      started = true;
      // Force layout flush so CSS transitions/keyframes always begin cleanly at 0%
      void overlay.offsetWidth;
      overlay.classList.add('is-playing');
      holdTimer = setTimeout(function () {
        dismiss(false);
      }, holdMs);
      failsafeTimer = setTimeout(function () {
        dismiss(true);
      }, PLAY_FAILSAFE_MS);
    }

    // Wait briefly for active theme images so animation frames stay razor-sharp
    var theme = getActiveTheme();
    var primaryWordmark = theme === 'light' ? ASSETS.wordmarkLight : ASSETS.wordmarkDark;
    var readyPromise = Promise.all([
      preloadImage(ASSETS.icon),
      preloadImage(primaryWordmark)
    ]);
    var capPromise = new Promise(function (resolve) {
      setTimeout(resolve, IMAGE_WAIT_CAP_MS);
    });

    Promise.race([readyPromise, capPromise]).then(function () {
      if (dismissed) {
        return;
      }
      cancelVisibilityWait = waitUntilVisible(function () {
        if (dismissed) {
          return;
        }
        global.requestAnimationFrame(function () {
          global.requestAnimationFrame(startAnimation);
        });
      });
    });
  }

  function boot() {
    wireInternalLinkTracker();

    if (!shouldShowSplash()) {
      removeRootClasses();
      return;
    }

    document.documentElement.classList.add('is-splash-active');
    document.documentElement.classList.add('is-splash-pending');

    // Start preloading immediately in <head> before DOMContentLoaded
    var theme = getActiveTheme();
    preloadImage(ASSETS.icon);
    preloadImage(theme === 'light' ? ASSETS.wordmarkLight : ASSETS.wordmarkDark);

    // Safety fallback if DOMContentLoaded never fires cleanly
    var preMountFailsafe = setTimeout(function () {
      if (!activeOverlay) {
        removeRootClasses();
      }
    }, PLAY_FAILSAFE_MS);

    function mountNow() {
      clearTimeout(preMountFailsafe);
      if (document.body) {
        launchSplash();
      } else {
        removeRootClasses();
      }
    }

    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', mountNow, { once: true });
    } else {
      mountNow();
    }
  }

  boot();

  app.Splash = {
    replay: function () {
      if (document.body) {
        launchSplash();
      }
    }
  };
})(window);
