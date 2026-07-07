# Project Folder Structure

Companion to `prisma/schema.prisma`, `docs/api-route-map.md`,
`docs/volume-3-auth-rbac.md`, and `docs/phase-plan.md`. This describes the
**target** structure the phase plan builds toward — it is a design
document, not a scaffold; folders/files below get created as their
corresponding phase actually lands, not all at once now.

**Language decision (asked, not assumed): plain JavaScript, not
TypeScript.** Matches the brief's literal tech-stack list and the current
`server.js` exactly — no new build step, no `tsconfig.json`. The cost
named when asking that question (no compile-time type safety) is
partially offset, not eliminated, by JSDoc type annotations on Prisma
Client usage (`/** @type {import('@prisma/client').PrismaClient} */`),
which gives real editor autocomplete in VS Code with zero build step —
worth doing consistently, covered in the conventions section below.

---

## Top-level layout

```
school-website/
├── .github/workflows/       # CI (exists)
├── docs/                    # exists — this file joins volume-2/3, route map, phase plan
├── prisma/
│   ├── schema.prisma        # exists
│   └── migrations/          # created by Phase 1's first `prisma migrate dev`
├── scripts/                 # one-off operational scripts, run manually, not part of the app
│   └── provisionSchool.js   # Phase 1 — the out-of-band school-provisioning script (Volume 3 §5)
├── src/                     # the NEW backend — see "Backend layout" below
├── web/                     # the NEW frontend static assets — see "Frontend layout" below
├── server.js                # LEGACY entry point — untouched, still the SQLite app, through Phase 14
├── public/                  # LEGACY static site — untouched through Phase 14 (see cutover note)
├── uploads/                 # LEGACY local file storage — superseded by Supabase Storage from Phase 3
├── db.sqlite                # LEGACY — superseded by Postgres from Phase 1
├── package.json
├── .env                     # gitignored, exists
├── .env.example             # NEW — add in Phase 1, names only, no real values
└── CLAUDE.md                # exists — update once Phase 1 lands and the new entry point is real
```

**Why `src/` and `web/` sit alongside the legacy files instead of
replacing them immediately:** the phase plan's own cutover section
requires the old site to keep serving real traffic through Phase 5 (and
in practice, through Phase 14 for the marketing pages specifically, since
that's Phase 15's job). Two live systems in one repo, cleanly separated by
folder, is simpler than juggling two repos or two branches during a
multi-month build — `server.js` (legacy) and `src/` (new) never import
from each other, so there's no coupling risk in having them coexist.

---

## Backend layout (`src/`)

```
src/
├── server.js                    # NEW entry point (thin — starts the HTTP server, imports app.js)
├── app.js                       # Express app assembly: middleware, route mounting — no listen() here
├── config/
│   └── env.js                   # loads + validates required env vars at boot; fails fast if one's missing
├── db/
│   └── prismaClient.js          # THE singleton Prisma Client — see "the one rule" below
├── middleware/
│   ├── auth.js                  # JWT verification + tokensValidAfter/UserSchool.updatedAt freshness check (Volume 3 §1.5)
│   ├── tenantContext.js         # resolves active-school context — from JWT (authenticated routes) or Host header (the pre-auth admissions routes) — Volume 3's unified-context design
│   ├── rateLimiter.js           # per-route limiters — login lockout is its own instance, not shared with /admin's (Volume 3 §3.2)
│   └── errorHandler.js          # maps src/lib/errors.js classes to HTTP responses, one place
├── policies/                    # role-based ROW scoping (Volume 3 §2.1) — deliberately separate from prismaClient.js
│   ├── studentAccess.js         # e.g. scopeStudentQuery(ctx) — Parent→own children via ParentStudent, Teacher→own assignments
│   ├── invoiceAccess.js
│   └── ...                      # one per resource that needs row-scoping beyond plain tenant scoping
├── modules/                     # one folder per resource, mirrors docs/api-route-map.md's sections
│   ├── auth/
│   │   ├── auth.routes.js
│   │   ├── auth.service.js      # login, refresh rotation + reuse detection, logout, lockout, password reset, invite-accept, activation
│   │   └── auth.validators.js   # Zod schemas
│   ├── schools/                 # School, SchoolSettings
│   ├── academics/                # AcademicYear, Grade, Subject, GradeSubject, Class
│   ├── admissions/                # Application + child tables, ApplicationEditToken
│   ├── students/                   # Student, StudentEnrollment, ParentStudent management
│   ├── parents/                     # Parent
│   ├── teachers/                     # TeacherAssignment, invite-based onboarding
│   ├── homework/                      # Homework, HomeworkCorrection
│   ├── resources/                      # the "Downloads" Resource model
│   ├── announcements/
│   ├── events/
│   ├── payments/                        # Invoice, Payment, Paystack webhook, FeeSchedule
│   ├── notifications/                    # Notification records + NotificationService (chooses a provider — see below)
│   ├── files/                              # File metadata + Supabase Storage calls
│   ├── users/                               # UserSchool admin management, /me/profile, /me/password
│   ├── reports/                              # the 3 read-only aggregation reports — no owned table
│   └── auditLog/                              # GET /audit-logs + the write-side helper other modules call
├── events/                       # the domain EventEmitter — introduced Phase 4, per the phase plan
│   ├── eventBus.js               # the shared EventEmitter instance — nothing heavier, no broker/queue
│   └── listeners/
│       ├── onPaymentSucceeded.js  # update Invoice/Application status, queue confirmation email + SMS
│       ├── onApplicationApproved.js # create Student/Enrollment/ParentStudent, fire ActivationToken
│       └── ...
├── jobs/                          # background jobs — Phase 12/13
│   ├── scheduler.js                # node-cron registration, one place
│   ├── bulkPromotion.job.js          # DB-backed queue worker (Phase 12) — deliberately not Redis/BullMQ, see Volume 3's tokensValidAfter reasoning applied the same way here
│   └── monthlyInvoices.job.js          # generation (FeeSchedule → Invoice) + reminder send (Phase 13)
├── providers/                      # swappable third-party adapters — infrastructure, not domain logic
│   ├── payments/paystack.js
│   ├── notifications/
│   │   ├── logStub.js                # Phase 4-5: writes to a log / Notification row with a simulated status
│   │   ├── resend.js                  # wired in Phase 6
│   │   └── smsPortal.js                # wired in Phase 6
│   └── storage/supabaseStorage.js
└── lib/                              # generic helpers, not tied to one domain
    ├── id.js                          # uuidv7 generation — Volume 2 cross-cutting note #1's app-side fallback
    ├── singleUseToken.js              # shared hash/expiry/atomic-claim helper — see "one rule" below
    ├── logger.js                       # Pino, per the brief's stack
    └── errors.js                        # NotFoundError, ForbiddenError, ValidationError, etc.
```

### The one rule that matters most here: never import `@prisma/client` directly in a module

Every module imports the extended client from `src/db/prismaClient.js`,
never `new PrismaClient()` on its own. This is what makes the Volume 2/3
tenant-isolation decision (a Prisma Client extension that injects
`schoolId` automatically) actually hold structurally — if a module could
construct its own plain client, the whole "can't be forgotten at a call
site" property Volume 2 chose this mechanism *for* would quietly stop
being true. One singleton, one import path, no exceptions.

**Lint-enforced, not just documented.** `eslint.config.js`'s
`no-restricted-modules` rule blocks `require("@prisma/client")` anywhere
outside `src/db/prismaClient.js` (the one designated override) — a
`require()` call outside that file fails `npm run lint` with a message
pointing at this document. Verified against both cases before adding it
to this repo: a violation elsewhere is flagged; the same `require()`
inside `src/db/prismaClient.js` itself is exempt. Since the rule targets
`require()` specifically (`no-restricted-imports` covers ES module
`import`/`export`, which this CommonJS codebase doesn't use), this is
`no-restricted-modules`, not the more commonly-referenced
`no-restricted-imports`.

### Why `policies/` is a separate folder from `db/prismaClient.js`

Directly reflects the Volume 3 §2.1 decision: tenant (`schoolId`) scoping
lives in the Prisma extension (uniform, zero exceptions, safe to be
generic); role-based row scoping (Parent→own children, Teacher→own
assignments) lives in named, per-resource, testable functions instead —
this folder is where those functions live, imported by whichever
module(s) need them (e.g. `studentAccess.js` is used by both
`modules/students` and `modules/homework`, since both need "is this
student visible to this caller").

**Contract every function in this folder must follow: pure, no
request/response coupling.** Signature is always
`(callerContext, resourceIdentifiers) → boolean | Prisma where-fragment`
— never `(req, res)`, never reaching into Express, never calling
`prismaClient.js` itself to go fetch something first. `callerContext` is
a plain object (`{ userId, schoolId, role, ... }` — the same shape
`middleware/auth.js` attaches to a request, but the policy function never
knows it came from a request). Concretely:

```js
// src/policies/studentAccess.js
function canViewStudent(callerContext, studentId) { ... }   // → boolean, single-record check
function scopeStudentsWhere(callerContext) { ... }          // → a Prisma `where` fragment, for list queries
```

This is what makes them: (1) unit-testable with plain input/output
assertions — no Express app, no HTTP mocking, no database required for
the boolean-check functions; (2) reusable outside a request entirely —
`jobs/bulkPromotion.job.js` (Phase 12) needs the same "is this enrollment
eligible" logic a route handler would use, with no request in sight; (3)
composable — a service can call two policy functions and combine them
(e.g. `canViewStudent` AND `hasActiveEnrollment`) without either knowing
about the other.

### Why routes and controllers are one file, not two, and there's no repository layer

Each module is 2 layers (`*.routes.js` → `*.service.js`), not 3.
`*.routes.js` does double duty as route definition and thin
controller (parses the request, calls the service, shapes the response);
services call `prismaClient.js` directly rather than through a separate
repository layer. A repository layer earns its cost when an ORM swap is a
real possibility — it isn't here, and adding one now would be exactly the
kind of abstraction-beyond-what's-needed this project's own conventions
warn against.

### Why `singleUseToken.js` is a shared lib, not four copies

`ActivationToken`, `PasswordResetToken`, `UserInviteToken`, and
`ApplicationEditToken` are all "hash it, set an expiry, atomically flip
Pending → Used" (Volume 3 designed all four to share this exact shape
deliberately). One helper (`hashToken`, `verifyAndClaim`, `revokePending`)
used by all four modules' services, instead of reimplementing the same
atomic claim logic four times with four chances to get the concurrency
detail wrong.

### Why notification providers are swappable adapters, not branches in the service

`modules/notifications/notification.service.js` calls whichever adapter
`src/providers/notifications/` currently exports (chosen by env config —
`logStub` for Phases 4-5, `resend`/`smsPortal` from Phase 6 on), rather
than an `if (isProd)` branch inside the service itself. This is what makes
the phase plan's "stub now, real provider later" distinction a one-line
config change at cutover time, not a code change to the service or its
callers.

---

## Frontend layout (`web/`)

```
web/
├── styles/
│   └── input.css              # Tailwind directives + custom layer — source file
├── assets/
│   ├── style.css               # Tailwind CLI build OUTPUT — gitignored, generated
│   └── app.js                    # shared behavior script, successor to the current public/assets/app.js pattern
├── marketing/                     # Phase 15 — Home/About/Academics/Contact/Gallery/News/Apply, replacing legacy public/pages
└── portal/                          # Phases 10-11 — one folder per role, each an aggregation view over multiple modules' data
    ├── admin/
    ├── teacher/
    ├── parent/
    └── student/
```

**Even with "no JS build step" decided for the backend, Tailwind still
needs its own small CLI build** (`npx tailwindcss -i web/styles/input.css
-o web/assets/style.css`) — this is CSS tooling, unrelated to the
TypeScript-vs-JavaScript decision, and unavoidable once Tailwind is in the
stack at all (the brief names it explicitly). It's a single-purpose,
one-command step, not a bundler/transpiler pipeline — worth being clear
that this isn't a backdoor reintroduction of build-step complexity the
language decision just avoided.

**Portal pages are aggregation views, not a mirror of `src/modules/`** —
e.g. the Parent Portal dashboard (Phase 10) calls into
homework/invoices/announcements/notifications all at once, matching how
the phase plan describes those phases as "assembly," not new backend
work.

---

## "Shared types," resolved for a plain-JavaScript, non-SPA stack

The original ask for this document named "shared types" as something to
address. With no compiled frontend, there is no literal type system to
share *into* — the honest answer is that this concern is met a different
way here:

- **Zod schemas** (`*.validators.js` per module) are the single source of
  truth for request/response shape, living entirely server-side. The
  frontend does its own light-touch validation (already the pattern in
  the current `app.js`'s multi-step form), but the server is always the
  authority — client-side validation is a UX nicety, never trusted as a
  security boundary, consistent with every module's own service layer
  re-validating regardless of what the client sent.
- **JSDoc + Prisma Client's generated types** give real autocomplete on
  `prismaClient.js` calls in-editor without a build step — the practical
  substitute for "shared types" on the backend side, where it actually
  matters most (a 40-model, still-growing schema).

---

## Legacy coexistence and cutover, made concrete

- `package.json`'s `start` script keeps pointing at root `server.js`
  (legacy) through Phase 14 — that's genuinely what's serving real
  traffic during parallel run, per the phase plan.
- A `dev:new` script (`node src/server.js` or `nodemon src/server.js`)
  runs the new system in parallel during development from Phase 1 onward
  — two separate processes/ports locally, never the same port
  simultaneously.
- At Phase 15 cutover: `start` gets repointed to `src/server.js`,
  `public/`/`server.js`/`uploads/`/`db.sqlite` move to an
  archive location (not deleted immediately, per the phase plan's 2-4
  week dormant-before-decommission window), and `web/` becomes the thing
  actually served.

---

## Testing — resolved: `node:test`

Recommend colocated `*.test.js` files next to what they test (e.g.
`src/modules/students/student.service.test.js`), not a parallel top-level
`tests/` tree that mirrors `src/` — colocation keeps a test from silently
drifting out of sync with the code it covers as the schema keeps growing
across 15 phases.

**Test runner: Node's built-in `node:test`, not Vitest or Jest.** No new
dependency, no config file, sufficient for this project's actual scale —
the same minimalism call already made for the tenant-scoping mechanism
(no Redis), the data-access layer (no repository pattern on top of
Prisma), and the background-job mechanism (no BullMQ). `npm test` now
runs `node --test`, verified against a zero-test-file repo (exits 0, "0
tests" — confirmed empirically, not just asserted) so CI/local runs stay
green until real test files start landing with Phase 1. `node --test`'s
default discovery already matches the `*.test.js` colocation convention
above with no extra glob configuration needed.

---

## `.env.example` — to add in Phase 1, names only

Not created now (no real Phase 1 implementation exists yet to derive
exact required variables from with confidence), but the shape is already
knowable from Volumes 1-3: `DATABASE_URL`, JWT signing key config,
`SUPABASE_*` (storage), `PAYSTACK_*`, `RESEND_*`, `SMSPORTAL_*`, plus the
existing legacy `ADMIN_USER`/`ADMIN_PASS`/`SMTP_*`/`PORT` retained for as
long as `server.js` (legacy) keeps running alongside it.
