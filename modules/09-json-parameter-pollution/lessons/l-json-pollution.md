# Lesson L — JSON Parameter Pollution

**Module:** 09 · **Difficulty:** Advanced · **Endpoint:** `POST /lab/json-pollution/api/get_profile`

---

## 1. Concept from zero

JSON objects are defined as unordered collections of name/value pairs. RFC 8259 says names **SHOULD** be unique; it does not define behavior when they are not.

Most parsers keep the **last** duplicate:

```js
JSON.parse('{"user_id":10,"user_id":9}') // { user_id: 9 }
```

A validator that does not parse — for example, a regex over the raw body — may find the **first**:

```js
raw.match(/"user_id"\s*:\s*"?(\d+)"?/)[1] // "10"
```

If the validator authorizes the first value and the application uses the parsed (last) value, the request has two identities.

---

## 2. Why developers make this mistake

- The front door (WAF, gateway, middleware) inspects the body as text.
- The application parses it with `JSON.parse` and trusts the result.
- The two layers were written by different teams.
- Nobody considers duplicate keys; most clients never send them.

---

## 3. Normal request and expected behavior

```http
POST /lab/json-pollution/api/get_profile HTTP/1.1
Authorization: Bearer token-alice
Content-Type: application/json

{"user_id":10}
```

Expected: `200`, Alice.

```http
POST /lab/json-pollution/api/get_profile HTTP/1.1
Authorization: Bearer token-alice
Content-Type: application/json

{"user_id":10,"user_id":9}
```

Expected: `400` (ambiguous body). It must not return Bob.

---

## 4. Vulnerable implementation

`modules/09-json-parameter-pollution/vulnerable.js`

```js
router.post('/api/get_profile', (req, res) => {
  const raw = req.rawBody || '';
  const first = raw.match(/"user_id"\s*:\s*"?(\d+)"?/);
  const checked = first ? Number(first[1]) : req.userId;

  // The "front door" validates the first occurrence...
  if (checked !== req.userId && req.user.role !== 'admin') {
    return res.status(403).json({ error: 'forbidden', checked });
  }

  // ...while JSON.parse kept the last one.
  const id = lenientInt(req.body ? req.body.user_id : undefined);
  const user = findUser(req.app.locals.db, id);
  if (!user) return res.status(404).json({ error: 'not_found' });
  res.json({ user: privateUser(user), parsedValue: req.body.user_id });
});
```

### Line by line

| Line | What it does | Problem |
|---|---|---|
| `req.rawBody` | Captures the original text | Required to see duplicates |
| `raw.match(...)` | Finds the first `user_id` | Front door sees `10` |
| `checked !== req.userId` | Authorization decision | Alice passes |
| `req.body.user_id` | Parsed value | `JSON.parse` kept `9` |
| `lenientInt(9)` | Converts | Bob |
| `res.json(...)` | Returns the record | **Leak** |

The two layers read the same bytes but not the same data.

### How `rawBody` is captured

`vulnerable-app/app.js`:

```js
app.use(express.json({
  limit: '100kb',
  verify: (req, res, buf) => { req.rawBody = buf.toString('utf8'); }
}));
```

The `verify` callback runs before parsing and receives the raw buffer. The secure app uses the same capture.

---

## 5. Local demonstration

```bash
curl -s -X POST http://localhost:3000/lab/json-pollution/api/get_profile \
  -H "Authorization: Bearer token-alice" \
  -H "Content-Type: application/json" \
  --data '{"user_id":10,"user_id":9}'
```

```http
HTTP/1.1 200 OK

{"user":{"id":9,"username":"bob","name":"Bob User","email":"bob@example.test",...},
 "parsedValue":9}
```

The response even shows the parsed value `9`, making the disagreement visible.

Secure app:

```http
HTTP/1.1 400 Bad Request

{"error":"bad_request","message":"Duplicate JSON key: user_id"}
```

---

## 6. Root cause

The application trusts `JSON.parse` as if it were a validator. It is not. `JSON.parse`:

- accepts duplicate keys,
- keeps the last value,
- does not report the discarded values,
- does not enforce a schema.

Any security decision made on the raw text and any action made on the parsed object must use the same interpretation. The simplest way to guarantee that is to reject duplicates.

---

## 7. Secure implementation

`modules/09-json-parameter-pollution/secure.js`

```js
router.post(
  '/api/get_profile',
  rejectDuplicateJsonKeys('user_id', 'id'),
  (req, res) => {
    const supplied = req.body ? req.body.user_id : undefined;
    if (!(typeof supplied === 'number' || typeof supplied === 'string')) {
      return badRequest(res, 'user_id must be a scalar integer.');
    }
    const id = strictInt(supplied);
    if (Number.isNaN(id)) return badRequest(res, 'user_id must be a positive integer.');
    if (id !== req.userId && req.user.role !== 'admin') {
      return forbidden(res, 'You may only read your own profile.');
    }
    const user = findUser(req.app.locals.db, id);
    if (!user) return res.status(404).json({ error: 'not_found' });
    res.json({ user: privateUser(user) });
  }
);
```

`rejectDuplicateJsonKeys`:

```js
function rejectDuplicateJsonKeys(...keys) {
  return (req, res, next) => {
    if (!req.rawBody) return next();
    for (const key of keys) {
      const matches = req.rawBody.match(new RegExp(`"${key}"\\s*:`, 'g')) || [];
      if (matches.length > 1) {
        return badRequest(res, `Duplicate JSON key: ${key}`);
      }
    }
    next();
  };
}
```

### Why it works

- Duplicates are rejected before the handler.
- The value is type-checked (scalar only).
- `strictInt` rejects partial numbers.
- The ownership check runs before the response.

### Production note

The regex counter is intentionally simple for teaching. In production:

- use a JSON parser that reports duplicate keys, or
- use a schema validator with strict duplicate handling,
- parse once and pass the **same** parsed object to every layer,
- never let a text-based WAF be the only authorization control.

---

## 8. Prevention checklist

- [ ] Reject duplicate keys in security-relevant JSON.
- [ ] Do not rely on `JSON.parse` as validation.
- [ ] Parse once; use the same object everywhere.
- [ ] Validate scalar types and ranges.
- [ ] Prefer `req.userId` over body-supplied identity.
- [ ] Test `{"a":1,"a":2}`, nested duplicates, and mixed types.
- [ ] Keep WAF and application parsing aligned.
- [ ] Log rejected ambiguous bodies.

---

## 9. Student exercise

**Scenario:** `{"user_id":10,"user_id":9}` passes the front door and returns Bob.

**Objective:** reject the duplicate key with `400`, keep single-value requests working, and enforce ownership.

**Hints:**

1. Capture `req.rawBody`.
2. Count occurrences of `"user_id"` before the handler.
3. Reject if more than one.
4. Validate the scalar and the owner.
5. Add tests for single own, single foreign, duplicate, and nested duplicates.

**Expected result:**

```text
{"user_id":10}                   -> 200 Alice
{"user_id":9}                    -> 403
{"user_id":10,"user_id":9}       -> 400
{"user_id":9,"user_id":10}       -> 400
```

**Root cause:** the validator and the parser disagree about duplicate keys.

**Remediation:** reject duplicates, parse once, validate the scalar, authorize the object.

**Solution:** [`exercises/solutions/advanced.md`](../../../exercises/solutions/advanced.md)

---

Module index: [09](../README.md).
