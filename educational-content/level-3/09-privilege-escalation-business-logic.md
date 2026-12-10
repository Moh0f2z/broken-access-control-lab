# Level 3, Chapter 9 — Privilege Escalation Through Business Logic

> **Lab:** [`modules/10-business-logic`](../../modules/10-business-logic/README.md)
> and [`modules/11-advanced-authorization`](../../modules/11-advanced-authorization/README.md).

## 1. Technical explanation

Privilege escalation through business logic does not require a broken role
middleware. A legitimate feature can grant more authority than intended: an
approval workflow, a team invitation, an ownership transfer, an export, or an
admin impersonation header. The attacker composes normal features to acquire a
capability that the role model says they should not have.

## 2. Realistic scenario

A document owner can invite an editor. The invite endpoint accepts any role,
including `admin`. Alice invites herself as an admin to her own document, then
uses the document's "manage workspace" action, which trusts the document role
rather than the workspace role.

## 3. Vulnerable code

```js
router.post('/api/documents/:id/share', (req, res) => {
  const document = findDocument(req.app.locals.db, req.params.id);
  if (!document) return res.status(404).json({ error: 'not_found' });
  if (document.ownerId !== req.userId) return res.status(403).end();

  // BUG: any role is accepted, including admin.
  const role = req.body.role;
  document.shares = document.shares || {};
  document.shares[req.body.userId] = role;
  res.json({ shares: document.shares });
});

router.post('/api/documents/:id/manage', (req, res) => {
  const document = findDocument(req.app.locals.db, req.params.id);
  const role = document.shares && document.shares[req.userId];
  if (role === 'admin') {
    return res.json({ admin: true, settings: req.app.locals.db.adminSettings });
  }
  res.status(403).end();
});
```

## 4. Detailed code explanation

- The owner check on sharing is correct, but the role is not constrained.
- The share map is keyed by user ID from the body; the caller can add anyone.
- The manage action treats a document-level `admin` as a global admin.
- The privilege boundary is crossed by combining two legitimate features.
- No tenant check restricts the shared user or the settings.

## 5. Identifying the underlying flaw

Map every feature that grants, transfers, or delegates authority. Ask what
capability the grant actually confers. Look for places where a scoped role is
treated as global, or a feature-specific role is reused by another feature.
Compare the role vocabulary of each subsystem.

## 6. How to test locally

1. As Alice, share document 7 with user 10 as `admin`.
2. Call the manage action.
3. Try sharing with a role from another subsystem (`owner`, `superadmin`).
4. Try inviting Bob, then using Bob's account.
5. Try the same through the role endpoint in module 10.
6. Restart to reset shares and roles.

## 7. Expected application behavior

Only known document roles are allowed, a document role never grants global
admin, and the manage action checks the workspace role from the session.

## 8. Actual vulnerable behavior

```http
POST /lab/business-logic/api/documents/7/share
Authorization: Bearer token-alice
Content-Type: application/json

{"userId":10,"role":"admin"}
```

```http
HTTP/1.1 200 OK
{"shares":{"10":"admin"}}
```

The subsequent manage call returns admin settings.

## 9. Secure implementation

```js
const DOC_ROLES = new Set(['viewer', 'editor']);

router.post('/api/documents/:id/share', (req, res) => {
  const document = findDocument(req.app.locals.db, strictInt(req.params.id));
  if (!document) return res.status(404).end();
  if (document.ownerId !== req.userId && req.user.role !== 'admin') {
    return forbidden(res, 'Only the owner may share this document.');
  }

  const targetId = strictInt(req.body.userId);
  const role = req.body.role;
  if (Number.isNaN(targetId) || !DOC_ROLES.has(role)) {
    return badRequest(res, 'invalid_share');
  }
  if (!findUser(req.app.locals.db, targetId)) return badRequest(res, 'unknown_user');

  document.shares = document.shares || {};
  document.shares[targetId] = role;
  res.json({ shares: document.shares });
});

router.post('/api/documents/:id/manage', requireAdmin, (req, res) => {
  res.json({ admin: true, settings: req.app.locals.db.adminSettings });
});
```

## 10. Prevention strategies

- Define a role vocabulary per subsystem and never reuse it across boundaries.
- Treat document roles as scoped to the document.
- Check global admin from the session, not from a resource share.
- Allow-list share roles and validate the target.
- Review features that delegate authority as privilege-granting operations.
- Test combinations, not only single endpoints.

## 11. Knowledge questions

1. What is the difference between a scoped role and a global role?
2. Why is a document owner allowed to share but not to grant global admin?
3. How can two correct-looking features combine into escalation?
4. What should the share endpoint validate?
5. Why is "admin" a dangerous default role name?

## 12. Instructor teaching notes

Draw the two subsystems and their role vocabularies. Ask what happens when a
document role is read by a global feature. The lesson is boundary design:
privilege granted in one context must not leak into another. Suggested duration:
75 minutes.

Previous: [Chapter 8](08-unauthorized-role-assignment.md) ·
Next: [Chapter 10 — Ownership Manipulation](10-ownership-manipulation.md).
