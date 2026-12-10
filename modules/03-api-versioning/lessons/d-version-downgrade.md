# Lesson D — API Version Downgrade

**Module:** 03 · **Difficulty:** Intermediate · **Endpoint:** `GET /lab/api-versioning/api/v1/users/:id`

---

## 1. Concept from zero

APIs evolve. A new version (`v5`) adds an ownership check; the old version (`v1`) stays online for compatibility. If the old handler is still reachable, the attacker simply uses it.

Versioning is not a security boundary unless **every version enforces the same policy**.

---

## 2. Why developers make this mistake

- v1 is kept "for old mobile clients".
- The new middleware is mounted only on `/api/v5`.
- The old route was written before the ownership check existed.
- There is no test that compares status codes across versions.
- The deprecation date passed but the route was never removed.

---

## 3. Normal request and expected behavior

```http
GET /lab/api-versioning/api/v5/users/9 HTTP/1.1
Authorization: Bearer token-alice
```

Expected: `403`.

```http
GET /lab/api-versioning/api/v1/users/9 HTTP/1.1
Authorization: Bearer token-alice
```

Expected: the same `403`. The version changes the representation, not the permission.

---

## 4. Vulnerable implementation

`modules/03-api-versioning/vulnerable.js`

```js
// D. Current version is protected...
router.get('/api/v5/users/:id', (req, res) => {
  const id = lenientInt(req.params.id);
  if (id !== req.userId && req.user.role !== 'admin') {
    return res.status(403).json({ error: 'forbidden', version: 'v5' });
  }
  send(req, res, id);
});

// ...but the legacy version is not.
router.get('/api/v1/users/:id', (req, res) => {
  send(req, res, req.params.id);
});
```

### Line by line

| Line | What it does | Problem |
|---|---|---|
| v5 guard | Compares the id with the session | Correct |
| v1 route | No comparison at all | **The bypass** |
| `send(...)` | Returns the record | Shared helper, no policy |

The shared `send` helper is not the problem. The problem is that only one caller checks authorization before using it.

---

## 5. Local demonstration

```bash
# v5
curl -s -i http://localhost:3000/lab/api-versioning/api/v5/users/9 \
  -H "Authorization: Bearer token-alice"

# v1
curl -s -i http://localhost:3000/lab/api-versioning/api/v1/users/9 \
  -H "Authorization: Bearer token-alice"
```

```http
HTTP/1.1 403 Forbidden
{"error":"forbidden","version":"v5"}

HTTP/1.1 200 OK
{"user":{"id":9,"username":"bob","name":"Bob User","email":"bob@example.test",...}}
```

Secure app: both return `403`.

---

## 6. Root cause

The policy was applied to a **route**, not to the **object access**. When the same object is reachable through another route, the policy does not follow.

This is a form of security drift: the code changed in one place, but the attack surface includes places the change did not reach.

---

## 7. Secure implementation

`modules/03-api-versioning/secure.js`

```js
function byId(req, res) {
  const user = findUser(req.app.locals.db, strictInt(req.params.id));
  if (!user) return res.status(404).json({ error: 'not_found' });
  res.json({ user: privateUser(user) });
}

router.get('/api/v5/users/:id', requireSelf('id'), byId);
router.get('/api/v1/users/:id', requireSelf('id'), byId);
```

### Why it works

- The **same handler** and the **same guard** serve both versions.
- Versioning changes the response shape, not the policy.
- A new version cannot accidentally be weaker: it reuses the guarded handler.
- A test can assert that both versions return the same status for the same caller.

### Versioning rules

- Share the authorization layer across versions.
- Deprecate old versions with a hard sunset and monitoring.
- Return `410 Gone` for removed versions, not an unguarded legacy handler.
- Add a cross-version authorization test.
- Keep a route inventory; review it when adding a version.

---

## 8. Prevention checklist

- [ ] Enumerate every version of every object endpoint.
- [ ] Apply one policy helper to all versions.
- [ ] Add a test matrix: version × caller × owner/foreign.
- [ ] Monitor legacy version usage.
- [ ] Remove versions on schedule.
- [ ] Do not let "compatibility" mean "no authorization".

---

## 9. Student exercise

**Scenario:** v5 blocks Alice from Bob's record; v1 does not.

**Objective:** make v1 enforce the same policy, then add a test that would catch a future regression.

**Hints:**

1. Extract the v5 guard into `requireSelf`.
2. Apply it to v1.
3. Reuse the same `byId` handler.
4. Write a table-driven test over `['v1','v5']`.

**Expected result:**

```text
v5 /users/9  as Alice -> 403
v1 /users/9  as Alice -> 403
v5 /users/10 as Alice -> 200
v1 /users/10 as Alice -> 200
```

**Root cause:** policy attached to one version instead of the object access.

**Remediation:** shared guard and handler across versions.

**Solution:** [`exercises/solutions/intermediate.md`](../../../exercises/solutions/intermediate.md)

---

Next: [E. Sub-path variant](e-subpath-variant.md).
