# Lesson O — Missing Function Level Access Control (MFLAC)

**Module:** 08 · **Difficulty:** Beginner · **Endpoint:** `GET /lab/mflac/ADMIN/profile`

---

## 1. Concept from zero

Function-level access control answers:

> May this user invoke this **function** (admin panel, role management, audit export)?

Object-level access control answers:

> May this user access this **object**?

MFLAC is the first question. It is often implemented as a role check. The bug in this lesson is not that capitalization is magic; it is that the guard and the router disagree about the path.

- Express routing is **case-insensitive by default** (`case sensitive routing` is off).
- The guard checks `req.path.startsWith('/admin')`, which **is** case-sensitive because it is a plain string operation.
- `/ADMIN/profile` therefore skips the guard but still matches the `/admin/profile` route.

---

## 2. Why developers make this mistake

- The guard is written as a path-prefix middleware instead of a per-route role check.
- The developer assumes route matching is case-sensitive.
- The admin area is a group of routes and the guard is mounted once.
- Tests only use lowercase paths.

---

## 3. Normal request and expected behavior

```http
GET /lab/mflac/admin/profile HTTP/1.1
Authorization: Bearer token-alice
```

Expected: `403` (Alice is not an admin).

```http
GET /lab/mflac/ADMIN/profile HTTP/1.1
Authorization: Bearer token-alice
```

Expected: `404` (unknown route) or `403`. It must not return admin settings.

---

## 4. Vulnerable implementation

`modules/08-mflac/vulnerable.js`

```js
router.use((req, res, next) => {
  if (req.path.startsWith('/admin')) {
    if (req.user.role !== 'admin') {
      return res.status(403).json({ error: 'forbidden', area: 'admin' });
    }
  }
  next();
});

router.get('/admin/profile', (req, res) => {
  res.json({
    area: 'admin',
    user: { id: req.user.id, role: req.user.role },
    settings: req.app.locals.db.adminSettings
  });
});

router.get('/admin/settings', (req, res) => {
  res.json({ settings: req.app.locals.db.adminSettings });
});
```

### Line by line

| Line | What it does | Problem |
|---|---|---|
| `req.path.startsWith('/admin')` | Case-sensitive prefix check | Misses `/ADMIN` |
| `req.user.role !== 'admin'` | Correct role rule | Never runs for `/ADMIN` |
| `router.get('/admin/profile')` | Route matches case-insensitively | Serves `/ADMIN/profile` |
| `res.json(...)` | Returns admin settings | **Leak** |

The role rule is correct. The **placement** is wrong: it is keyed to a spelling that the router does not require.

---

## 5. Local demonstration

```bash
# Lowercase -> blocked
curl -s -i http://localhost:3000/lab/mflac/admin/profile \
  -H "Authorization: Bearer token-alice"

# Uppercase -> allowed
curl -s -i http://localhost:3000/lab/mflac/ADMIN/profile \
  -H "Authorization: Bearer token-alice"
```

```http
HTTP/1.1 403 Forbidden
{"error":"forbidden","area":"admin"}

HTTP/1.1 200 OK
{"area":"admin","user":{"id":10,"role":"user"},
 "settings":{"maintenanceMode":false,"signupEnabled":true,...}}
```

Alice, a regular user, receives the admin settings.

Secure app:

```http
HTTP/1.1 404 Not Found
{"error":"not_found"}
```

The secure router is configured with `caseSensitive: true`, and the admin route also has `requireAdmin`.

---

## 6. Root cause

The authorization decision depends on a **string prefix** that is not equivalent to the router's matching rule. The admin function is protected only when the URL happens to be spelled a certain way.

This is not "capitalization bypasses authorization" as a general law. It is a specific implementation mistake:

- guard: case-sensitive string prefix,
- router: case-insensitive matching.

Fix the inconsistency, not just the casing.

---

## 7. Secure implementation

`modules/08-mflac/secure.js`

```js
const router = express.Router({ caseSensitive: true });
router.use(requireAuth);

router.get('/admin/profile', requireAdmin, (req, res) => {
  res.json({
    area: 'admin',
    user: { id: req.user.id, role: req.user.role },
    settings: req.app.locals.db.adminSettings
  });
});

router.get('/admin/settings', requireAdmin, (req, res) => {
  res.json({ settings: req.app.locals.db.adminSettings });
});
```

### Why it works

- The role check is attached to the handler (`requireAdmin`).
- The router is case-sensitive, so `/ADMIN/profile` is an unknown route.
- Even if a future route matches a different casing, the handler still checks the role.
- `requireAdmin` is centralized and testable.

### Defense in depth

- Attach the role check to every admin handler.
- Configure case-sensitive routing for security-relevant namespaces.
- Put admin routes behind a separate router with a single `router.use(requireAdmin)`.
- Add tests for casing, trailing slashes, and encoded paths.
- Do not rely on a WAF to normalize casing.

---

## 8. Prevention checklist

- [ ] Attach role checks to handlers, not path prefixes.
- [ ] Enable case-sensitive routing for admin namespaces.
- [ ] Use a dedicated admin router with `router.use(requireAdmin)`.
- [ ] Test `/admin`, `/ADMIN`, `/Admin`, `/admin/`, `/admin//`.
- [ ] Test unauthenticated and non-admin users.
- [ ] Audit all function-level routes (settings, roles, exports, audit logs).
- [ ] Log denied admin attempts.

---

## 9. Student exercise

**Scenario:** `/ADMIN/profile` returns admin settings to Alice.

**Objective:** make the uppercase path return `404` and keep the lowercase path protected by a role check.

**Hints:**

1. Add `requireAdmin` to the admin handlers.
2. Create the router with `{ caseSensitive: true }`.
3. Or mount a dedicated admin router with `router.use(requireAdmin)`.
4. Add tests for Alice, Charlie, and both casings.

**Expected result:**

```text
/admin/profile  as Alice   -> 403
/ADMIN/profile  as Alice   -> 404
/admin/profile  as Charlie -> 200
/ADMIN/profile  as Charlie -> 404
```

**Root cause:** a case-sensitive prefix guard combined with case-insensitive routing.

**Remediation:** handler-level role checks and consistent routing rules.

**Solution:** [`exercises/solutions/beginner.md`](../../../exercises/solutions/beginner.md)

---

Module index: [08](../README.md).
