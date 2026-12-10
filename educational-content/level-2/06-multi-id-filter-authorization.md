# Level 2, Chapter 6 — Multi-ID and Filter Parameter Authorization

> **Lab:** [`modules/01-basic-idor`](../../modules/01-basic-idor/README.md) ·
> lesson F.

## 1. Introduction

Many APIs accept a list of identifiers: `?id=10,9`, `?ids=10&ids=9`, or a JSON
array. The authorization code checks one value; the data layer processes all of
them. The caller receives objects they were never authorized to see.

## 2. Technical Background

Query parsers may return a string, an array, or a comma-separated string. A
handler might split on commas, coerce each element, and query with `IN (...)`. If
the policy checks the first element, or treats the whole string as one identity,
the remaining elements are unchecked. This is an object-collection policy bug
rather than a simple missing guard.

## 3. Why Does It Happen?

- The developer writes `const id = req.query.id` and checks `id !== user.id`.
- The handler later splits the string or iterates an array.
- A filter endpoint is considered "just a search" and receives no policy.
- Tests use a single ID.

## 4. Vulnerable Code

```js
router.get('/api/users', (req, res) => {
  const supplied = String(req.query.id ?? req.userId);
  const ids = supplied.split(',').map((v) => parseInt(v, 10));

  // Checks only the first element.
  if (ids[0] !== req.userId && req.user.role !== 'admin') {
    return res.status(403).json({ error: 'forbidden', checked: ids[0] });
  }

  const users = ids
    .map((id) => findUser(req.app.locals.db, id))
    .filter(Boolean)
    .map(privateUser);

  res.json({ users });
});
```

## 5. Line-by-Line Explanation

- `String(...)` flattens the query value into text. A repeated parameter would
  become `"10,9"` here, which hides the array from the policy.
- `.split(',')` turns the text into a list; `parseInt` converts each part.
- `ids[0]` is the only element compared to `req.userId`.
- `.map(...)` fetches every element, including Bob's ID.
- `.filter(Boolean)` silently drops nonexistent IDs, so the response can contain
  a subset with no indication that some were rejected.

## 6. Normal Application Behavior

```http
GET /lab/basic-idor/api/users?id=10 HTTP/1.1
Authorization: Bearer token-alice
```

`200 OK` with one user, Alice.

## 7. Vulnerable Behavior

```http
GET /lab/basic-idor/api/users?id=10,9 HTTP/1.1
Authorization: Bearer token-alice
```

```http
HTTP/1.1 200 OK
{"users":[{"id":10,...},{"id":9,"username":"bob",...}]}
```

## 8. Practical Testing Methodology

1. Send a single ID, then a comma-separated pair, then a repeated parameter.
2. Put the authorized ID first and the target second; then reverse the order.
3. Try JSON arrays and nested objects in the body.
4. Compare the number of returned objects to the number requested.
5. Test negative, zero, duplicate, and non-numeric elements.
6. Check whether an error for one element rejects the whole request or only
   that element.

## 9. Request and Response Analysis

```http
GET /lab/basic-idor/api/users?id=10,9 HTTP/1.1
Host: localhost:3000
Authorization: Bearer token-alice
```

```http
HTTP/1.1 200 OK
Content-Type: application/json

{"users":[{"id":10,"username":"alice"},{"id":9,"username":"bob"}]}
```

## 10. Root Cause

The policy quantifies over one element while the data access quantifies over
many. The authorization decision and the operation have different scopes.

## 11. Secure Implementation

```js
router.get('/api/users', (req, res) => {
  const raw = String(req.query.id ?? req.userId);
  const ids = raw.split(',').map(strictInt);

  if (ids.some((id) => Number.isNaN(id))) {
    return res.status(400).json({ error: 'every_id_must_be_an_integer' });
  }
  if (req.user.role !== 'admin' && ids.some((id) => id !== req.userId)) {
    return res.status(403).json({ error: 'forbidden' });
  }

  const users = ids.map((id) => findUser(req.app.locals.db, id))
    .filter(Boolean)
    .map(privateUser);
  res.json({ users });
});
```

The secure module rejects the whole request if any ID is not the caller's,
rather than silently returning the permitted subset.

## 12. Prevention

- Define the collection policy explicitly: all-or-nothing or filtered response.
- Validate every element before querying.
- Reject duplicate and ambiguous parameter forms.
- Do not mix comma-separated and repeated-parameter conventions.
- Add tests for mixed-owner lists.

## 13. Common Misconceptions

- **"The first ID is the only one that matters."** The handler usually processes
  all of them.
- **"Filtering the response is enough."** It can still leak existence and timing;
  decide deliberately.
- **"This is only a read issue."** Bulk update and delete endpoints have the
  same pattern with worse impact.

## 14. Knowledge Check

1. Why does `ids[0]` not represent the request's scope?
2. What is the difference between rejecting a request and filtering results?
3. How can a repeated query parameter hide an array from a guard?
4. Why should an all-or-nothing policy be documented?
5. What write operations use collection identifiers?

## 15. Practical Exercise

Request `?id=10,9`, `?id=9,10`, `?id=10&id=9`, and `?id=10,abc` against both
apps. Record which requests succeed and how many objects are returned. Then
implement an all-or-nothing policy and a filtered policy, and explain the
trade-off.

## 16. Instructor Notes

The core lesson is scope: a policy for a collection must cover the collection.
Ask students to write the policy in English before writing code. The phrase
"Alice may read only her own record" must become "every requested ID must equal
Alice's ID, or the request is denied." Suggested duration: 75 minutes.

Previous: [Chapter 5](05-subpath-endpoint-variants.md) ·
Next: [Chapter 7 — Type Confusion](07-type-confusion.md).
