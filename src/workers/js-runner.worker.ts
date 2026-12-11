import type { LessonTestCase, TestCaseRunResult } from '../courses/types';

interface JsRunRequest {
  type: 'run';
  runId: number;
  mode: 'example' | 'tests';
  code: string;
  functionName?: string;
  tests?: LessonTestCase[];
  floatTolerance?: number;
}

const MAX_STDOUT_CHARS = 65_536;
const FUNCTION_NAME_RE = /^[a-zA-Z_][a-zA-Z0-9_]*$/;

function formatArgForLog(value: unknown): string {
  if (typeof value === 'string') return value;
  if (value === undefined) return 'undefined';
  if (value === null) return 'null';
  if (typeof value === 'number' || typeof value === 'boolean' || typeof value === 'bigint') {
    return String(value);
  }
  try {
    return JSON.stringify(value);
  } catch {
    return String(value);
  }
}

function deepEqual(a: unknown, b: unknown, tol: number): boolean {
  if (Object.is(a, b)) return true;

  if (typeof a === 'number' && typeof b === 'number') {
    if (Number.isNaN(a) && Number.isNaN(b)) return true;
    if (!Number.isFinite(a) || !Number.isFinite(b)) return a === b;
    const scale = Math.max(1, Math.abs(a), Math.abs(b));
    return Math.abs(a - b) <= tol * scale;
  }

  if (a === null || b === null || typeof a !== 'object' || typeof b !== 'object') {
    return false;
  }

  const aIsArr = Array.isArray(a);
  const bIsArr = Array.isArray(b);
  if (aIsArr !== bIsArr) return false;

  if (aIsArr && bIsArr) {
    if (a.length !== b.length) return false;
    for (let i = 0; i < a.length; i += 1) {
      if (!deepEqual(a[i], b[i], tol)) return false;
    }
    return true;
  }

  const aObj = a as Record<string, unknown>;
  const bObj = b as Record<string, unknown>;
  const aKeys = Object.keys(aObj);
  const bKeys = Object.keys(bObj);
  if (aKeys.length !== bKeys.length) return false;

  for (const key of aKeys) {
    if (!Object.prototype.hasOwnProperty.call(bObj, key)) return false;
    if (!deepEqual(aObj[key], bObj[key], tol)) return false;
  }
  return true;
}

function cloneSafe<T>(value: T): T {
  if (typeof structuredClone === 'function') {
    try {
      return structuredClone(value);
    } catch {
      // Fallback to JSON clone
    }
  }
  try {
    return JSON.parse(JSON.stringify(value)) as T;
  } catch {
    return value;
  }
}

function toSerializable(value: unknown): unknown {
  if (
    value === null ||
    value === undefined ||
    typeof value === 'boolean' ||
    typeof value === 'string'
  ) {
    return value;
  }
  if (typeof value === 'number') {
    return Number.isNaN(value) ? 'NaN' : value;
  }
  if (typeof value === 'bigint') {
    return value.toString();
  }
  if (Array.isArray(value)) {
    return value.map((item) => toSerializable(item));
  }
  if (typeof value === 'object') {
    try {
      return JSON.parse(JSON.stringify(value));
    } catch {
      return String(value);
    }
  }
  return String(value);
}

function formatJsError(err: unknown): string {
  if (err instanceof Error) {
    const name = err.name || 'Error';
    const msg = err.message || 'Runtime error';
    const stack = typeof err.stack === 'string' ? err.stack : '';
    const lineMatch = stack.match(/<anonymous>:(\d+):(\d+)/);
    if (lineMatch) {
      // new Function wraps body with 2 preamble lines in V8/SpiderMonkey
      const rawLine = Number.parseInt(lineMatch[1], 10);
      const adjusted = Math.max(1, rawLine - 2);
      return `${name} (line ${adjusted}): ${msg}`;
    }
    return `${name}: ${msg}`;
  }
  return String(err);
}

self.onmessage = (event: MessageEvent<JsRunRequest>) => {
  const payload = event.data;
  if (!payload || payload.type !== 'run') return;

  const { runId, mode, code, functionName = '', tests = [], floatTolerance = 1e-6 } = payload;

  let stdout = '';
  let truncated = false;
  const appendOut = (args: unknown[], prefix = ''): void => {
    if (truncated) return;
    const line = prefix + args.map((item) => formatArgForLog(item)).join(' ') + '\n';
    if (stdout.length + line.length > MAX_STDOUT_CHARS) {
      stdout += line.slice(0, Math.max(0, MAX_STDOUT_CHARS - stdout.length));
      stdout += '\n...[output truncated]';
      truncated = true;
      return;
    }
    stdout += line;
  };

  const sandboxConsole = {
    log: (...args: unknown[]) => appendOut(args),
    info: (...args: unknown[]) => appendOut(args),
    warn: (...args: unknown[]) => appendOut(args, '[warn] '),
    error: (...args: unknown[]) => appendOut(args, '[error] '),
  };

  if (mode === 'example') {
    try {
      // Never use eval; isolate inside a dedicated Web Worker with shadowed console
      const runner = new Function('console', `"use strict";\n${code}\n`);
      runner(sandboxConsole);
      self.postMessage({
        type: 'result',
        runId,
        ok: true,
        mode: 'example',
        stdout: stdout.replace(/\n$/, ''),
        error: null,
        timedOut: false,
        tests: [],
        allPassed: true,
      });
    } catch (err) {
      self.postMessage({
        type: 'result',
        runId,
        ok: false,
        mode: 'example',
        stdout: stdout.replace(/\n$/, ''),
        error: formatJsError(err),
        timedOut: false,
        tests: [],
        allPassed: false,
      });
    }
    return;
  }

  if (!FUNCTION_NAME_RE.test(functionName)) {
    self.postMessage({
      type: 'result',
      runId,
      ok: false,
      mode: 'tests',
      stdout: '',
      error: `Invalid expected function name "${functionName}".`,
      timedOut: false,
      tests: [],
      allPassed: false,
    });
    return;
  }

  let targetFn: unknown;
  try {
    const factory = new Function(
      'console',
      `"use strict";\n${code}\nreturn (typeof ${functionName} !== "undefined" ? ${functionName} : undefined);`
    );
    targetFn = factory(sandboxConsole);
  } catch (err) {
    self.postMessage({
      type: 'result',
      runId,
      ok: false,
      mode: 'tests',
      stdout: stdout.replace(/\n$/, ''),
      error: formatJsError(err),
      timedOut: false,
      tests: [],
      allPassed: false,
    });
    return;
  }

  if (typeof targetFn !== 'function') {
    self.postMessage({
      type: 'result',
      runId,
      ok: false,
      mode: 'tests',
      stdout: stdout.replace(/\n$/, ''),
      error: `Function "${functionName}" was not defined. Make sure you declare function ${functionName}(...).`,
      timedOut: false,
      tests: [],
      allPassed: false,
    });
    return;
  }

  const results: TestCaseRunResult[] = [];
  for (let i = 0; i < tests.length; i += 1) {
    const tc = tests[i];
    const clonedArgs = cloneSafe(Array.isArray(tc.args) ? tc.args : []);
    try {
      const got = (targetFn as (...a: unknown[]) => unknown)(...clonedArgs);
      const passed = deepEqual(got, tc.expected, floatTolerance);
      results.push({
        index: i,
        args: tc.args,
        expected: tc.expected,
        got: toSerializable(got),
        passed,
      });
    } catch (err) {
      results.push({
        index: i,
        args: tc.args,
        expected: tc.expected,
        got: null,
        passed: false,
        error: formatJsError(err),
      });
    }
  }

  const allPassed = results.length > 0 && results.every((r) => r.passed);
  self.postMessage({
    type: 'result',
    runId,
    ok: true,
    mode: 'tests',
    stdout: stdout.replace(/\n$/, ''),
    error: null,
    timedOut: false,
    tests: results,
    allPassed,
  });
};
