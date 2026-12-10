# Intermediate Exercises

**Goal:** reason about routing, parsing, and business rules rather than a single missing `if`.

## Setup

```bash
npm install
npm start
npm run start:secure   # second terminal
```

Use Alice (`token-alice`) unless a challenge says otherwise.

---

## Challenge 1 — Trailing slash bypass

**Scenario:** `/lab/path-normalization/api/v5/users/9` is blocked, but `/lab/path-normalization/api/v5/users/9/` is not.

**Target:** the trailing-slash form.

**Objective:** prove both forms address Bob, then make the policy independent of the slash.

**Hints:**

1. Express treats the two paths as the same route by default.
2. The guard returns `next()` when `req.path.endsWith('/')`.
3. The secure app returns `400` for ambiguous paths.
4. Test `/10` and `/10/` as well.

**Expected result (vulnerable):** `403` without slash, `200` with slash.

**Expected result (fixed):** `403` or `400` for both foreign forms.

**Root cause:** authorization keyed to raw path syntax.

**Remediation:** canonicalize or reject, then authorize the resolved object.

**Lesson:** [B. Trailing slash](../../modules/02-path-normalization/lessons/b-trailing-slash.md)

---

## Challenge 2 — API version downgrade

**Scenario:** v5 is protected; v1 is not.

**Target:** `GET /lab/api-versioning/api/v1/users/9`

**Objective:** read Bob's profile through v1, then apply the v5 policy to every version.

**Hints:**

1. Compare `/api/v5/users/9` and `/api/v1/users/9`.
2. The v1 route calls the same `send()` helper without a guard.
3. Extract `requireSelf` and reuse it.
4. Write a test matrix over versions.

**Expected result (vulnerable):** v5 `403`, v1 `200`.

**Expected result (fixed):** both `403`.

**Root cause:** policy attached to a version, not to the object.

**Remediation:** shared guard and handler across versions.

**Lesson:** [D. Version downgrade](../../modules/03-api-versioning/lessons/d-version-downgrade.md)

---

## Challenge 3 — Duplicate query parameter

**Scenario:** `/lab/hpp/api/user?user-id=10&user-id=9` passes the guard and returns Bob.

**Target:** the duplicate-key request.

**Objective:** explain which layer read which value, then reject duplicates.

**Hints:**

1. Log `req.query['user-id']`; Express returns an array.
2. The guard uses `firstValue`, the controller uses `lastValue`.
3. Add `rejectDuplicateQuery`.
4. Test `?user-id=9&user-id=10` as well.

**Expected result (vulnerable):** `200` with Bob.

**Expected result (fixed):** `400` for duplicates, `200` for a single own value.

**Root cause:** inconsistent interpretation of an ambiguous request.

**Remediation:** reject duplicates, type-check the scalar, use the session.

**Lesson:** [K. HTTP parameter pollution](../../modules/04-parameter-pollution/lessons/k-http-parameter-pollution.md)

---

## Challenge 4 — The details sub-path forgot the guard

**Scenario:** `/lab/api-versioning/api/v5/users/9` is protected, `/details` is not.

**Target:** `GET /lab/api-versioning/api/v5/users/9/details`

**Objective:** read Bob's phone and department, then protect the variant and any future sub-route.

**Hints:**

1. Express matches routes exactly; the parent route does not cover `/details`.
2. Add `requireSelf('id')` to the details route.
3. Or create a sub-router with `mergeParams: true` and `router.use(requireSelf('id'))`.
4. Add a test for the new route.

**Expected result (vulnerable):** `200` with `details.phone`.

**Expected result (fixed):** `403`.

**Root cause:** protection applied to a route, not the resource group.

**Remediation:** resource-level guard.

**Lesson:** [E. Sub-path variant](../../modules/03-api-versioning/lessons/e-subpath-variant.md)

---

## Challenge 5 — Buy a 4,900-cent product for one cent

**Scenario:** checkout accepts `unitCents` and `totalCents` from the client.

**Target:** `POST /lab/business-logic/api/cart/checkout`

**Objective:** create an order for one cent, then make the server compute the total from the catalog.

**Hints:**

1. The catalog is in `database/store.js`.
2. The vulnerable code reads `body.totalCents` and `item.unitCents`.
3. The secure code looks up `catalog[item.sku]`.
4. Bound quantity and reject unknown SKUs.

**Expected result (vulnerable):** `201` with `totalCents: 1`.

**Expected result (fixed):** `201` with `totalCents: 4900`.

**Root cause:** client-controlled financial data.

**Remediation:** server-side catalog and total computation.

**Lesson:** [B. Price manipulation](../../modules/10-business-logic/lessons/b-price-manipulation.md)

---

## Challenge 6 — Approve a draft

**Scenario:** `/lab/business-logic/api/documents/7/approve` approves Alice's draft directly.

**Target:** the draft document.

**Objective:** require `pending` and ownership.

**Hints:**

1. The document status is `draft`.
2. The handler sets `approved` without checking the state.
3. Add an ownership check as well.
4. Test Bob's pending document 8.

**Expected result (vulnerable):** `200` with `status: "approved"`.

**Expected result (fixed):** `400` for draft, `200` for a pending document owned by the caller.

**Root cause:** status assignment without a state machine.

**Remediation:** explicit transitions and ownership.

**Lesson:** [F. State machine](../../modules/10-business-logic/lessons/f-state-machine.md)

---

Solutions: [`solutions/intermediate.md`](../solutions/intermediate.md).
