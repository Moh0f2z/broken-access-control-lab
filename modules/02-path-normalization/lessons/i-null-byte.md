# Lesson I — NUL / Encoding / Termination

**Module:** 02 · **Difficulty:** Intermediate–Advanced · **Endpoint:** `GET /lab/path-normalization/api/legacy/users/9%00`

---

## 1. Concept from zero

`%00` decodes to the NUL character (U+0000). In languages that represent strings as NUL-terminated byte arrays, a NUL can **truncate** the string:

```c
strcmp("9\0abc", "9") == 0
```

Historically this let attackers bypass filters:

```text
file.php%00.jpg    -> filters see .jpg, filesystem sees file.php
```

Modern JavaScript strings are length-prefixed, so `"9\0abc"` is not equal to `"9"`. Node's HTTP parser also rejects some NUL usage. The risk has not disappeared entirely:

- legacy services behind the Node app may have C parsers,
- a controller may call `.split('\0')[0]` or pass the value to a native module,
- a proxy may truncate differently,
- logs and databases may store a different value than the one that was authorized.

This lesson uses a **simulated legacy parser** so the behavior is deterministic and safe to study.

---

## 2. Why developers make this mistake

- The code was ported from an older stack and keeps a "compatibility" truncation.
- A filename or identifier is passed to a native library.
- A custom parser treats NUL as a terminator.
- The WAF checks the literal URL, and the controller decodes it.

---

## 3. Normal request and expected behavior

```http
GET /lab/path-normalization/api/legacy/users/9 HTTP/1.1
Authorization: Bearer token-alice
```

Expected: `403` (Bob's record).

```http
GET /lab/path-normalization/api/legacy/users/9%00 HTTP/1.1
Authorization: Bearer token-alice
```

Expected: `400` (invalid character) or `403`. It must not resolve to Bob.

---

## 4. Vulnerable implementation

`modules/02-path-normalization/vulnerable.js`

```js
function legacyWaf(req, res, next) {
  const m = req.url.match(/^\/api\/legacy\/users\/(\d+)$/);
  if (m && Number(m[1]) !== req.userId && req.user.role !== 'admin') {
    return res.status(403).json({ error: 'forbidden', by: 'legacy-waf' });
  }
  next();
}
router.use(legacyWaf);

router.get('/api/legacy/users/:id', (req, res) => {
  const raw = String(req.params.id);
  const truncated = raw.split('\u0000')[0]; // simulated legacy C-string behavior
  sendUser(req, res, lenientInt(truncated));
});
```

### Line by line

| Line | What it does | Problem |
|---|---|---|
| `req.url.match(/...(\d+)$/)` | WAF matches only digits at the end | `9%00` does not match |
| `if (m && ...)` | Blocks the clean foreign id | Encoded form is not blocked |
| `split('\u0000')[0]` | Truncates at NUL | **Turns `9\0` into `9`** |
| `lenientInt(truncated)` | Parses 9 | Resolves Bob |
| `sendUser(...)` | Returns the record | No ownership check |

The WAF sees `9%00`; the controller sees `9\0` and truncates to `9`. Two different strings, one resource.

---

## 5. Local demonstration

```bash
curl -s -i "http://localhost:3000/lab/path-normalization/api/legacy/users/9%00" \
  -H "Authorization: Bearer token-alice"
```

```http
HTTP/1.1 200 OK

{"user":{"id":9,"username":"bob","name":"Bob User","email":"bob@example.test",...}}
```

Secure app:

```http
HTTP/1.1 400 Bad Request

{"error":"bad_request","message":"NUL bytes are not accepted."}
```

### Modern runtime notes

- JavaScript strings are not NUL-terminated; `'9\u0000' !== '9'`.
- `fs` and most Node APIs reject paths containing NUL.
- Some HTTP parsers reject `%00`; others pass it through.
- The dangerous case is a **boundary** where a native/legacy component truncates.
- Always test the actual stack; do not assume "modern = safe".

---

## 6. Root cause

The security layer and the parser disagree about where the identifier ends. The WAF requires a digit at the end of the URL; the controller treats NUL as a terminator and accepts a prefix.

This is the same parser-differential family as trailing slashes and encoded separators. The character is different; the structural mistake is identical.

---

## 7. Secure implementation

`modules/02-path-normalization/secure.js`

```js
router.use((req, res, next) => {
  if (/%00|\u0000/i.test(req.url) || /%00|\u0000/i.test(String(req.params.id || ''))) {
    return badRequest(res, 'NUL bytes are not accepted.');
  }
  next();
});

router.get('/api/legacy/users/:id', requireSelf('id'), (req, res) => {
  const user = findUser(req.app.locals.db, strictInt(req.params.id));
  if (!user) return res.status(404).json({ error: 'not_found' });
  res.json({ user: privateUser(user) });
});
```

### Why it works

- NUL is rejected in the URL and in the decoded parameter.
- The id is parsed strictly, so `9\0` is not `9`.
- The ownership guard runs on the route.
- No custom truncation exists.

If a downstream native component needs a string, validate that it contains only the allowed character class and length before passing it across the boundary.

---

## 8. Prevention checklist

- [ ] Reject NUL bytes at the edge and in the application.
- [ ] Do not implement custom C-string truncation in JavaScript.
- [ ] Validate allowed characters and maximum length.
- [ ] Be careful with native modules and legacy services.
- [ ] Log the rejected input (safely) for detection.
- [ ] Test `%00`, `%2500`, and literal NUL in query/body/path.
- [ ] Ensure the authorization parser and the execution parser agree.

---

## 9. Student exercise

**Scenario:** `users/9%00` bypasses the legacy WAF and returns Bob.

**Objective:** reject NUL bytes and keep the normal route working.

**Hints:**

1. Add `%00` to the ambiguous-path middleware.
2. Remove the `.split('\u0000')` truncation.
3. Use `strictInt`.
4. Add tests for `/9`, `/9%00`, `/10`.

**Expected result:**

```text
/legacy/users/10     -> 200
/legacy/users/9      -> 403
/legacy/users/9%00   -> 400
```

**Root cause:** the WAF and the controller disagree about string termination.

**Remediation:** reject NUL, remove truncation, parse strictly, authorize the resolved object.

**Solution:** [`exercises/solutions/intermediate.md`](../../../exercises/solutions/intermediate.md)

---

Previous: [Q. Encoded separators](q-encoded-separators.md) · Module index: [02](../README.md).
