# Level 2, Chapter 21 — Mass Assignment and Unauthorized Property Modification

> **Lab:** [`modules/10-business-logic`](../../modules/10-business-logic/README.md) ·
> role and document endpoints; the same binding pattern appears in any handler
> that copies a request body into a model.

## 1. Introduction

Mass assignment (over-posting) occurs when the server copies client-supplied
fields into an object without an allow-list. A user who may edit their display
name can also set `role`, `ownerId`, `status`, `balanceCents`, or `isAdmin` if
those fields exist on the model and the handler spreads the body.

## 2. Technical Background

Object-relational mappers and helper functions often accept a plain object of
attributes. `Object.assign(user, req.body)` and `{ ...user, ...req.body }` copy
every key, including keys the UI never sent. Framework-specific "fillable"
lists exist to prevent this; they must be configured, not assumed.

## 3. Why Does It Happen?

- The handler spreads `req.body` into the record.
- The model exposes privileged fields.
- Validation checks types but not which fields are writable.
- The UI hides the field, so the developer assumes it cannot be sent.

## 4. Vulnerable Code

```js
router.put('/api/users/:id/role', (req, res) => {
  const target = findUser(req.app.locals.db, req.params.id);
  if (!target) return res.status(404).json({ error: 'not_found' });

  const role = req.body ? req.body.role : undefined;
  if (!role) return res.status(400).json({ error: 'role_required' });

  // No admin check, no allow-list, self-modification allowed.
  target.role = role;
  res.json({ user: { id: target.id, username: target.username, role: target.role } });
});
```

This endpoint is a role-assignment flaw, but the shape is mass assignment:
the body controls a security-sensitive property. A model-level example:

```js
// Vulnerable: every body key is writable
Object.assign(user, req.body);
```

## 5. Line-by-Line Explanation

- The handler fetches the target by path ID.
- It reads `role` directly from the body.
- There is no check that the caller is an administrator.
- There is no allow-list of roles; `superadmin` or an object would be accepted.
- The target can be the caller, enabling self-promotion.

## 6. Normal Application Behavior

An administrator changes a user's role:

```http
PUT /lab/business-logic/api/users/9/role HTTP/1.1
Authorization: Bearer token-charlie
Content-Type: application/json

{"role":"user"}
```

`200 OK` with the updated role.

## 7. Vulnerable Behavior

```http
PUT /lab/business-logic/api/users/10/role HTTP/1.1
Authorization: Bearer token-alice
Content-Type: application/json

{"role":"admin"}
```

```http
HTTP/1.1 200 OK
{"user":{"id":10,"username":"alice","role":"admin"}}
```

Alice promotes herself.

## 8. Practical Testing Methodology

1. Capture a legitimate profile update.
2. Add fields one at a time: `role`, `isAdmin`, `ownerId`, `tenantId`, `status`,
   `balanceCents`, `verified`, `approved`.
3. Try nested objects and arrays.
4. Check the response and a subsequent read to confirm persistence.
5. Try the same fields on create and update.
6. Restore state after testing.

## 9. Request and Response Analysis

```http
PUT /lab/business-logic/api/users/10/role HTTP/1.1
Host: localhost:3000
Authorization: Bearer token-alice
Content-Type: application/json

{"role":"admin"}
```

```http
HTTP/1.1 200 OK
Content-Type: application/json

{"user":{"id":10,"username":"alice","role":"admin"}}
```

## 10. Root Cause

Security-sensitive properties are writable through a generic body-binding path
with no field allow-list, role check, or ownership check.

## 11. Secure Implementation

```js
const VALID_ROLES = new Set(['user', 'admin']);

router.put('/api/users/:id/role', requireAdmin, (req, res) => {
  const targetId = strictInt(req.params.id);
  if (Number.isNaN(targetId)) return badRequest(res, 'invalid_user_id');
  if (targetId === req.userId) {
    return forbidden(res, 'Administrators cannot change their own role here.');
  }

  const role = req.body ? req.body.role : undefined;
  if (!VALID_ROLES.has(role)) return badRequest(res, 'unsupported_role');

  const target = findUser(req.app.locals.db, targetId);
  if (!target) return res.status(404).json({ error: 'not_found' });
  target.role = role;
  recordAudit(req.app.locals.db, req.userId, 'user.role', target.id);
  res.json({ user: { id: target.id, username: target.username, role: target.role } });
});
```

For general profile updates, destructure only allowed fields:

```js
const { displayName, timezone } = req.body;
if (typeof displayName === 'string') user.displayName = displayName;
if (typeof timezone === 'string') user.timezone = timezone;
```

## 12. Prevention

- Allow-list writable fields per role and per endpoint.
- Never spread `req.body` into a model.
- Keep privileged fields out of mass-assignment paths.
- Validate values and authorization for every sensitive property.
- Log changes to roles, ownership, balances, and statuses.
- Test create and update with extra fields.

## 13. Common Misconceptions

- **"The UI does not send that field."** The client can send anything.
- **"The ORM protects us."** Only if configured with fillable/guarded fields.
- **"Role assignment is a separate bug."** It is often the impact of mass
  assignment.

## 14. Knowledge Check

1. What is mass assignment?
2. Why is `Object.assign(user, req.body)` dangerous?
3. Which fields are security-sensitive in this lab?
4. How does an allow-list differ from type validation?
5. Why is a self-role change especially dangerous?

## 15. Practical Exercise

As Alice, send `{"role":"admin"}` to the role endpoint. Confirm the change with
`GET /api/session`. Then restart the app and implement `requireAdmin`, a role
allow-list, and a self-change denial. Verify Alice receives `403` and Charlie can
still assign a valid role.

## 16. Instructor Notes

Start with a harmless profile update, then add one extra field. Students are
often surprised that the server accepts fields the UI never rendered. Distinguish
mass assignment from role-based access control: the former is about *which
fields*, the latter about *who*. Suggested duration: 75 minutes.

Previous: [Chapter 20](20-cross-tenant-authorization.md) ·
Next: [Level 3, Chapter 1 — Business Logic Fundamentals](../level-3/01-business-logic-fundamentals.md).
