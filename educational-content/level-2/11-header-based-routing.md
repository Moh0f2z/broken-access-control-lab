# Level 2, Chapter 11 — Header-Based Routing and Reverse Proxy Behavior

> **Lab:** [`modules/07-header-based-routing`](../../modules/07-header-based-routing/README.md).

## 1. Introduction

Reverse proxies sometimes let a header override the request target:
`X-Original-URL`, `X-Rewrite-URL`, or `X-Forwarded-Prefix`. If the front door
authorizes `/public/ping` and then the proxy rewrites the request to
`/api/v5/users/9`, the authorization decision no longer matches the resource
that is served.

## 2. Technical Background

A proxy sits between the client and the application. It may terminate TLS,
route by host or path, and rewrite the target. The application often trusts
proxy headers because it assumes only the proxy can set them. If the application
is directly reachable, or the proxy forwards client-supplied values, the client
controls the rewrite.

```mermaid
sequenceDiagram
    participant C as Client
    participant P as Proxy / middleware
    participant A as Express app
    C->>P: GET /public/ping<br/>X-Original-URL: /api/v5/users/9
    P->>P: authorize public route
    P->>A: rewrite target to /api/v5/users/9
    A-->>C: user 9 data
    Note over P,A: Authorization happened before rewrite
```

## 3. Why Does It Happen?

- The proxy trusts an override header from any source.
- Authorization is performed at the edge on the original path.
- The backend has no independent object-level check.
- `X-Forwarded-*` headers are accepted from untrusted clients.

## 4. Vulnerable Code

```js
router.use(requireAuth);

router.use((req, res, next) => {
  if (req.path !== '/public/ping') return next();

  const override = req.headers['x-original-url'] || req.headers['x-rewrite-url'];
  if (override) {
    req.url = String(override);
    delete req._parsedUrl;
    return next();
  }

  if (req.headers['x-forwarded-prefix']) {
    req.url = `${req.headers['x-forwarded-prefix']}${req.url}`;
    delete req._parsedUrl;
    return next();
  }

  res.json({ ok: true, service: 'public-health' });
});

router.get('/api/v5/users/:id', (req, res) => {
  const user = findUser(req.app.locals.db, parseInt(req.params.id, 10));
  res.json({ user: privateUser(user), rewritten: true });
});
```

## 5. Line-by-Line Explanation

- `req.path === '/public/ping'` is the only route the middleware allows to be
  rewritten. The public health route is considered safe.
- The override header is read from `req.headers`; any client can send it unless
  a trusted proxy strips it.
- `req.url` is replaced with the header value. Express routes on the new value.
- `delete req._parsedUrl` forces Express to re-parse; without it the old path
  may be cached.
- The rewritten route has no ownership check, so it returns any user.

## 6. Normal Application Behavior

```http
GET /lab/header-routing/public/ping HTTP/1.1
Authorization: Bearer token-alice
```

```http
HTTP/1.1 200 OK
{"ok":true,"service":"public-health"}
```

## 7. Vulnerable Behavior

```http
GET /lab/header-routing/public/ping HTTP/1.1
Host: localhost:3000
Authorization: Bearer token-alice
X-Original-URL: /api/v5/users/9
```

```http
HTTP/1.1 200 OK
{"user":{"id":9,"username":"bob",...},"rewritten":true}
```

The request was authorized as a public health check and served as an object
read.

## 8. Practical Testing Methodology

1. Identify proxy headers in use: `X-Original-URL`, `X-Rewrite-URL`,
   `X-Forwarded-Prefix`, `X-Forwarded-Host`, `X-Forwarded-For`.
2. Send them from the client and observe whether the target changes.
3. Try a public route with a rewrite to a sensitive route.
4. Try direct access to the backend if it is reachable.
5. Test path, host, and scheme overrides separately.
6. Check whether the backend re-authorizes after rewriting.

## 9. Request and Response Analysis

```http
GET /lab/header-routing/public/ping HTTP/1.1
Host: localhost:3000
Authorization: Bearer token-alice
X-Original-URL: /api/v5/users/9
Accept: application/json
```

```http
HTTP/1.1 200 OK
Content-Type: application/json

{"user":{"id":9,"username":"bob","phone":"+1-555-0109"},"rewritten":true}
```

## 10. Root Cause

An untrusted client controls a routing header, and authorization is performed
on the pre-rewrite path. The backend trusts the rewritten path without an
independent policy.

## 11. Secure Implementation

```js
router.use(requireAuth);

// Never trust rewrite headers from the public internet.
router.use((req, res, next) => {
  if (req.headers['x-original-url'] || req.headers['x-rewrite-url']) {
    return res.status(400).json({ error: 'untrusted_rewrite_header' });
  }
  next();
});

router.get('/public/ping', (req, res) => {
  res.json({ ok: true, service: 'public-health' });
});

router.get('/api/v5/users/:id', requireSelf('id'), (req, res) => {
  const user = findUser(req.app.locals.db, strictInt(req.params.id));
  if (!user) return res.status(404).json({ error: 'not_found' });
  res.json({ user: privateUser(user) });
});
```

The secure app rejects the rewrite headers and applies the ownership check on
the object route. Defense in depth: even a rewritten request cannot read another
user.

## 12. Prevention

- Strip client-supplied proxy headers at the edge.
- Accept override headers only from a mutually authenticated proxy.
- Authorize after every rewrite, on the final target.
- Do not expose the backend directly.
- Use a single, well-defined routing layer.

## 13. Common Misconceptions

- **"Only the proxy can set that header."** Only if the app is unreachable
  directly and the proxy strips client values.
- **"`X-Forwarded-For` sets the URL."** It carries an IP address, not a path.
- **"The backend is internal, so it is trusted."** SSRF, misconfiguration, and
  direct network access break that assumption.

## 14. Knowledge Check

1. Which header can override the request target in the lab?
2. Why is authorizing `/public/ping` not enough after a rewrite?
3. What does `delete req._parsedUrl` do?
4. How should an application treat rewrite headers from clients?
5. Where should the final authorization check occur?

## 15. Practical Exercise

Send the rewrite request to both apps and record the difference. Then configure
the vulnerable app to reject `X-Original-URL` and verify the bypass closes.
Finally, add an owner check to the object route and show that either fix alone
prevents the leak.

## 16. Instructor Notes

Draw the request twice: once as the proxy sees it, once as the router sees it.
The security question is not "is this header dangerous?" but "who is allowed to
set it, and when is authorization evaluated?" Discuss real proxy configurations
and the trust boundary. Suggested duration: 75 minutes.

Previous: [Chapter 10](10-null-byte-parser-differences.md) ·
Next: [Chapter 12 — HTTP Parameter Pollution](12-http-parameter-pollution.md).
