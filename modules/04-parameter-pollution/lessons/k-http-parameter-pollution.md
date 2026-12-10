# Lesson K — HTTP Parameter Pollution (HPP)

**Module:** 04 · **Difficulty:** Intermediate · **Endpoint:** `GET /lab/hpp/api/user?user-id=10&user-id=9`

---

## 1. Concept from zero

HTTP allows the same query parameter to appear more than once:

```http
GET /api/user?user-id=10&user-id=9
```

There is no single correct interpretation. Frameworks and languages choose:

| Parser | Result |
|---|---|
| Express 4 (`qs`) | `['10', '9']` |
| Express 5 (`querystring`) | `['10', '9']` |
| PHP | last value (`9`) |
| Some Java frameworks | first value (`10`) |
| Some WAFs | concatenated or first |

If the guard reads one element and the controller reads another, the request has two identities.

---

## 2. Why developers make this mistake

- The guard was written for a string and uses `req.query['user-id']` directly.
- The handler uses `firstValue`/`lastValue` helpers inconsistently.
- The code was ported from a framework with different duplicate handling.
- Nobody tests duplicate keys; the UI never sends them.

---

## 3. Normal request and expected behavior

```http
GET /lab/hpp/api/user?user-id=10 HTTP/1.1
Authorization: Bearer token-alice
```

Expected: `200`, Alice.

```http
GET /lab/hpp/api/user?user-id=10&user-id=9 HTTP/1.1
Authorization: Bearer token-alice
```

Expected: `400` (ambiguous) or a deterministic decision that never returns Bob. The safest behavior is rejection.

---

## 4. Vulnerable implementation

`modules/04-parameter-pollution/vulnerable.js`

```js
router.get('/api/user', (req, res) => {
  const supplied = req.query['user-id'];

  // Authorization decision uses the first value.
  const checked = lenientInt(firstValue(supplied) ?? req.userId);
  if (checked !== req.userId && req.user.role !== 'admin') {
    return res.status(403).json({ error: 'forbidden', checked });
  }

  // The controller uses the last value.
  const target = lenientInt(lastValue(supplied) ?? req.userId);
  const user = findUser(req.app.locals.db, target);
  if (!user) return res.status(404).json({ error: 'not_found' });
  res.json({
    user: privateUser(user),
    suppliedType: Array.isArray(supplied) ? 'array' : typeof supplied
  });
});
```

### Line by line

| Line | What it does | Problem |
|---|---|---|
| `req.query['user-id']` | Reads the parameter | Express returns an array for duplicates |
| `firstValue(supplied)` | Guard uses index 0 (`10`) | Alice passes |
| `lastValue(supplied)` | Handler uses index 1 (`9`) | **Bob is returned** |
| `suppliedType` | Reveals the array | Helpful for the demo |

The guard and the handler both "use the parameter", but they do not use the same value. The decision and the action are inconsistent.

---

## 5. Local demonstration

```bash
curl -s "http://localhost:3000/lab/hpp/api/user?user-id=10&user-id=9" \
  -H "Authorization: Bearer token-alice"
```

```http
HTTP/1.1 200 OK

{"user":{"id":9,"username":"bob","name":"Bob User","email":"bob@example.test",...},
 "suppliedType":"array"}
```

The guard saw `10`, the controller returned `9`.

Secure app:

```http
HTTP/1.1 400 Bad Request

{"error":"bad_request","message":"Duplicate query parameter: user-id"}
```

---

## 6. Root cause

The application accepts an ambiguous request and resolves it differently in two places. This is a **parser differential** inside the same framework.

HPP is not limited to authorization. It can also cause:

- price or quantity duplication in carts,
- filter bypasses,
- log injection,
- cache key confusion,
- WAF bypass.

The authorization version is especially dangerous because the guard and the handler can disagree about **who** is being served.

---

## 7. Secure implementation

`modules/04-parameter-pollution/secure.js`

```js
router.use(rejectDuplicateQuery('user-id', 'id'));

router.get('/api/user', (req, res) => {
  const supplied = req.query['user-id'];
  if (supplied !== undefined) {
    if (typeof supplied !== 'string') {
      return badRequest(res, 'user-id must be a single value.');
    }
    const id = strictInt(supplied);
    if (Number.isNaN(id)) return badRequest(res, 'user-id must be a positive integer.');
    if (id !== req.userId && req.user.role !== 'admin') {
      return forbidden(res, 'You may only read your own record.');
    }
  }

  const user = findUser(req.app.locals.db, req.userId);
  res.json({ user: privateUser(user) });
});
```

`rejectDuplicateQuery`:

```js
function rejectDuplicateQuery(...names) {
  return (req, res, next) => {
    for (const name of names) {
      if (Array.isArray(req.query[name])) {
        return badRequest(res, `Duplicate query parameter: ${name}`);
      }
    }
    next();
  };
}
```

### Why it works

- Duplicates are rejected before any decision.
- The value is type-checked and parsed strictly.
- The handler uses the **session** identity, not the query.
- If the parameter is supplied, it is validated against the session.

Alternatives:

- configure the query parser to keep one value and document it,
- normalize the query into a map of scalars,
- use a schema validator that rejects arrays for scalar fields.

Rejection is preferable because it cannot be misinterpreted by a future layer.

---

## 8. Prevention checklist

- [ ] Reject duplicate query parameters for security-relevant fields.
- [ ] Use scalar type checks (`typeof === 'string'`).
- [ ] Do not mix `firstValue` and `lastValue` across layers.
- [ ] Prefer the session identity over query-supplied identity.
- [ ] Test `?id=10&id=9`, `?id[]=9`, and array-style inputs.
- [ ] Apply the same rule to body and headers.
- [ ] Log rejected duplicates for detection.

---

## 9. Student exercise

**Scenario:** `?user-id=10&user-id=9` lets Alice read Bob's profile.

**Objective:** reject duplicate parameters and keep the single-value case working.

**Hints:**

1. Add a middleware that checks `Array.isArray(req.query['user-id'])`.
2. Return `400`.
3. Validate the single value strictly.
4. Prefer `req.userId` for the actual lookup.
5. Add tests for no parameter, one own, one foreign, and duplicates.

**Expected result:**

```text
(no param)                 -> 200 Alice
?user-id=10                -> 200 Alice
?user-id=9                 -> 403
?user-id=10&user-id=9      -> 400
?user-id=9&user-id=10      -> 400
```

**Root cause:** inconsistent interpretation of a duplicate parameter.

**Remediation:** reject duplicates, use one parser, resolve identity from the session.

**Solution:** [`exercises/solutions/intermediate.md`](../../../exercises/solutions/intermediate.md)

---

Module index: [04](../README.md).
