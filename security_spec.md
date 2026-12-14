# Security Specification — Nusantara Combat Firestore Rules

## 1. Data Invariants
1. All student records (`/students/{studentId}`) and match records (`/matches/{matchId}`) contain student names and classroom absen numbers; therefore read, list, create, update, and delete are strictly limited to verified teacher admins (`isAdmin()`).
2. Admin access requires `request.auth != null && request.auth.token.email_verified == true` and either the bootstrapped teacher email (`addinpurnomo18@guru.sd.belajar.id`) or an existing document at `/admins/{request.auth.uid}`.
3. Document IDs must pass `isValidId(id)` (`^[a-zA-Z0-9_-]+$`, max 128 chars).
4. Every string field enforces strict `.size()` bounds and `keys().hasAll(...) && keys().hasOnly(...)` on creation to block ghost/shadow fields.
5. `createdAt` and `ownerUid` are immutable after creation; `createdAt` and `updatedAt` must equal `request.time`.
6. `/settings/{settingId}` allows single-document `get` (no `list` scraping) for non-PII school edition metadata, while writes require `isAdmin()`.

## 2. Dirty Dozen Attack Payloads (Expected: PERMISSION_DENIED)
1. Unauthenticated read on `/students/s1`.
2. Unauthenticated write on `/matches/m1`.
3. Signed-in non-admin user attempting to list `/students`.
4. Signed-in user with `email_verified: false` attempting admin write on `/settings/school`.
5. Non-admin user attempting self-escalation by creating `/admins/{uid}`.
6. Admin creating `/students/s1` with a ghost field `{"isHack": true}`.
7. Admin creating `/students/s1` with `namaLengkap` exceeding 80 characters.
8. Admin creating `/students/bad$id!` with invalid path ID characters.
9. Admin creating `/matches/m1` with invalid mode `"team_deathmatch"`.
10. Admin updating `/students/s1` and trying to mutate immutable `createdAt`.
11. Admin updating `/matches/m1` with a spoofed `ownerUid` different from `request.auth.uid`.
12. Unauthenticated client attempting `list` query on `/settings`.
