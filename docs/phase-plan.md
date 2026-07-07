# Phase Plan — Implementation

Depends on `prisma/schema.prisma` (Volume 2 + Volume 3 additions),
`docs/api-route-map.md`, and `docs/volume-3-auth-rbac.md`. Each phase is
scoped to be independently demoable and testable by a human — "done"
below means a person can actually perform the described check, not "code
compiles."

## How phases are ordered

After Phase 1 (fixed by your spec), phases are ordered by how much
subsequent work they unblock, weighted against risk: Academic Structure
before Admissions (admissions references grades/subjects), Admissions
before Payment (Paystack is safer to build against a working intake flow
than in isolation, per your own note), Admissions + Payment before
Approval/Activation (approval only means something once payment can
genuinely succeed), and Students/Parents existing before either portal is
built (a portal assembling not-yet-existing data isn't testable). A few
phases (Teacher onboarding, Announcements/Events) have looser dependencies
than their position implies — noted inline where that's true, in case you
want to reorder or parallelize with a second workstream.

## Cross-cutting practices (not phases — established once, applied throughout)

- **Tenant-scoping Prisma Client extension** (Volume 2/3 decision): built
  in Phase 1, exercised for real starting Phase 2. Every phase from Phase
  2 onward uses it for every new model — this is not re-litigated per
  phase.
- **Role-based row scoping in the service layer** (Volume 3 §2.1): the
  pattern is established as each role's data first appears (Parent/Student
  scoping in Phase 5, Teacher scoping in Phase 7). Each phase's "done"
  check includes confirming a caller *cannot* see another school's or
  another role-scope's data, not just that they can see their own.
- **Audit logging**: threaded into every mutating endpoint as it's built,
  starting Phase 2 (Phase 1's User/auth tables are identity-layer, not
  school-owned business data, and Volume 3 already covers their integrity
  via `RefreshToken`/`tokensValidAfter` — not omitted, just not
  "AuditLog" in the Volume 2 sense). Not a standalone phase; a missed
  audit-log call is a code-review catch against the AuditLog rows a
  feature's actions should produce, checked per phase.
- **File upload + Supabase Storage** (private buckets, signed URLs): the
  infrastructure is built once, in Phase 3 (first real need — admissions
  documents), then reused as-is for Homework/Correction PDFs (Phase 8) and
  Event attachments (Phase 9). Each reuse still needs its own
  per-attachment-type authorization check (Volume 3 route-map flag) — the
  storage plumbing doesn't change, the "who can fetch this file" check
  does, per resource.

## The old SQLite/basic-auth site — parallel run and cutover

**Run in parallel through Phase 5, not before.** The current site's only
dynamic behavior is `POST /api/apply` (SQLite) and basic-auth `/admin` —
functionally, that's matched as early as Phase 3 (admissions intake), but
matching the *old* site's feature set isn't the bar; the actual point of
the rebuild is the full submit → pay → approve → enrolled pipeline, which
doesn't exist end-to-end until **Phase 5**. Cutting over any earlier would
put real applicants through a flow the school can't yet fully act on.

- **Cutover point: after Phase 5 is verified in production** (real test
  applications flowing through submit → pay → approve → activate
  successfully), not after Phase 3 or 4 alone.
- The static marketing pages (`public/index.html`, `public/pages/*.html`)
  have no backend dependency and can be ported/rebuilt on an independent
  timeline, any time — they don't block or get blocked by the backend
  phases. A **minimal** public admissions entry page (not the full
  polished marketing site) needs to exist by Phase 3, since the intake
  flow has to be embedded somewhere.
- After cutover is confirmed stable, decommission the old `server.js`
  deployment and the `/api/apply` + `/admin` routes — recommend a 2-4 week
  dormant-but-not-deleted window before fully retiring it, in case of
  rollback need. `db.sqlite` currently has 0 application rows (checked
  earlier this session), so there is no data migration to perform — this
  is a clean cutover, not a data-preserving one.
- DNS/subdomain cutover (pointing the school's real domain or its
  `{schoolCode}.<platform-domain>` subdomain, per Volume 3's tenant
  resolution decision, at the new platform) should happen at the same
  point, with TTL lowered in advance and the switch made during low-traffic
  hours.

---

## Phase 1 — Foundation & Admin Authentication

**Builds:** Supabase Postgres project + `DATABASE_URL` wired up; initial
Prisma migration generated and hand-edited for the partial unique indexes
and CHECK constraints (Volume 2 Appendices A/B) before being applied; the
out-of-band `scripts/provision-school.ts` seed script (Volume 3's resolved
platform-provisioning flag) that creates one `School` + `AcademicYear` +
`SchoolSettings` + one Admin `User`/`UserSchool`; the tenant-scoping Prisma
Client extension (infrastructure only at this point — nothing to scope
yet besides `UserSchool`); the full session-management stack from Volume
3 — `POST /auth/login`, `POST /auth/refresh` (rotation + reuse detection),
`POST /auth/logout`, login lockout (`failedLoginAttempts`/`lockedUntil`),
and `GET /auth/me`.

**Interpretation flag:** also including `POST /auth/forgot-password`,
`POST /auth/reset-password`, and `PATCH /me/password` here, reading
"nothing else" as "no other *domain* capability" (admissions/portals/
payments) rather than literally excluding password recovery for the one
account this phase creates — shipping a login system with no recovery
path isn't a smaller phase, it's an incomplete one. Say so if you wanted
this stricter; it's a small removal if so.

**Depends on:** Volume 2 schema in full (for the migration), Volume 3 §1
(session management) and §3.1-3.5 (auth flows) in full.

**Done when:**
1. `prisma migrate deploy` runs clean against the real Supabase instance;
   the tables exist (spot-check via `prisma studio` or a direct query).
2. Running the seed script produces one School and one working Admin
   account.
3. `POST /auth/login` with that admin's credentials returns an access
   token in the body and sets an httpOnly refresh-token cookie;
   `GET /auth/me` with the access token returns the admin's identity and
   auto-selected school context (only one membership exists, so no manual
   `select-school` needed to observe this).
4. `POST /auth/refresh` with the cookie returns a new access token; the DB
   shows the old `RefreshToken` row now `Rotated`. Replaying the
   *old* (already-rotated) token is rejected, **and** a subsequent refresh
   attempt with the newest token also now fails — proving reuse detection
   revokes the whole family, not just the replayed token.
5. `POST /auth/logout` clears the cookie and blocks further refresh with
   it, while the still-live access token keeps working until its natural
   15-minute expiry (confirms logout intentionally does *not* bump
   `tokensValidAfter`, per Volume 3's per-session vs. account-wide
   distinction).
6. Five wrong-password attempts lock the account for ~15 minutes
   (`lockedUntil` visible in the DB); a sixth attempt with the *correct*
   password is still rejected with the same generic message; it succeeds
   again once the lock expires.
7. `POST /auth/forgot-password` returns an identical response whether or
   not the email exists; `POST /auth/reset-password` with the emailed
   token succeeds once and fails on reuse. `PATCH /me/password` with the
   correct current password succeeds and revokes other sessions without
   logging out the calling one.

---

## Phase 2 — Academic Structure

**Builds:** Admin-only CRUD for `SchoolSettings`, `AcademicYear`, `Grade`,
`Subject`, `GradeSubject`, `Class`. First real exercise of the Phase 1
tenant-scoping extension against actual business tables.

**Depends on:** Volume 2 §Academic Structure models; Volume 3 §2 (Admin
row in the permission matrix for these resources); route map §5.

**Done when:** logged in as the Phase-1 admin, a human can create an
academic year, add grades (5 through 12), add subjects, and wire up
`GradeSubject` offerings per grade per year (e.g. Grade 5 gets
Mathematics/English/Natural Sciences/Afrikaans, Grade 12 gets
Mathematics/Physical Sciences/Accounting/Business Studies/History/Life
Sciences, matching the brief's own example) — and confirms, via a second
school's admin account created by re-running the seed script, that the
first school's data is completely invisible to it (proves tenant scoping,
not just CRUD, actually works).

---

## Phase 3 — Admissions Intake (Steps 1-4, no payment)

**Builds:** The public draft-application flow — `POST /applications`
through the `ApplicationEditToken` mechanic (Volume 3 §3.8), grade/subject
selection reading Phase 2's data, parent-info capture converting the
draft to real `User`/`UserSchool(Parent)` ownership at Step 2, document
upload (first real use of Supabase Storage, private buckets + signed
URLs), the review step, and `POST /applications/:id/submit` (locks
editing, generates the Unpaid registration `Invoice`). Admin-side: list,
search, view, add notes, see status history, and manually move an
application to `Rejected`/`Archived` (terminal states that don't need
payment machinery).

**Explicitly excluded:** real payment processing, and the
`Approved`-triggers-Student-creation cascade — `Approved` isn't
meaningful yet because nothing can genuinely reach `Paid` until Phase 4.

**Depends on:** Volume 2 `Application` + child tables + `Invoice`;
Volume 3 §3.8 (edit-token resolution) in full; route map §2, §11.

**Flag:** at minimum a placeholder privacy notice / consent checkbox
should exist on the form before real applicants' medical/ID data is
collected through it, even though the polished legal pages are Phase 15 —
collecting this data with zero privacy notice from day one is a real gap,
not a cosmetic one.

**Done when:** a human, with no account, fills Steps 1-2 (grade auto-
shows the correct Phase-2 subject list), is prompted to register/log in
at the parent-email point, uploads a document, reviews, and submits —
landing in an Unpaid, awaiting-payment state with a real Invoice row. The
admin sees the full application, its documents, and can add a note and
reject a *different* test application, seeing that rejection appear in
its status history.

---

## Phase 4 — Payment Integration (Paystack + EFT)

**Builds:** `POST /invoices/:id/payments/paystack/initialize` (sandbox
Paystack checkout), the `POST /payments/paystack/webhook` handler
(signature-verified, and **idempotent** per the explicit requirement in
the route map — checks `providerReference` before any mutation), and the
EFT alternate path (proof-of-payment upload + admin approve/reject).

**★ This is the phase that introduces the domain event system** (an
in-process `EventEmitter`, nothing heavier — no queue/broker needed at
this scale). The Paystack webhook is the first place one action has
several independent side effects — mark `Payment`/`Invoice` `Paid`,
auto-progress the `Application` status, send a confirmation email, send a
confirmation SMS — and doing that as one `payment.succeeded` event with
independent listeners (rather than one growing inline function) is the
pattern every later notification-triggering phase reuses.

**★ NotificationService is stubbed/log-only in this phase, not wired to a
real provider yet.** The `payment.succeeded` listeners that would send
email/SMS write to a log (or an in-app `Notification` row with status
left at `Pending`/simulated `Sent`) instead of calling Resend/SMSPortal —
deliberately, so Phase 4/5's webhook and approval logic can be built and
tested without needing real provider API keys or worrying about real
emails going out during development. Real delivery is Phase 6.

**Depends on:** route map §9 (idempotency note in full); Volume 2
`Payment`/`Invoice` models; the EventEmitter is new infrastructure not
previously specified in Volumes 1-3 — noted here as this phase's own
addition, not retrofitted onto earlier phases.

**Done when:** a human completes a real Paystack **sandbox** checkout for
a Phase-3 draft application and watches the Invoice flip to `Paid`
automatically via the webhook (not a manual status edit) — and, sending
the *same* webhook payload twice (simulating a provider redelivery),
confirms the second delivery is a no-op, not a double-processed payment.
Separately, uploads an EFT proof for a different application and an admin
approves it, reaching the same `Paid` state through the other path.

---

## Phase 5 — Admissions Approval → Student/Parent/Enrollment + Activation (Trigger A)

**Builds:** `PATCH /applications/:id/status` → `Approved` now does real
work: creates `Student`, `StudentEnrollment(Pending`or`Active)`, `Parent`
(or links an existing one via email match), `ParentStudent`, and — for
Grade 8-12 — fires **Activation Trigger A**: an `ActivationToken`, and a
(still-stubbed, per Phase 4) notification. `POST /auth/activate` goes live
for real. First real exercise of Parent/Student row-scoping in the service
layer (Volume 3 §2.1) — a Parent's queries start being additionally
filtered to their own children via `ParentStudent`, not just their school.

**Depends on:** Volume 2 Activation section in full (both triggers are
modeled, only Trigger A is wired here — Trigger B needs `StudentEnrollment`
promotion logic, which is Phase 12); Volume 3 §2.1 (service-layer row
scoping decision) exercised for real for the first time.

**Done when:** an admin approves a *Paid* Grade 10 application from
Phase 3/4 and a new `Student` + `StudentEnrollment` appear; the
(logged/stubbed) activation notification contains a usable token; using
it against `POST /auth/activate` sets a password, creates the `User`, and
links `Student.userId` — the student can now log in (even though there's
no portal UI yet to land on — confirming the login/token mechanics work
is the point, not the destination page). Separately, confirm a second
parent account cannot query this student via `GET /students/:id`.

---

## Phase 6 — Real Notification Delivery

**★ This is the phase that wires `NotificationService` to real
providers** — Resend for email, SMSPortal for SMS — replacing the Phase
4 log-only stub. Positioned here, not earlier, because this is the first
point a *real* person (an actual parent/student, not a developer) needs
to receive a real activation email/SMS to onboard at all; positioned
before Teacher/Homework/Portal phases so every notification-triggering
feature from here on just works through the already-wired providers
rather than needing re-wiring later.

**Depends on:** Volume 2 `Notification` model; the tech-stack choice of
Resend/SMSPortal from the brief.

**Done when:** re-running Phase 4's payment-confirmation and Phase 5's
activation flows against real (sandbox/test-mode) Resend and SMSPortal
accounts results in an actual email and SMS arriving, and a `Notification`
row shows `status = Sent` with a real `providerResponse` payload —
retrying a deliberately-broken send (e.g. bad recipient) shows `Failed`
with `retries` incrementing, confirming the "never fire-and-forget"
requirement actually holds against a real provider, not just the stub.

---

## Phase 7 — Teacher Onboarding + TeacherAssignments

**Builds:** `POST /teachers/invite`, `TeacherAssignment` CRUD.

**Resolved (was a flag):** the invite-acceptance gap is closed —
`UserInviteToken` (schema) + `POST /auth/accept-invite` (Volume 3 §3.9)
now cover admin-initiated invites for any role, including Teacher, with
both the new-email and existing-User claim paths designed. Nothing left
to decide before this phase starts.

**Note on ordering:** Teacher onboarding has no technical dependency on
Admissions/Payment/Activation at all — it only needs Phase 2's Grade/
Subject/AcademicYear. It's sequenced here because its only real consumer
(Homework, Phase 8) still has to wait for Students to exist (Phase 5)
regardless — building it earlier in a single-threaded build order
wouldn't unblock anything sooner. If a second workstream exists, this
phase can run in parallel with Phases 3-6.

**Depends on:** Volume 2 `TeacherAssignment`; Volume 3 permission matrix
(Teacher rows); Volume 3 §3.9 (`UserInviteToken` flow).

**Done when:** an admin invites a teacher, the teacher completes account
setup via the invite link — as a brand-new email (sets a password, creates
the `User`+`UserSchool` together) — logs in, and an admin assigns them to
a (grade, subject, academic year) triple. Separately, invite an email that
already belongs to an existing `User` (e.g. an existing Parent) as a
Teacher too, and confirm claiming it just adds the new `UserSchool` row
without creating a duplicate identity — exercising both claim paths, not
just the simpler one. The teacher's own
`GET /teachers/:id/assignments` shows exactly their assignment, nothing
else.

---

## Phase 8 — Homework & Corrections

**Builds:** Teacher upload (grade+subject+PDF, reusing Phase 3's Storage
plumbing with a new per-attachment authorization check), correction
memos, and read access scoped through the caller's *current*
`StudentEnrollment` (not a stored per-student join) for Parent/Student.

**Depends on:** Volume 2 Homework/HomeworkCorrection models and their
"one correction per homework" assumption; Phase 5 (Students must exist to
have an enrollment to scope against); Phase 7 (TeacherAssignment).

**Done when:** a teacher uploads homework for their assigned grade+subject;
the Phase-5 activated student (in that grade, enrolled in that subject)
sees it under their own homework list; a *different* student (different
grade) does not. Uploading a correction memo replaces cleanly if done
twice (per the one-per-homework assumption) — confirm this is the actual
observed behavior, not just the documented intent.

---

## Phase 9 — Announcements & Events

**Builds:** both together — structurally identical (same `AudienceType`
targeting pattern), so building one effectively builds the shared
mechanism for both; treating them as two separate phases would be
re-testing the same audience-filtering logic twice for no real risk
reduction.

**Note on ordering:** technically only needs Phase 5 (Students/Parents to
target), not Phase 7/8 — sequenced here for feature grouping with the
other "academic content" phases, not a hard dependency. Could move earlier
if desired.

**Depends on:** Volume 2 Announcement/Event/`*Audience`/`EventAttachment`
models (including the CHECK-constraint flag from Volume 2 Appendix B —
exactly one of grade/subject/class must be set, matching audienceType);
Phase 3's Storage plumbing (Event attachments).

**Done when:** an admin creates a whole-school announcement (every
enrolled student/parent sees it) and a teacher creates a grade-specific
one (only that grade's students/parents see it, confirmed against a
student in a different grade seeing neither the wrong one nor a
false-positive on the targeting logic).

---

## Phase 10 — Parent Portal

**Builds:** the dashboard *assembly* — Child info, Fee status, Payment
history, Homework, Announcements, Events, Notifications, Profile,
Emergency contacts — all pieces already built and individually tested in
Phases 3-9. This phase is UI/aggregation risk only, not new data-model or
authorization risk, because every underlying capability was already
proven in isolation first.

**Depends on:** Phases 3, 4, 5, 8, 9, 6 (real notifications for a
believable demo) — effectively everything so far.

**Done when:** logging in as a real activated parent shows exactly their
own child(ren)'s fee status, payment history, homework, and targeted
announcements/events — and a second parent, logged in simultaneously,
sees a completely different, correctly-scoped set with no leakage between
the two sessions.

---

## Phase 11 — Student Portal

**Builds:** Homework, Corrections, Subjects, Announcements, Events,
Calendar (a computed view over Events, not new data), Downloads
(a new `Resource` model — see resolution below), Profile.

**Resolved (was a flag): Downloads is a new, deliberately minimal
`Resource` model, not an aggregated Homework/Correction view.** Homework
and Homework corrections are already separate, explicitly-named items in
the brief's own Student Portal list — Downloads being a third, distinct
item argues against it being the same data relabeled (that would be a
redundant re-listing of something already shown two bullets earlier).
`Resource` covers general school-published downloadable files with no tie
to a specific homework item (prospectus, exam timetables, study guides —
matching what's currently static content on the old site), with a single
optional `gradeId` for "Grade 12 exam timetable"-style scoping. Explicitly
**not** given the full Announcement/Event-style multi-target audience join
table — the brief gives no detail suggesting subject/class-level targeting
is actually needed for Downloads, unlike Announcements/Events where that
targeting is spelled out explicitly. Extending to full audience targeting
later, if genuinely warranted, is an additive migration.

**Depends on:** Phase 5 (activation), Phase 8 (Homework), Phase 9
(Announcements/Events); Volume 2's new `Resource` model.

**Done when:** logging in as the Phase-5/8 activated student shows their
own homework/corrections/subjects/announcements/events and nothing
belonging to another student, with Calendar correctly aggregating just
the events relevant to them. Separately: an admin publishes a
whole-school Resource (visible to all students) and a grade-specific one
(e.g. a Grade 12 exam timetable) — confirm a Grade 10 student sees the
first but not the second.

---

## Phase 12 — Bulk Year-End Promotion (Activation Trigger B)

**Builds:** the year-end promotion batch job, and Activation Trigger B
(Grade 7 → 8 crossing, comparing `Grade.level`, for a student with no
`User` yet). Per Volume 2's explicit requirement, this is a **queued,
per-student background job, never a synchronous loop over a request** —
implemented as a simple DB-backed job/item table processed by a worker
loop, deliberately **not** a Redis-backed queue (BullMQ or similar): same
reasoning already applied to the `tokensValidAfter` check in Volume 3 —
at this platform's stated scale (hundreds of students, a once-a-year
batch), a DB-backed queue is sufficient and doesn't add a new
infrastructure dependency the brief never asked for. Revisit only if
actual scale changes that calculus.

**Depends on:** Volume 2 Activation section (Trigger B) and its explicit
background-job requirement; Phase 5's Trigger A machinery, extended, not
rebuilt, for Trigger B.

**Done when:** running the promotion job against a batch of 400+ test
`StudentEnrollment` rows crossing Grade 7→8 completes with each student
individually succeeded/failed/retryable (kill the job mid-run and confirm
it resumes from where it left off, not from zero) and produces one
`ActivationToken` per newly-eligible student — confirming this is
genuinely resumable/per-student, not just "fast enough that it doesn't
matter yet."

---

## Phase 13 — Monthly Invoice Generation & Fee Reminders

**Builds:** two tightly-coupled halves of the same capability, not two
phases — a reminder system with nothing to remind about isn't
independently valuable, so splitting them would create an intermediate
phase whose "done" test is just "invoices silently exist."

**Resolved (was a flag): Monthly invoices are auto-generated by a
scheduled job, not created by hand.** Recommendation, and why:

- The brief's own scale target (1,000+ learners) makes manual monthly
  invoice creation operationally infeasible — an admin hand-creating
  1,000+ invoices every month is exactly the busywork this platform exists
  to remove, not a reasonable ongoing task.
- "Five days before due, send a reminder" only means something if invoices
  reliably exist several days ahead of their due date without depending on
  an admin remembering — manual generation makes the reminder system's own
  correctness hostage to an unrelated human process.
- It reuses the DB-backed job pattern already established for Phase 12's
  bulk promotion, rather than introducing a second batch mechanism.

This required one schema addition (`FeeSchedule` — a recurring-fee
template scoped per school/academic-year/grade, since fees commonly vary
by grade and by year) plus `Invoice.billingPeriod` (the month an invoice
covers, and the idempotency key — via a unique constraint — that stops the
generation job from ever double-creating a given month's invoice for a
given student, even across job re-runs, the same "let the DB guarantee it"
pattern already used for `StudentNumberSequence` and the Paystack webhook).
Explicitly **not** modeled per-individual-student: fee exceptions
(scholarships, custom arrangements) are handled the same way they already
are elsewhere in this schema — waiving or adjusting the generated Invoice
itself, not a per-student schedule override.

The **generation** job runs once per billing period (e.g. the 1st of each
month) and creates one Monthly `Invoice` per Active `StudentEnrollment`,
using the grade-specific `FeeSchedule` row if one exists, else the
school-wide default. The **reminder** job (`node-cron`) then checks for
invoices due in `SchoolSettings.feeReminderDaysBefore` days (configurable
per school, not hardcoded to 5) and fires real notifications (via Phase
6's wired providers) to the relevant parents.

**Depends on:** the new `FeeSchedule`/`Invoice.billingPeriod` schema
addition above; Phase 6 (real notifications); Phase 12's job-queue
pattern (reused, not rebuilt).

**Done when:** running the generation job against a test school with
active enrollments across two grades with different `FeeSchedule` amounts
produces exactly one correctly-priced Monthly invoice per student for the
current billing period — running it a second time for the same period
produces zero additional invoices (idempotency actually holds, not just
documented intent). Separately, a test invoice due in exactly the
configured reminder window triggers a real reminder notification, and one
due one day outside that window does not — confirming the boundary.

---

## Phase 14 — Admin Reports & Dashboard

**Builds:** the three reports resolved in Volume 3 §5 (admissions funnel,
payment collection, enrollment counts) as read-only aggregation queries —
no new stored data, pure computation over what already exists.

**Depends on:** Phases 3-5 (data to aggregate over) — otherwise
self-contained and low-risk.

**Done when:** each report's numbers are manually cross-checked against a
direct count/sum query over the underlying tables for a known test
dataset and match exactly.

---

## Phase 15 — Public Marketing Site, Legal Pages, Final Cutover

**Builds:** the full polished public site (Home/About/Academics/Contact/
Gallery/News/Apply, replacing the old site's static pages with the new
Tailwind-based design) and the Privacy Policy/Terms/Cookie Policy/
Acceptable Use Policy pages (upgrading Phase 3's placeholder consent
notice to the real thing). Executes the cutover plan described at the top
of this document.

**Depends on:** nothing structurally — this can start as early as Phase
2 in parallel, since it's static content with no backend dependency; it's
placed last here only because *cutover itself* shouldn't happen before
Phase 5, and bundling the final polish with the cutover event keeps them
from being forgotten independently.

**Done when:** the new platform is live at the school's real domain/
subdomain, the old site's `/api/apply` and `/admin` are taken offline (not
deleted yet — dormant for the 2-4 week rollback window described above),
and every legal page is reachable and linked from the admissions flow's
consent step.
