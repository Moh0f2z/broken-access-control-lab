# Lesson Q — Path Separator and URL Encoding Variations

**Module:** 02 · **Difficulty:** Intermediate–Advanced · **Endpoint:** `GET /lab/path-normalization/api/v5/resolve/users%2f9`

---

## 1. Concept from zero

URLs can encode characters:

| Input | Decoded once | Decoded twice |
|---|---|---|
| `%2f` | `/` | `/` |
| `%252f` | `%2f` | `/` |
| `%5c` | `\` | `\` |
| `%00` | NUL | NUL |

A layer that inspects the **encoded** string sees `users%2f9`; a layer that decodes twice sees `users/9`. If the first layer makes the authorization decision and the second resolves the resource, the attacker can choose an encoding that the first layer does not recognize.

---

## 2. Why developers make this mistake

- A WAF rule is written against the decoded-looking path.
- The application calls `decodeURIComponent` in a controller to "handle filenames" or "parse a path parameter".
- The router matches a wildcard, so the raw encoded segment reaches the controller.
- Double decoding is added to support a legacy client.

---

## 3. Normal request and expected behavior

```http
GET /lab/path-normalization/api/v5/resolve/users%2f9 HTTP/1.1
Authorization: Bearer token-alice
```

Expected: `400` (encoded separator) or `403`. It must not resolve to Bob.

---

## 4. Vulnerable implementation

`modules/02-path-normalization/vulnerable.js`

```js
router.get('/api/v5/resolve/*', (req, res) => {
  let value = req.params[0] || '';
  for (let i = 0; i < 2; i++) {
    try { value = decodeURIComponent(value); } catch { /* ignore */ }
  }
  const match = value.match(/users\/(\d+)/);
  if (!match) return res.status(400).json({ error: 'bad_path', value });
  sendUser(req, res, lenientInt(match[1]));
});
```

### Line by line

| Line | What it does | Problem |
|---|---|---|
| `req.params[0]` | Wildcard captures the raw tail | Contains `%2f` |
| `decodeURIComponent` twice | Produces `users/9` | **Creates a path separator** |
| `.match(/users\/(\d+)/)` | Re-parses the decoded value | Resolves user 9 |
| `sendUser(...)` | Returns the record | No ownership check |

The WAF/guard pattern used elsewhere looks for `/api/v5/users/9` in the raw URL. The encoded form never matches it.

---

## 5. Local demonstration

```bash
curl -s http://localhost:3000/lab/path-normalization/api/v5/resolve/users%2f9 \
  -H "Authorization: Bearer token-alice"

curl -s http://localhost:3000/lab/path-normalization/api/v5/resolve/users%252f9 \
  -H "Authorization: Bearer token-alice"
```

Both return Bob's record:

```http
HTTP/1.1 200 OK

{"user":{"id":9,"username":"bob","name":"Bob User",...}}
```

Secure app:

```http
HTTP/1.1 400 Bad Request

{"error":"bad_request","message":"Encoded path separators are not accepted."}
```

---

## 6. Root cause

The application performs **its own URL parsing** after the security layer has already made a decision. The controller's decoder and the guard's matcher disagree about the structure of the path.

Double decoding is especially dangerous: a value that was safely encoded for one layer becomes a separator for the next.

---

## 7. Secure implementation

`modules/02-path-normalization/secure.js`

```js
router.use((req, res, next) => {
  if (/%2f|%252f|%5c|%255c/i.test(req.url)) {
    return badRequest(res, 'Encoded path separators are not accepted.');
  }
  next();
});

router.get('/api/v5/resolve/:id', requireSelf('id'), (req, res) => {
  const user = findUser(req.app.locals.db, strictInt(req.params.id));
  if (!user) return res.status(404).json({ error: 'not_found' });
  res.json({ user: privateUser(user) });
});
```

### Why it works

- Encoded separators are rejected before routing.
- The route uses a normal `:id` parameter, not a wildcard that re-parses a path.
- Decoding happens at most once, in the framework, before routing.
- The ownership guard is attached to the handler.

Do not call `decodeURIComponent` on a path segment that has already been decoded by Express. If you need to support a literal `%2f` in a value, use a query parameter or a body field with a documented encoding, not a path segment.

---

## 8. Prevention checklist

- [ ] Decode once, at the edge, before routing.
- [ ] Reject encoded separators (`%2f`, `%5c`) in path segments.
- [ ] Never double-decode.
- [ ] Avoid wildcard routes that re-parse a path.
- [ ] Keep WAF rules and application parsing aligned.
- [ ] Test `%2f`, `%252f`, `%5c`, `%255c`, mixed case.
- [ ] Authorize the resolved object regardless of encoding.

---

## 9. Student exercise

**Scenario:** `users%2f9` and `users%252f9` both resolve to Bob.

**Objective:** reject encoded separators while keeping a normal numeric route working.

**Hints:**

1. Add a middleware that tests `req.url` for encoded separators.
2. Replace the wildcard route with `:id`.
3. Keep `requireSelf('id')`.
4. Add tests for `%2f`, `%252f`, and a normal `/10`.

**Expected result:**

```text
/users/10          -> 200
/users/9           -> 403
/users%2f9         -> 400
/users%252f9       -> 400
```

**Root cause:** the security decision and the controller parse different representations.

**Remediation:** single decode, reject encoded separators, route on a single segment.

**Solution:** [`exercises/solutions/intermediate.md`](../../../exercises/solutions/intermediate.md)

---

Previous: [C. Double slash](c-double-slash.md) · Next: [I. NUL bytes](i-null-byte.md).
