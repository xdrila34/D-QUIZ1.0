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
    MAX_CSV_BYTES: 250000,
    MAX_FILENAME_LENGTH: 140,
    MAX_HEADER_LENGTH: 64,
    MAX_COLUMNS: 16,
    MAX_ROWS_RAW: 250,
    MAX_FIELD_RAW_LEN: 5000,
    MAX_QUESTION_LEN: 1000,
    MAX_OPTION_LEN: 500,
    MAX_EXPLANATION_LEN: 1500,
    MAX_FRONT_LEN: 1000,
    MAX_BACK_LEN: 1500,
    MAX_HINT_LEN: 1500,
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
    },
    FLASHCARD_REQUIRED_HEADERS: ['front', 'back']
  };

  QuizApp.state = {
    currentScreen: 'upload', // 'upload' | 'quiz' | 'results'
    selectedFile: null,      // { name: string, size: number } | null
    rawCsvText: null,        // Raw UTF-8 CSV content of loaded quiz file
    activeSavedCsvId: null,  // Firestore savedCsvs document ID if saved/loaded from cloud
    attemptToken: null,      // Unique per-attempt token to prevent duplicate score writes
    parsedQuestions: [],     // Validated original question list from CSV
    quizQuestions: [],       // Shuffled question list for active/completed attempt
    answers: [],             // Array of 'A' | 'B' | 'C' | 'D' | null
    currentIndex: 0,
    isQuizActive: false,
    elapsedMs: 0,
    activeFilter: 'all',     // 'all' | 'correct' | 'incorrect' | 'unanswered'
    flashcards: {
      currentScreen: 'fc-upload', // 'fc-upload' | 'fc-study' | 'fc-summary'
      rawCsvText: null,           // Raw UTF-8 CSV content of loaded flashcard deck
      activeSavedCsvId: null,     // Firestore savedCsvs document ID if saved/loaded from cloud
      sourceFormat: null,         // 'flashcard' | 'quiz' | null
      parsedCards: [],            // Validated normalized cards from CSV
      deckCards: [],              // Active study deck (full or missed-only)
      cardStatuses: [],           // 'unreviewed' | 'known' | 'again'
      currentIndex: 0,
      isFlipped: false,
      isHintVisible: false,
      isSessionActive: false
    }
  };

  /**
   * Resets file and quiz session state back to initial defaults.
   */
  QuizApp.resetAllState = function () {
    QuizApp.state.selectedFile = null;
    QuizApp.state.rawCsvText = null;
    QuizApp.state.activeSavedCsvId = null;
    QuizApp.state.attemptToken = null;
    QuizApp.state.parsedQuestions = [];
    QuizApp.state.quizQuestions = [];
    QuizApp.state.answers = [];
    QuizApp.state.currentIndex = 0;
    QuizApp.state.isQuizActive = false;
    QuizApp.state.elapsedMs = 0;
    QuizApp.state.activeFilter = 'all';
  };

  /**
   * Resets flashcard upload and study session state back to initial defaults.
   */
  QuizApp.resetFlashcardsState = function () {
    QuizApp.state.selectedFile = null;
    QuizApp.state.flashcards.rawCsvText = null;
    QuizApp.state.flashcards.activeSavedCsvId = null;
    QuizApp.state.flashcards.sourceFormat = null;
    QuizApp.state.flashcards.parsedCards = [];
    QuizApp.state.flashcards.deckCards = [];
    QuizApp.state.flashcards.cardStatuses = [];
    QuizApp.state.flashcards.currentIndex = 0;
    QuizApp.state.flashcards.isFlipped = false;
    QuizApp.state.flashcards.isHintVisible = false;
    QuizApp.state.flashcards.isSessionActive = false;
  };

  global.QuizApp = QuizApp;
})(window);
