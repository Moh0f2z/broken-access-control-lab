# Lesson J — Header-Based Routing / Proxy Issues

**Module:** 07 · **Difficulty:** Advanced · **Endpoint:** `GET /lab/header-routing/public/ping`

---

## 1. Concept from zero

A reverse proxy can rewrite a request before it reaches the application. Some deployments use headers such as:

| Header | Intent |
|---|---|
| `X-Original-URL` | the URL the client originally requested |
| `X-Rewrite-URL` | a URL the proxy wants the origin to serve |
| `X-Forwarded-Prefix` | a base path added by the edge |
| `X-Forwarded-For` | the client IP address (not a URL) |

These headers are **routing metadata**. They are useful when set by a trusted proxy and dangerous when accepted from arbitrary clients.

This module simulates a proxy that honors the headers **after** the public route has been authorized. The request starts as `/public/ping` (allowed for everyone) and is rewritten to `/api/v5/users/9` (an object route).

> **Important:** `X-Forwarded-For` normally represents the client's IP address. It is not a replacement URL path and does not select a resource. Confusing the two leads to incorrect trust models.

---

## 2. Why developers make this mistake

- The app is deployed behind a proxy that sets the headers, so "the header is always present and trusted".
- The app is also reachable directly (container port, internal load balancer, developer tunnel).
- The proxy strips client headers but the origin does not verify the request came from the proxy.
- A framework or middleware chain applies the rewrite after an earlier guard.

---

## 3. Normal request and expected behavior

```http
GET /lab/header-routing/public/ping HTTP/1.1
Authorization: Bearer token-alice
```

Expected: `200 {"ok":true}`.

```http
GET /lab/header-routing/public/ping HTTP/1.1
Authorization: Bearer token-alice
X-Original-URL: /api/v5/users/9
```

Expected: `400` (untrusted header) or `403`. It must not return Bob.

---

## 4. Vulnerable implementation

`modules/07-header-based-routing/vulnerable.js`

```js
router.use((req, res, next) => {
  if (req.path !== '/public/ping') return next();

  const override = req.headers['x-original-url'] || req.headers['x-rewrite-url'];
  if (override) {
    req.url = String(override);
    delete req._parsedUrl; // Express caches the parsed URL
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
  const user = findUser(req.app.locals.db, lenientInt(req.params.id));
  if (!user) return res.status(404).json({ error: 'not_found' });
  res.json({ user: privateUser(user), rewritten: true });
});
```

### Line by line

| Line | What it does | Problem |
|---|---|---|
| `req.path !== '/public/ping'` | Only rewrites the public route | The public route is the entry |
| `req.headers['x-original-url']` | Reads a client header | **Untrusted** |
| `req.url = String(override)` | Replaces the target | **Arbitrary route selection** |
| `delete req._parsedUrl` | Clears Express's URL cache | Necessary for the rewrite |
| `next()` | Continues routing | Reaches the object route |
| object route | No ownership check | **Leak** |

The rewrite happens **after** the public route was considered safe. The object route has no guard, so the rewritten request succeeds.

Express caches the parsed URL (`req._parsedUrl`). A rewrite without clearing the cache can leave the router matching the old path; the `delete` is an implementation detail worth knowing.

---

## 5. Local demonstration

```bash
curl -s http://localhost:3000/lab/header-routing/public/ping \
  -H "Authorization: Bearer token-alice"
# {"ok":true,"service":"public-health"}

curl -s http://localhost:3000/lab/header-routing/public/ping \
  -H "Authorization: Bearer token-alice" \
  -H "X-Original-URL: /api/v5/users/9"
```

```http
HTTP/1.1 200 OK

{"user":{"id":9,"username":"bob","name":"Bob User",...},"rewritten":true}
```

Secure app:

```http
HTTP/1.1 400 Bad Request

{"error":"bad_request","message":"Routing override headers are not accepted by this origin."}
```

---

## 6. Root cause

The origin trusts a header that selects the **target route**. The guard on `/public/ping` is meaningless once the target changes.

Three independent problems combine:

1. the origin accepts rewrite headers from clients,
2. the rewrite runs after the initial routing decision,
3. the rewritten object route lacks an ownership check.

Removing any one would break the chain. Defense in depth removes all three.

---

## 7. Secure implementation

`modules/07-header-based-routing/secure.js`

```js
router.use((req, res, next) => {
  if (req.headers['x-original-url'] ||
      req.headers['x-rewrite-url'] ||
      req.headers['x-forwarded-prefix']) {
    return badRequest(res, 'Routing override headers are not accepted by this origin.');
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

### Why it works

- Rewrite headers are rejected at the origin.
- The public route cannot be transformed into another route.
- The object route has its own ownership guard.
- The origin does not depend on the proxy for security.

### Real deployment guidance

- Terminate at a trusted proxy and **strip** these headers from client requests.
- Authenticate the proxy to the origin (mTLS, signed header, network policy).
- Bind the origin to a private interface, not the public internet.
- Configure `app.set('trust proxy', <known proxy CIDR>)` only for headers you actually use (typically `X-Forwarded-For`).
- Validate `X-Forwarded-For` as an IP, not a path.
- Do not use `X-Forwarded-Prefix` to select authorization realms.
- Test the origin directly, bypassing the proxy, to prove it is safe on its own.

### About `X-Forwarded-For`

`X-Forwarded-For: 203.0.113.7` means "the request came through a proxy on behalf of 203.0.113.7". It is used for logging, rate limiting, and geo/IP policy. It is **not** a URL and must never be used to choose a route or a user.

---

## 8. Prevention checklist

- [ ] Reject rewrite headers at the origin.
- [ ] Strip them at the edge.
- [ ] Authenticate proxy-to-origin traffic.
- [ ] Never expose the origin directly.
- [ ] Guard the rewritten route as well.
- [ ] Treat `X-Forwarded-For` as an IP, not a path.
- [ ] Test with and without the proxy.
- [ ] Log rejected override headers.

---

## 9. Student exercise

**Scenario:** a public ping can be rewritten to `/api/v5/users/9`.

**Objective:** reject the override headers and ensure the object route is guarded independently.

**Hints:**

1. Add a middleware that rejects the three headers.
2. Add `requireSelf('id')` to the object route.
3. Test the origin directly (port 3000/3001).
4. Test `X-Forwarded-Prefix` as well.
5. Confirm a normal ping still returns `200`.

**Expected result:**

```text
GET /public/ping                          -> 200
GET /public/ping + X-Original-URL          -> 400
GET /public/ping + X-Rewrite-URL           -> 400
GET /public/ping + X-Forwarded-Prefix      -> 400
GET /api/v5/users/9 as Alice               -> 403
```

**Root cause:** untrusted routing metadata plus a missing object guard.

**Remediation:** reject the headers at the origin, authenticate the proxy, guard the target route.

**Solution:** [`exercises/solutions/advanced.md`](../../../exercises/solutions/advanced.md)

---

Module index: [07](../README.md).
