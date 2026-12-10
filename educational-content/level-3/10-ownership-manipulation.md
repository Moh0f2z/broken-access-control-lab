# Level 3, Chapter 10 — Account and Resource Ownership Manipulation

> **Lab:** [`modules/10-business-logic`](../../modules/10-business-logic/README.md) ·
> lesson D (document transfer).

## 1. Technical explanation

Ownership can be changed by transfer, sharing, invitation, import, or account
merge. If the transfer endpoint does not verify the current owner, any user can
give themselves someone else's resource. If it does not validate the target,
ownership can be assigned to a nonexistent, disabled, or cross-tenant user.

## 2. Realistic scenario

A document collaboration app lets an owner transfer a document when an employee
leaves. The endpoint accepts a document ID and a target user ID, but never checks
that the caller owns the document. Alice transfers Bob's confidential contract
to herself.

## 3. Vulnerable code

```js
router.post('/api/documents/:id/transfer', (req, res) => {
  const document = findDocument(req.app.locals.db, req.params.id);
  if (!document) return res.status(404).json({ error: 'not_found' });

  const toUserId = lenientInt(req.body ? req.body.toUserId : undefined);
  if (!findUser(req.app.locals.db, toUserId)) {
    return res.status(400).json({ error: 'bad_target' });
  }

  document.ownerId = toUserId; // current owner never checked
  res.json({ document });
});
```

## 4. Detailed code explanation

- The document is resolved globally.
- The target user is validated for existence.
- The caller's relationship to the document is not checked.
- A user can transfer to themselves, to an accomplice, or to a disabled account.
- No audit entry records the previous owner.

## 5. Identifying the underlying flaw

Find every write to `ownerId`, `accountId`, `tenantId`, `createdBy`, or a share
list. For each, ask who may perform it, whether the current owner must consent,
whether the target is eligible, and whether the change is reversible/audited.

## 6. How to test locally

1. As Alice, transfer document 8 (Bob's) to user 10.
2. Read document 8 and confirm the new owner.
3. Transfer document 7 (Alice's) to Bob.
4. Try a nonexistent target, a negative ID, and an object.
5. Try transferring to the same owner.
6. Restart to reset ownership.

## 7. Expected application behavior

Only the current owner (or an admin with a justified, audited path) may
transfer. The target must be an active user in the same tenant. The old owner is
recorded.

## 8. Actual vulnerable behavior

```http
POST /lab/business-logic/api/documents/8/transfer
Authorization: Bearer token-alice
Content-Type: application/json

{"toUserId":10}
```

```http
HTTP/1.1 200 OK
{"document":{"id":8,"ownerId":10,"title":"Bob contract","classification":"confidential"}}
```

## 9. Secure implementation

```js
router.post('/api/documents/:id/transfer', (req, res) => {
  const document = findDocument(req.app.locals.db, strictInt(req.params.id));
  if (!document) return res.status(404).json({ error: 'not_found' });
  if (document.ownerId !== req.userId && req.user.role !== 'admin') {
    return forbidden(res, 'Only the owner can transfer this document.');
  }

  const toUserId = strictInt(req.body ? req.body.toUserId : undefined);
  if (Number.isNaN(toUserId)) return badRequest(res, 'toUserId must be an integer');
  if (toUserId === document.ownerId) return badRequest(res, 'already_owned');
  if (!findUser(req.app.locals.db, toUserId)) return badRequest(res, 'unknown_target');

  const previousOwner = document.ownerId;
  document.ownerId = toUserId;
  recordAudit(req.app.locals.db, req.userId, 'document.transfer', document.id);
  res.json({ document, previousOwner });
});
```

## 10. Prevention strategies

- Check the current owner before any ownership write.
- Validate the target's existence, status, and tenant.
- Prevent no-op and self-transfer where policy forbids it.
- Require re-authentication for high-value transfers.
- Audit old owner, new owner, actor, and time.
- Consider a two-step acceptance for transfers.

## 11. Knowledge questions

1. Why is checking only the target user insufficient?
2. What does a transfer change, and what should remain unchanged?
3. Why might a transfer require the recipient's acceptance?
4. How can a transfer be used for data exfiltration?
5. What audit fields are essential?

## 12. Instructor teaching notes

Ask students who owns the document before and after. Then ask who *should* be
allowed to initiate the change. The gap is the vulnerability. Discuss employee
offboarding and the need for an admin break-glass path. Suggested duration: 60
minutes.

Previous: [Chapter 9](09-privilege-escalation-business-logic.md) ·
Next: [Chapter 11 — Race Conditions](11-race-conditions.md).
