# 06 — Secure Coding Guide

> **Purpose:** a practical reference for implementing the authorization patterns used by `secure-app`, with runnable JavaScript examples.

---

## 1. Principles

1. **Deny by default.** A route is protected unless explicitly public.
2. **Authenticate once, authorize everywhere.** Identity is resolved once; every handler applies its policy.
3. **Authorize the resolved object.** Load the row, then compare its owner/tenant with the session.
4. **Use one canonical representation.** The guard and the handler must parse the same value.
5. **Reject ambiguity.** Duplicate parameters, encoded separators, arrays where scalars belong.
6. **Server owns the truth.** Prices, roles, totals, state transitions, quotas.
7. **Fail closed.** An unexpected type, missing owner, or parser error results in denial, not allowance.
8. **Audit the decision.** Record who did what, to which object, and whether it was allowed.
9. **Test the negative path.** Every policy needs a "other user gets 403" test.

---

## 2. Centralized authentication

```js
// middleware/auth.js
function attachUser(req, res, next) {
  const header = req.headers.authorization || '';
  let token = header.toLowerCase().startsWith('bearer ')
    ? header.slice(7).trim()
    : null;
  if (!token && req.cookies) token = req.cookies.session;

  const username = usernameFromToken(token);
  const db = req.app.locals.db;

  req.user = username
    ? db.users.find((u) => u.id === ACCOUNTS[username].id)
    : null;
  req.userId = req.user ? req.user.id : null;
  next();
}
```

Rules:

- Resolve the user from a signed/opaque token, never from a request field.
- Do not trust `X-User-Id`, `X-Remote-User`, or similar headers from the internet.
- Use `HttpOnly`, `Secure`, and appropriate `SameSite` cookie attributes in production.
- Keep the session lookup in one place so every route sees the same identity.

---

## 3. Centralized authorization helpers

```js
// middleware/ownership.js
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

function requireAdmin(req, res, next) {
  if (!req.user) return res.status(401).json({ error: 'authentication_required' });
  if (req.user.role !== 'admin') return forbidden(res, 'Administrator role required.');
  next();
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

Why centralized?

- one definition of "owner",
- one admin bypass,
- one error shape,
- easy to review and test,
- new routes cannot silently invent a weaker check.

---

## 4. Role-Based Access Control

```js
const PERMISSIONS = {
  user: new Set([
    'profile:read:self',
    'order:read:self',
    'order:create',
    'document:read:self',
    'document:approve:self'
  ]),
  admin: new Set([
    'profile:read:any',
    'order:read:any',
    'user:role:update',
    'settings:update',
    'document:read:any'
  ])
};

function requirePermission(permission) {
  return (req, res, next) => {
    if (!req.user) return res.status(401).json({ error: 'authentication_required' });
    const allowed = PERMISSIONS[req.user.role];
    if (!allowed || !allowed.has(permission)) {
      return forbidden(res, 'Permission denied.');
    }
    next();
  };
}
```

Use it on routes:

```js
router.put('/api/users/:id/role',
  requirePermission('user:role:update'),
  updateRole
);
```

RBAC handles **function-level** access. It does not replace object-level checks. Combine:

```js
router.put('/api/documents/:id',
  requirePermission('document:update:self'),
  loadDocument,
  requireOwner((req) => req.document.ownerId),
  updateDocument
);
```

### Role change safety

```js
router.put('/api/users/:id/role', requirePermission('user:role:update'), (req, res) => {
  const targetId = strictInt(req.params.id);
  if (targetId === req.userId) return forbidden(res, 'No self-escalation.');
  if (!VALID_ROLES.has(req.body.role)) return badRequest(res, 'Unsupported role.');
  if (targetId === 1 && req.body.role !== 'admin') {
    return forbidden(res, 'The primary administrator cannot be demoted.');
  }
  // update, audit, invalidate sessions
});
```

---

## 5. Object-level authorization

### 5.1 Direct ownership

```js
function loadOwnedOrder(req, res, next) {
  const order = findOrder(req.app.locals.db, strictInt(req.params.id));
  if (!order) return notFound(res);
  if (order.ownerId !== req.userId && req.user.role !== 'admin') {
    return forbidden(res);
  }
  req.order = order;
  next();
}
```

### 5.2 Tenant ownership

```js
if (doc.tenantId !== req.user.tenantId) return forbidden(res);
```

Tenant checks are not optional in multi-tenant systems. An admin in tenant A should not automatically be an admin in tenant B.

### 5.3 Nested resources

```js
router.get('/api/users/:uid/projects/:pid', (req, res) => {
  const uid = strictInt(req.params.uid);
  const pid = strictInt(req.params.pid);
  if (Number.isNaN(uid) || Number.isNaN(pid)) return badRequest(res);
  if (uid !== req.userId && req.user.role !== 'admin') return forbidden(res);

  const project = findProject(req.app.locals.db, pid);
  if (!project) return notFound(res);
  if (project.ownerId !== uid && req.user.role !== 'admin') {
    return forbidden(res, 'Project does not belong to this user.');
  }
  res.json({ project });
});
```

Check the parent, the child, and the relationship between them.

### 5.4 Query scoping

The strongest pattern is to make the query itself enforce the policy:

```js
// Never returns a row the caller does not own
function findOwnedOrder(db, id, userId) {
  return db.orders.find((o) => o.id === id && o.ownerId === userId);
}
```

Then a forgotten `if` cannot leak another user's row. Use this pattern for every direct-ownership lookup.

---

## 6. Server-side identity

Never accept identity from:

- `?user_id=`,
- `body.userId`,
- `body.ownerId` (for the caller's identity),
- `X-User-Id`,
- `X-Remote-User`,
- a hidden form field,
- a JWT claim that was not verified.

If an endpoint needs the caller's identity, use `req.userId`. If it needs a **target** identity, validate that the caller may act on that target.

```js
// Correct: target is validated against policy
const targetId = strictInt(req.body.toUserId);
const document = findDocument(req.app.locals.db, req.params.id);
if (document.ownerId !== req.userId && req.user.role !== 'admin') return forbidden(res);

// Wrong: caller identity from the body
const userId = req.body.user_id; // attacker controls
```

---

## 7. Input validation

### 7.1 Strict scalar parsing

```js
function strictInt(value) {
  if (typeof value === 'number' && Number.isInteger(value)) return value;
  if (typeof value === 'string' && /^\d+$/.test(value)) return Number(value);
  return NaN;
}
```

Reject:

- `'9abc'` (partial numeric),
- `'09'` (non-canonical),
- `[9]` (array),
- `{ id: 9 }` (object),
- `''`, `' '`, `'9 '`,
- `NaN`, `Infinity`.

### 7.2 Body schema

```js
function validateTransfer(body) {
  if (!body || typeof body !== 'object') return 'Body must be an object.';
  if (!Number.isInteger(body.toUserId)) return 'toUserId must be an integer.';
  if (body.toUserId <= 0) return 'toUserId must be positive.';
  return null;
}
```

For larger applications, use a schema library (Zod, Joi, Ajv) and configure it to reject unknown keys and duplicate values.

### 7.3 Never use loose equality for authorization

```js
if (req.body.id == req.userId) // [10] == 10 is true
if (String(id) === String(req.userId)) // "010" !== "10" but may still surprise
```

Use strict identity on already-parsed integers.

---

## 8. Canonical URLs

Reject ambiguous paths before routing:

```js
function rejectAmbiguousPath(req, res, next) {
  const url = req.url;
  if (url.includes('//')) return badRequest(res, 'Duplicate slashes are not accepted.');
  if (/%2f|%252f|%5c|%255c/i.test(url)) {
    return badRequest(res, 'Encoded path separators are not accepted.');
  }
  if (/%00|\u0000/i.test(url)) return badRequest(res, 'NUL bytes are not accepted.');
  if (req.path.length > 1 && req.path.endsWith('/')) {
    return badRequest(res, 'Trailing slashes are not accepted.');
  }
  next();
}
```

Also:

- enable case-sensitive routing for security-relevant namespaces,
- do not let extensions select a different policy,
- normalize only once, at a single trusted layer,
- ensure the proxy and origin use the same rules.

---

## 9. Consistent API versioning

Every version must use the same policy:

```js
router.get('/api/v5/users/:id', requireSelf('id'), readProfile);
router.get('/api/v1/users/:id', requireSelf('id'), readProfile);
router.get('/api/v5/users/:id/details', requireSelf('id'), readProfileDetails);
router.get('/api/user/:id.:ext', requireSelf('id'), readProfile);
```

Practices:

- share the policy helper across versions,
- deprecate old versions with a hard sunset date,
- route old versions through the same authorization layer,
- add a test that compares status codes across versions,
- never let an extension or content type bypass the guard.

---

## 10. Duplicate parameter rejection

### Query

```js
function rejectDuplicateQuery(...names) {
  return (req, res, next) => {
    for (const name of names) {
      if (Array.isArray(req.query[name])) {
        return badRequest(res, `Duplicate query parameter: ${name}`);
      }
    }
    next();
  };
}
```

### JSON

Capture the raw body and count keys:

```js
app.use(express.json({
  verify: (req, res, buf) => { req.rawBody = buf.toString('utf8'); }
}));

function rejectDuplicateJsonKeys(...keys) {
  return (req, res, next) => {
    for (const key of keys) {
      const matches = req.rawBody.match(new RegExp(`"${key}"\\s*:`, 'g')) || [];
      if (matches.length > 1) {
        return badRequest(res, `Duplicate JSON key: ${key}`);
      }
    }
    next();
  };
}
```

> The regex approach is illustrative. For production, use a JSON parser that reports duplicate keys, or a schema validator with strict duplicate handling.

---

## 11. Secure query construction

The lab uses in-memory arrays, but the principle transfers to SQL:

```js
// Unsafe: string concatenation
db.query(`SELECT * FROM orders WHERE id = ${req.params.id}`);

// Safe: parameterized query with ownership in the WHERE clause
db.query(
  'SELECT * FROM orders WHERE id = ? AND owner_id = ?',
  [id, req.userId]
);
```

Rules:

- parameterize every value,
- include the ownership/tenant predicate in the query,
- do not rely on a post-fetch `if` alone if the query can exclude the row,
- use the same database connection/transaction for the check and the write.

---

## 12. Atomic operations and transactions

Single-process Node:

```js
if (wallet.balanceCents < amount) return insufficient();
wallet.balanceCents -= amount; // no await between check and write
```

Multi-process / database:

```sql
UPDATE wallets
SET balance_cents = balance_cents - ?
WHERE user_id = ?
  AND balance_cents >= ?;
```

Check the affected row count. If `0`, the debit did not happen.

For multi-step operations, wrap them in a transaction:

```js
await db.transaction(async (tx) => {
  const order = await tx.orders.findForUpdate(id);
  if (order.status !== 'paid') throw new Conflict('invalid_state');
  await tx.orders.update(id, { status: 'completed' });
  await tx.audit.insert({ actor: userId, action: 'order.complete', target: id });
});
```

---

## 13. Audit logging

Log the decision, not the secret:

```js
function audit(req, action, target, result) {
  req.app.locals.db.audit.push({
    at: new Date().toISOString(),
    actorId: req.userId ?? null,
    action,
    target,
    result,
    ip: req.ip,
    userAgent: req.headers['user-agent']
  });
}
```

Include:

- actor id,
- action,
- target id,
- allow/deny,
- reason,
- timestamp,
- request id.

Do **not** include:

- passwords,
- tokens,
- full request bodies with PII,
- session cookies.

Protect the audit log from tampering and set a retention policy.

---

## 14. Deny by default

```js
// Explicit public routes
app.get('/api/health', health);
app.post('/login', login);

// Everything under /lab requires authentication
router.use(requireAuth);

// Explicit handlers with explicit guards
router.get('/api/v5/users/:id', requireSelf('id'), readProfile);

// Unknown routes are denied
router.use((req, res) => res.status(404).json({ error: 'not_found' }));
```

Avoid:

- `if (req.path !== '/admin') return next();` as the only admin control,
- default-allow switches,
- routes registered after a catch-all,
- guards that depend on path spelling.

---

## 15. A secure endpoint template

```js
router.post(
  '/api/documents/:id/transfer',
  requireAuth,                                    // 1. identity
  rejectAmbiguousPath,                            // 2. canonical input
  loadDocument,                                   // 3. resource
  requireOwner((req) => req.document.ownerId),    // 4. object policy
  validateTransferBody,                           // 5. input schema
  async (req, res) => {                           // 6. action
    const target = await findActiveUser(req.body.toUserId);
    if (!target) return badRequest(res, 'Target user does not exist.');
    if (target.tenantId !== req.user.tenantId) return forbidden(res);

    await db.transaction(async (tx) => {
      await tx.documents.update(req.document.id, { owner_id: target.id });
      await tx.audit.insert({
        actor: req.userId,
        action: 'document.transfer',
        target: req.document.id,
        result: 'allow'
      });
    });

    res.json({ document: { ...req.document, ownerId: target.id } });
  }
);
```

The order is the lesson: identity → canonicalization → resource → policy → validation → action → audit.

---

## 16. Review checklist

- [ ] Every protected route has `requireAuth` or an equivalent.
- [ ] Every object route loads the object and checks ownership.
- [ ] Nested routes check every object in the path.
- [ ] The guard and handler use the same parsed identifier.
- [ ] IDs are strictly parsed; arrays/objects are rejected.
- [ ] Duplicate query and JSON keys are rejected.
- [ ] Encoded separators, `//`, `..`, and NUL bytes are rejected.
- [ ] Every API version and route variant shares the policy.
- [ ] Every HTTP method that mutates an object is guarded.
- [ ] Admin routes check the role at the handler, not by path prefix.
- [ ] Proxy identity/routing headers are not trusted.
- [ ] Prices, totals, roles, and state are server-controlled.
- [ ] Quotas are enforced server-side.
- [ ] Check-then-act sequences are atomic.
- [ ] Role changes prevent self-escalation and protect the last admin.
- [ ] Audit logs record allow/deny decisions without secrets.
- [ ] Negative tests exist for every policy.

---

## 17. Key takeaways

- Centralize authentication and authorization helpers.
- RBAC is necessary but not sufficient; add object-level checks.
- Use `req.userId` for identity and validate targets separately.
- Strict parsing and ambiguity rejection prevent parser differentials.
- Put ownership into the query where possible.
- Make state transitions and money server-controlled.
- Make check-then-act atomic.
- Deny by default, audit the decision, and test the denial.

Back to the [README](../README.md).
