# Lesson A — Basic IDOR / BOLA

**Module:** 01 · **Difficulty:** Beginner · **Endpoint:** `GET /lab/basic-idor/api/v5/users/:id`

---

## 1. Concept from zero

Every record in an application has an identifier. A user profile might be `/api/v5/users/10`. The number is a **direct object reference**: it points at a row in the database.

When the server receives that request, it must answer two questions separately:

1. **Who is calling?** — Alice, id 10 (authentication).
2. **May Alice read user 9?** — no, because user 9 is Bob (authorization).

The vulnerable endpoint answers only the first question. It loads whatever id is in the URL and returns it.

---

## 2. Why developers make this mistake

- The UI only links to the current user's profile, so the id is assumed to be the current user.
- The route is named `/users/:id`, and a shared `getUser(id)` helper is reused by admin screens.
- The developer checks that a session exists (`requireAuth`) and treats that as authorization.
- The id is a sequential integer, so the endpoint is trivially enumerable.

The mistake is not "the id is visible". The mistake is that the id is trusted as the **only** selector.

---

## 3. Normal request and expected behavior

```http
GET /lab/basic-idor/api/v5/users/10 HTTP/1.1
Host: localhost:3000
Authorization: Bearer token-alice
```

Expected: `200 OK` with Alice's own record.

```http
GET /lab/basic-idor/api/v5/users/9 HTTP/1.1
Host: localhost:3000
Authorization: Bearer token-alice
```

Expected: `403 Forbidden`. Alice may not read Bob.

---

## 4. Vulnerable implementation

`modules/01-basic-idor/vulnerable.js`

```js
router.get('/api/v5/users/me', (req, res) => {
  res.json({ user: privateUser(req.user) });
});

router.get('/api/v5/users/:id', (req, res) => {
  const id = lenientInt(req.params.id);
  const user = findUser(req.app.locals.db, id);
  if (!user) return res.status(404).json({ error: 'not_found' });
  // Missing: if (user.id !== req.userId) return 403
  res.json({ user: privateUser(user) });
});
```

### Line by line

| Line | What it does | Security relevance |
|---|---|---|
| `const id = lenientInt(...)` | Parses the id with `parseInt` | Accepts `9abc`, `09`; a strict parser is safer |
| `findUser(...)` | Loads the record by id | The id is fully attacker-controlled |
| `if (!user)` | Handles a missing record | Correct, but unrelated to authorization |
| *missing check* | — | **The vulnerability** |
| `privateUser(user)` | Returns email, phone, department | Sensitive fields are exposed |

`requireAuth` is applied to the whole router, so the request is authenticated. That is exactly the point: authentication succeeded.

---

## 5. Local demonstration

```bash
curl -s -i http://localhost:3000/lab/basic-idor/api/v5/users/9 \
  -H "Authorization: Bearer token-alice"
```

```http
HTTP/1.1 200 OK
Content-Type: application/json; charset=utf-8

{"user":{"id":9,"username":"bob","name":"Bob User","role":"user",
"email":"bob@example.test","phone":"+1-555-0109","department":"Sales"}}
```

The same request against the hardened app:

```bash
curl -s -i http://localhost:3001/lab/basic-idor/api/v5/users/9 \
  -H "Authorization: Bearer token-alice"
```

```http
HTTP/1.1 403 Forbidden

{"error":"forbidden","message":"You may only access your own account."}
```

---

## 6. Root cause

The handler resolves the object **after** authentication but **without** an object-level policy. The decision it implements is:

```text
if (authenticated) allow
```

instead of:

```text
if (authenticated && (object.ownerId === user.id || user.role === 'admin')) allow
```

This is BOLA (Broken Object Level Authorization): the function is authorized, the object is not.

---

## 7. Secure implementation

`modules/01-basic-idor/secure.js`

```js
router.get('/api/v5/users/:id', requireSelf('id'), (req, res) => {
  const user = findUser(req.app.locals.db, strictInt(req.params.id));
  if (!user) return res.status(404).json({ error: 'not_found' });
  res.json({ user: privateUser(user) });
});
```

`requireSelf` is:

```js
function requireSelf(paramName = 'id') {
  return (req, res, next) => {
    const id = strictInt(req.params[paramName]);
    if (Number.isNaN(id)) return badRequest(res, 'Identifier must be a positive integer.');
    if (id !== req.userId && req.user.role !== 'admin') {
      return forbidden(res, 'You may only access your own account.');
    }
    next();
  };
}
```

### Why it works

- The policy runs **before** the handler.
- The identifier is parsed strictly, so `9abc` cannot become `9`.
- The comparison is against `req.userId`, which the server resolved from the session.
- Admins are handled explicitly, in one place.
- The handler still loads the object, but the decision was already made.

An even stronger pattern is to put the ownership predicate in the lookup:

```js
function findOwnedUser(db, id, userId) {
  return db.users.find((u) => u.id === id && u.id === userId);
}
```

Then a future handler that forgets the check still cannot return another user's row.

---

## 8. Prevention checklist

- [ ] Apply an ownership check to every object route.
- [ ] Use the server-resolved `req.userId`, never a body/query id.
- [ ] Parse ids strictly.
- [ ] Centralize the policy (`requireSelf`, `requireOwner`).
- [ ] Prefer a query scoped by owner.
- [ ] Test `other user → 403` for every route.
- [ ] Do not treat `requireAuth` as authorization.

---

## 9. Student exercise

**Scenario:** Alice (id 10) is a regular user. Bob (id 9) has a private profile. The endpoint `GET /lab/basic-idor/api/v5/users/:id` returns any profile.

**Objective:** make Alice receive `403` for Bob's profile while still receiving `200` for her own.

**Hints:**

1. The router already has `requireAuth`.
2. Compare `user.id` with `req.userId`.
3. Decide what an admin should be allowed to do.
4. Add a test for both cases.

**Expected result:**

```text
GET /users/10 as Alice -> 200
GET /users/9  as Alice -> 403
GET /users/9  as Charlie (admin) -> 200 (if policy allows)
```

**Root cause to explain:** authentication without object-level authorization.

**Remediation:** add `requireSelf('id')` to the route, or scope the lookup to `req.userId`.

**Solution:** [`exercises/solutions/beginner.md`](../../../exercises/solutions/beginner.md)

---

Next lesson: [F. Multi-ID / filter parameter abuse](f-multi-id.md).
