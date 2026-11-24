# Security Specification & Payload-First TDD (`security_spec.md`)

## 1. Relationship Map & Master Source of Truth
- **Master Source of Truth**: `/users/{userId}`
  - Owned strictly by `request.auth.uid == userId` with verified email (`request.auth.token.email_verified == true`).
  - Contains no PII (PII such as `email` is isolated in `/users/{userId}/private/info` per Pillar 6).
- **Platform Owners & Delegated Admins**:
  - **Bootstrap Owners**: Verified platform owner accounts configured in `OWNER_EMAILS` and Firestore security rules (verified via `request.auth.token.email_verified == true && request.auth.token.email.lower() == ...`).
  - **Delegated Admins**: `/admins/{adminId}`, creatable and deletable exclusively by verified Bootstrap Owners.
- **Subcollections**:
  - `/users/{userId}/private/{infoDocId}` (`infoDocId == 'info'`): Private email/PII belonging to `/users/{userId}`. Readable by owner or verified platform admin.
  - `/users/{userId}/savedCsvs/{csvId}`: Persisted Quiz & Flashcard CSV files. Single-document ops enforce the Master Gate (`exists(/users/{userId})`). List ops enforce `resource.data.ownerId == request.auth.uid || isBootstrapOwner()` without `get()`/`exists()`.
  - `/users/{userId}/quizAttempts/{attemptId}`: Immutable completed quiz score records. Enforces `exists(/users/{userId})` AND `existsAfter(/users/{userId}/savedCsvs/{savedCsvId})`.

## 2. Data Invariants
1. **Default-Deny Catch-All**: All unspecified paths (including `/test/connection`) deny read/write.
2. **Email Verification Gate**: All writes and all admin/owner elevation checks require `request.auth != null && request.auth.token.email_verified == true` to prevent unverified email spoofing.
3. **Scoped Reads & Listing**:
   - `/users/{userId}` allows `get` only for `isOwner(userId) || isAdmin()`, and `list` only for verified Bootstrap Owners (`isBootstrapOwner()`).
   - `/users/{userId}/private/{infoDocId}` forbids `list` completely and restricts `get` to `isOwner(userId) || isAdmin()`.
   - `/users/{userId}/savedCsvs` and `/users/{userId}/quizAttempts` restrict `list` to `(isOwner(userId) && existing().ownerId == request.auth.uid) || isBootstrapOwner()`.
4. **Path Variable Hardening (`isValidId`)**: All `{userId}`, `{csvId}`, `{attemptId}`, `{adminId}` must match `^[a-zA-Z0-9_\-]+$` and `.size() <= 128`. `{infoDocId}` must strictly equal `'info'`.
5. **Exact Schema & No Ghost Fields**: Every `create` checks `keys().hasAll(...) && keys().hasOnly(...)` inside `isValid[Entity]()`. Every `update` calls `isValid[Entity]()` AND restricts mutable fields via `affectedKeys().hasOnly(...)`.
6. **Immutable Fields**: `uid`, `ownerId`, `createdAt`, and CSV file identity fields (`fileName`, `csvType`, `csvContent`) cannot be reassigned after creation.
7. **Temporal Integrity**: `createdAt == request.time` on create; `updatedAt == request.time` on update.
8. **Arithmetic & Domain Bounds**:
   - `itemCount` in `1..50`, `csvContent.size()` in `5..250000`, `fileSizeBytes` in `1..250000`.
   - `totalQuestions` in `1..50`, `correctCount + incorrectCount + unansweredCount == totalQuestions`, `percentage` in `0..100`.
   - `quizAttempts` and `admins` are immutable once created (`allow update: if false;`).

9. **Owner-Only User Deletion**: Deleting `/users/{userId}` and `/users/{userId}/private/info` is strictly limited to verified Bootstrap Owners (`isBootstrapOwner()`), blocks self-deletion (`userId != request.auth.uid`), blocks deleting any Bootstrap Owner account, and preserves Master Gate (`userDocExists(userId)`) so subcollections and private info must be deleted prior to `/users/{userId}`.
10. **Shared CSV Library (`/csvLibrary/{fileId}` & `/csvLibraryHidden/{fileId}`)**: Contains zero PII (stores uploader/owner UID only). Public `get`/`list` strictly require `existing().isPublic == true` (for `/csvLibrary`) or `existing().isHidden == true` (for `/csvLibraryHidden`), or `isBootstrapOwner()`. All create/update/delete operations are strictly limited to verified Bootstrap Owners (`isBootstrapOwner()`), with full schema/size validation (`csvContent` 5..250000, `itemCount` 1..50, `description` <= 300).

## 3. The "Dirty Dozen" Adversarial Payloads
Each of the following 21 payloads MUST result in `PERMISSION_DENIED`:
1. **Unauthenticated Profile Read**: Unauthenticated client requests `get(/users/alice)`.
2. **Cross-User PII Read**: Authenticated `bob` requests `get(/users/alice/private/info)`.
3. **Unverified Email Write**: Authenticated `alice` with `email_verified: false` creates `/users/alice`.
4. **Ghost Field Shadow Create**: Authenticated verified `alice` creates `/users/alice` with an extra field `{ ..., role: "admin" }`.
5. **Cross-Owner Spoof on Saved CSV**: Authenticated verified `bob` attempts to create `/users/alice/savedCsvs/csv1` with `ownerId: "alice"`, or `/users/bob/savedCsvs/csv1` with `ownerId: "alice"`.
6. **ID Poisoning (Denial of Wallet)**: `alice` creates `/users/alice/savedCsvs/${"a".repeat(200)}` or an ID containing slashes/spaces `bad id!`.
7. **Timestamp Spoofing**: `alice` creates a `savedCsvs` doc with `createdAt: "2020-01-01T00:00:00Z"` (not `request.time`).
8. **CSV Payload Oversize / String Bomb**: `alice` uploads `csvContent` with `260000` bytes (> `250000` limit).
9. **Out-of-Bounds / Forged Score Math**: `alice` creates a `quizAttempt` with `totalQuestions: 10`, `correctCount: 9`, `incorrectCount: 5`, `unansweredCount: 0` (sum != totalQuestions) or `percentage: 150`.
10. **Orphaned Quiz Attempt**: `alice` creates a `quizAttempt` pointing to `savedCsvId: "nonexistent_csv_999"` without creating the parent `savedCsv` in the same batch.
11. **Attempt Tampering via Update**: `alice` attempts to `update` an existing `/users/alice/quizAttempts/att1` to raise `percentage` from `40` to `100`.
12. **Profile Immutable Field Hijack on Update**: `alice` updates `/users/alice` attempting to change `createdAt` or `uid` alongside `displayName`.
13. **Unverified Owner Email Spoof**: Authenticated user claiming `email: "owner@example.com"` with `email_verified: false` requests `list(/users)`.
14. **Non-Owner User Deletion Attempt**: Regular verified user or delegated admin attempts to `delete(/users/alice)`.
15. **Owner Self-Deletion Attempt**: Verified Bootstrap Owner attempts to `delete(/users/<own_uid>)`.
16. **Non-Owner Private Info Deletion Attempt**: Regular verified user attempts to `delete(/users/alice/private/info)`.
17. **Non-Owner CSV Library Upload Attempt**: Regular verified user attempts to `create(/csvLibrary/lib1)`.
18. **Non-Owner CSV Library Delete Attempt**: Regular verified user attempts to `delete(/csvLibrary/lib1)`.
19. **Unauthenticated CSV Library Delete Attempt**: Unauthenticated client attempts to `delete(/csvLibrary/lib1)`.
20. **Non-Owner Built-In CSV Hide Attempt**: Regular verified user attempts to `create(/csvLibraryHidden/linux-commands-quiz)`.
21. **Non-Owner Built-In CSV Restore Attempt**: Regular verified user attempts to `delete(/csvLibraryHidden/linux-commands-quiz)`.
