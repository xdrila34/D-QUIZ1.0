import type { LessonTestCase } from '../courses/types';

interface PythonWorkerInitRequest {
  type: 'init';
}

interface PythonWorkerRunRequest {
  type: 'run';
  runId: number;
  mode: 'example' | 'tests';
  code: string;
  functionName?: string;
  tests?: LessonTestCase[];
  floatTolerance?: number;
}

type PythonWorkerMessage = PythonWorkerInitRequest | PythonWorkerRunRequest;

interface PyodideProxy {
  runPython: (code: string) => unknown;
  globals: {
    set: (key: string, value: unknown) => void;
    delete: (key: string) => void;
  };
}

const PYODIDE_INDEX_URL = 'https://cdn.jsdelivr.net/pyodide/v0.26.4/full/';
const PYODIDE_MODULE_URL = `${PYODIDE_INDEX_URL}pyodide.mjs`;

const PYTHON_HARNESS = `
import io
import json
import math
import copy
import traceback
import contextlib

MAX_STDOUT = 65536

def _deep_equal(a, b, tol=1e-6):
    # Strictly distinguish bool from int (Python treats True == 1)
    if isinstance(a, bool) or isinstance(b, bool):
        return isinstance(a, bool) and isinstance(b, bool) and a == b
    if a is None or b is None:
        return a is None and b is None
    if isinstance(a, (int, float)) and isinstance(b, (int, float)):
        if math.isnan(a) and math.isnan(b):
            return True
        if math.isinf(a) or math.isinf(b):
            return a == b
        return math.isclose(float(a), float(b), rel_tol=tol, abs_tol=tol)
    if isinstance(a, (list, tuple)) and isinstance(b, (list, tuple)):
        if len(a) != len(b):
            return False
        return all(_deep_equal(x, y, tol) for x, y in zip(a, b))
    if isinstance(a, dict) and isinstance(b, dict):
        if len(a) != len(b):
            return False
        for k, v in a.items():
            if k not in b:
                return False
            if not _deep_equal(v, b[k], tol):
                return False
        return True
    return a == b

def _to_json_safe(val):
    if val is None or isinstance(val, (bool, int, str)):
        return val
    if isinstance(val, float):
        if math.isnan(val):
            return "NaN"
        if math.isinf(val):
            return "Infinity" if val > 0 else "-Infinity"
        return val
    if isinstance(val, (list, tuple)):
        return [_to_json_safe(x) for x in val]
    if isinstance(val, dict):
        return {str(k): _to_json_safe(v) for k, v in val.items()}
    return repr(val)

def _format_user_error(exc):
    if isinstance(exc, SyntaxError):
        line_no = exc.lineno if exc.lineno is not None else "?"
        msg = exc.msg or str(exc)
        return f"SyntaxError (line {line_no}): {msg}"
    tb = traceback.extract_tb(exc.__traceback__)
    user_frames = [f for f in tb if f.filename == "<user_code>"]
    if user_frames:
        last = user_frames[-1]
        return f"{type(exc).__name__} (line {last.lineno}): {exc}"
    return f"{type(exc).__name__}: {exc}"

def _clip_stdout(text):
    if len(text) > MAX_STDOUT:
        return text[:MAX_STDOUT] + "\\n...[output truncated]"
    return text.rstrip("\\n")

def _quizzard_execute(mode, code, function_name, tests_json, float_tol):
    buf = io.StringIO()
    ns = {"__name__": "__main__"}
    try:
        compiled = compile(code, "<user_code>", "exec")
    except SyntaxError as exc:
        return json.dumps({
            "ok": False,
            "mode": mode,
            "stdout": "",
            "error": _format_user_error(exc),
            "timedOut": False,
            "tests": [],
            "allPassed": False,
        })

    try:
        with contextlib.redirect_stdout(buf), contextlib.redirect_stderr(buf):
            exec(compiled, ns, ns)
    except Exception as exc:
        return json.dumps({
            "ok": False,
            "mode": mode,
            "stdout": _clip_stdout(buf.getvalue()),
            "error": _format_user_error(exc),
            "timedOut": False,
            "tests": [],
            "allPassed": False,
        })

    if mode == "example":
        return json.dumps({
            "ok": True,
            "mode": "example",
            "stdout": _clip_stdout(buf.getvalue()),
            "error": None,
            "timedOut": False,
            "tests": [],
            "allPassed": True,
        })

    fn = ns.get(function_name)
    if not callable(fn):
        return json.dumps({
            "ok": False,
            "mode": "tests",
            "stdout": _clip_stdout(buf.getvalue()),
            "error": f'Function "{function_name}" was not defined. Make sure you write def {function_name}(...):',
            "timedOut": False,
            "tests": [],
            "allPassed": False,
        })

    tests = json.loads(tests_json)
    results = []
    for idx, tc in enumerate(tests):
        args = copy.deepcopy(tc.get("args", []))
        expected = tc.get("expected")
        try:
            with contextlib.redirect_stdout(buf), contextlib.redirect_stderr(buf):
                got = fn(*args)
            passed = _deep_equal(got, expected, float_tol)
            results.append({
                "index": idx,
                "args": tc.get("args", []),
                "expected": expected,
                "got": _to_json_safe(got),
                "passed": bool(passed),
            })
        except Exception as exc:
            results.append({
                "index": idx,
                "args": tc.get("args", []),
                "expected": expected,
                "got": None,
                "passed": False,
                "error": _format_user_error(exc),
            })

    all_passed = len(results) > 0 and all(r["passed"] for r in results)
    return json.dumps({
        "ok": True,
        "mode": "tests",
        "stdout": _clip_stdout(buf.getvalue()),
        "error": None,
        "timedOut": False,
        "tests": results,
        "allPassed": all_passed,
    })
`;

let pyodideInstance: PyodideProxy | null = null;
let pyodideLoadingPromise: Promise<PyodideProxy> | null = null;

async function ensurePyodide(): Promise<PyodideProxy> {
  if (pyodideInstance) return pyodideInstance;
  if (pyodideLoadingPromise) return pyodideLoadingPromise;

  self.postMessage({ type: 'status', status: 'loading' });

  pyodideLoadingPromise = (async () => {
    // Dynamic remote import from jsDelivr CDN (bypasses Vite bundler)
    const mod = (await import(/* @vite-ignore */ PYODIDE_MODULE_URL)) as {
      loadPyodide: (opts: { indexURL: string }) => Promise<PyodideProxy>;
    };
    const instance = await mod.loadPyodide({ indexURL: PYODIDE_INDEX_URL });
    instance.runPython(PYTHON_HARNESS);
    pyodideInstance = instance;
    self.postMessage({ type: 'status', status: 'ready' });
    return instance;
  })().catch((err) => {
    pyodideLoadingPromise = null;
    self.postMessage({
      type: 'status',
      status: 'error',
      error: err instanceof Error ? err.message : 'Failed to load Python runtime (Pyodide).',
    });
    throw err;
  });

  return pyodideLoadingPromise;
}

self.onmessage = async (event: MessageEvent<PythonWorkerMessage>) => {
  const payload = event.data;
  if (!payload) return;

  if (payload.type === 'init') {
    try {
      await ensurePyodide();
    } catch {
      // Status already emitted
    }
    return;
  }

  if (payload.type !== 'run') return;

  const {
    runId,
    mode,
    code,
    functionName = '',
    tests = [],
    floatTolerance = 1e-6,
  } = payload;

  let pyodide: PyodideProxy;
  try {
    pyodide = await ensurePyodide();
  } catch (err) {
    self.postMessage({
      type: 'result',
      runId,
      ok: false,
      mode,
      stdout: '',
      error:
        err instanceof Error
          ? `Could not load Python runtime: ${err.message}`
          : 'Could not load Python runtime from CDN. Please check your internet connection.',
      timedOut: false,
      tests: [],
      allPassed: false,
    });
    return;
  }

  // Signal the main thread that runtime is loaded and code execution timer should start now
  self.postMessage({ type: 'exec-start', runId });

  try {
    pyodide.globals.set('__q_mode', mode);
    pyodide.globals.set('__q_code', code);
    pyodide.globals.set('__q_fn', functionName);
    pyodide.globals.set('__q_tests', JSON.stringify(tests));
    pyodide.globals.set('__q_tol', floatTolerance);

    const rawResult = String(
      pyodide.runPython('_quizzard_execute(__q_mode, __q_code, __q_fn, __q_tests, __q_tol)')
    );
    const parsed = JSON.parse(rawResult) as Record<string, unknown>;
    self.postMessage({
      type: 'result',
      runId,
      ...parsed,
    });
  } catch (err) {
    self.postMessage({
      type: 'result',
      runId,
      ok: false,
      mode,
      stdout: '',
      error: err instanceof Error ? err.message : String(err),
      timedOut: false,
      tests: [],
      allPassed: false,
    });
  }
};
