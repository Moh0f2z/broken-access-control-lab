# Course Roadmap

A progressive course, not a collection of articles. Durations assume a guided
class with live demonstration and discussion; self-study may take longer.

## Part 0 — Setup (30 minutes)

- Install Node.js 18+, run `npm install`, start both apps.
- Read the repository README and `educational-content/README.md`.
- Verify `http://localhost:3000` and `http://localhost:3001`.
- Learn the demo accounts: Alice 10, Bob 9, Charlie 1.
- **Outcome:** a working local lab and a safe reset procedure.

## Part I — Beginner fundamentals

| # | Lesson | Prerequisite | Duration | Lab | Outcome |
| --- | --- | --- | --- | --- | --- |
| L1.1 | Introduction to web application security | none | 90 min | Browser UI, `/api/health` | Read HTTP requests/responses, use dev tools |
| L1.2 | Authentication vs authorization | L1.1 | 120 min | `/login`, `/api/session` | Distinguish identity from policy |
| L1.3 | Access control models | L1.2 | 150 min | modules 01, 08, 11 | Choose and critique DAC/MAC/RBAC/ABAC/ReBAC/ownership/tenancy |
| L1.4 | Understanding broken access control | L1.3 | 120 min | modules 01, 03, 08 | Recognize missing/inconsistent checks and escalation |
| L1.5 | IDOR and BOLA from zero | L1.4 | 120 min | module 01 | Explain and fix basic object-level BOLA |
| L1.6 | HTTP requests for security testing | L1.1, L1.5 | 120 min | all modules | Annotate every request input and its security role |

**Part I outcome:** the student can explain why authentication is not
authorization, read a raw request, and identify the object and policy in a
simple API.

## Part II — Language and method

| # | Lesson | Prerequisite | Duration | Lab | Outcome |
| --- | --- | --- | --- | --- | --- |
| JS | JavaScript security fundamentals | L1.6 | 240 min | modules 05, 09 | Predict coercion, parsing, and async behavior |
| RA | Practical request analysis handbook | L1.5, JS | 180 min | all modules | Run a two-account, one-variable test and document evidence |

**Part II outcome:** the student can explain *why* a parser or type mismatch
changes an authorization decision, and can execute a repeatable manual test.

## Part III — Intermediate authorization testing

| # | Lesson | Prerequisite | Duration | Lab | Outcome |
| --- | --- | --- | --- | --- | --- |
| L2.1 | Basic IDOR/BOLA testing | L1.5, RA | 90 min | 01 | Test object, list, nested, and write routes |
| L2.2 | Path normalization | L1.6, RA | 60 min | 02 | Test trailing-slash variants |
| L2.3 | Double slash and URL parsing | L2.2 | 60 min | 02 | Test normalization order and WAF gaps |
| L2.4 | API version downgrade | L2.1 | 60 min | 03 | Enumerate and test legacy versions |
| L2.5 | Subpath and endpoint variants | L2.1 | 60 min | 03 | Find sibling routes that leak the same object |
| L2.6 | Multi-ID and filter authorization | L2.1 | 75 min | 01 | Test collection scope and all-or-nothing policy |
| L2.7 | Type confusion | JS, L2.1 | 75 min | 05 | Test numeric patterns, fallbacks, and coercion |
| L2.8 | Leading zeros and alternate IDs | JS, L2.7 | 60 min | 05, 03 | Reason about canonical identifiers |
| L2.9 | URL encoding and decoding | L1.6, L2.2 | 60 min | 02 | Test single/double decoding |
| L2.10 | Null bytes and parser differences | L2.9 | 60 min | 02 | Test control-character truncation |
| L2.11 | Header-based routing | L1.6, L2.3 | 75 min | 07 | Identify proxy trust and rewrite order |
| L2.12 | HTTP parameter pollution | JS, L2.6 | 75 min | 04 | Test duplicate parameters and canonicalization |
| L2.13 | JSON parameter pollution | JS, L2.12 | 75 min | 09 | Test raw-vs-parsed duplicates |
| L2.14 | Extension-based routes | L2.5 | 45 min | 03 | Test `.json`/`.xml` route variants |
| L2.15 | HTTP method switching | L1.6, L2.1 | 75 min | 06 | Test every method on destructive handlers |
| L2.16 | MFLAC | L1.2, L1.4 | 75 min | 08 | Test function-level roles and path mismatches |
| L2.17 | Arrays and nested objects | JS, L2.7 | 60 min | 05 | Test shape confusion and truthiness |
| L2.18 | Wildcards and unexpected IDs | L2.3 | 45 min | 02, 05 | Test free-form resolvers |
| L2.19 | Parent-child authorization | L2.1 | 60 min | 01 | Test both edges of a nested resource |
| L2.20 | Cross-tenant authorization | L1.3, L2.1 | 75 min | 11, 01 | Test tenant and aggregate boundaries |
| L2.21 | Mass assignment | JS, L1.2 | 75 min | 10 | Test field-level write authorization |

**Part III outcome:** given a new API, the student can enumerate route variants,
identify parser and policy mismatches, and prove object-level impact with two
controlled accounts.

## Part IV — Advanced business logic

| # | Lesson | Prerequisite | Duration | Lab | Outcome |
| --- | --- | --- | --- | --- | --- |
| L3.1 | Business logic fundamentals | Part III | 90 min | 10 | Write invariants and precondition tables |
| L3.2 | Workflow bypass | L3.1 | 60 min | 10 | Test skipped steps |
| L3.3 | State machine manipulation | L3.2 | 75 min | 10 | Model transitions and illegal jumps |
| L3.4 | Price manipulation | L3.1 | 75 min | 10 | Recompute money from trusted data |
| L3.5 | Discount and coupon logic | L3.4 | 75 min | 10 (pricing) | Test usage, stacking, eligibility |
| L3.6 | Quantity manipulation | L3.4 | 60 min | 10 | Test ranges, signs, fractions, stock |
| L3.7 | Negative and unexpected values | JS, L3.4 | 60 min | 10 | Define and enforce domains |
| L3.8 | Unauthorized role assignment | L1.2, L3.1 | 75 min | 10 | Protect privileged role writes |
| L3.9 | Privilege escalation via logic | L3.8 | 75 min | 10, 11 | Compose scoped roles across features |
| L3.10 | Ownership manipulation | L2.1, L3.1 | 60 min | 10 | Test transfer and share flows |
| L3.11 | Race conditions | JS async, L3.1 | 90 min | 10 | Identify check/await/act windows |
| L3.12 | TOCTOU | L3.11 | 75 min | 10 | Bind check and use atomically |
| L3.13 | Double spending | L3.11, L3.12 | 75 min | 10 | Enforce atomic, idempotent value transfer |
| L3.14 | Quota and rate limits | L3.1 | 45 min | 10 | Enforce limits server-side |
| L3.15 | Multi-step transaction bypass | L3.2, L3.3 | 75 min | 10 | Bind steps and verify payment |
| L3.16 | Cross-feature authorization | L2.20, L3.9 | 75 min | 10, 11 | Apply one policy to aggregates/exports |
| L3.17 | Chaining flaws (capstone) | all above | 120 min | 11 + 10 | Chain and break an end-to-end attack |

**Part IV outcome:** the student can analyze a business flow, state the
invariants, test concurrency and sequencing, and produce a remediation that
addresses the root cause rather than one payload.

## Final assessment

- Written exam: 60 minutes, closed book, short answers and code review.
- Practical exam: 90 minutes, two accounts, one new endpoint set, written report.
- Capstone presentation: 10 minutes, chain, impact, root cause, fix.

Passing requires correct policy statements, reproducible evidence, and a fix
that survives the original test.

## Suggested calendar

- **Two-week intensive:** 6 hours/day, Part I days 1–3, Part II days 4–5,
  Part III days 6–8, Part IV days 9–10, assessment day 11.
- **Eight-week evening course:** one Level 1 chapter and one Level 2 chapter per
  week, JavaScript in week 2, Level 3 in weeks 6–8.
- **Self-study:** follow the order, do every practical exercise, and do not
  read the answer key until you have written your own answer.
