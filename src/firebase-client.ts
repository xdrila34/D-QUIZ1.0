import '@fontsource/dm-sans/400.css';
import '@fontsource/dm-sans/500.css';
import '@fontsource/dm-sans/600.css';
import '@fontsource/dm-sans/700.css';
import '@fontsource/jetbrains-mono/400.css';
import '@fontsource/jetbrains-mono/500.css';
import '@fontsource/jetbrains-mono/600.css';
import '@fontsource/plus-jakarta-sans/600.css';
import '@fontsource/plus-jakarta-sans/700.css';
import '@fontsource/plus-jakarta-sans/800.css';
import { initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  reauthenticateWithPopup,
  deleteUser,
  signOut as firebaseSignOut,
  onAuthStateChanged,
  type User,
} from 'firebase/auth';
import {
  getFirestore,
  initializeFirestore,
  doc,
  collection,
  getDoc,
  getDocFromServer,
  getDocs,
  setDoc,
  updateDoc,
  deleteDoc,
  writeBatch,
  query,
  where,
  limit,
  onSnapshot,
  serverTimestamp,
  type DocumentReference,
  type DocumentSnapshot,
  type Timestamp,
  type Unsubscribe,
} from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export interface UserProfileRecord {
  uid: string;
  displayName: string;
  photoUrl: string;
  totalQuizzes: number;
  averageScore: number;
  bestScore: number;
  savedCsvCount: number;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface SavedCsvRecord {
  id: string;
  ownerId: string;
  title: string;
  fileName: string;
  csvType: 'quiz' | 'flashcards';
  itemCount: number;
  fileSizeBytes: number;
  csvContent: string;
  attemptCount: number;
  bestPercentage: number;
  lastScorePercentage: number;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface QuizAttemptRecord {
  id: string;
  ownerId: string;
  savedCsvId: string;
  quizTitle: string;
  fileName: string;
  totalQuestions: number;
  correctCount: number;
  incorrectCount: number;
  unansweredCount: number;
  percentage: number;
  elapsedMs: number;
  avgMs: number;
  createdAt?: Timestamp | null;
  createdAtMs: number;
}

export interface CloudSnapshot {
  authReady: boolean;
  isSignedIn: boolean;
  user: {
    uid: string;
    displayName: string;
    email: string;
    emailVerified: boolean;
    photoUrl: string;
  } | null;
  profile: UserProfileRecord | null;
  savedCsvs: SavedCsvRecord[];
  quizAttempts: QuizAttemptRecord[];
  lastError: string | null;
}

export interface AdminRecord {
  uid: string;
  email: string;
  role: 'admin';
  addedByEmail: string;
  createdAt?: Timestamp | null;
  createdAtMs: number;
}

export interface AdminAccessResult {
  signedIn: boolean;
  emailVerified: boolean;
  isOwner: boolean;
  ownersConfigured: boolean;
  ownerEmails: string[];
  isDelegatedAdmin: boolean;
  isAuthorized: boolean;
  canManageCourses: boolean;
  email: string;
  uid: string;
  displayName: string;
}

export interface AdminUserSummary {
  profile: UserProfileRecord;
  email: string;
  createdAtMs: number;
  updatedAtMs: number;
  isOwner: boolean;
  isDelegatedAdmin: boolean;
}

export interface AdminUserDetail {
  profile: UserProfileRecord | null;
  email: string;
  savedCsvs: SavedCsvRecord[];
  quizAttempts: QuizAttemptRecord[];
}

export interface AdminDirectoryData {
  users: AdminUserSummary[];
  admins: AdminRecord[];
  ownerEmails: string[];
  totalCsvs: number;
  totalAttempts: number;
  globalAvgScore: number;
}

export interface CsvLibraryRecord {
  id: string;
  title: string;
  fileName: string;
  description: string;
  csvType: 'quiz' | 'flashcards';
  itemCount: number;
  fileSizeBytes: number;
  csvContent: string;
  isPublic: boolean;
  uploadedByUid: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
  createdAtMs: number;
  updatedAtMs: number;
}

const app = initializeApp(firebaseConfig);
export const db = (() => {
  try {
    return initializeFirestore(
      app,
      { experimentalAutoDetectLongPolling: true },
      firebaseConfig.firestoreDatabaseId
    );
  } catch {
    return getFirestore(app, firebaseConfig.firestoreDatabaseId);
  }
})();
export const auth = getAuth(app);
const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

// Blueprint volumetric boundaries
const LIMITS = {
  ID_MAX: 128,
  DISPLAY_NAME_MAX: 100,
  PHOTO_URL_MAX: 500,
  EMAIL_MAX: 254,
  TITLE_MAX: 140,
  FILENAME_MAX: 140,
  DESCRIPTION_MAX: 300,
  CSV_CONTENT_MIN: 5,
  CSV_CONTENT_MAX: 250000,
  FILE_SIZE_MAX: 250000,
  MAX_ITEMS: 50,
} as const;

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

async function testConnection(): Promise<void> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

void testConnection();

async function getDocPreferServer<T>(ref: DocumentReference<T>): Promise<DocumentSnapshot<T>> {
  try {
    return await getDocFromServer(ref);
  } catch (error) {
    const code = (error as { code?: string } | null)?.code;
    const msg = error instanceof Error ? error.message.toLowerCase() : '';
    if (
      code === 'unavailable' ||
      msg.includes('offline') ||
      msg.includes('unavailable') ||
      msg.includes('failed to get document because the client is offline')
    ) {
      return await getDoc(ref);
    }
    throw error;
  }
}

// --- State & Subscribers ---
const state: CloudSnapshot = {
  authReady: false,
  isSignedIn: false,
  user: null,
  profile: null,
  savedCsvs: [],
  quizAttempts: [],
  lastError: null,
};

type CloudListener = (snapshot: CloudSnapshot) => void;
const listeners = new Set<CloudListener>();

let unsubProfile: Unsubscribe | null = null;
let unsubCsvs: Unsubscribe | null = null;
let unsubAttempts: Unsubscribe | null = null;
let activeUid: string | null = null;
let attachedUid: string | null = null;
let bootUid: string | null = null;
let profileBootPromise: Promise<void> | null = null;
const inFlightCsvSaves = new Map<string, Promise<SaveCsvResult>>();

function notifyListeners(): void {
  const snap: CloudSnapshot = {
    authReady: state.authReady,
    isSignedIn: state.isSignedIn,
    user: state.user ? { ...state.user } : null,
    profile: state.profile ? { ...state.profile } : null,
    savedCsvs: state.savedCsvs.slice(),
    quizAttempts: state.quizAttempts.slice(),
    lastError: state.lastError,
  };
  syncGlobalNavbarAuth(snap);
  listeners.forEach((fn) => {
    try {
      fn(snap);
    } catch {
      // Isolate subscriber errors
    }
  });
  window.dispatchEvent(new CustomEvent('quizzard:cloud-updated', { detail: snap }));
}

const DOC_ID_RE = /^[a-zA-Z0-9_\-]{1,128}$/;
const STRICT_EMAIL_RE = /^[^\s@<>()[\]\\,;:"']+@[^\s@<>()[\]\\,;:"']+\.[^\s@<>()[\]\\,;:"']{2,}$/;
const SINGLE_LINE_CONTROL_RE = /[\u0000-\u001F\u007F]/;
const UNSAFE_MULTILINE_CONTROL_RE = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/;

function stripControlChars(value: unknown, allowNewlines = false): string {
  if (typeof value !== 'string') return '';
  return allowNewlines
    ? value.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    : value.replace(/[\u0000-\u001F\u007F]/g, ' ').replace(/\s+/g, ' ');
}

function assertValidId(value: unknown, label = 'document ID'): string {
  if (typeof value !== 'string' || !DOC_ID_RE.test(value)) {
    throw new Error(`Invalid ${label}.`);
  }
  return value;
}

function sanitizeSafeHttpUrl(value: unknown, maxLen = LIMITS.PHOTO_URL_MAX): string {
  if (typeof value !== 'string') return '';
  const trimmed = value.trim();
  if (!trimmed || SINGLE_LINE_CONTROL_RE.test(trimmed) || trimmed.length > maxLen) {
    return '';
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.href;
    }
  } catch {
    return '';
  }
  return '';
}

function assertValidFileName(value: unknown): string {
  if (typeof value !== 'string') {
    throw new Error('A valid CSV filename is required.');
  }
  if (SINGLE_LINE_CONTROL_RE.test(value)) {
    throw new Error('Filename contains invalid control characters.');
  }
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > LIMITS.FILENAME_MAX) {
    throw new Error(`Filename must be between 1 and ${LIMITS.FILENAME_MAX} characters.`);
  }
  if (trimmed.includes('/') || trimmed.includes('\\') || trimmed.includes('..')) {
    throw new Error('Filename contains invalid path characters.');
  }
  return trimmed;
}

function assertValidTitle(value: unknown, label = 'Title'): string {
  if (typeof value !== 'string') {
    throw new Error(`${label} must be text.`);
  }
  if (SINGLE_LINE_CONTROL_RE.test(value)) {
    throw new Error(`${label} contains invalid control characters.`);
  }
  const trimmed = value.trim();
  if (!trimmed) {
    throw new Error(`${label} cannot be empty.`);
  }
  if (trimmed.length > LIMITS.TITLE_MAX) {
    throw new Error(`${label} cannot exceed ${LIMITS.TITLE_MAX} characters.`);
  }
  return trimmed;
}

function assertValidEmail(value: unknown, label = 'Email address'): string {
  if (typeof value !== 'string' || SINGLE_LINE_CONTROL_RE.test(value)) {
    throw new Error(`A valid ${label.toLowerCase()} is required.`);
  }
  const normalized = value.trim().toLowerCase();
  if (
    normalized.length < 3 ||
    normalized.length > LIMITS.EMAIL_MAX ||
    !STRICT_EMAIL_RE.test(normalized)
  ) {
    throw new Error(`A valid ${label.toLowerCase()} is required.`);
  }
  return normalized;
}

function assertIntInRange(value: unknown, min: number, max: number, label: string): number {
  if (
    typeof value !== 'number' ||
    !Number.isFinite(value) ||
    !Number.isInteger(value) ||
    value < min ||
    value > max
  ) {
    throw new Error(`${label} must be an integer between ${min} and ${max}.`);
  }
  return value;
}

function assertFiniteRange(value: unknown, min: number, max: number, label: string): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < min || value > max) {
    throw new Error(`${label} must be a valid number between ${min} and ${max}.`);
  }
  return value;
}

function clampString(value: unknown, maxLen: number, fallback = ''): string {
  const cleaned = stripControlChars(value, false).trim();
  const safe = cleaned.length > 0 ? cleaned : fallback;
  return safe.length > maxLen ? safe.slice(0, maxLen) : safe;
}

function deriveTitleFromFilename(fileName: string): string {
  const stripped = fileName.replace(/\.csv$/i, '').replace(/[_-]+/g, ' ').trim();
  return clampString(stripped || fileName || 'Untitled Quiz', LIMITS.TITLE_MAX, 'Untitled Quiz');
}

function timestampToMs(ts: unknown): number {
  if (ts && typeof (ts as Timestamp).toMillis === 'function') {
    return (ts as Timestamp).toMillis();
  }
  return Date.now();
}

function finiteOrZero(value: unknown): number {
  const num = Number(value);
  return Number.isFinite(num) ? num : 0;
}

function computeCsvDocId(csvType: 'quiz' | 'flashcards', fileName: string, csvContent: string): string {
  const source = `${csvType}|${fileName.trim()}|${csvContent}`;
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < source.length; i++) {
    const c = source.charCodeAt(i);
    h1 ^= c;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= c + (i & 255);
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  const part1 = (h1 >>> 0).toString(16).padStart(8, '0');
  const part2 = (h2 >>> 0).toString(16).padStart(8, '0');
  return `csv_${part1}${part2}`;
}

function generateAttemptId(): string {
  const timePart = Date.now().toString(36);
  const randPart = Math.floor(Math.random() * 0xffffffff)
    .toString(36)
    .padStart(6, '0');
  return `att_${timePart}_${randPart}`;
}

function clearFirestoreListeners(): void {
  attachedUid = null;
  if (unsubProfile) {
    unsubProfile();
    unsubProfile = null;
  }
  if (unsubCsvs) {
    unsubCsvs();
    unsubCsvs = null;
  }
  if (unsubAttempts) {
    unsubAttempts();
    unsubAttempts = null;
  }
}

async function ensureUserProfile(user: User): Promise<void> {
  if (!user.emailVerified) {
    throw new Error('Please use a Google account with a verified email address.');
  }

  const userPath = `users/${user.uid}`;
  const privatePath = `users/${user.uid}/private/info`;
  const userRef = doc(db, 'users', user.uid);
  const privateRef = doc(db, 'users', user.uid, 'private', 'info');

  const safeName = clampString(
    user.displayName || (user.email ? user.email.split('@')[0] : 'Student'),
    LIMITS.DISPLAY_NAME_MAX,
    'Student'
  );
  const safePhoto = sanitizeSafeHttpUrl(user.photoURL, LIMITS.PHOTO_URL_MAX);
  const safeEmail = clampString(user.email || '', LIMITS.EMAIL_MAX, '');

  let snap;
  try {
    snap = await getDocPreferServer(userRef);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, userPath);
  }

  if (!snap.exists()) {
    try {
      await setDoc(userRef, {
        uid: user.uid,
        displayName: safeName,
        photoUrl: safePhoto,
        totalQuizzes: 0,
        averageScore: 0,
        bestScore: 0,
        savedCsvCount: 0,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, userPath);
    }
  } else {
    const existingData = snap.data() as Partial<UserProfileRecord>;
    if (existingData.displayName !== safeName || (existingData.photoUrl || '') !== safePhoto) {
      try {
        await updateDoc(userRef, {
          displayName: safeName,
          photoUrl: safePhoto,
          updatedAt: serverTimestamp(),
        });
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, userPath);
      }
    }
  }

  if (safeEmail.length >= 3) {
    let privSnap;
    try {
      privSnap = await getDoc(privateRef);
    } catch (error) {
      handleFirestoreError(error, OperationType.GET, privatePath);
    }

    if (!privSnap.exists()) {
      try {
        await setDoc(privateRef, {
          uid: user.uid,
          email: safeEmail,
          updatedAt: serverTimestamp(),
        });
      } catch (error) {
        handleFirestoreError(error, OperationType.CREATE, privatePath);
      }
    } else if (privSnap.data()?.email !== safeEmail) {
      try {
        await updateDoc(privateRef, {
          email: safeEmail,
          updatedAt: serverTimestamp(),
        });
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, privatePath);
      }
    }
  }
}

function attachUserListeners(uid: string): void {
  if (attachedUid === uid && unsubProfile && unsubCsvs && unsubAttempts) {
    return;
  }
  clearFirestoreListeners();
  attachedUid = uid;

  const userPath = `users/${uid}`;
  const userRef = doc(db, 'users', uid);
  unsubProfile = onSnapshot(
    userRef,
    (snap) => {
      if (snap.exists()) {
        state.profile = snap.data() as UserProfileRecord;
      } else {
        state.profile = null;
      }
      notifyListeners();
    },
    (error) => {
      state.lastError = error instanceof Error ? error.message : String(error);
      notifyListeners();
      handleFirestoreError(error, OperationType.GET, userPath);
    }
  );

  const csvsPath = `users/${uid}/savedCsvs`;
  const csvsQuery = query(collection(db, 'users', uid, 'savedCsvs'), where('ownerId', '==', uid));
  unsubCsvs = onSnapshot(
    csvsQuery,
    (snapshot) => {
      const items: SavedCsvRecord[] = [];
      snapshot.forEach((docSnap) => {
        const d = docSnap.data() as Omit<SavedCsvRecord, 'id' | 'createdAtMs' | 'updatedAtMs'>;
        items.push({
          ...d,
          id: docSnap.id,
          createdAtMs: timestampToMs(d.createdAt),
          updatedAtMs: timestampToMs(d.updatedAt),
        });
      });
      items.sort((a, b) => b.updatedAtMs - a.updatedAtMs);
      state.savedCsvs = items;
      notifyListeners();
    },
    (error) => {
      state.lastError = error instanceof Error ? error.message : String(error);
      notifyListeners();
      handleFirestoreError(error, OperationType.LIST, csvsPath);
    }
  );

  const attemptsPath = `users/${uid}/quizAttempts`;
  const attemptsQuery = query(
    collection(db, 'users', uid, 'quizAttempts'),
    where('ownerId', '==', uid)
  );
  unsubAttempts = onSnapshot(
    attemptsQuery,
    (snapshot) => {
      const items: QuizAttemptRecord[] = [];
      snapshot.forEach((docSnap) => {
        const d = docSnap.data() as Omit<QuizAttemptRecord, 'id' | 'createdAtMs'>;
        items.push({
          ...d,
          id: docSnap.id,
          createdAtMs: timestampToMs(d.createdAt),
        });
      });
      items.sort((a, b) => b.createdAtMs - a.createdAtMs);
      state.quizAttempts = items;
      notifyListeners();
    },
    (error) => {
      state.lastError = error instanceof Error ? error.message : String(error);
      notifyListeners();
      handleFirestoreError(error, OperationType.LIST, attemptsPath);
    }
  );
}

function bootUserProfile(user: User): Promise<void> {
  if (bootUid === user.uid && profileBootPromise) {
    return profileBootPromise;
  }
  bootUid = user.uid;
  const promise = ensureUserProfile(user)
    .then(() => {
      if (activeUid === user.uid) {
        attachUserListeners(user.uid);
      }
    })
    .catch((err) => {
      if (profileBootPromise === promise) {
        bootUid = null;
        profileBootPromise = null;
      }
      throw err;
    });
  profileBootPromise = promise;
  return promise;
}

onAuthStateChanged(auth, (user) => {
  if (!user) {
    clearFirestoreListeners();
    activeUid = null;
    bootUid = null;
    profileBootPromise = null;
    state.authReady = true;
    state.isSignedIn = false;
    state.user = null;
    state.profile = null;
    state.savedCsvs = [];
    state.quizAttempts = [];
    state.lastError = null;
    notifyListeners();
    return;
  }

  if (activeUid && activeUid !== user.uid) {
    clearFirestoreListeners();
    bootUid = null;
    profileBootPromise = null;
  }

  activeUid = user.uid;
  state.authReady = true;
  state.isSignedIn = true;
  state.user = {
    uid: user.uid,
    displayName: clampString(
      user.displayName || (user.email ? user.email.split('@')[0] : 'Student'),
      LIMITS.DISPLAY_NAME_MAX,
      'Student'
    ),
    email: stripControlChars(user.email || '', false).trim(),
    emailVerified: Boolean(user.emailVerified),
    photoUrl: sanitizeSafeHttpUrl(user.photoURL, LIMITS.PHOTO_URL_MAX),
  };
  state.lastError = null;
  closeLoginScreen(true);
  notifyListeners();

  void bootUserProfile(user).catch((err) => {
    state.lastError = err instanceof Error ? err.message : String(err);
    notifyListeners();
  });
});

async function requireVerifiedAuth(): Promise<User> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('You must be signed in to perform this action.');
  }
  if (!user.emailVerified) {
    throw new Error('Your account email must be verified.');
  }
  if (activeUid !== user.uid) {
    activeUid = user.uid;
  }
  await bootUserProfile(user);
  return user;
}

function formatRateLimitWait(seconds: number): string {
  const safe = Math.max(1, Math.round(seconds || 900));
  if (safe < 60) {
    return `${safe}s`;
  }
  const mins = Math.ceil(safe / 60);
  return `${mins} min`;
}

let staticHostingNoAuthApi = false;

async function verifyLoginAttemptGate(context: 'user' | 'admin' = 'user'): Promise<void> {
  if (context !== 'user' && context !== 'admin') {
    throw new Error('Invalid login context.');
  }
  if (staticHostingNoAuthApi) {
    return;
  }
  const endpoint = context === 'admin' ? '/api/auth/admin-login' : '/api/auth/login';
  let res: Response;
  const controller = typeof AbortController === 'function' ? new AbortController() : null;
  const timeoutId = controller ? window.setTimeout(() => controller.abort(), 1500) : null;
  try {
    res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        provider: 'google',
        context,
      }),
      signal: controller ? controller.signal : undefined,
    });
  } catch {
    // If offline/network failed or timed out, let Firebase Auth handle sign-in directly
    return;
  } finally {
    if (timeoutId !== null) {
      window.clearTimeout(timeoutId);
    }
  }

  let data: { error?: string; retryAfterSeconds?: number } = {};
  const contentType = (res.headers.get('content-type') || '').toLowerCase();
  const isJson = contentType.includes('application/json');
  if (isJson) {
    try {
      data = (await res.json()) as { error?: string; retryAfterSeconds?: number };
    } catch {
      data = {};
    }
  }

  if (res.status === 429) {
    const retryHeader = Number.parseInt(res.headers.get('retry-after') || '', 10);
    const waitSeconds =
      typeof data.retryAfterSeconds === 'number' && data.retryAfterSeconds > 0
        ? data.retryAfterSeconds
        : Number.isFinite(retryHeader) && retryHeader > 0
          ? retryHeader
          : 900;
    const waitLabel = formatRateLimitWait(waitSeconds);
    const template = tr(
      'login_rate_limited',
      'Too many login attempts (max 5 per 15 minutes). Please wait {time} before trying again.'
    );
    throw new Error(template.replace(/\{time\}/g, waitLabel));
  }

  // On static hosting (e.g., Cloudflare Workers Assets), /api/auth/* is not mounted
  // and returns 404/405/501 or an HTML fallback. Proceed directly to Firebase Auth.
  if (res.status === 404 || res.status === 405 || res.status === 501 || !isJson) {
    staticHostingNoAuthApi = true;
    return;
  }

  if (!res.ok) {
    throw new Error(data.error || `Login request blocked (${res.status}).`);
  }
}

export async function signInWithGoogle(
  context: 'user' | 'admin' = 'user'
): Promise<CloudSnapshot['user']> {
  state.lastError = null;
  await verifyLoginAttemptGate(context);
  const result = await signInWithPopup(auth, googleProvider);
  if (result.user) {
    activeUid = result.user.uid;
    await bootUserProfile(result.user);
  }
  return state.user;
}

export async function signOut(): Promise<void> {
  clearFirestoreListeners();
  activeUid = null;
  bootUid = null;
  profileBootPromise = null;
  await firebaseSignOut(auth);
}

export interface DeleteOwnAccountResult {
  deletedCsvs: number;
  deletedAttempts: number;
  deletedCourseProgress: number;
}

export async function deleteMyAccount(): Promise<DeleteOwnAccountResult> {
  const user = await requireVerifiedAuth();
  const uid = assertValidId(user.uid, 'User ID');

  // Primary bootstrap owner accounts are protected in Firestore rules so the Owner Console cannot be locked out.
  try {
    const access = await checkAdminAccess();
    if (access.isOwner) {
      throw new Error(
        tr(
          'acc_delete_owner_blocked',
          'Primary owner accounts cannot be deleted from here to protect platform administration access.'
        )
      );
    }
  } catch (err) {
    if (err instanceof Error && err.message.includes('Primary owner') || (err instanceof Error && err.message === tr('acc_delete_owner_blocked', ''))) {
      throw err;
    }
  }

  // Ensure Firebase Auth session is recent enough BEFORE deleting Firestore data so we never leave an orphan Auth user.
  const userRef = doc(db, 'users', uid);
  const privRef = doc(db, 'users', uid, 'private', 'info');
  const userPath = `users/${uid}`;
  const privPath = `users/${uid}/private/info`;
  const csvsPath = `users/${uid}/savedCsvs`;
  const attemptsPath = `users/${uid}/quizAttempts`;
  const progressPath = `users/${uid}/courseProgress`;

  const [privSnap, userSnap, attemptsSnap, csvsSnap] = await Promise.all([
    getDoc(privRef).catch((error) => handleFirestoreError(error, OperationType.GET, privPath)),
    getDoc(userRef).catch((error) => handleFirestoreError(error, OperationType.GET, userPath)),
    getDocs(collection(db, 'users', uid, 'quizAttempts')).catch((error) =>
      handleFirestoreError(error, OperationType.LIST, attemptsPath)
    ),
    getDocs(collection(db, 'users', uid, 'savedCsvs')).catch((error) =>
      handleFirestoreError(error, OperationType.LIST, csvsPath)
    ),
  ]);

  let courseProgressSnap = null;
  try {
    courseProgressSnap = await getDocs(collection(db, 'users', uid, 'courseProgress'));
  } catch {
    courseProgressSnap = null;
  }

  // Detach live snapshots first so deleting documents doesn't trigger spurious listener errors
  clearFirestoreListeners();

  // Delete all subcollection docs and private/info BEFORE deleting /users/{uid} (Master Gate)
  const preParentRefs: DocumentReference[] = [];
  attemptsSnap.forEach((docSnap) => {
    preParentRefs.push(docSnap.ref);
  });
  csvsSnap.forEach((docSnap) => {
    preParentRefs.push(docSnap.ref);
  });
  if (courseProgressSnap) {
    courseProgressSnap.forEach((docSnap) => {
      preParentRefs.push(docSnap.ref);
    });
  }
  if (privSnap.exists()) {
    preParentRefs.push(privRef);
  }

  const BATCH_LIMIT = 400;
  for (let i = 0; i < preParentRefs.length; i += BATCH_LIMIT) {
    const chunk = preParentRefs.slice(i, i + BATCH_LIMIT);
    try {
      const batch = writeBatch(db);
      chunk.forEach((ref) => batch.delete(ref));
      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, progressPath);
    }
  }

  if (userSnap.exists()) {
    try {
      await deleteDoc(userRef);
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, userPath);
    }
  }

  // Delete the Firebase Authentication user record (re-authenticating via Google popup if required)
  try {
    await deleteUser(user);
  } catch (err) {
    const code =
      err && typeof err === 'object' && 'code' in err ? String((err as { code?: unknown }).code || '') : '';
    if (code === 'auth/requires-recent-login') {
      await reauthenticateWithPopup(user, googleProvider);
      await deleteUser(user);
    } else {
      throw err;
    }
  }

  // Reset local client state & temporary caches
  activeUid = null;
  bootUid = null;
  profileBootPromise = null;
  state.isSignedIn = false;
  state.user = null;
  state.profile = null;
  state.savedCsvs = [];
  state.quizAttempts = [];
  state.lastError = null;
  try {
    window.sessionStorage.removeItem('quizzard_pending_csv');
    window.localStorage.removeItem('quizzard_guest_course_progress_v1');
  } catch {
    // Ignore storage restrictions
  }
  notifyListeners();

  return {
    deletedCsvs: csvsSnap.size,
    deletedAttempts: attemptsSnap.size,
    deletedCourseProgress: courseProgressSnap ? courseProgressSnap.size : 0,
  };
}

export interface SaveCsvParams {
  title?: string;
  fileName: string;
  csvType: 'quiz' | 'flashcards';
  itemCount: number;
  csvContent: string;
}

export interface SaveCsvResult {
  id: string;
  alreadyExisted: boolean;
}

export async function saveCsvFile(params: SaveCsvParams): Promise<SaveCsvResult> {
  if (!params || typeof params !== 'object') {
    throw new Error('Invalid CSV payload.');
  }
  const user = await requireVerifiedAuth();
  const uid = assertValidId(user.uid, 'User ID');

  if (typeof params.csvContent !== 'string') {
    throw new Error('CSV content must be a UTF-8 text string.');
  }
  if (UNSAFE_MULTILINE_CONTROL_RE.test(params.csvContent)) {
    throw new Error('CSV content contains invalid or binary control characters.');
  }
  const csvContent = params.csvContent.trim();
  if (csvContent.length < LIMITS.CSV_CONTENT_MIN || csvContent.length > LIMITS.CSV_CONTENT_MAX) {
    throw new Error('CSV content length exceeds allowed cloud storage limits (5 to 250,000 characters).');
  }

  const byteSize = Math.max(1, new Blob([csvContent]).size);
  if (byteSize > LIMITS.FILE_SIZE_MAX) {
    throw new Error('CSV file size exceeds the 250 KB cloud storage limit.');
  }

  const safeFileName = assertValidFileName(params.fileName);
  const hasExplicitTitle = params.title !== undefined && params.title !== null && params.title !== '';
  const safeTitle = hasExplicitTitle
    ? assertValidTitle(params.title, 'CSV title')
    : deriveTitleFromFilename(safeFileName);
  if (params.csvType !== 'quiz' && params.csvType !== 'flashcards') {
    throw new Error('CSV type must be "quiz" or "flashcards".');
  }
  const safeType: 'quiz' | 'flashcards' = params.csvType;
  const safeItemCount = assertIntInRange(params.itemCount, 1, LIMITS.MAX_ITEMS, 'CSV item count');

  const csvId = computeCsvDocId(safeType, safeFileName, csvContent);
  const lockKey = `${uid}:${csvId}`;
  const pendingSave = inFlightCsvSaves.get(lockKey);
  if (pendingSave) {
    return pendingSave;
  }

  const runSave = (async (): Promise<SaveCsvResult> => {
    const csvPath = `users/${uid}/savedCsvs/${csvId}`;
    const userPath = `users/${uid}`;
    const csvRef = doc(db, 'users', uid, 'savedCsvs', csvId);
    const userRef = doc(db, 'users', uid);

    let existingSnap;
    try {
      existingSnap = await getDocPreferServer(csvRef);
    } catch (error) {
      handleFirestoreError(error, OperationType.GET, csvPath);
    }

    if (existingSnap.exists()) {
      return { id: csvId, alreadyExisted: true };
    }

    let userSnap;
    try {
      userSnap = await getDocPreferServer(userRef);
    } catch (error) {
      handleFirestoreError(error, OperationType.GET, userPath);
    }

    if (!userSnap.exists()) {
      await ensureUserProfile(user);
      try {
        userSnap = await getDocPreferServer(userRef);
      } catch (error) {
        handleFirestoreError(error, OperationType.GET, userPath);
      }
    }

    const userData = userSnap.exists() ? (userSnap.data() as Record<string, unknown>) : null;
    const expectedProfileKeys = [
      'uid',
      'displayName',
      'photoUrl',
      'totalQuizzes',
      'averageScore',
      'bestScore',
      'savedCsvCount',
      'createdAt',
      'updatedAt',
    ];
    const hasCleanUserProfile =
      Boolean(userData) &&
      expectedProfileKeys.every((k) => Object.prototype.hasOwnProperty.call(userData, k)) &&
      Object.keys(userData!).every((k) => expectedProfileKeys.includes(k));

    const currentCsvCount = userData
      ? finiteOrZero(userData.savedCsvCount)
      : state.savedCsvs.length;

    const csvPayload = {
      ownerId: uid,
      title: safeTitle,
      fileName: safeFileName,
      csvType: safeType,
      itemCount: safeItemCount,
      fileSizeBytes: byteSize,
      csvContent,
      attemptCount: 0,
      bestPercentage: 0,
      lastScorePercentage: 0,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    try {
      if (hasCleanUserProfile) {
        const batch = writeBatch(db);
        batch.set(csvRef, csvPayload);
        batch.update(userRef, {
          savedCsvCount: Math.max(0, Math.round(currentCsvCount) + 1),
          updatedAt: serverTimestamp(),
        });
        await batch.commit();
      } else {
        await setDoc(csvRef, csvPayload);
      }
      return { id: csvId, alreadyExisted: false };
    } catch (error) {
      try {
        const recheckSnap = await getDocPreferServer(csvRef);
        if (recheckSnap.exists()) {
          return { id: csvId, alreadyExisted: true };
        }
      } catch {
        // Proceed to surface original error
      }
      handleFirestoreError(error, OperationType.WRITE, csvPath);
    }
  })();

  inFlightCsvSaves.set(lockKey, runSave);
  try {
    return await runSave;
  } finally {
    if (inFlightCsvSaves.get(lockKey) === runSave) {
      inFlightCsvSaves.delete(lockKey);
    }
  }
}

export async function renameSavedCsv(csvId: string, newTitle: string): Promise<void> {
  const user = await requireVerifiedAuth();
  const uid = assertValidId(user.uid, 'User ID');
  const safeCsvId = assertValidId(csvId, 'CSV ID');
  const safeTitle = assertValidTitle(newTitle, 'CSV title');
  const csvPath = `users/${uid}/savedCsvs/${safeCsvId}`;
  const csvRef = doc(db, 'users', uid, 'savedCsvs', safeCsvId);

  try {
    await updateDoc(csvRef, {
      title: safeTitle,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, csvPath);
  }
}

export async function deleteSavedCsv(csvId: string): Promise<void> {
  const user = await requireVerifiedAuth();
  const uid = assertValidId(user.uid, 'User ID');
  const safeCsvId = assertValidId(csvId, 'CSV ID');
  const csvPath = `users/${uid}/savedCsvs/${safeCsvId}`;
  const userPath = `users/${uid}`;
  const csvRef = doc(db, 'users', uid, 'savedCsvs', safeCsvId);
  const userRef = doc(db, 'users', uid);

  let csvSnap;
  try {
    csvSnap = await getDoc(csvRef);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, csvPath);
  }

  if (!csvSnap.exists()) {
    return;
  }

  let userSnap;
  try {
    userSnap = await getDoc(userRef);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, userPath);
  }

  const currentCsvCount = userSnap.exists()
    ? finiteOrZero((userSnap.data() as Partial<UserProfileRecord>).savedCsvCount)
    : state.savedCsvs.length;

  try {
    const batch = writeBatch(db);
    batch.delete(csvRef);
    batch.update(userRef, {
      savedCsvCount: Math.max(0, Math.round(currentCsvCount) - 1),
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, csvPath);
  }
}

export async function getSavedCsv(csvId: string): Promise<SavedCsvRecord | null> {
  const user = await requireVerifiedAuth();
  const uid = assertValidId(user.uid, 'User ID');
  const safeCsvId = assertValidId(csvId, 'CSV ID');
  const csvPath = `users/${uid}/savedCsvs/${safeCsvId}`;
  const csvRef = doc(db, 'users', uid, 'savedCsvs', safeCsvId);

  try {
    const snap = await getDoc(csvRef);
    if (!snap.exists()) {
      return null;
    }
    const d = snap.data() as Omit<SavedCsvRecord, 'id' | 'createdAtMs' | 'updatedAtMs'>;
    return {
      ...d,
      id: snap.id,
      createdAtMs: timestampToMs(d.createdAt),
      updatedAtMs: timestampToMs(d.updatedAt),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, csvPath);
  }
}

export interface RecordQuizAttemptParams {
  savedCsvId?: string | null;
  quizTitle?: string;
  fileName: string;
  csvContent?: string | null;
  itemCount?: number;
  totalQuestions: number;
  correctCount: number;
  incorrectCount: number;
  unansweredCount: number;
  percentage: number;
  elapsedMs: number;
  avgMs: number;
}

export async function recordQuizAttempt(
  params: RecordQuizAttemptParams
): Promise<{ attemptId: string; savedCsvId: string }> {
  if (!params || typeof params !== 'object') {
    throw new Error('Invalid quiz attempt payload.');
  }
  const user = await requireVerifiedAuth();
  const uid = assertValidId(user.uid, 'User ID');

  const safeFileName = assertValidFileName(params.fileName);
  const hasExplicitTitle =
    params.quizTitle !== undefined && params.quizTitle !== null && params.quizTitle !== '';
  const safeQuizTitle = hasExplicitTitle
    ? assertValidTitle(params.quizTitle, 'Quiz title')
    : deriveTitleFromFilename(safeFileName);

  const totalQuestions = assertIntInRange(
    params.totalQuestions,
    1,
    LIMITS.MAX_ITEMS,
    'Total questions'
  );
  const correctCount = assertIntInRange(
    params.correctCount,
    0,
    totalQuestions,
    'Correct count'
  );
  const incorrectCount = assertIntInRange(
    params.incorrectCount,
    0,
    totalQuestions,
    'Incorrect count'
  );
  const unansweredCount = assertIntInRange(
    params.unansweredCount,
    0,
    totalQuestions,
    'Unanswered count'
  );
  if (correctCount + incorrectCount + unansweredCount !== totalQuestions) {
    throw new Error('Quiz attempt question counts do not match total questions.');
  }
  const percentage = Math.round(assertFiniteRange(params.percentage, 0, 100, 'Score percentage'));
  const elapsedMs = Math.round(assertFiniteRange(params.elapsedMs, 0, 86400000, 'Elapsed time'));
  const avgMs = Math.round(assertFiniteRange(params.avgMs, 0, 86400000, 'Average time'));

  let targetCsvId = '';
  if (params.savedCsvId !== undefined && params.savedCsvId !== null && params.savedCsvId !== '') {
    targetCsvId = assertValidId(params.savedCsvId, 'Saved CSV ID');
    const existingCsv = await getSavedCsv(targetCsvId);
    if (!existingCsv) {
      targetCsvId = '';
    }
  }

  if (!targetCsvId) {
    if (
      typeof params.csvContent !== 'string' ||
      params.csvContent.trim().length < LIMITS.CSV_CONTENT_MIN
    ) {
      throw new Error('Cannot record quiz attempt without valid CSV content.');
    }
    const saved = await saveCsvFile({
      title: safeQuizTitle,
      fileName: safeFileName,
      csvType: 'quiz',
      itemCount:
        typeof params.itemCount === 'number' ? params.itemCount : totalQuestions,
      csvContent: params.csvContent,
    });
    targetCsvId = saved.id;
  }

  const attemptId = generateAttemptId();
  const attemptPath = `users/${uid}/quizAttempts/${attemptId}`;
  const userPath = `users/${uid}`;
  const csvPath = `users/${uid}/savedCsvs/${targetCsvId}`;
  const attemptRef = doc(db, 'users', uid, 'quizAttempts', attemptId);
  const csvRef = doc(db, 'users', uid, 'savedCsvs', targetCsvId);
  const userRef = doc(db, 'users', uid);

  let userSnap;
  try {
    userSnap = await getDocPreferServer(userRef);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, userPath);
  }

  if (!userSnap.exists()) {
    await ensureUserProfile(user);
    try {
      userSnap = await getDocPreferServer(userRef);
    } catch (error) {
      handleFirestoreError(error, OperationType.GET, userPath);
    }
  }

  let csvSnap;
  try {
    csvSnap = await getDocPreferServer(csvRef);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, csvPath);
  }

  const userData = (userSnap.exists() ? userSnap.data() : {}) as Partial<UserProfileRecord>;
  const csvData = (csvSnap.exists() ? csvSnap.data() : {}) as Partial<SavedCsvRecord>;

  const prevTotal = Math.max(0, Math.round(finiteOrZero(userData.totalQuizzes)));
  const prevAvg = Math.min(100, Math.max(0, finiteOrZero(userData.averageScore)));
  const prevBest = Math.min(100, Math.max(0, finiteOrZero(userData.bestScore)));
  const newTotal = prevTotal + 1;
  const newAvg = Math.round(((prevAvg * prevTotal + percentage) / newTotal) * 10) / 10;
  const newBest = Math.max(prevBest, percentage);

  const prevCsvAttempts = Math.max(0, Math.round(finiteOrZero(csvData.attemptCount)));
  const prevCsvBest = Math.min(100, Math.max(0, finiteOrZero(csvData.bestPercentage)));

  try {
    const batch = writeBatch(db);
    batch.set(attemptRef, {
      ownerId: uid,
      savedCsvId: targetCsvId,
      quizTitle: safeQuizTitle,
      fileName: safeFileName,
      totalQuestions,
      correctCount,
      incorrectCount,
      unansweredCount,
      percentage,
      elapsedMs,
      avgMs,
      createdAt: serverTimestamp(),
    });
    batch.update(csvRef, {
      attemptCount: prevCsvAttempts + 1,
      bestPercentage: Math.max(prevCsvBest, percentage),
      lastScorePercentage: percentage,
      updatedAt: serverTimestamp(),
    });
    batch.update(userRef, {
      totalQuizzes: newTotal,
      averageScore: newAvg,
      bestScore: newBest,
      updatedAt: serverTimestamp(),
    });
    await batch.commit();

    return { attemptId, savedCsvId: targetCsvId };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, attemptPath);
  }
}

export async function deleteQuizAttempt(attemptId: string): Promise<void> {
  const user = await requireVerifiedAuth();
  const uid = assertValidId(user.uid, 'User ID');
  const safeAttemptId = assertValidId(attemptId, 'Attempt ID');
  const attemptPath = `users/${uid}/quizAttempts/${safeAttemptId}`;
  const attemptsPath = `users/${uid}/quizAttempts`;
  const userPath = `users/${uid}`;
  const attemptRef = doc(db, 'users', uid, 'quizAttempts', safeAttemptId);
  const userRef = doc(db, 'users', uid);

  let attemptSnap;
  try {
    attemptSnap = await getDoc(attemptRef);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, attemptPath);
  }

  if (!attemptSnap.exists()) {
    return;
  }

  let userSnap;
  try {
    userSnap = await getDoc(userRef);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, userPath);
  }

  let attemptsSnap;
  try {
    attemptsSnap = await getDocs(
      query(collection(db, 'users', uid, 'quizAttempts'), where('ownerId', '==', uid))
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, attemptsPath);
  }

  const remaining: number[] = [];
  attemptsSnap.forEach((docSnap) => {
    if (docSnap.id !== attemptId) {
      remaining.push(Math.min(100, Math.max(0, finiteOrZero(docSnap.data()?.percentage))));
    }
  });

  const newTotal = remaining.length;
  const newAvg =
    newTotal > 0
      ? Math.round((remaining.reduce((sum, v) => sum + v, 0) / newTotal) * 10) / 10
      : 0;
  const newBest = newTotal > 0 ? Math.max(...remaining) : 0;

  try {
    const batch = writeBatch(db);
    batch.delete(attemptRef);
    if (userSnap.exists()) {
      batch.update(userRef, {
        totalQuizzes: newTotal,
        averageScore: newAvg,
        bestScore: newBest,
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, attemptPath);
  }
}

// --- Owner & Admin Console Queries / Moderation ---

export async function checkAdminAccess(): Promise<AdminAccessResult> {
  await auth.authStateReady();
  const user = auth.currentUser;
  if (!user) {
    return {
      signedIn: false,
      emailVerified: false,
      isOwner: false,
      ownersConfigured: false,
      ownerEmails: [],
      isDelegatedAdmin: false,
      isAuthorized: false,
      canManageCourses: false,
      email: '',
      uid: '',
      displayName: '',
    };
  }

  const email = (user.email || '').trim().toLowerCase();
  const emailVerified = Boolean(user.emailVerified);
  let ownerFlag = false;
  let ownersConfigured = false;
  let ownerEmails: string[] = [];

  if (emailVerified) {
    let shouldCheckFirestoreOwner = staticHostingNoAuthApi;

    if (!staticHostingNoAuthApi) {
      try {
        const idToken = await user.getIdToken();
        const res = await fetch('/api/auth/admin-check', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${idToken}`,
          },
        });
        const contentType = (res.headers.get('content-type') || '').toLowerCase();
        const isJson = contentType.includes('application/json');
        if (res.status === 404 || res.status === 405 || res.status === 501 || !isJson) {
          staticHostingNoAuthApi = true;
          shouldCheckFirestoreOwner = true;
        } else if (res.ok) {
          const data = (await res.json()) as {
            isOwner?: unknown;
            ownersConfigured?: unknown;
            ownerEmails?: unknown;
          };
          ownerFlag = Boolean(data?.isOwner);
          ownersConfigured = Boolean(data?.ownersConfigured);
          if (ownerFlag && Array.isArray(data?.ownerEmails)) {
            ownerEmails = data.ownerEmails
              .filter((entry): entry is string => typeof entry === 'string' && entry.includes('@'))
              .map((entry) => entry.trim().toLowerCase());
          }
          if (!ownerFlag && !ownersConfigured) {
            shouldCheckFirestoreOwner = true;
          }
        } else {
          shouldCheckFirestoreOwner = true;
        }
      } catch {
        shouldCheckFirestoreOwner = true;
      }
    }

    if (shouldCheckFirestoreOwner) {
      // Authoritative server-side fallback enforced by Firestore Security Rules:
      // only verified bootstrap owners (isBootstrapOwner()) can list /admins.
      try {
        await getDocs(query(collection(db, 'admins'), limit(1)));
        ownerFlag = true;
        ownersConfigured = true;
        ownerEmails = email ? [email] : [];
      } catch {
        ownerFlag = false;
        ownersConfigured = true;
        ownerEmails = [];
      }
    }
  }

  let delegatedFlag = false;
  if (!ownerFlag && emailVerified) {
    try {
      const adminSnap = await getDoc(doc(db, 'admins', user.uid));
      delegatedFlag = adminSnap.exists();
    } catch {
      delegatedFlag = false;
    }
  }

  return {
    signedIn: true,
    emailVerified,
    isOwner: ownerFlag,
    ownersConfigured,
    ownerEmails,
    isDelegatedAdmin: delegatedFlag,
    isAuthorized: ownerFlag,
    canManageCourses: Boolean(emailVerified && (ownerFlag || delegatedFlag)),
    email,
    uid: user.uid,
    displayName: clampString(
      user.displayName || (email ? email.split('@')[0] : 'Owner'),
      LIMITS.DISPLAY_NAME_MAX,
      'Owner'
    ),
  };
}

async function requireVerifiedOwnerAuth(): Promise<{ user: User; ownerEmails: string[] }> {
  const access = await checkAdminAccess();
  const user = auth.currentUser;
  if (!access.signedIn || !user) {
    throw new Error('You must sign in to view the Owner Console.');
  }
  if (!access.ownersConfigured) {
    throw new Error('Owner access is not configured yet. Add OWNER_EMAILS in Settings > Secrets.');
  }
  if (!access.emailVerified || !access.isOwner) {
    throw new Error('Owner privileges required for this operation.');
  }
  return { user, ownerEmails: access.ownerEmails };
}

export async function fetchAdminDirectory(): Promise<AdminDirectoryData> {
  const { ownerEmails } = await requireVerifiedOwnerAuth();
  const ownerEmailSet = new Set(ownerEmails.map((entry) => entry.toLowerCase()));

  let usersSnap;
  try {
    usersSnap = await getDocs(collection(db, 'users'));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'users');
  }

  let adminsSnap;
  try {
    adminsSnap = await getDocs(collection(db, 'admins'));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'admins');
  }

  const admins: AdminRecord[] = [];
  const adminUidSet = new Set<string>();
  adminsSnap.forEach((docSnap) => {
    const d = docSnap.data() as Omit<AdminRecord, 'createdAtMs'>;
    adminUidSet.add(docSnap.id);
    admins.push({
      ...d,
      uid: docSnap.id,
      createdAtMs: timestampToMs(d.createdAt),
    });
  });
  admins.sort((a, b) => b.createdAtMs - a.createdAtMs);

  const profileDocs: UserProfileRecord[] = [];
  usersSnap.forEach((docSnap) => {
    const d = docSnap.data() as UserProfileRecord;
    profileDocs.push({
      ...d,
      uid: docSnap.id,
    });
  });

  const emailResults = await Promise.all(
    profileDocs.map(async (prof) => {
      const privPath = `users/${prof.uid}/private/info`;
      try {
        const privSnap = await getDoc(doc(db, 'users', prof.uid, 'private', 'info'));
        if (privSnap.exists()) {
          const emailVal = privSnap.data()?.email;
          return typeof emailVal === 'string' ? emailVal : '';
        }
        return '';
      } catch (error) {
        handleFirestoreError(error, OperationType.GET, privPath);
      }
    })
  );

  const users: AdminUserSummary[] = profileDocs.map((profile, idx) => {
    const email = emailResults[idx] || '';
    const normalizedEmail = email.trim().toLowerCase();
    return {
      profile,
      email,
      createdAtMs: timestampToMs(profile.createdAt),
      updatedAtMs: timestampToMs(profile.updatedAt),
      isOwner: Boolean(normalizedEmail && ownerEmailSet.has(normalizedEmail)),
      isDelegatedAdmin: adminUidSet.has(profile.uid),
    };
  });

  users.sort((a, b) => b.updatedAtMs - a.updatedAtMs);

  let totalCsvs = 0;
  let totalAttempts = 0;
  let weightedScoreSum = 0;

  users.forEach((u) => {
    const csvCount = Math.max(0, Math.round(finiteOrZero(u.profile.savedCsvCount)));
    const qCount = Math.max(0, Math.round(finiteOrZero(u.profile.totalQuizzes)));
    const avg = Math.min(100, Math.max(0, finiteOrZero(u.profile.averageScore)));
    totalCsvs += csvCount;
    totalAttempts += qCount;
    weightedScoreSum += avg * qCount;
  });

  const globalAvgScore =
    totalAttempts > 0 ? Math.round((weightedScoreSum / totalAttempts) * 10) / 10 : 0;

  return {
    users,
    admins,
    ownerEmails,
    totalCsvs,
    totalAttempts,
    globalAvgScore,
  };
}

export async function fetchUserDetailAsAdmin(targetUid: string): Promise<AdminUserDetail> {
  await requireVerifiedOwnerAuth();
  const safeTargetUid = assertValidId(targetUid, 'User ID');

  const userPath = `users/${safeTargetUid}`;
  const privPath = `users/${safeTargetUid}/private/info`;
  const csvsPath = `users/${safeTargetUid}/savedCsvs`;
  const attemptsPath = `users/${safeTargetUid}/quizAttempts`;

  let userSnap;
  try {
    userSnap = await getDoc(doc(db, 'users', safeTargetUid));
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, userPath);
  }

  let email = '';
  try {
    const privSnap = await getDoc(doc(db, 'users', safeTargetUid, 'private', 'info'));
    if (privSnap.exists() && typeof privSnap.data()?.email === 'string') {
      email = privSnap.data().email as string;
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, privPath);
  }

  let csvsSnap;
  try {
    csvsSnap = await getDocs(collection(db, 'users', safeTargetUid, 'savedCsvs'));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, csvsPath);
  }

  let attemptsSnap;
  try {
    attemptsSnap = await getDocs(collection(db, 'users', safeTargetUid, 'quizAttempts'));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, attemptsPath);
  }

  const savedCsvs: SavedCsvRecord[] = [];
  csvsSnap.forEach((docSnap) => {
    const d = docSnap.data() as Omit<SavedCsvRecord, 'id' | 'createdAtMs' | 'updatedAtMs'>;
    savedCsvs.push({
      ...d,
      id: docSnap.id,
      createdAtMs: timestampToMs(d.createdAt),
      updatedAtMs: timestampToMs(d.updatedAt),
    });
  });
  savedCsvs.sort((a, b) => b.updatedAtMs - a.updatedAtMs);

  const quizAttempts: QuizAttemptRecord[] = [];
  attemptsSnap.forEach((docSnap) => {
    const d = docSnap.data() as Omit<QuizAttemptRecord, 'id' | 'createdAtMs'>;
    quizAttempts.push({
      ...d,
      id: docSnap.id,
      createdAtMs: timestampToMs(d.createdAt),
    });
  });
  quizAttempts.sort((a, b) => b.createdAtMs - a.createdAtMs);

  return {
    profile: userSnap.exists() ? (userSnap.data() as UserProfileRecord) : null,
    email,
    savedCsvs,
    quizAttempts,
  };
}

export async function deleteUserCsvAsAdmin(targetUid: string, csvId: string): Promise<void> {
  await requireVerifiedOwnerAuth();
  const safeTargetUid = assertValidId(targetUid, 'User ID');
  const safeCsvId = assertValidId(csvId, 'CSV ID');

  const csvPath = `users/${safeTargetUid}/savedCsvs/${safeCsvId}`;
  const userPath = `users/${safeTargetUid}`;
  const csvRef = doc(db, 'users', safeTargetUid, 'savedCsvs', safeCsvId);
  const userRef = doc(db, 'users', safeTargetUid);

  let csvSnap;
  try {
    csvSnap = await getDoc(csvRef);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, csvPath);
  }
  if (!csvSnap.exists()) return;

  let userSnap;
  try {
    userSnap = await getDoc(userRef);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, userPath);
  }

  const currentCsvCount = userSnap.exists()
    ? finiteOrZero((userSnap.data() as Partial<UserProfileRecord>).savedCsvCount)
    : 1;

  try {
    const batch = writeBatch(db);
    batch.delete(csvRef);
    if (userSnap.exists()) {
      batch.update(userRef, {
        savedCsvCount: Math.max(0, Math.round(currentCsvCount) - 1),
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, csvPath);
  }
}

export async function deleteUserAttemptAsAdmin(targetUid: string, attemptId: string): Promise<void> {
  await requireVerifiedOwnerAuth();
  const safeTargetUid = assertValidId(targetUid, 'User ID');
  const safeAttemptId = assertValidId(attemptId, 'Attempt ID');

  const attemptPath = `users/${safeTargetUid}/quizAttempts/${safeAttemptId}`;
  const attemptsPath = `users/${safeTargetUid}/quizAttempts`;
  const userPath = `users/${safeTargetUid}`;
  const attemptRef = doc(db, 'users', safeTargetUid, 'quizAttempts', safeAttemptId);
  const userRef = doc(db, 'users', safeTargetUid);

  let attemptSnap;
  try {
    attemptSnap = await getDoc(attemptRef);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, attemptPath);
  }
  if (!attemptSnap.exists()) return;

  let userSnap;
  try {
    userSnap = await getDoc(userRef);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, userPath);
  }

  let attemptsSnap;
  try {
    attemptsSnap = await getDocs(collection(db, 'users', safeTargetUid, 'quizAttempts'));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, attemptsPath);
  }

  const remaining: number[] = [];
  attemptsSnap.forEach((docSnap) => {
    if (docSnap.id !== safeAttemptId) {
      remaining.push(Math.min(100, Math.max(0, finiteOrZero(docSnap.data()?.percentage))));
    }
  });

  const newTotal = remaining.length;
  const newAvg =
    newTotal > 0
      ? Math.round((remaining.reduce((sum, v) => sum + v, 0) / newTotal) * 10) / 10
      : 0;
  const newBest = newTotal > 0 ? Math.max(...remaining) : 0;

  try {
    const batch = writeBatch(db);
    batch.delete(attemptRef);
    if (userSnap.exists()) {
      batch.update(userRef, {
        totalQuizzes: newTotal,
        averageScore: newAvg,
        bestScore: newBest,
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, attemptPath);
  }
}

export async function grantDelegatedAdmin(targetUid: string, targetEmail: string): Promise<void> {
  const { user: actor } = await requireVerifiedOwnerAuth();
  const safeTargetUid = assertValidId(targetUid, 'User ID');
  const safeEmail = assertValidEmail(targetEmail, 'Email address');
  const safeActorEmail = assertValidEmail(actor.email || '', 'Actor email address');

  const adminPath = `admins/${safeTargetUid}`;
  try {
    await setDoc(doc(db, 'admins', safeTargetUid), {
      uid: safeTargetUid,
      email: safeEmail,
      role: 'admin',
      addedByEmail: safeActorEmail,
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, adminPath);
  }
}

export async function revokeDelegatedAdmin(targetUid: string): Promise<void> {
  await requireVerifiedOwnerAuth();
  const safeTargetUid = assertValidId(targetUid, 'User ID');
  const adminPath = `admins/${safeTargetUid}`;
  try {
    await deleteDoc(doc(db, 'admins', safeTargetUid));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, adminPath);
  }
}

export interface DeleteUserResult {
  deletedCsvs: number;
  deletedAttempts: number;
  revokedAdmin: boolean;
}

export async function deleteUserAsAdmin(targetUid: string): Promise<DeleteUserResult> {
  const { user: actor, ownerEmails } = await requireVerifiedOwnerAuth();
  const safeTargetUid = assertValidId(targetUid, 'User ID');

  if (safeTargetUid === actor.uid) {
    throw new Error('You cannot delete your own owner account.');
  }

  const ownerEmailSet = new Set(ownerEmails.map((entry) => entry.trim().toLowerCase()));
  if (actor.email) {
    ownerEmailSet.add(actor.email.trim().toLowerCase());
  }

  const userRef = doc(db, 'users', safeTargetUid);
  const privRef = doc(db, 'users', safeTargetUid, 'private', 'info');
  const adminRef = doc(db, 'admins', safeTargetUid);

  const userPath = `users/${safeTargetUid}`;
  const privPath = `users/${safeTargetUid}/private/info`;
  const csvsPath = `users/${safeTargetUid}/savedCsvs`;
  const attemptsPath = `users/${safeTargetUid}/quizAttempts`;
  const adminPath = `admins/${safeTargetUid}`;

  let privSnap;
  try {
    privSnap = await getDoc(privRef);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, privPath);
  }

  if (privSnap.exists()) {
    const targetEmail =
      typeof privSnap.data()?.email === 'string'
        ? (privSnap.data().email as string).trim().toLowerCase()
        : '';
    if (targetEmail && ownerEmailSet.has(targetEmail)) {
      throw new Error('Primary owner accounts cannot be deleted.');
    }
  }

  let userSnap;
  try {
    userSnap = await getDoc(userRef);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, userPath);
  }

  let adminSnap;
  try {
    adminSnap = await getDoc(adminRef);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, adminPath);
  }

  let attemptsSnap;
  try {
    attemptsSnap = await getDocs(collection(db, 'users', safeTargetUid, 'quizAttempts'));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, attemptsPath);
  }

  let csvsSnap;
  try {
    csvsSnap = await getDocs(collection(db, 'users', safeTargetUid, 'savedCsvs'));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, csvsPath);
  }

  let courseProgressSnap;
  try {
    courseProgressSnap = await getDocs(collection(db, 'users', safeTargetUid, 'courseProgress'));
  } catch {
    courseProgressSnap = null;
  }

  // Delete all subcollections, private info, and delegated admin record BEFORE deleting /users/{uid}
  // so Master Gate (userDocExists(userId)) holds for every subcollection delete.
  const preParentRefs: DocumentReference[] = [];
  attemptsSnap.forEach((docSnap) => {
    preParentRefs.push(docSnap.ref);
  });
  csvsSnap.forEach((docSnap) => {
    preParentRefs.push(docSnap.ref);
  });
  if (courseProgressSnap) {
    courseProgressSnap.forEach((docSnap) => {
      preParentRefs.push(docSnap.ref);
    });
  }
  if (privSnap.exists()) {
    preParentRefs.push(privRef);
  }
  if (adminSnap.exists()) {
    preParentRefs.push(adminRef);
  }

  const BATCH_LIMIT = 400;
  for (let i = 0; i < preParentRefs.length; i += BATCH_LIMIT) {
    const chunk = preParentRefs.slice(i, i + BATCH_LIMIT);
    try {
      const batch = writeBatch(db);
      chunk.forEach((ref) => batch.delete(ref));
      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, userPath);
    }
  }

  if (userSnap.exists()) {
    try {
      await deleteDoc(userRef);
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, userPath);
    }
  }

  return {
    deletedCsvs: csvsSnap.size,
    deletedAttempts: attemptsSnap.size,
    revokedAdmin: adminSnap.exists(),
  };
}

// --- Shared CSV Library (/csvLibrary) ---
function createLibraryEntryId(baseName: string): string {
  const slug = baseName
    .replace(/\.csv$/i, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 36);
  const randBytes = new Uint8Array(6);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(randBytes);
  } else {
    for (let i = 0; i < randBytes.length; i += 1) {
      randBytes[i] = Math.floor(Math.random() * 256);
    }
  }
  const suffix = Array.from(randBytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
  return `${slug || 'library-csv'}-${suffix}`.slice(0, 64);
}

export async function listCsvLibrary(): Promise<CsvLibraryRecord[]> {
  const libPath = 'csvLibrary';
  let snap;
  try {
    snap = await getDocs(query(collection(db, 'csvLibrary'), where('isPublic', '==', true)));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, libPath);
  }

  const entries: CsvLibraryRecord[] = [];
  snap.forEach((docSnap) => {
    const d = docSnap.data() as Omit<CsvLibraryRecord, 'createdAtMs' | 'updatedAtMs'>;
    entries.push({
      ...d,
      id: docSnap.id,
      description: typeof d.description === 'string' ? d.description : '',
      isPublic: Boolean(d.isPublic),
      createdAtMs: timestampToMs(d.createdAt),
      updatedAtMs: timestampToMs(d.updatedAt),
    });
  });
  entries.sort((a, b) => b.createdAtMs - a.createdAtMs);
  return entries;
}

export async function getCsvLibraryEntry(fileId: string): Promise<CsvLibraryRecord | null> {
  const safeId = assertValidId(fileId, 'Library CSV ID');
  const docPath = `csvLibrary/${safeId}`;
  try {
    const snap = await getDoc(doc(db, 'csvLibrary', safeId));
    if (!snap.exists()) return null;
    const d = snap.data() as Omit<CsvLibraryRecord, 'createdAtMs' | 'updatedAtMs'>;
    return {
      ...d,
      id: snap.id,
      description: typeof d.description === 'string' ? d.description : '',
      isPublic: Boolean(d.isPublic),
      createdAtMs: timestampToMs(d.createdAt),
      updatedAtMs: timestampToMs(d.updatedAt),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, docPath);
  }
}

export async function uploadCsvLibraryEntry(input: {
  title: string;
  fileName: string;
  description?: string;
  csvType: 'quiz' | 'flashcards';
  itemCount: number;
  csvContent: string;
}): Promise<CsvLibraryRecord> {
  const { user: actor } = await requireVerifiedOwnerAuth();
  const safeFileName = assertValidFileName(input.fileName);
  const safeTitle = assertValidTitle(input.title || safeFileName.replace(/\.csv$/i, ''));
  const rawDesc = typeof input.description === 'string' ? input.description : '';
  const safeDescription = rawDesc
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .replace(/[\r\n\t]+/g, ' ')
    .trim()
    .slice(0, LIMITS.DESCRIPTION_MAX);

  if (input.csvType !== 'quiz' && input.csvType !== 'flashcards') {
    throw new Error('Invalid CSV format type.');
  }

  const safeItemCount = Math.round(finiteOrZero(input.itemCount));
  if (safeItemCount < 1 || safeItemCount > LIMITS.MAX_ITEMS) {
    throw new Error(`CSV item count must be between 1 and ${LIMITS.MAX_ITEMS}.`);
  }

  if (
    typeof input.csvContent !== 'string' ||
    input.csvContent.length < LIMITS.CSV_CONTENT_MIN ||
    input.csvContent.length > LIMITS.CSV_CONTENT_MAX ||
    UNSAFE_MULTILINE_CONTROL_RE.test(input.csvContent)
  ) {
    throw new Error('CSV content is invalid or exceeds the 250 KB limit.');
  }

  const byteSize = new TextEncoder().encode(input.csvContent).length;
  if (byteSize < 1 || byteSize > LIMITS.FILE_SIZE_MAX) {
    throw new Error('CSV file size must be between 1 byte and 250 KB.');
  }

  const fileId = assertValidId(createLibraryEntryId(safeTitle || safeFileName), 'Library CSV ID');
  const docPath = `csvLibrary/${fileId}`;
  const docRef = doc(db, 'csvLibrary', fileId);

  const payload = {
    id: fileId,
    title: safeTitle,
    fileName: safeFileName,
    description: safeDescription,
    csvType: input.csvType,
    itemCount: safeItemCount,
    fileSizeBytes: byteSize,
    csvContent: input.csvContent,
    isPublic: true,
    uploadedByUid: actor.uid,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(docRef, payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, docPath);
  }

  const nowMs = Date.now();
  return {
    id: fileId,
    title: safeTitle,
    fileName: safeFileName,
    description: safeDescription,
    csvType: input.csvType,
    itemCount: safeItemCount,
    fileSizeBytes: byteSize,
    csvContent: input.csvContent,
    isPublic: true,
    uploadedByUid: actor.uid,
    createdAt: null,
    updatedAt: null,
    createdAtMs: nowMs,
    updatedAtMs: nowMs,
  };
}

export async function deleteCsvLibraryEntry(fileId: string): Promise<void> {
  await requireVerifiedOwnerAuth();
  const safeId = assertValidId(fileId, 'Library CSV ID');
  const docPath = `csvLibrary/${safeId}`;
  try {
    await deleteDoc(doc(db, 'csvLibrary', safeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, docPath);
  }
}

export async function listHiddenBuiltInCsvIds(): Promise<string[]> {
  const hiddenPath = 'csvLibraryHidden';
  let snap;
  try {
    snap = await getDocs(query(collection(db, 'csvLibraryHidden'), where('isHidden', '==', true)));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, hiddenPath);
  }
  const ids: string[] = [];
  snap.forEach((docSnap) => {
    ids.push(docSnap.id);
  });
  return ids;
}

export async function hideBuiltInCsvLibraryEntry(fileId: string): Promise<void> {
  const { user: actor } = await requireVerifiedOwnerAuth();
  const safeId = assertValidId(fileId, 'Library CSV ID');
  const docPath = `csvLibraryHidden/${safeId}`;
  try {
    await setDoc(doc(db, 'csvLibraryHidden', safeId), {
      id: safeId,
      isHidden: true,
      hiddenByUid: actor.uid,
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, docPath);
  }
}

export async function restoreBuiltInCsvLibraryEntry(fileId: string): Promise<void> {
  await requireVerifiedOwnerAuth();
  const safeId = assertValidId(fileId, 'Library CSV ID');
  const docPath = `csvLibraryHidden/${safeId}`;
  try {
    await deleteDoc(doc(db, 'csvLibraryHidden', safeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, docPath);
  }
}

export function launchLibraryCsv(
  entry: { fileName: string; csvContent: string },
  mode: 'quiz' | 'flashcards',
  autoStart = false
): void {
  if (mode !== 'quiz' && mode !== 'flashcards') {
    throw new Error('Invalid launch mode.');
  }
  const safeFileName = assertValidFileName(entry?.fileName || 'study.csv');
  if (
    typeof entry?.csvContent !== 'string' ||
    entry.csvContent.length < LIMITS.CSV_CONTENT_MIN ||
    entry.csvContent.length > LIMITS.CSV_CONTENT_MAX ||
    UNSAFE_MULTILINE_CONTROL_RE.test(entry.csvContent)
  ) {
    throw new Error('Library CSV content is invalid or exceeds storage limits.');
  }
  const PENDING_CSV_KEY = 'quizzard_pending_csv';
  try {
    window.sessionStorage.setItem(
      PENDING_CSV_KEY,
      JSON.stringify({
        targetMode: mode,
        savedCsvId: null,
        fileName: safeFileName,
        csvText: entry.csvContent,
        autoStart: Boolean(autoStart),
      })
    );
  } catch {
    // Ignore storage restrictions
  }
  window.location.href = mode === 'flashcards' ? 'flashcards.html' : 'quiz.html';
}

// --- Dedicated Login Screen Modal ---
export interface LoginScreenOptions {
  subtitle?: string;
  context?: 'user' | 'admin';
  onSuccess?: () => void;
}

let loginModalEl: HTMLDivElement | null = null;
let loginReturnFocusEl: Element | null = null;
let pendingLoginCallback: (() => void) | null = null;
let customLoginSubtitle: string | null = null;
let customLoginContext: 'user' | 'admin' = 'user';
let loginInFlight = false;

function createSvgElement(
  tag: 'svg' | 'path' | 'circle' | 'rect',
  attrs: Record<string, string>
): SVGElement {
  const el = document.createElementNS('http://www.w3.org/2000/svg', tag);
  Object.entries(attrs).forEach(([k, v]) => el.setAttribute(k, v));
  return el;
}

function updateLoginModalTranslations(): void {
  if (!loginModalEl) return;

  const setTxt = (id: string, key: string, fallback: string) => {
    const el = loginModalEl?.querySelector(`#${id}`);
    if (el) el.textContent = tr(key, fallback);
  };

  setTxt('login-modal-kicker', 'login_kicker', 'QUIZZARD CLOUD ACCOUNT');
  setTxt('quizzard-login-title', 'login_title', 'Sign In to QUIZZARD');

  const descEl = loginModalEl.querySelector('#login-modal-desc');
  if (descEl) {
    descEl.textContent =
      customLoginSubtitle ||
      tr(
        'login_desc',
        'Access your saved CSV library, record every timed quiz score automatically, and retry past quizzes from any device.'
      );
  }

  setTxt('login-b1-title', 'acc_b1_title', 'Saved CSV Library');
  setTxt(
    'login-b1-desc',
    'acc_b1_desc',
    'Keep your uploaded Quiz and Flashcard CSVs accessible across sessions and devices.'
  );
  setTxt('login-b2-title', 'acc_b2_title', 'Detailed Score Tracking');
  setTxt(
    'login-b2-desc',
    'acc_b2_desc',
    'Every completed quiz records accuracy, timing, and question breakdowns automatically.'
  );
  setTxt('login-b3-title', 'acc_b3_title', 'One-Click Quiz Retry');
  setTxt(
    'login-b3-desc',
    'acc_b3_desc',
    'Relaunch any saved CSV or past attempt as a freshly shuffled timed quiz anytime.'
  );

  const googleBtnLabel = loginModalEl.querySelector('#login-modal-google-label');
  if (googleBtnLabel) {
    googleBtnLabel.textContent = loginInFlight
      ? tr('login_signing_in', 'Connecting to Google...')
      : tr('acc_google_btn', 'Continue with Google');
  }

  setTxt('login-modal-account-link', 'login_open_account', 'Open Account Page');
  setTxt('login-modal-privacy-link', 'nav_privacy', 'Privacy Policy');
  setTxt(
    'login-modal-note',
    'login_age_privacy_note',
    'By continuing, you confirm you are at least 16 years old (or have parent/guardian consent) and have read our'
  );

  const closeBtn = loginModalEl.querySelector('#login-modal-close');
  if (closeBtn) {
    closeBtn.setAttribute('aria-label', tr('login_close_aria', 'Close Sign In dialog'));
  }
}

function setLoginModalError(message: string): void {
  if (!loginModalEl) return;
  const errEl = loginModalEl.querySelector('#quizzard-login-error') as HTMLElement | null;
  if (!errEl) return;
  if (!message) {
    errEl.textContent = '';
    errEl.hidden = true;
    errEl.classList.add('is-hidden');
  } else {
    errEl.textContent = message;
    errEl.hidden = false;
    errEl.classList.remove('is-hidden');
  }
}

function setLoginLoading(loading: boolean): void {
  loginInFlight = loading;
  if (!loginModalEl) return;
  const googleBtn = loginModalEl.querySelector('#login-modal-google-btn') as HTMLButtonElement | null;
  const label = loginModalEl.querySelector('#login-modal-google-label');
  if (googleBtn) {
    googleBtn.disabled = loading;
    googleBtn.classList.toggle('is-loading', loading);
  }
  if (label) {
    label.textContent = loading
      ? tr('login_signing_in', 'Connecting to Google...')
      : tr('acc_google_btn', 'Continue with Google');
  }
}

function ensureLoginModal(): HTMLDivElement {
  if (loginModalEl && document.body.contains(loginModalEl)) {
    return loginModalEl;
  }

  const existing = document.getElementById('quizzard-login-modal') as HTMLDivElement | null;
  if (existing) {
    loginModalEl = existing;
    return existing;
  }

  const backdrop = document.createElement('div');
  backdrop.id = 'quizzard-login-modal';
  backdrop.className = 'modal-backdrop is-hidden';
  backdrop.setAttribute('role', 'dialog');
  backdrop.setAttribute('aria-modal', 'true');
  backdrop.setAttribute('aria-labelledby', 'quizzard-login-title');
  backdrop.hidden = true;

  const dialog = document.createElement('div');
  dialog.className = 'modal-dialog modal-dialog-sm login-dialog';

  // Header
  const header = document.createElement('div');
  header.className = 'modal-header login-modal-header';

  const brandWrap = document.createElement('div');
  brandWrap.className = 'login-brand-wrap';

  const logoCrop = document.createElement('span');
  logoCrop.className = 'nav-logo-crop login-logo-crop';

  const logoLight = document.createElement('img');
  logoLight.src = 'assets/aistudio/Quizzard_Logo_1x_transparent_8ab67196.png';
  logoLight.alt = 'QUIZZARD by D.L';
  logoLight.className = 'nav-logo-img logo-for-light';
  logoLight.width = 184;
  logoLight.height = 52;

  const logoDark = document.createElement('img');
  logoDark.src = 'assets/aistudio/Quizzard_Logo_1x_white_text_transparent__1__fd9d5ed5.png';
  logoDark.alt = 'QUIZZARD by D.L';
  logoDark.className = 'nav-logo-img logo-for-dark';
  logoDark.width = 184;
  logoDark.height = 52;

  logoCrop.appendChild(logoLight);
  logoCrop.appendChild(logoDark);
  brandWrap.appendChild(logoCrop);

  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.id = 'login-modal-close';
  closeBtn.className = 'modal-close-btn';
  const closeSvg = createSvgElement('svg', {
    width: '20',
    height: '20',
    viewBox: '0 0 24 24',
    fill: 'none',
    'aria-hidden': 'true',
  });
  closeSvg.appendChild(
    createSvgElement('path', {
      d: 'M6 6L18 18M18 6L6 18',
      stroke: 'currentColor',
      'stroke-width': '2',
      'stroke-linecap': 'round',
    })
  );
  closeBtn.appendChild(closeSvg);

  header.appendChild(brandWrap);
  header.appendChild(closeBtn);

  // Body
  const body = document.createElement('div');
  body.className = 'modal-body login-modal-body';

  const kicker = document.createElement('span');
  kicker.id = 'login-modal-kicker';
  kicker.className = 'mode-index login-kicker';

  const title = document.createElement('h2');
  title.id = 'quizzard-login-title';
  title.className = 'login-title';

  const desc = document.createElement('p');
  desc.id = 'login-modal-desc';
  desc.className = 'login-subtitle';

  const perksList = document.createElement('ul');
  perksList.className = 'login-perks-list';

  const perkDefs = [
    { idTitle: 'login-b1-title', idDesc: 'login-b1-desc' },
    { idTitle: 'login-b2-title', idDesc: 'login-b2-desc' },
    { idTitle: 'login-b3-title', idDesc: 'login-b3-desc' },
  ];

  perkDefs.forEach((def) => {
    const li = document.createElement('li');
    li.className = 'login-perk-item';

    const checkIcon = createSvgElement('svg', {
      width: '16',
      height: '16',
      viewBox: '0 0 24 24',
      fill: 'none',
      'aria-hidden': 'true',
      class: 'login-perk-icon',
    });
    checkIcon.appendChild(
      createSvgElement('path', {
        d: 'M5 12.5L9.5 17L19 7.5',
        stroke: 'currentColor',
        'stroke-width': '2.2',
        'stroke-linecap': 'round',
        'stroke-linejoin': 'round',
      })
    );

    const copy = document.createElement('div');
    copy.className = 'login-perk-copy';
    const strong = document.createElement('strong');
    strong.id = def.idTitle;
    const span = document.createElement('span');
    span.id = def.idDesc;
    copy.appendChild(strong);
    copy.appendChild(span);

    li.appendChild(checkIcon);
    li.appendChild(copy);
    perksList.appendChild(li);
  });

  const errorBanner = document.createElement('div');
  errorBanner.id = 'quizzard-login-error';
  errorBanner.className = 'account-banner is-hidden';
  errorBanner.setAttribute('role', 'alert');
  errorBanner.hidden = true;

  const actions = document.createElement('div');
  actions.className = 'login-actions';

  const googleBtn = document.createElement('button');
  googleBtn.type = 'button';
  googleBtn.id = 'login-modal-google-btn';
  googleBtn.className = 'btn btn-primary btn-lg login-google-btn';

  const gSvg = createSvgElement('svg', {
    width: '18',
    height: '18',
    viewBox: '0 0 24 24',
    'aria-hidden': 'true',
  });
  gSvg.appendChild(
    createSvgElement('path', {
      fill: 'currentColor',
      d: 'M21.8 10.2H12v3.9h5.6c-.3 1.5-1.4 3.4-5.6 3.4-3.4 0-6.1-2.8-6.1-6.2S8.6 5.1 12 5.1c1.9 0 3.2.8 3.9 1.5l2.7-2.6C16.9 2.4 14.7 1.5 12 1.5 6.2 1.5 1.5 6.2 1.5 12S6.2 22.5 12 22.5c6.1 0 10.1-4.3 10.1-10.3 0-.7-.1-1.4-.3-2z',
    })
  );
  const gLabel = document.createElement('span');
  gLabel.id = 'login-modal-google-label';
  googleBtn.appendChild(gSvg);
  googleBtn.appendChild(gLabel);

  actions.appendChild(googleBtn);

  const footerRow = document.createElement('div');
  footerRow.className = 'login-footer-row';

  const legalWrap = document.createElement('p');
  legalWrap.className = 'login-privacy-note';

  const note = document.createElement('span');
  note.id = 'login-modal-note';

  const privLink = document.createElement('a');
  privLink.id = 'login-modal-privacy-link';
  privLink.href = 'privacy.html';
  privLink.className = 'inline-link';
  privLink.addEventListener('click', (event) => {
    event.preventDefault();
    closeLoginScreen();
    navigateSafelyTo('privacy.html');
  });

  legalWrap.appendChild(note);
  legalWrap.appendChild(document.createTextNode(' '));
  legalWrap.appendChild(privLink);
  legalWrap.appendChild(document.createTextNode('.'));

  const accLink = document.createElement('a');
  accLink.id = 'login-modal-account-link';
  accLink.href = 'account.html';
  accLink.className = 'inline-link';
  accLink.addEventListener('click', (event) => {
    event.preventDefault();
    closeLoginScreen();
    navigateSafelyTo('account.html');
  });

  footerRow.appendChild(legalWrap);
  footerRow.appendChild(accLink);

  body.appendChild(kicker);
  body.appendChild(title);
  body.appendChild(desc);
  body.appendChild(perksList);
  body.appendChild(errorBanner);
  body.appendChild(actions);
  body.appendChild(footerRow);

  dialog.appendChild(header);
  dialog.appendChild(body);
  backdrop.appendChild(dialog);
  document.body.appendChild(backdrop);

  // Events
  closeBtn.addEventListener('click', () => closeLoginScreen());
  backdrop.addEventListener('click', (event) => {
    if (event.target === backdrop) {
      closeLoginScreen();
    }
  });

  googleBtn.addEventListener('click', () => {
    if (loginInFlight) return;
    setLoginModalError('');
    setLoginLoading(true);
    void signInWithGoogle(customLoginContext)
      .then(() => {
        const cb = pendingLoginCallback;
        pendingLoginCallback = null;
        setLoginLoading(false);
        closeLoginScreen(true);
        if (typeof cb === 'function') {
          cb();
        }
      })
      .catch((err) => {
        setLoginLoading(false);
        const msg = err instanceof Error ? err.message : 'Sign-in failed.';
        if (!msg.includes('popup-closed-by-user') && !msg.includes('cancelled-popup-request')) {
          setLoginModalError(
            msg.includes('popup-blocked')
              ? tr('login_popup_blocked', 'Pop-up was blocked by your browser. Please allow pop-ups and try again.')
              : msg
          );
          state.lastError = msg;
          notifyListeners();
        }
      });
  });

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && isLoginScreenOpen()) {
      event.preventDefault();
      closeLoginScreen();
    }
  });

  loginModalEl = backdrop;
  updateLoginModalTranslations();
  return backdrop;
}

export function isLoginScreenOpen(): boolean {
  return Boolean(loginModalEl && !loginModalEl.classList.contains('is-hidden'));
}

export function openLoginScreen(options?: LoginScreenOptions): void {
  const modal = ensureLoginModal();
  loginReturnFocusEl = document.activeElement;
  pendingLoginCallback = typeof options?.onSuccess === 'function' ? options.onSuccess : null;
  customLoginSubtitle = typeof options?.subtitle === 'string' && options.subtitle ? options.subtitle : null;
  customLoginContext = options?.context === 'admin' ? 'admin' : 'user';
  setLoginModalError('');
  setLoginLoading(false);
  updateLoginModalTranslations();

  modal.hidden = false;
  modal.classList.remove('is-hidden');

  const googleBtn = modal.querySelector('#login-modal-google-btn') as HTMLButtonElement | null;
  if (googleBtn) {
    window.setTimeout(() => googleBtn.focus(), 20);
  }
}

export function closeLoginScreen(skipCallbackReset = false): void {
  if (!loginModalEl || loginModalEl.classList.contains('is-hidden')) {
    return;
  }
  loginModalEl.classList.add('is-hidden');
  loginModalEl.hidden = true;
  customLoginSubtitle = null;
  customLoginContext = 'user';
  setLoginModalError('');
  setLoginLoading(false);
  if (!skipCallbackReset) {
    pendingLoginCallback = null;
  }
  if (loginReturnFocusEl && typeof (loginReturnFocusEl as HTMLElement).focus === 'function') {
    (loginReturnFocusEl as HTMLElement).focus();
  }
  loginReturnFocusEl = null;
}

// --- Global Navbar Auth Chip Integration ---
function tr(key: string, fallback: string): string {
  const w = window as unknown as { QuizApp?: { I18n?: { t: (k: string) => string } } };
  if (w.QuizApp?.I18n) {
    const val = w.QuizApp.I18n.t(key);
    if (val && val !== key) return val;
  }
  return fallback;
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/);
  if (parts.length >= 2) {
    return (parts[0][0] + parts[1][0]).toUpperCase();
  }
  return (name.trim().slice(0, 2) || 'U').toUpperCase();
}

function navigateSafelyTo(href: string): void {
  const w = window as unknown as {
    QuizApp?: {
      state?: { isQuizActive?: boolean; currentScreen?: string };
      Modal?: {
        openConfirm: (opts: {
          title: string;
          message: string;
          confirmLabel: string;
          cancelLabel: string;
          onConfirm: () => void;
        }) => void;
      };
      Timer?: { reset: () => void };
    };
  };
  const qApp = w.QuizApp;
  if (qApp?.state?.isQuizActive && qApp.state.currentScreen === 'quiz' && qApp.Modal) {
    qApp.Modal.openConfirm({
      title: tr('confirm_leave_quiz_title', 'Leave Current Quiz?'),
      message: tr(
        'confirm_leave_quiz_page',
        'A quiz is currently in progress. Leaving this page will discard your answers and stop the timer.'
      ),
      confirmLabel: tr('confirm_leave_btn', 'Leave Quiz'),
      cancelLabel: tr('confirm_continue_btn', 'Continue Quiz'),
      onConfirm: () => {
        qApp.Timer?.reset();
        if (qApp.state) qApp.state.isQuizActive = false;
        window.location.href = href;
      },
    });
    return;
  }
  window.location.href = href;
}

function syncGlobalNavbarAuth(snap: CloudSnapshot): void {
  const btn = document.getElementById('nav-auth-btn');
  if (!btn) return;

  btn.textContent = '';

  if (snap.isSignedIn && snap.user) {
    btn.classList.add('is-signed-in');
    btn.setAttribute('aria-label', tr('nav_account', 'My Account'));

    if (snap.user.photoUrl) {
      const img = document.createElement('img');
      img.src = snap.user.photoUrl;
      img.alt = '';
      img.className = 'nav-auth-avatar';
      img.referrerPolicy = 'no-referrer';
      img.addEventListener('error', () => {
        img.remove();
      });
      btn.appendChild(img);
    } else {
      const initials = document.createElement('span');
      initials.className = 'nav-auth-initials';
      initials.textContent = getInitials(snap.user.displayName);
      btn.appendChild(initials);
    }

    const firstName = snap.user.displayName.split(/\s+/)[0] || tr('nav_account', 'Account');
    const label = document.createElement('span');
    label.className = 'nav-auth-name';
    label.textContent = firstName;
    btn.appendChild(label);
  } else {
    btn.classList.remove('is-signed-in');
    btn.setAttribute('aria-label', tr('nav_sign_in', 'Sign In'));

    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('width', '15');
    svg.setAttribute('height', '15');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('aria-hidden', 'true');

    const circle = document.createElementNS(ns, 'circle');
    circle.setAttribute('cx', '12');
    circle.setAttribute('cy', '8');
    circle.setAttribute('r', '4');
    circle.setAttribute('stroke', 'currentColor');
    circle.setAttribute('stroke-width', '2');

    const path = document.createElementNS(ns, 'path');
    path.setAttribute('d', 'M4 20C4 16.6863 7.58172 14 12 14C16.4183 14 20 16.6863 20 20');
    path.setAttribute('stroke', 'currentColor');
    path.setAttribute('stroke-width', '2');
    path.setAttribute('stroke-linecap', 'round');

    svg.appendChild(circle);
    svg.appendChild(path);
    btn.appendChild(svg);

    const label = document.createElement('span');
    label.textContent = tr('nav_sign_in', 'Sign In');
    btn.appendChild(label);
  }
}

function wireNavbarAuthButton(): void {
  const btn = document.getElementById('nav-auth-btn');
  if (!btn || btn.dataset.authWired === 'true') return;
  btn.dataset.authWired = 'true';

  btn.addEventListener('click', () => {
    if (state.isSignedIn) {
      navigateSafelyTo('account.html');
    } else {
      openLoginScreen();
    }
  });

  syncGlobalNavbarAuth(getSnapshot());
}

export function getSnapshot(): CloudSnapshot {
  return {
    authReady: state.authReady,
    isSignedIn: state.isSignedIn,
    user: state.user ? { ...state.user } : null,
    profile: state.profile ? { ...state.profile } : null,
    savedCsvs: state.savedCsvs.slice(),
    quizAttempts: state.quizAttempts.slice(),
    lastError: state.lastError,
  };
}

export function subscribe(fn: CloudListener): () => void {
  listeners.add(fn);
  fn(getSnapshot());
  return () => {
    listeners.delete(fn);
  };
}

export function launchSavedCsv(
  csv: Pick<SavedCsvRecord, 'id' | 'fileName' | 'csvContent'>,
  mode: 'quiz' | 'flashcards',
  autoStart = true
): void {
  if (mode !== 'quiz' && mode !== 'flashcards') {
    throw new Error('Invalid launch mode.');
  }
  const safeId = assertValidId(csv?.id, 'CSV ID');
  const safeFileName = assertValidFileName(csv?.fileName || 'study.csv');
  if (
    typeof csv?.csvContent !== 'string' ||
    csv.csvContent.length < LIMITS.CSV_CONTENT_MIN ||
    csv.csvContent.length > LIMITS.CSV_CONTENT_MAX ||
    UNSAFE_MULTILINE_CONTROL_RE.test(csv.csvContent)
  ) {
    throw new Error('Saved CSV content is invalid or exceeds storage limits.');
  }
  const PENDING_CSV_KEY = 'quizzard_pending_csv';
  try {
    window.sessionStorage.setItem(
      PENDING_CSV_KEY,
      JSON.stringify({
        targetMode: mode,
        savedCsvId: safeId,
        fileName: safeFileName,
        csvText: csv.csvContent,
        autoStart: Boolean(autoStart),
      })
    );
  } catch {
    // Ignore storage restrictions
  }
  window.location.href = mode === 'flashcards' ? 'flashcards.html' : 'quiz.html';
}

// Expose API on window.QuizApp.Cloud for classic JS modules
const globalWin = window as unknown as {
  QuizApp?: Record<string, unknown>;
};
globalWin.QuizApp = globalWin.QuizApp || {};
globalWin.QuizApp.Cloud = {
  getSnapshot,
  subscribe,
  signInWithGoogle,
  openLoginScreen,
  closeLoginScreen,
  isLoginScreenOpen,
  signOut,
  deleteMyAccount,
  saveCsvFile,
  renameSavedCsv,
  deleteSavedCsv,
  getSavedCsv,
  recordQuizAttempt,
  deleteQuizAttempt,
  launchSavedCsv,
  listCsvLibrary,
  getCsvLibraryEntry,
  listHiddenBuiltInCsvIds,
  launchLibraryCsv,
};

try {
  window.dispatchEvent(new CustomEvent('quizzard:cloud-ready'));
} catch {
  // Ignore CustomEvent issues on legacy browsers
}

function bindGlobalUiHooks(): void {
  wireNavbarAuthButton();
  const qI18n = (globalWin.QuizApp as { I18n?: { onChange?: (cb: () => void) => void } })?.I18n;
  qI18n?.onChange?.(() => {
    syncGlobalNavbarAuth(getSnapshot());
    updateLoginModalTranslations();
  });
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', bindGlobalUiHooks);
} else {
  bindGlobalUiHooks();
}
