# Lesson B — Trailing Slash

**Module:** 02 · **Difficulty:** Intermediate · **Endpoint:** `GET /lab/path-normalization/api/v5/users/:id`

---

## 1. Concept from zero

Express treats `/users/9` and `/users/9/` as the same route by default (`strict routing` is off). Many proxies and WAFs do too — but not all, and not always in the same way.

If an authorization middleware inspects the **raw path suffix** and decides whether to run, a trailing slash can change the decision while the router still reaches the handler.

---

## 2. Why developers make this mistake

- A middleware is written to skip checks for "collection" URLs ending in `/`.
- The code checks `req.path.endsWith('/')` without realizing the same route also matches the object.
- The developer assumes the router will reject `/9/`.
- The behavior differs between Express versions and proxy configurations.

---

## 3. Normal request and expected behavior

```http
GET /lab/path-normalization/api/v5/users/9 HTTP/1.1
Authorization: Bearer token-alice
```

Expected: `403` (Bob's record).

```http
GET /lab/path-normalization/api/v5/users/9/ HTTP/1.1
Authorization: Bearer token-alice
```

Expected: `403` as well. A trailing slash is not a permission.

---

## 4. Vulnerable implementation

`modules/02-path-normalization/vulnerable.js`

```js
function trailingSlashGuard(req, res, next) {
  if (req.path.endsWith('/')) return next(); // BUG: skips the check
  const id = lenientInt(req.params.id);
  if (id !== req.userId && req.user.role !== 'admin') {
    return res.status(403).json({ error: 'forbidden' });
  }
  next();
}

router.get('/api/v5/users/:id', trailingSlashGuard, (req, res) => {
  sendUser(req, res, lenientInt(req.params.id));
});
```

### Line by line

| Line | What it does | Problem |
|---|---|---|
| `req.path.endsWith('/')` | Detects a trailing slash | Treats it as a reason to skip |
| `return next()` | Continues without checking | **The bypass** |
| `lenientInt(req.params.id)` | Parses the id | Accepts `9abc` |
| `sendUser(...)` | Returns the record | Reached without authorization |

Express's non-strict routing means `/9/` still matches `/api/v5/users/:id`. The guard's assumption ("the router will not match this") is false.

---

## 5. Local demonstration

```bash
# Blocked
curl -s -i http://localhost:3000/lab/path-normalization/api/v5/users/9 \
  -H "Authorization: Bearer token-alice"

# Allowed
curl -s -i http://localhost:3000/lab/path-normalization/api/v5/users/9/ \
  -H "Authorization: Bearer token-alice"
```

```http
HTTP/1.1 200 OK

{"user":{"id":9,"username":"bob","name":"Bob User","email":"bob@example.test",...}}
```

Secure app:

```http
HTTP/1.1 400 Bad Request

{"error":"bad_request","message":"Trailing slashes are not accepted."}
```

---

## 6. Root cause

The authorization decision depends on the **surface syntax** of the path rather than the resolved object. The guard and the router use different rules, so there exists a string that the router accepts and the guard ignores.

This is a parser differential, not an Express bug. The same class appears with duplicate slashes, encoded separators, case, and extensions.

---

## 7. Secure implementation

`modules/02-path-normalization/secure.js`

```js
function rejectAmbiguousPath(req, res, next) {
  const url = req.url;
  if (url.includes('//')) return badRequest(res, 'Duplicate slashes are not accepted.');
  if (/%2f|%252f|%5c|%255c/i.test(url)) {
    return badRequest(res, 'Encoded path separators are not accepted.');
  }
  if (/%00|\u0000/i.test(url)) return badRequest(res, 'NUL bytes are not accepted.');
  if (req.path.length > 1 && req.path.endsWith('/')) {
    return badRequest(res, 'Trailing slashes are not accepted.');
  }
  next();
}
router.use(rejectAmbiguousPath);

router.get('/api/v5/users/:id', requireSelf('id'), (req, res) => {
  const user = findUser(req.app.locals.db, strictInt(req.params.id));
  if (!user) return res.status(404).json({ error: 'not_found' });
  res.json({ user: privateUser(user) });
});
```

### Why it works

- The canonical-path rule is applied before routing decisions.
- A trailing slash is rejected instead of silently changing policy.
- The ownership guard runs on every matched route.
- The guard uses the same strict parser as the handler.

If rejecting slashes is too strict for your API, normalize them **once** and ensure the guard sees the normalized path. Never let the presence of a slash decide whether authorization runs.

---

## 8. Prevention checklist

- [ ] Do not skip authorization based on path shape.
- [ ] Reject or normalize trailing slashes before routing.
- [ ] Keep `strict routing` consistent with the documented API.
- [ ] Ensure proxies apply the same normalization as the origin.
- [ ] Test both `/9` and `/9/` for every object route.
- [ ] Test `//9`, `/./9`, and `/9/../9`.

---

## 9. Student exercise

**Scenario:** `/users/9` is blocked, `/users/9/` is not.

**Objective:** make both return `403` for Alice, and keep Alice's own record accessible at both forms (or reject the trailing-slash form with `400`).

**Hints:**

1. Remove the `endsWith('/')` bypass.
2. Add a canonical-path middleware.
3. Decide whether to reject or normalize.
4. Add tests for `/10`, `/10/`, `/9`, `/9/`.

**Expected result:**

```text
/10   -> 200
/10/  -> 200 or 400
/9    -> 403
/9/   -> 403 or 400
```

**Root cause:** authorization keyed to raw syntax instead of the resolved object.

**Remediation:** canonicalize first, then authorize the resolved object.

**Solution:** [`exercises/solutions/intermediate.md`](../../../exercises/solutions/intermediate.md)

---

Next: [C. Double slash](c-double-slash.md).
