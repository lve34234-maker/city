# Security Specification & Hardened Rules Verification

## 1. Data Invariants
1. A `UserProfile` at `/users/{userId}` can only be read, created, updated, or deleted by the verified authenticated owner (`request.auth.uid == userId`, `request.auth.token.email_verified == true`), and `incoming().uid == request.auth.uid`.
2. A `DestroyedCityRecord` at `/users/{userId}/destroyedCities/{cityId}` cannot exist without a valid parent `UserProfile` document at `/users/{userId}` belonging to `request.auth.uid` (Master Gate).
3. `createdAt`, `uid`, `ownerId`, and `cityId` are immutable after document creation.
4. All timestamps (`createdAt`, `updatedAt`) must equal `request.time` via serverTimestamp.
5. `list` queries on `/users/{userId}/destroyedCities` explicitly check `resource.data.ownerId == request.auth.uid` alongside parent path verification.

## 2. Dirty Dozen Attack Payloads (Expected: PERMISSION_DENIED)
1. Unauthenticated read/write to `/users/{uid}`.
2. Reading or writing another user's `/users/{otherUid}` profile.
3. Unverified email user attempting create/update on `/users/{uid}`.
4. Shadow create adding extra ghost field `{ isAdmin: true }` to `UserProfile`.
5. Shadow update adding `{ role: 'superadmin' }` to `UserProfile`.
6. Modifying immutable `uid` or `createdAt` during `UserProfile` update.
7. Client-forged `createdAt` / `updatedAt` timestamp not equal to `request.time`.
8. Oversized `nickname` (> 32 chars) or invalid `cityId` path (> 128 chars or special chars).
9. Creating `destroyedCities/{cityId}` without parent `/users/{userId}` existing.
10. Setting `ownerId` in `destroyedCities/{cityId}` to another user's UID.
11. Out-of-bounds numeric values (`destructionPercent > 100` or `< 0`).
12. Listing `/users` root collection or `/users/{otherUid}/destroyedCities`.
