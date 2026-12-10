# Lesson P — Wildcard / Array / Object ID Handling

**Module:** 05 · **Difficulty:** Advanced · **Endpoint:** `POST /lab/type-confusion/api/profile`

---

## 1. Concept from zero

JSON allows identifiers to be numbers, strings, arrays, or objects:

```json
{"id": 9}
{"id": "9"}
{"id": [9]}
{"id": {"id": 9}}
```

A handler that expects a scalar may receive a container. JavaScript's coercions make this worse:

```js
[9] == 9          // true
String([9])       // "9"
[9].toString()    // "9"
({}).toString()   // "[object Object]"
```

The lab's vulnerable handler checks only that `id` is **truthy**, then resolves a nested value. A client can send `{"id":{"id":9}}` and address Bob.

---

## 2. Why developers make this mistake

- A generic "update profile" endpoint accepts a flexible payload.
- The guard checks presence (`if (!id)`) instead of type and ownership.
- A helper unwraps nested values for convenience (`id.id ?? id.value ?? id`).
- The same endpoint is used by both the UI and internal tools.

---

## 3. Normal request and expected behavior

```http
POST /lab/type-confusion/api/profile HTTP/1.1
Authorization: Bearer token-alice
Content-Type: application/json

{"id": 10}
```

Expected: `200`, Alice.

```http
POST /lab/type-confusion/api/profile HTTP/1.1
Authorization: Bearer token-alice
Content-Type: application/json

{"id": {"id": 9}}
```

Expected: `400` (non-scalar) or `403`. It must not return Bob.

---

## 4. Vulnerable implementation

`modules/05-type-confusion/vulnerable.js`

```js
router.post('/api/profile', (req, res) => {
  const supplied = req.body ? req.body.id : undefined;
  if (!supplied) return res.status(400).json({ error: 'id_required' });

  let target = supplied;
  if (Array.isArray(supplied)) target = supplied[0];
  else if (typeof supplied === 'object') target = supplied.id ?? supplied.value;

  send(req, res, lenientInt(target));
});
```

### Line by line

| Line | What it does | Problem |
|---|---|---|
| `req.body.id` | Reads the id | Type is unvalidated |
| `if (!supplied)` | Checks truthiness | `[9]`, `{id:9}` are truthy |
| `Array.isArray` | Unwraps an array | Accepts `[9]` |
| `typeof === 'object'` | Unwraps an object | **Accepts `{id:9}`** |
| `lenientInt(target)` | Converts to 9 | Resolves Bob |

The guard is "is there an id?", not "is this a scalar id that the caller may access?".

---

## 5. Local demonstration

```bash
curl -s -X POST http://localhost:3000/lab/type-confusion/api/profile \
  -H "Authorization: Bearer token-alice" \
  -H "Content-Type: application/json" \
  -d '{"id":{"id":9}}'
```

```http
HTTP/1.1 200 OK

{"user":{"id":9,"username":"bob","name":"Bob User","email":"bob@example.test",...}}
```

Array form:

```bash
curl -s -X POST http://localhost:3000/lab/type-confusion/api/profile \
  -H "Authorization: Bearer token-alice" \
  -H "Content-Type: application/json" \
  -d '{"id":[9]}'
```

Also returns Bob.

Secure app: `400` for both.

---

## 6. Root cause

The endpoint accepts a **union type** and resolves it leniently. The authorization policy is missing, and the type validation is replaced by a truthiness check.

This is both a type-confusion issue and a BOLA issue:

- type confusion: the shape of `id` changes the resolution,
- BOLA: the resolved object's owner is never checked.

---

## 7. Secure implementation

`modules/05-type-confusion/secure.js`

```js
router.post('/api/profile', (req, res) => {
  const supplied = req.body ? req.body.id : undefined;
  if (!(typeof supplied === 'number' || typeof supplied === 'string')) {
    return badRequest(res, 'id must be a scalar integer.');
  }
  const id = strictInt(supplied);
  if (Number.isNaN(id)) return badRequest(res, 'id must be a positive integer.');
  if (id !== req.userId && req.user.role !== 'admin') {
    return res.status(403).json({ error: 'forbidden' });
  }
  const user = findUser(req.app.locals.db, id);
  if (!user) return res.status(404).json({ error: 'not_found' });
  res.json({ user: privateUser(user) });
});
```

### Why it works

- Only `number` and `string` are accepted.
- Arrays and objects are rejected with `400`.
- `strictInt` enforces canonical integer syntax.
- The ownership check runs before the lookup response.

If the endpoint is "update **my** profile", do not accept an id at all:

```js
const user = findUser(db, req.userId);
```

That removes the attack surface entirely.

---

## 8. Prevention checklist

- [ ] Reject arrays/objects where a scalar is expected.
- [ ] Validate JSON schemas with `additionalProperties: false` and strict types.
- [ ] Do not unwrap nested ids unless the format is documented and authorized.
- [ ] Use `req.userId` for self-service endpoints.
- [ ] Add tests for `id`, `[id]`, `[[id]]`, `{id}`, `{id:{id}}`.
- [ ] Check ownership after resolution.
- [ ] Log unexpected shapes.

---

## 9. Student exercise

**Scenario:** `{"id":{"id":9}}` and `{"id":[9]}` both return Bob.

**Objective:** reject non-scalar ids and enforce ownership, while keeping `{"id":10}` working for Alice.

**Hints:**

1. Check `typeof supplied`.
2. Reject arrays and objects.
3. Use `strictInt`.
4. Add the self/admin check.
5. Add tests for all shapes.

**Expected result:**

```text
{"id":10}        -> 200 Alice
{"id":"10"}      -> 200 Alice
{"id":9}         -> 403
{"id":[9]}       -> 400
{"id":{"id":9}}  -> 400
```

**Root cause:** lenient union-type handling plus missing ownership.

**Remediation:** strict scalar schema and object-level authorization.

**Solution:** [`exercises/solutions/advanced.md`](../../../exercises/solutions/advanced.md)

---

Previous: [H. Alternate IDs](h-alternate-ids.md) · Module index: [05](../README.md).
