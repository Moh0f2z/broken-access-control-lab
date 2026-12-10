# Level 3, Chapter 8 — Unauthorized Role Assignment

> **Lab:** [`modules/10-business-logic`](../../modules/10-business-logic/README.md) ·
> lesson C.

## 1. Technical explanation

Role assignment is a privileged operation. It fails when the endpoint lacks an
admin check, accepts arbitrary role strings, permits self-modification, or lets
a user assign a role in a tenant they do not administer. The impact is vertical
privilege escalation.

## 2. Realistic scenario

A team admin can invite members. The API endpoint that sets a member's role is
available to every authenticated user. Alice sends `PUT /api/users/10/role` with
`{"role":"admin"}` and becomes an administrator.

## 3. Vulnerable code

```js
router.put('/api/users/:id/role', (req, res) => {
  const target = findUser(req.app.locals.db, req.params.id);
  if (!target) return res.status(404).json({ error: 'not_found' });

  const role = req.body ? req.body.role : undefined;
  if (!role) return res.status(400).json({ error: 'role_required' });

  target.role = role; // no admin check, no allow-list, self-change allowed
  res.json({ user: { id: target.id, username: target.username, role: target.role } });
});
```

## 4. Detailed code explanation

- Any authenticated caller reaches the handler.
- The target is chosen by the path; the caller's relationship to the target is
  not checked.
- `role` is any truthy value, including `admin`, `superadmin`, or an object.
- The caller can target themselves.
- The response confirms the new role, making verification trivial.

## 5. Identifying the underlying flaw

Find every write to a role, permission, group, or policy field. Ask:

1. Who may perform it?
2. Which roles may be assigned?
3. Can the caller change their own role?
4. Is the target in the caller's tenant?
5. Is the change audited?
6. Does the session refresh after the change?

## 6. How to test locally

1. As Alice, call the role endpoint for user 10 with `{"role":"admin"}`.
2. Read `/api/session` to confirm the new role.
3. Try assigning `superadmin`, `""`, `null`, and an object.
4. Try changing Bob's role.
5. Try as Charlie, the legitimate admin.
6. Restart the app to reset roles.

## 7. Expected application behavior

Only an administrator may assign a known role, cannot change their own role
through this endpoint, and the target must be within their tenant. The change is
audited.

## 8. Actual vulnerable behavior

```http
PUT /lab/business-logic/api/users/10/role
Authorization: Bearer token-alice
Content-Type: application/json

{"role":"admin"}
```

```http
HTTP/1.1 200 OK
{"user":{"id":10,"username":"alice","role":"admin"}}
```

## 9. Secure implementation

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

## 10. Prevention strategies

- Protect role assignment with an explicit admin policy.
- Allow-list assignable roles.
- Separate "change own profile" from "change role".
- Scope role changes to the tenant.
- Audit the actor, target, old role, and new role.
- Re-evaluate authorization from live data, not a stale session snapshot.

## 11. Knowledge questions

1. Why is role assignment a function-level authorization problem?
2. Why is self-promotion especially dangerous?
3. What is wrong with accepting any truthy role?
4. How can a stale session preserve a revoked role?
5. What should an audit entry contain?

## 12. Instructor teaching notes

Ask students what the difference is between "can edit users" and "can assign
roles". Many applications collapse them. Demonstrate self-promotion, then
discuss why the legitimate admin path should also be constrained. Suggested
duration: 75 minutes.

Previous: [Chapter 7](07-negative-unexpected-values.md) ·
Next: [Chapter 9 — Privilege Escalation Through Business Logic](09-privilege-escalation-business-logic.md).
