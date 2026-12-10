# Lesson C — Role and Permission Logic

**Module:** 10 · **Difficulty:** Intermediate · **Endpoint:** `PUT /lab/business-logic/api/users/10/role`

---

## 1. Concept from zero

Roles determine what functions a user may invoke. Common failures:

- a regular user can assign roles,
- a user can change their own role,
- an admin can demote the last admin,
- the role is copied from the request without an allow-list,
- a role change does not invalidate existing sessions.

This lesson shows the simplest and most damaging case: Alice sets her own role to `admin`.

---

## 2. Why developers make this mistake

- The endpoint was built for an admin UI and the frontend hides it.
- The route has `requireAuth` but not `requireAdmin`.
- The role value is assigned directly from `req.body.role`.
- There is no test for a non-admin caller.

---

## 3. Normal request and expected behavior

```http
PUT /lab/business-logic/api/users/10/role HTTP/1.1
Authorization: Bearer token-alice
Content-Type: application/json

{"role":"admin"}
```

Expected: `403`. A regular user may not assign roles, and may not escalate themselves.

An administrator may change **another** user's role, subject to policy.

---

## 4. Vulnerable implementation

`modules/10-business-logic/vulnerable.js`

```js
router.put('/api/users/:id/role', (req, res) => {
  const target = findUser(req.app.locals.db, req.params.id);
  if (!target) return res.status(404).json({ error: 'not_found' });
  const role = req.body ? req.body.role : undefined;
  if (!role) return res.status(400).json({ error: 'role_required' });
  // BUG: no admin check, no allow-list, self-modification allowed.
  target.role = role;
  recordAudit(req.app.locals.db, req.userId, 'user.role', target.id);
  res.json({ user: { id: target.id, username: target.username, role: target.role } });
});
```

### Line by line

| Line | What it does | Problem |
|---|---|---|
| `findUser(req.params.id)` | Loads the target | Any user |
| `req.body.role` | Reads the new role | **Client-controlled** |
| `target.role = role` | Assigns it | **No authorization, no allow-list** |
| `recordAudit` | Logs the change | Useful, but after the fact |

`requireAuth` is applied to the router, so the caller is authenticated. That is not enough.

---

## 5. Local demonstration

```bash
curl -s -X PUT http://localhost:3000/lab/business-logic/api/users/10/role \
  -H "Authorization: Bearer token-alice" \
  -H "Content-Type: application/json" \
  -d '{"role":"admin"}'
```

```http
HTTP/1.1 200 OK

{"user":{"id":10,"username":"alice","role":"admin"}}
```

Alice is now an administrator. Any admin-only route that reads `req.user.role` will accept her.

Secure app:

```http
HTTP/1.1 403 Forbidden

{"error":"forbidden","message":"Administrator role required."}
```

---

## 6. Root cause

The endpoint implements **data assignment** without **policy**:

- no function-level check (`requireAdmin`),
- no object-level check (self-escalation),
- no allow-list of valid roles,
- no protection for the last administrator.

The role is a security-critical field treated like any other profile field.

---

## 7. Secure implementation

`modules/10-business-logic/secure.js`

```js
const VALID_ROLES = new Set(['user', 'admin']);

router.put('/api/users/:id/role', requireAdmin, (req, res) => {
  const targetId = strictInt(req.params.id);
  if (Number.isNaN(targetId)) return badRequest(res, 'Invalid user id.');
  if (targetId === req.userId) {
    return forbidden(res, 'Administrators cannot change their own role through this endpoint.');
  }
  const role = req.body ? req.body.role : undefined;
  if (!VALID_ROLES.has(role)) return badRequest(res, 'Unsupported role.');

  const target = findUser(req.app.locals.db, targetId);
  if (!target) return res.status(404).json({ error: 'not_found' });
  target.role = role;
  recordAudit(req.app.locals.db, req.userId, 'user.role', target.id);
  res.json({ user: { id: target.id, username: target.username, role: target.role } });
});
```

### Why it works

- `requireAdmin` enforces the function-level permission.
- Self-modification is rejected.
- The role is validated against an allow-list.
- The target must exist.
- The change is audited.

### Additional production rules

- Prevent demoting the last administrator.
- Separate "assign role" from "create user".
- Invalidate sessions after a role change (the old token may carry stale claims).
- Use a permission model rather than a single `role` string for complex systems.
- Require re-authentication for sensitive role changes.
- Alert on role changes.

---

## 8. Prevention checklist

- [ ] Require admin for role assignment.
- [ ] Reject self-escalation.
- [ ] Validate roles against an allow-list.
- [ ] Protect the last admin.
- [ ] Audit and alert.
- [ ] Invalidate sessions after a change.
- [ ] Test non-admin, self, other, invalid role, and last-admin cases.
- [ ] Do not expose role fields in mass-assignment endpoints.

---

## 9. Student exercise

**Scenario:** Alice sets her own role to `admin`.

**Objective:** require an administrator, reject self-change, and reject unknown roles.

**Hints:**

1. Add `requireAdmin`.
2. Compare `targetId` with `req.userId`.
3. Use a `Set` of allowed roles.
4. Add tests for Alice, Charlie, self-change, and `"superadmin"`.

**Expected result:**

```text
Alice -> self admin         -> 403
Alice -> Bob admin          -> 403
Charlie -> Bob admin        -> 200
Charlie -> self user        -> 403
Charlie -> Bob "superadmin" -> 400
```

**Root cause:** no function-level check, no self-change protection, no allow-list.

**Remediation:** admin guard, self-change rejection, allow-listed roles, audit.

**Solution:** [`exercises/solutions/intermediate.md`](../../../exercises/solutions/intermediate.md)

---

Previous: [B. Price manipulation](b-price-manipulation.md) · Next: [D. Ownership transfer](d-ownership-transfer.md).
