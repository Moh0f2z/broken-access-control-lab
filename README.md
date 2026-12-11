# Broken Access Control & Business Logic Lab

A hands-on, locally hosted training environment for learning **Broken Access Control (BAC)**, **IDOR/BOLA**, **Missing Function Level Access Control (MFLAC)**, **authorization bypass techniques**, and **business logic vulnerabilities**.

The repository contains two complete Express.js applications that expose the **same routes**:

| Application | Port | Purpose |
|---|---:|---|
| `vulnerable-app` | 3000 | Deliberately insecure implementation used for demonstrations |
| `secure-app` | 3001 | Hardened reference implementation used for comparison |

Everything runs against **fictional, in-memory data**. There is no external service, no real user, and no outbound exploitation.

---

## Academy website

The complete curriculum is published as a static academy site:

**https://moh0f2z.github.io/broken-access-control-lab/**

The site is generated from the Markdown in this repository by
[`website/build.js`](website/build.js). The Markdown remains the source of truth.

```bash
npm run site:build   # generate site/ from the curriculum
npm run site:serve   # preview at http://127.0.0.1:4173
npm run site:check   # verify internal links and anchors
```

Pushes to `master` run the regression tests, build the site, check links, and
deploy through GitHub Pages (`.github/workflows/pages.yml`). The website is
static only: **the vulnerable Express applications are not deployed**. Run them
locally, as described below.

---

## Table of contents

- [Why this lab exists](#why-this-lab-exists)
- [Learning objectives](#learning-objectives)
- [Prerequisites](#prerequisites)
- [Installation](#installation)
- [Running the lab](#running-the-lab)
- [Screenshots](#screenshots)
- [Demo accounts and tokens](#demo-accounts-and-tokens)
- [Repository structure](#repository-structure)
- [Educational curriculum](#educational-curriculum)
- [Modules and lessons](#modules-and-lessons)
- [Difficulty levels](#difficulty-levels)
- [Running the tests](#running-the-tests)
- [Postman collection](#postman-collection)
- [Teaching path](#teaching-path)
- [How the two applications differ](#how-the-two-applications-differ)
- [Adding a new lesson](#adding-a-new-lesson)
- [Contributing](#contributing)
- [Legal and ethical disclaimer](#legal-and-ethical-disclaimer)

---

## Why this lab exists

Most access-control courses stop at "do not trust the client". That is true but incomplete. Real authorization bugs appear when two layers disagree about **which resource** is being addressed:

- the router thinks the path is `/users/9/`
- the middleware thinks it is `/users/9`
- the WAF thinks it is a public health check
- the JSON parser keeps the **last** duplicate key, while the validator read the **first**
- the legacy v1 handler never received the guard added to v5

This lab makes those disagreements visible, reproducible, and fixable. Each lesson follows the same structure:

1. the concept from zero,
2. the normal request and the expected authorization decision,
3. the vulnerable Express.js code,
4. a line-by-line explanation,
5. a local demonstration with real HTTP responses,
6. the root cause,
7. the corrected code,
8. a student exercise.

> **Safety:** this repository is for education only. Run it on `localhost`. Never deploy either application to a public network. The data is fictional and the vulnerabilities are intentional.

---

## Learning objectives

By the end of the lab, a student can:

- Explain the difference between authentication and authorization.
- Identify object-level (BOLA/IDOR) and function-level (MFLAC) authorization failures.
- Reproduce authorization inconsistencies caused by path normalization, route variants, API versions, duplicate parameters, type coercion, and proxy headers.
- Trace a request through Express middleware, routing, body parsing, and a controller.
- Explain why a check that runs on one representation of an identifier can fail on another.
- Identify business-logic flaws such as workflow bypass, price tampering, race conditions, and quota bypass.
- Write centralized, deny-by-default authorization middleware.
- Write regression tests that fail on the vulnerable version and pass on the secure version.

---

## Prerequisites

- **Node.js 18 or newer** (the lab uses the built-in `fetch` in helper scripts, but the apps themselves only need Express).
- **npm**.
- A terminal, `curl`, or the bundled web UI.
- Optional: Postman, Burp Suite, or another HTTP proxy for inspection.
- No database server is required. Data lives in memory and resets when the process restarts.

Check your version:

```bash
node --version
npm --version
```

---

## Installation

```bash
git clone <your-fork-url> broken-access-control-lab
cd broken-access-control-lab
npm install
```

The only runtime dependencies are `express` and `cookie-parser`. `jest` and `supertest` are development dependencies.

---

## Running the lab

### 1. Start the vulnerable application

```bash
npm start
# or
npm run start:vulnerable
```

Open <http://localhost:3000>.

### 2. Start the secure reference application

In a second terminal:

```bash
npm run start:secure
```

Open <http://localhost:3001>.

Both applications seed a **fresh in-memory store** on startup. Restarting a server resets every wallet, order, role, and document. This is deliberate: experiments are repeatable.

### 3. Use the web UI

The UI provides:

- a login selector for Alice, Bob, Charlie, Dana, and Eve,
- one-click exploit demos that load a request into the runner,
- a full request runner (method, path, headers, raw body),
- a response console with status code and JSON,
- a dedicated race-condition button that fires five concurrent redemptions.

### 4. Use `curl`

```bash
# Log in and capture the token
curl -s -X POST http://localhost:3000/login \
  -H "Content-Type: application/json" \
  -d '{"username":"alice","password":"alice123"}'

# Read Bob's profile as Alice (vulnerable: 200)
curl -s http://localhost:3000/lab/basic-idor/api/v5/users/9 \
  -H "Authorization: Bearer token-alice"

# The same request against the secure app (403)
curl -s http://localhost:3001/lab/basic-idor/api/v5/users/9 \
  -H "Authorization: Bearer token-alice"
```

The login endpoint also sets an `HttpOnly` `session` cookie, so a browser can rely on the cookie while scripts can use the bearer token.

### 5. Run with Docker (optional, local only)

```bash
docker compose up --build
# vulnerable: http://127.0.0.1:3000
# secure:     http://127.0.0.1:3001
```

The compose file deliberately publishes both ports on `127.0.0.1`, runs the
containers as the unprivileged `node` user, uses read-only filesystems, and
enables `no-new-privileges`. Do not remove those restrictions or expose the
vulnerable service to a shared network.

---

## Screenshots

The screenshots below were captured from the running lab. They are stored in [`screenshots/`](screenshots/).

### Vulnerable dashboard

![Vulnerable dashboard](screenshots/01-vulnerable-dashboard.png)

### IDOR result: Alice reads Bob's profile

![Basic IDOR response](screenshots/02-basic-idor-response.png)

### Secure reference dashboard

![Secure dashboard](screenshots/03-secure-dashboard.png)

### The same request is denied by the secure app

![Secure denial](screenshots/04-secure-denial.png)

### Race-condition demo: five successful redemptions, negative balance

![Race condition](screenshots/05-race-condition.png)

Regenerate them by running both apps and using the browser UI, or with a Playwright script of your own.

---

## Demo accounts and tokens

All accounts use fictional data. Passwords follow the pattern `<username>123`.

| User | ID | Role | Password | Token |
|---|---:|---|---|---|
| Alice | 10 | user | `alice123` | `token-alice` |
| Bob | 9 | user | `bob123` | `token-bob` |
| Charlie | 1 | admin | `charlie123` | `token-charlie` |
| Dana | 4 | user | `dana123` | `token-dana` |
| Eve | 5 | user | `eve123` | `token-eve` |

> The IDs are intentionally chosen so that the examples `users/10` (Alice) and `users/9` (Bob) match the records used throughout the lessons.

The bearer token format is deliberately trivial (`token-<username>`). It is **not** a model for production authentication. See `docs/01-authentication-vs-authorization.md`.

---

## Repository structure

```text
broken-access-control-lab/
├── README.md
├── EDUCATIONAL_CONTENT.md  # master curriculum index
├── package.json
├── .gitignore
├── LICENSE
├── Dockerfile              # local-only lab container
├── docker-compose.yml      # binds both apps to 127.0.0.1
├── .github/workflows/      # GitHub Pages deployment
├── website/                # static academy generator and theme
│   ├── build.js
│   ├── serve.js
│   ├── check-links.js
│   └── assets/
│
├── educational-content/
│   ├── README.md
│   ├── COURSE_ROADMAP.md
│   ├── INSTRUCTOR_GUIDE.md
│   ├── STUDENT_WORKBOOK.md
│   ├── LAB_MAP.md
│   ├── DIAGRAMS.md
│   ├── level-1/            # six beginner chapters
│   ├── level-2/            # twenty-one authorization chapters
│   ├── level-3/            # seventeen business-logic chapters
│   ├── javascript/         # language security fundamentals
│   ├── request-analysis/   # manual testing handbook
│   └── instructor/         # answer keys (instructor only)
│
├── docs/
│   ├── 01-authentication-vs-authorization.md
│   ├── 02-how-access-control-works.md
│   ├── 03-understanding-idor-and-bola.md
│   ├── 04-http-request-processing.md
│   ├── 05-business-logic-fundamentals.md
│   └── 06-secure-coding-guide.md
│
├── modules/
│   ├── 01-basic-idor/
│   │   ├── README.md
│   │   ├── vulnerable.js
│   │   ├── secure.js
│   │   └── lessons/
│   ├── 02-path-normalization/
│   ├── 03-api-versioning/
│   ├── 04-parameter-pollution/
│   ├── 05-type-confusion/
│   ├── 06-http-method-bypass/
│   ├── 07-header-based-routing/
│   ├── 08-mflac/
│   ├── 09-json-parameter-pollution/
│   ├── 10-business-logic/
│   └── 11-advanced-authorization/
│
├── vulnerable-app/
│   ├── app.js
│   ├── server.js
│   ├── routes/index.js
│   └── public/            # interactive UI
│
├── secure-app/
│   ├── app.js
│   ├── server.js
│   ├── routes/index.js
│   └── public/
│
├── database/store.js      # in-memory seed data
├── middleware/
│   ├── auth.js
│   └── ownership.js
├── lib/http.js
│
├── exercises/
│   ├── beginner/README.md
│   ├── intermediate/README.md
│   ├── advanced/README.md
│   └── solutions/
│
├── tests/
│   ├── vulnerable/
│   └── secure/
│
├── postman/
│   └── BrokenAccessControlLab.postman_collection.json
│
├── scripts/
│   └── smoke.js
│
└── screenshots/
```

### Educational curriculum

The repository now includes a complete book, not just labs. Start at
[`EDUCATIONAL_CONTENT.md`](EDUCATIONAL_CONTENT.md) or the
[course README](educational-content/README.md).

| Part | Contents | Audience |
| --- | --- | --- |
| [Level 1](educational-content/level-1/01-introduction-to-web-application-security.md) | Web foundations, authentication vs authorization, access models, BOLA, HTTP analysis | Absolute beginner |
| [JavaScript](educational-content/javascript/javascript-security-fundamentals.md) | Coercion, parsing, Express, async, SQL parameterization | Before advanced parsing labs |
| [Request handbook](educational-content/request-analysis/practical-request-analysis-handbook.md) | Two-account, one-variable manual methodology with Burp | All testers |
| [Level 2](educational-content/level-2/01-basic-idor-bola.md) | 21 authorization bypass families, each with a full lesson format | Intermediate |
| [Level 3](educational-content/level-3/01-business-logic-fundamentals.md) | 17 business-logic, money, state, and concurrency chapters | Advanced |
| [Instructor guide](educational-content/INSTRUCTOR_GUIDE.md) | Teaching order, demos, questions, assessment | Instructor |
| [Student workbook](educational-content/STUDENT_WORKBOOK.md) | Questions and answer spaces without solutions | Student |
| [Answer keys](educational-content/instructor/ANSWER_KEYS.md) | Separate instructor solutions and rubric | Instructor only |

Every chapter links to a working lab. The [roadmap](educational-content/COURSE_ROADMAP.md)
lists prerequisites, duration, lab, and outcome for every lesson. The
[lab map](educational-content/LAB_MAP.md) maps each module to its chapters.

### Request flow

```mermaid
flowchart LR
    C[Client] --> E[Express app]
    E --> J[express.json<br/>raw body capture]
    J --> A[attachUser<br/>session / bearer token]
    A --> M[Module router]
    M --> G{Authorization?}
    G -- yes --> H[Controller]
    G -- no --> F[403 / 400]
    H --> D[(In-memory store)]
    D --> R[JSON response]
```

---

## Modules and lessons

Each module has its own README and a `lessons/` directory with one file per technique. Every lesson includes vulnerable code, a demonstration, the root cause, secure code, and an exercise.

| # | Module | Techniques | Difficulty |
|---|---|---|---|
| 01 | [Basic IDOR / BOLA](modules/01-basic-idor/README.md) | Basic IDOR, multi-ID filters, client-supplied identity, nested resources | Beginner |
| 02 | [Path normalization](modules/02-path-normalization/README.md) | Trailing slash, double slash, encoded separators, NUL bytes | Intermediate |
| 03 | [API versioning](modules/03-api-versioning/README.md) | Version downgrade, sub-path variants, extension routing | Intermediate |
| 04 | [Parameter pollution](modules/04-parameter-pollution/README.md) | HTTP parameter pollution (HPP) | Intermediate |
| 05 | [Type confusion](modules/05-type-confusion/README.md) | Numeric coercion, alternate IDs, array/object IDs | Intermediate |
| 06 | [HTTP method bypass](modules/06-http-method-bypass/README.md) | Method switching on destructive operations | Beginner |
| 07 | [Header-based routing](modules/07-header-based-routing/README.md) | `X-Original-URL`, `X-Rewrite-URL`, `X-Forwarded-Prefix` | Advanced |
| 08 | [MFLAC](modules/08-mflac/README.md) | Missing function-level checks, case sensitivity | Beginner |
| 09 | [JSON parameter pollution](modules/09-json-parameter-pollution/README.md) | Duplicate JSON keys, parser disagreement | Advanced |
| 10 | [Business logic](modules/10-business-logic/README.md) | Workflow, price, roles, ownership, race, state machine, quota | Intermediate–Advanced |
| 11 | [Advanced authorization](modules/11-advanced-authorization/README.md) | Gateway identity spoofing, chained BOLA | Advanced |

### Lesson index

**Module 01**
- [A. Basic IDOR / BOLA](modules/01-basic-idor/lessons/a-basic-idor-bola.md)
- [F. Multi-ID / filter parameter abuse](modules/01-basic-idor/lessons/f-multi-id.md)
- [R. Object-level authorization through an extra parameter](modules/01-basic-idor/lessons/r-query-identity.md)
- [S. ID manipulation in nested resources](modules/01-basic-idor/lessons/s-nested-resources.md)

**Module 02**
- [B. Trailing slash](modules/02-path-normalization/lessons/b-trailing-slash.md)
- [C. Double slash / obfuscated paths](modules/02-path-normalization/lessons/c-double-slash.md)
- [Q. Path separators and URL encoding](modules/02-path-normalization/lessons/q-encoded-separators.md)
- [I. NUL bytes, decoding, termination](modules/02-path-normalization/lessons/i-null-byte.md)

**Module 03**
- [D. API version downgrade](modules/03-api-versioning/lessons/d-version-downgrade.md)
- [E. Sub-path / endpoint variant](modules/03-api-versioning/lessons/e-subpath-variant.md)
- [M. Extension-based routing](modules/03-api-versioning/lessons/m-extension-routing.md)

**Module 04**
- [K. HTTP parameter pollution](modules/04-parameter-pollution/lessons/k-http-parameter-pollution.md)

**Module 05**
- [G. Type confusion](modules/05-type-confusion/lessons/g-type-confusion.md)
- [H. Alternate ID representations](modules/05-type-confusion/lessons/h-alternate-ids.md)
- [P. Wildcard / array / object IDs](modules/05-type-confusion/lessons/p-array-object-ids.md)

**Module 06**
- [N. HTTP method switching](modules/06-http-method-bypass/lessons/n-http-method-switching.md)

**Module 07**
- [J. Header-based routing and proxy issues](modules/07-header-based-routing/lessons/j-header-routing.md)

**Module 08**
- [O. Missing function level access control](modules/08-mflac/lessons/o-mflac.md)

**Module 09**
- [L. JSON parameter pollution](modules/09-json-parameter-pollution/lessons/l-json-pollution.md)

**Module 10**
- [A. Workflow bypass](modules/10-business-logic/lessons/a-workflow-bypass.md)
- [B. Price manipulation](modules/10-business-logic/lessons/b-price-manipulation.md)
- [C. Role and permission logic](modules/10-business-logic/lessons/c-role-logic.md)
- [D. Account and resource ownership](modules/10-business-logic/lessons/d-ownership-transfer.md)
- [E. Race conditions](modules/10-business-logic/lessons/e-race-condition.md)
- [F. State machine errors](modules/10-business-logic/lessons/f-state-machine.md)
- [G. Limit and quota bypass](modules/10-business-logic/lessons/g-quota-bypass.md)

**Module 11**
- [Gateway identity spoofing](modules/11-advanced-authorization/lessons/advanced-gateway-identity.md)
- [Chained BOLA in an aggregate report](modules/11-advanced-authorization/lessons/advanced-report-chain.md)

---

## Difficulty levels

| Level | Audience | Expected work |
|---|---|---|
| **Beginner** | New to application security | Change an ID, observe a 200 instead of a 403, explain the missing ownership check |
| **Intermediate** | Comfortable with HTTP and JavaScript | Compare routes and versions, inspect middleware order, test duplicate parameters, write a failing test |
| **Advanced** | Analysts and developers | Chain parser differentials, reason about proxy trust, reproduce a race condition, design a centralized policy |

A suggested progression is in [Teaching path](#teaching-path).

---

## Running the tests

```bash
npm test                # all 86 tests
npm run test:vulnerable # prove the flaws exist
npm run test:secure     # prove the fixes work
npm run test:verbose
```

Expected summary:

```text
Test Suites: 4 passed, 4 total
Tests:       86 passed, 86 total
```

The vulnerable suite asserts the **bad** behavior (for example, that Alice can read Bob's profile). The secure suite asserts the **correct** behavior (403 or 400). Keeping both suites makes the remediation measurable: a fix is only complete when the vulnerable test fails and the secure test passes.

Tests use a fresh in-memory store per test, so order does not matter and destructive demos do not leak between cases.

### Manual smoke test

With the vulnerable app running:

```bash
node scripts/smoke.js http://localhost:3000
```

With the secure app running:

```bash
node scripts/smoke.js http://localhost:3001
```

The script logs in as Alice and prints the status and a short body for every lesson endpoint.

---

## Postman collection

Import [`postman/BrokenAccessControlLab.postman_collection.json`](postman/BrokenAccessControlLab.postman_collection.json).

Collection variables:

- `vulnerableBase` = `http://localhost:3000`
- `secureBase` = `http://localhost:3001`
- `token` = `token-alice` (or another demo token)

Each folder mirrors a module and contains the exploit request plus, where useful, the secure comparison.

---

## Teaching path

A ten-session course outline:

1. **Authentication vs authorization** — read `docs/01`, log in as Alice, call `/api/session`.
2. **Object-level authorization** — Module 01. Students change `users/10` to `users/9`.
3. **Function-level authorization** — Module 08. Students compare `/admin/profile` and `/ADMIN/profile`.
4. **Routing and normalization** — Module 02. Students explain why two equivalent-looking paths produce different decisions.
5. **API lifecycle** — Module 03. Students inventory every version and variant of the same object.
6. **Parser differentials** — Modules 04, 05, and 09. Students compare first/last, string/number, and scalar/object handling.
7. **HTTP semantics** — Module 06. Students discover that authorization was attached to a verb, not an operation.
8. **Proxy trust** — Module 07. Students discuss which headers an origin may trust and why.
9. **Business logic** — Module 10. Students map state machines and reproduce the wallet race.
10. **Capstone and remediation** — Module 11 plus `docs/06`. Students write a centralized policy and a regression test.

Each module README ends with the exact commands for a classroom demo.

The ten-session outline above is the short version. The complete course, with
full chapters, diagrams, instructor notes, workbook, and assessment, is in
[`educational-content/`](educational-content/README.md). Use the
[course roadmap](educational-content/COURSE_ROADMAP.md) for a two-week,
eight-week, or self-study schedule.

---

## How the two applications differ

Both apps share:

- the same seed data (`database/store.js`),
- the same route prefixes (`/lab/<module>`),
- the same request/response shapes,
- the same UI.

They differ only in the authorization layer:

| Concern | Vulnerable app | Secure app |
|---|---|---|
| Identity source | Often trusts a client value | Always the session |
| Ownership | Missing or partial | Checked on the exact object |
| Path handling | Raw, ambiguous paths accepted | Canonical paths required |
| API versions | v1 unprotected | One policy for every version |
| Duplicate parameters | First/last disagreement | Rejected |
| Types | `parseInt`, loose checks | Strict scalar validation |
| Methods | Guard only on GET | Guard on every method |
| Proxy headers | Honored | Rejected |
| Admin routes | Case-sensitive prefix check | Handler-level role check |
| Business rules | Implicit / client-side | Explicit server-side invariants |
| Race windows | `await` between check and write | Atomic check-and-write |

This side-by-side design is the core teaching device: students can diff the two implementations and see that secure code is usually **smaller and more explicit**, not more complex.

---

## Adding a new lesson

1. Create `modules/NN-name/` with `vulnerable.js` and `secure.js`.
2. Give every route a unique prefix under `/lab/NN-name/`.
3. Register the routers in `vulnerable-app/routes/index.js` and `secure-app/routes/index.js`.
4. Add a vulnerable test that demonstrates the flaw and a secure test that demonstrates the fix.
5. Add a lesson markdown file using the structure of the existing lessons.
6. Add the request to the Postman collection and, optionally, the UI demo list.

Keep the vulnerable code realistic but small. The goal is to isolate one authorization mistake per lesson.

---

## Contributing

Contributions are welcome if they preserve the educational goals:

- one vulnerability class per lesson,
- working JavaScript, not pseudocode,
- a vulnerable and a secure implementation,
- tests for both,
- fictional data only,
- no code that targets a real service.

Please run `npm test` before opening a pull request. For documentation changes, keep the lesson template consistent.

---

## Legal and ethical disclaimer

This repository is provided for **authorized security education** only.

- All users, messages, projects, documents, orders, and wallets are fictional.
- The applications bind to `localhost` by default and must not be exposed to a network.
- Do not use these techniques against systems you do not own or have explicit written permission to test.
- Unauthorized access to computer systems is illegal in most jurisdictions.
- The authors accept no liability for misuse.

If you are teaching this material, tell students explicitly which lab host and which credentials are in scope, and require them to stop at proof of access. Never exfiltrate real data, never pivot to another system, and never run these tests against production.

---

## License

MIT. See [LICENSE](LICENSE).
