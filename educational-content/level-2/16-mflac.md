# Level 2, Chapter 16 — Missing Function Level Access Control (MFLAC)

> **Lab:** [`modules/08-mflac`](../../modules/08-mflac/README.md).

## 1. Introduction

Missing function level access control means a function is available to a user
who should not be allowed to call it. The endpoint exists and works; the role
check is absent, incomplete, or bypassable. The lab's guard compares a
case-sensitive path prefix while Express routes case-insensitively.

## 2. Technical Background

Express matches route paths case-insensitively by default. A middleware that
checks `req.path.startsWith('/admin')` is case-sensitive. `/ADMIN/profile`
therefore reaches the admin handler without the guard. The same class appears
when a role check is attached to one admin route but not its siblings.

## 3. Why Does It Happen?

- Authorization is implemented as a path-prefix string check.
- The router and the check use different case or normalization rules.
- A new admin endpoint is added without the `requireAdmin` middleware.
- The UI hides the link, so the developer assumes the API is unreachable.

## 4. Vulnerable Code

```js
router.use(requireAuth);

router.use((req, res, next) => {
  if (req.path.startsWith('/admin')) {
    if (req.user.role !== 'admin') {
      return res.status(403).json({ error: 'forbidden', area: 'admin' });
    }
  }
  next();
});

router.get('/admin/profile', (req, res) => {
  res.json({ area: 'admin', user: req.user, settings: req.app.locals.db.adminSettings });
});

router.get('/admin/settings', (req, res) => {
  res.json({ settings: req.app.locals.db.adminSettings });
});
```

## 5. Line-by-Line Explanation

- `requireAuth` ensures a user is present but does not check the role.
- `req.path.startsWith('/admin')` is true only for the lowercase prefix.
- Express's route matching is case-insensitive, so `GET /ADMIN/profile` still
  reaches the handler.
- The handler then returns admin settings to a normal user.
- The flaw is the mismatch between the guard's comparison and the router's
  matching, not capitalization as a magic payload.

## 6. Normal Application Behavior

```http
GET /lab/mflac/admin/profile HTTP/1.1
Authorization: Bearer token-charlie
```

`200 OK` for the administrator.

## 7. Vulnerable Behavior

```http
GET /lab/mflac/ADMIN/profile HTTP/1.1
Authorization: Bearer token-alice
```

```http
HTTP/1.1 200 OK
{"area":"admin","settings":{"maintenanceMode":false,...}}
```

Alice is a normal user and receives admin data.

## 8. Practical Testing Methodology

1. Enumerate admin, internal, debug, and support functions from JS, docs, and
   route names.
2. Try each with a low-privilege account.
3. Change case, trailing slash, encoding, and method.
4. Try sibling routes under the same prefix.
5. Check whether the guard is router-wide or per-handler.
6. Compare the response with an admin account to confirm the function.

## 9. Request and Response Analysis

```http
GET /lab/mflac/ADMIN/profile HTTP/1.1
Host: localhost:3000
Authorization: Bearer token-alice
```

```http
HTTP/1.1 200 OK
Content-Type: application/json

{"area":"admin","user":{"id":10,"role":"user"},"settings":{"signupEnabled":true}}
```

The response proves both the function and the caller's low privilege.

## 10. Root Cause

The role policy is implemented with a case-sensitive path-prefix check that does
not match the router's case-insensitive dispatch. More generally, function-level
authorization is not attached to the function itself.

## 11. Secure Implementation

```js
function requireAdmin(req, res, next) {
  if (req.user.role !== 'admin') {
    return res.status(403).json({ error: 'forbidden' });
  }
  next();
}

router.use(requireAuth);

router.get('/admin/profile', requireAdmin, (req, res) => {
  res.json({ area: 'admin', user: req.user, settings: req.app.locals.db.adminSettings });
});

router.get('/admin/settings', requireAdmin, (req, res) => {
  res.json({ settings: req.app.locals.db.adminSettings });
});

router.use((req, res) => res.status(403).json({ error: 'route_not_available' }));
```

Every admin handler receives `requireAdmin` explicitly, and a catch-all denies
unknown routes. The secure module guards both admin routes.

## 12. Prevention

- Authorize the function, not a path string.
- Use explicit role middleware on every privileged handler.
- Mount the middleware on an admin router and protect the router.
- Deny unknown routes by default.
- Add route-table tests for every privileged endpoint.

## 13. Common Misconceptions

- **"Capitalization is the vulnerability."** The vulnerability is inconsistent
  comparison; case is one way to trigger it.
- **"Hiding the admin link protects the function."** The server accepts the
  request regardless of the UI.
- **"`requireAuth` is enough."** Authentication is not a role check.

## 14. Knowledge Check

1. What does MFLAC mean?
2. Why does `/ADMIN/profile` reach the handler?
3. What is the difference between function-level and object-level access?
4. How should admin routes be protected?
5. Why is a catch-all denial useful?

## 15. Practical Exercise

Request `/admin/profile` and `/ADMIN/profile` as Alice and Charlie on both apps.
Record the status and body. Then remove the path-prefix guard and replace it
with `requireAdmin` on each handler. Verify that every case and method variant
denies Alice.

## 16. Instructor Notes

Ask students to compare the guard's string operation with the router's matching
rules. This is a lesson in trusting framework behavior you did not specify.
Emphasize that the fix is explicit function authorization, not a lowercase
conversion. Suggested duration: 75 minutes.

Previous: [Chapter 15](15-http-method-switching.md) ·
Next: [Chapter 17 — Arrays and Nested Object Parameters](17-array-nested-object-parameters.md).
