# Level 2, Chapter 9 — URL Encoding and Decoding

> **Lab:** [`modules/02-path-normalization`](../../modules/02-path-normalization/README.md) ·
> lesson Q.

## 1. Introduction

Percent-encoding lets a URL carry reserved characters such as `/` (`%2F`), `.`
(`%2E`), or `9` (`%39`). If a security check inspects the encoded form while the
handler decodes it, the two layers see different paths. Double encoding
(`%252F`) can produce a second differential after the first decode.

## 2. Technical Background

`decodeURIComponent('%2F')` returns `/`. A proxy may decode once before routing,
a framework may decode again, and application code may decode a third time. Each
decode can turn a harmless-looking segment into a path separator or a different
identifier. Encoded digits are equivalent to the literal digit after decoding,
so `%39` becomes `9`.

## 3. Why Does It Happen?

- The WAF matches literal text before decoding.
- A handler manually decodes `req.params[0]` to "support legacy clients".
- The router and the handler decode different numbers of times.
- A path segment is re-parsed as a path.

## 4. Vulnerable Code

```js
router.get('/api/v5/resolve/*', (req, res) => {
  let value = req.params[0] || '';

  // Decode twice to support "legacy" clients.
  for (let i = 0; i < 2; i++) {
    try { value = decodeURIComponent(value); } catch { /* ignore */ }
  }

  const match = value.match(/users\/(\d+)/);
  if (!match) return res.status(400).json({ error: 'bad_path', value });

  // No ownership check.
  sendUser(req, res, parseInt(match[1], 10));
});
```

## 5. Line-by-Line Explanation

- `*` captures the remainder of the path in `req.params[0]`.
- The loop decodes twice. One decode is often enough; two expand an attacker's
  options and can turn `%252F` into `/`.
- The regex then searches the decoded text for `users/<digits>`.
- It does not validate that the resulting path corresponds to the caller.
- `sendUser` returns the resolved record.

## 6. Normal Application Behavior

```http
GET /lab/path-normalization/api/v5/resolve/users/10 HTTP/1.1
Authorization: Bearer token-alice
```

`200 OK` with Alice's record.

## 7. Vulnerable Behavior

```http
GET /lab/path-normalization/api/v5/resolve/users%2F9 HTTP/1.1
Authorization: Bearer token-alice
```

The wildcard value is `users%2F9`; after decoding it becomes `users/9`; the regex
matches `9`; Bob's record is returned.

```http
HTTP/1.1 200 OK
{"user":{"id":9,"username":"bob","email":"bob@example.test"}}
```

A double-encoded form such as `users%252F9` also becomes `users/9` after the
second decode.

## 8. Practical Testing Methodology

1. Identify every parameter that is decoded or re-parsed.
2. Encode separators, digits, dots, and null bytes.
3. Try single and double encoding.
4. Compare the raw path in logs with the decoded value in the handler.
5. Test whether the WAF and router agree on the decoded form.
6. Verify the response body, not only the status.

## 9. Request and Response Analysis

```http
GET /lab/path-normalization/api/v5/resolve/users%2F9 HTTP/1.1
Host: localhost:3000
Authorization: Bearer token-alice
```

```http
HTTP/1.1 200 OK
Content-Type: application/json

{"user":{"id":9,"username":"bob","phone":"+1-555-0109"}}
```

## 10. Root Cause

The application decodes untrusted path text and re-interprets it as a route
after the security decision. Encoding changes the representation, not the
underlying object.

## 11. Secure Implementation

```js
router.get('/api/v5/resolve/:id', requireSelf('id'), (req, res) => {
  const id = strictInt(req.params.id);
  if (Number.isNaN(id)) return badRequest(res, 'invalid_id');

  const user = findUser(req.app.locals.db, id);
  if (!user) return res.status(404).json({ error: 'not_found' });
  res.json({ user: privateUser(user) });
});
```

Use structured route parameters instead of decoding a free-form tail. If the
legacy behavior is required, decode exactly once, reject separators, and
authorize the resolved object.

## 12. Prevention

- Decode once, at the edge, with one documented policy.
- Never decode a parameter and then treat it as a path.
- Reject encoded separators in identifiers.
- Authorize after canonicalization, on the resolved resource.
- Log both raw and canonical values for investigation.

## 13. Common Misconceptions

- **"The WAF sees `%2F`, so it blocks traversal."** It may not decode; the
  backend may.
- **"One decode is always safe."** It depends on what the decoded value is used
  for.
- **"Encoded digits are a different resource."** After decoding they are the same
  identifier.

## 14. Knowledge Check

1. What does `%2F` decode to?
2. Why is double decoding dangerous?
3. Which layer should authorize an encoded path?
4. How can `%39` affect an identifier?
5. What is the alternative to a wildcard re-parser?

## 15. Practical Exercise

Request `users%2F9`, `users%252F9`, `users%2f9`, and `%75sers%2F9` against the
vulnerable route. Record which decode to Bob's record. Then replace the wildcard
with a strict `:id` route and verify all encoded forms fail safely.

## 16. Instructor Notes

Show the decode loop on the board, one iteration at a time. Ask students to
predict the value after each pass. The deeper lesson is that a path is
structured data, not a string to be re-parsed after authorization. Suggested
duration: 60 minutes.

Previous: [Chapter 8](08-leading-zeros-alternate-ids.md) ·
Next: [Chapter 10 — Null Bytes and Parser Differences](10-null-byte-parser-differences.md).
