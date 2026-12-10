# Level 2, Chapter 7 — Type Confusion and Numeric Route Patterns

> **Lab:** [`modules/05-type-confusion`](../../modules/05-type-confusion/README.md) ·
> lesson G.

## 1. Introduction

A route can require a numeric-looking ID while a fallback route accepts anything.
The fallback may parse the value leniently, so `/users/9abc` reaches user 9
without passing the numeric route's guard. The vulnerability is a mismatch
between route selection, parsing, and authorization.

## 2. Technical Background

Express supports parameter constraints such as `:id(\\d+)`. A request that fails
the constraint can fall through to a later route with the same prefix. Separately,
`parseInt('9abc', 10)` returns `9`. If the fallback has no guard, the attacker
gets a second path to the same record.

## 3. Why Does It Happen?

- A numeric route is protected; a catch-all fallback is added for "compatibility".
- The fallback uses `parseInt` or `Number` without strict validation.
- The developer assumes only the documented route can resolve the object.
- Tests never send non-canonical IDs.

## 4. Vulnerable Code

```js
router.get('/api/v5/users/:id(\\d+)', (req, res) => {
  const id = parseInt(req.params.id, 10);
  if (id !== req.userId && req.user.role !== 'admin') {
    return res.status(403).json({ error: 'forbidden', route: 'numeric' });
  }
  send(req, res, id);
});

// Fallback for "non-numeric" IDs: no guard.
router.get('/api/v5/users/:id', (req, res) => {
  send(req, res, parseInt(req.params.id, 10));
});
```

## 5. Line-by-Line Explanation

- The first route only matches strings made entirely of digits.
- `parseInt` on a matching numeric string is safe here, but it is still a
  converter, not a validator.
- The second route matches `9abc`, because no constraint is present.
- `parseInt('9abc', 10)` returns `9`, so the fallback resolves Bob's record.
- No owner comparison runs on the fallback path.

## 6. Normal Application Behavior

```http
GET /lab/type-confusion/api/v5/users/10 HTTP/1.1
Authorization: Bearer token-alice
```

The numeric route matches and returns Alice's record.

## 7. Vulnerable Behavior

```http
GET /lab/type-confusion/api/v5/users/9abc HTTP/1.1
Authorization: Bearer token-alice
```

```http
HTTP/1.1 200 OK
{"user":{"id":9,"username":"bob","email":"bob@example.test"}}
```

## 8. Practical Testing Methodology

1. For every numeric-looking path, append letters, spaces, `%20`, and symbols.
2. Try leading `+`, `-`, decimals, exponents, and hexadecimal forms.
3. Test whether a constraint route exists and what matches the fallback.
4. Compare `parseInt`, `Number`, and strict validation behavior.
5. Check the same values in query and body parameters.
6. Verify the returned object, not only the status code.

## 9. Request and Response Analysis

```http
GET /lab/type-confusion/api/v5/users/9abc HTTP/1.1
Host: localhost:3000
Authorization: Bearer token-alice
```

```http
HTTP/1.1 200 OK
Content-Type: application/json

{"user":{"id":9,"username":"bob","email":"bob@example.test","phone":"+1-555-0109"}}
```

## 10. Root Cause

More than one route resolves the same object, but only one applies the policy.
The fallback's lenient parser turns a malformed identifier into a valid one.

## 11. Secure Implementation

```js
function parseId(value) {
  if (typeof value !== 'string' || !/^[1-9]\d*$/.test(value)) return null;
  const id = Number(value);
  return Number.isSafeInteger(id) ? id : null;
}

router.get('/api/v5/users/:id', (req, res) => {
  const id = parseId(req.params.id);
  if (id === null) return res.status(400).json({ error: 'invalid_id' });
  if (id !== req.userId && req.user.role !== 'admin') {
    return res.status(403).json({ error: 'forbidden' });
  }
  const user = findUser(req.app.locals.db, id);
  if (!user) return res.status(404).json({ error: 'not_found' });
  res.json({ user: privateUser(user) });
});
```

One canonical route, one strict parser, one policy. Remove the fallback or give
it the same validation and guard.

## 12. Prevention

- Parse identifiers once with a strict function.
- Reject non-canonical forms instead of coercing them.
- Avoid duplicate routes that resolve the same resource.
- Apply policy at the resource level, not per route pattern.
- Test parser edge cases as part of the route test suite.

## 13. Common Misconceptions

- **"A numeric regex is validation."** It only constrains the route; the parser
  and policy still matter.
- **"`parseInt` is safe because it returns a number."** It returns a prefix and
  silently ignores the rest.
- **"The fallback returns 404."** Verify; it may resolve a record.

## 14. Knowledge Check

1. What does `:id(\\d+)` match, and what does it reject?
2. Why does `parseInt('9abc', 10)` return 9?
3. How does a fallback route bypass a guard on the primary route?
4. What is the difference between `Number('9abc')` and `parseInt('9abc', 10)`?
5. Where should strict parsing occur?

## 15. Practical Exercise

Send `/9abc`, `/9.5`, `/09`, `/0x63`, and `/%39` to the vulnerable route. Record
which ones resolve a user. Then replace the fallback with a strict parser and
verify all non-canonical forms return `400`.

## 16. Instructor Notes

This is the first lesson where route matching and parsing interact. Draw the
route table and hand-trace `9abc`: which route matches, what does the parser
return, which policy runs? Students often fix `parseInt` but leave the duplicate
route; insist on removing the second path. Suggested duration: 75 minutes.

Previous: [Chapter 6](06-multi-id-filter-authorization.md) ·
Next: [Chapter 8 — Leading Zeros and Alternate IDs](08-leading-zeros-alternate-ids.md).
