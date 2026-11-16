/**
 * js/state.js
 * Responsibility: Initializes the shared global namespace (window.QuizApp),
 * defines application-wide constants (MAX_QUESTIONS, REQUIRED_HEADERS),
 * and holds the central mutable state object.
 * Dependencies: None (must be loaded first).
 */
(function (global) {
  'use strict';

  var QuizApp = global.QuizApp || {};

  QuizApp.CONSTANTS = {
    MAX_QUESTIONS: 50,
    MIN_QUESTIONS: 1,
    REQUIRED_HEADERS: [
      'question',
      'option_a',
      'option_b',
      'option_c',
      'option_d',
      'correct_answer',
      'explanation'
    ],
    OPTION_KEYS: ['A', 'B', 'C', 'D'],
    OPTION_COLUMNS: {
      A: 'option_a',
      B: 'option_b',
      C: 'option_c',
      D: 'option_d'
    }
  };

  QuizApp.state = {
    currentScreen: 'upload', // 'upload' | 'quiz' | 'results'
    selectedFile: null,      // { name: string, size: number } | null
    parsedQuestions: [],     // Validated original question list from CSV
    quizQuestions: [],       // Shuffled question list for active/completed attempt
    answers: [],             // Array of 'A' | 'B' | 'C' | 'D' | null
    currentIndex: 0,
    isQuizActive: false,
    elapsedMs: 0,
    activeFilter: 'all'      // 'all' | 'correct' | 'incorrect' | 'unanswered'
  };

  /**
   * Resets file and quiz session state back to initial defaults.
   */
  QuizApp.resetAllState = function () {
    QuizApp.state.selectedFile = null;
    QuizApp.state.parsedQuestions = [];
    QuizApp.state.quizQuestions = [];
    QuizApp.state.answers = [];
    QuizApp.state.currentIndex = 0;
    QuizApp.state.isQuizActive = false;
    QuizApp.state.elapsedMs = 0;
    QuizApp.state.activeFilter = 'all';
  };

  global.QuizApp = QuizApp;
})(window);
