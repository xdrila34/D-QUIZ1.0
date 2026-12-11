import {
  COURSE_LIMITS,
  type CodeRunResult,
  type CourseLanguage,
  type LessonTestCase,
} from './types';

export type PythonRuntimeStatus = 'idle' | 'loading' | 'ready' | 'error';

type StatusListener = (status: PythonRuntimeStatus, error?: string) => void;

let jsWorker: Worker | null = null;
let pyWorker: Worker | null = null;
let pyStatus: PythonRuntimeStatus = 'idle';
let pyError = '';
let nextRunId = 1;

const statusListeners = new Set<StatusListener>();

function setPythonStatus(status: PythonRuntimeStatus, err = ''): void {
  pyStatus = status;
  pyError = err;
  statusListeners.forEach((listener) => {
    try {
      listener(status, err);
    } catch {
      // Isolate listener errors
    }
  });
}

export function getPythonStatus(): { status: PythonRuntimeStatus; error: string } {
  return { status: pyStatus, error: pyError };
}

export function onPythonStatusChange(listener: StatusListener): () => void {
  statusListeners.add(listener);
  return () => {
    statusListeners.delete(listener);
  };
}

function getOrCreateJsWorker(): Worker {
  if (!jsWorker) {
    jsWorker = new Worker(new URL('../workers/js-runner.worker.ts', import.meta.url), {
      type: 'module',
    });
  }
  return jsWorker;
}

function terminateJsWorker(): void {
  if (jsWorker) {
    jsWorker.terminate();
    jsWorker = null;
  }
}

function getOrCreatePyWorker(): Worker {
  if (!pyWorker) {
    pyWorker = new Worker(new URL('../workers/python-runner.worker.ts', import.meta.url), {
      type: 'module',
    });
    pyWorker.addEventListener('message', (event: MessageEvent) => {
      const data = event.data as { type?: string; status?: PythonRuntimeStatus; error?: string } | null;
      if (data?.type === 'status' && data.status) {
        setPythonStatus(data.status, data.error || '');
      }
    });
  }
  return pyWorker;
}

function terminatePyWorker(): void {
  if (pyWorker) {
    pyWorker.terminate();
    pyWorker = null;
    setPythonStatus('idle');
  }
}

export function preloadPythonRuntime(): void {
  const worker = getOrCreatePyWorker();
  if (pyStatus === 'idle' || pyStatus === 'error') {
    setPythonStatus('loading');
    worker.postMessage({ type: 'init' });
  }
}

export interface RunCodeParams {
  language: CourseLanguage;
  mode: 'example' | 'tests';
  code: string;
  functionName?: string;
  tests?: LessonTestCase[];
  timeoutMs?: number;
}

const PYODIDE_LOAD_TIMEOUT_MS = 45_000;

export function runCodeInWorker(params: RunCodeParams): Promise<CodeRunResult> {
  const runId = nextRunId++;
  const execTimeoutMs = params.timeoutMs ?? COURSE_LIMITS.CODE_RUN_TIMEOUT_MS;

  return new Promise<CodeRunResult>((resolve) => {
    const isPython = params.language === 'python';
    const worker = isPython ? getOrCreatePyWorker() : getOrCreateJsWorker();
    let settled = false;
    let execTimer: number | null = null;
    let loadTimer: number | null = null;

    const cleanup = (): void => {
      if (execTimer !== null) {
        window.clearTimeout(execTimer);
        execTimer = null;
      }
      if (loadTimer !== null) {
        window.clearTimeout(loadTimer);
        loadTimer = null;
      }
      worker.removeEventListener('message', onMessage);
      worker.removeEventListener('error', onError);
    };

    const startExecTimer = (): void => {
      if (loadTimer !== null) {
        window.clearTimeout(loadTimer);
        loadTimer = null;
      }
      if (execTimer !== null) {
        window.clearTimeout(execTimer);
      }
      execTimer = window.setTimeout(() => {
        if (settled) return;
        settled = true;
        cleanup();
        if (isPython) {
          terminatePyWorker();
        } else {
          terminateJsWorker();
        }
        resolve({
          ok: false,
          mode: params.mode,
          stdout: '',
          error: 'Timed out, check for an infinite loop',
          timedOut: true,
          tests: [],
          allPassed: false,
        });
      }, execTimeoutMs);
    };

    const onMessage = (event: MessageEvent): void => {
      const data = event.data as Record<string, unknown> | null;
      if (!data) return;

      if (data.type === 'exec-start' && data.runId === runId) {
        startExecTimer();
        return;
      }

      if (data.type === 'result' && data.runId === runId) {
        if (settled) return;
        settled = true;
        cleanup();
        resolve({
          ok: Boolean(data.ok),
          mode: params.mode,
          stdout: typeof data.stdout === 'string' ? data.stdout : '',
          error: typeof data.error === 'string' ? data.error : null,
          timedOut: Boolean(data.timedOut),
          tests: Array.isArray(data.tests) ? (data.tests as CodeRunResult['tests']) : [],
          allPassed: Boolean(data.allPassed),
        });
      }
    };

    const onError = (errEvent: ErrorEvent): void => {
      if (settled) return;
      settled = true;
      cleanup();
      if (isPython) {
        terminatePyWorker();
      } else {
        terminateJsWorker();
      }
      resolve({
        ok: false,
        mode: params.mode,
        stdout: '',
        error: errEvent.message || 'Worker execution failed unexpectedly.',
        timedOut: false,
        tests: [],
        allPassed: false,
      });
    };

    worker.addEventListener('message', onMessage);
    worker.addEventListener('error', onError);

    if (isPython && pyStatus !== 'ready') {
      loadTimer = window.setTimeout(() => {
        if (settled) return;
        settled = true;
        cleanup();
        terminatePyWorker();
        resolve({
          ok: false,
          mode: params.mode,
          stdout: '',
          error: 'Python runtime took too long to load. Check your network connection and retry.',
          timedOut: true,
          tests: [],
          allPassed: false,
        });
      }, PYODIDE_LOAD_TIMEOUT_MS);
    } else {
      startExecTimer();
    }

    worker.postMessage({
      type: 'run',
      runId,
      mode: params.mode,
      code: params.code,
      functionName: params.functionName || '',
      tests: params.tests || [],
      floatTolerance: COURSE_LIMITS.FLOAT_TOLERANCE,
    });
  });
}

export function disposeCodeRunners(): void {
  terminateJsWorker();
  terminatePyWorker();
}
