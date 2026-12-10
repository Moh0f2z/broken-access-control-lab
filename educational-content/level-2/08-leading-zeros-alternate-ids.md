# Level 2, Chapter 8 — Leading Zeros and Alternate ID Representations

> **Lab:** [`modules/05-type-confusion`](../../modules/05-type-confusion/README.md)
> and [`modules/03-api-versioning`](../../modules/03-api-versioning/README.md).

## 1. Introduction

The same object can be represented as `9`, `09`, `009`, `+9`, `9.0`, or `%39`.
If one layer compares the raw string while another converts it to a number, a
request can be authorized under one representation and resolved under another.
Leading zeros are the simplest example.

## 2. Technical Background

`parseInt('09', 10)` is `9`; `Number('09')` is `9`; `'09' === '9'` is false.
A string-based policy may reject `"09"` while a numeric lookup accepts it, or
vice versa. Cache keys, rate-limit buckets, and denylists that use the raw string
can also treat the variants as different objects.

## 3. Why Does It Happen?

- The guard compares `req.params.id !== String(req.userId)`.
- The data layer uses `parseInt` or `Number`.
- A denylist blocks `9` but not `09`.
- A cache stores one representation and serves it for another.

## 4. Vulnerable Code

```js
router.get('/api/v5/users/:id', (req, res) => {
  // String comparison: "09" is not "10", so Alice is denied...
  if (req.params.id !== String(req.userId) && req.user.role !== 'admin') {
    return res.status(403).json({ error: 'forbidden' });
  }

  // ...but the lookup normalizes the value.
  const id = parseInt(req.params.id, 10);
  const user = findUser(req.app.locals.db, id);
  res.json({ user });
});
```

This particular example denies `09` for Alice. The dangerous inversion is a
policy that checks a normalized value while a downstream system keys on the raw
one, or a denylist that only lists canonical IDs. The lab's lenient parser
demonstrates the normalization step; the chapter asks you to reason about both
directions.

## 5. Line-by-Line Explanation

- `req.params.id` is a string; `String(req.userId)` is `"10"`.
- The strict comparison is representation-sensitive.
- `parseInt` maps `"09"` to `9`, discarding the leading zero.
- The record returned is determined by the parsed value, not the string.
- Any system that records or caches the raw string sees a different identifier
  from the one that selected the record.

## 6. Normal Application Behavior

```http
GET /lab/type-confusion/api/v5/users/10 HTTP/1.1
Authorization: Bearer token-alice
```

`200 OK` for Alice.

## 7. Vulnerable Behavior

The lab's numeric route rejects `09` for Alice because it normalizes before the
owner check. To see the class of bug, change the policy to compare raw strings
and the lookup to parse, then request:

```http
GET /api/v5/users/09 HTTP/1.1
Authorization: Bearer token-alice
```

If the policy compares `"09"` to `"10"`, it denies; if it compares parsed `9` to
`10`, it also denies. The bypass appears when the authorized user is `9` and the
target is `09` under a raw-string policy, or when a denylist blocks `9` but not
`09`. The lesson is to choose one canonical representation and use it everywhere.

## 8. Practical Testing Methodology

1. Generate variants: leading zeros, `+9`, `9.0`, `9e0`, `0x9`, `%39`, and
   whitespace.
2. Send each to read, update, delete, and search endpoints.
3. Observe which layer normalizes: route match, policy, lookup, cache.
4. Test denylist and rate-limit bypasses with the same variants.
5. Check whether logs and audit trails record the raw or canonical value.
6. Use only IDs you are authorized to test.

## 9. Request and Response Analysis

```http
GET /lab/type-confusion/api/v5/users/09 HTTP/1.1
Host: localhost:3000
Authorization: Bearer token-alice
```

```http
HTTP/1.1 403 Forbidden
Content-Type: application/json

{"error":"forbidden","route":"numeric"}
```

A denial here does not mean the class is absent. Inspect the policy and lookup:
the lab uses `parseInt` for both, so it is consistent on this route. The
canonicalization bug appears when the two disagree.

## 10. Root Cause

Multiple representations of one identifier are accepted, but the policy, lookup,
cache, or audit layer does not share a canonical form.

## 11. Secure Implementation

```js
function canonicalId(value) {
  if (typeof value !== 'string' || !/^[1-9]\d*$/.test(value)) return null;
  const id = Number(value);
  return Number.isSafeInteger(id) ? id : null;
}

router.get('/api/v5/users/:id', requireAuth, (req, res) => {
  const id = canonicalId(req.params.id);
  if (id === null) return res.status(400).json({ error: 'invalid_id' });
  if (id !== req.userId && req.user.role !== 'admin') {
    return res.status(403).json({ error: 'forbidden' });
  }
  const user = findUser(req.app.locals.db, id);
  if (!user) return res.status(404).json({ error: 'not_found' });
  res.json({ user: privateUser(user) });
});
```

Reject leading zeros and alternate forms rather than normalizing them silently.
If the business requires accepting `09`, canonicalize before every policy,
lookup, cache, and audit operation.

## 12. Prevention

- Define a canonical identifier grammar and enforce it at the edge.
- Use the same parser for policy, data access, cache, and logging.
- Reject non-canonical forms with `400`.
- Do not use raw request strings as cache or rate-limit keys.
- Test variants in automated route tests.

## 13. Common Misconceptions

- **"Leading zeros are harmless."** They are harmless only if every layer
  normalizes identically.
- **"The database will reject it."** Databases often coerce strings to integers.
- **"The WAF blocks it."** A WAF rule may canonicalize differently from the app.

## 14. Knowledge Check

1. Why is `'09' === '9'` false while `parseInt('09') === 9`?
2. How can a denylist be bypassed with a leading zero?
3. Why should cache keys use canonical IDs?
4. What is the risk of logging raw identifiers?
5. Where would you enforce the canonical grammar?

## 15. Practical Exercise

Write a table of at least eight representations of user 9. For each, record what
`parseInt`, `Number`, strict validation, and a raw string comparison return. Then
write a policy that uses one canonical value and prove that every representation
is either rejected or resolves to the same authorized object.

## 16. Instructor Notes

This chapter is about representation, not a single payload. Ask students to find
every place an identifier is used: route, policy, database, cache, logs, audit.
The bug usually lives at the boundary between two of them. Suggested duration:
60 minutes.

Previous: [Chapter 7](07-type-confusion.md) ·
Next: [Chapter 9 — URL Encoding and Decoding](09-url-encoding-decoding.md).
