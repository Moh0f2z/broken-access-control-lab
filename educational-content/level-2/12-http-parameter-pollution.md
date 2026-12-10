# Level 2, Chapter 12 — HTTP Parameter Pollution

> **Lab:** [`modules/04-parameter-pollution`](../../modules/04-parameter-pollution/README.md).

## 1. Introduction

HTTP parameter pollution (HPP) sends the same parameter more than once:
`?user-id=10&user-id=9`. Different layers may keep the first value, the last
value, or an array. If the authorization layer reads the first and the handler
reads the last, one request carries two identities.

## 2. Technical Background

Express's default query parser turns repeated names into an array. A guard may
use `firstValue`, while the handler uses `lastValue`. The HTTP specification does
not mandate a single application behavior for duplicate query parameters, so
the application must define one. Proxies, WAFs, and backend frameworks often
disagree.

## 3. Why Does It Happen?

- The guard normalizes to one value; the handler reads the raw array.
- Two libraries parse the query differently.
- The developer tests only a single parameter.
- A WAF inspects the first occurrence and forwards all of them.

## 4. Vulnerable Code

```js
router.get('/api/user', (req, res) => {
  const supplied = req.query['user-id'];

  // Guard uses the first value.
  const checked = parseInt(firstValue(supplied) ?? req.userId, 10);
  if (checked !== req.userId && req.user.role !== 'admin') {
    return res.status(403).json({ error: 'forbidden', checked });
  }

  // Handler uses the last value.
  const target = parseInt(lastValue(supplied) ?? req.userId, 10);
  const user = findUser(req.app.locals.db, target);
  res.json({ user });
});
```

## 5. Line-by-Line Explanation

- `req.query['user-id']` is `['10', '9']` for a repeated parameter.
- `firstValue` returns `'10'`; the guard compares it to Alice and allows.
- `lastValue` returns `'9'`; the handler looks up Bob.
- `?? req.userId` only applies when the parameter is absent; it does not protect
  against an array.
- The authorization and the data access read different elements of the same
  input.

## 6. Normal Application Behavior

```http
GET /lab/hpp/api/user?user-id=10 HTTP/1.1
Authorization: Bearer token-alice
```

`200 OK` with Alice's record.

## 7. Vulnerable Behavior

```http
GET /lab/hpp/api/user?user-id=10&user-id=9 HTTP/1.1
Authorization: Bearer token-alice
```

```http
HTTP/1.1 200 OK
{"user":{"id":9,"username":"bob","email":"bob@example.test"}}
```

## 8. Practical Testing Methodology

1. Send each parameter twice with the authorized value first, then the target.
2. Reverse the order.
3. Try three values, empty values, and encoded separators.
4. Test query, form body, and JSON body separately.
5. Compare guard logs with handler results.
6. Check whether the server normalizes to first, last, or array.

## 9. Request and Response Analysis

```http
GET /lab/hpp/api/user?user-id=10&user-id=9 HTTP/1.1
Host: localhost:3000
Authorization: Bearer token-alice
```

```http
HTTP/1.1 200 OK
Content-Type: application/json

{"user":{"id":9,"username":"bob","phone":"+1-555-0109"}}
```

## 10. Root Cause

The authorization layer and the handler resolve duplicate parameters
differently. There is no single canonical value, so the policy checks one input
and the operation uses another.

## 11. Secure Implementation

```js
router.use(requireAuth);

router.use((req, res, next) => {
  for (const key of ['user-id', 'id']) {
    if (Object.prototype.hasOwnProperty.call(req.query, key) &&
        Array.isArray(req.query[key])) {
      return res.status(400).json({ error: 'duplicate_parameter', key });
    }
  }
  next();
});

router.get('/api/user', (req, res) => {
  const raw = req.query['user-id'] ?? req.userId;
  const target = strictInt(raw);
  if (Number.isNaN(target)) return badRequest(res, 'invalid_id');
  if (target !== req.userId && req.user.role !== 'admin') {
    return res.status(403).json({ error: 'forbidden' });
  }
  const user = findUser(req.app.locals.db, target);
  if (!user) return res.status(404).json({ error: 'not_found' });
  res.json({ user: privateUser(user) });
});
```

The secure module rejects duplicate query parameters before the handler runs and
then uses one canonical value for both policy and lookup.

## 12. Prevention

- Define a duplicate-parameter policy and enforce it at the edge.
- Reject arrays unless the endpoint explicitly accepts lists.
- Parse once into a canonical request object.
- Use the same value for authorization and data access.
- Add tests for first/last/reversed duplicates.

## 13. Common Misconceptions

- **"The server uses the first value."** It depends on the parser; Express
  produces an array by default.
- **"A WAF blocks duplicate parameters."** Only if configured to, and the
  backend may still receive them.
- **"This only affects identity."** Duplicates can pollute filters, prices,
  roles, and flags.

## 14. Knowledge Check

1. What does Express do with `?a=1&a=2` by default?
2. Why does `firstValue` in the guard not protect the handler?
3. What is the difference between HPP and JSON parameter pollution?
4. How should an application handle duplicates?
5. Why is "reject the request" safer than "pick one"?

## 15. Practical Exercise

Send `?user-id=10&user-id=9`, the reverse order, and a three-value variant to
both apps. Record the guard result and the returned record. Then add duplicate
rejection and verify all variants return `400`.

## 16. Instructor Notes

Demonstrate the array in `req.query` with a debug route before showing the
bypass. Students often assume the last value always wins; show that the answer
depends on the parser. The fix is not "use the first value consistently" but
"reject ambiguity". Suggested duration: 75 minutes.

Previous: [Chapter 11](11-header-based-routing.md) ·
Next: [Chapter 13 — JSON Parameter Pollution](13-json-parameter-pollution.md).
