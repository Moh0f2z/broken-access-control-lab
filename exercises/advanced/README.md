# Advanced Exercises

**Goal:** chain parser differentials and reason about trust boundaries, concurrency, and aggregate data.

These challenges assume you have completed the beginner and intermediate sets or are comfortable with Express routing, JSON parsing, and `curl`.

## Setup

```bash
npm install
npm start
npm run start:secure   # second terminal
```

Use Alice (`token-alice`), Bob (`token-bob`), or Charlie (`token-charlie`).

---

## Challenge 1 — Double slash + normalizer

**Scenario:** `/lab/path-normalization/api/v5/double/users/9` is blocked by a WAF regex, but a normalizer collapses duplicate slashes before routing.

**Target:** `GET /lab/path-normalization/api/v5/double/users//9`

**Objective:** retrieve Bob, explain why the WAF missed it, then remove the differential.

**Hints:**

1. The WAF regex matches the clean form only.
2. `collapseSlashes` rewrites `//` to `/`.
3. Express caches `req._parsedUrl`; the rewrite deletes it.
4. Reject duplicate slashes before routing, or normalize before the guard.

**Expected result (vulnerable):** `403` for the clean form, `200` for the doubled form.

**Expected result (fixed):** `400` for the doubled form.

**Root cause:** the guard and the router use different path grammars.

**Remediation:** canonicalize once or reject; authorize the resolved object.

**Lesson:** [C. Double slash](../../modules/02-path-normalization/lessons/c-double-slash.md)

---

## Challenge 2 — Encoded separator and double decoding

**Scenario:** a wildcard route decodes `%2f` twice and re-parses the result as a path.

**Target:** `GET /lab/path-normalization/api/v5/resolve/users%252f9`

**Objective:** resolve to Bob through double decoding, then reject encoded separators.

**Hints:**

1. `%252f` decodes to `%2f`, then to `/`.
2. The controller matches `users/(\d+)` after decoding.
3. The WAF looks for the literal clean path.
4. Replace the wildcard with `:id` and reject encoded separators.

**Expected result (vulnerable):** `200` with Bob.

**Expected result (fixed):** `400`.

**Root cause:** decoding after the security decision.

**Remediation:** decode once at the edge, reject encoded separators.

**Lesson:** [Q. Encoded separators](../../modules/02-path-normalization/lessons/q-encoded-separators.md)

---

## Challenge 3 — Duplicate JSON keys

**Scenario:** a front-door regex authorizes the first `user_id`; `JSON.parse` keeps the last.

**Target:** `POST /lab/json-pollution/api/get_profile`

Body:

```json
{"user_id":10,"user_id":9}
```

**Objective:** receive Bob's profile as Alice, then reject duplicate keys.

**Hints:**

1. `req.rawBody` contains the original text.
2. `JSON.parse` keeps the last value.
3. Count `"user_id"` occurrences before parsing is trusted.
4. Validate the scalar and the owner after rejection.

**Expected result (vulnerable):** `200` with Bob and `parsedValue: 9`.

**Expected result (fixed):** `400`.

**Root cause:** the validator and the parser disagree about duplicate keys.

**Remediation:** reject duplicates, parse once, validate, authorize.

**Lesson:** [L. JSON pollution](../../modules/09-json-parameter-pollution/lessons/l-json-pollution.md)

---

## Challenge 4 — Wallet race

**Scenario:** five concurrent redemptions of 6,000 cents hit a 10,000-cent wallet.

**Target:** `POST /lab/business-logic/api/wallet/redeem`

**Objective:** double-spend the wallet, then make the check-and-debit atomic.

**Hints:**

1. The handler checks, `await delay(40)`, then debits.
2. All five requests read `10000` during the window.
3. Remove the `await` for the in-memory version.
4. For a database, use a conditional update or a transaction.

**Expected result (vulnerable):** five `200`s, balance `-20000`.

**Expected result (fixed):** one `200`, four `400`, balance `4000`.

**Root cause:** non-atomic check-then-act.

**Remediation:** atomic conditional update, transaction, idempotency.

**Lesson:** [E. Race condition](../../modules/10-business-logic/lessons/e-race-condition.md)

---

## Challenge 5 — Gateway header impersonation

**Scenario:** an internal endpoint trusts `X-User-Id`.

**Target:** `GET /lab/advanced/api/gateway/profile` with `X-User-Id: 9`.

**Objective:** impersonate Bob, then remove the trust in the client header.

**Hints:**

1. The handler prefers the header over `req.userId`.
2. Reject the header at the origin.
3. In production, sign or mTLS-authenticate gateway traffic.
4. Test the service directly, bypassing the gateway.

**Expected result (vulnerable):** `200` with Bob.

**Expected result (fixed):** `400`.

**Root cause:** the service trusts unauthenticated identity metadata.

**Remediation:** reject client identity headers; authenticate the gateway.

**Lesson:** [Gateway identity](../../modules/11-advanced-authorization/lessons/advanced-gateway-identity.md)

---

## Challenge 6 — Report aggregation leak

**Scenario:** report 1 belongs to Alice, but the response includes all projects and users.

**Target:** `GET /lab/advanced/api/reports/1`

**Objective:** show the leak, then scope every collection to the caller.

**Hints:**

1. The report owner check is correct.
2. `projects` and `users` are not filtered.
3. Filter `projects` by `ownerId === req.userId`.
4. Return only `req.user` for a regular user.
5. Add a test asserting lengths and owners.

**Expected result (vulnerable):** 3 projects including Bob's and Dana's, 10 users.

**Expected result (fixed):** 1 project (Alice's), 1 user (Alice).

**Root cause:** the primary object was authorized; the included collections were not.

**Remediation:** scope every collection, preferably in the query.

**Lesson:** [Report chain](../../modules/11-advanced-authorization/lessons/advanced-report-chain.md)

---

## Capstone task

Design a single authorization layer for the whole secure app that:

- resolves identity once,
- rejects ambiguous paths and duplicate parameters,
- enforces object ownership through one helper,
- centralizes role checks,
- makes money and state transitions atomic,
- logs allow/deny decisions,
- and has a negative test for every route.

Write a short design document (1–2 pages) and implement at least three of the controls in a branch. The secure app is a reference; your design may improve on it.

Solutions: [`solutions/advanced.md`](../solutions/advanced.md).
