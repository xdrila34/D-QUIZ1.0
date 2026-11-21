/**
 * js/hero-field.js
 * Responsibility: Interactive HTML5 <canvas> ?/! glyph field scoped strictly to
 * <section class="home-hero"> on index.html. Adapts to Light/Dark theme via
 * body background luminance, supports mouse & passive touch trails, respects
 * prefers-reduced-motion, and runs with zero external dependencies.
 */
(function () {
  'use strict';

  /* ========================================================================
     CONFIGURATION CONSTANTS (tweak appearance & feel here)
     ======================================================================== */
  var CONFIG = {
    // Pointer interaction radius in CSS pixels (hover / touch)
    radius: 85,

    // Autonomous idle motion (matches compact hover radius)
    autoRadius: 80,
    autoSpeed: 0.65,
    autoReducedMotionSpeedScale: 0.55,
    autoReturnRate: 0.9,
    autoWeight: 0.95,
    autoRepelScale: 0.9,
    autoTrailStepPx: 18,
    autoTrailStrength: 0.62,
    pointerIdleMs: 1400,

    // Glyph typography & grid spacing in CSS pixels
    fontSize: 16,
    fontFamily: '"JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace',
    cellWidth: 24,
    cellHeight: 26,
    maxDpr: 2,

    // Characters & swap threshold
    restChar: '?',
    activeChar: '!',
    swapThreshold: 0.25,

    // Motion & easing
    maxScale: 1.45,
    repelStrength: 10,
    lerpSpeed: 10, // Higher = snappier delta-time-normalized easing

    // Fast-sweep trail settings
    trailStepPx: 18,
    trailMaxInsertPerMove: 10,
    trailMaxPoints: 20,
    trailDecayPerSec: 3.2,
    trailStrength: 0.68,

    // Theme luminance detection & palettes (Light: #b45309 ? -> #724d7e effect; Dark: #724d7e ? -> #f59e0b effect)
    darkLuminanceThreshold: 0.45,
    palettes: {
      dark: {
        rest: { r: 114, g: 77, b: 126, a: 0.45 }, // #724d7e
        mid: { r: 245, g: 158, b: 11, a: 0.9 },   // #f59e0b
        peak: { r: 245, g: 158, b: 11, a: 1.0 },  // #f59e0b
        glowColor: 'rgba(245, 158, 11, 0.85)',    // #f59e0b
        glowBlurMax: 11
      },
      light: {
        rest: { r: 180, g: 83, b: 9, a: 0.26 },   // #b45309
        mid: { r: 114, g: 77, b: 126, a: 0.88 },  // #724d7e
        peak: { r: 114, g: 77, b: 126, a: 1.0 },  // #724d7e
        glowColor: 'rgba(114, 77, 126, 0.48)',    // #724d7e
        glowBlurMax: 10
      }
    }
  };

  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  function clamp(val, min, max) {
    return val < min ? min : val > max ? max : val;
  }

  function parseCssColor(colorStr) {
    if (!colorStr) {
      return null;
    }
    var match = colorStr.match(/rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)/i);
    if (!match) {
      return null;
    }
    return {
      r: parseFloat(match[1]),
      g: parseFloat(match[2]),
      b: parseFloat(match[3])
    };
  }

  function detectIsDarkTheme() {
    if (document.body && window.getComputedStyle) {
      var bg = window.getComputedStyle(document.body).backgroundColor;
      var rgb = parseCssColor(bg);
      if (rgb) {
        var luminance = (0.2126 * rgb.r + 0.7152 * rgb.g + 0.0722 * rgb.b) / 255;
        return luminance < CONFIG.darkLuminanceThreshold;
      }
    }
    return (
      document.documentElement &&
      document.documentElement.getAttribute('data-theme') === 'dark'
    );
  }

  function interpolateColor(c1, c2, t) {
    var r = Math.round(lerp(c1.r, c2.r, t));
    var g = Math.round(lerp(c1.g, c2.g, t));
    var b = Math.round(lerp(c1.b, c2.b, t));
    var a = lerp(c1.a, c2.a, t);
    return 'rgba(' + r + ',' + g + ',' + b + ',' + a.toFixed(3) + ')';
  }

  function getActiveColor(palette, intensity) {
    if (intensity <= 0.01) {
      return (
        'rgba(' +
        palette.rest.r +
        ',' +
        palette.rest.g +
        ',' +
        palette.rest.b +
        ',' +
        palette.rest.a +
        ')'
      );
    }
    if (intensity < 0.45) {
      return interpolateColor(palette.rest, palette.mid, intensity / 0.45);
    }
    return interpolateColor(palette.mid, palette.peak, (intensity - 0.45) / 0.55);
  }

  function initHeroField() {
    var canvas = document.getElementById('hero-field-canvas');
    var hero = document.querySelector('section.home-hero');
    if (!canvas || !hero || typeof canvas.getContext !== 'function') {
      return;
    }

    var ctx = canvas.getContext('2d', { alpha: true });
    if (!ctx) {
      return;
    }

    var width = 0;
    var height = 0;
    var dpr = 1;
    var cells = [];
    var trail = [];
    var isDarkTheme = detectIsDarkTheme();
    var rafId = null;
    var lastFrameTime = 0;
    var isPageVisible = document.visibilityState !== 'hidden';
    var isWindowFocused = true;
    var isHeroInView = true;

    var reducedMotionQuery = window.matchMedia
      ? window.matchMedia('(prefers-reduced-motion: reduce)')
      : null;
    var prefersReducedMotion = reducedMotionQuery ? reducedMotionQuery.matches : false;

    var pointer = {
      active: false,
      isTouch: false,
      lastMoveTime: 0,
      x: 0,
      y: 0,
      hasPrev: false,
      prevX: 0,
      prevY: 0
    };

    var auto = {
      time: 0.45,
      hasPos: false,
      x: 0,
      y: 0,
      offsetX: 0,
      offsetY: 0,
      blend: 0
    };

    function buildGrid() {
      width = hero.clientWidth;
      height = hero.clientHeight;
      if (width <= 0 || height <= 0) {
        cells = [];
        return;
      }

      dpr = Math.min(window.devicePixelRatio || 1, CONFIG.maxDpr);
      canvas.width = Math.max(1, Math.round(width * dpr));
      canvas.height = Math.max(1, Math.round(height * dpr));

      var cols = Math.max(1, Math.floor(width / CONFIG.cellWidth));
      var rows = Math.max(1, Math.floor(height / CONFIG.cellHeight));
      var offsetX = (width - (cols - 1) * CONFIG.cellWidth) * 0.5;
      var offsetY = (height - (rows - 1) * CONFIG.cellHeight) * 0.5;

      var nextCells = [];
      for (var row = 0; row < rows; row++) {
        var cy = offsetY + row * CONFIG.cellHeight;
        for (var col = 0; col < cols; col++) {
          var cx = offsetX + col * CONFIG.cellWidth;
          nextCells.push({
            x: cx,
            y: cy,
            intensity: 0,
            dx: 0,
            dy: 0
          });
        }
      }
      cells = nextCells;
    }

    function pushTrailPoint(x, y, radius, strength, repelScale) {
      trail.push({
        x: x,
        y: y,
        life: 1.0,
        radius: radius,
        strength: strength,
        repelScale: repelScale
      });
      if (trail.length > CONFIG.trailMaxPoints) {
        trail.splice(0, trail.length - CONFIG.trailMaxPoints);
      }
    }

    function updatePointerFromClient(clientX, clientY, withTrail, isTouch) {
      var rect = canvas.getBoundingClientRect();
      if (!rect || rect.width <= 0 || rect.height <= 0) {
        return;
      }

      var x = clientX - rect.left;
      var y = clientY - rect.top;
      var isInside =
        x >= 0 &&
        x <= rect.width &&
        y >= 0 &&
        y <= rect.height;

      if (!isInside) {
        clearPointer();
        return;
      }

      if (withTrail && pointer.active && pointer.hasPrev) {
        var distX = x - pointer.prevX;
        var distY = y - pointer.prevY;
        var dist = Math.sqrt(distX * distX + distY * distY);
        if (dist > CONFIG.trailStepPx && dist <= CONFIG.radius * 3.5) {
          var steps = Math.min(
            CONFIG.trailMaxInsertPerMove,
            Math.floor(dist / CONFIG.trailStepPx)
          );
          for (var i = 1; i <= steps; i++) {
            var frac = i / (steps + 1);
            pushTrailPoint(
              pointer.prevX + distX * frac,
              pointer.prevY + distY * frac,
              CONFIG.radius,
              CONFIG.trailStrength,
              1.0
            );
          }
        }
      }

      pointer.active = true;
      pointer.isTouch = Boolean(isTouch);
      pointer.lastMoveTime = window.performance && window.performance.now ? window.performance.now() : Date.now();
      pointer.x = x;
      pointer.y = y;
      pointer.hasPrev = true;
      pointer.prevX = x;
      pointer.prevY = y;
      auto.hasPos = false;
      auto.blend = 0;
      auto.offsetX = 0;
      auto.offsetY = 0;

      scheduleFrame();
    }

    function getAutonomousBasePos(t) {
      var padX = Math.min(width * 0.14, 120);
      var padY = Math.min(height * 0.16, 90);
      var cx = width * 0.5;
      var cy = height * 0.5;
      var spanX = Math.max(40, width * 0.5 - padX);
      var spanY = Math.max(30, height * 0.5 - padY);

      return {
        x: cx + Math.sin(t) * spanX * 0.82 + Math.sin(t * 2.1 + 0.7) * spanX * 0.18,
        y: cy + Math.sin(t * 1.45 + 1.1) * spanY * 0.78 + Math.cos(t * 0.7) * spanY * 0.22
      };
    }

    function clearPointer() {
      if (!pointer.active && !pointer.hasPrev) {
        return;
      }

      if (pointer.active && width > 0 && height > 0) {
        var lastX = clamp(pointer.x, 0, width);
        var lastY = clamp(pointer.y, 0, height);
        var base = getAutonomousBasePos(auto.time);
        auto.offsetX = lastX - base.x;
        auto.offsetY = lastY - base.y;
        auto.blend = 1.0;
        auto.x = lastX;
        auto.y = lastY;
        auto.hasPos = true;
      } else {
        auto.hasPos = false;
        auto.blend = 0;
        auto.offsetX = 0;
        auto.offsetY = 0;
      }

      pointer.active = false;
      pointer.isTouch = false;
      pointer.hasPrev = false;
      scheduleFrame();
    }

    function stepAutonomous(dt) {
      if (dt > 0) {
        var speedScale = prefersReducedMotion ? CONFIG.autoReducedMotionSpeedScale : 1;
        auto.time += dt * CONFIG.autoSpeed * speedScale;
        if (auto.blend > 0) {
          auto.blend *= Math.exp(-dt * CONFIG.autoReturnRate);
          if (auto.blend < 0.001) {
            auto.blend = 0;
            auto.offsetX = 0;
            auto.offsetY = 0;
          }
        }
      }

      var base = getAutonomousBasePos(auto.time);
      var nextX = clamp(base.x + auto.offsetX * auto.blend, 0, width);
      var nextY = clamp(base.y + auto.offsetY * auto.blend, 0, height);

      if (auto.hasPos && dt > 0) {
        var dx = nextX - auto.x;
        var dy = nextY - auto.y;
        var dist = Math.sqrt(dx * dx + dy * dy);
        if (dist >= CONFIG.autoTrailStepPx) {
          pushTrailPoint(
            auto.x,
            auto.y,
            CONFIG.autoRadius,
            CONFIG.autoTrailStrength,
            CONFIG.autoRepelScale
          );
          auto.x = nextX;
          auto.y = nextY;
        }
      } else {
        auto.x = nextX;
        auto.y = nextY;
        auto.hasPos = true;
      }

      return { x: nextX, y: nextY };
    }

    function drawFrame(now) {
      rafId = null;
      if (width <= 0 || height <= 0) {
        return;
      }

      if (!lastFrameTime) {
        lastFrameTime = now;
      }
      var dt = Math.min((now - lastFrameTime) / 1000, 0.05);
      lastFrameTime = now;

      // Decay interpolated trail points
      if (trail.length > 0 && dt > 0) {
        for (var tIdx = trail.length - 1; tIdx >= 0; tIdx--) {
          trail[tIdx].life -= dt * CONFIG.trailDecayPerSec;
          if (trail[tIdx].life <= 0.02) {
            trail.splice(tIdx, 1);
          }
        }
      }

      // If a desktop mouse cursor rests idle inside the hero, hand control smoothly back to autonomous motion
      if (pointer.active && !pointer.isTouch && pointer.lastMoveTime > 0) {
        var nowTs = window.performance && window.performance.now ? window.performance.now() : Date.now();
        if (nowTs - pointer.lastMoveTime >= CONFIG.pointerIdleMs) {
          clearPointer();
        }
      }

      var alpha = dt > 0 ? 1 - Math.exp(-CONFIG.lerpSpeed * dt) : 1;
      var palette = isDarkTheme ? CONFIG.palettes.dark : CONFIG.palettes.light;
      var isAutonomous = !pointer.active;
      var hasMotion = pointer.active || isAutonomous || trail.length > 0;

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, width, height);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';

      var activeSources = [];
      if (pointer.active) {
        activeSources.push({
          x: pointer.x,
          y: pointer.y,
          weight: 1.0,
          radius: CONFIG.radius,
          repelScale: 1.0
        });
      } else if (isAutonomous) {
        var autoPos = stepAutonomous(dt);
        activeSources.push({
          x: autoPos.x,
          y: autoPos.y,
          weight: CONFIG.autoWeight,
          radius: CONFIG.autoRadius,
          repelScale: CONFIG.autoRepelScale
        });
      }

      for (var sIdx = 0; sIdx < trail.length; sIdx++) {
        activeSources.push({
          x: trail[sIdx].x,
          y: trail[sIdx].y,
          weight: trail[sIdx].life * trail[sIdx].strength,
          radius: trail[sIdx].radius,
          repelScale: trail[sIdx].repelScale
        });
      }

      for (var i = 0; i < cells.length; i++) {
        var cell = cells[i];
        var targetIntensity = 0;
        var targetDx = 0;
        var targetDy = 0;

        for (var k = 0; k < activeSources.length; k++) {
          var src = activeSources[k];
          var srcRadius = src.radius;
          var diffX = cell.x - src.x;
          var diffY = cell.y - src.y;
          var distSq = diffX * diffX + diffY * diffY;
          if (distSq < srcRadius * srcRadius) {
            var dist = Math.sqrt(distSq);
            var falloff = Math.pow(clamp(1 - dist / srcRadius, 0, 1), 1.45) * src.weight;
            if (falloff > targetIntensity) {
              targetIntensity = falloff;
              if (!prefersReducedMotion && dist > 0.5) {
                var push = CONFIG.repelStrength * src.repelScale * falloff;
                targetDx = (diffX / dist) * push;
                targetDy = (diffY / dist) * push;
              } else {
                targetDx = 0;
                targetDy = 0;
              }
            }
          }
        }

        cell.intensity += (targetIntensity - cell.intensity) * alpha;
        cell.dx += (targetDx - cell.dx) * alpha;
        cell.dy += (targetDy - cell.dy) * alpha;

        if (
          targetIntensity === 0 &&
          cell.intensity < 0.002 &&
          Math.abs(cell.dx) < 0.05 &&
          Math.abs(cell.dy) < 0.05
        ) {
          cell.intensity = 0;
          cell.dx = 0;
          cell.dy = 0;
        } else {
          hasMotion = true;
        }

        var intensity = cell.intensity;
        var glyph = intensity >= CONFIG.swapThreshold ? CONFIG.activeChar : CONFIG.restChar;
        var scale = prefersReducedMotion ? 1 : 1 + (CONFIG.maxScale - 1) * intensity;

        ctx.save();
        ctx.translate(cell.x + cell.dx, cell.y + cell.dy);
        if (scale !== 1) {
          ctx.scale(scale, scale);
        }

        ctx.font =
          (intensity >= CONFIG.swapThreshold ? '600 ' : '500 ') +
          CONFIG.fontSize +
          'px ' +
          CONFIG.fontFamily;
        ctx.fillStyle = getActiveColor(palette, intensity);

        if (intensity > 0.04 && palette.glowBlurMax > 0) {
          ctx.shadowColor = palette.glowColor;
          ctx.shadowBlur = palette.glowBlurMax * Math.min(1, intensity * 1.25);
        } else {
          ctx.shadowBlur = 0;
        }

        ctx.fillText(glyph, 0, 0);
        ctx.restore();
      }

      if (hasMotion && canAnimate()) {
        scheduleFrame();
      } else {
        lastFrameTime = 0;
      }
    }

    function canAnimate() {
      return isPageVisible && isWindowFocused && isHeroInView;
    }

    function pauseAnimation() {
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
        rafId = null;
      }
      lastFrameTime = 0;
      hero.classList.add('is-hero-paused');
    }

    function syncAnimationState() {
      if (canAnimate()) {
        hero.classList.remove('is-hero-paused');
        scheduleFrame();
      } else {
        pauseAnimation();
      }
    }

    function scheduleFrame() {
      if (rafId === null && canAnimate()) {
        rafId = window.requestAnimationFrame(drawFrame);
      }
    }

    function refreshThemeAndDraw() {
      isDarkTheme = detectIsDarkTheme();
      scheduleFrame();
    }

    // Mouse tracking
    document.addEventListener('mousemove', function (event) {
      if (!isWindowFocused) {
        isWindowFocused = true;
        syncAnimationState();
      }
      updatePointerFromClient(event.clientX, event.clientY, true, false);
    });

    document.addEventListener('mouseleave', clearPointer);
    window.addEventListener('mouseout', function (event) {
      if (!event.relatedTarget) {
        clearPointer();
      }
    });

    window.addEventListener('blur', function () {
      clearPointer();
      isWindowFocused = false;
      syncAnimationState();
    });

    window.addEventListener('focus', function () {
      isWindowFocused = true;
      isPageVisible = document.visibilityState !== 'hidden';
      syncAnimationState();
    });

    document.addEventListener('visibilitychange', function () {
      isPageVisible = document.visibilityState !== 'hidden';
      if (!isPageVisible) {
        clearPointer();
      }
      syncAnimationState();
    });

    window.addEventListener('pagehide', function () {
      clearPointer();
      isPageVisible = false;
      syncAnimationState();
    });

    window.addEventListener('pageshow', function () {
      isPageVisible = document.visibilityState !== 'hidden';
      isWindowFocused = true;
      syncAnimationState();
    });

    document.addEventListener('freeze', function () {
      clearPointer();
      isPageVisible = false;
      syncAnimationState();
    });

    document.addEventListener('resume', function () {
      isPageVisible = document.visibilityState !== 'hidden';
      syncAnimationState();
    });

    // Pause completely while the hero section is scrolled out of the viewport
    if (typeof window.IntersectionObserver === 'function') {
      var viewObserver = new window.IntersectionObserver(
        function (entries) {
          if (!entries || !entries.length) {
            return;
          }
          isHeroInView = Boolean(entries[0].isIntersecting);
          if (!isHeroInView) {
            clearPointer();
          }
          syncAnimationState();
        },
        { threshold: 0 }
      );
      viewObserver.observe(hero);
    }

    // Passive touch tracking inside the hero
    hero.addEventListener(
      'touchstart',
      function (event) {
        if (event.touches && event.touches.length > 0) {
          updatePointerFromClient(
            event.touches[0].clientX,
            event.touches[0].clientY,
            false,
            true
          );
        }
      },
      { passive: true }
    );

    hero.addEventListener(
      'touchmove',
      function (event) {
        if (event.touches && event.touches.length > 0) {
          updatePointerFromClient(
            event.touches[0].clientX,
            event.touches[0].clientY,
            true,
            true
          );
        }
      },
      { passive: true }
    );

    hero.addEventListener('touchend', clearPointer, { passive: true });
    hero.addEventListener('touchcancel', clearPointer, { passive: true });

    // Responsive sizing with ResizeObserver
    if (typeof window.ResizeObserver === 'function') {
      var resizeObserver = new window.ResizeObserver(function () {
        buildGrid();
        scheduleFrame();
      });
      resizeObserver.observe(hero);
    } else {
      window.addEventListener('resize', function () {
        buildGrid();
        scheduleFrame();
      });
    }

    // Re-sync colors automatically when theme switches in js/theme.js
    if (typeof window.MutationObserver === 'function' && document.documentElement) {
      var themeObserver = new window.MutationObserver(function () {
        refreshThemeAndDraw();
        window.setTimeout(refreshThemeAndDraw, 170);
      });
      themeObserver.observe(document.documentElement, {
        attributes: true,
        attributeFilter: ['data-theme']
      });
    }

    if (document.body) {
      document.body.addEventListener('transitionend', function (event) {
        if (event.target === document.body && event.propertyName === 'background-color') {
          refreshThemeAndDraw();
        }
      });
    }

    if (reducedMotionQuery && typeof reducedMotionQuery.addEventListener === 'function') {
      reducedMotionQuery.addEventListener('change', function (event) {
        prefersReducedMotion = event.matches;
        scheduleFrame();
      });
    }

    // Initial layout & first paint (and once webfonts settle)
    buildGrid();
    refreshThemeAndDraw();
    if (document.fonts && document.fonts.ready && typeof document.fonts.ready.then === 'function') {
      document.fonts.ready.then(function () {
        refreshThemeAndDraw();
      });
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initHeroField);
  } else {
    initHeroField();
  }
})();
