/**
 * js/validation.js
 * Responsibility: Validates uploaded file metadata, CSV headers, question count
 * limits (1–50), and per-row quiz question rules. Produces clear, row-numbered
 * error messages and normalized question objects.
 * Dependencies: js/state.js
 */
(function (app) {
  'use strict';

  var CONSTANTS = app.CONSTANTS;

  /**
   * Validates basic File object properties before reading file text.
   *
   * @param {File} file
   * @returns {string|null} error message or null if valid
   */
  function validateFileMeta(file) {
    if (!file) {
      return 'No file was selected.';
    }
    var fileName = (file.name || '').toLowerCase();
    if (!fileName.endsWith('.csv')) {
      return 'Invalid file type: please select a .csv file.';
    }
    if (file.size === 0) {
      return 'The selected CSV file is empty.';
    }
    return null;
  }

  /**
   * Validates parsed CSV rows against the strict template specification.
   *
   * @param {Array<{lineNumber: number, fields: string[]}>} rows
   * @returns {{ valid: boolean, questions: Array, errors: string[] }}
   */
  function validateParsedRows(rows) {
    var errors = [];

    if (!rows || rows.length === 0) {
      return {
        valid: false,
        questions: [],
        errors: ['The CSV file is empty and contains no headers or questions.']
      };
    }

    var headerRow = rows[0];
    var headerResult = validateHeaders(headerRow.fields);
    if (headerResult.errors.length > 0) {
      return {
        valid: false,
        questions: [],
        errors: headerResult.errors
      };
    }

    var dataRows = rows.slice(1);
    if (dataRows.length < CONSTANTS.MIN_QUESTIONS) {
      return {
        valid: false,
        questions: [],
        errors: ['Your CSV contains headers, but no question rows were found. Add at least 1 question.']
      };
    }

    // Reject files exceeding the 50-question limit
    if (dataRows.length > CONSTANTS.MAX_QUESTIONS) {
      return {
        valid: false,
        questions: [],
        errors: [
          'Too many questions: your file has ' +
            dataRows.length +
            ' questions. The maximum allowed is ' +
            CONSTANTS.MAX_QUESTIONS +
            '.'
        ]
      };
    }

    var colMap = headerResult.columnMap;
    var expectedColumnCount = headerRow.fields.length;
    var questions = [];

    for (var i = 0; i < dataRows.length; i++) {
      var rowObj = dataRows[i];
      var rowNum = rowObj.lineNumber;
      var fields = rowObj.fields;

      if (fields.length !== expectedColumnCount) {
        errors.push(
          'Row ' +
            rowNum +
            ': expected ' +
            expectedColumnCount +
            ' columns, but found ' +
            fields.length +
            '. (Check for unquoted commas.)'
        );
        continue;
      }

      var questionText = getField(fields, colMap.question);
      var optionA = getField(fields, colMap.option_a);
      var optionB = getField(fields, colMap.option_b);
      var optionC = getField(fields, colMap.option_c);
      var optionD = getField(fields, colMap.option_d);
      var correctRaw = getField(fields, colMap.correct_answer);
      var explanation = getField(fields, colMap.explanation);

      var rowHasError = false;

      if (!questionText) {
        errors.push('Row ' + rowNum + ': question cannot be empty.');
        rowHasError = true;
      }

      if (!optionA) {
        errors.push('Row ' + rowNum + ': option_a is required.');
        rowHasError = true;
      }

      if (!optionB) {
        errors.push('Row ' + rowNum + ': option_b is required.');
        rowHasError = true;
      }

      if (optionD && !optionC) {
        errors.push('Row ' + rowNum + ': option_c must be filled when option_d is provided.');
        rowHasError = true;
      }

      var correctLetter = correctRaw.toUpperCase();
      if (CONSTANTS.OPTION_KEYS.indexOf(correctLetter) === -1) {
        errors.push('Row ' + rowNum + ': correct_answer must be one of A, B, C, D.');
        rowHasError = true;
      } else {
        // Ensure the designated correct_answer points to a populated option
        var optionsLookup = {
          A: optionA,
          B: optionB,
          C: optionC,
          D: optionD
        };
        if (!optionsLookup[correctLetter]) {
          var missingCol = CONSTANTS.OPTION_COLUMNS[correctLetter];
          errors.push(
            'Row ' +
              rowNum +
              ': correct_answer is "' +
              correctLetter +
              '", but ' +
              missingCol +
              ' is empty.'
          );
          rowHasError = true;
        }
      }

      if (!rowHasError) {
        var options = [
          { key: 'A', text: optionA },
          { key: 'B', text: optionB }
        ];
        if (optionC) {
          options.push({ key: 'C', text: optionC });
        }
        if (optionD) {
          options.push({ key: 'D', text: optionD });
        }

        questions.push({
          id: i + 1,
          rowNumber: rowNum,
          question: questionText,
          options: options,
          correctAnswer: correctLetter,
          explanation: explanation
        });
      }
    }

    if (errors.length > 0) {
      return {
        valid: false,
        questions: [],
        errors: errors
      };
    }

    return {
      valid: true,
      questions: questions,
      errors: []
    };
  }

  /**
   * Checks header row for missing, duplicate, or blank column names.
   * Header matching is case-insensitive and trimmed; column order may vary.
   */
  function validateHeaders(rawHeaders) {
    var errors = [];
    var columnMap = {};
    var seen = {};

    for (var i = 0; i < rawHeaders.length; i++) {
      var normalized = (rawHeaders[i] || '').trim().toLowerCase();
      if (!normalized) {
        errors.push('Header column ' + (i + 1) + ' is empty.');
        continue;
      }
      if (Object.prototype.hasOwnProperty.call(seen, normalized)) {
        errors.push('Duplicate header found: "' + normalized + '".');
        continue;
      }
      seen[normalized] = true;
      columnMap[normalized] = i;
    }

    var missing = [];
    for (var j = 0; j < CONSTANTS.REQUIRED_HEADERS.length; j++) {
      var req = CONSTANTS.REQUIRED_HEADERS[j];
      if (!Object.prototype.hasOwnProperty.call(columnMap, req)) {
        missing.push(req);
      }
    }

    if (missing.length > 0) {
      errors.push('Missing required header(s): ' + missing.join(', ') + '.');
    }

    return {
      columnMap: columnMap,
      errors: errors
    };
  }

  /**
   * Validates parsed CSV rows for Flashcards mode.
   * Automatically detects either:
   *  1) Dedicated Flashcard CSV (front, back, optional hint)
   *  2) Quiz CSV (question, option_a..d, correct_answer, explanation)
   *
   * @param {Array<{lineNumber: number, fields: string[]}>} rows
   * @returns {{ valid: boolean, cards: Array, sourceFormat: string|null, errors: string[] }}
   */
  function validateFlashcardRows(rows) {
    if (!rows || rows.length === 0) {
      return {
        valid: false,
        cards: [],
        sourceFormat: null,
        errors: ['The CSV file is empty and contains no headers or flashcards.']
      };
    }

    var rawHeaders = rows[0].fields;
    var headerAnalysis = inspectHeaders(rawHeaders);
    if (headerAnalysis.errors.length > 0) {
      return {
        valid: false,
        cards: [],
        sourceFormat: null,
        errors: headerAnalysis.errors
      };
    }

    var colMap = headerAnalysis.columnMap;
    var hasFlashcardHeaders =
      Object.prototype.hasOwnProperty.call(colMap, 'front') &&
      Object.prototype.hasOwnProperty.call(colMap, 'back');
    var hasQuizHeaders =
      Object.prototype.hasOwnProperty.call(colMap, 'question') &&
      Object.prototype.hasOwnProperty.call(colMap, 'option_a') &&
      Object.prototype.hasOwnProperty.call(colMap, 'option_b') &&
      Object.prototype.hasOwnProperty.call(colMap, 'correct_answer');

    if (hasFlashcardHeaders) {
      return validateDedicatedFlashcards(rows, colMap);
    }

    if (hasQuizHeaders) {
      var quizResult = validateParsedRows(rows);
      if (!quizResult.valid) {
        return {
          valid: false,
          cards: [],
          sourceFormat: 'quiz',
          errors: quizResult.errors
        };
      }

      var convertedCards = [];
      for (var i = 0; i < quizResult.questions.length; i++) {
        var q = quizResult.questions[i];
        var answerText = '';
        for (var j = 0; j < q.options.length; j++) {
          if (q.options[j].key === q.correctAnswer) {
            answerText = q.options[j].text;
            break;
          }
        }
        convertedCards.push({
          id: q.id,
          rowNumber: q.rowNumber,
          front: q.question,
          back: answerText,
          hint: '',
          explanation: q.explanation || ''
        });
      }

      return {
        valid: true,
        cards: convertedCards,
        sourceFormat: 'quiz',
        errors: []
      };
    }

    return {
      valid: false,
      cards: [],
      sourceFormat: null,
      errors: [
        'Unrecognized CSV headers. Use Flashcard headers (front, back, hint) or Quiz headers (question, option_a, option_b, option_c, option_d, correct_answer, explanation).'
      ]
    };
  }

  function validateDedicatedFlashcards(rows, colMap) {
    var errors = [];
    var dataRows = rows.slice(1);

    if (dataRows.length < CONSTANTS.MIN_QUESTIONS) {
      return {
        valid: false,
        cards: [],
        sourceFormat: 'flashcard',
        errors: ['Your CSV contains headers, but no flashcard rows were found. Add at least 1 card.']
      };
    }

    if (dataRows.length > CONSTANTS.MAX_QUESTIONS) {
      return {
        valid: false,
        cards: [],
        sourceFormat: 'flashcard',
        errors: [
          'Too many flashcards: your file has ' +
            dataRows.length +
            ' cards. The maximum allowed is ' +
            CONSTANTS.MAX_QUESTIONS +
            '.'
        ]
      };
    }

    var expectedColumnCount = rows[0].fields.length;
    var cards = [];

    for (var i = 0; i < dataRows.length; i++) {
      var rowObj = dataRows[i];
      var rowNum = rowObj.lineNumber;
      var fields = rowObj.fields;

      if (fields.length !== expectedColumnCount) {
        errors.push(
          'Row ' +
            rowNum +
            ': expected ' +
            expectedColumnCount +
            ' columns, but found ' +
            fields.length +
            '. (Check for unquoted commas.)'
        );
        continue;
      }

      var frontText = getField(fields, colMap.front);
      var backText = getField(fields, colMap.back);
      var hintText = Object.prototype.hasOwnProperty.call(colMap, 'hint')
        ? getField(fields, colMap.hint)
        : '';

      var rowHasError = false;
      if (!frontText) {
        errors.push('Row ' + rowNum + ': front cannot be empty.');
        rowHasError = true;
      }
      if (!backText) {
        errors.push('Row ' + rowNum + ': back cannot be empty.');
        rowHasError = true;
      }

      if (!rowHasError) {
        cards.push({
          id: i + 1,
          rowNumber: rowNum,
          front: frontText,
          back: backText,
          hint: hintText,
          explanation: ''
        });
      }
    }

    if (errors.length > 0) {
      return {
        valid: false,
        cards: [],
        sourceFormat: 'flashcard',
        errors: errors
      };
    }

    return {
      valid: true,
      cards: cards,
      sourceFormat: 'flashcard',
      errors: []
    };
  }

  /**
   * Parses header names for blank or duplicate columns without enforcing
   * a specific schema yet (used for auto-detecting flashcard vs quiz CSV).
   */
  function inspectHeaders(rawHeaders) {
    var errors = [];
    var columnMap = {};
    var seen = {};

    for (var i = 0; i < rawHeaders.length; i++) {
      var normalized = (rawHeaders[i] || '').trim().toLowerCase();
      if (!normalized) {
        errors.push('Header column ' + (i + 1) + ' is empty.');
        continue;
      }
      if (Object.prototype.hasOwnProperty.call(seen, normalized)) {
        errors.push('Duplicate header found: "' + normalized + '".');
        continue;
      }
      seen[normalized] = true;
      columnMap[normalized] = i;
    }

    return {
      columnMap: columnMap,
      errors: errors
    };
  }

  function getField(fields, index) {
    if (typeof index !== 'number' || index < 0 || index >= fields.length) {
      return '';
    }
    return (fields[index] || '').trim();
  }

  app.Validation = {
    validateFileMeta: validateFileMeta,
    validateParsedRows: validateParsedRows,
    validateFlashcardRows: validateFlashcardRows
  };
})(window.QuizApp);
