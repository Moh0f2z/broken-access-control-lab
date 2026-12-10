# Level 2, Chapter 17 — Arrays and Nested Object Parameters

> **Lab:** [`modules/05-type-confusion`](../../modules/05-type-confusion/README.md) ·
> lesson P.

## 1. Introduction

A JSON field can be a string, number, array, or object. If the guard checks only
that a value exists, an attacker can send `[9]` or `{"id":9}` and rely on the
handler's normalization to resolve the target. The shape of the value becomes
the bypass.

## 2. Technical Background

`if (!supplied)` rejects `null`, `undefined`, `false`, `0`, and `''`, but accepts
`[]`, `{}`, `"false"`, and `[9]`. A handler may then take `supplied[0]` or
`supplied.id` without re-checking the policy. Type confusion is the gap between
the guard's truthiness check and the handler's structural access.

## 3. Why Does It Happen?

- The guard checks presence, not type or ownership.
- The handler supports "flexible" input shapes.
- Validation happens after normalization.
- Tests only send a scalar ID.

## 4. Vulnerable Code

```js
router.post('/api/profile', (req, res) => {
  const supplied = req.body ? req.body.id : undefined;
  if (!supplied) return res.status(400).json({ error: 'id_required' });

  let target = supplied;
  if (Array.isArray(supplied)) target = supplied[0];
  else if (typeof supplied === 'object') target = supplied.id ?? supplied.value;

  send(req, res, parseInt(target, 10)); // no owner check
});
```

## 5. Line-by-Line Explanation

- `!supplied` accepts an array or object because both are truthy.
- `Array.isArray` handles `[9]`; the first element becomes the target.
- `typeof supplied === 'object'` handles `{"id":9}` or `{"value":9}`.
- `parseInt` converts the result to a number.
- No comparison to `req.userId` occurs, so `[9]` returns Bob.

## 6. Normal Application Behavior

```http
POST /lab/type-confusion/api/profile HTTP/1.1
Authorization: Bearer token-alice
Content-Type: application/json

{"id":10}
```

`200 OK` with Alice.

## 7. Vulnerable Behavior

```http
POST /lab/type-confusion/api/profile HTTP/1.1
Authorization: Bearer token-alice
Content-Type: application/json

{"id":[9]}
```

```http
HTTP/1.1 200 OK
{"user":{"id":9,"username":"bob","email":"bob@example.test"}}
```

`{"id":{"value":9}}` works the same way.

## 8. Practical Testing Methodology

1. Send scalar, array, object, `null`, `false`, `0`, and empty string.
2. Try arrays with multiple elements and mixed types.
3. Try nested objects: `{"id":{"id":9}}`.
4. Test whether the guard and handler normalize differently.
5. Check whether the endpoint accepts form-encoded bodies.
6. Record the exact shape that reached the object.

## 9. Request and Response Analysis

```http
POST /lab/type-confusion/api/profile HTTP/1.1
Host: localhost:3000
Authorization: Bearer token-alice
Content-Type: application/json

{"id":[9]}
```

```http
HTTP/1.1 200 OK
Content-Type: application/json

{"user":{"id":9,"username":"bob","phone":"+1-555-0109"}}
```

## 10. Root Cause

The guard treats "value exists" as "value is a valid, authorized identifier".
The handler then accepts multiple shapes and normalizes one into an object
reference.

## 11. Secure Implementation

```js
router.post('/api/profile', (req, res) => {
  const supplied = req.body ? req.body.id : undefined;
  const id = strictInt(supplied); // rejects arrays and objects

  if (Number.isNaN(id)) return badRequest(res, 'id_must_be_an_integer');
  if (id !== req.userId && req.user.role !== 'admin') {
    return res.status(403).json({ error: 'forbidden' });
  }

  const user = findUser(req.app.locals.db, id);
  if (!user) return res.status(404).json({ error: 'not_found' });
  res.json({ user: privateUser(user) });
});
```

`strictInt` accepts only a number or a digit-only string. The policy then runs on
the same scalar the handler uses.

## 12. Prevention

- Define one accepted type per field.
- Validate shape before presence.
- Reject arrays and objects for scalar fields.
- Do not let the handler "helpfully" normalize multiple shapes.
- Use a schema validator with strict types.

## 13. Common Misconceptions

- **"JSON `[9]` is obviously invalid."** It is valid JSON and truthy.
- **"`if (!id)` validates."** It rejects some falsy values and accepts objects.
- **"Type coercion is harmless."** It can resolve a different record.

## 14. Knowledge Check

1. Which values are falsy in JavaScript?
2. Why does `[9]` pass a truthiness check?
3. How does `{"value":9}` become an ID?
4. What type should a scalar identifier accept?
5. Where should shape validation occur?

## 15. Practical Exercise

Send `10`, `"10"`, `[10]`, `{"id":10}`, `null`, `false`, and `0` to both apps.
Record which are accepted and which record is returned. Then implement strict
scalar validation and verify every non-scalar shape returns `400`.

## 16. Instructor Notes

Show the truthiness table before the lab. Ask students to predict each shape's
result. The lesson generalizes beyond IDs: flags, roles, quantities, and prices
can all be arrays or objects. Suggested duration: 60 minutes.

Previous: [Chapter 16](16-mflac.md) ·
Next: [Chapter 18 — Wildcards and Unexpected Identifiers](18-wildcard-unexpected-identifiers.md).
