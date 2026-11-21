/**
 * js/csv-parser.js
 * Responsibility: Custom RFC-4180-compatible CSV parser written from scratch.
 * Handles UTF-8 BOM, quoted fields, commas inside quotes, escaped double
 * quotes (""), CRLF/LF/CR line endings, and ignores blank lines.
 * Dependencies: js/state.js
 */
(function (app) {
  'use strict';

  function getUtf8ByteLength(str) {
    if (typeof TextEncoder !== 'undefined') {
      return new TextEncoder().encode(str).length;
    }
    if (typeof Blob !== 'undefined') {
      return new Blob([str]).size;
    }
    return str.length;
  }

  /**
   * Parses raw CSV text into an array of row objects:
   * { lineNumber: number, fields: string[] }.
   * Returns { rows: Array, error: string|null }.
   *
   * @param {string} rawText
   * @returns {{ rows: Array<{lineNumber: number, fields: string[]}>, error: string|null }}
   */
  function parseCSV(rawText) {
    var CONSTANTS = app.CONSTANTS || {};
    var maxBytes = CONSTANTS.MAX_CSV_BYTES || 250000;
    var maxColumns = CONSTANTS.MAX_COLUMNS || 16;
    var maxRowsRaw = CONSTANTS.MAX_ROWS_RAW || 250;
    var maxFieldRawLen = CONSTANTS.MAX_FIELD_RAW_LEN || 5000;

    if (typeof rawText !== 'string') {
      return { rows: [], error: 'File content could not be read as text.' };
    }

    if (getUtf8ByteLength(rawText) > maxBytes) {
      return {
        rows: [],
        error: 'CSV content is too large. Maximum supported size is 250 KB.'
      };
    }

    // Reject null bytes
    if (rawText.indexOf('\u0000') !== -1) {
      return {
        rows: [],
        error: 'Malformed CSV: null bytes are not allowed.'
      };
    }

    // Strip UTF-8 BOM if present
    var text = rawText.charCodeAt(0) === 0xfeff ? rawText.slice(1) : rawText;

    // Detect replacement character indicating invalid UTF-8 decoding
    if (text.indexOf('\uFFFD') !== -1) {
      return {
        rows: [],
        error: 'Encoding issue detected: please save your CSV file using UTF-8 encoding.'
      };
    }

    // Strip unsafe ASCII control characters (preserve \t, \n, \r)
    text = text.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '');

    // Normalize \r\n and standalone \r to \n for consistent parsing
    text = text.replace(/\r\n/g, '\n').replace(/\r/g, '\n');

    var rows = [];
    var currentRow = [];
    var currentField = '';
    var inQuotes = false;
    var justClosedQuote = false;
    var fieldStarted = false;
    var currentLine = 1;
    var rowStartLine = 1;

    for (var i = 0; i < text.length; i++) {
      var ch = text.charAt(i);

      if (inQuotes) {
        if (ch === '"') {
          // Escaped double quote ("") inside a quoted field
          if (i + 1 < text.length && text.charAt(i + 1) === '"') {
            currentField += '"';
            i++;
          } else {
            inQuotes = false;
            justClosedQuote = true;
          }
        } else {
          if (ch === '\n') {
            currentLine++;
          }
          currentField += ch;
        }
      } else {
        if (justClosedQuote) {
          if (ch === ',') {
            currentRow.push(currentField);
            if (currentRow.length > maxColumns) {
              return {
                rows: [],
                error: 'Malformed CSV on line ' + rowStartLine + ': too many columns (max ' + maxColumns + ').'
              };
            }
            currentField = '';
            justClosedQuote = false;
            fieldStarted = false;
          } else if (ch === '\n') {
            currentRow.push(currentField);
            if (currentRow.length > maxColumns) {
              return {
                rows: [],
                error: 'Malformed CSV on line ' + rowStartLine + ': too many columns (max ' + maxColumns + ').'
              };
            }
            pushRowIfNonEmpty(rows, currentRow, rowStartLine);
            if (rows.length > maxRowsRaw) {
              return {
                rows: [],
                error: 'CSV file contains too many rows (maximum ' + maxRowsRaw + ' rows allowed).'
              };
            }
            currentRow = [];
            currentField = '';
            justClosedQuote = false;
            fieldStarted = false;
            currentLine++;
            rowStartLine = currentLine;
          } else if (ch === ' ' || ch === '\t') {
            // Allow harmless trailing whitespace after a closing quote
            continue;
          } else {
            return {
              rows: [],
              error: 'Malformed CSV on line ' + currentLine + ': unexpected character after closing quotation mark.'
            };
          }
        } else if (!fieldStarted && ch === '"') {
          inQuotes = true;
          fieldStarted = true;
        } else if (ch === ',') {
          currentRow.push(currentField);
          if (currentRow.length > maxColumns) {
            return {
              rows: [],
              error: 'Malformed CSV on line ' + rowStartLine + ': too many columns (max ' + maxColumns + ').'
            };
          }
          currentField = '';
          fieldStarted = false;
        } else if (ch === '\n') {
          currentRow.push(currentField);
          if (currentRow.length > maxColumns) {
            return {
              rows: [],
              error: 'Malformed CSV on line ' + rowStartLine + ': too many columns (max ' + maxColumns + ').'
            };
          }
          pushRowIfNonEmpty(rows, currentRow, rowStartLine);
          if (rows.length > maxRowsRaw) {
            return {
              rows: [],
              error: 'CSV file contains too many rows (maximum ' + maxRowsRaw + ' rows allowed).'
            };
          }
          currentRow = [];
          currentField = '';
          fieldStarted = false;
          currentLine++;
          rowStartLine = currentLine;
        } else {
          // Ignore leading whitespace before an opening quote
          if (!fieldStarted && (ch === ' ' || ch === '\t')) {
            var nextNonSpace = peekNextNonWhitespace(text, i);
            if (nextNonSpace === '"') {
              continue;
            }
          }
          fieldStarted = true;
          currentField += ch;
        }
      }

      if (currentField.length > maxFieldRawLen) {
        return {
          rows: [],
          error: 'Malformed or oversized cell near line ' + rowStartLine + ' (exceeds ' + maxFieldRawLen + ' characters).'
        };
      }
    }

    if (inQuotes) {
      return {
        rows: [],
        error: 'Malformed CSV near line ' + rowStartLine + ': unclosed quotation mark.'
      };
    }

    // Flush final row if there is remaining content or trailing comma
    if (fieldStarted || currentRow.length > 0 || currentField.length > 0) {
      currentRow.push(currentField);
      if (currentRow.length > maxColumns) {
        return {
          rows: [],
          error: 'Malformed CSV on line ' + rowStartLine + ': too many columns (max ' + maxColumns + ').'
        };
      }
      pushRowIfNonEmpty(rows, currentRow, rowStartLine);
      if (rows.length > maxRowsRaw) {
        return {
          rows: [],
          error: 'CSV file contains too many rows (maximum ' + maxRowsRaw + ' rows allowed).'
        };
      }
    }

    return { rows: rows, error: null };
  }

  /**
   * Peeks ahead past spaces/tabs on the same line to see if a quote opens the field.
   */
  function peekNextNonWhitespace(text, startIndex) {
    for (var j = startIndex + 1; j < text.length; j++) {
      var c = text.charAt(j);
      if (c !== ' ' && c !== '\t') {
        return c;
      }
    }
    return '';
  }

  /**
   * Appends a parsed row unless it is a completely blank line (e.g. trailing newline).
   */
  function pushRowIfNonEmpty(rows, fields, lineNumber) {
    if (fields.length === 1 && fields[0].trim() === '') {
      return;
    }
    rows.push({
      lineNumber: lineNumber,
      fields: fields
    });
  }

  app.CSVParser = {
    parse: parseCSV
  };
})(window.QuizApp);
