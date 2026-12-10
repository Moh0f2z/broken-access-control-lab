# Level 2, Chapter 5 — Subpath and Endpoint Variants

> **Lab:** [`modules/03-api-versioning`](../../modules/03-api-versioning/README.md) ·
> lesson E.

## 1. Introduction

A protected endpoint often has a sibling that returns the same object with extra
data: `/users/:id/details`, `/users/:id/profile`, `/users/:id/export`. The
developer guards the primary route and forgets the variant. The subpath becomes
a second door into the same record.

## 2. Technical Background

Express matches the most specific route it can. `/api/v5/users/:id` and
`/api/v5/users/:id/details` are different registrations, even though both read
the same user. Middleware attached to one registration does not automatically
apply to the other. A router-level guard does, which is why placement matters.

## 3. Why Does It Happen?

- A details view is added later and calls the repository directly.
- The developer assumes the base route's middleware covers nested paths.
- The variant returns a richer object and was written before the policy existed.
- Route tests cover only the documented endpoint.

## 4. Vulnerable Code

```js
router.get('/api/v5/users/:id', (req, res) => {
  const id = lenientInt(req.params.id);
  if (id !== req.userId && req.user.role !== 'admin') {
    return res.status(403).json({ error: 'forbidden' });
  }
  send(req, res, id);
});

// Same object, richer response, no guard.
router.get('/api/v5/users/:id/details', (req, res) => {
  const user = findUser(req.app.locals.db, lenientInt(req.params.id));
  if (!user) return res.status(404).json({ error: 'not_found' });
  res.json({
    user: privateUser(user),
    details: { department: user.department, phone: user.phone }
  });
});
```

## 5. Line-by-Line Explanation

- The base route performs an owner comparison before `send`.
- The details route performs only existence checking.
- `privateUser(user)` returns the whole record.
- The `details` object adds department and phone, so the leak is worse than the
  base endpoint.
- Both routes resolve the same `req.params.id`; there is no technical reason for
  the policy difference.

## 6. Normal Application Behavior

```http
GET /lab/api-versioning/api/v5/users/10/details HTTP/1.1
Authorization: Bearer token-alice
```

`200 OK` with Alice's record and details.

## 7. Vulnerable Behavior

```http
GET /lab/api-versioning/api/v5/users/9/details HTTP/1.1
Authorization: Bearer token-alice
```

```http
HTTP/1.1 200 OK
{"user":{"id":9,"username":"bob",...},"details":{"department":"Sales","phone":"+1-555-0109"}}
```

## 8. Practical Testing Methodology

1. From every base resource, try suffixes: `/details`, `/profile`, `/settings`,
   `/export`, `/summary`, `/full`, `/admin`.
2. Try plural/singular variants and trailing slashes.
3. Compare response fields: a variant may expose more than the base.
4. Test write variants: `/update`, `/approve`, `/transfer`.
5. Check whether the guard is attached to the router or the route.

## 9. Request and Response Analysis

```http
GET /lab/api-versioning/api/v5/users/9/details
Authorization: Bearer token-alice
Host: localhost:3000
```

```http
HTTP/1.1 200 OK
Content-Type: application/json

{"user":{"id":9,...},"details":{"department":"Sales","phone":"+1-555-0109"}}
```

## 10. Root Cause

The policy is attached to one route registration instead of to the resource
handler or router. A new path that reaches the same data does not inherit it.

## 11. Secure Implementation

```js
const byId = (req, res) => {
  const user = findUser(req.app.locals.db, strictInt(req.params.id));
  if (!user) return res.status(404).json({ error: 'not_found' });
  res.json({ user: privateUser(user) });
};

router.get('/api/v5/users/:id', requireSelf('id'), byId);
router.get('/api/v5/users/:id/details', requireSelf('id'), (req, res) => {
  const user = findUser(req.app.locals.db, strictInt(req.params.id));
  if (!user) return res.status(404).json({ error: 'not_found' });
  res.json({
    user: privateUser(user),
    details: { department: user.department, phone: user.phone }
  });
});
```

Better: put `requireSelf('id')` on a router mounted at `/api/v5/users/:id`, so
every subpath inherits it. The secure app applies the guard to each variant
explicitly; the stronger design is a shared router.

## 12. Prevention

- Mount authorization middleware on the resource router, not one handler.
- Inventory every route that reads the same object.
- Return a minimal DTO; do not add fields "for convenience".
- Add route-coverage tests that fail when a new route lacks a policy.
- Review diffs for new subpaths under an existing resource.

## 13. Common Misconceptions

- **"The parent route protects the child."** Express does not inherit
  middleware between sibling registrations.
- **"Details is read-only, so it is low risk."** A read leak is still BOLA.
- **"The UI does not call it."** The API is the attack surface.

## 14. Knowledge Check

1. Why does `/users/:id/details` not inherit the guard on `/users/:id`?
2. What makes the details response more sensitive than the base response?
3. How would you mount a guard so all subpaths inherit it?
4. Which suffixes would you test first?
5. Why should write variants be tested separately?

## 15. Practical Exercise

List every route in module 03. Mark which ones have an owner check. Request
user 9 as Alice on each route and record the results. Then restructure the
vulnerable router so a single `router.use('/api/v5/users/:id', requireSelf('id'))`
protects the base and details routes.

## 16. Instructor Notes

Show the difference between route-level and router-level middleware. A useful
whiteboard exercise is to add a new `/export` route and ask students where the
guard must go. Most will add it to the handler; discuss why router-level is more
durable. Suggested duration: 60 minutes.

Previous: [Chapter 4](04-api-version-downgrade.md) ·
Next: [Chapter 6 — Multi-ID and Filter Authorization](06-multi-id-filter-authorization.md).
