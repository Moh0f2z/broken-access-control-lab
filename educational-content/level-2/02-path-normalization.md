# Level 2, Chapter 2 — Path Normalization and Trailing Slashes

> **Lab:** [`modules/02-path-normalization`](../../modules/02-path-normalization/README.md) ·
> lesson B.

## 1. Introduction

Two components can disagree about whether `/users/9` and `/users/9/` are the
same resource. When the authorization middleware sees one form and the router
matches the other, a guard can be skipped while the handler still runs.

## 2. Technical Background

Express routes match a path with optional trailing slash by default. A custom
middleware that inspects `req.path` or `req.url` may use a stricter string
comparison. Proxies, CDNs, and framework versions also normalize trailing
slashes differently. The vulnerability appears when the guard's notion of the
path differs from the router's.

## 3. Why Does It Happen?

- The guard checks `req.path.endsWith('/')` and calls `next()` to "allow
  normalized" paths.
- A proxy strips or adds a slash after authorization.
- A route is registered twice with different slash forms and only one has a
  guard.
- Tests cover only the canonical form.

## 4. Vulnerable Code

```js
function trailingSlashGuard(req, res, next) {
  if (req.path.endsWith('/')) return next(); // "normal" path, skip check
  const id = Number(req.params.id);
  if (id !== req.userId && req.user.role !== 'admin') {
    return res.status(403).json({ error: 'forbidden' });
  }
  next();
}

router.get('/api/v5/users/:id', trailingSlashGuard, (req, res) => {
  const user = findUser(req.app.locals.db, Number(req.params.id));
  res.json({ user });
});
```

## 5. Line-by-Line Explanation

- `req.path` is the path portion of the request, without the query string.
- `endsWith('/')` is a raw string test, not a router decision.
- Returning `next()` for a trailing slash assumes the router will reject the
  request or that the path is harmless. Express accepts it.
- The handler uses `req.params.id`, which Express has already extracted from the
  same path, so it happily returns user 9.
- The guard and the handler disagree about what "the path" means.

## 6. Normal Application Behavior

```http
GET /lab/path-normalization/api/v5/users/10 HTTP/1.1
Authorization: Bearer token-alice
```

`200 OK` with Alice's record.

## 7. Vulnerable Behavior

```http
GET /lab/path-normalization/api/v5/users/9/ HTTP/1.1
Authorization: Bearer token-alice
```

```http
HTTP/1.1 200 OK
{"user":{"id":9,"username":"bob",...}}
```

The guard sees the trailing slash and skips the owner check; the router still
matches the route and extracts `9`.

## 8. Practical Testing Methodology

1. For every object route, request the canonical form and variants with one and
   two trailing slashes.
2. Try the variants with different HTTP methods.
3. Compare with and without a proxy if one is in scope.
4. Test encoded slash forms separately (next chapter).
5. Confirm the handler actually returned the object, not a generic error page.

## 9. Request and Response Analysis

```http
GET /lab/path-normalization/api/v5/users/9/ HTTP/1.1
Host: localhost:3000
Authorization: Bearer token-alice
Accept: application/json
```

```http
HTTP/1.1 200 OK
Content-Type: application/json

{"user":{"id":9,"username":"bob","email":"bob@example.test"}}
```

A `200` with Bob's data proves the guard was skipped. A `404` would not prove
safety; test another route variant.

## 10. Root Cause

Authorization is tied to a string representation of the path rather than to the
resolved resource and action. The router and the guard normalize differently.

## 11. Secure Implementation

```js
function rejectAmbiguousPath(req, res, next) {
  if (req.path.includes('//') || req.path.endsWith('/')) {
    return res.status(400).json({ error: 'ambiguous_path' });
  }
  next();
}

router.use(requireAuth, rejectAmbiguousPath);

router.get('/api/v5/users/:id', requireSelf('id'), (req, res) => {
  const user = findUser(req.app.locals.db, strictInt(req.params.id));
  if (!user) return res.status(404).json({ error: 'not_found' });
  res.json({ user: privateUser(user) });
});
```

The secure app rejects ambiguous forms centrally and applies the ownership
policy to the route itself, so there is no path-based branch to bypass.

## 12. Prevention

- Normalize once, at the edge, and reject ambiguous paths.
- Never make authorization depend on trailing-slash presence.
- Use a single router registration per resource.
- Add tests for canonical, trailing-slash, and double-slash forms.
- Keep proxy and application normalization rules identical.

## 13. Common Misconceptions

- **"Express rejects trailing slashes."** It does not by default.
- **"A 301 redirect proves safety."** The redirect may drop the guard or point
  to an unprotected route.
- **"Only this one route is affected."** Any route with a path-based guard can
  have the same flaw.

## 14. Knowledge Check

1. Why does Express match `/9` and `/9/` to the same route?
2. What does `req.path` contain, and what does `req.url` contain?
3. Why is skipping a guard for "normalized" paths dangerous?
4. How would you test a proxy that strips slashes?
5. Where should normalization happen in a secure architecture?

## 15. Practical Exercise

Request `/api/v5/users/9/` against the vulnerable and secure apps. Then modify
the vulnerable guard to reject trailing slashes and verify the bypass closes.
Finally, add a test that asserts the secure app returns `400` for the ambiguous
form.

## 16. Instructor Notes

Draw two boxes: the guard sees one string, the router sees another. Ask students
which component should own normalization. Emphasize that the fix is central
rejection, not adding another `if` to every handler. Suggested duration: 60
minutes.

Previous: [Chapter 1](01-basic-idor-bola.md) ·
Next: [Chapter 3 — Double Slash and URL Parsing](03-double-slash-url-parsing.md).
