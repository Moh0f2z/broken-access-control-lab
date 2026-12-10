# Level 2, Chapter 15 — HTTP Method Switching

> **Lab:** [`modules/06-http-method-bypass`](../../modules/06-http-method-bypass/README.md).

## 1. Introduction

The same operation can be exposed under several HTTP methods. A guard is attached
to `GET`; `POST`, `PUT`, and `DELETE` call the same destructive handler without
it. Changing the method changes the code path, not the authorization policy.

## 2. Technical Background

Express registers handlers per method. `router.get('/users/delete/:id', guard,
handler)` does not protect `router.post('/users/delete/:id', handler)`. Some
frameworks support method override headers or query parameters
(`_method=DELETE`), which add another dispatch layer. Proxies may also normalize
methods differently.

## 3. Why Does It Happen?

- The developer guards the read route and reuses the handler for writes.
- A `POST` variant is added for HTML forms.
- A REST API exposes `PUT` and `DELETE` for convenience.
- Tests cover only the method used by the UI.

## 4. Vulnerable Code

```js
function deleteUser(req, res) {
  const id = parseInt(req.params.id, 10);
  const index = req.app.locals.db.users.findIndex((u) => u.id === id);
  if (index === -1) return res.status(404).json({ error: 'not_found' });
  const [removed] = req.app.locals.db.users.splice(index, 1);
  res.json({ deleted: removed.username, method: req.method });
}

function getGuard(req, res, next) {
  const id = parseInt(req.params.id, 10);
  if (id !== req.userId && req.user.role !== 'admin') {
    return res.status(403).json({ error: 'forbidden' });
  }
  next();
}

router.get('/users/delete/:id', getGuard, deleteUser);
router.post('/users/delete/:id', deleteUser);   // no guard
router.put('/users/delete/:id', deleteUser);    // no guard
router.delete('/api/users/:id', deleteUser);    // no guard
```

## 5. Line-by-Line Explanation

- `deleteUser` performs the state change and does not authorize.
- `getGuard` contains the only owner comparison.
- The `GET` registration composes the guard and the handler.
- The `POST`, `PUT`, and `DELETE` registrations compose only the handler.
- The path differs for `DELETE`, but the effect is the same.

## 6. Normal Application Behavior

```http
GET /lab/method-bypass/users/delete/10 HTTP/1.1
Authorization: Bearer token-alice
```

The guard allows Alice to delete her own account.

## 7. Vulnerable Behavior

```http
POST /lab/method-bypass/users/delete/9 HTTP/1.1
Authorization: Bearer token-alice
```

```http
HTTP/1.1 200 OK
{"deleted":"bob","method":"POST"}
```

Bob is deleted. No guard ran.

## 8. Practical Testing Methodology

1. For every route, try `GET`, `POST`, `PUT`, `PATCH`, `DELETE`, `HEAD`, and
   `OPTIONS`.
2. Try method override headers and parameters if the framework supports them.
3. Compare the effect, not only the status. A `200` may mean deletion.
4. Test the same path with and without a trailing slash.
5. Restore state or restart the lab after destructive tests.
6. Check whether the UI uses one method while the API accepts another.

## 9. Request and Response Analysis

```http
POST /lab/method-bypass/users/delete/9 HTTP/1.1
Host: localhost:3000
Authorization: Bearer token-alice
Content-Length: 0
```

```http
HTTP/1.1 200 OK
Content-Type: application/json

{"deleted":"bob","method":"POST"}
```

## 10. Root Cause

Authorization is attached to a method-specific route instead of the operation.
The destructive handler assumes a guard ran in another registration.

## 11. Secure Implementation

```js
const requireSelf = (param = 'id') => (req, res, next) => {
  const id = strictInt(req.params[param]);
  if (id !== req.userId && req.user.role !== 'admin') {
    return res.status(403).json({ error: 'forbidden' });
  }
  next();
};

const deleteUser = (req, res) => {
  const id = strictInt(req.params.id);
  const index = req.app.locals.db.users.findIndex((u) => u.id === id);
  if (index === -1) return res.status(404).json({ error: 'not_found' });
  const [removed] = req.app.locals.db.users.splice(index, 1);
  res.json({ deleted: removed.username, method: req.method });
};

router.get('/users/delete/:id', requireSelf('id'), deleteUser);
router.post('/users/delete/:id', requireSelf('id'), deleteUser);
router.put('/users/delete/:id', requireSelf('id'), deleteUser);
router.delete('/api/users/:id', requireSelf('id'), deleteUser);
```

The secure module applies the same guard to every method. Better: put
`router.use('/users', requireAuth, ...)` on a shared router and authorize the
operation inside the handler.

## 12. Prevention

- Authorize the operation, not the method.
- Apply middleware to the router or the handler, not one verb.
- Disable method override unless required, and validate it.
- Add a route table test that asserts every destructive route has a policy.
- Log the method and the actor for destructive actions.

## 13. Common Misconceptions

- **"The UI only uses GET."** The server accepts what is registered.
- **"DELETE is the only dangerous method."** POST and PUT can delete or modify.
- **"A 405 blocks it."** Only if the method is not registered; here it is.

## 14. Knowledge Check

1. Why does `router.post` not inherit `router.get` middleware?
2. What is method override, and why is it risky?
3. Which methods should be tested on a destructive endpoint?
4. Where should the guard live to cover all methods?
5. Why is status alone insufficient evidence?

## 15. Practical Exercise

Delete Bob as Alice using `POST`, `PUT`, and `DELETE`. Use a fresh app instance
for each test so you do not lose the record before later tests. Then apply the
guard to all methods and verify each returns `403`. Finally, add a test that
asserts the route table contains a policy for every destructive handler.

## 16. Instructor Notes

This lesson is about code-path coverage. Draw the four registrations and ask
which ones include the guard. Students often say "POST is safer" or "DELETE is
the real one"; show the same handler behind both. Emphasize state resets because
the lab mutates in-memory data. Suggested duration: 75 minutes.

Previous: [Chapter 14](14-extension-based-route-matching.md) ·
Next: [Chapter 16 — Missing Function Level Access Control](16-mflac.md).
