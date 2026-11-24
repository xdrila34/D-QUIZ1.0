/**
 * js/i18n.js
 * Responsibility: Bilingual UI localization (English & Shqip) for QUIZZARD
 * across index.html, quiz.html, flashcards.html, and dynamic JS views.
 * Uses textContent-only DOM updates for complete XSS safety.
 * Dependencies: js/state.js
 */
(function (app) {
  'use strict';

  var LANG_KEY = 'csv_quiz_maker_lang';
  var currentLang = 'en';
  var listeners = [];

  var DICT = {
    en: {
      // Navbar
      nav_home: 'Home',
      nav_tutorial: 'Tutorial',
      nav_flashcards: 'Flashcards',
      nav_quiz: 'Quiz',
      nav_privacy: 'Privacy Policy',
      nav_account: 'Account',
      nav_sign_in: 'Sign In',
      nav_ai_prompt: 'AI Prompt',

      // Settings Gear Popover
      settings_title: 'Settings',
      settings_theme: 'Theme',
      theme_light: 'Light',
      theme_dark: 'Dark',
      settings_language: 'Language',
      lang_en: 'English',
      lang_sq: 'Shqip',
      lang_abbr_en: 'ENG',
      lang_abbr_sq: 'ALB',
      settings_hint_title: 'Language',
      settings_hint_body:
        'Use this gear icon anytime to change the interface language (English / Shqip).',
      settings_hint_close: 'Dismiss tip',

      // Home Page
      home_kicker: 'Use without an account \u00b7 Sign in anytime to save scores & CSVs',
      home_hero_title: 'Turn course material into exam-ready quizzes and flashcards',
      home_hero_subtitle:
        'Turn professors\u2019 presentations into easy-to-learn quizzes and flashcards in seconds. Built for university students, QUIZZARD by Drilon Latifi lets you study right away in your browser without an account\u2014and if you want to save your quiz scores, track progress, or keep uploaded CSVs across sessions, you can open a free account anytime.',
      home_start_quiz: 'Start a Quiz',
      home_study_fc: 'Study Flashcards',
      home_how_to_use: 'How to use (Tutorial)',
      home_preview_title: 'Try both study modes live',
      home_preview_desc:
        'Select an answer on the sample quiz or tap the 3D flashcard to flip it\u2014no file upload required.',
      home_modes_title: 'Two ways to study from one CSV workflow',
      home_modes_desc:
        'Every file is parsed and validated directly in your browser with support for up to 50 items, UTF-8 characters, and instant feedback.',
      mode1_index: '01. Assessment Mode',
      mode1_title: 'Multiple-Choice Quiz',
      mode1_desc:
        'Test your recall under real timing. Questions shuffle on every attempt while options A\u2013D stay aligned with explanations for clear post-quiz review.',
      mode1_p1: 'Live stopwatch accurate across background tabs',
      mode1_p2: 'Question navigator with answered and unanswered states',
      mode1_p3: 'Score ring, time-per-question stats, and filtered answer review',
      mode1_cta: 'Open Quiz Maker',
      mode2_index: '02. Active Recall Mode',
      mode2_title: 'Interactive 3D Flashcards',
      mode2_desc:
        'Study definitions, concepts, and comparisons one card at a time. Upload a dedicated flashcard CSV or drop in any Quiz CSV for automatic conversion.',
      mode2_p1: 'Smooth 3D card flip with optional front-of-card hints',
      mode2_p2: 'Self-rating controls to mark cards as Know It or Study Again',
      mode2_p3: 'One-click loop to drill missed cards only after finishing',
      mode2_cta: 'Open Flashcards',

      // Home Tutorial
      tut_title: 'How to Use This Website',
      tut_desc:
        'Turn your professor\u2019s lecture slides into a study session in four quick steps: grab the slides, copy our prompt, generate a CSV with an AI agent, and upload it here.',
      tut_s1_num: 'Step 01',
      tut_s1_title: 'Get your professor\u2019s presentation',
      tut_s1_text:
        'Download the lecture slides, PDF deck, or course notes provided by your professor for the topic you want to study.',
      tut_s2_num: 'Step 02',
      tut_s2_title: 'Copy the prompt & send to an AI agent',
      tut_s2_text:
        'Click AI Prompt in the navigation bar, choose Quiz or Flashcards and English or Shqip, then paste the prompt along with your professor\u2019s slides into an AI agent model (such as Claude, ChatGPT, Gemini, Grok, or Perplexity).',
      tut_s3_num: 'Step 03',
      tut_s3_title: 'Download the generated CSV file',
      tut_s3_text:
        'The AI model will output a formatted .csv file based on your lecture material. Save or download that .csv file to your device (up to 50 questions or flashcards).',
      tut_s4_num: 'Step 04',
      tut_s4_title: 'Upload it to the website & study',
      tut_s4_text:
        'Open Quiz or Flashcards on this site, upload your .csv file to validate it locally in your browser, and start practicing right away (Flashcards also accepts Quiz CSVs). Want to see every click first? The interactive 20-step guide below walks you through copying the prompt, generating your CSV with an AI model, and launching a quiz.',
      tut_jump_walkthrough: 'Try Interactive Walkthrough',
      tut_walkthrough_title: 'Interactive Walkthrough',
      tut_walkthrough_desc:
        'Click through the 20 interactive steps below to follow the complete flow from copying the AI prompt and generating a CSV to uploading it and starting a quiz.',
      tut_flow_title: 'Study Workflow',
      tut_flow_pres: 'Professor Presentation',
      tut_flow_pres_sub: 'Lecture slides / PDF',
      tut_flow_prompt: 'Prompt',
      tut_flow_prompt_sub: 'Version \u00b7 Language \u00b7 Count',
      tut_flow_ai: 'AI Model',
      tut_flow_ai_sub: 'Claude \u00b7 ChatGPT \u00b7 Gemini',
      tut_flow_csv: 'CSV File',
      tut_flow_csv_sub: 'Upload locally',
      tut_flow_fc: 'Flashcards',
      tut_flow_fc_sub: 'Active recall',
      tut_flow_quiz: 'Quiz',
      tut_flow_quiz_sub: 'Practice test',
      tut_open_prompt: 'Open AI Prompt',
      tut_copy_prompt_btn: 'Copy AI Prompt',
      contact_title: 'Encountered an error? Let me know',
      contact_desc:
        'If you spot a bug, a CSV validation issue, or anything broken while studying, send a quick message below and I will look into it.',
      contact_email_label: 'Your Email',
      contact_email_ph: 'you@example.com',
      contact_area_label: 'Where did the issue happen?',
      contact_area_home: 'General / Home Page',
      contact_area_quiz: 'Quiz Mode',
      contact_area_fc: 'Flashcards Mode',
      contact_area_csv: 'CSV Upload / Validation',
      contact_area_prompt: 'AI Prompt Generator',
      contact_area_other: 'Other',
      contact_message_label: 'Describe the error',
      contact_message_ph:
        'Tell me what happened, which file or button you used, and what browser you are on...',
      contact_note: 'Please do not include sensitive passwords or private files.',
      contact_submit: 'Send Report',
      contact_sending: 'Sending...',
      contact_cooldown_btn: 'Wait {time}',
      contact_cooldown_msg: 'Please wait {time} before sending another report.',
      contact_success: 'Thank you! Your report has been sent.',
      contact_error_generic: 'Something went wrong while sending your message. Please try again.',
      contact_error_email: 'Please enter a valid email address.',
      contact_error_email_long: 'Email address must be 254 characters or fewer.',
      contact_error_area: 'Please choose a valid option from the dropdown.',
      contact_error_message: 'Please describe the error before sending.',
      contact_error_message_long: 'Message is too long (maximum 2,000 characters).',
      priv_title: 'Privacy Policy',
      priv_subtitle:
        'QUIZZARD by D.L lets you study immediately in your browser without an account, while keeping optional saved scores and CSVs private to your account.',
      priv_updated: 'Last updated: November 2026',
      priv_s1_num: '01. Study Data',
      priv_s1_title: 'Local Study & Optional Account Sync',
      priv_s1_text:
        'Every CSV file you upload runs directly inside your browser so you can study without an account. If you choose to open an account and sign in, your uploaded CSV files and quiz scores are saved securely to your personal library.',
      priv_s2_num: '02. Browser Storage',
      priv_s2_title: 'Preferences & Spam Cooldown',
      priv_s2_text:
        "We do not use advertising trackers, analytics scripts, or tracking cookies. We only store lightweight values in your browser's localStorage to remember your experience:",
      priv_s2_li1: 'Selected appearance theme (Dark by default, or Light)',
      priv_s2_li2: 'Selected interface language (English or Shqip)',
      priv_s2_li3: 'Timestamp of your last error report (for the 5-minute anti-spam cooldown)',
      priv_s3_num: '03. Contact Form',
      priv_s3_title: 'Error Reports via Formspree',
      priv_s3_text:
        "If you voluntarily submit the error-report form on the home page, your email address, selected area, and message are sent via Formspree (formspree.io), including Formspree's spam and CAPTCHA verification. This information is used solely to investigate bugs and reply to your message.",
      priv_s4_num: '04. Third-Party Services',
      priv_s4_title: 'External AI Links & Web Fonts',
      priv_s4_text:
        'Links inside the Suggested AI menu (such as Claude, ChatGPT, Gemini, Grok, and Perplexity) open external websites governed by their own privacy policies. Font stylesheets are loaded from Google Fonts to render typography consistently across devices.',
      priv_s5_title: 'Your Choices & Questions',
      priv_s5_text:
        "You can use QUIZZARD without creating an account, clear saved browser preferences anytime from your browser's site data settings, or delete saved CSVs and score records directly inside your Account page.",
      priv_contact_cta: 'Go to Contact Form',
      priv_back_home: 'Back to Home',
      footer_note: 'Use instantly in your browser without an account, or sign in anytime to save CSVs and quiz scores.',

      // Shared Upload & Modals
      drop_title: 'Drag and drop your CSV file here',
      browse_file: 'Browse file',
      remove_file: 'Remove file / Upload another',
      generate_prompt_link: 'Generate with AI Prompt',
      copy_prompt: 'Copy Prompt',
      copied_prompt: 'Copied \u2713',
      suggested_ai: 'Suggested AI',
      modal_version_label: 'Version',
      modal_lang_label: 'Language',
      modal_question_count_label: 'Questions',
      modal_question_count_tip: 'more slides = more questions',
      modal_question_count_aria: 'Question count tip',
      prompt_gate_title: 'Select your options first',
      prompt_gate_both: 'Choose a Version (Quiz or Flashcards) and a Language (English or Shqip) above to generate your AI prompt.',
      prompt_gate_lang: 'Choose a Language (English or Shqip) above to reveal your AI prompt.',
      prompt_gate_mode: 'Choose a Version (Quiz or Flashcards) above to reveal your AI prompt.',
      modal_prompt_title_home: 'AI CSV Prompt Generator',
      modal_prompt_desc_home:
        'Choose the mode and language below, then copy the prompt and give it to any AI agent with your study material.',
      modal_prompt_title_quiz: 'AI Quiz CSV Prompt',
      modal_prompt_desc_quiz:
        'Copy this prompt and give it to any AI agent. It will generate a CSV file in the exact format this website accepts.',
      modal_prompt_title_fc: 'AI Flashcards CSV Prompt',
      modal_prompt_desc_fc:
        'Copy this prompt and give it to any AI agent. It will generate a Flashcards CSV file in the exact format this website accepts.',
      confirm_cancel: 'Cancel',
      confirm_accept: 'Confirm',
      confirm_default_title: 'Confirm Action',

      // Quiz Upload & Tutorial
      quiz_hero_title: 'Turn any CSV into a timed quiz',
      quiz_hero_subtitle:
        'Upload a formatted CSV file of multiple-choice questions to start an interactive quiz right in your browser.',
      quiz_drop_meta: 'UTF-8 comma-separated \u00b7 Up to 50 questions',
      quiz_start_btn: '\u2705 Ready \u2013 Start Quiz',
      quiz_format_title: 'Required CSV Format',
      quiz_rule_1: 'Required columns: question, option_a, option_b, correct_answer (A, B, C, or D).',
      quiz_rule_2: 'Optional columns: option_c, option_d (if D is filled, C is required), and explanation.',
      quiz_rule_3:
        'Limits & encoding: UTF-8 comma-separated, 1 to 50 questions, wrap fields containing commas or quotes in double quotes.',
      quiz_tut_title: 'How to Use Quiz Mode',
      quiz_tut_desc: 'Create a formatted CSV from your study notes and launch a timed quiz in four quick steps.',
      quiz_tut_s1_title: 'Copy the Quiz AI Prompt',
      quiz_tut_s1_text:
        'Click AI Prompt in the top bar, choose English or Shqip, and copy the prompt into any AI assistant alongside your lecture slides or notes.',
      quiz_tut_s2_title: 'Download or check your CSV',
      quiz_tut_s2_text:
        'Save the generated .csv file (up to 50 questions) and verify it matches the required column structure above.',
      quiz_tut_s3_title: 'Upload & validate locally',
      quiz_tut_s3_text:
        'Open Quiz Mode and drag your file into the upload box. Everything validates offline in your browser and reports exact row numbers if any field needs adjustment.',
      quiz_tut_s4_title: 'Take the quiz & review',
      quiz_tut_s4_text:
        'Use keys 1\u20134 or A\u2013D to answer and Arrow keys to move between questions. Finish to inspect your score ring and explanations.',

      // Quiz Active & Results
      quiz_prev: 'Previous',
      quiz_next: 'Next',
      quiz_finish: 'Finish Quiz',
      quiz_nav_title: 'Question Navigator',
      quiz_nav_hint: 'Keys 1\u20134 or A\u2013D to answer \u00b7 Arrows to navigate',
      quiz_progress_of: 'Question {current} of {total}',
      quiz_answered_count: '{count} answered',
      quiz_results_score: 'You scored {correct} / {total}',
      quiz_retry: 'Retry Quiz',
      quiz_upload_new: 'Upload New CSV',
      stat_correct: 'Correct',
      stat_incorrect: 'Incorrect',
      stat_unanswered: 'Unanswered',
      stat_total_time: 'Total Time',
      stat_avg_time: 'Avg / Question',
      review_title: 'Review Answers',
      filter_all: 'All',
      filter_correct: 'Correct',
      filter_incorrect: 'Incorrect',
      filter_unanswered: 'Unanswered',
      review_q_num: 'Question {num}',
      review_your_answer: 'Your Answer',
      review_correct_answer: 'Correct Answer',
      review_not_answered: 'Not answered',
      review_explanation: 'Explanation: ',
      review_empty_all: 'No questions to review.',
      review_empty_correct: 'No correct answers in this attempt.',
      review_empty_incorrect: 'No incorrect answers to review.',
      review_empty_unanswered: 'No unanswered questions.',
      fb_90: 'Excellent! You demonstrated outstanding mastery of this quiz.',
      fb_70: 'Good job! You have a solid grasp of the material.',
      fb_50: 'Keep practicing! Review the missed questions below to improve.',
      fb_0: "Don't give up, try again! Review the explanations and give it another shot.",
      confirm_leave_quiz_title: 'Leave Current Quiz?',
      confirm_leave_quiz_home:
        'A quiz is currently in progress. Returning Home will discard your answers and stop the timer.',
      confirm_leave_quiz_page:
        'A quiz is currently in progress. Leaving this page will discard your answers and stop the timer.',
      confirm_leave_quiz_tut:
        'A quiz is currently in progress. Viewing the tutorial will discard your answers and stop the timer.',
      confirm_leave_btn: 'Leave Quiz',
      confirm_continue_btn: 'Continue Quiz',
      confirm_finish_title: 'Finish Quiz?',
      confirm_finish_msg: 'You have {count} unanswered {unit}. Finish anyway?',
      confirm_keep_answering: 'Keep Answering',
      unit_question_one: 'question',
      unit_question_many: 'questions',

      // Flashcards Upload & Tutorial
      fc_hero_title: 'Turn any CSV into study flashcards',
      fc_hero_subtitle:
        'Upload a Flashcards CSV (front,back,hint) or an existing Quiz CSV to study with flip cards and self-rating.',
      fc_drop_meta: 'Accepts Flashcard CSV or Quiz CSV \u00b7 Up to 50 cards',
      fc_start_btn: '\u2705 Ready \u2013 Start Studying',
      fc_format_title: 'Accepted CSV Formats',
      fc_rule_1: 'Flashcard CSV: front and back are required; hint is optional.',
      fc_rule_2:
        'Quiz CSV compatible: You can also upload any 7-column Quiz CSV and it will convert automatically.',
      fc_rule_3:
        'Limits & encoding: UTF-8 comma-separated, 1 to 50 cards, wrap fields containing commas or quotes in double quotes.',
      fc_tut_title: 'How to Use Flashcards Mode',
      fc_tut_desc: 'Turn lecture slides into a 3D flip deck or reuse any existing Quiz CSV file in four steps.',
      fc_tut_s1_title: 'Copy the Flashcards AI Prompt',
      fc_tut_s1_text:
        'Click AI Prompt in the top bar, pick English or Shqip, and paste it with your lecture PDF to generate a front,back,hint CSV.',
      fc_tut_s2_title: 'Upload Flashcards or Quiz CSV',
      fc_tut_s2_text:
        'Open Flashcards Mode and drop either a 3-column Flashcard CSV or a 7-column Quiz CSV. Quiz CSVs automatically convert questions and correct answers into flashcards.',
      fc_tut_s3_title: 'Flip cards & reveal hints',
      fc_tut_s3_text:
        'Press Space or Enter (or click the card) to flip between prompt and answer, and press H to toggle front-of-card hints.',
      fc_tut_s4_title: 'Self-rate & drill missed cards',
      fc_tut_s4_text:
        'Press 1 for Study Again or 2 for Know It, and finish the deck to drill only the cards marked Study Again.',

      // Flashcards Study & Summary
      fc_shuffle: 'Shuffle Deck',
      fc_finish: 'Finish Session',
      fc_front_label: 'Front \u00b7 Prompt',
      fc_back_label: 'Back \u00b7 Answer',
      fc_flip_front_cue: 'Click card or press Space to reveal answer',
      fc_flip_back_cue: 'Click card or press Space to flip back',
      fc_show_hint: 'Show Hint (H)',
      fc_hide_hint: 'Hide Hint (H)',
      fc_again_btn: 'Study Again (1)',
      fc_flip_btn: 'Flip Card',
      fc_known_btn: 'Know It (2)',
      fc_nav_title: 'Deck Navigator',
      fc_nav_hint: 'Space to flip \u00b7 1 Again / 2 Know It \u00b7 Arrows to move',
      fc_progress_of: 'Card {current} of {total}',
      fc_mastery_counts: '{known} known \u00b7 {again} study again',
      fc_status_known: 'Known',
      fc_status_again: 'Study Again',
      fc_summary_title: 'Session complete',
      fc_summary_title_pct: 'Session complete \u2014 {pct}% known',
      fc_summary_fb_all_known: 'Great mastery! Every card in this deck was marked as Known.',
      fc_summary_fb_good: 'Strong progress! Review the remaining Study Again cards to lock them in.',
      fc_summary_fb_keep_going: 'Keep drilling! Focus on the Study Again cards until every concept clicks.',
      fc_study_missed: 'Study Missed Cards Only ({count})',
      fc_restart_deck: 'Restart Full Deck',
      fc_stat_total: 'Total Cards',
      fc_stat_known: 'Know It',
      fc_stat_again: 'Study Again',
      fc_stat_unreviewed: 'Unreviewed',

      // Upload Feedback
      upload_success_quiz: 'File loaded successfully \u2013 {count} {unit} detected',
      upload_success_fc: 'File loaded successfully \u2013 {count} {unit} detected ({format})',
      upload_fc_unit_one: 'flashcard',
      upload_fc_unit_many: 'flashcards',
      upload_fc_from_quiz: 'converted from Quiz CSV',
      upload_fc_from_fc: 'Flashcard CSV',
      upload_error_one: 'Could not load CSV file (1 issue found)',
      upload_error_many: 'Could not load CSV file ({count} issues found)',
      upload_empty_file: 'The selected CSV file is empty.',
      upload_read_error: 'Failed to read the selected file. Please check file permissions and try again.',

      // Saved CSV Library (Ctrl+Shift+A)
      vault_title: 'Saved CSV Library',
      vault_desc: 'Quickly load any bundled CSV directly into Quiz or Flashcards mode, or download a copy.',
      vault_search_ph: 'Filter CSV files by topic or filename...',
      vault_count_one: '{count} CSV file',
      vault_count_many: '{count} CSV files',
      vault_empty: 'No CSV files match your search.',
      vault_badge_quiz: 'Quiz CSV',
      vault_badge_fc: 'Flashcards CSV',
      vault_open_quiz: 'Open in Quiz',
      vault_open_fc: 'Open in Flashcards',
      vault_download: 'Download CSV',
      vault_close: 'Close CSV Library',
      vault_load_error: 'Could not load the selected CSV file. Please try again.',
      unit_card_one: 'card',
      unit_card_many: 'cards',

      // Cloud Sync Bars
      cloud_csv_saved: 'Saved to your account CSV library.',
      cloud_open_library: 'View Library',
      cloud_saving_csv: 'Saving CSV to your account...',
      cloud_save_failed: 'Could not save to your account.',
      cloud_signin_csv_prompt: 'Sign in to save this CSV & track scores.',
      cloud_saving_score: 'Saving score to your account...',
      cloud_score_saved: 'Score & CSV saved to your account.',
      cloud_view_scores: 'View Score History',
      cloud_signin_score_prompt: 'Sign in to save this score & CSV to your account.',

      // Account Page
      acc_loading: 'Connecting to your account...',
      acc_kicker: 'Personal Study Vault',
      acc_signin_title: 'Your CSV Library & Score History',
      acc_signin_desc:
        'Sign in with your Google account to save uploaded quiz and flashcard CSV files, track your quiz scores over time, and retry past quizzes in one click.',
      acc_b1_title: 'Saved CSV Library',
      acc_b1_desc: 'Keep your uploaded Quiz and Flashcard CSVs accessible across sessions and devices.',
      acc_b2_title: 'Detailed Score Tracking',
      acc_b2_desc: 'Every completed quiz records accuracy, timing, and question breakdowns automatically.',
      acc_b3_title: 'One-Click Quiz Retry',
      acc_b3_desc: 'Relaunch any saved CSV or past attempt as a freshly shuffled timed quiz anytime.',
      acc_google_btn: 'Continue with Google',
      acc_sign_out: 'Sign Out',
      acc_stat_quizzes: 'Quizzes Taken',
      acc_stat_avg: 'Average Score',
      acc_stat_best: 'Best Score',
      acc_stat_csvs: 'Saved CSVs',
      acc_tab_csvs: 'Saved CSV Files',
      acc_tab_scores: 'Score History',
      acc_search_ph: 'Search saved CSV files...',
      acc_upload_save_btn: 'Upload & Save CSV',
      acc_csv_empty_all:
        'No CSV files saved yet. Upload a CSV above or take a quiz to automatically save it here.',
      acc_csv_empty_filter: 'No saved CSV files match your current filter.',
      acc_scores_empty:
        'No completed quiz scores yet. Finish a quiz in Quiz Mode to record your score history here.',
      acc_upload_invalid: 'This file does not match Quiz CSV or Flashcard CSV format.',
      acc_csv_already_saved: 'This CSV is already in your saved library.',
      acc_csv_saved_success: 'CSV file saved to your account library.',
      acc_save_error: 'Could not save CSV file.',
      acc_rename_label: 'CSV Title',
      acc_rename_empty: 'Please enter a valid CSV title.',
      acc_rename_long: 'CSV title must be 140 characters or fewer.',
      acc_rename_invalid: 'CSV title contains invalid control characters.',
      acc_save: 'Save',
      acc_best_short: 'Best: {pct}%',
      acc_attempts_short: '{count} attempts \u00b7 Last {last}%',
      acc_start_quiz: 'Start Quiz',
      acc_rename: 'Rename',
      acc_delete: 'Delete',
      acc_confirm_delete_csv_title: 'Delete Saved CSV?',
      acc_confirm_delete_csv_msg: '"{title}" will be permanently removed from your account library.',
      acc_score_ratio: 'Score',
      acc_csv_removed: 'Source CSV Removed',
      acc_confirm_delete_score_title: 'Delete Score Record?',
      acc_confirm_delete_score_msg: 'Remove this {pct}% attempt for "{title}" from your score history?',

      // Dedicated Login Screen Modal
      login_kicker: 'QUIZZARD CLOUD ACCOUNT',
      login_title: 'Sign In to QUIZZARD',
      login_desc:
        'Access your saved CSV library, record every timed quiz score automatically, and retry past quizzes from any device.',
      login_signing_in: 'Connecting to Google...',
      login_open_account: 'Open Account Page',
      login_privacy_note: 'Your CSV files remain private to your account.',
      login_close_aria: 'Close Sign In dialog',
      login_popup_blocked: 'Pop-up was blocked by your browser. Please allow pop-ups and try again.',
      login_rate_limited:
        'Too many login attempts (max 5 per 15 minutes). Please wait {time} before trying again.',

      // Owner Console (accessed via shortcut only)
      adm_kicker: 'Owner Console',
      adm_title: 'Platform Users & Study Vault Control',
      adm_subtitle: 'Monitor registered accounts, platform quiz performance, and admin access.',
      adm_loading: 'Verifying owner session...',
      adm_signin_title: 'Owner Authentication Required',
      adm_signin_desc: 'Sign in with an authorized owner Google account to open the administration console.',
      adm_signin_btn: 'Sign In as Owner',
      adm_denied_title: 'Access Restricted',
      adm_denied_desc: 'The signed-in account ({email}) does not have owner privileges for this console.',
      adm_owners_unconfigured: 'Primary owner access is not configured yet on the server. Add OWNER_EMAILS in Settings > Secrets, then reload.',
      adm_switch_account: 'Switch Google Account',
      adm_return_home: 'Return to Home',
      adm_refresh: 'Refresh Data',
      adm_export_csv: 'Export Directory CSV',
      adm_stat_users: 'Registered Users',
      adm_stat_csvs: 'Saved CSV Files',
      adm_stat_attempts: 'Quiz Attempts',
      adm_stat_avg: 'Platform Average',
      adm_users_title: 'Registered Users',
      adm_search_ph: 'Search by name, email, or UID...',
      adm_sort_recent: 'Most Recently Active',
      adm_sort_quizzes: 'Most Quizzes Taken',
      adm_sort_csvs: 'Most Saved CSVs',
      adm_sort_best: 'Highest Best Score',
      adm_col_user: 'User',
      adm_col_quizzes: 'Quizzes',
      adm_col_avg: 'Avg Score',
      adm_col_best: 'Best Score',
      adm_col_csvs: 'CSVs',
      adm_col_actions: 'Actions',
      adm_badge_owner: 'Owner',
      adm_badge_admin: 'Admin',
      adm_primary_owner_label: 'Primary Owner',
      adm_users_empty: 'No user accounts match the current search.',
      adm_grant_admin: 'Grant Admin',
      adm_revoke_admin: 'Revoke Admin',
      adm_delete_user: 'Delete User',
      adm_deleting_user: 'Deleting...',
      adm_confirm_delete_title: 'Delete user data?',
      adm_confirm_delete_msg:
        'Permanently delete all cloud data for {user} (profile, {csvs} saved CSVs, {attempts} quiz attempts, and any delegated admin access)? This cannot be undone.',
      adm_user_deleted_msg: 'Deleted all cloud data for {user}.',
      adm_confirm_grant_msg: 'Grant delegated admin access to {email}?',
      adm_confirm_revoke_msg: 'Remove delegated admin access from {email}?',
      adm_owners_title: 'Owners & Delegated Admins',
      adm_owners_desc: 'Primary owners manage platform directory access and delegated admin permissions.',
      adm_primary_owners_label: 'Primary Owners',
      adm_delegated_label: 'Delegated Admins',
      adm_no_delegated: 'No delegated admins added yet. Use Grant Admin on any user row above.',
      adm_tab_users: 'Users & Access',
      adm_tab_library: 'CSV Library',
      adm_manage_library: 'Manage CSV Library',
      adm_back_to_admin: 'Users & Access',
      adm_open_library: 'Open CSV Library',
      adm_lib_page_title: 'Shared CSV Library Manager',
      adm_lib_upload_section: 'Upload CSV to Library',
      adm_lib_stat_total: 'Library CSVs',
      adm_lib_stat_quiz: 'Quiz CSVs',
      adm_lib_stat_fc: 'Flashcards CSVs',
      adm_lib_stat_items: 'Total Questions / Cards',
      adm_lib_title: 'Shared CSV Library',
      adm_lib_desc: 'Upload, preview, or delete Quiz and Flashcards CSV files shared in the app-wide CSV Library (Ctrl+Shift+A).',
      adm_lib_drop_title: 'Drop a Quiz or Flashcards .csv file here, or click to browse',
      adm_lib_drop_meta: 'UTF-8 CSV \u00b7 1\u201350 questions or flashcards \u00b7 Max 250 KB',
      adm_lib_field_title: 'Display Title',
      adm_lib_field_title_ph: 'e.g. Operating Systems Midterm',
      adm_lib_field_desc: 'Short Description (optional)',
      adm_lib_field_desc_ph: 'Topics covered in this CSV file...',
      adm_lib_upload_btn: 'Upload to Library',
      adm_lib_uploading_btn: 'Uploading...',
      adm_lib_clear_btn: 'Clear Selection',
      adm_lib_search_ph: 'Search CSV library by title, filename, or topic...',
      adm_lib_empty: 'No CSV files in the library match the current filter.',
      adm_lib_file_ready: 'Ready: {fileName} ({format} \u00b7 {count} {unit})',
      adm_lib_badge_cloud: 'Uploaded',
      adm_lib_badge_builtin: 'Built-in',
      adm_lib_delete_btn: 'Delete',
      adm_lib_confirm_delete_title: 'Delete library CSV?',
      adm_lib_confirm_delete_msg: 'Permanently remove "{title}" ({fileName}) from the shared CSV Library? Users will no longer see it.',
      adm_lib_uploaded_msg: 'Uploaded "{title}" to the shared CSV Library.',
      adm_lib_deleted_msg: 'Deleted "{title}" from the shared CSV Library.',
      adm_lib_removed_notice: 'Deleted built-in CSVs:',
      adm_lib_restore_builtin: 'Restore "{title}"',
      adm_lib_restored_msg: 'Restored "{title}" to the shared CSV Library.'
    },
    sq: {
      // Navbar
      nav_home: 'Ballina',
      nav_tutorial: 'Udh\u00ebzuesi',
      nav_flashcards: 'Kartela',
      nav_quiz: 'Kuizi',
      nav_privacy: 'Privat\u00ebsia & Politika',
      nav_account: 'Llogaria',
      nav_sign_in: 'Hyr',
      nav_ai_prompt: 'AI Prompt',

      // Settings Gear Popover
      settings_title: 'Cil\u00ebsimet',
      settings_theme: 'Tema',
      theme_light: 'E \u00e7el\u00ebt',
      theme_dark: 'E err\u00ebt',
      settings_language: 'Gjuha',
      lang_en: 'English',
      lang_sq: 'Shqip',
      lang_abbr_en: 'ENG',
      lang_abbr_sq: 'ALB',
      settings_hint_title: 'Gjuha',
      settings_hint_body:
        'P\u00ebrdorni k\u00ebt\u00eb ikon\u00eb ingranazhi n\u00eb \u00e7do koh\u00eb p\u00ebr t\u00eb ndryshuar gjuh\u00ebn e nd\u00ebrfaqes (English / Shqip).',
      settings_hint_close: 'Mbyll k\u00ebshill\u00ebn',

      // Home Page
      home_kicker: 'P\u00ebrdore pa llogari \u00b7 Hyr n\u00eb \u00e7do koh\u00eb p\u00ebr t\u00eb ruajtur rezultatet & CSV-t\u00eb',
      home_hero_title: 'Ktheje materialin e l\u00ebnd\u00ebs n\u00eb kuize provimi dhe kartela studimi',
      home_hero_subtitle:
        'Shnd\u00ebrro prezantimet e profesor\u00ebve n\u00eb kuize t\u00eb lehta p\u00ebr t\u2019u m\u00ebsuar dhe kartela studimi n\u00eb pak sekonda. I nd\u00ebrtuar p\u00ebr student\u00ebt universitar\u00eb, QUIZZARD by Drilon Latifi funksionon menj\u00ebher\u00eb n\u00eb shfletues pa llogari\u2014dhe n\u00ebse d\u00ebshiron t\u2019i ruash rezultatet e kuizeve, t\u00eb ndjek\u00ebsh progresin ose t\u2019i mbash skedar\u00ebt CSV t\u00eb ngarkuar, mund t\u00eb hap\u00ebsh nj\u00eb llogari falas n\u00eb \u00e7do koh\u00eb.',
      home_start_quiz: 'Fillo Kuizin',
      home_study_fc: 'Studio Kartelat',
      home_how_to_use: 'Si p\u00ebrdoret (Udh\u00ebzuesi)',
      home_preview_title: 'Provo t\u00eb dy m\u00ebnyrat e studimit live',
      home_preview_desc:
        'Zgjidh nj\u00eb p\u00ebrgjigje n\u00eb kuizin shembull ose prek kartel\u00ebn 3D p\u00ebr ta rrotulluar\u2014pa ngarkuar asnj\u00eb skedar.',
      home_modes_title: 'Dy m\u00ebnyra studimi nga i nj\u00ebjti skedar CSV',
      home_modes_desc:
        ' \u00c7do skedar analizohet dhe validohet direkt n\u00eb shfletues, me mb\u00ebshtetje deri n\u00eb 50 pyetje/kartela, karaktere UTF-8 (p\u00ebrfshir\u00eb \u00eb dhe \u00e7) dhe reagim t\u00eb menj\u00ebhersh\u00ebm.',
      mode1_index: '01. M\u00ebnyra e Vler\u00ebsimit',
      mode1_title: 'Kuiz me Zgjedhje t\u00eb Shum\u00ebfishta',
      mode1_desc:
        'Testo njohurit\u00eb me matje t\u00eb sakt\u00eb t\u00eb koh\u00ebs. Pyetjet p\u00ebrzihen n\u00eb \u00e7do prov\u00eb nd\u00ebrsa opsionet A\u2013D mbeten t\u00eb rreshtuara me shpjegimet p\u00ebr rishikim t\u00eb qart\u00eb.',
      mode1_p1: 'Kronomet\u00ebr i sakt\u00eb edhe kur nd\u00ebrrohen skedat',
      mode1_p2: 'Navigues pyetjesh me gjendje t\u00eb p\u00ebrgjigjura dhe t\u00eb pap\u00ebrgjigjura',
      mode1_p3: 'Rreth rezultati, statistika p\u00ebr pyetje dhe rishikim i filtruar',
      mode1_cta: 'Hap Kuizin',
      mode2_index: '02. Kujtes\u00eb Aktive',
      mode2_title: 'Kartela Interaktive 3D',
      mode2_desc:
        'Studio p\u00ebrkufizime, koncepte dhe krahasime nj\u00eb nga nj\u00eb. Ngarko nj\u00eb CSV kartelash ose \u00e7do CSV kuizi p\u00ebr konvertim automatik.',
      mode2_p1: 'Rrotullim 3D me sugjerime opsionale n\u00eb pjes\u00ebn e p\u00ebrparme',
      mode2_p2: 'Vet\u00ebvler\u00ebsim: E di ose P\u00ebrs\u00ebrite',
      mode2_p3: 'P\u00ebrs\u00ebrit vet\u00ebm kartelat e gabuara me nj\u00eb klikim n\u00eb fund',
      mode2_cta: 'Hap Kartelat',

      // Home Tutorial
      tut_title: 'Si ta P\u00ebrdorni K\u00ebt\u00eb Faqe',
      tut_desc:
        'Shnd\u00ebrroni prezantimin e profesorit n\u00eb sesion studimi n\u00eb kat\u00ebr hapa t\u00eb shpejt\u00eb: merrni slajdet, kopjoni prompt-in ton\u00eb, gjeneroni nj\u00eb CSV me nj\u00eb model AI dhe ngarkojeni k\u00ebtu.',
      tut_s1_num: 'Hapi 01',
      tut_s1_title: 'Merrni prezantimin e profesorit',
      tut_s1_text:
        'Shkarkoni slajdet e ligj\u00ebrat\u00ebs, prezantimin PDF ose sh\u00ebnimet e l\u00ebnd\u00ebs nga profesori juaj p\u00ebr tem\u00ebn q\u00eb d\u00ebshironi t\u00eb studioni.',
      tut_s2_num: 'Hapi 02',
      tut_s2_title: 'Kopjoni prompt-in & d\u00ebrgojani nj\u00eb modeli AI',
      tut_s2_text:
        'Klikoni AI Prompt n\u00eb shiritin e sip\u00ebrm, zgjidhni Kuiz ose Kartela dhe gjuh\u00ebn Shqip ose English, pastaj ngjitni prompt-in s\u00eb bashku me prezantimin e profesorit te nj\u00eb model AI (si Claude, ChatGPT, Gemini, Grok ose Perplexity).',
      tut_s3_num: 'Hapi 03',
      tut_s3_title: 'Shkarkoni skedarin CSV t\u00eb gjeneruar',
      tut_s3_text:
        'Modeli AI do t\u00eb gjeneroj\u00eb nj\u00eb skedar t\u00eb formatuar .csv nga materiali i ligj\u00ebrat\u00ebs. Ruajeni ose shkarkojeni at\u00eb skedar .csv n\u00eb pajisjen tuaj (deri n\u00eb 50 pyetje ose kartela).',
      tut_s4_num: 'Hapi 04',
      tut_s4_title: 'Ngarkojeni n\u00eb faqe & filloni studimin',
      tut_s4_text:
        'Hapni Kuizi ose Kartela n\u00eb k\u00ebt\u00eb faqe, ngarkoni skedarin .csv p\u00ebr ta validuar lokalisht n\u00eb shfletues dhe filloni praktik\u00ebn menj\u00ebher\u00eb (Kartelat pranojn\u00eb edhe CSV t\u00eb Kuizit). D\u00ebshironi ta shihni \u00e7do klikim hap pas hapi? Udh\u00ebzuesi interaktiv me 20 hapa m\u00eb posht\u00eb ju tregon si t\u00eb kopjoni prompt-in, t\u00eb gjeneroni CSV-n\u00eb me nj\u00eb model AI dhe t\u00eb nisni kuizin.',
      tut_jump_walkthrough: 'Provo Udh\u00ebzuesin Interaktiv',
      tut_walkthrough_title: 'Udh\u00ebzues Interaktiv',
      tut_walkthrough_desc:
        'Klikoni n\u00ebp\u00ebr 20 hapat interaktiv\u00eb m\u00eb posht\u00eb p\u00ebr t\u00eb ndjekur t\u00eb gjith\u00eb procesin, nga kopjimi i AI prompt-it dhe gjenerimi i CSV-s\u00eb te ngarkimi dhe fillimi i kuizit.',
      tut_flow_title: 'Rrjedha e Studimit',
      tut_flow_pres: 'Prezantimi i Profesorit',
      tut_flow_pres_sub: 'Slajde / PDF',
      tut_flow_prompt: 'Prompt',
      tut_flow_prompt_sub: 'Versioni \u00b7 Gjuha \u00b7 Numri',
      tut_flow_ai: 'Modeli AI',
      tut_flow_ai_sub: 'Claude \u00b7 ChatGPT \u00b7 Gemini',
      tut_flow_csv: 'Skedari CSV',
      tut_flow_csv_sub: 'Ngarko lokalisht',
      tut_flow_fc: 'Kartela',
      tut_flow_fc_sub: 'Kujtes\u00eb aktive',
      tut_flow_quiz: 'Kuizi',
      tut_flow_quiz_sub: 'Test praktik',
      tut_open_prompt: 'Hap AI Prompt',
      tut_copy_prompt_btn: 'Kopjo AI Prompt-in',
      contact_title: 'Has\u00ebt n\u00eb ndonj\u00eb gabim? M\u00eb njoftoni',
      contact_desc:
        'N\u00ebse v\u00ebreni ndonj\u00eb defekt, problem me validimin e CSV-s\u00eb ose di\u00e7ka q\u00eb nuk funksionon, d\u00ebrgoni nj\u00eb mesazh m\u00eb posht\u00eb.',
      contact_email_label: 'Email-i juaj',
      contact_email_ph: 'emri@shembull.com',
      contact_area_label: 'Ku ndodhi problemi?',
      contact_area_home: 'P\u00ebrgjith\u00ebsisht / Ballina',
      contact_area_quiz: 'M\u00ebnyra Kuiz',
      contact_area_fc: 'M\u00ebnyra Kartela',
      contact_area_csv: 'Ngarkimi / Validimi CSV',
      contact_area_prompt: 'Gjeneruesi AI Prompt',
      contact_area_other: 'Tjet\u00ebr',
      contact_message_label: 'P\u00ebrshkruani gabimin',
      contact_message_ph:
        'Tregoni \u00e7far\u00eb ndodhi, cilin skedar ose buton p\u00ebrdor\u00ebt dhe n\u00eb cilin shfletues jeni...',
      contact_note: 'Ju lutem mos p\u00ebrfshini fjal\u00ebkalime ose skedar\u00eb privat\u00eb.',
      contact_submit: 'D\u00ebrgo Raportin',
      contact_sending: 'Duke d\u00ebrguar...',
      contact_cooldown_btn: 'Prisni {time}',
      contact_cooldown_msg: 'Ju lutem prisni {time} p\u00ebrpara se t\u00eb d\u00ebrgoni nj\u00eb raport tjet\u00ebr.',
      contact_success: 'Faleminderit! Mesazhi juaj u d\u00ebrgua me sukses.',
      contact_error_generic: 'Di\u00e7ka shkoi keq gjat\u00eb d\u00ebrgimit. Ju lutem provoni p\u00ebrs\u00ebri.',
      contact_error_email: 'Ju lutem shkruani nj\u00eb adres\u00eb email t\u00eb vlefshme.',
      contact_error_email_long: 'Adresa e email-it duhet t\u00eb jet\u00eb maksimumi 254 karaktere.',
      contact_error_area: 'Ju lutem zgjidhni nj\u00eb opsion t\u00eb vlefsh\u00ebm nga lista.',
      contact_error_message: 'Ju lutem p\u00ebrshkruani gabimin p\u00ebrpara se ta d\u00ebrgoni.',
      contact_error_message_long: 'Mesazhi \u00ebsht\u00eb shum\u00eb i gjat\u00eb (maksimumi 2,000 karaktere).',
      priv_title: 'Privat\u00ebsia & Politika',
      priv_subtitle:
        'QUIZZARD by D.L ju lejon t\u00eb studioni menj\u00ebher\u00eb pa llogari, nd\u00ebrsa skedar\u00ebt CSV dhe rezultatet e ruajtura mbeten private n\u00eb llogarin\u00eb tuaj.',
      priv_updated: 'P\u00ebrdit\u00ebsuar s\u00eb fundmi: N\u00ebntor 2026',
      priv_s1_num: '01. T\u00eb Dh\u00ebnat e Studimit',
      priv_s1_title: 'Studim Lokal & Sinkronizim Opsional i Llogaris\u00eb',
      priv_s1_text:
        '\u00c7do skedar CSV q\u00eb ngarkoni p\u00ebrpunohet direkt n\u00eb shfletuesin tuaj q\u00eb t\u00eb mund t\u00eb studioni pa llogari. N\u00ebse zgjidhni t\u00eb hapni llogari dhe t\u00eb hyni, skedar\u00ebt CSV dhe rezultatet e kuizeve ruhen n\u00eb bibliotek\u00ebn tuaj personale.',
      priv_s2_num: '02. Ruajtja n\u00eb Shfletues',
      priv_s2_title: 'Preferencat & Koh\u00ebmat\u00ebsi kund\u00ebr Spam-it',
      priv_s2_text:
        'Nuk p\u00ebrdorim gjurmues reklamash, skripte analitike apo cookie gjurmimi. Ruajm\u00eb vet\u00ebm vlera t\u00eb thjeshta n\u00eb localStorage t\u00eb shfletuesit p\u00ebr t\u00eb mbajtur mend p\u00ebrvoj\u00ebn tuaj:',
      priv_s2_li1: 'Tema e zgjedhur e pamjes (E err\u00ebt si parazgjedhje, ose E \u00e7el\u00ebt)',
      priv_s2_li2: 'Gjuha e zgjedhur e nd\u00ebrfaqes (English ose Shqip)',
      priv_s2_li3: 'Koha e raportimit t\u00eb fundit t\u00eb gabimit (p\u00ebr pritjen 5-minut\u00ebshe kund\u00ebr spam-it)',
      priv_s3_num: '03. Formulari i Kontaktit',
      priv_s3_title: 'Raportimi i gabimeve p\u00ebrmes Formspree',
      priv_s3_text:
        'N\u00ebse d\u00ebrgoni vullnetarisht formularin e raportimit n\u00eb faqen kryesore, adresa juaj e email-it, seksioni i zgjedhur dhe mesazhi p\u00ebrparohen p\u00ebrmes Formspree (formspree.io), p\u00ebrfshir\u00eb verifikimin CAPTCHA kund\u00ebr spam-it. K\u00ebto t\u00eb dh\u00ebna p\u00ebrdoren vet\u00ebm p\u00ebr t\u00eb hetuar gabimet dhe p\u00ebr t\u2019ju p\u00ebrgjigjur.',
      priv_s4_num: '04. Sh\u00ebrbime t\u00eb Pal\u00ebve t\u00eb Treta',
      priv_s4_title: 'Lidhjet AI & Fontet e Uebit',
      priv_s4_text:
        'Lidhjet brenda menys\u00eb AI t\u00eb sugjeruara (si Claude, ChatGPT, Gemini, Grok dhe Perplexity) hapin faqe t\u00eb jashtme me politikat e tyre t\u00eb privat\u00ebsis\u00eb. Stilet e shkronjave ngarkohen nga Google Fonts p\u00ebr paraqitje t\u00eb q\u00ebndrueshme.',
      priv_s5_title: 'Zgjedhjet & Pyetjet Tuaja',
      priv_s5_text:
        'Mund ta p\u00ebrdorni QUIZZARD pa hapur llogari, t\u2019i pastroni preferencat e shfletuesit n\u00eb \u00e7do koh\u00eb, ose t\u2019i fshini skedar\u00ebt CSV dhe rezultatet direkt nga faqja e Llogaris\u00eb.',
      priv_contact_cta: 'Shko te Formulari i Kontaktit',
      priv_back_home: 'Kthehu n\u00eb Ballin\u00eb',
      footer_note: 'P\u00ebrdoreni menj\u00ebher\u00eb n\u00eb shfletues pa llogari, ose hyni n\u00eb \u00e7do koh\u00eb p\u00ebr t\u00eb ruajtur skedar\u00ebt CSV dhe rezultatet.',

      // Shared Upload & Modals
      drop_title: 'T\u00ebrhiq dhe l\u00ebsho skedarin CSV k\u00ebtu',
      browse_file: 'Zgjidh skedarin',
      remove_file: 'Hiq skedarin / Ngarko tjet\u00ebr',
      generate_prompt_link: 'Gjenero me AI Prompt',
      copy_prompt: 'Kopjo Prompt-in',
      copied_prompt: 'U kopjua \u2713',
      suggested_ai: 'AI t\u00eb sugjeruara',
      modal_version_label: 'Versioni',
      modal_lang_label: 'Gjuha',
      modal_question_count_label: 'Pyetje',
      modal_question_count_tip: 'm\u00eb shum\u00eb slajde = m\u00eb shum\u00eb pyetje',
      modal_question_count_aria: 'K\u00ebshill\u00eb p\u00ebr numrin e pyetjeve',
      prompt_gate_title: 'Zgjidhni opsionet s\u00eb pari',
      prompt_gate_both: 'Zgjidhni Versionin (Kuiz ose Kartela) dhe Gjuh\u00ebn (English ose Shqip) m\u00eb sip\u00ebr p\u00ebr t\u00eb shfaqur AI prompt-in tuaj.',
      prompt_gate_lang: 'Zgjidhni Gjuh\u00ebn (English ose Shqip) m\u00eb sip\u00ebr p\u00ebr t\u00eb shfaqur AI prompt-in tuaj.',
      prompt_gate_mode: 'Zgjidhni Versionin (Kuiz ose Kartela) m\u00eb sip\u00ebr p\u00ebr t\u00eb shfaqur AI prompt-in tuaj.',
      modal_prompt_title_home: 'Gjeneruesi i AI CSV Prompt',
      modal_prompt_desc_home:
        'Zgjidhni m\u00ebnyr\u00ebn dhe gjuh\u00ebn m\u00eb posht\u00eb, kopjoni prompt-in dhe jepjani \u00e7do agjenti AI s\u00eb bashku me materialin tuaj.',
      modal_prompt_title_quiz: 'AI Prompt p\u00ebr Kuiz CSV',
      modal_prompt_desc_quiz:
        'Kopjoni k\u00ebt\u00eb prompt dhe jepjani \u00e7do agjenti AI. Ai do t\u00eb gjeneroj\u00eb nj\u00eb skedar CSV n\u00eb formatin e sakt\u00eb q\u00eb pranon kjo faqe.',
      modal_prompt_title_fc: 'AI Prompt p\u00ebr Kartela CSV',
      modal_prompt_desc_fc:
        'Kopjoni k\u00ebt\u00eb prompt dhe jepjani \u00e7do agjenti AI. Ai do t\u00eb gjeneroj\u00eb nj\u00eb skedar CSV me kartela n\u00eb formatin e sakt\u00eb p\u00ebr studim.',
      confirm_cancel: 'Anulo',
      confirm_accept: 'Konfirmo',
      confirm_default_title: 'Konfirmo Veprimin',

      // Quiz Upload & Tutorial
      quiz_hero_title: 'Ktheje \u00e7do CSV n\u00eb kuiz me koh\u00eb',
      quiz_hero_subtitle:
        'Ngarko nj\u00eb skedar CSV me pyetje me zgjedhje t\u00eb shum\u00ebfishta p\u00ebr t\u00eb nisur nj\u00eb kuiz interaktiv direkt n\u00eb shfletues.',
      quiz_drop_meta: 'UTF-8 me presje \u00b7 Deri n\u00eb 50 pyetje',
      quiz_start_btn: '\u2705 Gati \u2013 Fillo Kuizin',
      quiz_format_title: 'Formati i K\u00ebrkuar CSV',
      quiz_rule_1: 'Kolonat e detyrueshme: question, option_a, option_b, correct_answer (A, B, C ose D).',
      quiz_rule_2: 'Kolonat opsionale: option_c, option_d (n\u00ebse plot\u00ebsohet D, C \u00ebsht\u00eb e detyrueshme) dhe explanation.',
      quiz_rule_3:
        'Kufizimet & kodimi: UTF-8 e ndar\u00eb me presje, 1 deri 50 pyetje, vendosni thonj\u00ebza dyfishe rreth tekstit me presje ose thonj\u00ebza.',
      quiz_tut_title: 'Si ta P\u00ebrdorni M\u00ebnyr\u00ebn Kuiz',
      quiz_tut_desc: 'Krijoni nj\u00eb CSV nga sh\u00ebnimet tuaja dhe nisni nj\u00eb kuiz me koh\u00eb n\u00eb kat\u00ebr hapa t\u00eb shpejt\u00eb.',
      quiz_tut_s1_title: 'Kopjoni AI Prompt-in e Kuizit',
      quiz_tut_s1_text:
        'Klikoni AI Prompt n\u00eb krye t\u00eb faqes, zgjidhni English ose Shqip dhe ngjiteni n\u00eb nj\u00eb asistent AI me slajdet e ligj\u00ebratave.',
      quiz_tut_s2_title: 'Shkarkoni ose kontrolloni CSV-n\u00eb',
      quiz_tut_s2_text:
        'Ruani skedarin e gjeneruar .csv (deri n\u00eb 50 pyetje) dhe kontrolloni q\u00eb t\u00eb p\u00ebrputhet me struktur\u00ebn e kolonave m\u00eb sip\u00ebr.',
      quiz_tut_s3_title: 'Ngarkoni & validoni lokalisht',
      quiz_tut_s3_text:
        'Hapni M\u00ebnyr\u00ebn Kuiz dhe t\u00ebrhiqni skedarin n\u00eb kutin\u00eb e ngarkimit. Gjith\u00e7ka kontrollohet jasht\u00eb linje dhe tregon numrin e sakt\u00eb t\u00eb rreshtit p\u00ebr \u00e7do gabim.',
      quiz_tut_s4_title: 'Zgjidhni kuizin & rishikoni',
      quiz_tut_s4_text:
        'P\u00ebrdorni tastet 1\u20134 ose A\u2013D p\u00ebr t\u2019u p\u00ebrgjigjur dhe shigjetat p\u00ebr l\u00ebvizje. P\u00ebrfundoni p\u00ebr t\u00eb par\u00eb rezultatin dhe shpjegimet.',

      // Quiz Active & Results
      quiz_prev: 'Mbrapa',
      quiz_next: 'Tjetra',
      quiz_finish: 'P\u00ebrfundo Kuizin',
      quiz_nav_title: 'Naviguesi i Pyetjeve',
      quiz_nav_hint: 'Tastet 1\u20134 ose A\u2013D p\u00ebr p\u00ebrgjigje \u00b7 Shigjetat p\u00ebr navigim',
      quiz_progress_of: 'Pyetja {current} nga {total}',
      quiz_answered_count: '{count} t\u00eb p\u00ebrgjigjura',
      quiz_results_score: 'Rezultati: {correct} / {total}',
      quiz_retry: 'Provo P\u00ebrs\u00ebri',
      quiz_upload_new: 'Ngarko CSV t\u00eb Re',
      stat_correct: 'T\u00eb sakta',
      stat_incorrect: 'T\u00eb gabuara',
      stat_unanswered: 'Pa p\u00ebrgjigje',
      stat_total_time: 'Koha Totale',
      stat_avg_time: 'Mesatarja / Pyetje',
      review_title: 'Rishiko P\u00ebrgjigjet',
      filter_all: 'T\u00eb gjitha',
      filter_correct: 'T\u00eb sakta',
      filter_incorrect: 'T\u00eb gabuara',
      filter_unanswered: 'Pa p\u00ebrgjigje',
      review_q_num: 'Pyetja {num}',
      review_your_answer: 'P\u00ebrgjigjja Juaj',
      review_correct_answer: 'P\u00ebrgjigjja e Sakt\u00eb',
      review_not_answered: 'Pa p\u00ebrgjigje',
      review_explanation: 'Shpjegimi: ',
      review_empty_all: 'Nuk ka pyetje p\u00ebr rishikim.',
      review_empty_correct: 'Nuk ka p\u00ebrgjigje t\u00eb sakta n\u00eb k\u00ebt\u00eb prov\u00eb.',
      review_empty_incorrect: 'Nuk ka p\u00ebrgjigje t\u00eb gabuara p\u00ebr rishikim.',
      review_empty_unanswered: 'Nuk ka pyetje pa p\u00ebrgjigje.',
      fb_90: 'Shk\u00eblqyer! Keni treguar zot\u00ebrim t\u00eb jasht\u00ebzakonsh\u00ebm t\u00eb k\u00ebtij kuizi.',
      fb_70: 'Pun\u00eb e mir\u00eb! Keni nj\u00eb kuptim t\u00eb fort\u00eb t\u00eb materialit.',
      fb_50: 'Vazhdoni praktik\u00ebn! Rishikoni pyetjet e gabuara m\u00eb posht\u00eb p\u00ebr t\u2019u p\u00ebrmir\u00ebsuar.',
      fb_0: 'Mos u dor\u00ebzoni, provoni p\u00ebrs\u00ebri! Lexoni shpjegimet dhe provoni s\u00ebrish.',
      confirm_leave_quiz_title: 'T\u00eb largoheni nga kuizi?',
      confirm_leave_quiz_home:
        'Nj\u00eb kuiz \u00ebsht\u00eb duke vazhduar. Kthimi n\u00eb Ballin\u00eb do t\u2019i fshij\u00eb p\u00ebrgjigjet dhe do ta ndal\u00eb koh\u00ebn.',
      confirm_leave_quiz_page:
        'Nj\u00eb kuiz \u00ebsht\u00eb duke vazhduar. Largimi nga kjo faqe do t\u2019i fshij\u00eb p\u00ebrgjigjet dhe do ta ndal\u00eb koh\u00ebn.',
      confirm_leave_quiz_tut:
        'Nj\u00eb kuiz \u00ebsht\u00eb duke vazhduar. Hapja e udh\u00ebzuesit do t\u2019i fshij\u00eb p\u00ebrgjigjet dhe do ta ndal\u00eb koh\u00ebn.',
      confirm_leave_btn: 'Largohu nga Kuizi',
      confirm_continue_btn: 'Vazhdo Kuizin',
      confirm_finish_title: 'T\u00eb p\u00ebrfundoj\u00eb kuizi?',
      confirm_finish_msg: 'Keni {count} {unit} pa p\u00ebrgjigje. T\u00eb p\u00ebrfundohet gjithsesi?',
      confirm_keep_answering: 'Vazhdo P\u00ebrgjigjet',
      unit_question_one: 'pyetje',
      unit_question_many: 'pyetje',

      // Flashcards Upload & Tutorial
      fc_hero_title: 'Ktheje \u00e7do CSV n\u00eb kartela studimi',
      fc_hero_subtitle:
        'Ngarko nj\u00eb CSV kartelash (front,back,hint) ose nj\u00eb CSV ekzistuese kuizi p\u00ebr t\u00eb studiuar me kartela 3D dhe vet\u00ebvler\u00ebsim.',
      fc_drop_meta: 'Pranon CSV Kartelash ose CSV Kuizi \u00b7 Deri n\u00eb 50 kartela',
      fc_start_btn: '\u2705 Gati \u2013 Fillo Studimin',
      fc_format_title: 'Formatet e Pranuara CSV',
      fc_rule_1: 'CSV Kartelash: front dhe back jan\u00eb t\u00eb detyrueshme; hint \u00ebsht\u00eb opsionale.',
      fc_rule_2:
        'E pajtueshme me Kuiz CSV: Mund t\u00eb ngarkoni edhe \u00e7do Kuiz CSV me 7 kolona dhe konvertohet automatikisht.',
      fc_rule_3:
        'Kufizimet & kodimi: UTF-8 e ndar\u00eb me presje, 1 deri 50 kartela, vendosni thonj\u00ebza dyfishe rreth tekstit me presje ose thonj\u00ebza.',
      fc_tut_title: 'Si ta P\u00ebrdorni M\u00ebnyr\u00ebn Kartela',
      fc_tut_desc: 'Shnd\u00ebrroni slajdet n\u00eb kartela 3D ose p\u00ebrdorni \u00e7do skedar Kuiz CSV n\u00eb kat\u00ebr hapa.',
      fc_tut_s1_title: 'Kopjoni AI Prompt-in e Kartelave',
      fc_tut_s1_text:
        'Klikoni AI Prompt n\u00eb krye, zgjidhni English ose Shqip dhe ngjiteni me PDF-n\u00eb e ligj\u00ebrat\u00ebs p\u00ebr t\u00eb gjeneruar nj\u00eb CSV front,back,hint.',
      fc_tut_s2_title: 'Ngarkoni CSV Kartelash ose Kuizi',
      fc_tut_s2_text:
        'Hapni M\u00ebnyr\u00ebn Kartela dhe l\u00ebshoni nj\u00eb CSV me 3 kolona ose nj\u00eb Kuiz CSV me 7 kolona. Skedar\u00ebt e kuizit konvertohen automatikisht n\u00eb kartela.',
      fc_tut_s3_title: 'Ktheni kartelat & shihni sugjerimet',
      fc_tut_s3_text:
        'Shtypni Space ose Enter (ose klikoni kartel\u00ebn) p\u00ebr ta kthyer dhe shtypni H p\u00ebr t\u00eb shfaqur sugjerimin.',
      fc_tut_s4_title: 'Vet\u00ebvler\u00ebsoni & p\u00ebrs\u00ebritni gabimet',
      fc_tut_s4_text:
        'Shtypni 1 p\u00ebr P\u00ebrs\u00ebrite ose 2 p\u00ebr E di dhe p\u00ebrfundoni setin p\u00ebr t\u00eb ushtruar vet\u00ebm kartelat e sh\u00ebnuara P\u00ebrs\u00ebrite.',

      // Flashcards Study & Summary
      fc_shuffle: 'P\u00ebrziej Kartelat',
      fc_finish: 'P\u00ebrfundo Sesionin',
      fc_front_label: 'Para \u00b7 Pyetja',
      fc_back_label: 'Prapa \u00b7 P\u00ebrgjigjja',
      fc_flip_front_cue: 'Kliko kartel\u00ebn ose shtyp Space p\u00ebr t\u00eb par\u00eb p\u00ebrgjigjen',
      fc_flip_back_cue: 'Kliko kartel\u00ebn ose shtyp Space p\u00ebr ta kthyer mbrapa',
      fc_show_hint: 'Shfaq Sugjerimin (H)',
      fc_hide_hint: 'Fshih Sugjerimin (H)',
      fc_again_btn: 'P\u00ebrs\u00ebrite (1)',
      fc_flip_btn: 'Kthe Kartel\u00ebn',
      fc_known_btn: 'E di (2)',
      fc_nav_title: 'Naviguesi i Kartelave',
      fc_nav_hint: 'Space p\u00ebr kthim \u00b7 1 P\u00ebrs\u00ebrite / 2 E di \u00b7 Shigjetat p\u00ebr l\u00ebvizje',
      fc_progress_of: 'Kartela {current} nga {total}',
      fc_mastery_counts: '{known} t\u00eb ditura \u00b7 {again} p\u00ebr p\u00ebrs\u00ebritje',
      fc_status_known: 'E ditur',
      fc_status_again: 'P\u00ebrs\u00ebrite',
      fc_summary_title: 'Sesioni p\u00ebrfundoi',
      fc_summary_title_pct: 'Sesioni p\u00ebrfundoi \u2014 {pct}% t\u00eb ditura',
      fc_summary_fb_all_known: 'Zot\u00ebrim i shk\u00eblqyesh\u00ebm! \u00c7do kartel\u00eb n\u00eb k\u00ebt\u00eb set u sh\u00ebnua si E ditur.',
      fc_summary_fb_good: 'Progres i fort\u00eb! Rishikoni kartelat e mbetura P\u00ebrs\u00ebrite p\u00ebr t\u2019i p\u00ebrforcuar.',
      fc_summary_fb_keep_going: 'Vazhdoni ushtrimet! Fokusohuni te kartelat P\u00ebrs\u00ebrite derisa t\u2019i m\u00ebsoni t\u00eb gjitha.',
      fc_study_missed: 'Studio Vet\u00ebm Kartelat e Humbura ({count})',
      fc_restart_deck: 'Rifillo Setin e Plot\u00eb',
      fc_stat_total: 'Kartela Gjithsej',
      fc_stat_known: 'E di',
      fc_stat_again: 'P\u00ebrs\u00ebrite',
      fc_stat_unreviewed: 'Pa rishikuar',

      // Upload Feedback
      upload_success_quiz: 'Skedari u ngarkua me sukses \u2013 u gjet\u00ebn {count} {unit}',
      upload_success_fc: 'Skedari u ngarkua me sukses \u2013 u gjet\u00ebn {count} {unit} ({format})',
      upload_fc_unit_one: 'kartel\u00eb',
      upload_fc_unit_many: 'kartela',
      upload_fc_from_quiz: 'konvertuar nga Kuiz CSV',
      upload_fc_from_fc: 'CSV Kartelash',
      upload_error_one: 'Skedari CSV nuk u ngarkua (u gjet 1 problem)',
      upload_error_many: 'Skedari CSV nuk u ngarkua (u gjet\u00ebn {count} probleme)',
      upload_empty_file: 'Skedari i zgjedhur CSV \u00ebsht\u00eb bosh.',
      upload_read_error: 'D\u00ebshtoi leximi i skedarit t\u00eb zgjedhur. Kontrolloni lejet dhe provoni p\u00ebrs\u00ebri.',

      // Saved CSV Library (Ctrl+Shift+A)
      vault_title: 'Biblioteka e Skedar\u00ebve CSV',
      vault_desc: 'Ngarkoni shpejt \u00e7do skedar CSV direkt n\u00eb Kuiz ose Kartela, ose shkarkoni nj\u00eb kopje.',
      vault_search_ph: 'Filtro skedar\u00ebt CSV sipas tem\u00ebs ose emrit...',
      vault_count_one: '{count} skedar CSV',
      vault_count_many: '{count} skedar\u00eb CSV',
      vault_empty: 'Asnj\u00eb skedar CSV nuk p\u00ebrputhet me k\u00ebrkimin tuaj.',
      vault_badge_quiz: 'Kuiz CSV',
      vault_badge_fc: 'Kartela CSV',
      vault_open_quiz: 'Hap n\u00eb Kuiz',
      vault_open_fc: 'Hap n\u00eb Kartela',
      vault_download: 'Shkarko CSV',
      vault_close: 'Mbyll Bibliotek\u00ebn CSV',
      vault_load_error: 'Nuk u arrit t\u00eb ngarkohet skedari i zgjedhur CSV. Ju lutem provoni p\u00ebrs\u00ebri.',
      unit_card_one: 'kartel\u00eb',
      unit_card_many: 'kartela',

      // Cloud Sync Bars
      cloud_csv_saved: 'U ruajt n\u00eb bibliotek\u00ebn e skedar\u00ebve CSV t\u00eb llogaris\u00eb.',
      cloud_open_library: 'Shiko Bibliotek\u00ebn',
      cloud_saving_csv: 'Duke ruajtur skedarin CSV n\u00eb llogarin\u00eb tuaj...',
      cloud_save_failed: 'Nuk u arrit t\u00eb ruhej n\u00eb llogarin\u00eb tuaj.',
      cloud_signin_csv_prompt: 'Hyni p\u00ebr ta ruajtur k\u00ebt\u00eb CSV dhe rezultatet.',
      cloud_saving_score: 'Duke ruajtur rezultatin n\u00eb llogarin\u00eb tuaj...',
      cloud_score_saved: 'Rezultati dhe skedari CSV u ruajt\u00ebn n\u00eb llogari.',
      cloud_view_scores: 'Shiko Historikun e Rezultateve',
      cloud_signin_score_prompt: 'Hyni p\u00ebr ta ruajtur k\u00ebt\u00eb rezultat dhe skedarin CSV.',

      // Account Page
      acc_loading: 'Duke u lidhur me llogarin\u00eb tuaj...',
      acc_kicker: 'Kasaforta Personale e Studimit',
      acc_signin_title: 'Biblioteka juaj CSV & Historiku i Rezultateve',
      acc_signin_desc:
        'Hyni me llogarin\u00eb tuaj Google p\u00ebr t\u2019i ruajtur skedar\u00ebt CSV t\u00eb kuizeve dhe kartelave, p\u00ebr t\u00eb ndjekur rezultatet tuaja dhe p\u00ebr t\u2019i riprovuar kuizet me nj\u00eb klikim.',
      acc_b1_title: 'Biblioteka e Ruajtur CSV',
      acc_b1_desc: 'Mbajini skedar\u00ebt tuaj CSV t\u00eb Kuizit dhe Kartelave t\u00eb qassh\u00ebm n\u00eb \u00e7do sesion dhe pajisje.',
      acc_b2_title: 'Ndjekje e Detajuar e Rezultateve',
      acc_b2_desc: '\u00c7do kuiz i p\u00ebrfunduar regjistron automatikisht sakt\u00ebsin\u00eb, koh\u00ebn dhe detajet e pyetjeve.',
      acc_b3_title: 'Riprovo Kuizin me Nj\u00eb Klikim',
      acc_b3_desc: 'Rinisni \u00e7do skedar CSV t\u00eb ruajtur ose prov\u00eb t\u00eb kaluar si kuiz t\u00eb p\u00ebrzier n\u00eb \u00e7do koh\u00eb.',
      acc_google_btn: 'Vazhdo me Google',
      acc_sign_out: 'Dilni',
      acc_stat_quizzes: 'Kuize t\u00eb P\u00ebrfunduara',
      acc_stat_avg: 'Mesatarja e Rezultateve',
      acc_stat_best: 'Rezultati m\u00eb i Mir\u00eb',
      acc_stat_csvs: 'Skedar\u00eb CSV t\u00eb Ruajtur',
      acc_tab_csvs: 'Skedar\u00ebt CSV t\u00eb Ruajtur',
      acc_tab_scores: 'Historiku i Rezultateve',
      acc_search_ph: 'K\u00ebrko skedar\u00ebt CSV t\u00eb ruajtur...',
      acc_upload_save_btn: 'Ngarko & Ruaj CSV',
      acc_csv_empty_all:
        'Nuk ka skedar\u00eb CSV t\u00eb ruajtur ende. Ngarkoni nj\u00eb CSV m\u00eb sip\u00ebr ose plot\u00ebsoni nj\u00eb kuiz p\u00ebr ta ruajtur automatikisht.',
      acc_csv_empty_filter: 'Asnj\u00eb skedar CSV i ruajtur nuk p\u00ebrputhet me filtrin aktual.',
      acc_scores_empty:
        'Nuk ka rezultate t\u00eb p\u00ebrfunduara ende. P\u00ebrfundoni nj\u00eb kuiz n\u00eb M\u00ebnyr\u00ebn Kuiz p\u00ebr t\u00eb regjistruar historikun tuaj k\u00ebtu.',
      acc_upload_invalid: 'Ky skedar nuk p\u00ebrputhet me formatin Kuiz CSV ose Kartela CSV.',
      acc_csv_already_saved: 'Ky skedar CSV ndodhet tashm\u00eb n\u00eb bibliotek\u00ebn tuaj.',
      acc_csv_saved_success: 'Skedari CSV u ruajt n\u00eb bibliotek\u00ebn e llogaris\u00eb suaj.',
      acc_save_error: 'Skedari CSV nuk mund t\u00eb ruhej.',
      acc_rename_label: 'Titulli i CSV-s\u00eb',
      acc_rename_empty: 'Ju lutem shkruani nj\u00eb titull t\u00eb vlefsh\u00ebm p\u00ebr CSV-n\u00eb.',
      acc_rename_long: 'Titulli i CSV-s\u00eb duhet t\u00eb jet\u00eb maksimumi 140 karaktere.',
      acc_rename_invalid: 'Titulli i CSV-s\u00eb p\u00ebrmban karaktere kontrolli t\u00eb pavlefshme.',
      acc_save: 'Ruaj',
      acc_best_short: 'M\u00eb i miri: {pct}%',
      acc_attempts_short: '{count} prova \u00b7 E fundit {last}%',
      acc_start_quiz: 'Fillo Kuizin',
      acc_rename: 'Riem\u00ebrto',
      acc_delete: 'Fshi',
      acc_confirm_delete_csv_title: 'T\u00eb fshihet skedari CSV?',
      acc_confirm_delete_csv_msg: '"{title}" do t\u00eb hiqet p\u00ebrgjithmon\u00eb nga biblioteka e llogaris\u00eb suaj.',
      acc_score_ratio: 'Rezultati',
      acc_csv_removed: 'Skedari Burimor u Hoq',
      acc_confirm_delete_score_title: 'T\u00eb fshihet rezultati?',
      acc_confirm_delete_score_msg: 'T\u00eb hiqet kjo prov\u00eb me {pct}% p\u00ebr "{title}" nga historiku i rezultateve?',

      // Dedicated Login Screen Modal
      login_kicker: 'LLOGARIA N\u00cb RE QUIZZARD',
      login_title: 'Hyni n\u00eb QUIZZARD',
      login_desc:
        'Qasuni n\u00eb bibliotek\u00ebn tuaj CSV, ruani \u00e7do rezultat kuizi automatikisht dhe riprovoni kuizet nga \u00e7do pajisje.',
      login_signing_in: 'Duke u lidhur me Google...',
      login_open_account: 'Hap Faqen e Llogaris\u00eb',
      login_privacy_note: 'Skedar\u00ebt tuaj CSV mbeten privat\u00eb p\u00ebr llogarin\u00eb tuaj.',
      login_close_aria: 'Mbyll dritaren e hyrjes',
      login_popup_blocked: 'Dritarja pop-up u bllokua nga shfletuesi. Lejoni pop-up dhe provoni s\u00ebrish.',
      login_rate_limited:
        'Shum\u00eb tentativa hyrjeje (maksimumi 5 n\u00eb 15 minuta). Ju lutem prisni {time} p\u00ebrpara se t\u00eb provoni s\u00ebrish.',

      // Owner Console (accessed via shortcut only)
      adm_kicker: 'Konsola e Pronarit',
      adm_title: 'Kontrolli i P\u00ebrdoruesve & Skedar\u00ebve',
      adm_subtitle: 'Monitoroni llogarit\u00eb e regjistruara, rezultatet e platform\u00ebs dhe qasjen e admin\u00ebve.',
      adm_loading: 'Duke verifikuar sesionin e pronarit...',
      adm_signin_title: 'K\u00ebrkohet Autentifikimi i Pronarit',
      adm_signin_desc: 'Hyni me nj\u00eb llogari Google t\u00eb autorizuar pronari p\u00ebr t\u00eb hapur konsol\u00ebn e administrimit.',
      adm_signin_btn: 'Hyr si Pronar',
      adm_denied_title: 'Qasje e Kufizuar',
      adm_denied_desc: 'Llogaria e ky\u00e7ur ({email}) nuk ka privilegje pronari p\u00ebr k\u00ebt\u00eb konsol\u00eb.',
      adm_owners_unconfigured: 'Qasja e pronarit nuk \u00ebsht\u00eb konfiguruar ende n\u00eb server. Shtoni OWNER_EMAILS te Settings > Secrets dhe ringarkoni.',
      adm_switch_account: 'Nd\u00ebrro Llogarin\u00eb Google',
      adm_return_home: 'Kthehu n\u00eb Ballin\u00eb',
      adm_refresh: 'Rifresko T\u00eb Dh\u00ebnat',
      adm_export_csv: 'Eksporto Drejtorin\u00eb CSV',
      adm_stat_users: 'P\u00ebrdorues t\u00eb Regjistruar',
      adm_stat_csvs: 'Skedar\u00eb CSV t\u00eb Ruajtur',
      adm_stat_attempts: 'Prova Kuizesh',
      adm_stat_avg: 'Mesatarja e Platform\u00ebs',
      adm_users_title: 'P\u00ebrdoruesit e Regjistruar',
      adm_search_ph: 'K\u00ebrko sipas emrit, email-it ose UID...',
      adm_sort_recent: 'M\u00eb Aktiv\u00ebt s\u00eb Fundmi',
      adm_sort_quizzes: 'M\u00eb Shum\u00eb Kuize',
      adm_sort_csvs: 'M\u00eb Shum\u00eb CSV',
      adm_sort_best: 'Rezultati m\u00eb i Lart\u00eb',
      adm_col_user: 'P\u00ebrdoruesi',
      adm_col_quizzes: 'Kuize',
      adm_col_avg: 'Mesatarja',
      adm_col_best: 'M\u00eb i Miri',
      adm_col_csvs: 'CSV',
      adm_col_actions: 'Veprime',
      adm_badge_owner: 'Pronar',
      adm_badge_admin: 'Admin',
      adm_primary_owner_label: 'Pronar Kryesor',
      adm_users_empty: 'Asnj\u00eb llogari nuk p\u00ebrputhet me k\u00ebrkimin aktual.',
      adm_grant_admin: 'Jep Admin',
      adm_revoke_admin: 'Hiq Admin',
      adm_delete_user: 'Fshi P\u00ebrdoruesin',
      adm_deleting_user: 'Duke fshir\u00eb...',
      adm_confirm_delete_title: 'T\u00eb fshihen t\u00eb dh\u00ebnat e p\u00ebrdoruesit?',
      adm_confirm_delete_msg:
        'T\u00eb fshihen p\u00ebrgjithmon\u00eb t\u00eb gjitha t\u00eb dh\u00ebnat n\u00eb re p\u00ebr {user} (profili, {csvs} CSV t\u00eb ruajtura, {attempts} prova kuizesh dhe \u00e7do qasje admini t\u00eb deleguar)? Ky veprim nuk mund t\u00eb zhb\u00ebhet.',
      adm_user_deleted_msg: 'U fshin\u00eb t\u00eb gjitha t\u00eb dh\u00ebnat n\u00eb re p\u00ebr {user}.',
      adm_confirm_grant_msg: 'T\u2019i jepet qasje admini t\u00eb deleguar p\u00ebr {email}?',
      adm_confirm_revoke_msg: 'T\u2019i hiqet qasja e adminit t\u00eb deleguar p\u00ebr {email}?',
      adm_owners_title: 'Pronar\u00ebt & Admin\u00ebt e Deleguar',
      adm_owners_desc: 'Pronar\u00ebt kryesor\u00eb menaxhojn\u00eb drejtorin\u00eb e p\u00ebrdoruesve dhe qasjen e admin\u00ebve.',
      adm_primary_owners_label: 'Pronar\u00ebt Kryesor\u00eb',
      adm_delegated_label: 'Admin\u00ebt e Deleguar',
      adm_no_delegated: 'Nuk ka admin\u00eb t\u00eb deleguar ende. P\u00ebrdorni butonin Jep Admin n\u00eb rreshtin e p\u00ebrdoruesit.',
      adm_tab_users: 'P\u00ebrdoruesit & Qasja',
      adm_tab_library: 'Biblioteka CSV',
      adm_manage_library: 'Menaxho Bibliotek\u00ebn CSV',
      adm_back_to_admin: 'P\u00ebrdoruesit & Qasja',
      adm_open_library: 'Hap Bibliotek\u00ebn CSV',
      adm_lib_page_title: 'Menaxhimi i Bibliotek\u00ebs CSV',
      adm_lib_upload_section: 'Ngarko CSV n\u00eb Bibliotek\u00eb',
      adm_lib_stat_total: 'CSV n\u00eb Bibliotek\u00eb',
      adm_lib_stat_quiz: 'Kuiz CSV',
      adm_lib_stat_fc: 'Kartela CSV',
      adm_lib_stat_items: 'Pyetje / Kartela Gjithsej',
      adm_lib_title: 'Biblioteka e P\u00ebrbashk\u00ebt CSV',
      adm_lib_desc: 'Ngarkoni, hapni ose fshini skedar\u00eb CSV Kuizi dhe Kartelash n\u00eb Bibliotek\u00ebn CSV t\u00eb aplikacionit (Ctrl+Shift+A).',
      adm_lib_drop_title: 'L\u00ebshoni nj\u00eb skedar .csv Kuizi ose Kartelash k\u00ebtu, ose klikoni p\u00ebr ta zgjedhur',
      adm_lib_drop_meta: 'CSV UTF-8 \u00b7 1\u201350 pyetje ose kartela \u00b7 Maks 250 KB',
      adm_lib_field_title: 'Titulli i Shfaqur',
      adm_lib_field_title_ph: 'p.sh. Provimi i Sistemeve Operative',
      adm_lib_field_desc: 'P\u00ebrshkrim i Shkurt\u00ebr (opsional)',
      adm_lib_field_desc_ph: 'Temat q\u00eb mbulon ky skedar CSV...',
      adm_lib_upload_btn: 'Ngarko n\u00eb Bibliotek\u00eb',
      adm_lib_uploading_btn: 'Duke ngarkuar...',
      adm_lib_clear_btn: 'Pastro Zgjedhjen',
      adm_lib_search_ph: 'K\u00ebrko bibliotek\u00ebn CSV sipas titullit, emrit ose tem\u00ebs...',
      adm_lib_empty: 'Asnj\u00eb skedar CSV n\u00eb bibliotek\u00eb nuk p\u00ebrputhet me filtrin aktual.',
      adm_lib_file_ready: 'Gati: {fileName} ({format} \u00b7 {count} {unit})',
      adm_lib_badge_cloud: 'I ngarkuar',
      adm_lib_badge_builtin: 'I p\u00ebrfshir\u00eb',
      adm_lib_delete_btn: 'Fshi',
      adm_lib_confirm_delete_title: 'T\u00eb fshihet CSV nga biblioteka?',
      adm_lib_confirm_delete_msg: 'T\u00eb hiqet p\u00ebrgjithmon\u00eb "{title}" ({fileName}) nga Biblioteka e P\u00ebrbashk\u00ebt CSV? P\u00ebrdoruesit nuk do ta shohin m\u00eb.',
      adm_lib_uploaded_msg: '"{title}" u ngarkua n\u00eb Bibliotek\u00ebn e P\u00ebrbashk\u00ebt CSV.',
      adm_lib_deleted_msg: '"{title}" u fshi nga Biblioteka e P\u00ebrbashk\u00ebt CSV.',
      adm_lib_removed_notice: 'CSV t\u00eb p\u00ebrfshira t\u00eb fshira:',
      adm_lib_restore_builtin: 'Rikthe "{title}"',
      adm_lib_restored_msg: '"{title}" u rikthye n\u00eb Bibliotek\u00ebn e P\u00ebrbashk\u00ebt CSV.'
    }
  };

  function readSavedLang() {
    try {
      var saved = window.localStorage ? window.localStorage.getItem(LANG_KEY) : null;
      return saved === 'sq' ? 'sq' : 'en';
    } catch (err) {
      return 'en';
    }
  }

  function saveLang(lang) {
    try {
      if (window.localStorage) {
        window.localStorage.setItem(LANG_KEY, lang);
      }
    } catch (err) {
      // Ignore storage restrictions
    }
  }

  function getLang() {
    return currentLang;
  }

  function t(key, vars) {
    var table = DICT[currentLang] || DICT.en;
    var text = Object.prototype.hasOwnProperty.call(table, key)
      ? table[key]
      : DICT.en[key] || key;

    if (vars && typeof vars === 'object') {
      Object.keys(vars).forEach(function (varName) {
        text = text.replace(new RegExp('\\{' + varName + '\\}', 'g'), String(vars[varName]));
      });
    }
    return text;
  }

  function applyDomTranslations() {
    document.documentElement.setAttribute('lang', currentLang);
    var nodes = document.querySelectorAll('[data-i18n]');
    for (var i = 0; i < nodes.length; i++) {
      var el = nodes[i];
      var key = el.getAttribute('data-i18n');
      if (key) {
        el.textContent = t(key);
      }
    }

    var placeholderNodes = document.querySelectorAll('[data-i18n-placeholder]');
    for (var j = 0; j < placeholderNodes.length; j++) {
      var pEl = placeholderNodes[j];
      var pKey = pEl.getAttribute('data-i18n-placeholder');
      if (pKey) {
        pEl.setAttribute('placeholder', t(pKey));
      }
    }
  }

  function setLang(lang) {
    currentLang = lang === 'sq' ? 'sq' : 'en';
    saveLang(currentLang);
    applyDomTranslations();

    if (app.Theme && typeof app.Theme.syncSettingsUI === 'function') {
      app.Theme.syncSettingsUI();
    }

    for (var i = 0; i < listeners.length; i++) {
      try {
        listeners[i](currentLang);
      } catch (err) {
        // Isolate subscriber errors
      }
    }
  }

  function onChange(fn) {
    if (typeof fn === 'function') {
      listeners.push(fn);
    }
  }

  function init() {
    currentLang = readSavedLang();
    applyDomTranslations();
  }

  app.I18n = {
    init: init,
    getLang: getLang,
    setLang: setLang,
    t: t,
    onChange: onChange,
    applyDomTranslations: applyDomTranslations
  };
})(window.QuizApp);
