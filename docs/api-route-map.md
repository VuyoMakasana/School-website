# School Management Platform — API Route Map

No implementation here — endpoints, purpose, and access only. Method/path
naming assumes REST-ish resources matching the Prisma schema
(`prisma/schema.prisma`).

## Tenant scoping — applies to every route below unless marked otherwise

Per the app-level tenant isolation decision: **no route in this map takes
`schoolId` as a path or body parameter for scoping purposes.** There is no
`/schools/:schoolId/...` prefix anywhere. Instead:

- After login, a user resolves an **active-school context** (see
  `POST /auth/select-school` below) — required because a single `User` can
  hold `UserSchool` memberships at more than one school (e.g. a teacher
  whose own child attends the same school as a parent).
- That active-school context is carried in the access token and is the
  *only* source `schoolId` is ever read from server-side. A Prisma Client
  extension injects `where: { schoolId }` into every query on a
  tenant-owned model automatically, using that resolved value.
- This removes an entire class of IDOR bugs: there is no `schoolId`
  parameter anywhere in a request for a compromised or careless client to
  tamper with.
- A handful of routes are genuinely pre-tenant (auth bootstrapping) or
  cross-tenant by nature (Paystack webhook, platform-level provisioning) —
  these are marked **Public** / **System** / **Pre-tenant** explicitly in
  the Roles column; everything else is scoped as described above.

Role shorthand used in the tables: **Admin / Teacher / Parent / Student**
(the four `UserSchoolRole` values), **Self** (the record's own owner —
e.g. a Student viewing their own homework), **Public** (no auth),
**System** (service-to-service, verified by signature/secret, not a JWT).

### Tenant resolution for the genuinely pre-auth routes (RESOLVED)

There is exactly one real gap in the scheme above: the small set of routes
that run *before any session exists* — `GET /grades`, `GET
/grades/:id/subjects`, and the `POST /applications` draft/edit family in
section 2. No JWT exists yet, so there is no `schoolId` to read from an
access token. (Note this is narrower than it first looks: `/auth/login`,
`/auth/register`, `/auth/refresh`, `/auth/forgot-password`, and
`/auth/reset-password` do NOT need this — they operate on `User` identity,
which is global/platform-level and genuinely tenant-agnostic. Only the
public admissions routes need to know *which school* before a session
exists.)

**Decision: subdomain-based resolution — `{schoolCode}.<platform-domain>`
— via Host-header middleware, not an explicit `/public/:schoolCode/...`
prefix.** Reasoning:

- The public marketing site itself (Home/About/Academics/Admissions/
  Contact/Gallery/News/Apply — the brief's "Public Website" section) is
  also per-school, and needs to *feel* like each school's own site, not a
  shared multi-tenant path. `prestige.<platform-domain>` reads as "the
  school's site"; `<platform-domain>/public/PRESTIGE/...` reads as a path
  inside someone else's platform. This is a brand/trust call as much as a
  routing one, and the brief is explicit that trust and professionalism
  are the top priority of the public-facing experience.
- A path prefix would need to be threaded through every pre-auth route by
  hand; a subdomain is resolved once, in one piece of middleware, before
  routing even happens.
- Operational costs, accepted knowingly rather than overlooked:
  wildcard DNS + a wildcard TLS cert for the platform domain (a wildcard
  cert can only be issued via a DNS-01 ACME challenge, since HTTP-01
  can't prove ownership of an entire subdomain space — this is a
  concrete provisioning step to plan for, not just "get a cert"); local dev
  relies on `*.localhost` resolving to `127.0.0.1` (works out of the box in
  current browsers/Node, no hosts-file editing needed); preview/staging
  deploy environments (e.g. ephemeral PR preview URLs) need their own
  subdomain strategy worked out separately — flagged, not solved here.
  Custom domains per school (`www.prestige.edu` via CNAME, mapped to a
  future `School.customDomain` column) are an explicitly deferred
  enhancement, not built now.

**Implementation shape:** a `resolveSchoolFromHost` middleware runs only in
front of the small pre-auth route set, extracts the subdomain from
`req.headers.host`, looks up `School.findFirst({ where: { code:
subdomain, status: 'Active' } })`, 404s on no match, and populates a
`requestSchoolContext`. Critically, this is the *same* context object the
authenticated-path Prisma extension (section on tenant scoping above)
reads `schoolId` from — populated either from the JWT (authenticated
routes) or from the Host header (this pre-auth handful) — so there is one
tenant-scoping mechanism with two population sources, never two forked
scoping code paths. Full middleware design belongs in Volume 3.

---

## 1. Auth

| Method | Path | Purpose | Roles | Notes |
|---|---|---|---|---|
| POST | /auth/register | Create a User (identity only, no school role yet) | Public | Used by a parent starting an application without an existing account |
| POST | /auth/login | Authenticate, issue access + refresh token | Public | |
| POST | /auth/refresh | Exchange refresh token for new access token | Public (holder of a valid refresh token) | |
| POST | /auth/logout | Revoke current refresh token | Self | |
| GET | /auth/me | Current identity + all UserSchool memberships/roles | Self | Drives the school-switcher UI if >1 membership |
| POST | /auth/select-school | Resolve/set the active-school context for this session | Self | Required before any tenant-scoped route works if the user has >1 membership; returns a token carrying the resolved schoolId |
| POST | /auth/activate | Claim an ActivationToken: set password, create User, link Student.userId | Public (holder of a valid single-use token) | Serves both activation triggers (new Grade 8-12 admission, Grade 7→8 promotion) |
| POST | /auth/forgot-password | Request a password reset email | Public | |
| POST | /auth/reset-password | Complete a password reset with a token | Public (holder of a valid reset token) | |
| PATCH | /me/profile | Edit own User identity fields (name, phone) | Self (any role) | Generic identity edit, not role-specific |
| PATCH | /me/password | Change own password | Self (any role) | Requires current password in the body — distinct from forgot/reset, which is unauthenticated and token-based; this one assumes a logged-in session and re-verifies the existing credential |

**Flag:** no `PlatformAdmin` role exists in the four defined roles — creating
a brand-new `School` tenant itself has no route in this map and is assumed
to be an out-of-band/platform-operator action (seed script or an internal
tool), not a public API surface. Confirm this is correct before Volume 3,
since if self-service school onboarding is ever wanted, it needs its own
role and route family.

---

## 2. Admissions / Applications (public-facing multi-step form + admin review)

| Method | Path | Purpose | Roles | Notes |
|---|---|---|---|---|
| GET | /grades | List grades (for the "grade applying for" step) | Public | schoolId resolved from the subdomain via `resolveSchoolFromHost` — see tenant-resolution note above |
| GET | /grades/:id/subjects | Subjects offered for a grade (drives "select subjects needing assistance") | Public | Same subdomain resolution as above |
| POST | /applications | Create a draft application (Step 1: student info) | Public / Self | schoolId from subdomain; submittedByUserId set if caller is authenticated, else null |
| PATCH | /applications/:id | Update draft (steps 1-2 edits, parent info) | Public (owner via token) / Self / Admin | Draft ownership pre-login tracked via a short-lived edit token, not just a User row |
| POST | /applications/:id/parents | Add a parent info block (Step 2) | Public / Self | |
| PATCH | /applications/:id/parents/:parentId | Edit a parent info block | Public / Self | |
| POST | /applications/:id/subjects | Set subjects needing assistance (Step 1) | Public / Self | |
| POST | /applications/:id/documents | Upload a document (Step 3: learner ID / parent ID / report / other) | Public / Self | Delegates to Files (section 10) then links via ApplicationDocument |
| DELETE | /applications/:id/documents/:documentId | Remove an uploaded document before submission | Public / Self | |
| GET | /applications/:id | View full application (Step 4 review) | Public (owner) / Self / Admin | |
| POST | /applications/:id/submit | Finalize steps 1-4, lock editing, move to awaiting-payment | Public / Self | |
| POST | /applications/:id/payment/paystack/initialize | Step 5: start a Paystack checkout for the registration fee | Public / Self | Returns a Paystack session/redirect, never touches card data |
| POST | /applications/:id/payment/eft-proof | Upload proof of EFT payment in lieu of Paystack | Public / Self | Creates a Payment(provider=EFT, status=Pending) + proof File |
| GET | /applications (admin) | List/search applications (filter by status, grade, date) | Admin | |
| PATCH | /applications/:id/status | Transition status (Approve/Reject/Archive/etc.) | Admin | Approve triggers Student + StudentEnrollment creation and an ActivationToken if Grade 8-12 |
| POST | /applications/:id/notes | Add an admin note | Admin | |
| GET | /applications/:id/notes | List admin notes | Admin | |
| GET | /applications/:id/status-history | View the application timeline | Admin | |

---

## 3. Students

| Method | Path | Purpose | Roles | Notes |
|---|---|---|---|---|
| GET | /students | List/search students | Admin, Teacher (own-grade/subject only) | |
| GET | /students/:id | View a student profile | Admin, Teacher (scoped), Parent (own child), Self | |
| PATCH | /students/:id | Edit student profile fields | Admin | |
| GET | /students/:id/enrollments | Enrollment history across years | Admin, Parent (own child), Self | |
| POST | /students/:id/enrollments | Create a new-year enrollment | Admin | |
| PATCH | /students/:id/enrollments/:enrollmentId | Change enrollment status (Suspend/Withdraw/etc.) | Admin | |
| POST | /students/promote/bulk | Trigger year-end bulk promotion | Admin | Enqueues a background job, one task per student — never a synchronous loop over the request; see phase-plan notes |
| GET | /students/promote/bulk/:jobId | Check bulk-promotion job progress | Admin | |
| POST | /students/:id/activation/resend | Re-issue an ActivationToken (revokes any prior Pending one) | Admin | |
| GET | /students/:id/portal-access-status | Read-only computed check (approved + paid + active enrollment + activated) | Admin, Parent (own child) | Surfaces the *derived* eligibility described in the schema — never a stored flag |
| GET | /students/:id/parents | List guardians linked to this student | Admin | |
| POST | /students/:id/parents | Link a guardian (add a second guardian) | Admin | Accepts either an existing `parentId` or new parent contact details (creates User+Parent inline) — dual-mode to avoid duplicate Parent rows for someone already in the system; look up by email first |
| PATCH | /students/:id/parents/:parentStudentId | Correct the relationship type | Admin | |
| DELETE | /students/:id/parents/:parentStudentId | Remove a guardian's access (e.g. after a custody change) | Admin | Soft-deletes the ParentStudent row (sets deletedAt/deletedBy) — never a hard delete. Who used to have access to a student's records is exactly the kind of history a school needs to retain for safeguarding/custody-dispute purposes |

---

## 4. Parents

| Method | Path | Purpose | Roles | Notes |
|---|---|---|---|---|
| GET | /parents | List/search parents | Admin | |
| GET | /parents/:id | View a parent profile | Admin, Self | |
| PATCH | /parents/:id | Edit parent profile (occupation/address — name/email/phone live on User) | Admin, Self | |
| GET | /parents/:id/children | List linked students + relationship | Admin, Self | |

---

## 5. Academic Structure — Academic Years, Grades, Subjects, GradeSubject, Classes

| Method | Path | Purpose | Roles | Notes |
|---|---|---|---|---|
| GET | /academic-years | List academic years | Admin, Teacher, Parent, Student | |
| POST | /academic-years | Create a new academic year | Admin | |
| PATCH | /academic-years/:id | Edit year dates/status | Admin | |
| POST | /academic-years/:id/set-default | Mark as the school's default year | Admin | |
| GET | /grades | List grades | Admin, Teacher, Parent, Student | |
| POST | /grades | Create a grade | Admin | |
| PATCH | /grades/:id | Edit a grade (name; `level` change is high-risk — see notes) | Admin | Changing `level` after enrollments exist could corrupt the Grade-7→8 activation trigger's comparison logic — flag for a confirmation step in the UI, not just a raw PATCH |
| GET | /subjects | List subjects | Admin, Teacher, Parent, Student | |
| POST | /subjects | Create a subject | Admin | |
| PATCH | /subjects/:id | Edit a subject | Admin | |
| GET | /grades/:id/subjects | Subjects offered for a grade, for a given academic year | Admin, Teacher, Parent, Student, Public (admissions form — see section 2) | |
| POST | /grades/:id/subjects | Add a GradeSubject offering for an academic year | Admin | |
| DELETE | /grade-subjects/:id | Remove an offering | Admin | |
| GET | /classes | List classes | Admin, Teacher | |
| POST | /classes | Create a class | Admin | |
| PATCH | /classes/:id | Edit a class | Admin | |

---

## 6. Teachers & Assignments

| Method | Path | Purpose | Roles | Notes |
|---|---|---|---|---|
| GET | /teachers | List Users with a Teacher UserSchool role | Admin | |
| POST | /teachers/invite | Invite a new teacher (creates User if needed + UserSchool role=Teacher) | Admin | |
| PATCH | /teachers/:userSchoolId | Change a teacher's UserSchool status | Admin | |
| GET | /teachers/:id/assignments | List a teacher's (grade, subject, year) assignments | Admin, Self (Teacher) | |
| POST | /teacher-assignments | Assign a teacher to a (grade, subject, year) | Admin | Explicit pairs only — never a Grade×Subject cross-product |
| DELETE | /teacher-assignments/:id | Remove an assignment | Admin | |

---

## 7. Homework & Corrections

| Method | Path | Purpose | Roles | Notes |
|---|---|---|---|---|
| GET | /homework | List homework | Teacher (own assignments), Parent/Student (own enrollment's grade+subject), Admin (all) | Visibility computed via the caller's current Active StudentEnrollment, not a stored per-student row |
| POST | /homework | Upload homework (grade, subject, PDF via a prior /files upload) | Teacher | Must own the referenced TeacherAssignment |
| GET | /homework/:id | View a homework item | Teacher, Parent/Student (in scope), Admin | |
| PATCH | /homework/:id | Edit title/description or replace the file | Teacher (owner) | |
| DELETE | /homework/:id | Retract (soft delete) | Teacher (owner), Admin | Triggers no new notification; retraction is silent by default — flag if a "retraction" notice is wanted |
| POST | /homework/:id/corrections | Upload a correction memo | Teacher (owner) | Replaces any existing correction for this homework (see HomeworkCorrection's one-per-homework assumption in the schema) |
| GET | /homework/:id/corrections | View the correction memo | Teacher, Parent/Student (in scope), Admin | |
| DELETE | /homework/:id/corrections | Retract a correction | Teacher (owner), Admin | |

---

## 8. Announcements & Events

| Method | Path | Purpose | Roles | Notes |
|---|---|---|---|---|
| GET | /announcements | List announcements visible to the caller | Admin, Teacher, Parent, Student | Filtered server-side by audience (whole-school / caller's grade / subject / class) |
| POST | /announcements | Create an announcement | Teacher, Admin | |
| GET | /announcements/:id | View one | Admin, Teacher, Parent, Student (if targeted) | |
| PATCH | /announcements/:id | Edit | Teacher (author), Admin | |
| DELETE | /announcements/:id | Retract | Teacher (author), Admin | |
| GET | /events | List events visible to the caller | Admin, Teacher, Parent, Student | Same audience filtering as announcements |
| POST | /events | Create an event | Teacher, Admin | |
| GET | /events/:id | View one | Admin, Teacher, Parent, Student (if targeted) | |
| PATCH | /events/:id | Edit | Teacher (author), Admin | |
| DELETE | /events/:id | Cancel/retract | Teacher (author), Admin | |
| POST | /events/:id/attachments | Attach a file | Teacher (author), Admin | |
| DELETE | /events/:id/attachments/:fileId | Remove an attachment | Teacher (author), Admin | |

---

## 9. Financial — Invoices & Payments

| Method | Path | Purpose | Roles | Notes |
|---|---|---|---|---|
| GET | /invoices | List invoices | Admin (all), Parent (own children) | |
| POST | /invoices | Create a manual invoice (e.g. Monthly, Other) | Admin | |
| GET | /invoices/:id | View one | Admin, Parent (own child) | |
| PATCH | /invoices/:id | Edit amount/due date/status (e.g. Waive) | Admin | Never edits a Payment — status changes on the invoice only |
| GET | /invoices/:id/payments | List payment attempts for an invoice | Admin, Parent (own child) | |
| POST | /invoices/:id/payments/paystack/initialize | Start a Paystack checkout for this invoice | Parent | |
| POST | /invoices/:id/payments/eft-proof | Upload proof of EFT payment | Parent | |
| POST | /payments/paystack/webhook | Paystack payment-event callback | System | **Must be idempotent.** Providers redeliver webhook events at-least-once, so before any Invoice/Payment mutation, check whether this `providerReference` has already been applied (i.e. a Payment row for this reference already has a terminal status such as Success/Failed) — if so, no-op and return 200 rather than reprocessing. Verified via Paystack webhook signature, not a JWT; the only route in this map that is intentionally cross-tenant at the transport layer (Paystack doesn't know our tenant model) — must resolve schoolId/invoiceId from the payload itself, not from any caller-asserted context |
| PATCH | /payments/:id/eft/review | Admin approves/rejects an EFT proof of payment | Admin | |

**Resolved — fees are always the parent's responsibility, never the
student's, regardless of grade.** A Grade 8-12 student never initiates or
completes a payment themselves; there is no "policy allows student
payment" branch. This matches the brief itself (its Payments section only
ever describes *parents* paying) and the brief's own portal content lists:
Parent Portal explicitly includes "Fee status" and "Payment history";
Student Portal's list (Homework, Corrections, Subjects, Announcements,
Events, Calendar, Downloads, Profile) does not mention fees/payments at
all. Fee/invoice visibility and payment-initiation are therefore
Admin/Parent-only, full stop — a Student role has no route to view or pay
an invoice in this map. If a school later wants older students to see
(read-only) their own fee status, that's a deliberate scope addition to
revisit, not a default.

---

## 10. Notifications

| Method | Path | Purpose | Roles | Notes |
|---|---|---|---|---|
| GET | /notifications | List the caller's own received notifications | Self (any role) | |
| PATCH | /notifications/:id/read | Mark an in-app notification as read | Self (owner) | |
| GET | /notifications (admin) | List all notifications for the school (delivery audit) | Admin | |
| POST | /notifications/:id/retry | Manually retry a Failed notification | Admin | |

Sending itself has no public "compose and send" endpoint — notifications
are always a side effect of a domain event (application approved, homework
posted, correction uploaded, announcement/event created, fee reminder cron)
handled by internal services, per the schema's "never fire-and-forget"
requirement.

---

## 11. Files

| Method | Path | Purpose | Roles | Notes |
|---|---|---|---|---|
| POST | /files | Upload a file, get back a fileId | Any authenticated role, Public (admissions flow only) | Storage is Supabase Storage, private by default; this endpoint stores metadata + proxies/authorizes the upload |
| GET | /files/:id/download-url | Get a short-lived signed URL to the actual file | Whichever role is authorized for the *owning* record | **Flag:** File is generic/shared (ApplicationDocument, Homework, HomeworkCorrection, EventAttachment, Payment proof, School logo all point to it) — authorization is NOT "do you own this File row," it's "are you authorized for the specific entity this file is attached to." That check has to be written per attachment type, not once generically. |

---

## 12. Admin — Users, Roles, School, Settings, Audit, Reports

| Method | Path | Purpose | Roles | Notes |
|---|---|---|---|---|
| GET | /users | List all UserSchool memberships at this school | Admin | |
| POST | /users/invite | Invite a new user (any role) to this school | Admin | |
| PATCH | /users/:userSchoolId | Change role/status of a membership | Admin | |
| DELETE | /users/:userSchoolId | Revoke access (soft-delete the UserSchool row) | Admin | |
| GET | /school | View this school's profile | Admin, Teacher, Parent, Student | |
| PATCH | /school | Edit school profile (name, logo, contact info) | Admin | `code` is intentionally NOT editable through this route once any Student references it — see schema's immutability trigger note |
| GET | /school-settings | View configurable policy flags (feePolicyBlocksAccess, etc.) | Admin | |
| PATCH | /school-settings | Edit configurable policy flags | Admin | |
| GET | /audit-logs | List/search audit trail | Admin | |
| GET | /reports/admissions | Admissions funnel / status breakdown | Admin | Computed view over Application + ApplicationStatusHistory, not a stored table |
| GET | /reports/payments | Payment/fee collection summary | Admin | Computed view over Invoice + Payment |
| GET | /reports/enrollment | Enrollment counts by grade/year | Admin | Computed view over StudentEnrollment |

**Flag:** the brief's Admin Portal nav lists a generic "Reports" item without
specifying which reports — the three above are a reasonable starting set
inferred from the data model (admissions funnel, fee collection, enrollment
counts), not an exhaustive list. Confirm scope before implementation.

---

## Open questions carried from this pass

1. Platform-level School provisioning has no route (see section 1) — confirm it's out-of-band.
2. Draft-application ownership pre-login (edit token vs. requiring registration before Step 1) needs a concrete mechanism decided in Volume 3.
3. File authorization (section 11) must be implemented per-attachment-type; flagging so it isn't built as a single generic "owns this file" check.
4. Grade.level edits after enrollments exist (section 5) are risky for the activation trigger and probably deserve a guard/confirmation, not a plain PATCH.
5. "Reports" scope (section 12) is inferred, not specified by the brief — confirm before building.
6. Preview/staging deploy environments need their own subdomain strategy for the pre-auth tenant-resolution middleware (section: Tenant resolution) — not solved in this pass.
7. Custom domain mapping per school (e.g. `www.prestige.edu` via CNAME) is a deferred enhancement, not modeled now — would need a future `School.customDomain` column.

## Resolved this pass (previously open)

- Pre-auth tenant resolution: subdomain-based (`{schoolCode}.<platform-domain>`) via Host-header middleware, unified with the same request-context object the authenticated-path Prisma extension reads from.
- ParentStudent management: Admin-only routes added under section 3 (Students), independent of the application flow; removal is a soft delete, preserving custody/access history.
- Self-service password change: `PATCH /me/password` added (section 1), distinct from the unauthenticated forgot/reset flow.
- Paystack webhook idempotency: explicit requirement documented on the webhook route (section 9).
- Student fee payment: resolved to Parent-only, always, regardless of grade — Students have no read or write access to invoices/payments in this map.
