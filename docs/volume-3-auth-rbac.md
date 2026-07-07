# Volume 3 — Authentication, Authorization & Session Management

Companion to `prisma/schema.prisma` (Volume 2) and `docs/api-route-map.md`.
This volume adds four session-management tables to the schema
(`RefreshToken`, `PasswordResetToken`, `ApplicationEditToken`, and
`User.tokensValidAfter`) and renames `ActivationTokenStatus` to the more
general `SingleUseTokenStatus` (reused by `PasswordResetToken`, which is
structurally identical). No other schema changes were made in this pass.

---

## 1. Session Management

### 1.1 Token inventory

| Token | Format | Lifetime | Storage | Single-use? |
|---|---|---|---|---|
| Access token | JWT, signed | 15 minutes | Client memory (not persisted) | No — stateless, valid until `exp` or `tokensValidAfter` check fails |
| Refresh token | Opaque random (256-bit) | 30 days, rotating; 90-day absolute cap | httpOnly cookie (client) + hash in `RefreshToken` (server) | Yes — rotates on every use |
| Password reset token | Opaque random | 1 hour | Emailed link + hash in `PasswordResetToken` | Yes |
| Activation token | Opaque random | 7 days | Emailed/SMS'd link + hash in `ActivationToken` | Yes |
| Application edit token | Opaque random | Until Step 2 email capture, or 48 hours, whichever first | Link (e.g. "resume your application" email) + hash in `ApplicationEditToken` | No — capability token, revoked (not consumed) on conversion |
| User invite token | Opaque random | 7 days | Emailed link + hash in `UserInviteToken` | Yes |

All tokens that go over the wire as links or cookies are **opaque random
values**; only the corresponding hash is ever persisted (SHA-256 is
sufficient — these aren't passwords needing bcrypt's deliberate slowness,
they're high-entropy random tokens where the only risk is a stolen
plaintext, not a guessing attack). The access token is the one exception:
it's a signed JWT because it needs to be verified statelessly, without a
DB round-trip, on every request.

### 1.2 Access token

- **Format:** JWT, signed with RS256 (asymmetric — lets any future service
  verify tokens with just the public key, without holding the signing
  secret; worth the minor setup cost over HS256 given this is explicitly
  meant to scale to a real platform, not a single script).
- **Lifetime:** 15 minutes. Short enough that the "stale permission" window
  discussed in 1.5 is small by construction, long enough that a client
  isn't refreshing on every other request.
- **Claims:**
  ```
  {
    sub: userId,
    schoolId: <active school>,       // set only after select-school
    role: <UserSchoolRole>,           // set only after select-school
    userSchoolId: <UserSchool.id>,    // set only after select-school — see 1.5
    iat, exp, jti
  }
  ```
  `schoolId`/`role`/`userSchoolId` are absent from the token until an
  active-school context is resolved (see 1.4). A token with no school
  context can only reach the small set of routes that don't need one
  (`/auth/me`, `/auth/select-school`, `/me/profile`, `/me/password`,
  `/auth/logout`).
- **Never persisted server-side** in the normal case — verification is
  signature + `exp` + the cheap `tokensValidAfter`/`UserSchool.updatedAt`
  check in 1.5, not a DB lookup of the token itself.

### 1.3 Refresh token: storage, rotation, revocation

**Storage: httpOnly, `Secure`, `SameSite=Lax` cookie — not the response
body.** Reasoning: the refresh token is the long-lived, high-value credential
in this system (30 days vs. 15 minutes); if it leaked via an XSS
vulnerability in the frontend, an attacker gets a month of access, not 15
minutes. An httpOnly cookie is unreadable by JavaScript, which closes off
that theft vector entirely (at the cost of the frontend needing a
same-site/CORS-aware fetch setup, which is a one-time integration cost).
The access token, by contrast, is returned in the response body and kept
in memory (a JS variable, never localStorage) by the frontend, attached as
`Authorization: Bearer` — its short lifetime bounds the exposure if it
*is* stolen via XSS, which is the accepted trade-off that lets the frontend
actually read and attach it. `Domain` attribute on the cookie needs to be
decided once the final frontend/API domain topology is fixed (single
shared API host vs. per-subdomain API) — flagged, not blocking this
design.

**Persistence: a `RefreshToken` table** (added to the schema this volume).
This is required, full stop — a JWT refresh token with no server-side
record can't be revoked before it expires; there would be no way to
implement logout, "log out all other devices," or reuse-detection. Every
refresh token is represented by a row: `tokenHash` (never the raw value),
`status` (`Active` / `Rotated` / `Revoked`), `familyId`, `expiresAt`,
`activeSchoolId` / `activeUserSchoolId` (carries the selected school
context across rotations — see 1.4), plus `createdByIp` /
`createdByUserAgent` for the session-list UI and forensics.

**Rotation:** every time a refresh token is used to mint a new access
token, it is also immediately replaced: the presented token is marked
`Rotated`, and a brand-new refresh token is issued sharing the same
`familyId`. This is the standard OWASP-recommended rotation pattern, and
it's what makes reuse detection possible:

- **Reuse detection:** if a token already marked `Rotated` is presented
  again (meaning either a client retried a stale token, or — the case this
  actually defends against — an attacker stole a refresh token from an
  earlier point in the chain and is using it after the legitimate client
  already rotated past it), the entire family (every `RefreshToken` row
  sharing that `familyId`) is immediately set to `Revoked`, and
  `User.tokensValidAfter` is bumped to now — killing every live access
  token from that session too, not just future refreshes. This is the
  concrete answer to "what happens on suspicious activity."
- **Sliding window with a hard cap:** each rotation resets the new token's
  `expiresAt` to 30 days out, but the *original* login timestamp (stored
  on the first token in the family, or derivable from the earliest
  non-expired row in the family) caps the whole family at 90 days absolute
  — an actively-used session doesn't live forever untouched; full
  re-authentication (password) is required at least quarterly.

**Revocation triggers and scope** — this is where "logout" and
"password change" genuinely differ, and conflating them would be wrong:

| Event | Scope | What happens |
|---|---|---|
| Logout (this session) | This `RefreshToken` family only | Mark `Revoked` (`reason=Logout`), clear the cookie. The current access token is left to expire naturally (≤15 min) — logout is a voluntary, non-compromise event, so there's no need to force-invalidate an already-issued token or touch `tokensValidAfter` (which would log out *other* sessions too, which "logout" shouldn't mean). |
| Self-service password change (`PATCH /me/password`) | Account-wide, except the calling session | Revoke every `RefreshToken` for the user *except* the one presenting this request (`reason=PasswordChange`). Bump `tokensValidAfter` to now — this invalidates every currently-live access token, **including the current session's own**, since `tokensValidAfter` can't distinguish "this tab." The current tab silently self-heals via its still-valid (un-revoked) refresh token on its next 401; every other device gets a hard logout. This is a deliberate, slightly subtle interaction — flagging it clearly so it isn't "fixed" as a bug later. |
| Forgot/reset password (`POST /auth/reset-password`) | Account-wide, no exception | Every `RefreshToken` for the user is revoked (`reason=PasswordChange`), `tokensValidAfter` bumped to now. Unlike self-service change, there's no "calling session" to except — treat this as presumed compromise recovery. |
| Refresh-token reuse detected | The entire token family | See above — family-wide `Revoked` + `tokensValidAfter` bump. |
| Admin-forced logout (future capability, not built now, but the mechanism supports it for free) | Account-wide | Revoke all `RefreshToken` rows (`reason=AdminForced`), bump `tokensValidAfter`. |

### 1.4 `POST /auth/select-school`: what actually goes in the token

On login, if the user has **exactly one** active `UserSchool` membership,
the school context is auto-selected — no extra round trip for the common
case. `select-school` is only a real user-facing step when there's genuine
ambiguity (≥2 memberships, e.g. a teacher whose own child attends the same
school, or a parent with children at two different schools on this
platform).

`select-school` does two things atomically:
1. Verifies the caller holds an `Active` `UserSchool` row for the
   requested `schoolId`.
2. Mints a new access token with `schoolId`, `role`, and `userSchoolId`
   claims set from that row, **and** updates the current `RefreshToken`
   row's `activeSchoolId`/`activeUserSchoolId` so that future rotations
   (silent, background refreshes) keep re-deriving the same context
   without asking the user to re-select every 15 minutes.

`schoolId` and `role` always travel together, never independently — a
token can't claim a schoolId without a role, because the two are read from
the same `UserSchool` row in one query, not assembled from two separate
lookups.

### 1.5 Mid-session role/status change: the actual cost/benefit call

This is the one place a real trade-off has to be named rather than
hand-waved. Two options, and a hybrid:

- **Option A — trust the token for its full 15-minute life.** Cheapest:
  zero DB/cache cost per request, purely a signature + `exp` check. Cost:
  a role change (e.g. Teacher → Admin) or a suspension takes up to 15
  minutes to take effect, since the *next refresh* is what re-derives
  role/schoolId fresh from `UserSchool` (rotation always re-reads the
  current row, never trusts the old token's claims) — so staleness is
  naturally bounded to the access-token lifetime even without an
  extra check.
- **Option B — re-verify `UserSchool` on every single request.** Closes the
  window to zero, but reintroduces exactly the DB round-trip per request
  that using a JWT was meant to avoid — directly working against the
  schema's own stated scale target (1,000+ students, thousands of
  homework/announcement/payment rows). Not worth it for the *routine* case.
- **Decision — hybrid, matching the pattern already used for
  `tokensValidAfter`:** routine role/permission changes are accepted to
  take effect on next refresh (≤15 min), full stop, no per-request check
  for that case. But the *same* per-request check that guards
  `tokensValidAfter` (1.3) additionally compares the token's `iat` against
  `UserSchool.updatedAt` for the specific `userSchoolId` the token claims —
  if the membership row was touched (role changed, suspended, revoked)
  *after* the token was issued, the request is rejected and the client is
  forced to refresh (which re-derives the correct, current state).

**v1: a plain indexed Postgres read, no cache layer — revised from an
earlier draft of this document that assumed Redis.** Re-examined on
request: does this check genuinely need a cache, or was that convenience
rather than necessity? It's convenience, not necessity, at this platform's
stated scale, so simplifying to DB-only:

- Both values needed (`User.tokensValidAfter` and the active
  `UserSchool.updatedAt`) come from a **single combined query**, keyed by
  primary key on both sides (`WHERE User.id = ? AND UserSchool.id = ?`) —
  about as cheap as a Postgres read gets, no scan, no join across
  unindexed columns.
- This query rides on a connection the request is already opening for its
  actual business logic (the tenant-scoping Prisma extension is already
  hitting the DB on every authenticated request) — it is not an
  *additional* connection or round trip class, just one more indexed
  point-read alongside queries the request was making anyway.
- At the schema's own stated scale (1,000+ students, thousands of
  homework/announcement/payment rows — not millions of requests/second),
  two-point-read overhead per request is not a meaningful load compared to
  the actual business queries (homework lists, announcement audience
  filtering) those same requests are already running.
- Redis would remove even this small cost and take pressure off the
  Postgres connection pool under much higher concurrency than this
  platform is designed for — a real benefit *at a scale this platform
  isn't targeting*, not a justification for adding a new infrastructure
  dependency, a new failure mode (what does auth do if Redis is down —
  fail open or fail closed?), and a new thing to provision/monitor/secure
  that the brief's own tech stack never asked for.
- **Revisit if/when it's actually warranted:** if request volume grows far
  beyond this platform's stated target (e.g. the multi-tenant model is
  pushed toward serving many more schools than originally scoped), a cache
  layer becomes a reasonable, well-justified addition then — but adding it
  now would be building for a hypothetical, not a demonstrated, need.

The write-side discipline still matters regardless of storage: whatever
writes `UserSchool.updatedAt` or `User.tokensValidAfter` must do so
correctly and promptly (which is automatic here — they're just normal
row updates, not a cache to remember to invalidate). Removing the cache
layer actually removes a failure mode (stale-cache-due-to-missed-invalidation),
not just a dependency.

---

## 2. RBAC / Permission Matrix

### 2.1 Enforcement architecture — one mechanism per concern, not one mechanism for both

The tenant-isolation Prisma Client extension (Volume 2/route map) enforces
**`schoolId` scoping only**. Role-based **row** scoping (a Parent seeing
only their own children, a Teacher seeing only students in their own
assignments) is enforced in the **service/repository layer**, not folded
into the same generic extension. This is a deliberate split, not an
oversight — here's the justification, since the alternative (one universal
mechanism for both) was seriously considered:

**Why not put both in the Prisma extension:** tenant scoping is *one rule,
zero exceptions* — every tenant-owned model gets exactly the same
`schoolId = ctx.schoolId` filter, which is precisely why it's safe to bake
into generic middleware that nobody has to remember to invoke. Role-based
row scoping is the opposite: it's a different, often non-trivial predicate
*per resource*, and several of them require correlated subqueries, not a
flat equality filter —

- Parent → Student: `id IN (SELECT studentId FROM ParentStudent WHERE parentId = ctx.parentId)`
- Teacher → Student: `EXISTS (SELECT 1 FROM TeacherAssignment ta JOIN StudentEnrollment se ON se.gradeId = ta.gradeId AND se.academicYearId = ta.academicYearId WHERE ta.teacherId = ctx.userId AND se.studentId = Student.id AND se.status = 'Active')`
- Student → Homework: scoped through the student's *current* `StudentEnrollment`, not a direct FK at all.

Baking an increasing pile of bespoke, per-model-per-role subquery logic
into one "generic" extension turns it into a hidden, hard-to-audit
authorization engine living inside client middleware — the opposite of
what made the tenant-scoping case a good fit for that pattern in the first
place. Putting these in the service layer instead means each one is a
named, greppable, independently-testable function (e.g.
`StudentService.listForCaller(ctx)`), and this document's matrix (2.3)
serves as the literal checklist a reviewer checks each one against.

**The honest trade-off this creates:** unlike tenant scoping, a developer
*can* forget to add row-scoping in a new service method — there's no
structural guarantee against it the way there is for `schoolId`. The
mitigation is process, not code: every new read/list method serving a
non-Admin role must state its scoping filter explicitly in review against
this matrix, and integration tests should exist per (resource, role) pair.
This is a real, named residual risk, not a solved problem — but the
failure mode of a missed row-scope filter is over-broad visibility *within
the same school* (a real bug, but not a cross-tenant data breach), which
is a materially different severity than what the tenant-scoping mechanism
protects against.

### 2.2 Roles

`Admin`, `Teacher`, `Parent`, `Student` — the four `UserSchoolRole` values.
"School" scope below always means *the caller's resolved active school
only*; no role, including Admin, can ever see another school's data — that
isn't a permission choice, it's structurally enforced by the tenant
extension regardless of role.

### 2.3 Full matrix

Legend: **C**reate / **R**ead / **U**pdate / **D**elete. `(school)` = all
records in the caller's active school. `(own)` = scoped to the caller's
own record(s) via the relation named. `—` = no access.

| Resource | Admin | Teacher | Parent | Student |
|---|---|---|---|---|
| School (profile) | R, U (school) | R (school) | R (school) | R (school) |
| SchoolSettings | R, U (school) | — | — | — |
| User (own identity) | R (school, via UserSchool listing); cannot set another user's password directly — only trigger invite/reset flows | R, U (own) | R, U (own) | R, U (own) |
| UserSchool | C, R, U, D (school) | R (own) | R (own) | R (own) |
| AcademicYear | C, R, U, D (school) | R (school) | R (school) | R (school) |
| Grade | C, R, U, D (school)* | R (school) | R (school) | R (school) |
| Subject | C, R, U, D (school) | R (school) | R (school) | R (school) |
| GradeSubject | C, R, D (school) | R (school) | R (school) | R (school), also Public pre-login |
| Class | C, R, U, D (school) | R (school) | R (own child's) | R (own) |
| Student | C**, R, U, D (school) | R (own-assignment-scoped) | R (own children) | R (own, self only) |
| Parent | C**, R, U, D (school) | — | R, U (own) | — |
| ParentStudent | C, R, U, D (school) | — | R (own links) | R (own, trivial) |
| StudentEnrollment | C, R, U, D (school) | R (own-assignment-scoped) | R (own children) | R (own) |
| StudentNumberSequence | — (internal only, no role has direct API access) | — | — | — |
| ActivationToken | C (resend), R (status, school) | — | — (interacts only via the raw link, not this resource) | — (same) |
| TeacherAssignment | C, R, U, D (school) | R (own) | — | — |
| Homework | R (school, oversight), D (force-retract) | C, R, U, D (own assignments) | R (own child's current grade+subject) | R (own current grade+subject) |
| HomeworkCorrection | R (school), D (force-retract) | C, R, U, D (own) | R (own child's) | R (own) |
| Announcement | C, R, U, D (school) | C, R (school), U/D (own) | R (audience match) | R (audience match) |
| Event | C, R, U, D (school) | C, R (school), U/D (own) | R (audience match) | R (audience match) |
| Application (+ Parent/Subject/Document sub-tables) | R, U (status/notes) (school) | — | C, R, U (own, pre-approval) | — |
| ApplicationStatusHistory | R (school) | — | R (own application) | — |
| ApplicationNote | C, R, U, D (school) | — | — (internal, not exposed to applicants) | — |
| Invoice | C, R, U, D (school) | — | R (own children) | — (resolved: Students never see fees) |
| Payment | R (school), U (EFT review) | — | C (initiate), R (own children) | — |
| Notification | R (school, delivery audit), U (retry) | R, U (own received) | R, U (own received) | R, U (own received) |
| File | *(no standalone role rule — access derives entirely from the owning entity's permission above; see route map §11 flag)* | | | |
| AuditLog | R (school) | — | — | — |

\* `Grade.level` edits after enrollments exist need an application-layer
guard (already flagged in the route map) — the matrix grants Admin write
access, but the *service* must reject a `level` change that would corrupt
the Grade-7→8 activation comparison, not just allow a raw PATCH.

\*\* Admin `Student`/`Parent` creation is a manual escape hatch (e.g.
mid-year transfer with paper records) alongside the normal path (Application
approval creates these automatically) — both routes exist, one is the
common case, one is the exception.

---

## 3. Auth Flows

Each flow below names its concrete token, expiry, and single-use rule —
tying directly back to 1.1 and the schema tables added this volume.

### 3.1 Registration (`POST /auth/register`)

Creates a `User` (bcrypt-hashed password, cost factor 12) with no
`UserSchool` yet. A `UserSchool(role=Parent, status=Active)` row is created
the moment the person is tied to a specific school — which happens at Step
2 of an admissions application (see 3.8), not at raw registration time,
since registration itself is tenant-agnostic (identity is global). Rate
limiting applies here the same way it was just added to `/admin` in the
current codebase — carrying that precedent forward, not re-deriving it.

### 3.2 Login (`POST /auth/login`)

Verifies email + bcrypt password. Issues an access token (no school
context yet unless exactly one `UserSchool` membership exists, in which
case auto-selected per 1.4) and a refresh token (new `RefreshToken` row,
fresh `familyId`).

**Brute-force protection — two independent layers, not one, because they
defend against two different attacks:**

1. **Per-IP rate limiting** (defends against one source hammering many
   accounts, or hammering one). Reuses the same `express-rate-limit`
   pattern already added to `/admin` in the current codebase — same
   package, same approach, a **separate limiter instance with its own
   (tighter) thresholds** for this route, not a shared one (an admin
   dashboard and a public login endpoint have different legitimate-traffic
   shapes and should not share a budget). This is HTTP-layer middleware,
   not schema-backed, and is explicitly noted as **in-memory per instance**
   for v1 — if the app is ever deployed across multiple instances, this
   specific limiter would need a shared store to stay effective (a
   real, flagged gap, not solved here, and not urgent for a single-instance
   v1 deployment).
2. **Per-account lockout** (defends against a *distributed* attack
   targeting one specific account from many IPs, which per-IP limiting
   alone cannot catch — this is the layer per-IP limiting structurally
   cannot provide). Backed by two new fields on `User` added to the schema
   this pass: `failedLoginAttempts Int @default(0)` and
   `lockedUntil DateTime?`. Policy: each failed password check increments
   `failedLoginAttempts`; on reaching 5, `lockedUntil` is set to
   `now + 15 minutes` and the counter resets to 0 (so the account gets a
   fresh 5 attempts once the lock expires, rather than instantly re-locking
   off a stale count); a successful login resets `failedLoginAttempts` to
   0. The lock check runs **before** password verification — if
   `lockedUntil` is in the future, the request is rejected without even
   hashing/comparing the submitted password, and the response is the same
   generic failure message used for a wrong password (never reveals
   "this account is locked" vs. "wrong password" vs. "no such account" —
   consistent with the enumeration-prevention principle already used for
   forgot-password in 3.4).

### 3.3 Logout (`POST /auth/logout`)

Per-session only — see the revocation table in 1.3. Does not touch other
devices/sessions.

### 3.4 Forgot / reset password

- `POST /auth/forgot-password`: issues a `PasswordResetToken` (1 hour
  expiry). Any prior `Pending` token for that user is marked `Revoked`
  first — at most one live reset token per user, same pattern as
  `ActivationToken`. **Always returns the same generic response**
  ("if that email exists, we've sent a link") regardless of whether the
  email matched an account — prevents user enumeration.
- `POST /auth/reset-password`: validates the token (`Pending`, not
  expired), sets the new password hash, marks the token `Used`. Triggers
  the account-wide revocation described in 1.3 (no calling-session
  exception, unlike self-service change).

### 3.5 Self-service change password (`PATCH /me/password`)

Requires the current password in the body (re-verified, not just "logged
in"). Distinct from 3.4 because it assumes a trusted, already-authenticated
session — no token, no email link. Triggers the "account-wide except this
session" revocation described in 1.3.

### 3.6 Activation — both triggers (Trigger A: new Grade 8-12 admission; Trigger B: Grade 7→8 promotion)

Both produce an `ActivationToken` (7-day expiry — long enough to allow for
a parent/SMS/teenager coordination delay). Claiming is atomic: a single
transaction checks `status = 'Pending' AND expiresAt > now()`, then flips
to `Used` + sets `usedAt` + creates/links the `User` — this atomicity
matters concretely, not just in theory: two devices (e.g. a parent's phone
and the student's own phone, both sent the same link) racing to claim the
same token must not both succeed. `POST /students/:id/activation/resend`
revokes any existing `Pending` token before issuing a new one, same
one-live-token-at-a-time rule as password reset.

### 3.7 Self-service profile edit (`PATCH /me/profile`)

No token involved — a standard authenticated write to the caller's own
`User` row (name, phone). Does not touch password or trigger any
revocation.

### 3.8 Draft-application pre-login ownership — resolved

**Decision: a short-lived edit token bound to the application ID for Steps
1 and the start of Step 2 only, converting to normal authenticated
ownership the moment Step 2's parent email is captured.** Not "forced
registration before Step 1" (too much upfront friction against the brief's
own "simplicity first" priority — a prospective parent shouldn't have to
set a password before even seeing whether their child's grade/subjects are
offered); not "one token for the whole flow" either (too weak a security
posture for a flow that ends in uploaded ID documents and a payment).

Concretely:
1. `POST /applications` (Step 1, no identity known yet) creates the draft
   and an `ApplicationEditToken` (schema, this volume) — a capability
   token, not single-use, scoped to read/update *this one application
   only*, nothing else reachable with it.
2. The moment Step 2's parent email is submitted, the flow requires either
   logging into an existing account matching that email, or completing
   `POST /auth/register` with it — converting the draft to real ownership
   (`Application.submittedByUserId` set, and a `UserSchool(role=Parent)`
   row created if this is the person's first application at this school).
3. The `ApplicationEditToken` is revoked at that point (`revokedAt` set) —
   Steps 3 (documents), 4 (review), and 5 (payment) are only ever reachable
   with a real authenticated session. This is deliberate: a leaked "resume
   your application" link should not be able to reach ID-document upload or
   payment initiation on its own.
4. If the token expires (48 hours) before Step 2 is reached, the draft is
   simply abandoned/expired — no data loss concern beyond an incomplete
   form, since nothing sensitive (documents, payment) was ever reachable
   through it.

### 3.9 Staff/user invite acceptance (`POST /users/invite` → `POST /auth/accept-invite`) — resolves phase-plan gap #1

Gap identified during phase planning: Volume 3 originally designed
`ActivationToken` (admission/promotion-triggered) and `PasswordResetToken`
(self-service), but never designed how an *admin-invited* Teacher, Admin,
or other role sets up their account — a third, genuinely different
trigger (an admin choosing to add someone), not a self-service request or
an admissions/promotion event. Resolved by adding `UserInviteToken`
(schema, this pass): same `SingleUseTokenStatus` lifecycle as the other
two single-use tokens, but school-scoped (unlike `PasswordResetToken`,
which is identity-only) — because the thing being granted, a `UserSchool`
membership, is itself school-scoped, and expiry is 7 days (matching
`ActivationToken`'s reasoning — enough time for someone to actually see
and act on an email).

An invite carries an `invitedEmail` and a `role` (which `UserSchoolRole`
it will grant), set by the inviting admin. Claiming it via
`POST /auth/accept-invite` has **two distinct paths**, not one, because
the invited email may or may not already belong to a platform identity:

1. **`invitedEmail` matches no existing `User`:** the invite is claimed by
   setting a password in the same request — this one action creates the
   `User` **and** the `UserSchool` row together, atomically, then marks
   the token `Used` and sets `UserInviteToken.userId`.
2. **`invitedEmail` matches an existing `User`** (e.g. someone who is
   already a Parent at this school, now separately being invited as a
   Teacher — the exact dual-role case `UserSchool`'s own unique constraint
   was designed to allow, per Volume 2): the invite is claimed by logging
   in as that existing user, which then only needs to create the new
   `UserSchool` row — no second password, no duplicate identity.

An admin cancelling a not-yet-claimed invite sets `status = Revoked` — the
same value already used for this purpose on `ActivationToken`, not a new
concept. Resending an invite (if someone's invite expired before they
acted on it) follows the same "revoke the old Pending one first" rule
already established for both `ActivationToken` and `PasswordResetToken` in
this document, applied a third time rather than invented anew.

---

## 4. Future MFA — documented, not built

**Intended approach:** TOTP (RFC 6238) for administrators, the standard
low-cost choice — no SMS-delivery cost, works with any authenticator app,
no new third-party dependency beyond a small TOTP library. Scope: Admin
role only for the initial rollout (highest-value target, smallest set of
accounts), extensible to Teacher/Parent later if wanted.

**Confirmed additive, no restructuring needed:** the only shape change
required is two new nullable/defaulted columns on `User` —
`mfaEnabled Boolean @default(false)` and `mfaSecret String?` (encrypted at
rest at the application layer before storage, not plaintext — flagging
that requirement now so it isn't missed when this is actually built). Not
added to the schema in this pass, since MFA isn't being built now and
CLAUDE.md's own guidance is against half-finished/unused columns — but the
confirmation asked for: adding them later is a pure additive migration,
touching nothing else in this document. The login flow (3.2) gets one new
conditional step — after password verification succeeds, if
`mfaEnabled`, require a valid TOTP code before issuing any token — which
inserts *before* token issuance and changes no token format, no
`RefreshToken`/`PasswordResetToken`/`ApplicationEditToken` shape, and no
claim structure. Session management (Section 1) is entirely unaffected by
MFA's eventual arrival.

---

## 5. Resolved flags from earlier volumes

- **Gender enum options** — kept as-is
  (`Male`/`Female`/`Other`/`PreferNotToSay`). No new information changes
  this in this pass; still a one-line change later if the school's actual
  enrollment form or a regulatory reporting requirement needs different
  values. Not re-guessed, just re-confirmed as the working default.
- **GradeSubject year-scoping** — **confirmed, not changed.** This was
  flagged out of caution in Volume 2, but it's directly supported by your
  own brief text ("subject offerings vary by grade and can change
  yearly"), so keeping `academicYearId` on `GradeSubject` isn't a guess —
  removing the flag rather than the design.
- **Reports endpoint scope** — resolved by deciding the three reports
  already listed (admissions funnel, payment collection, enrollment
  counts) are the deliberate Phase 1/MVP set, not an attempt at an
  exhaustive catalog. Expanding the report list is explicitly deferred to
  a later phase, driven by real admin usage feedback rather than upfront
  guessing — resolving the flag by choosing "minimal and extensible" over
  "guess a bigger list now."
- **Platform-level School provisioning** — resolved: an out-of-band CLI
  seed script (e.g. `scripts/provision-school.ts`), run manually by the
  platform operator, not exposed via any in-app route or role for launch.
  It creates the `School` row, an initial `AcademicYear`, a
  `SchoolSettings` row with sensible defaults, and one Admin `User` +
  `UserSchool` so someone can log in. This matches actual near-term usage
  (one, or a handful of, manually-onboarded schools) rather than building
  a speculative self-serve onboarding flow the brief never asked for. If
  the product later moves toward self-serve multi-school SaaS signup, that
  needs a real `PlatformAdmin` role and route family — flagged as a
  future decision point, not designed now.

---

## 6. Open items carried forward from this volume

1. **Required Volume 6 item, not optional residual polish: access-token
   signing key management** (RS256 key pair generation, rotation policy,
   storage — a secrets manager/KMS vs. a plain env var). This is
   deliberately distinguished from the RLS deferral earlier in this
   document (Volume 2 cross-cutting note #2): RLS was safe to defer
   because adding it later is a pure additive migration with no downside
   to waiting. Signing-key management is **not** that kind of deferral —
   shipping to production with an ad-hoc key (e.g. a single unrotated
   value in an env var, generated casually) is a real, live vulnerability
   from day one, not a benign gap. It is not designed in this volume
   because it's an infrastructure/ops decision (which secrets manager,
   what rotation cadence) rather than a data-model or flow decision, but
   it **must** be resolved as part of Volume 6, before production launch —
   not "someday," not "if there's time."
2. Refresh-token cookie `Domain` attribute depends on final frontend/API
   domain topology (shared host vs. per-subdomain API), not yet fixed —
   noted in 1.3.
3. Session-list / "log out this device" UI (which the `createdByIp` /
   `createdByUserAgent` fields on `RefreshToken` exist to support) is a
   product feature, not designed in this volume — the data needed for it
   is captured, but the UI/endpoint isn't specified here.
4. The per-IP login rate limiter (3.2) is in-memory per instance for v1;
   if/when the app runs across multiple instances, it needs a shared store
   to remain effective — flagged, not solved, since it isn't needed at a
   single-instance scale.
