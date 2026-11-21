/**
 * js/gemini-chat.js
 * Responsibility: Global Gemini AI Document-to-CSV Converter modal and client
 * controller. Guides the user sequentially through Version -> Language ->
 * Question/Card Count -> Attach File & Convert, displays a waiting state
 * during conversion, and provides direct navigation to Quiz or Flashcards
 * (matching the user's chosen mode) plus CSV download upon completion.
 * Dependencies: js/state.js, js/i18n.js, js/prompt-data.js
 */
(function (app) {
  'use strict';

  var PENDING_CSV_KEY = 'quizzard_pending_csv';
  var MAX_FILE_BYTES = 25 * 1024 * 1024;
  var ALLOWED_EXTS = [
    '.pdf',
    '.pptx',
    '.docx',
    '.odp',
    '.odt',
    '.txt',
    '.md',
    '.csv',
    '.json',
    '.png',
    '.jpg',
    '.jpeg',
    '.webp'
  ];
  var COUNT_OPTIONS = ['10', '20', '30', '40', '50'];

  var chatState = {
    isOpen: false,
    phase: 'setup', // 'setup' | 'converting' | 'done'
    mode: null, // null | 'quiz' | 'flashcards'
    language: null, // null | 'en' | 'sq'
    count: null, // null | '10' | '20' | '30' | '40' | '50'
    attachedFile: null,
    result: null,
    errorText: ''
  };

  var dom = {};
  var initialized = false;
  var lastFocusedEl = null;

  function tr(key, fallback, vars) {
    if (app.I18n && typeof app.I18n.t === 'function') {
      var val = app.I18n.t(key, vars);
      if (val && val !== key) {
        return val;
      }
    }
    return fallback;
  }

  function currentPage() {
    return document.body ? document.body.getAttribute('data-page') : 'home';
  }

  function formatBytes(bytes) {
    if (!Number.isFinite(bytes) || bytes <= 0) {
      return '0 KB';
    }
    if (bytes < 1024) {
      return bytes + ' B';
    }
    if (bytes < 1024 * 1024) {
      return Math.max(1, Math.round(bytes / 1024)) + ' KB';
    }
    return (bytes / (1024 * 1024)).toFixed(1) + ' MB';
  }

  function createEl(tag, className, text) {
    var el = document.createElement(tag);
    if (className) {
      el.className = className;
    }
    if (typeof text === 'string') {
      el.textContent = text;
    }
    return el;
  }

  function createSvg(width, height, paths) {
    var svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('width', String(width));
    svg.setAttribute('height', String(height));
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('aria-hidden', 'true');
    for (var i = 0; i < paths.length; i++) {
      var spec = paths[i];
      var node = document.createElementNS('http://www.w3.org/2000/svg', spec.tag || 'path');
      Object.keys(spec.attrs).forEach(function (attr) {
        node.setAttribute(attr, spec.attrs[attr]);
      });
      svg.appendChild(node);
    }
    return svg;
  }

  function buildModalDom() {
    var existing = document.getElementById('ai-chat-modal');
    if (existing) {
      existing.parentNode.removeChild(existing);
    }

    var backdrop = createEl('div', 'modal-backdrop is-hidden');
    backdrop.id = 'ai-chat-modal';
    backdrop.setAttribute('role', 'dialog');
    backdrop.setAttribute('aria-modal', 'true');
    backdrop.setAttribute('aria-labelledby', 'chat-modal-title');
    backdrop.hidden = true;

    var dialog = createEl('div', 'modal-dialog modal-dialog-converter');

    // Header
    var header = createEl('div', 'modal-header chat-modal-header');
    var titleWrap = createEl('div', 'chat-header-title-wrap');
    var titleIcon = createEl('span', 'chat-header-badge');
    titleIcon.appendChild(
      createSvg(17, 17, [
        {
          tag: 'path',
          attrs: {
            d: 'M12 2.5L14.3 8.7L20.5 11L14.3 13.3L12 19.5L9.7 13.3L3.5 11L9.7 8.7L12 2.5Z',
            stroke: 'currentColor',
            'stroke-width': '1.9',
            'stroke-linejoin': 'round'
          }
        }
      ])
    );
    var titleGroup = createEl('div', 'chat-header-text');
    var titleRow = createEl('div', 'chat-title-row');
    var titleEl = createEl('h2', 'modal-title', tr('chat_title', 'AI File-to-CSV Converter'));
    titleEl.id = 'chat-modal-title';
    var betaBadge = createEl('span', 'beta-badge', tr('beta_badge', 'BETA'));
    titleRow.appendChild(titleEl);
    titleRow.appendChild(betaBadge);

    var subtitleEl = createEl(
      'p',
      'chat-header-subtitle',
      tr(
        'chat_subtitle',
        'Choose your version, language, and count, then attach your file (.pdf, .pptx, .docx, .txt, images) and convert.'
      )
    );
    titleGroup.appendChild(titleRow);
    titleGroup.appendChild(subtitleEl);
    titleWrap.appendChild(titleIcon);
    titleWrap.appendChild(titleGroup);

    var headerActions = createEl('div', 'chat-header-actions');
    var resetBtn = createEl('button', 'btn btn-secondary btn-sm', tr('chat_clear_btn', 'Start Over'));
    resetBtn.type = 'button';
    resetBtn.id = 'chat-reset-btn';

    var closeBtn = createEl('button', 'modal-close-btn');
    closeBtn.type = 'button';
    closeBtn.id = 'chat-modal-close';
    closeBtn.setAttribute('aria-label', tr('chat_close_aria', 'Close AI Converter'));
    closeBtn.appendChild(
      createSvg(20, 20, [
        {
          tag: 'path',
          attrs: {
            d: 'M6 6L18 18M18 6L6 18',
            stroke: 'currentColor',
            'stroke-width': '2',
            'stroke-linecap': 'round'
          }
        }
      ])
    );
    headerActions.appendChild(resetBtn);
    headerActions.appendChild(closeBtn);
    header.appendChild(titleWrap);
    header.appendChild(headerActions);

    // Body
    var body = createEl('div', 'converter-body');
    body.id = 'chat-drop-area';

    // Error banner
    var errorBanner = createEl('div', 'chat-error-banner converter-error-banner is-hidden');
    errorBanner.id = 'chat-error-banner';
    errorBanner.setAttribute('role', 'alert');
    errorBanner.hidden = true;

    // -------------------------------------------------------
    // PHASE 1: GUIDED 4-STEP SETUP
    // -------------------------------------------------------
    var setupView = createEl('div', 'converter-setup-view');

    // Step 1: Choose Version
    var step1 = createEl('section', 'converter-step');
    step1.id = 'converter-step-1';
    var step1Head = createEl('div', 'converter-step-head');
    step1Head.appendChild(createEl('span', 'converter-step-num', '1'));
    var step1Title = createEl('h3', 'converter-step-title', tr('chat_step_1_title', '1. Choose Version'));
    step1Head.appendChild(step1Title);

    var modeTabs = createEl('div', 'converter-choice-grid');
    modeTabs.id = 'chat-mode-tabs';
    modeTabs.setAttribute('role', 'radiogroup');

    var quizTab = createEl('button', 'converter-choice-btn', tr('nav_quiz', 'Quiz'));
    quizTab.type = 'button';
    quizTab.setAttribute('data-chat-mode', 'quiz');
    quizTab.setAttribute('role', 'radio');
    quizTab.setAttribute('aria-checked', 'false');

    var fcTab = createEl('button', 'converter-choice-btn', tr('nav_flashcards', 'Flashcards'));
    fcTab.type = 'button';
    fcTab.setAttribute('data-chat-mode', 'flashcards');
    fcTab.setAttribute('role', 'radio');
    fcTab.setAttribute('aria-checked', 'false');

    modeTabs.appendChild(quizTab);
    modeTabs.appendChild(fcTab);
    step1.appendChild(step1Head);
    step1.appendChild(modeTabs);

    // Step 2: Choose Language
    var step2 = createEl('section', 'converter-step');
    step2.id = 'converter-step-2';
    var step2Head = createEl('div', 'converter-step-head');
    step2Head.appendChild(createEl('span', 'converter-step-num', '2'));
    var step2Title = createEl('h3', 'converter-step-title', tr('chat_step_2_title', '2. Choose Language'));
    step2Head.appendChild(step2Title);

    var langTabs = createEl('div', 'converter-choice-grid');
    langTabs.id = 'chat-lang-tabs';
    langTabs.setAttribute('role', 'radiogroup');

    var enTab = createEl('button', 'converter-choice-btn', tr('lang_en', 'English'));
    enTab.type = 'button';
    enTab.setAttribute('data-chat-lang', 'en');
    enTab.setAttribute('role', 'radio');
    enTab.setAttribute('aria-checked', 'false');

    var sqTab = createEl('button', 'converter-choice-btn', tr('lang_sq', 'Shqip'));
    sqTab.type = 'button';
    sqTab.setAttribute('data-chat-lang', 'sq');
    sqTab.setAttribute('role', 'radio');
    sqTab.setAttribute('aria-checked', 'false');

    langTabs.appendChild(enTab);
    langTabs.appendChild(sqTab);
    step2.appendChild(step2Head);
    step2.appendChild(langTabs);

    // Step 3: Question / Card Count
    var step3 = createEl('section', 'converter-step');
    step3.id = 'converter-step-3';
    var step3Head = createEl('div', 'converter-step-head');
    step3Head.appendChild(createEl('span', 'converter-step-num', '3'));
    var step3Title = createEl('h3', 'converter-step-title', tr('chat_step_3_quiz_title', '3. Question Count'));
    step3Head.appendChild(step3Title);

    var countTabs = createEl('div', 'converter-count-grid');
    countTabs.id = 'chat-count-tabs';
    countTabs.setAttribute('role', 'radiogroup');

    var countButtons = [];
    COUNT_OPTIONS.forEach(function (num) {
      var btn = createEl('button', 'converter-choice-btn converter-count-btn', num);
      btn.type = 'button';
      btn.setAttribute('data-chat-count', num);
      btn.setAttribute('role', 'radio');
      btn.setAttribute('aria-checked', 'false');
      countTabs.appendChild(btn);
      countButtons.push(btn);
    });
    step3.appendChild(step3Head);
    step3.appendChild(countTabs);

    // Step 4: Attach File & Convert (only attach button + convert button)
    var step4 = createEl('section', 'converter-step converter-step-action');
    step4.id = 'converter-step-4';
    var step4Head = createEl('div', 'converter-step-head');
    step4Head.appendChild(createEl('span', 'converter-step-num', '4'));
    var step4Title = createEl('h3', 'converter-step-title', tr('chat_step_4_title', '4. Attach File & Convert'));
    step4Head.appendChild(step4Title);

    var step4Hint = createEl(
      'p',
      'converter-step-hint',
      tr('chat_step_4_hint', 'Supported: PDF, PPTX, DOCX, TXT, MD, or slide images (max 25 MB).')
    );

    var fileBar = createEl('div', 'chat-file-bar is-hidden');
    fileBar.id = 'chat-file-bar';
    fileBar.hidden = true;

    var fileBarLeft = createEl('div', 'chat-file-bar-meta');
    fileBarLeft.appendChild(
      createSvg(16, 16, [
        {
          tag: 'path',
          attrs: {
            d: 'M14 2H7C5.89543 2 5 2.89543 5 4V20C5 21.1046 5.89543 22 7 22H17C18.1046 22 19 21.1046 19 20V7L14 2Z',
            stroke: 'currentColor',
            'stroke-width': '1.8',
            'stroke-linejoin': 'round'
          }
        },
        {
          tag: 'path',
          attrs: {
            d: 'M14 2V7H19',
            stroke: 'currentColor',
            'stroke-width': '1.8',
            'stroke-linejoin': 'round'
          }
        }
      ])
    );
    var fileNameSpan = createEl('span', 'chat-file-name');
    var fileSizeSpan = createEl('span', 'chat-file-size');
    fileBarLeft.appendChild(fileNameSpan);
    fileBarLeft.appendChild(fileSizeSpan);

    var removeFileBtn = createEl('button', 'btn-text-danger chat-file-remove', tr('chat_remove_file', 'Remove'));
    removeFileBtn.type = 'button';
    fileBar.appendChild(fileBarLeft);
    fileBar.appendChild(removeFileBtn);

    var fileInput = document.createElement('input');
    fileInput.type = 'file';
    fileInput.id = 'chat-file-input';
    fileInput.className = 'visually-hidden';
    fileInput.accept = ALLOWED_EXTS.join(',');

    var actionRow = createEl('div', 'converter-action-row');

    var attachBtn = createEl('button', 'btn btn-secondary converter-attach-btn');
    attachBtn.type = 'button';
    attachBtn.id = 'chat-attach-btn';
    attachBtn.title = tr('chat_attach_title', 'Attach PDF, PPTX, DOCX, TXT, or slide image');
    attachBtn.appendChild(
      createSvg(16, 16, [
        {
          tag: 'path',
          attrs: {
            d: 'M21.44 11.05l-9.19 9.19a6 6 0 0 1-8.49-8.49l9.19-9.19a4 4 0 0 1 5.66 5.66l-9.2 9.19a2 2 0 0 1-2.83-2.83l8.49-8.48',
            stroke: 'currentColor',
            'stroke-width': '1.9',
            'stroke-linecap': 'round',
            'stroke-linejoin': 'round'
          }
        }
      ])
    );
    var attachText = createEl('span', '', tr('chat_attach_btn', 'Attach File'));
    attachBtn.appendChild(attachText);

    var convertBtn = createEl('button', 'btn btn-primary converter-submit-btn');
    convertBtn.type = 'button';
    convertBtn.id = 'chat-send-btn';
    convertBtn.appendChild(
      createSvg(16, 16, [
        {
          tag: 'path',
          attrs: {
            d: 'M12 2.5L14.3 8.7L20.5 11L14.3 13.3L12 19.5L9.7 13.3L3.5 11L9.7 8.7L12 2.5Z',
            stroke: 'currentColor',
            'stroke-width': '1.9',
            'stroke-linejoin': 'round'
          }
        }
      ])
    );
    var convertLabel = createEl('span', '', tr('chat_send_btn', 'Convert'));
    convertBtn.appendChild(convertLabel);

    actionRow.appendChild(fileInput);
    actionRow.appendChild(attachBtn);
    actionRow.appendChild(convertBtn);

    step4.appendChild(step4Head);
    step4.appendChild(step4Hint);
    step4.appendChild(fileBar);
    step4.appendChild(actionRow);

    setupView.appendChild(step1);
    setupView.appendChild(step2);
    setupView.appendChild(step3);
    setupView.appendChild(step4);

    // -------------------------------------------------------
    // PHASE 2: CONVERTING (WAITING STATE)
    // -------------------------------------------------------
    var convertingView = createEl('div', 'converter-status-view is-hidden');
    convertingView.hidden = true;
    var spinnerLarge = createEl('div', 'converter-spinner-lg');
    spinnerLarge.setAttribute('aria-hidden', 'true');
    var convertingTitle = createEl(
      'h3',
      'converter-status-title',
      tr('chat_converting_title', 'Converting your file...')
    );
    var convertingDesc = createEl(
      'p',
      'converter-status-desc',
      tr('chat_thinking', 'Please wait while Gemini reads your material and builds your validated CSV.')
    );
    var convertingMeta = createEl('div', 'converter-summary-pills');
    convertingView.appendChild(spinnerLarge);
    convertingView.appendChild(convertingTitle);
    convertingView.appendChild(convertingDesc);
    convertingView.appendChild(convertingMeta);

    // -------------------------------------------------------
    // PHASE 3: DONE (RESULT + GO TO QUIZ / GO TO FLASHCARDS)
    // -------------------------------------------------------
    var doneView = createEl('div', 'converter-done-view is-hidden');
    doneView.hidden = true;

    body.appendChild(errorBanner);
    body.appendChild(setupView);
    body.appendChild(convertingView);
    body.appendChild(doneView);

    dialog.appendChild(header);
    dialog.appendChild(body);
    backdrop.appendChild(dialog);
    document.body.appendChild(backdrop);

    dom = {
      backdrop: backdrop,
      titleEl: titleEl,
      betaBadge: betaBadge,
      subtitleEl: subtitleEl,
      resetBtn: resetBtn,
      closeBtn: closeBtn,
      dropArea: body,
      errorBanner: errorBanner,
      setupView: setupView,
      step1: step1,
      step1Title: step1Title,
      modeTabs: modeTabs,
      quizTab: quizTab,
      fcTab: fcTab,
      step2: step2,
      step2Title: step2Title,
      langTabs: langTabs,
      enTab: enTab,
      sqTab: sqTab,
      step3: step3,
      step3Title: step3Title,
      countTabs: countTabs,
      countButtons: countButtons,
      step4: step4,
      step4Title: step4Title,
      step4Hint: step4Hint,
      fileBar: fileBar,
      fileNameSpan: fileNameSpan,
      fileSizeSpan: fileSizeSpan,
      removeFileBtn: removeFileBtn,
      fileInput: fileInput,
      attachBtn: attachBtn,
      attachText: attachText,
      convertBtn: convertBtn,
      convertLabel: convertLabel,
      convertingView: convertingView,
      convertingTitle: convertingTitle,
      convertingDesc: convertingDesc,
      convertingMeta: convertingMeta,
      doneView: doneView
    };
  }

  function refreshStaticLabels() {
    if (!dom.backdrop) {
      return;
    }
    dom.titleEl.textContent = tr('chat_title', 'AI File-to-CSV Converter');
    if (dom.betaBadge) {
      dom.betaBadge.textContent = tr('beta_badge', 'BETA');
    }
    dom.subtitleEl.textContent = tr(
      'chat_subtitle',
      'Choose your version, language, and count, then attach your file (.pdf, .pptx, .docx, .txt, images) and convert.'
    );
    dom.resetBtn.textContent = tr('chat_clear_btn', 'Start Over');
    dom.closeBtn.setAttribute('aria-label', tr('chat_close_aria', 'Close AI Converter'));

    dom.step1Title.textContent = tr('chat_step_1_title', '1. Choose Version');
    dom.quizTab.textContent = tr('nav_quiz', 'Quiz');
    dom.fcTab.textContent = tr('nav_flashcards', 'Flashcards');

    dom.step2Title.textContent = tr('chat_step_2_title', '2. Choose Language');
    dom.enTab.textContent = tr('lang_en', 'English');
    dom.sqTab.textContent = tr('lang_sq', 'Shqip');

    dom.step3Title.textContent =
      chatState.mode === 'flashcards'
        ? tr('chat_step_3_fc_title', '3. Card Count')
        : tr('chat_step_3_quiz_title', '3. Question Count');

    dom.step4Title.textContent = tr('chat_step_4_title', '4. Attach File & Convert');
    dom.step4Hint.textContent = tr(
      'chat_step_4_hint',
      'Supported: PDF, PPTX, DOCX, TXT, MD, or slide images (max 25 MB).'
    );
    dom.removeFileBtn.textContent = tr('chat_remove_file', 'Remove');
    dom.attachBtn.title = tr('chat_attach_title', 'Attach PDF, PPTX, DOCX, TXT, or slide image');
    dom.attachText.textContent = chatState.attachedFile
      ? tr('chat_replace_file_btn', 'Change File')
      : tr('chat_attach_btn', 'Attach File');
    dom.convertLabel.textContent =
      chatState.phase === 'converting'
        ? tr('chat_sending_btn', 'Converting...')
        : tr('chat_send_btn', 'Convert');
    dom.convertingTitle.textContent = tr('chat_converting_title', 'Converting your file...');
    dom.convertingDesc.textContent = tr(
      'chat_thinking',
      'Please wait while Gemini reads your material and builds your validated CSV.'
    );
  }

  function syncStepStates() {
    if (!dom.backdrop) {
      return;
    }

    var hasMode = chatState.mode === 'quiz' || chatState.mode === 'flashcards';
    var hasLang = chatState.language === 'en' || chatState.language === 'sq';
    var hasCount = typeof chatState.count === 'string' && COUNT_OPTIONS.indexOf(chatState.count) !== -1;
    var hasFile = Boolean(chatState.attachedFile);

    // Step 1: Version
    dom.step1.classList.toggle('is-complete', hasMode);
    dom.step1.classList.toggle('is-current', !hasMode);
    [dom.quizTab, dom.fcTab].forEach(function (btn) {
      var active = btn.getAttribute('data-chat-mode') === chatState.mode;
      btn.classList.toggle('is-selected', active);
      btn.setAttribute('aria-checked', active ? 'true' : 'false');
    });

    // Step 2: Language (unlocked after Step 1)
    dom.step2.classList.toggle('is-locked', !hasMode);
    dom.step2.classList.toggle('is-complete', hasMode && hasLang);
    dom.step2.classList.toggle('is-current', hasMode && !hasLang);
    [dom.enTab, dom.sqTab].forEach(function (btn) {
      var active = btn.getAttribute('data-chat-lang') === chatState.language;
      btn.disabled = !hasMode;
      btn.classList.toggle('is-selected', active);
      btn.setAttribute('aria-checked', active ? 'true' : 'false');
    });

    // Step 3: Question / Card Count (unlocked after Step 2)
    var step3Unlocked = hasMode && hasLang;
    dom.step3Title.textContent =
      chatState.mode === 'flashcards'
        ? tr('chat_step_3_fc_title', '3. Card Count')
        : tr('chat_step_3_quiz_title', '3. Question Count');
    dom.step3.classList.toggle('is-locked', !step3Unlocked);
    dom.step3.classList.toggle('is-complete', step3Unlocked && hasCount);
    dom.step3.classList.toggle('is-current', step3Unlocked && !hasCount);
    dom.countButtons.forEach(function (btn) {
      var active = btn.getAttribute('data-chat-count') === chatState.count;
      btn.disabled = !step3Unlocked;
      btn.classList.toggle('is-selected', active);
      btn.setAttribute('aria-checked', active ? 'true' : 'false');
    });

    // Step 4: Attach File & Convert (unlocked after Step 3)
    var step4Unlocked = step3Unlocked && hasCount;
    dom.step4.classList.toggle('is-locked', !step4Unlocked);
    dom.step4.classList.toggle('is-complete', step4Unlocked && hasFile);
    dom.step4.classList.toggle('is-current', step4Unlocked);

    dom.attachBtn.disabled = !step4Unlocked;
    dom.attachText.textContent = hasFile
      ? tr('chat_replace_file_btn', 'Change File')
      : tr('chat_attach_btn', 'Attach File');
    dom.convertBtn.disabled = !(step4Unlocked && hasFile);

    if (!chatState.attachedFile) {
      dom.fileBar.classList.add('is-hidden');
      dom.fileBar.hidden = true;
      dom.fileNameSpan.textContent = '';
      dom.fileSizeSpan.textContent = '';
    } else {
      dom.fileNameSpan.textContent = chatState.attachedFile.name;
      dom.fileSizeSpan.textContent = ' · ' + formatBytes(chatState.attachedFile.size);
      dom.fileBar.hidden = false;
      dom.fileBar.classList.remove('is-hidden');
    }
  }

  function renderConvertingMeta() {
    if (!dom.convertingMeta) {
      return;
    }
    dom.convertingMeta.textContent = '';
    var pills = [];
    if (chatState.mode === 'flashcards') {
      pills.push(tr('nav_flashcards', 'Flashcards'));
    } else if (chatState.mode === 'quiz') {
      pills.push(tr('nav_quiz', 'Quiz'));
    }
    if (chatState.language === 'sq') {
      pills.push(tr('lang_sq', 'Shqip'));
    } else if (chatState.language === 'en') {
      pills.push(tr('lang_en', 'English'));
    }
    if (chatState.count) {
      pills.push(
        chatState.count +
          ' ' +
          (chatState.mode === 'flashcards'
            ? tr('chat_cards_label', 'Cards')
            : tr('modal_question_count_label', 'Questions'))
      );
    }
    if (chatState.attachedFile) {
      pills.push(chatState.attachedFile.name);
    }

    pills.forEach(function (label) {
      dom.convertingMeta.appendChild(createEl('span', 'converter-summary-pill', label));
    });
  }

  function renderDoneView() {
    if (!dom.doneView) {
      return;
    }
    dom.doneView.textContent = '';

    var result = chatState.result;
    if (!result) {
      return;
    }

    var card = createEl('div', 'converter-result-card');

    var badgeRow = createEl('div', 'converter-result-header');
    var checkBadge = createEl('span', 'converter-done-badge');
    checkBadge.appendChild(
      createSvg(18, 18, [
        {
          tag: 'path',
          attrs: {
            d: 'M20 6L9 17L4 12',
            stroke: 'currentColor',
            'stroke-width': '2.4',
            'stroke-linecap': 'round',
            'stroke-linejoin': 'round'
          }
        }
      ])
    );

    var headerCopy = createEl('div', 'converter-result-copy');
    headerCopy.appendChild(
      createEl('h3', 'converter-result-title', tr('chat_done_title', 'Conversion complete!'))
    );
    if (result.reply) {
      headerCopy.appendChild(createEl('p', 'converter-result-reply', result.reply));
    }
    badgeRow.appendChild(checkBadge);
    badgeRow.appendChild(headerCopy);
    card.appendChild(badgeRow);

    var fileMeta = createEl('div', 'chat-csv-card-top');
    var info = createEl('div', 'chat-csv-info');
    info.appendChild(createEl('span', 'chat-csv-filename', result.filename || 'study.csv'));
    var typeLabel =
      result.csvType === 'flashcards'
        ? tr('nav_flashcards', 'Flashcards')
        : tr('nav_quiz', 'Quiz');
    info.appendChild(
      createEl(
        'span',
        'chat-csv-meta',
        typeLabel + ' CSV · ' + String(result.itemCount || 0) + ' ' + tr('chat_items_unit', 'items')
      )
    );
    fileMeta.appendChild(info);
    card.appendChild(fileMeta);

    if (Array.isArray(result.previewItems) && result.previewItems.length > 0) {
      var previewList = createEl('div', 'chat-csv-preview');
      for (var i = 0; i < result.previewItems.length; i++) {
        var item = result.previewItems[i];
        var row = createEl('div', 'chat-csv-preview-row');
        if (result.csvType === 'quiz') {
          row.appendChild(createEl('span', 'chat-preview-q', String(i + 1) + '. ' + (item.question || '')));
          var ansLetter = String(item.correct_answer || 'a').toLowerCase();
          var ansText = item['option_' + ansLetter] || '';
          row.appendChild(
            createEl('span', 'chat-preview-a', ansLetter.toUpperCase() + ': ' + ansText)
          );
        } else {
          row.appendChild(createEl('span', 'chat-preview-q', String(i + 1) + '. ' + (item.front || '')));
          row.appendChild(createEl('span', 'chat-preview-a', item.back || ''));
        }
        previewList.appendChild(row);
      }
      card.appendChild(previewList);
    }

    var actions = createEl('div', 'converter-done-actions');

    var chosenMode = result.csvType === 'flashcards' ? 'flashcards' : 'quiz';
    var goBtnLabel =
      chosenMode === 'flashcards'
        ? tr('chat_open_fc', 'Go to Flashcards')
        : tr('chat_open_quiz', 'Go to Quiz');
    var goBtn = createEl('button', 'btn btn-primary converter-go-btn', goBtnLabel);
    goBtn.type = 'button';
    goBtn.addEventListener('click', function () {
      openGeneratedCsvInMode(result.csvContent, result.filename, chosenMode);
    });
    actions.appendChild(goBtn);

    var dlBtn = createEl('button', 'btn btn-secondary', tr('chat_download_csv', 'Download CSV'));
    dlBtn.type = 'button';
    dlBtn.addEventListener('click', function () {
      downloadCsvFile(result.csvContent, result.filename);
    });
    actions.appendChild(dlBtn);

    var anotherBtn = createEl(
      'button',
      'btn btn-secondary',
      tr('chat_convert_another', 'Convert Another File')
    );
    anotherBtn.type = 'button';
    anotherBtn.addEventListener('click', resetConverter);
    actions.appendChild(anotherBtn);

    card.appendChild(actions);
    dom.doneView.appendChild(card);
  }

  function syncPhaseView() {
    if (!dom.backdrop) {
      return;
    }
    var isSetup = chatState.phase === 'setup';
    var isConverting = chatState.phase === 'converting';
    var isDone = chatState.phase === 'done';

    dom.setupView.hidden = !isSetup;
    dom.setupView.classList.toggle('is-hidden', !isSetup);

    dom.convertingView.hidden = !isConverting;
    dom.convertingView.classList.toggle('is-hidden', !isConverting);

    dom.doneView.hidden = !isDone;
    dom.doneView.classList.toggle('is-hidden', !isDone);

    dom.resetBtn.disabled = isConverting;
    dom.resetBtn.hidden = isConverting || (isSetup && !chatState.mode && !chatState.attachedFile);

    if (isSetup) {
      syncStepStates();
    } else if (isConverting) {
      renderConvertingMeta();
    } else if (isDone) {
      renderDoneView();
    }
  }

  function setError(message) {
    chatState.errorText = message || '';
    if (!dom.errorBanner) {
      return;
    }
    if (!chatState.errorText) {
      dom.errorBanner.textContent = '';
      dom.errorBanner.classList.add('is-hidden');
      dom.errorBanner.hidden = true;
      return;
    }
    dom.errorBanner.textContent = chatState.errorText;
    dom.errorBanner.hidden = false;
    dom.errorBanner.classList.remove('is-hidden');
  }

  function downloadCsvFile(csvContent, filename) {
    var blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    var url = URL.createObjectURL(blob);
    var link = document.createElement('a');
    link.href = url;
    link.download = filename || 'quiz.csv';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    window.setTimeout(function () {
      URL.revokeObjectURL(url);
    }, 1000);
  }

  function openGeneratedCsvInMode(csvContent, filename, targetMode) {
    var page = currentPage();
    if (targetMode === 'quiz') {
      if (page === 'quiz' && typeof app.loadQuizCsvText === 'function') {
        close();
        app.loadQuizCsvText(csvContent, filename || 'quiz.csv');
        return;
      }
      try {
        window.sessionStorage.setItem(
          PENDING_CSV_KEY,
          JSON.stringify({
            targetMode: 'quiz',
            fileName: filename || 'quiz.csv',
            csvText: csvContent
          })
        );
      } catch (err) {
        // Ignore storage errors
      }
      window.location.href = 'quiz.html';
      return;
    }

    if (page === 'flashcards' && app.Flashcards && typeof app.Flashcards.loadCsvText === 'function') {
      close();
      app.Flashcards.loadCsvText(csvContent, filename || 'flashcards.csv');
      return;
    }
    try {
      window.sessionStorage.setItem(
        PENDING_CSV_KEY,
        JSON.stringify({
          targetMode: 'flashcards',
          fileName: filename || 'flashcards.csv',
          csvText: csvContent
        })
      );
    } catch (err2) {
      // Ignore storage errors
    }
    window.location.href = 'flashcards.html';
  }

  function sanitizeOutputFilename(rawName, fallback) {
    var base = String(rawName || '')
      .replace(/[\u0000-\u001F\u007F]/g, '')
      .trim()
      .toLowerCase()
      .replace(/\.csv$/i, '')
      .replace(/[^a-z0-9-_]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 48);
    return base ? base + '.csv' : fallback;
  }

  function validateSelectedAttachment(file) {
    if (!file) {
      return null;
    }
    var rawName = typeof file.name === 'string' ? file.name : '';
    if (!rawName || rawName.indexOf('\u0000') !== -1 || /[\\/]/.test(rawName)) {
      return tr('chat_err_invalid_filename', 'Invalid filename.');
    }
    if (rawName.trim().length > 255) {
      return tr('chat_err_filename_long', 'Filename is too long (maximum 255 characters).');
    }
    var lowerName = rawName.trim().toLowerCase();
    var dotIdx = lowerName.lastIndexOf('.');
    var ext = dotIdx > 0 ? lowerName.slice(dotIdx) : '';
    if (ext === '.ppt' || ext === '.doc') {
      return tr(
        'chat_err_legacy_office',
        'Legacy binary .ppt / .doc files are not supported directly. Export as .pptx, .docx, or .pdf and upload again.'
      );
    }
    if (!ext || ALLOWED_EXTS.indexOf(ext) === -1) {
      return tr(
        'chat_err_unsupported_type',
        'Unsupported file type. Upload PDF, PPTX, DOCX, ODP/ODT, TXT, MD, CSV, or PNG/JPG/WEBP.'
      );
    }
    if (typeof file.size !== 'number' || !isFinite(file.size) || file.size <= 0) {
      return tr('chat_err_empty_file', 'The selected file is empty.');
    }
    if (file.size > MAX_FILE_BYTES) {
      return tr('chat_err_file_size', 'File is too large. Maximum supported size is 25 MB.');
    }
    return null;
  }

  function attachFile(file) {
    if (!file) {
      return;
    }
    if (!chatState.mode || !chatState.language || !chatState.count) {
      setError(tr('chat_err_missing_steps', 'Please choose Version, Language, and Count first.'));
      return;
    }
    var err = validateSelectedAttachment(file);
    if (err) {
      setError(err);
      return;
    }
    setError('');
    chatState.attachedFile = file;
    syncPhaseView();
  }

  function getSelectedPromptTemplate() {
    if (!app.PromptData) {
      return '';
    }
    var base = '';
    if (chatState.mode === 'flashcards') {
      base =
        chatState.language === 'sq'
          ? app.PromptData.FLASHCARD_AI_PROMPT_SQ
          : app.PromptData.FLASHCARD_AI_PROMPT_EN;
    } else {
      base =
        chatState.language === 'sq'
          ? app.PromptData.AI_PROMPT_SQ
          : app.PromptData.AI_PROMPT_EN;
    }
    if (typeof base !== 'string') {
      return '';
    }
    return base.replace('[40]', '[' + chatState.count + ']');
  }

  function startConversion() {
    if (chatState.phase === 'converting') {
      return;
    }
    if (!chatState.mode || !chatState.language || !chatState.count) {
      setError(tr('chat_err_missing_steps', 'Please choose Version, Language, and Count first.'));
      return;
    }
    if (!chatState.attachedFile) {
      setError(
        tr('chat_err_missing_input', 'Please attach a study file (PDF, PPTX, DOCX, TXT, or image) first.')
      );
      return;
    }

    var fileErr = validateSelectedAttachment(chatState.attachedFile);
    if (fileErr) {
      setError(fileErr);
      return;
    }

    setError('');
    chatState.result = null;
    chatState.phase = 'converting';
    syncPhaseView();

    var promptTemplate = getSelectedPromptTemplate();
    var formData = new FormData();
    formData.append('message', '');
    formData.append('mode', chatState.mode);
    formData.append('language', chatState.language);
    formData.append('count', chatState.count);
    if (promptTemplate) {
      formData.append('promptTemplate', promptTemplate);
    }
    formData.append('history', '[]');
    formData.append('file', chatState.attachedFile, chatState.attachedFile.name);

    fetch('/api/gemini/convert', {
      method: 'POST',
      body: formData
    })
      .then(function (res) {
        return res
          .json()
          .catch(function () {
            return {};
          })
          .then(function (data) {
            if (!res.ok) {
              throw new Error(data.error || 'Request failed (' + res.status + ').');
            }
            return data;
          });
      })
      .then(function (data) {
        var maxCsvBytes = (app.CONSTANTS && app.CONSTANTS.MAX_CSV_BYTES) || 250000;
        if (
          !data ||
          typeof data.csvContent !== 'string' ||
          data.csvContent.length === 0 ||
          data.csvContent.length > maxCsvBytes ||
          (data.csvType !== 'quiz' && data.csvType !== 'flashcards')
        ) {
          throw new Error((data && data.reply) || tr('chat_err_generic', 'Conversion failed. Please try again.'));
        }
        var defaultFile = data.csvType === 'flashcards' ? 'flashcards.csv' : 'quiz.csv';
        var itemCount = typeof data.itemCount === 'number' && isFinite(data.itemCount)
          ? Math.max(1, Math.min(50, Math.round(data.itemCount)))
          : 0;
        chatState.result = {
          reply: typeof data.reply === 'string' ? data.reply.replace(/[\u0000-\u001F\u007F]/g, ' ').trim() : '',
          csvType: data.csvType,
          filename: sanitizeOutputFilename(data.filename, defaultFile),
          csvContent: data.csvContent,
          itemCount: itemCount,
          previewItems: Array.isArray(data.previewItems) ? data.previewItems.slice(0, 3) : []
        };
        chatState.phase = 'done';
        syncPhaseView();
      })
      .catch(function (err) {
        chatState.phase = 'setup';
        setError(err && err.message ? err.message : tr('chat_err_generic', 'Conversion failed. Please try again.'));
        syncPhaseView();
      });
  }

  function resetConverter() {
    if (chatState.phase === 'converting') {
      return;
    }
    chatState.phase = 'setup';
    chatState.mode = null;
    chatState.language = null;
    chatState.count = null;
    chatState.attachedFile = null;
    chatState.result = null;
    if (dom.fileInput) {
      dom.fileInput.value = '';
    }
    setError('');
    syncPhaseView();
  }

  function open() {
    if (!initialized) {
      init();
    }
    if (chatState.phase !== 'converting') {
      resetConverter();
    }
    lastFocusedEl = document.activeElement;
    refreshStaticLabels();
    syncPhaseView();

    chatState.isOpen = true;
    dom.backdrop.hidden = false;
    dom.backdrop.classList.remove('is-hidden');

    if (dom.quizTab && chatState.phase === 'setup') {
      dom.quizTab.focus();
    } else if (dom.closeBtn) {
      dom.closeBtn.focus();
    }
  }

  function close() {
    if (!dom.backdrop) {
      return;
    }
    chatState.isOpen = false;
    dom.backdrop.classList.add('is-hidden');
    dom.backdrop.hidden = true;
    if (lastFocusedEl && typeof lastFocusedEl.focus === 'function') {
      lastFocusedEl.focus();
    }
    lastFocusedEl = null;
  }

  function isOpen() {
    return chatState.isOpen;
  }

  function wireDomEvents() {
    dom.closeBtn.addEventListener('click', close);
    dom.resetBtn.addEventListener('click', resetConverter);

    dom.backdrop.addEventListener('click', function (event) {
      if (event.target === dom.backdrop) {
        close();
      }
    });

    dom.modeTabs.addEventListener('click', function (event) {
      if (chatState.phase !== 'setup') {
        return;
      }
      var btn = event.target.closest('.converter-choice-btn');
      if (!btn) {
        return;
      }
      var mode = btn.getAttribute('data-chat-mode');
      if (mode === 'quiz' || mode === 'flashcards') {
        chatState.mode = mode;
        setError('');
        syncPhaseView();
      }
    });

    dom.langTabs.addEventListener('click', function (event) {
      if (chatState.phase !== 'setup' || !chatState.mode) {
        return;
      }
      var btn = event.target.closest('.converter-choice-btn');
      if (!btn || btn.disabled) {
        return;
      }
      var lang = btn.getAttribute('data-chat-lang');
      if (lang === 'en' || lang === 'sq') {
        chatState.language = lang;
        setError('');
        syncPhaseView();
      }
    });

    dom.countTabs.addEventListener('click', function (event) {
      if (chatState.phase !== 'setup' || !chatState.mode || !chatState.language) {
        return;
      }
      var btn = event.target.closest('.converter-choice-btn');
      if (!btn || btn.disabled) {
        return;
      }
      var count = btn.getAttribute('data-chat-count');
      if (count && COUNT_OPTIONS.indexOf(count) !== -1) {
        chatState.count = count;
        setError('');
        syncPhaseView();
      }
    });

    dom.attachBtn.addEventListener('click', function () {
      if (dom.attachBtn.disabled) {
        return;
      }
      dom.fileInput.click();
    });

    dom.fileInput.addEventListener('change', function () {
      if (dom.fileInput.files && dom.fileInput.files.length > 0) {
        attachFile(dom.fileInput.files[0]);
      }
    });

    dom.removeFileBtn.addEventListener('click', function () {
      chatState.attachedFile = null;
      dom.fileInput.value = '';
      setError('');
      syncPhaseView();
    });

    dom.convertBtn.addEventListener('click', startConversion);

    ['dragenter', 'dragover'].forEach(function (evtName) {
      dom.dropArea.addEventListener(evtName, function (event) {
        event.preventDefault();
        event.stopPropagation();
        if (chatState.phase === 'setup' && chatState.mode && chatState.language && chatState.count) {
          dom.dropArea.classList.add('is-dragover');
        }
      });
    });

    ['dragleave', 'drop'].forEach(function (evtName) {
      dom.dropArea.addEventListener(evtName, function (event) {
        event.preventDefault();
        event.stopPropagation();
        dom.dropArea.classList.remove('is-dragover');
      });
    });

    dom.dropArea.addEventListener('drop', function (event) {
      if (chatState.phase !== 'setup') {
        return;
      }
      var files = event.dataTransfer ? event.dataTransfer.files : null;
      if (files && files.length > 0) {
        attachFile(files[0]);
      }
    });

    document.addEventListener('keydown', function (event) {
      if (event.key === 'Escape' && chatState.isOpen) {
        event.preventDefault();
        close();
      }
    });
  }

  function wirePageTriggers() {
    var navChatBtn = document.getElementById('nav-ai-chat-btn');
    var quizConvBtn = document.getElementById('quiz-open-converter-btn');
    var fcConvBtn = document.getElementById('fc-open-converter-btn');

    if (navChatBtn) {
      navChatBtn.addEventListener('click', function () {
        open();
      });
    }
    if (quizConvBtn) {
      quizConvBtn.addEventListener('click', function () {
        open();
      });
    }
    if (fcConvBtn) {
      fcConvBtn.addEventListener('click', function () {
        open();
      });
    }
  }

  function init() {
    if (initialized) {
      return;
    }
    initialized = true;

    buildModalDom();
    wireDomEvents();
    wirePageTriggers();
    refreshStaticLabels();
    syncPhaseView();

    if (app.I18n && typeof app.I18n.onChange === 'function') {
      app.I18n.onChange(function () {
        refreshStaticLabels();
        syncPhaseView();
      });
    }
  }

  app.GeminiChat = {
    init: init,
    open: open,
    close: close,
    isOpen: isOpen,
    PENDING_CSV_KEY: PENDING_CSV_KEY
  };
})(window.QuizApp);
