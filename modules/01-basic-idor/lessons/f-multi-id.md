# Lesson F — Multi-ID / Filter Parameter Abuse

**Module:** 01 · **Difficulty:** Beginner–Intermediate · **Endpoint:** `GET /lab/basic-idor/api/users?id=10,9`

---

## 1. Concept from zero

Many APIs allow a filter to fetch several records at once:

```http
GET /api/users?id=10,9
```

The authorization question is not "did the caller own the **first** id?" but "may the caller read **every** object that will be returned?".

A common bug is to validate the first element and then pass the whole list to the database.

---

## 2. Why developers make this mistake

- The code was originally single-id and was extended to support a comma-separated list.
- The guard was written for `req.query.id` as a string and does not consider lists.
- The handler trusts that `ids[0]` represents the whole request.
- Bulk endpoints are often added later and receive less review.

---

## 3. Normal request and expected behavior

```http
GET /lab/basic-idor/api/users?id=10 HTTP/1.1
Authorization: Bearer token-alice
```

Expected: `200`, Alice's record.

```http
GET /lab/basic-idor/api/users?id=10,9 HTTP/1.1
Authorization: Bearer token-alice
```

Expected: `403`, because the response would include Bob.

A correct implementation can also return only the records the caller may see:

```json
{"users":[{"id":10,...}]}
```

but silently dropping records can hide a policy bug. For a strict lab, return `403`.

---

## 4. Vulnerable implementation

`modules/01-basic-idor/vulnerable.js`

```js
router.get('/api/users', (req, res) => {
  const raw = String(req.query.id ?? req.userId);
  const ids = raw.split(',').map((v) => lenientInt(v)).filter((v) => !Number.isNaN(v));

  const first = ids[0];
  if (first !== req.userId && req.user.role !== 'admin') {
    return res.status(403).json({ error: 'forbidden' });
  }

  const users = ids
    .map((id) => findUser(req.app.locals.db, id))
    .filter(Boolean)
    .map(privateUser);
  res.json({ users });
});
```

### Line by line

| Line | What it does | Problem |
|---|---|---|
| `String(req.query.id ?? req.userId)` | Reads the filter or defaults to self | Fine |
| `.split(',')` | Builds a list | The list can contain any ids |
| `.map(lenientInt)` | Parses each id | Accepts malformed ids |
| `const first = ids[0]` | Selects one element to check | **Only the first is authorized** |
| `if (first !== req.userId ...)` | Compares the first | The rest are unchecked |
| `.map(findUser).map(privateUser)` | Returns every id | **The leak** |

The guard and the data access operate on different sets: `{ids[0]}` versus `ids`.

---

## 5. Local demonstration

```bash
curl -s "http://localhost:3000/lab/basic-idor/api/users?id=10,9" \
  -H "Authorization: Bearer token-alice"
```

```http
HTTP/1.1 200 OK

{"users":[
  {"id":10,"username":"alice","name":"Alice User",...},
  {"id":9,"username":"bob","name":"Bob User","email":"bob@example.test",...}
]}
```

The response contains Bob's private record even though Alice only "owned" the first id.

Secure app:

```bash
curl -s -i "http://localhost:3001/lab/basic-idor/api/users?id=10,9" \
  -H "Authorization: Bearer token-alice"
```

```http
HTTP/1.1 403 Forbidden

{"error":"forbidden","message":"You may only read your own record."}
```

---

## 6. Root cause

The authorization predicate was applied to a **sample** of the request rather than to the **result set**. This is a general pattern:

- check one id, return many,
- check the parent, return children,
- check the page number, return rows from other pages,
- check the first file in a batch upload.

The policy must cover every object that leaves the server.

---

## 7. Secure implementation

`modules/01-basic-idor/secure.js`

```js
router.get('/api/users', (req, res) => {
  const requested = String(req.query.id ?? req.userId)
    .split(',')
    .map(strictInt);

  if (requested.some((id) => Number.isNaN(id))) {
    return badRequest(res, 'Every id must be a positive integer.');
  }
  if (req.user.role !== 'admin' && requested.some((id) => id !== req.userId)) {
    return forbidden(res, 'You may only read your own record.');
  }

  const users = requested
    .map((id) => findUser(req.app.locals.db, id))
    .filter(Boolean)
    .map(privateUser);
  res.json({ users });
});
```

### Why it works

- `strictInt` rejects malformed elements.
- `some(...)` checks **every** requested id.
- The request is denied if any id is foreign (unless admin).
- Only after the full list passes does the handler query.

Alternatives:

- filter the query by owner: `users.filter(u => u.id === req.userId)`,
- cap the number of ids to prevent abuse,
- reject duplicates,
- use a POST body with a schema and validate each element.

---

## 8. Prevention checklist

- [ ] Authorize every element of a batch/filter.
- [ ] Reject malformed elements before querying.
- [ ] Cap list size and reject duplicates.
- [ ] Prefer owner-scoped queries.
- [ ] Test `?id=self,other` and `?id=other,self`.
- [ ] Test duplicate keys (`?id=10&id=9`) separately (see Module 04).

---

## 9. Student exercise

**Scenario:** `GET /api/users?id=...` accepts a comma-separated list. Alice can request `10,9` and receives both records.

**Objective:** deny the request when any id is not the caller's, while still allowing `?id=10`, `?id=10,10` (if you choose), and admin access.

**Hints:**

1. Parse every element strictly.
2. Use `Array.prototype.every` or `some`.
3. Decide whether duplicate own ids are allowed.
4. Add tests for `10`, `9`, `10,9`, and `9,10`.

**Expected result:**

```text
? id=10        -> 200 [10]
?id=9          -> 403
?id=10,9       -> 403
?id=9,10       -> 403
?id=10,10      -> 200 [10,10] (or 400, if duplicates are rejected)
```

**Root cause:** partial authorization of a multi-object request.

**Remediation:** validate the full result set, or scope the query to the caller.

**Solution:** [`exercises/solutions/beginner.md`](../../../exercises/solutions/beginner.md)

---

Previous: [A. Basic IDOR / BOLA](a-basic-idor-bola.md) · Next: [R. Query identity](r-query-identity.md).
