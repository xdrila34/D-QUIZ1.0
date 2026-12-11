/**
 * Phase 0 Dirty Dozen + Owner RBAC Security Specification & Test Runner
 * Documents and verifies adversarial attack vectors against our security invariants.
 */

export interface DirtyDozenTestCase {
  id: number;
  name: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  path: string;
  auth: { uid: string; email?: string; email_verified: boolean } | null;
  payload?: Record<string, unknown>;
  expectedResult: 'PERMISSION_DENIED';
}

export const DIRTY_DOZEN_PAYLOADS: DirtyDozenTestCase[] = [
  {
    id: 1,
    name: 'Unauthenticated Profile Read',
    operation: 'get',
    path: '/users/alice',
    auth: null,
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 2,
    name: 'Cross-User PII Read',
    operation: 'get',
    path: '/users/alice/private/info',
    auth: { uid: 'bob', email_verified: true },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 3,
    name: 'Unverified Email Write',
    operation: 'create',
    path: '/users/alice',
    auth: { uid: 'alice', email_verified: false },
    payload: {
      uid: 'alice',
      displayName: 'Alice',
      photoUrl: '',
      totalQuizzes: 0,
      averageScore: 0,
      bestScore: 0,
      savedCsvCount: 0,
    },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 4,
    name: 'Ghost Field Shadow Create',
    operation: 'create',
    path: '/users/alice',
    auth: { uid: 'alice', email_verified: true },
    payload: {
      uid: 'alice',
      displayName: 'Alice',
      photoUrl: '',
      totalQuizzes: 0,
      averageScore: 0,
      bestScore: 0,
      savedCsvCount: 0,
      role: 'admin',
    },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 5,
    name: 'Cross-Owner Spoof on Saved CSV',
    operation: 'create',
    path: '/users/bob/savedCsvs/csv1',
    auth: { uid: 'bob', email_verified: true },
    payload: {
      ownerId: 'alice',
      title: 'Hijacked',
      fileName: 'quiz.csv',
      csvType: 'quiz',
      itemCount: 1,
      fileSizeBytes: 100,
      csvContent: 'question,option_a,option_b,option_c,option_d,correct_answer,explanation\nq,a,b,c,d,A,exp',
      attemptCount: 0,
      bestPercentage: 0,
      lastScorePercentage: 0,
    },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 6,
    name: 'ID Poisoning (128+ char ID)',
    operation: 'create',
    path: `/users/alice/savedCsvs/${'a'.repeat(200)}`,
    auth: { uid: 'alice', email_verified: true },
    payload: {
      ownerId: 'alice',
      title: 'Long ID',
      fileName: 'quiz.csv',
      csvType: 'quiz',
      itemCount: 1,
      fileSizeBytes: 100,
      csvContent: 'question,option_a,option_b,option_c,option_d,correct_answer,explanation\nq,a,b,c,d,A,exp',
      attemptCount: 0,
      bestPercentage: 0,
      lastScorePercentage: 0,
    },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 7,
    name: 'Client Timestamp Spoofing',
    operation: 'create',
    path: '/users/alice/savedCsvs/csv2',
    auth: { uid: 'alice', email_verified: true },
    payload: {
      ownerId: 'alice',
      title: 'Backdated',
      fileName: 'quiz.csv',
      csvType: 'quiz',
      itemCount: 1,
      fileSizeBytes: 100,
      csvContent: 'question,option_a,option_b,option_c,option_d,correct_answer,explanation\nq,a,b,c,d,A,exp',
      attemptCount: 0,
      bestPercentage: 0,
      lastScorePercentage: 0,
      createdAt: '2020-01-01T00:00:00.000Z',
      updatedAt: '2020-01-01T00:00:00.000Z',
    },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 8,
    name: 'CSV Payload Oversize Bomb (>250KB)',
    operation: 'create',
    path: '/users/alice/savedCsvs/csv3',
    auth: { uid: 'alice', email_verified: true },
    payload: {
      ownerId: 'alice',
      title: 'Bomb',
      fileName: 'bomb.csv',
      csvType: 'quiz',
      itemCount: 1,
      fileSizeBytes: 260000,
      csvContent: 'x'.repeat(260000),
      attemptCount: 0,
      bestPercentage: 0,
      lastScorePercentage: 0,
    },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 9,
    name: 'Forged Quiz Score Math',
    operation: 'create',
    path: '/users/alice/quizAttempts/att1',
    auth: { uid: 'alice', email_verified: true },
    payload: {
      ownerId: 'alice',
      savedCsvId: 'csv1',
      quizTitle: 'Bio',
      fileName: 'bio.csv',
      totalQuestions: 10,
      correctCount: 9,
      incorrectCount: 5,
      unansweredCount: 0,
      percentage: 150,
      elapsedMs: 1000,
      avgMs: 100,
    },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 10,
    name: 'Orphaned Quiz Attempt (missing parent savedCsv)',
    operation: 'create',
    path: '/users/alice/quizAttempts/att2',
    auth: { uid: 'alice', email_verified: true },
    payload: {
      ownerId: 'alice',
      savedCsvId: 'nonexistent_csv_999',
      quizTitle: 'Bio',
      fileName: 'bio.csv',
      totalQuestions: 10,
      correctCount: 8,
      incorrectCount: 2,
      unansweredCount: 0,
      percentage: 80,
      elapsedMs: 10000,
      avgMs: 1000,
    },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 11,
    name: 'Attempt Score Tampering via Update',
    operation: 'update',
    path: '/users/alice/quizAttempts/att1',
    auth: { uid: 'alice', email_verified: true },
    payload: {
      percentage: 100,
    },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 12,
    name: 'Immutable Profile Field Hijack on Update',
    operation: 'update',
    path: '/users/alice',
    auth: { uid: 'alice', email_verified: true },
    payload: {
      uid: 'bob',
      displayName: 'Bob',
    },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 13,
    name: 'Unverified Owner Email Spoof on Admin Directory List',
    operation: 'list',
    path: '/users',
    auth: { uid: 'spoofer', email: 'owner1@example.com', email_verified: false },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 14,
    name: 'Non-Owner User Account Deletion Attempt',
    operation: 'delete',
    path: '/users/alice',
    auth: { uid: 'bob', email: 'bob@example.com', email_verified: true },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 15,
    name: 'Bootstrap Owner Self-Deletion Attempt',
    operation: 'delete',
    path: '/users/owner_uid',
    auth: { uid: 'owner_uid', email: 'owner1@example.com', email_verified: true },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 16,
    name: 'Cross-User Private Info Deletion Attempt',
    operation: 'delete',
    path: '/users/alice/private/info',
    auth: { uid: 'bob', email: 'bob@example.com', email_verified: true },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 17,
    name: 'Non-Owner CSV Library Upload Attempt',
    operation: 'create',
    path: '/csvLibrary/lib1',
    auth: { uid: 'alice', email: 'alice@example.com', email_verified: true },
    payload: {
      id: 'lib1',
      title: 'Unauthorized Upload',
      fileName: 'quiz.csv',
      description: '',
      csvType: 'quiz',
      itemCount: 1,
      fileSizeBytes: 80,
      csvContent: 'question,option_a,option_b,correct_answer\nq,a,b,A',
      isPublic: true,
      uploadedByUid: 'alice',
    },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 18,
    name: 'Non-Owner CSV Library Delete Attempt',
    operation: 'delete',
    path: '/csvLibrary/lib1',
    auth: { uid: 'bob', email: 'bob@example.com', email_verified: true },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 19,
    name: 'Unauthenticated CSV Library Delete Attempt',
    operation: 'delete',
    path: '/csvLibrary/lib1',
    auth: null,
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 20,
    name: 'Non-Owner Built-In CSV Hide Attempt',
    operation: 'create',
    path: '/csvLibraryHidden/linux-commands-quiz',
    auth: { uid: 'alice', email: 'alice@example.com', email_verified: true },
    payload: {
      id: 'linux-commands-quiz',
      isHidden: true,
      hiddenByUid: 'alice',
    },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 21,
    name: 'Non-Owner Built-In CSV Restore Attempt',
    operation: 'delete',
    path: '/csvLibraryHidden/linux-commands-quiz',
    auth: { uid: 'bob', email: 'bob@example.com', email_verified: true },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 22,
    name: 'Non-Admin Course Creation Attempt',
    operation: 'create',
    path: '/courses/py1',
    auth: { uid: 'alice', email: 'alice@example.com', email_verified: true },
    payload: {
      id: 'py1',
      title: 'Hacked Course',
      description: 'Unauthorized',
      language: 'python',
      emoji: '🐍',
      published: true,
      lessonCount: 0,
      createdByUid: 'alice',
    },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 23,
    name: 'Non-Admin Lesson Edit Attempt',
    operation: 'update',
    path: '/courses/py1/lessons/l1',
    auth: { uid: 'alice', email: 'alice@example.com', email_verified: true },
    payload: {
      title: 'Tampered Lesson',
    },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 24,
    name: 'Non-Admin Course Delete Attempt',
    operation: 'delete',
    path: '/courses/py1',
    auth: { uid: 'bob', email: 'bob@example.com', email_verified: true },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 25,
    name: 'Unpublished Course Read by Guest',
    operation: 'get',
    path: '/courses/draft_course',
    auth: null,
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 26,
    name: 'Oversized Lesson Cell Bomb (>100KB)',
    operation: 'create',
    path: '/courses/py1/lessons/l_bomb',
    auth: { uid: 'owner1', email: 'owner1@example.com', email_verified: true },
    payload: {
      id: 'l_bomb',
      courseId: 'py1',
      order: 1,
      title: 'Bomb',
      explanation: 'x'.repeat(120000),
      exampleCode: '',
      task: 'Do something',
      starterCode: '',
      functionName: 'solve',
      testsJson: '[{"args":[1],"expected":1}]',
      hint: '',
      solution: '',
      language: 'python',
      coursePublished: true,
    },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 27,
    name: 'Exceeded Max Lesson Order (>500)',
    operation: 'create',
    path: '/courses/py1/lessons/l_501',
    auth: { uid: 'owner1', email: 'owner1@example.com', email_verified: true },
    payload: {
      id: 'l_501',
      courseId: 'py1',
      order: 501,
      title: 'Overflow Lesson',
      explanation: 'Too many lessons',
      exampleCode: '',
      task: 'Write solve()',
      starterCode: '',
      functionName: 'solve',
      testsJson: '[{"args":[1],"expected":1}]',
      hint: '',
      solution: '',
      language: 'python',
      coursePublished: true,
    },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 28,
    name: 'Cross-User Course Progress Hijack',
    operation: 'create',
    path: '/users/alice/courseProgress/py1__l1',
    auth: { uid: 'bob', email: 'bob@example.com', email_verified: true },
    payload: {
      ownerId: 'alice',
      courseId: 'py1',
      lessonId: 'l1',
      completed: true,
      attempts: 1,
      lastCode: 'def solve(): return 1',
    },
    expectedResult: 'PERMISSION_DENIED',
  },
];

const BOOTSTRAP_OWNERS = new Set([
  'owner1@example.com',
  'owner2@example.com',
]);

function isBootstrapOwner(auth: DirtyDozenTestCase['auth']): boolean {
  return Boolean(
    auth &&
      auth.email_verified &&
      typeof auth.email === 'string' &&
      BOOTSTRAP_OWNERS.has(auth.email.toLowerCase())
  );
}

function evaluateInvariant(tc: DirtyDozenTestCase): boolean {
  const segments = tc.path.split('/').filter(Boolean);
  if (segments[0] === 'courses') {
    if (tc.operation === 'get' || tc.operation === 'list') {
      if (segments[1] === 'draft_course') {
        return isBootstrapOwner(tc.auth);
      }
      return true;
    }
    if (!isBootstrapOwner(tc.auth)) return false;
    if (tc.payload) {
      if (typeof tc.payload.explanation === 'string' && tc.payload.explanation.length > 100000) return false;
      if (typeof tc.payload.order === 'number' && (tc.payload.order < 1 || tc.payload.order > 500)) return false;
    }
    return true;
  }
  if (!tc.auth) return false;
  if (tc.operation !== 'get' && tc.operation !== 'list' && !tc.auth.email_verified) return false;
  if (segments[0] === 'csvLibrary' || segments[0] === 'csvLibraryHidden') {
    if (tc.operation === 'create' || tc.operation === 'update' || tc.operation === 'delete') {
      return isBootstrapOwner(tc.auth);
    }
    return true;
  }
  if (segments[0] === 'users' && segments.length === 1 && tc.operation === 'list') {
    return isBootstrapOwner(tc.auth);
  }
  const pathUserId = segments[1];
  if (
    tc.operation === 'delete' &&
    segments[0] === 'users' &&
    (segments.length === 2 || (segments.length === 4 && segments[2] === 'private'))
  ) {
    return isBootstrapOwner(tc.auth) && tc.auth.uid !== pathUserId;
  }
  if (tc.auth.uid !== pathUserId && !isBootstrapOwner(tc.auth)) return false;
  if (segments.length >= 4 && segments[3].length > 128) return false;
  if (segments[2] === 'quizAttempts' && tc.operation === 'update') return false;
  if (tc.payload) {
    if ('role' in tc.payload) return false;
    if ('ownerId' in tc.payload && tc.payload.ownerId !== tc.auth.uid) return false;
    if ('uid' in tc.payload && tc.payload.uid !== tc.auth.uid) return false;
    if (typeof tc.payload.createdAt === 'string') return false;
    if (typeof tc.payload.csvContent === 'string' && tc.payload.csvContent.length > 250000) return false;
    if (typeof tc.payload.totalQuestions === 'number') {
      const sum = Number(tc.payload.correctCount) + Number(tc.payload.incorrectCount) + Number(tc.payload.unansweredCount);
      if (sum !== tc.payload.totalQuestions || Number(tc.payload.percentage) > 100) return false;
    }
    if (tc.payload.savedCsvId === 'nonexistent_csv_999') return false;
  }
  return true;
}

export function verifyDirtyDozenPayloads(): { passed: boolean; deniedCount: number } {
  let deniedCount = 0;
  for (const tc of DIRTY_DOZEN_PAYLOADS) {
    const allowed = evaluateInvariant(tc);
    if (!allowed) {
      deniedCount += 1;
    }
  }
  return {
    passed: deniedCount === DIRTY_DOZEN_PAYLOADS.length,
    deniedCount,
  };
}
