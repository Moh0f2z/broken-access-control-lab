# Level 2, Chapter 20 — Cross-Tenant Authorization

> **Lab:** [`modules/11-advanced-authorization`](../../modules/11-advanced-authorization/README.md)
> (gateway identity and aggregate report) and module 01 (object boundaries).

## 1. Introduction

A tenant is an isolation boundary: an organization, workspace, or customer
account. Cross-tenant authorization fails when a user in tenant A can read or
change tenant B's data, even if the user's role is correct in their own tenant.
The lab has no separate tenant IDs, but its user, gateway, and report boundaries
demonstrate the same failure class.

## 2. Technical Background

Multi-tenant systems usually share tables and add a `tenant_id` column. Every
query must include the tenant predicate. A global ID lookup, an aggregate query,
or a client-supplied tenant header can escape the boundary. The capstone gateway
trusts `X-User-Id`; the report endpoint checks the report owner but aggregates
every user and project, which is a boundary failure at the response layer.

## 3. Why Does It Happen?

- The tenant comes from a header or body instead of the session.
- The query filters by object ID only.
- An admin or support role is scoped globally by mistake.
- Aggregations and exports ignore the tenant predicate.
- A service-to-service header is accepted from the public internet.

## 4. Vulnerable Code

```js
router.get('/api/gateway/profile', (req, res) => {
  const headerId = req.headers['x-user-id'];
  const id = headerId ? parseInt(headerId, 10) : req.userId;
  const user = findUser(req.app.locals.db, id);
  res.json({ user: privateUser(user), identitySource: headerId ? 'x-user-id' : 'session' });
});

router.get('/api/reports/:id', (req, res) => {
  const report = reports.find((r) => r.id === Number(req.params.id));
  if (!report) return res.status(404).end();
  if (report.ownerId !== req.userId && req.user.role !== 'admin') {
    return res.status(403).end();
  }

  // Owner check passed, but the response crosses every boundary.
  res.json({
    report,
    projects: req.app.locals.db.projects,
    users: req.app.locals.db.users.map(privateUser)
  });
});
```

## 5. Line-by-Line Explanation

- The gateway route lets any caller set `X-User-Id`; the header overrides the
  authenticated session.
- The report route correctly checks the report owner.
- It then returns every project and every user, not only those in the report's
  tenant.
- The policy protected the entry object but not the aggregate.
- A tenant-aware implementation would filter both collections by the caller's
  tenant and the report's tenant.

## 6. Normal Application Behavior

```http
GET /lab/advanced/api/gateway/profile HTTP/1.1
Authorization: Bearer token-alice
```

`200 OK` with Alice and `identitySource: "session"`.

## 7. Vulnerable Behavior

```http
GET /lab/advanced/api/gateway/profile HTTP/1.1
Authorization: Bearer token-alice
X-User-Id: 9
```

```http
HTTP/1.1 200 OK
{"user":{"id":9,"username":"bob",...},"identitySource":"x-user-id"}
```

For the report:

```http
GET /lab/advanced/api/reports/1 HTTP/1.1
Authorization: Bearer token-alice
```

The response includes Alice's report plus every project and user in the store.

## 8. Practical Testing Methodology

1. Create two accounts in different tenants.
2. Capture object IDs from tenant A and tenant B.
3. Substitute IDs across tenants for read, update, delete, search, and export.
4. Try tenant IDs in headers, cookies, query, and body.
5. Test aggregates, reports, exports, and dashboards.
6. Check whether a service header is accepted directly.
7. Confirm with response counts and field values, not just status.

## 9. Request and Response Analysis

```http
GET /lab/advanced/api/reports/1 HTTP/1.1
Host: localhost:3000
Authorization: Bearer token-alice
```

```http
HTTP/1.1 200 OK
Content-Type: application/json

{"report":{"id":1,"ownerId":10},"projects":[...all projects...],"users":[...all users...]}
```

The report is Alice's, but the aggregate contains records from other owners.

## 10. Root Cause

The tenant boundary is not derived from the session and enforced on every query
and response field. Object-level checks pass, but aggregate and identity-header
paths cross the boundary.

## 11. Secure Implementation

```js
router.get('/api/gateway/profile', (req, res) => {
  // Ignore external identity headers; use the authenticated session.
  const user = findUser(req.app.locals.db, req.userId);
  res.json({ user: privateUser(user), identitySource: 'session' });
});

router.get('/api/reports/:id', (req, res) => {
  const report = reports.find((r) => r.id === strictInt(req.params.id));
  if (!report) return res.status(404).end();
  if (report.ownerId !== req.userId && req.user.role !== 'admin') {
    return res.status(403).end();
  }

  const tenantId = req.user.tenantId;
  res.json({
    report,
    projects: req.app.locals.db.projects.filter((p) => p.tenantId === tenantId),
    users: req.app.locals.db.users
      .filter((u) => u.tenantId === tenantId)
      .map(publicUser)
  });
});
```

In a real system `tenantId` is server-resolved and every query includes it. The
response serializer is also scoped.

## 12. Prevention

- Resolve tenant from the session, never from a client header.
- Include tenant predicates in every query, including aggregates.
- Scope exports, reports, and dashboards.
- Reject internal identity headers at the edge.
- Test cross-tenant combinations, not only within-tenant roles.
- Use row-level security or a repository layer that enforces the tenant.

## 13. Common Misconceptions

- **"The user is in the tenant, so their queries are scoped."** Only if the
  query includes the tenant.
- **"The report owner check protects the report."** It protects the entry object,
  not the attached data.
- **"Internal headers are safe."** Only if the service is unreachable and the
  edge strips client values.

## 14. Knowledge Check

1. What is a tenant boundary?
2. Why is a session-derived tenant safer than a header?
3. How can an aggregate leak cross-tenant data after a correct owner check?
4. Which endpoints need tenant predicates besides detail reads?
5. How would you test isolation with two accounts?

## 15. Practical Exercise

Use Alice's token with `X-User-Id: 9` and without it. Compare the responses.
Then request report 1 and count how many users and projects are returned versus
how many Alice should see. Finally, filter both collections by tenant and verify
the counts.

## 16. Instructor Notes

The lab is single-tenant, so explain that the gateway and aggregate are
stand-ins for tenant boundaries. Ask students to add a `tenantId` to the store
conceptually and identify every query that would need it. The hardest part is
not the detail route; it is exports and reports. Suggested duration: 75 minutes.

Previous: [Chapter 19](19-parent-child-resource-authorization.md) ·
Next: [Chapter 21 — Mass Assignment](21-mass-assignment.md).
