# Level 1, Chapter 4 — Understanding Broken Access Control

> **Prerequisites:** [Chapter 3](03-access-control-models.md).
>
> **Learning objectives:** define broken access control; distinguish vertical
> and horizontal escalation; recognize missing, inconsistent, and
> context-dependent checks; explain why access control fails in real code;
> describe a safe verification process.
>
> **Lab connection:** [`modules/01-basic-idor`](../../modules/01-basic-idor/README.md),
> [`modules/03-api-versioning`](../../modules/03-api-versioning/README.md),
> [`modules/06-http-method-bypass`](../../modules/06-http-method-bypass/README.md),
> [`modules/08-mflac`](../../modules/08-mflac/README.md), and the capstone
> [`modules/11-advanced-authorization`](../../modules/11-advanced-authorization/README.md).

## 1. What broken access control is

**Broken access control** means the application does not correctly enforce who
may perform an action on a resource. The user is authenticated, the request is
well formed, and the server processes it — but the policy is missing, wrong, or
applied to a different object than the one affected.

It is not a single vulnerability. It is a family:

- reading another user's record (IDOR/BOLA);
- calling an administrative function as a normal user (MFLAC);
- changing a role you should not change;
- acting on an object outside your tenant;
- skipping a required workflow step;
- using a different HTTP method, path, or API version to reach the same handler;
- trusting an identity header at a service boundary.

The common thread is a **gap between the intended policy and the implemented
check**.

```mermaid
flowchart TB
    A[Request arrives] --> B{Authenticated?}
    B -- no --> C[401]
    B -- yes --> D{Policy checked?}
    D -- no --> E[Broken access control]
    D -- yes --> F{Checked the same object<br/>that will be affected?}
    F -- no --> E
    F -- yes --> G{Checked on every route,<br/>method and version?}
    G -- no --> E
    G -- yes --> H[Allow]
    E --> I[Data disclosure, modification,<br/>privilege escalation, fraud]
```

## 2. Why it happens

Access control is cross-cutting. Authentication is usually centralized in
middleware; authorization is often scattered across handlers. That asymmetry
creates predictable failures:

1. **The developer protects the UI, not the API.** The button is hidden, but the
   endpoint accepts the request.
2. **The happy path is protected; aliases are forgotten.** A new version,
   export route, or mobile endpoint is added without the guard.
3. **The check is on the wrong identity.** The code uses `req.query.userId`
   instead of `req.user.id`.
4. **The check is on the wrong object.** A parent project is checked; the child
   document is returned.
5. **The check is in the wrong layer.** A gateway checks the route, but the
   backend trusts an internal header that the public can set.
6. **The policy is inconsistent.** The list endpoint filters by owner; the
   detail endpoint looks up by global ID.
7. **The framework does something surprising.** Case-insensitive routing,
   trailing-slash normalization, duplicate-parameter parsing, or a legacy
   parser changes which handler runs.
8. **The business rule is never enforced.** The UI says "one export per day";
   the API increments a counter and never compares it.

None of these require a sophisticated attacker. They require a tester who
compares what the application *claims* with what the server *does*.

## 3. Vertical privilege escalation

**Vertical** escalation means moving from a lower privilege level to a higher
one: a normal user performs an administrator action.

Examples:

- `GET /admin/settings` lacks an admin check;
- `PUT /api/users/10/role` lets Alice set her own role to `admin`;
- `POST /api/orders/100/refund` is available to the order owner even though
  refunds are a finance-only operation;
- an admin route is protected by a case-sensitive prefix, but the router is
  case-insensitive.

```mermaid
flowchart LR
    U[User role: user] -->|calls admin function| A[Admin function]
    A -->|missing check| S[Sensitive action executed]
    U2[Admin role: admin] --> A
    style S fill:#f8d7da,stroke:#b02a37
```

The lab demonstrates a vertical bypass in module 08: `/ADMIN/profile` reaches the
admin handler because the guard checks `req.path.startsWith('/admin')` while
Express matches the route case-insensitively. The root cause is the mismatch
between two string comparisons, not the capitalization itself.

## 4. Horizontal privilege escalation

**Horizontal** escalation means staying at the same privilege level but acting
on another user's resource: Alice reads Bob's profile, order, document, or
wallet.

```mermaid
flowchart LR
    A[Alice id 10] -->|GET /users/9| B[Bob's record]
    B -->|no owner check| L[Disclosure]
    C[Bob id 9] -->|GET /users/9| B
    style L fill:#f8d7da,stroke:#b02a37
```

This is the classic IDOR/BOLA pattern. The object identifier is visible and
changeable. The server fetches by that identifier and returns the record without
comparing the record's owner to the authenticated user.

Horizontal escalation is often more damaging in SaaS than a single admin route
because it scales: one working request can be repeated across every customer
identifier.

## 5. Context-dependent authorization

Some actions are allowed only in a particular context:

- paying an order only when it is `created`;
- approving a document only when it is `pending`;
- refunding only within 30 days;
- exporting only once per day;
- completing a checkout only after payment;
- using a coupon only for eligible products.

If the code checks *who* but not *when*, the action may be authorized for the
wrong state. This is the bridge between access control and business logic. The
lab's order completion endpoint sets `status = 'completed'` without checking
that the order was paid, which is a workflow bypass even though the caller is
the owner.

## 6. Missing vs inconsistent authorization

**Missing** authorization is straightforward: there is no check at all.

```js
router.get('/api/v5/users/:id', (req, res) => {
  const user = findUser(db, req.params.id);
  res.json({ user });
});
```

**Inconsistent** authorization is subtler: some endpoints check, others do not,
or they check different things.

```js
router.get('/api/v5/users/:id', requireSelf('id'), byId);       // protected
router.get('/api/v1/users/:id', byId);                          // legacy, forgotten
router.get('/api/v5/users/:id/details', byId);                  // new subpath, forgotten
router.get('/api/user/:id.:ext', byId);                         // extension route, forgotten
```

All four routes return the same object. A tester who checks only the documented
version misses three bypasses. The secure version applies the same policy to
every route:

```js
router.get('/api/v5/users/:id', requireSelf('id'), byId);
router.get('/api/v1/users/:id', requireSelf('id'), byId);
router.get('/api/v5/users/:id/details', requireSelf('id'), byId);
router.get('/api/user/:id.:ext', requireSelf('id'), byId);
```

Consistency is not cosmetic. Authorization must be a property of the *resource
and action*, not of one URL spelling.

## 7. A realistic failure chain

Consider a support tool:

1. The UI hides the "Export all customers" button for agents.
2. The API endpoint `POST /api/export` has no role check.
3. The endpoint accepts a `tenantId` from the request body.
4. It queries customers by that tenant and returns a CSV.
5. An agent changes `tenantId` to another customer's tenant.
6. The export includes names, emails, and order totals.

There are three separate failures: missing role check, client-controlled
tenant, and an export path that bypasses the normal scoped query. Fixing only
one is insufficient. This is why access-control review must follow the data
from request to response, not just look for a `requireAdmin` middleware.

## 8. Secure authorization architecture

```mermaid
flowchart TB
    R[Request] --> A[Authentication middleware<br/>resolve user from session]
    A --> B[Canonical request parsing<br/>reject duplicate/ambiguous input]
    B --> C[Route + method + version dispatch]
    C --> D[Policy decision<br/>subject, action, resource]
    D --> E{Allowed?}
    E -- no --> F[403/404, audit]
    E -- yes --> G[Handler fetches resource<br/>with tenant + owner predicate]
    G --> H[Response scoping<br/>serialize only permitted fields]
    H --> I[Audit log]
```

The important properties:

- authentication happens once, early;
- request parsing is canonical and rejects ambiguity;
- every route variant reaches the same policy;
- the handler fetches with the tenant/owner constraint, not just an ID;
- the response serializer does not add unrelated records;
- denials and sensitive actions are audited.

## 9. How to verify without causing harm

Use two accounts you control, ideally in two tenants. The safe loop is:

1. Capture a legitimate request.
2. Record the object identifier and the authenticated identity.
3. Change one variable at a time.
4. Compare status, body, and side effects.
5. Restore state or restart the lab.
6. Document the exact request, response, and root cause.

Do not use another person's account, do not exfiltrate real data, and do not
run destructive tests against a shared system. The lab uses fictional data so
you can repeat the process freely.

The complete methodology is in the
[Practical Request Analysis Handbook](../request-analysis/practical-request-analysis-handbook.md).

## 10. Knowledge check

1. Define broken access control in your own words.
2. What is the difference between vertical and horizontal escalation?
3. Give an example of context-dependent authorization.
4. Why is protecting only the current API version insufficient?
5. Why is a hidden UI button not an access control?
6. What are three ways an authorization check can use the wrong object?
7. Why should a denial be audited?
8. What is the risk of fixing only one of several related endpoints?

## 11. Practical exercise

Open module 03's vulnerable router and list every route that returns a user.
For each, decide whether it has an ownership check. Then read the secure router
and verify that each route applies `requireSelf('id')`. Finally, run one request
against the vulnerable app and the same request against the secure app, and
record the status and body difference.

## 12. Instructor notes

**Start with a story, not a definition.** Describe a support agent who changes a
customer ID in a URL and sees another customer's invoice. Ask students which
check was missing and where it should have been.

**Diagram first, code second.** The decision-flow diagram gives students a
mental model. Then show the four route variants in module 03 and ask why the
developer forgot three of them.

**Common misconceptions:** "the front end hides it, so it is safe"; "the user
must be an admin to reach `/admin`"; "the API gateway handles authorization";
"a 404 means the object does not exist". Each is worth a short lab
demonstration.

**Suggested duration:** 2 hours.

Previous: [Chapter 3](03-access-control-models.md) ·
Next: [Chapter 5 — IDOR and BOLA from Zero](05-idor-and-bola-from-zero.md).
