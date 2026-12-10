# Level 3, Chapter 17 — Chaining Multiple Business Logic Flaws

> **Lab:** capstone
> [`modules/11-advanced-authorization`](../../modules/11-advanced-authorization/README.md)
> combined with module 10.

## 1. Technical explanation

Real incidents rarely use one flaw. An attacker chains a small information leak,
an identity spoof, a weak business rule, and a privilege change. Chaining turns
low-severity issues into account takeover, fraud, or mass data exposure. The
defender must reason about the composition, not only individual endpoints.

```mermaid
flowchart LR
    A[X-User-Id spoof] --> B[Read Bob profile]
    B --> C[Learn Bob's report ID]
    C --> D[Owner check passes for Bob?]
    D --> E[Aggregate report leaks all users]
    E --> F[Find admin identity]
    F --> G[Self role assignment]
    G --> H[Full admin settings]
```

## 2. Realistic scenario

The capstone gateway trusts `X-User-Id`, so Alice can read Bob's profile. Bob's
report ID is visible. Alice requests Bob's report; the owner check fails, but the
gateway spoof makes the request appear to be Bob. The report then aggregates
every user and project. Separately, the role endpoint lets Alice promote herself.
Each step is a small flaw; together they are full compromise.

## 3. Vulnerable code

```js
router.get('/api/gateway/profile', (req, res) => {
  const headerId = req.headers['x-user-id'];
  const id = headerId ? parseInt(headerId, 10) : req.userId;
  const user = findUser(req.app.locals.db, id);
  res.json({ user: privateUser(user), identitySource: headerId ? 'x-user-id' : 'session' });
});

router.get('/api/reports/:id', (req, res) => {
  const report = reports.find((r) => r.id === parseInt(req.params.id, 10));
  if (!report) return res.status(404).end();
  if (report.ownerId !== req.userId && req.user.role !== 'admin') {
    return res.status(403).end();
  }
  res.json({
    report,
    projects: req.app.locals.db.projects,
    users: req.app.locals.db.users.map(privateUser)
  });
});
```

## 4. Detailed code explanation

- The gateway route accepts an identity header from any caller.
- The report route checks the report owner, but the identity may have been
  spoofed upstream.
- The report aggregates every project and user, ignoring tenant/owner scope.
- The role endpoint from module 10 allows self-promotion.
- No single endpoint gives full admin, but the chain does.

## 5. Identifying the underlying flaw

Build a graph of capabilities. For each leak, ask what it enables. For each
spoof, ask which downstream checks trust the spoofed identity. For each business
action, ask what it grants. Look for places where a header, token claim, or
cached role is trusted after the trust boundary.

## 6. How to test locally

1. As Alice, request the gateway profile normally.
2. Add `X-User-Id: 9`; confirm Bob's profile.
3. Request report 1 and 2; compare the aggregate data.
4. Promote Alice via `PUT /api/users/10/role`.
5. Read admin settings through the MFLAC or report route.
6. Restart the app between runs to reset roles and state.

## 7. Expected application behavior

Identity headers from clients are ignored, reports are scoped to the caller's
tenant and object permissions, and only an administrator can assign roles.

## 8. Actual vulnerable behavior

Alice reads Bob's profile with a header, receives an aggregate containing all
users and projects, and promotes herself to admin. The chain yields full
administrative access.

## 9. Secure implementation

```js
router.get('/api/gateway/profile', (req, res) => {
  // Ignore X-User-Id; identity comes from the session.
  const user = findUser(req.app.locals.db, req.userId);
  res.json({ user: publicUser(user), identitySource: 'session' });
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

router.put('/api/users/:id/role', requireAdmin, (req, res) => {
  // allow-list, self-change denial, audit — see module 10 secure
});
```

## 10. Prevention strategies

- Treat identity headers as untrusted at every public boundary.
- Scope aggregates and exports with the same policy as detail reads.
- Apply least privilege to every feature, not just admin routes.
- Use defense in depth: even a spoofed identity must not grant object access.
- Test chains, not only isolated endpoints.
- Monitor for impossible combinations (role change plus export, header use).

## 11. Knowledge questions

1. Why is a chain more dangerous than its individual flaws?
2. Which trust boundary did the gateway violate?
3. How did the report leak data despite an owner check?
4. Which single fix breaks the chain earliest?
5. How would you test the chain safely?

## 12. Instructor teaching notes

Present the chain as an incident timeline, not a payload list. Ask students to
identify the first trust boundary that failed and the cheapest place to break
the chain. The best answer is usually the identity header or a scoped query,
because it prevents multiple downstream steps. Suggested duration: 120 minutes
(capstone).

Previous: [Chapter 16](16-cross-feature-authorization.md) ·
Next: [Instructor Guide](../INSTRUCTOR_GUIDE.md).
