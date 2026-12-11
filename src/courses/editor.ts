import { basicSetup } from 'codemirror';
import { EditorState, Compartment } from '@codemirror/state';
import { EditorView, keymap } from '@codemirror/view';
import { indentWithTab } from '@codemirror/commands';
import { python } from '@codemirror/lang-python';
import { javascript } from '@codemirror/lang-javascript';
import { oneDark } from '@codemirror/theme-one-dark';
import type { CourseLanguage } from './types';

export interface CodeEditorOptions {
  parent: HTMLElement;
  initialCode: string;
  language: CourseLanguage;
  isDark: boolean;
  readOnly?: boolean;
  onRun?: () => void;
  onChange?: (code: string) => void;
}

export interface CodeEditorHandle {
  getCode: () => string;
  setCode: (code: string) => void;
  setLanguage: (language: CourseLanguage) => void;
  setDark: (isDark: boolean) => void;
  focus: () => void;
  destroy: () => void;
}

const lightThemeExtension = EditorView.theme(
  {
    '&': {
      backgroundColor: '#fafaff',
      color: '#1e1b2e',
      fontSize: '0.92rem',
    },
    '.cm-content': {
      fontFamily: "'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, Consolas, monospace",
      padding: '12px 0',
      caretColor: '#6d28d9',
    },
    '.cm-gutters': {
      backgroundColor: '#f1eefb',
      color: '#6b6585',
      borderRight: '1px solid rgba(109, 40, 217, 0.14)',
    },
    '.cm-activeLine': {
      backgroundColor: 'rgba(124, 58, 237, 0.06)',
    },
    '.cm-activeLineGutter': {
      backgroundColor: 'rgba(124, 58, 237, 0.12)',
    },
    '&.cm-focused': {
      outline: 'none',
    },
  },
  { dark: false }
);

const darkCustomExtension = EditorView.theme(
  {
    '&': {
      backgroundColor: '#13111c',
      fontSize: '0.92rem',
    },
    '.cm-content': {
      fontFamily: "'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, Consolas, monospace",
      padding: '12px 0',
    },
    '.cm-gutters': {
      backgroundColor: '#191627',
      borderRight: '1px solid rgba(167, 139, 250, 0.15)',
    },
    '&.cm-focused': {
      outline: 'none',
    },
  },
  { dark: true }
);

function getLanguageExtension(lang: CourseLanguage) {
  return lang === 'javascript' ? javascript() : python();
}

function getThemeExtension(isDark: boolean) {
  return isDark ? [oneDark, darkCustomExtension] : [lightThemeExtension];
}

export function createCodeEditor(options: CodeEditorOptions): CodeEditorHandle {
  const languageComp = new Compartment();
  const themeComp = new Compartment();

  const extensions = [
    basicSetup,
    languageComp.of(getLanguageExtension(options.language)),
    themeComp.of(getThemeExtension(options.isDark)),
    keymap.of([
      indentWithTab,
      {
        key: 'Mod-Enter',
        run: () => {
          if (options.onRun) {
            options.onRun();
            return true;
          }
          return false;
        },
      },
    ]),
    EditorView.lineWrapping,
    EditorState.tabSize.of(4),
  ];

  if (options.readOnly) {
    extensions.push(EditorState.readOnly.of(true));
    extensions.push(EditorView.editable.of(false));
  }

  if (options.onChange) {
    const onChangeCb = options.onChange;
    extensions.push(
      EditorView.updateListener.of((update) => {
        if (update.docChanged) {
          onChangeCb(update.state.doc.toString());
        }
      })
    );
  }

  const state = EditorState.create({
    doc: options.initialCode,
    extensions,
  });

  const view = new EditorView({
    state,
    parent: options.parent,
  });

  return {
    getCode: () => view.state.doc.toString(),
    setCode: (code: string) => {
      const current = view.state.doc.toString();
      if (current === code) return;
      view.dispatch({
        changes: { from: 0, to: current.length, insert: code },
      });
    },
    setLanguage: (language: CourseLanguage) => {
      view.dispatch({
        effects: languageComp.reconfigure(getLanguageExtension(language)),
      });
    },
    setDark: (isDark: boolean) => {
      view.dispatch({
        effects: themeComp.reconfigure(getThemeExtension(isDark)),
      });
    },
    focus: () => view.focus(),
    destroy: () => view.destroy(),
  };
}
