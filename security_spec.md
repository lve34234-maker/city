# Security Specification & Payload-First Verification

## 1. Data Invariants
1. A `/users/{userId}` document must have `uid == request.auth.uid == userId`, verified Google auth (`email_verified == true`), bounded `nickname` (`1..32`), valid audio/visual settings including bounded `soundChannels` (`0..1`), and server timestamps (`request.time`).
2. A `/users/{userId}/destroyedCities/{cityId}` document must belong to an existing `/users/{userId}` parent (`exists()` + `uid` check), enforce `ownerId == request.auth.uid`, `cityId == {cityId}`, bounded stats (`destructionPercent` `0..100`, `destroyedBuildings/totalBuildings` `0..100000`, `shotsFired` `0..10000000`), and immutable `createdAt`, `cityId`, `ownerId`.
3. A `/publicDestructions/{recordId}` document contains zero PII (only public `playerName` `1..32`, never email/phone), must enforce `ownerId == request.auth.uid`, `recordId == {recordId}`, existing user profile, bounded stats, immutable `recordId`/`ownerId`/`cityId`/`createdAt`, and server timestamps. Only the owner may create, update, or delete their own public record; list reads enforce bounded queries (`request.query.limit <= 50` and `updatedAt >= timestamp.date(2020, 1, 1)`).

## 2. Adversarial "Dirty Dozen" Payloads (Expected: PERMISSION_DENIED)
1. Unauthenticated write to `/users/uid1`: `request.auth == null`.
2. Unverified email write (`email_verified: false`) to `/users/uid1` or `/publicDestructions/rec1`.
3. Cross-user profile read/write: authenticated as `uid2` reading/writing `/users/uid1`.
4. Shadow field injection on `UserProfile` (`{ ..., isAdmin: true }`).
5. Oversized `soundChannels` injection (`{ explosion: 99, extra: 1 }`).
6. Invalid `soundChannels` missing required keys or containing non-numbers.
7. Cross-user destroyed city write (`ownerId: 'uid1'` while `auth.uid == 'uid2'`).
8. Spoofed `publicDestructions` `ownerId` or modifying another player's `publicDestructions` record.
9. Overwriting immutable `createdAt`, `ownerId`, `cityId`, or `recordId` on update.
10. Client-forged timestamps (`updatedAt != request.time`).
11. Out-of-range metrics (`destructionPercent: 250` or `shotsFired: -5`).
12. Oversized ID / PII injection (`recordId` > 128 chars or containing invalid chars; ghost `email` field in `publicDestructions`).
