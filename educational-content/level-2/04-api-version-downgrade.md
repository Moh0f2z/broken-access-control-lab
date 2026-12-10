# Level 2, Chapter 4 — API Version Downgrade

> **Lab:** [`modules/03-api-versioning`](../../modules/03-api-versioning/README.md) ·
> lesson D.

## 1. Introduction

An API may expose the same resource through several versions. The current
version has an authorization check; an older version, kept for compatibility,
does not. Changing `v5` to `v1` in the URL bypasses the policy even though the
object is identical.

## 2. Technical Background

Versioning is usually implemented with separate routers or a version prefix.
Each version is a separate code path. A legacy router may predate the
authorization middleware, use an older data model, or return more fields.
Clients are often told to upgrade, but the old route remains reachable.

## 3. Why Does It Happen?

- The guard is added to the new router only.
- The legacy router is considered "internal" or "deprecated" but is still
  mounted.
- Documentation hides `v1`, but the server accepts it.
- Tests assert the new version only.

## 4. Vulnerable Code

```js
router.get('/api/v5/users/:id', (req, res) => {
  const id = lenientInt(req.params.id);
  if (id !== req.userId && req.user.role !== 'admin') {
    return res.status(403).json({ error: 'forbidden', version: 'v5' });
  }
  send(req, res, id);
});

// Legacy route: same data, no guard.
router.get('/api/v1/users/:id', (req, res) => {
  send(req, res, req.params.id);
});
```

## 5. Line-by-Line Explanation

- Both routes call the same `send` function, so the data access is identical.
- The `v5` handler performs the owner check before `send`.
- The `v1` handler passes the raw path parameter directly, with no identity
  comparison.
- `lenientInt` in `send` still resolves `9` correctly, so the missing guard is
  the only difference.
- The version prefix is routing metadata, not an authorization boundary.

## 6. Normal Application Behavior

```http
GET /lab/api-versioning/api/v5/users/10 HTTP/1.1
Authorization: Bearer token-alice
```

`200 OK` with Alice's record.

## 7. Vulnerable Behavior

```http
GET /lab/api-versioning/api/v1/users/9 HTTP/1.1
Authorization: Bearer token-alice
```

```http
HTTP/1.1 200 OK
{"user":{"id":9,"username":"bob","email":"bob@example.test"}}
```

## 8. Practical Testing Methodology

1. Collect every version mentioned in docs, JS bundles, mobile apps, and
   changelogs.
2. Try `v1`, `v2`, `v3`, `latest`, `beta`, `internal`, and unversioned paths.
3. Compare the response shape: an old version may expose more fields.
4. Test both read and write methods on each version.
5. Check whether a version header (`Accept-Version`, `X-API-Version`) changes
   behavior.
6. Verify the route exists; a 404 may hide the bypass rather than prove safety.

## 9. Request and Response Analysis

```http
GET /lab/api-versioning/api/v1/users/9 HTTP/1.1
Host: localhost:3000
Authorization: Bearer token-alice
Accept: application/json
```

```http
HTTP/1.1 200 OK
Content-Type: application/json

{"user":{"id":9,"username":"bob","email":"bob@example.test","phone":"+1-555-0109"}}
```

## 10. Root Cause

Authorization was added to one version's route instead of to the shared resource
handler or a router-wide policy. Every route that can return the object must
apply the same policy.

## 11. Secure Implementation

```js
const byId = (req, res) => {
  const user = findUser(req.app.locals.db, strictInt(req.params.id));
  if (!user) return res.status(404).json({ error: 'not_found' });
  res.json({ user: privateUser(user) });
};

router.get('/api/v5/users/:id', requireSelf('id'), byId);
router.get('/api/v1/users/:id', requireSelf('id'), byId);

// Or retire the legacy route entirely:
// router.use('/api/v1', (req, res) => res.status(410).json({ error: 'gone' }));
```

The secure module applies `requireSelf('id')` to every version and to the
subpath and extension variants.

## 12. Prevention

- Apply authorization in a shared handler or router-wide middleware.
- Retire old versions with `410 Gone` and remove their code.
- Include every version in the route inventory and test suite.
- Do not treat "deprecated" as "unreachable".
- Document the version lifecycle and the exact retirement date.

## 13. Common Misconceptions

- **"Nobody knows the old URL."** Attackers enumerate; JS bundles and mobile
  clients often still call it.
- **"The gateway blocks v1."** Verify at the backend too; gateways are bypassed
  by direct access or header tricks.
- **"A 404 means the route is gone."** Try trailing slashes, extensions, and
  alternate methods.

## 14. Knowledge Check

1. Why is a version prefix not an authorization boundary?
2. What is the safest way to retire an old API version?
3. How can a mobile app reveal hidden versions?
4. Why should both read and write routes be tested?
5. What shared code pattern prevents this bug?

## 15. Practical Exercise

Request `v5` and `v1` for user 9 as Alice on both apps. Then add a `v2` route to
the vulnerable app that calls the same handler without a guard and confirm the
bypass. Finally, move the ownership check into a shared handler and verify all
three versions deny the request.

## 16. Instructor Notes

Ask students why the developer kept `v1`. The realistic answers—mobile clients,
partners, migrations—explain why legacy routes persist. Teach retirement as a
security control, not just housekeeping. Suggested duration: 60 minutes.

Previous: [Chapter 3](03-double-slash-url-parsing.md) ·
Next: [Chapter 5 — Subpath and Endpoint Variants](05-subpath-endpoint-variants.md).
