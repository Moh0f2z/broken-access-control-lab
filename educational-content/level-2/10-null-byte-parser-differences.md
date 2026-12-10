# Level 2, Chapter 10 — Null Bytes and Parser Differences

> **Lab:** [`modules/02-path-normalization`](../../modules/02-path-normalization/README.md) ·
> lesson I.

## 1. Introduction

A null byte (`%00`) is a string terminator in C and in some legacy parsers.
Modern JavaScript strings can contain `\u0000`, but libraries and custom
parsers may truncate at it. A WAF can see `/users/9%00extra` while a handler
sees `/users/9`.

## 2. Technical Background

Percent-decoding turns `%00` into U+0000. Some file-system, native, or legacy
APIs treat it as the end of the string. Node's HTTP parser accepts the encoded
form, and Express exposes it in `req.params`. The lab simulates a legacy parser
with `raw.split('\u0000')[0]` so the behavior is visible and safe.

## 3. Why Does It Happen?

- A legacy WAF regex anchors on `$` and does not expect a suffix.
- The handler truncates at NUL to call a legacy function.
- A validation layer and the data layer use different string semantics.
- The developer assumes a URL cannot contain a NUL.

## 4. Vulnerable Code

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
  const truncated = raw.split('\u0000')[0]; // simulated legacy parser
  sendUser(req, res, parseInt(truncated, 10));
});
```

## 5. Line-by-Line Explanation

- The WAF only matches a URL ending immediately after digits. `9%00` does not
  match, so the guard is skipped.
- Express decodes `%00` and places `9\u0000` in `req.params.id`.
- `split('\u0000')[0]` takes the text before the terminator: `9`.
- `parseInt('9', 10)` returns 9, and the handler returns Bob.
- The security decision and the data access used different string lengths.

## 6. Normal Application Behavior

```http
GET /lab/path-normalization/api/legacy/users/10 HTTP/1.1
Authorization: Bearer token-alice
```

The WAF matches, compares `10` to Alice, and allows. `200 OK` with Alice's data.

## 7. Vulnerable Behavior

```http
GET /lab/path-normalization/api/legacy/users/9%00 HTTP/1.1
Authorization: Bearer token-alice
```

```http
HTTP/1.1 200 OK
{"user":{"id":9,"username":"bob","email":"bob@example.test"}}
```

## 8. Practical Testing Methodology

1. Append `%00` and `%2500` to path segments and query values.
2. Try `%00` before and after the identifier, and with a suffix.
3. Test file names, export formats, and legacy paths.
4. Compare WAF logs and handler behavior.
5. Check whether validation rejects the encoded form.
6. Use only local or authorized targets; NUL handling varies by runtime.

## 9. Request and Response Analysis

```http
GET /lab/path-normalization/api/legacy/users/9%00 HTTP/1.1
Host: localhost:3000
Authorization: Bearer token-alice
```

```http
HTTP/1.1 200 OK
Content-Type: application/json

{"user":{"id":9,"username":"bob","email":"bob@example.test"}}
```

## 10. Root Cause

A legacy parser truncates untrusted input at a null byte after the security
check has already made a decision on the full string.

## 11. Secure Implementation

```js
router.use(requireAuth);

router.use((req, res, next) => {
  if (req.path.includes('\u0000') || req.originalUrl.includes('%00')) {
    return res.status(400).json({ error: 'invalid_character' });
  }
  next();
});

router.get('/api/legacy/users/:id', requireSelf('id'), (req, res) => {
  const id = strictInt(req.params.id);
  if (Number.isNaN(id)) return badRequest(res, 'invalid_id');
  const user = findUser(req.app.locals.db, id);
  if (!user) return res.status(404).json({ error: 'not_found' });
  res.json({ user: privateUser(user) });
});
```

Reject NUL anywhere in the request target, decode once, and never pass
untrusted strings to a legacy truncating API.

## 12. Prevention

- Reject control characters at the edge.
- Do not use C-style string truncation on HTTP input.
- Keep one parser for validation and data access.
- Retire legacy handlers that cannot represent modern strings.
- Add NUL and control-character tests to the route suite.

## 13. Common Misconceptions

- **"JavaScript cannot contain a NUL."** It can; `'\u0000'` is a valid string.
- **"The WAF blocks `%00`."** Not all WAFs decode, and not all rules cover it.
- **"A 400 from one layer proves safety."** The backend may still receive the
  request through another path.

## 14. Knowledge Check

1. What is a null byte, and why do legacy parsers truncate at it?
2. Why does the WAF regex fail on `9%00`?
3. What does `split('\u0000')[0]` return?
4. How should an application handle control characters?
5. Why is the handler's truncation the root cause?

## 15. Practical Exercise

Send `9%00`, `9%00x`, `9%2500`, and `%009` to the legacy route on both apps.
Record which requests reach a record. Then add a central control-character
rejection middleware and verify all variants return `400`.

## 16. Instructor Notes

Explain that this is a simulated legacy behavior, not a claim that all modern
Node apps truncate at NUL. The transferable lesson is parser differential:
validation sees one string, the sink sees another. Ask students where else a
NUL could reach a file API or native addon. Suggested duration: 60 minutes.

Previous: [Chapter 9](09-url-encoding-decoding.md) ·
Next: [Chapter 11 — Header-Based Routing](11-header-based-routing.md).
