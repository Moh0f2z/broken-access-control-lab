# Lesson — Gateway Identity Spoofing

**Module:** 11 · **Difficulty:** Advanced · **Endpoint:** `GET /lab/advanced/api/gateway/profile`

---

## 1. Concept from zero

In a microservice architecture, an API gateway often authenticates the user and forwards the request to internal services. It may pass the identity in a header:

```http
X-User-Id: 10
```

The internal service trusts the header because "only the gateway can reach it".

That assumption fails when:

- the service is also reachable directly,
- the gateway forwards the header from the client,
- the service is exposed through a misconfigured load balancer,
- a developer tests the service from their laptop.

The lab's gateway endpoint accepts `X-User-Id` from any authenticated caller and uses it instead of the session.

---

## 2. Why developers make this mistake

- The service was designed for an internal network.
- The header is treated as "already authenticated".
- There is no network policy or mTLS.
- The gateway does not strip the client's version of the header.
- Tests call the service directly with the header, normalizing the unsafe pattern.

---

## 3. Normal request and expected behavior

```http
GET /lab/advanced/api/gateway/profile HTTP/1.1
Authorization: Bearer token-alice
```

Expected: `200`, Alice (id 10).

```http
GET /lab/advanced/api/gateway/profile HTTP/1.1
Authorization: Bearer token-alice
X-User-Id: 9
```

Expected: `400` (untrusted header) or `200` Alice. It must not return Bob.

---

## 4. Vulnerable implementation

`modules/11-advanced-authorization/vulnerable.js`

```js
router.get('/api/gateway/profile', (req, res) => {
  // BUG: an internal header overrides the authenticated session and is
  // accepted from the public internet.
  const headerId = req.headers['x-user-id'];
  const id = headerId ? lenientInt(headerId) : req.userId;
  const user = findUser(req.app.locals.db, id);
  if (!user) return res.status(404).json({ error: 'not_found' });
  res.json({
    user: privateUser(user),
    identitySource: headerId ? 'x-user-id' : 'session'
  });
});
```

### Line by line

| Line | What it does | Problem |
|---|---|---|
| `req.headers['x-user-id']` | Reads a client header | **Untrusted identity** |
| `headerId ? ... : req.userId` | Header wins over session | **Impersonation** |
| `lenientInt(headerId)` | Parses | Accepts `9abc` |
| `findUser(id)` | Loads the target | Any user |
| `res.json(...)` | Returns private data | Leak |

The endpoint is authenticated, but the identity it uses is not the authenticated one.

---

## 5. Local demonstration

```bash
curl -s http://localhost:3000/lab/advanced/api/gateway/profile \
  -H "Authorization: Bearer token-alice" \
  -H "X-User-Id: 9"
```

```http
HTTP/1.1 200 OK

{"user":{"id":9,"username":"bob","name":"Bob User","email":"bob@example.test",...},
 "identitySource":"x-user-id"}
```

Alice is still the authenticated caller, but the response is Bob's profile.

Secure app:

```http
HTTP/1.1 400 Bad Request

{"error":"bad_request","message":"Identity headers are not accepted from clients."}
```

---

## 6. Root cause

The service has **two identity sources** and trusts the unauthenticated one. The header is only meaningful if the request is proven to come from the gateway.

This is a trust-boundary failure, not a parsing bug. The fix is architectural:

- authenticate the gateway to the service (mTLS, signed request, network policy),
- strip client-supplied identity headers at the edge,
- never expose the internal service directly,
- use a short-lived signed token that names the user and the audience,
- validate the token's signature, issuer, audience, and expiry.

---

## 7. Secure implementation

`modules/11-advanced-authorization/secure.js`

```js
router.get('/api/gateway/profile', (req, res) => {
  if (req.headers['x-user-id']) {
    return badRequest(res, 'Identity headers are not accepted from clients.');
  }
  const user = findUser(req.app.locals.db, req.userId);
  res.json({ user: privateUser(user), identitySource: 'session' });
});
```

### Why it works

- The client-supplied header is rejected.
- The identity comes from the verified session.
- The service does not depend on the gateway for correctness.
- A direct request to the service is safe.

### Production pattern

If a gateway must forward identity:

```http
X-User-Id: 10
X-User-Signature: <HMAC of user id + timestamp + path>
X-User-Timestamp: 1700000000
```

The service:

1. verifies the HMAC with a shared key,
2. checks the timestamp window,
3. checks the path/audience,
4. rejects a missing or invalid signature,
5. ignores any client-supplied `X-User-Id` without a valid signature.

Even better, use mTLS between the gateway and the service and bind the identity token to the connection.

---

## 8. Prevention checklist

- [ ] Do not trust identity headers from the internet.
- [ ] Strip them at the edge.
- [ ] Authenticate gateway-to-service traffic.
- [ ] Sign or encrypt forwarded identity.
- [ ] Validate signature, issuer, audience, and expiry.
- [ ] Keep internal services off the public network.
- [ ] Test the service directly, bypassing the gateway.
- [ ] Log and alert on unexpected identity headers.

---

## 9. Student exercise

**Scenario:** Alice sets `X-User-Id: 9` and receives Bob's profile.

**Objective:** reject the header and use the session identity. Then design a signed-header scheme for a real gateway.

**Hints:**

1. Reject `x-user-id` at the top of the handler.
2. Use `req.userId`.
3. For the signed scheme, define the signed payload and the replay window.
4. Test with and without a valid signature.
5. Test a direct request to the service.

**Expected result:**

```text
no header                  -> 200 Alice
X-User-Id: 9               -> 400
valid signed header        -> 200 Bob (if the signature is valid)
invalid signature          -> 401
```

**Root cause:** the service trusted an unauthenticated identity header.

**Remediation:** reject client identity headers; authenticate and sign gateway traffic.

**Solution:** [`exercises/solutions/advanced.md`](../../../exercises/solutions/advanced.md)

---

Next: [Chained BOLA in an aggregate report](advanced-report-chain.md).
