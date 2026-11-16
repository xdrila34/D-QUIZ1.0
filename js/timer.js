/**
 * js/timer.js
 * Responsibility: High-accuracy stopwatch timer based on performance.now()
 * (with Date.now() fallback) so elapsed time remains accurate even when
 * browser tabs are throttled, plus duration formatting helpers.
 * Dependencies: js/state.js
 */
(function (app) {
  'use strict';

  var startTime = null;
  var intervalId = null;
  var tickCallback = null;

  function now() {
    if (typeof performance !== 'undefined' && typeof performance.now === 'function') {
      return performance.now();
    }
    return Date.now();
  }

  function getElapsedMs() {
    if (startTime === null) {
      return 0;
    }
    return Math.max(0, now() - startTime);
  }

  /**
   * Formats milliseconds as MM:SS, or HH:MM:SS when >= 1 hour.
   *
   * @param {number} ms
   * @returns {string}
   */
  function formatDuration(ms) {
    var totalSeconds = Math.floor(Math.max(0, ms) / 1000);
    var hours = Math.floor(totalSeconds / 3600);
    var minutes = Math.floor((totalSeconds % 3600) / 60);
    var seconds = totalSeconds % 60;

    if (hours > 0) {
      return pad2(hours) + ':' + pad2(minutes) + ':' + pad2(seconds);
    }
    return pad2(minutes) + ':' + pad2(seconds);
  }

  /**
   * Formats average time per question cleanly (e.g. "4.2s" or "1m 12s").
   *
   * @param {number} ms
   * @returns {string}
   */
  function formatAverage(ms) {
    var safeMs = Math.max(0, ms);
    var seconds = safeMs / 1000;
    if (seconds < 60) {
      return seconds.toFixed(1) + 's';
    }
    var wholeSeconds = Math.round(seconds);
    var mins = Math.floor(wholeSeconds / 60);
    var secs = wholeSeconds % 60;
    return mins + 'm ' + pad2(secs) + 's';
  }

  function pad2(num) {
    return num < 10 ? '0' + num : String(num);
  }

  /**
   * Starts the stopwatch from zero and invokes onTick(formatted, elapsedMs).
   *
   * @param {Function} onTick
   */
  function start(onTick) {
    stop();
    startTime = now();
    tickCallback = typeof onTick === 'function' ? onTick : null;

    if (tickCallback) {
      tickCallback(formatDuration(0), 0);
    }

    intervalId = window.setInterval(function () {
      var elapsed = getElapsedMs();
      if (tickCallback) {
        tickCallback(formatDuration(elapsed), elapsed);
      }
    }, 250);
  }

  /**
   * Stops the stopwatch immediately and returns total elapsed milliseconds.
   *
   * @returns {number}
   */
  function stop() {
    var elapsed = getElapsedMs();
    if (intervalId !== null) {
      window.clearInterval(intervalId);
      intervalId = null;
    }
    startTime = null;
    tickCallback = null;
    return elapsed;
  }

  /**
   * Resets the stopwatch without starting it.
   */
  function reset() {
    stop();
  }

  app.Timer = {
    start: start,
    stop: stop,
    reset: reset,
    getElapsedMs: getElapsedMs,
    formatDuration: formatDuration,
    formatAverage: formatAverage
  };
})(window.QuizApp);
