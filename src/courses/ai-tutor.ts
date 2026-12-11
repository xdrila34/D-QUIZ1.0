import type { CodeRunResult, CodingCourseRecord, CourseLessonRecord } from './types';

export interface AiCodeReviewResult {
  approved: boolean;
  verdictTitle: string;
  feedback: string;
  conceptCheck: string;
  suggestions: string[];
}

export interface AiTutorMessage {
  role: 'user' | 'model';
  text: string;
}

export interface LessonAiContext {
  courseTitle: string;
  lessonTitle: string;
  language: 'python' | 'javascript';
  explanation: string;
  exampleCode: string;
  task: string;
  functionName: string;
  userCode: string;
  uiLang: 'en' | 'sq';
}

export function buildLessonAiContext(
  course: CodingCourseRecord,
  lesson: CourseLessonRecord,
  userCode: string,
  uiLang: 'en' | 'sq'
): LessonAiContext {
  return {
    courseTitle: course.title,
    lessonTitle: lesson.title,
    language: lesson.language,
    explanation: lesson.explanation.slice(0, 5500),
    exampleCode: lesson.exampleCode.slice(0, 5500),
    task: lesson.task.slice(0, 5500),
    functionName: lesson.functionName,
    userCode: userCode.slice(0, 11500),
    uiLang,
  };
}

export function summarizeTestRunForAi(result: CodeRunResult | null): string {
  if (!result) return '';
  const lines: string[] = [];
  if (result.error) {
    lines.push(`Error: ${result.error}`);
  }
  if (result.tests.length > 0) {
    const passed = result.tests.filter((t) => t.passed).length;
    lines.push(`Passed ${passed}/${result.tests.length} tests.`);
    result.tests.slice(0, 10).forEach((tc) => {
      const status = tc.passed ? 'PASS' : 'FAIL';
      const argsStr = JSON.stringify(tc.args);
      const expStr = JSON.stringify(tc.expected);
      const gotStr = tc.error ? `Error: ${tc.error}` : JSON.stringify(tc.got);
      lines.push(`Test #${tc.index + 1} [${status}]: args=${argsStr} expected=${expStr} got=${gotStr}`);
    });
  }
  return lines.join('\n').slice(0, 3800);
}

async function parseJsonResponse<T>(res: Response): Promise<T> {
  let data: unknown = null;
  try {
    data = await res.json();
  } catch {
    // Non-JSON error body
  }
  if (!res.ok) {
    const errMsg =
      data && typeof data === 'object' && 'error' in data && typeof (data as { error?: unknown }).error === 'string'
        ? (data as { error: string }).error
        : `Request failed with status ${res.status}.`;
    throw new Error(errMsg);
  }
  return data as T;
}

export async function requestAiCodeReview(params: {
  lesson: LessonAiContext;
  testResult: CodeRunResult | null;
}): Promise<AiCodeReviewResult> {
  const res = await fetch('/api/courses/ai-review', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      lesson: params.lesson,
      allTestsPassed: Boolean(params.testResult?.allPassed),
      testSummary: summarizeTestRunForAi(params.testResult),
      stdout: (params.testResult?.stdout || '').slice(0, 1800),
      runtimeError: (params.testResult?.error || '').slice(0, 1800),
    }),
  });
  return parseJsonResponse<AiCodeReviewResult>(res);
}

export async function sendAiTutorChatMessage(params: {
  message: string;
  history: AiTutorMessage[];
  lesson: LessonAiContext;
  latestStatus: string;
}): Promise<{ reply: string }> {
  const trimmedHistory = params.history.slice(-16).map((entry) => ({
    role: entry.role,
    text: entry.text.slice(0, 2800),
  }));
  const res = await fetch('/api/courses/ai-chat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      message: params.message.slice(0, 1900),
      history: trimmedHistory,
      lesson: params.lesson,
      latestStatus: params.latestStatus.slice(0, 1900),
    }),
  });
  return parseJsonResponse<{ reply: string }>(res);
}
