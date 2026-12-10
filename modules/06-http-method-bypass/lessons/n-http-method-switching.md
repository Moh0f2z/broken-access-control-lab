# Lesson N — HTTP Method Switching

**Module:** 06 · **Difficulty:** Beginner · **Endpoint:** `POST /lab/method-bypass/users/delete/9`

---

## 1. Concept from zero

HTTP methods describe intent:

| Method | Typical meaning |
|---|---|
| GET | read |
| POST | create / submit |
| PUT | replace |
| PATCH | partial update |
| DELETE | remove |

Express routes on **method + path**:

```js
router.get('/users/delete/:id', guard, deleteUser);
router.post('/users/delete/:id', deleteUser); // different route
```

A guard attached to one method protects only that method. The same destructive operation can be exposed through another verb.

---

## 2. Why developers make this mistake

- The original feature was a GET link (`/users/delete/9`) protected by a guard.
- A later client needed POST, and the route was copied without the middleware.
- The developer thinks "POST is for forms; the UI does not send it".
- Method-based routing is confused with method-based security.

---

## 3. Normal request and expected behavior

```http
GET /lab/method-bypass/users/delete/9 HTTP/1.1
Authorization: Bearer token-alice
```

Expected: `403` (Alice may not delete Bob).

```http
POST /lab/method-bypass/users/delete/9 HTTP/1.1
Authorization: Bearer token-alice
```

Expected: the same `403`. The method changes; the permission does not.

---

## 4. Vulnerable implementation

`modules/06-http-method-bypass/vulnerable.js`

```js
function deleteUser(req, res) {
  const id = lenientInt(req.params.id);
  const index = req.app.locals.db.users.findIndex((u) => u.id === id);
  if (index === -1) return res.status(404).json({ error: 'not_found' });
  const [removed] = req.app.locals.db.users.splice(index, 1);
  res.json({
    deleted: { id: removed.id, username: removed.username },
    method: req.method
  });
}

function getGuard(req, res, next) {
  const id = lenientInt(req.params.id);
  if (id !== req.userId && req.user.role !== 'admin') {
    return res.status(403).json({ error: 'forbidden', method: 'GET' });
  }
  next();
}

router.get('/users/delete/:id', getGuard, deleteUser);

// The same operation, no guard.
router.post('/users/delete/:id', deleteUser);
router.put('/users/delete/:id', deleteUser);
router.delete('/api/users/:id', deleteUser);
```

### Line by line

| Line | What it does | Problem |
|---|---|---|
| `deleteUser` | Removes the user | Destructive |
| `getGuard` | Checks ownership | Only used by GET |
| `router.get(...)` | Guarded route | Safe |
| `router.post(...)` | Same handler, no guard | **Bypass** |
| `router.put(...)` | Same handler, no guard | **Bypass** |
| `router.delete(...)` | Same handler, no guard | **Bypass** |

The guard is attached to a method, not to the operation. The handler is reused, but the policy is not.

---

## 5. Local demonstration

```bash
# Guarded
curl -s -i -X GET http://localhost:3000/lab/method-bypass/users/delete/9 \
  -H "Authorization: Bearer token-alice"

# Unguarded
curl -s -i -X POST http://localhost:3000/lab/method-bypass/users/delete/9 \
  -H "Authorization: Bearer token-alice"
```

```http
HTTP/1.1 403 Forbidden
{"error":"forbidden","method":"GET"}

HTTP/1.1 200 OK
{"deleted":{"id":9,"username":"bob"},"method":"POST"}
```

After the POST, Bob is gone from the in-memory store until restart.

Secure app: `403` for every method.

---

## 6. Root cause

Authorization was implemented as a property of the `GET` route. The operation (`delete user 9`) exists independently of the verb, and three other routes invoke it without the policy.

This is closely related to MFLAC: a function is exposed through an alternate path that lacks the guard.

---

## 7. Secure implementation

`modules/06-http-method-bypass/secure.js`

```js
router.get('/users/delete/:id', requireSelf('id'), deleteUser);
router.post('/users/delete/:id', requireSelf('id'), deleteUser);
router.put('/users/delete/:id', requireSelf('id'), deleteUser);
router.delete('/api/users/:id', requireSelf('id'), deleteUser);
```

### Why it works

- Every route that invokes `deleteUser` applies the same guard.
- `requireSelf` parses strictly and compares the session.
- Admin behavior is centralized.
- A test iterates over all four methods and asserts `403`.

### Better design

A destructive operation should not be a `GET` at all. Prefer:

```js
router.delete('/api/users/:id', requireSelf('id'), deleteUser);
```

and remove the `/users/delete/:id` variants. Fewer routes, fewer chances to forget a guard.

If you must keep multiple methods, extract a single guarded chain:

```js
const guardedDelete = [requireSelf('id'), deleteUser];
router.get('/users/delete/:id', ...guardedDelete);
router.post('/users/delete/:id', ...guardedDelete);
router.put('/users/delete/:id', ...guardedDelete);
```

---

## 8. Prevention checklist

- [ ] Guard the operation, not the verb.
- [ ] Enumerate every method that reaches a destructive handler.
- [ ] Remove `GET` routes for state-changing operations.
- [ ] Reuse a single guarded middleware chain.
- [ ] Test GET/POST/PUT/PATCH/DELETE for each destructive endpoint.
- [ ] Consider `HEAD`, `OPTIONS`, and method-override headers.
- [ ] Log destructive operations with actor and target.

---

## 9. Student exercise

**Scenario:** `GET /users/delete/9` is blocked; `POST` deletes Bob.

**Objective:** make all four routes return `403` for Alice, and keep an admin path if your policy allows it.

**Hints:**

1. Apply `requireSelf('id')` to every route.
2. Or delete the extra routes and keep a single `DELETE`.
3. Add a table-driven test over methods.
4. Assert Bob still exists after each denied request.

**Expected result:**

```text
GET    /users/delete/9 as Alice -> 403
POST   /users/delete/9 as Alice -> 403
PUT    /users/delete/9 as Alice -> 403
DELETE /api/users/9    as Alice -> 403
Bob still exists
```

**Root cause:** the guard was attached to one HTTP method.

**Remediation:** guard every route that invokes the operation.

**Solution:** [`exercises/solutions/beginner.md`](../../../exercises/solutions/beginner.md)

---

Module index: [06](../README.md).
