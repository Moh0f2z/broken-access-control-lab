# Level 2, Chapter 3 — Double Slash and URL Parsing Differences

> **Lab:** [`modules/02-path-normalization`](../../modules/02-path-normalization/README.md) ·
> lesson C.

## 1. Introduction

A request such as `/api/v5/double/users//9` contains an empty path segment. A
regex-based firewall may not recognize it, while a later normalizer collapses
the double slash and the router matches user 9. The two layers parse the same
URL differently.

## 2. Technical Background

URLs are sequences of segments. RFC 3986 permits empty segments, and different
parsers collapse, preserve, or reject them. A WAF commonly inspects the raw
`req.url`; a reverse proxy or framework may normalize before routing. If the
security decision happens before normalization, it evaluates a different path
from the one that reaches the handler.

## 3. Why Does It Happen?

- A regex WAF anchors on a single slash.
- A "helpful" middleware collapses `//` after the WAF.
- The proxy and backend normalize at different stages.
- Tests use only well-formed paths.

## 4. Vulnerable Code

```js
function doubleSlashWaf(req, res, next) {
  const m = req.url.match(/^\/api\/v5\/double\/users\/(\d+)\/?$/);
  if (m && Number(m[1]) !== req.userId && req.user.role !== 'admin') {
    return res.status(403).json({ error: 'forbidden', by: 'waf' });
  }
  next();
}

function collapseSlashes(req, res, next) {
  req.url = req.url.replace(/\/{2,}/g, '/');
  delete req._parsedUrl; // Express caches the parsed URL
  next();
}

router.use(doubleSlashWaf);
router.use(collapseSlashes);
router.get('/api/v5/double/users/:id', (req, res) => {
  sendUser(req, res, Number(req.params.id));
});
```

## 5. Line-by-Line Explanation

- The regex requires exactly one `/` before `users` and before the ID.
  `/users//9` does not match, so the WAF calls `next()`.
- `collapseSlashes` then turns `/users//9` into `/users/9`.
- `delete req._parsedUrl` is needed because Express caches URL parsing; without
  it the router may still use the old path.
- The route now matches and extracts `9`.
- The WAF's "allow" decision was made on a path that no longer exists.

## 6. Normal Application Behavior

```http
GET /lab/path-normalization/api/v5/double/users/10 HTTP/1.1
Authorization: Bearer token-alice
```

`200 OK` for Alice. The WAF sees `10`, compares it to Alice, and allows.

## 7. Vulnerable Behavior

```http
GET /lab/path-normalization/api/v5/double/users//9 HTTP/1.1
Authorization: Bearer token-alice
```

```http
HTTP/1.1 200 OK
{"user":{"id":9,"username":"bob",...}}
```

The WAF did not match, the normalizer rewrote the URL, and the handler returned
Bob.

## 8. Practical Testing Methodology

1. Insert one and two extra slashes at each segment boundary.
2. Try `//`, `///`, and encoded variants.
3. Compare WAF logs with application logs if available.
4. Test query strings and fragment-like suffixes separately.
5. Check whether normalization happens before or after authorization.

## 9. Request and Response Analysis

```http
GET /lab/path-normalization/api/v5/double/users//9 HTTP/1.1
Host: localhost:3000
Authorization: Bearer token-alice
```

```http
HTTP/1.1 200 OK
Content-Type: application/json

{"user":{"id":9,"username":"bob","email":"bob@example.test"}}
```

## 10. Root Cause

The security control and the router parse different representations of the
same URL. Normalization is applied after the authorization decision, so the
decision is based on a path that is not the path actually routed.

## 11. Secure Implementation

```js
router.use(requireAuth);

router.use((req, res, next) => {
  if (req.path.includes('//')) {
    return res.status(400).json({ error: 'ambiguous_path' });
  }
  next();
});

router.get('/api/v5/double/users/:id', requireSelf('id'), (req, res) => {
  const user = findUser(req.app.locals.db, strictInt(req.params.id));
  if (!user) return res.status(404).json({ error: 'not_found' });
  res.json({ user: privateUser(user) });
});
```

Reject ambiguity first, then authorize the exact route. The secure module also
adds a catch-all denial so an unmatched variant cannot fall through.

## 12. Prevention

- Reject duplicate slashes at the edge before routing.
- Ensure the proxy and app share one normalization policy.
- Do not rely on regex-only WAF rules for authorization.
- Authorize the resolved object, not the raw URL.
- Log both the raw and normalized path for debugging.

## 13. Common Misconceptions

- **"The WAF blocks all path tricks."** A WAF is a pattern matcher; parser
  differences are exactly where patterns fail.
- **"The router will 404 the weird path."** Normalization may make it match.
- **"Only Node has this issue."** Every proxy/framework combination has its own
  normalization rules.

## 14. Knowledge Check

1. Why does `/users//9` not match a regex that expects `/users/9`?
2. What does `collapseSlashes` change, and why is `_parsedUrl` reset?
3. Why is a WAF decision made before routing not sufficient?
4. How would you test a CDN that collapses slashes?
5. What is the safest response to an ambiguous path?

## 15. Practical Exercise

Send the double-slash request to both apps and record the difference. Then
change the vulnerable code so the WAF normalizes first and the router sees the
same path. Explain why this is still not as strong as rejecting ambiguity.

## 16. Instructor Notes

Use a whiteboard to show the request passing through three parsers: WAF, proxy,
router. Ask which one made the security decision. The key insight is order:
normalize before decide, or reject. Suggested duration: 60 minutes.

Previous: [Chapter 2](02-path-normalization.md) ·
Next: [Chapter 4 — API Version Downgrade](04-api-version-downgrade.md).
