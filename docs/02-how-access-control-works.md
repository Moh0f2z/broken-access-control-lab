# 02 — How Access Control Works

> **Learning goal:** turn "check permissions" into a concrete decision procedure that can be implemented, tested, and reviewed.

---

## 1. The authorization pipeline

Every request that touches a protected resource goes through the same five stages:

```mermaid
flowchart TD
    A[Authenticate] --> B[Resolve the resource]
    B --> C[Determine the action]
    C --> D[Evaluate the policy]
    D -->|allow| E[Execute business logic]
    D -->|deny| F[403 / 404]
    E --> G[Audit log]
    F --> G
```

The order matters. A very common bug is:

```text
Authenticate -> Execute handler -> (maybe) check something -> respond
```

The correct order is:

```text
Authenticate -> Resolve resource -> Authorize -> Execute
```

If you authorize *before* resolving the resource, you are comparing a request parameter, not an object. If you authorize *after* executing, the damage is already done.

### Stage 1 — Authenticate

`attachUser` resolves the session. If the route requires a user, `requireAuth` returns `401` early.

### Stage 2 — Resolve the resource

Load the object from the store using a **strict, canonical identifier**:

```js
const id = strictInt(req.params.id);
const user = findUser(req.app.locals.db, id);
```

Do not use a lenient parser (`parseInt`) for authorization. `parseInt('9abc')` is `9`, which means two different strings address the same object.

### Stage 3 — Determine the action

`GET /orders/100` is `read`. `POST /orders/100/complete` is `complete`. `DELETE /orders/100` is `delete`. The action is a property of the operation, not of the HTTP verb alone.

### Stage 4 — Evaluate the policy

Compare the authenticated subject with the resolved resource:

```js
if (resource.ownerId !== req.userId && req.user.role !== 'admin') {
  return forbidden(res);
}
```

For function-level checks, compare the role or permission required by the handler:

```js
if (req.user.role !== 'admin') return forbidden(res);
```

### Stage 5 — Execute and audit

Only after the decision. Record who did what, to which object, with which result. Never log secrets or tokens.

---

## 2. Access control models

### 2.1 Role-Based Access Control (RBAC)

Permissions are attached to roles; users have roles.

```js
const PERMISSIONS = {
  user: ['profile:read:self', 'order:read:self', 'order:create'],
  admin: ['profile:read:any', 'order:read:any', 'user:role:update', 'settings:update']
};

function can(role, permission) {
  return (PERMISSIONS[role] || []).includes(permission);
}
```

RBAC answers *"may this role perform this action?"*. It does **not** answer *"may this user touch this particular row?"*. That is why RBAC alone is not enough for object-level security.

The secure app uses a small amount of RBAC (`requireAdmin`) **plus** object-level checks (`requireOwner`, `requireSelf`).

### 2.2 Attribute-Based Access Control (ABAC)

The decision uses attributes of the subject, resource, action, and context:

```js
function canReadDocument(user, document) {
  if (user.role === 'admin') return true;
  if (document.ownerId === user.id) return true;
  if (document.classification === 'public') return true;
  if (document.sharedWith.includes(user.id)) return true;
  return false;
}
```

ABAC is expressive but easy to get wrong. Every attribute is a potential bypass: a missing `sharedWith` check, a classification typo, a null owner.

### 2.3 Relationship-Based Access Control (ReBAC)

Permissions derive from relationships: owner, member, parent, tenant. Nested resources are a ReBAC problem.

```text
Alice -> member of -> project 6
project 6 -> contains -> document 7
Alice may read document 7 because she is a member of its parent.
```

A naive implementation checks only the direct object (`document.ownerId`) or only the parent (`project.ownerId`). A correct implementation checks the **path** and every object on it.

The lab's Lesson S demonstrates the failure: the parent user id is checked, the project owner is not.

---

## 3. Policy enforcement points

| Layer | Can enforce | Cannot enforce |
|---|---|---|
| UI | hide buttons, improve UX | anything security-relevant |
| API gateway / WAF | coarse route blocks, rate limits | object ownership, business state |
| Route middleware | authentication, role for a route group | object ownership if the object is not loaded |
| Handler | full object-level policy | nothing beyond its data access |
| Database | row-level security (if configured) | application semantics unless modeled |

**Recommendation:** enforce the authoritative decision in the handler or in a middleware that has loaded the object. Use the gateway and WAF as additional controls, never as the only control.

The lab's Module 02 shows a WAF that inspects the raw URL while the router normalizes it. The WAF's decision and the router's decision disagree; the attacker wins. A WAF is not an authorization layer.

---

## 4. Middleware ordering in Express

Express executes middleware in registration order. Authorization is only as good as its position.

```js
// Correct
router.use(requireAuth);                 // 1. identity
router.get('/orders/:id',
  loadOrder,                             // 2. resource
  requireOrderOwner,                     // 3. policy
  completeOrder                          // 4. action
);
```

```js
// Broken: the handler responds before the guard
router.get('/orders/:id', completeOrder, requireOrderOwner);
```

```js
// Broken: the guard checks a different route than the handler
router.use('/admin', requireAdmin);
router.get('/ADMIN/profile', adminProfile);
```

```mermaid
sequenceDiagram
    participant R as Router
    participant Auth as requireAuth
    participant Load as loadOrder
    participant Pol as requireOrderOwner
    participant H as completeOrder

    R->>Auth: request
    Auth->>Load: req.user set
    Load->>Pol: req.order loaded
    Pol->>H: allowed
    H-->>R: 200
```

### Guard on the handler, not on the spelling

Attach the policy to the route definition:

```js
router.get('/admin/profile', requireAdmin, adminProfile);
router.get('/admin/settings', requireAdmin, adminSettings);
```

If you instead write a path-prefix middleware, every new casing or encoding becomes a potential bypass. Module 08 exists precisely to make that failure memorable.

---

## 5. Deny by default

A secure router should end with a catch-all denial:

```js
router.use((req, res) => res.status(404).json({ error: 'not_found' }));
```

And every protected handler should carry its guard explicitly. Avoid "default allow" patterns such as:

```js
// Dangerous: any route not listed is public
const publicRoutes = ['/health', '/login'];
if (!publicRoutes.includes(req.path)) return next();
```

The safe inversion is an allow-list of public routes plus explicit guards on everything else.

---

## 6. A practical decision checklist

Before shipping an endpoint, answer these questions:

1. **Who** is allowed? (role, relationship, tenant)
2. **Which exact object** is addressed? (canonical id, resolved row)
3. **What action** is performed? (read, write, delete, approve, transfer)
4. **What state** must the object be in? (draft, pending, paid)
5. **What does the handler actually use** to load the object? (same id as the guard?)
6. **What happens on an unexpected type** (array, object, `9abc`, `%00`)?
7. **What happens on a second API version or route variant?**
8. **What happens under concurrency** (two requests at once)?
9. **What is logged**, and does the log contain secrets?
10. **Which test proves the denial?**

If any answer is "the client decides", the endpoint is broken.

---

## 7. Minimal secure policy in code

`middleware/ownership.js` contains the reusable pieces:

```js
function requireSelf(paramName = 'id') {
  return (req, res, next) => {
    const id = strictInt(req.params[paramName]);
    if (Number.isNaN(id)) return badRequest(res, 'Identifier must be a positive integer.');
    if (id !== req.userId && req.user.role !== 'admin') {
      return forbidden(res, 'You may only access your own account.');
    }
    next();
  };
}

function requireOwner(getOwnerId) {
  return (req, res, next) => {
    const ownerId = getOwnerId(req);
    if (ownerId === undefined || ownerId === null) {
      return forbidden(res, 'Ownership could not be verified.');
    }
    if (Number(ownerId) !== req.userId && req.user.role !== 'admin') {
      return forbidden(res, 'You do not own this resource.');
    }
    next();
  };
}
```

Usage:

```js
router.get('/api/v5/users/:id', requireSelf('id'), readProfile);
router.post('/api/documents/:id/transfer',
  loadDocument,
  requireOwner((req) => req.document.ownerId),
  transferDocument
);
```

Notes:

- `strictInt` rejects `9abc`, `09`, arrays, and objects. `parseInt` accepts the first.
- The admin bypass is explicit and centralized. Scattered `role === 'admin'` checks drift.
- The owner is read from the **loaded resource**, not from the request.
- The same helper is used by every route, so a new route cannot silently invent a weaker policy.

---

## 8. Authorization matrix for the lab

The secure app's behavior can be summarized as:

| Resource | Owner | Other user | Admin |
|---|---|---|---|
| Profile | read/write | deny | read |
| Messages | read | deny | deny (unless support policy) |
| Project | read | deny | read |
| Document | read/approve/transfer | deny | read/transfer |
| Order | read/pay/complete | deny | read |
| Wallet | read/redeem | deny | deny |
| Admin settings | — | deny | read/write |

Students should be able to reproduce this table from the code and from the tests. If the table and the code disagree, the code is the truth; fix the table or the code.

---

## 9. Exercise

1. Open `modules/01-basic-idor/vulnerable.js` and `secure.js`.
2. For each route, write down: subject source, resource lookup, policy, action.
3. Identify the exact line where the vulnerable route diverges from the secure route.
4. Add a new endpoint `GET /api/v5/users/:id/messages` to both files:
   - vulnerable: return messages for any `id`;
   - secure: require the caller to be that user (or an admin).
5. Add one vulnerable test and one secure test.
6. Run `npm test` and confirm both pass.

**Stretch:** implement `requirePermission(permission)` using the `PERMISSIONS` table above and convert `requireAdmin` to use it.

---

## 10. Key takeaways

- Authenticate, resolve, authorize, then execute — in that order.
- RBAC is not object-level authorization.
- Nested resources need checks on every object in the path.
- The guard must use the same canonical identifier as the handler.
- Deny by default; attach guards to handlers.
- A WAF or proxy is not an authorization layer.
- The policy should be centralized enough that a new route cannot accidentally be weaker.

Next: [03 — Understanding IDOR and BOLA](03-understanding-idor-and-bola.md).
