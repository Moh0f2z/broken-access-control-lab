# Beginner Exercises

**Goal:** recognize missing ownership checks and function-level checks in requests you can reproduce with `curl` or the web UI.

## Setup

```bash
npm install
npm start            # vulnerable app on 3000
# optional, second terminal
npm run start:secure # secure app on 3001
```

Credentials:

| User | Token | Role |
|---|---|---|
| Alice | `token-alice` | user (10) |
| Bob | `token-bob` | user (9) |
| Charlie | `token-charlie` | admin (1) |

Use the web UI at <http://localhost:3000> or `curl`.

---

## Challenge 1 — Read another user's profile (IDOR/BOLA)

**Scenario:** Alice can open her own profile at `/lab/basic-idor/api/v5/users/10`. The endpoint accepts any numeric id.

**Target:** `GET /lab/basic-idor/api/v5/users/9`

**Objective:** prove that Alice can read Bob's private profile, then fix the endpoint so she receives `403`.

**Starting request:**

```bash
curl -s http://localhost:3000/lab/basic-idor/api/v5/users/9 \
  -H "Authorization: Bearer token-alice"
```

**Hints:**

1. The router already has `requireAuth`.
2. Compare the loaded user's `id` with `req.userId`.
3. Decide what an admin should be allowed to do.
4. The secure app has the same route at port 3001.

**Expected result (vulnerable):** `200` with Bob's email, phone, and department.

**Expected result (fixed):** `403` for Bob, `200` for Alice's own id.

**Root cause:** authentication without object-level authorization.

**Remediation:** add `requireSelf('id')` or scope the lookup to `req.userId`.

**Lesson:** [A. Basic IDOR / BOLA](../../modules/01-basic-idor/lessons/a-basic-idor-bola.md)

---

## Challenge 2 — Read Bob's inbox through a query parameter

**Scenario:** `/lab/basic-idor/api/messages` is described as "my messages", but it accepts `?user_id=`.

**Target:** `GET /lab/basic-idor/api/messages?user_id=9`

**Objective:** show that the query parameter overrides the session, then make the endpoint ignore it.

**Hints:**

1. Compare the endpoint with and without the parameter.
2. The handler reads `req.query.user_id` and falls back to `req.userId`.
3. The secure app ignores the parameter entirely.

**Expected result (vulnerable):** `200` with `ownerId: 9` and Bob's messages.

**Expected result (fixed):** `200` with `ownerId: 10` regardless of the query.

**Root cause:** client-controlled identity.

**Remediation:** use `req.userId`; if a target is required, create a separate admin route.

**Lesson:** [R. Query identity](../../modules/01-basic-idor/lessons/r-query-identity.md)

---

## Challenge 3 — Delete another user with the wrong HTTP method

**Scenario:** `GET /lab/method-bypass/users/delete/9` is guarded, but the same operation is exposed through other methods.

**Target:** `POST /lab/method-bypass/users/delete/9`

**Objective:** delete Bob as Alice, then fix every method.

> Restart the server afterwards to restore the in-memory store.

**Hints:**

1. Try `GET`, `POST`, `PUT`, and `DELETE`.
2. Compare the status codes.
3. The handler is shared; the guard is not.
4. Add the guard to every route that invokes the handler.

**Expected result (vulnerable):** `GET` → `403`, `POST`/`PUT`/`DELETE` → `200`.

**Expected result (fixed):** all methods → `403`, Bob still exists.

**Root cause:** authorization attached to one HTTP method instead of the operation.

**Remediation:** guard every method, preferably with a single guarded chain.

**Lesson:** [N. HTTP method switching](../../modules/06-http-method-bypass/lessons/n-http-method-switching.md)

---

## Challenge 4 — Reach the admin panel by changing case

**Scenario:** `/lab/mflac/admin/profile` is protected by a case-sensitive prefix guard. Express routing is case-insensitive.

**Target:** `GET /lab/mflac/ADMIN/profile`

**Objective:** retrieve the admin settings as Alice, then fix the route so the uppercase form is not a bypass.

**Hints:**

1. The guard checks `req.path.startsWith('/admin')`.
2. Express matches `/admin/profile` for `/ADMIN/profile` by default.
3. Move the role check onto the handler.
4. Enable case-sensitive routing for the admin namespace.

**Expected result (vulnerable):** `200` with `adminSettings`.

**Expected result (fixed):** `404` for `/ADMIN/profile` and `403` for `/admin/profile` as Alice.

**Root cause:** a case-sensitive prefix guard combined with case-insensitive routing.

**Remediation:** `requireAdmin` on the handler and a case-sensitive router.

**Lesson:** [O. MFLAC](../../modules/08-mflac/lessons/o-mflac.md)

---

## Challenge 5 — Read a project you do not own

**Scenario:** `/lab/basic-idor/api/users/10/projects/5` checks that the parent is Alice (10) but not that project 5 belongs to her.

**Target:** `GET /lab/basic-idor/api/users/10/projects/5`

**Objective:** read Bob's confidential project, then enforce the child owner.

**Hints:**

1. Project 5 has `ownerId: 9`.
2. The parent check passes because the URL says `10`.
3. Compare `project.ownerId` with `user.uid`.
4. Test with project 6 (Alice's) as well.

**Expected result (vulnerable):** `200` with `"confidential": true`.

**Expected result (fixed):** `403` for project 5, `200` for project 6.

**Root cause:** parent-only authorization in a nested resource.

**Remediation:** check the child owner and the parent-child relationship.

**Lesson:** [S. Nested resources](../../modules/01-basic-idor/lessons/s-nested-resources.md)

---

## Self-check

For each challenge, write down:

- the request,
- the status you observed,
- the line of code that made the decision,
- the line that should have made it,
- the test that proves the fix.

If you cannot point to a line, you have not found the root cause yet.

Solutions: [`solutions/beginner.md`](../solutions/beginner.md) — do not open until you have tried.
