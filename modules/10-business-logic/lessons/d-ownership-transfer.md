# Lesson D — Account and Resource Ownership

**Module:** 10 · **Difficulty:** Intermediate · **Endpoint:** `POST /lab/business-logic/api/documents/8/transfer`

---

## 1. Concept from zero

Ownership transfer changes who can access a resource. It is high impact:

- the old owner may lose access,
- the new owner gains access,
- the resource may move across tenants,
- the transfer may be used to exfiltrate data.

The minimum checks are:

1. the caller owns the resource (or is an authorized admin),
2. the target user exists and is active,
3. the target is allowed to receive it (tenant, plan, policy),
4. the transfer is audited.

The lab omits the first check. Alice can transfer Bob's confidential document to herself.

---

## 2. Why developers make this mistake

- The transfer endpoint was built for an admin tool.
- The UI only shows the button to the owner.
- The handler focuses on the target validation and forgets the source check.
- The ownership field is updated directly from the request.

---

## 3. Normal request and expected behavior

```http
POST /lab/business-logic/api/documents/8/transfer HTTP/1.1
Authorization: Bearer token-alice
Content-Type: application/json

{"toUserId":10}
```

Document 8 belongs to Bob (9). Expected: `403`.

The owner (Bob) may transfer document 8 to another user, subject to policy.

---

## 4. Vulnerable implementation

`modules/10-business-logic/vulnerable.js`

```js
router.post('/api/documents/:id/transfer', (req, res) => {
  const document = findDocument(req.app.locals.db, req.params.id);
  if (!document) return res.status(404).json({ error: 'not_found' });
  const toUserId = lenientInt(req.body ? req.body.toUserId : undefined);
  if (!findUser(req.app.locals.db, toUserId)) {
    return res.status(400).json({ error: 'bad_target' });
  }
  // BUG: the current owner is never checked.
  document.ownerId = toUserId;
  recordAudit(req.app.locals.db, req.userId, 'document.transfer', document.id);
  res.json({ document });
});
```

### Line by line

| Line | What it does | Problem |
|---|---|---|
| `findDocument(id)` | Loads the document | Any document |
| `toUserId` | Reads the target | Fine |
| `findUser(toUserId)` | Validates the target exists | Fine |
| *missing* | — | **No owner check** |
| `document.ownerId = toUserId` | Transfers | **The leak** |
| `recordAudit` | Logs the actor | The actor is the attacker |

The handler validates the destination but not the source.

---

## 5. Local demonstration

```bash
curl -s -X POST http://localhost:3000/lab/business-logic/api/documents/8/transfer \
  -H "Authorization: Bearer token-alice" \
  -H "Content-Type: application/json" \
  -d '{"toUserId":10}'
```

```http
HTTP/1.1 200 OK

{"document":{"id":8,"ownerId":10,"title":"Bob contract",
"status":"pending","classification":"confidential"}}
```

Bob's confidential contract now belongs to Alice.

Secure app:

```http
HTTP/1.1 403 Forbidden

{"error":"forbidden","message":"Only the owner can transfer this document."}
```

---

## 6. Root cause

The endpoint authorizes the **target** (does the user exist?) but not the **action** (may the caller transfer this document?). Ownership is the missing input.

This is a BOLA variant where the write changes the owner field, turning a read leak into persistent control.

---

## 7. Secure implementation

`modules/10-business-logic/secure.js`

```js
router.post('/api/documents/:id/transfer', (req, res) => {
  const document = findDocument(req.app.locals.db, req.params.id);
  if (!document) return res.status(404).json({ error: 'not_found' });
  if (document.ownerId !== req.userId && req.user.role !== 'admin') {
    return forbidden(res, 'Only the owner can transfer this document.');
  }
  const toUserId = strictInt(req.body ? req.body.toUserId : undefined);
  if (Number.isNaN(toUserId)) return badRequest(res, 'toUserId must be an integer.');
  if (toUserId === document.ownerId) {
    return badRequest(res, 'Document already belongs to that user.');
  }
  if (!findUser(req.app.locals.db, toUserId)) {
    return badRequest(res, 'Target user does not exist.');
  }

  document.ownerId = toUserId;
  recordAudit(req.app.locals.db, req.userId, 'document.transfer', document.id);
  res.json({ document });
});
```

### Why it works

- The current owner is checked before the transfer.
- The target is parsed strictly and must exist.
- Self-transfer is rejected.
- The change is audited.

### Multi-tenant additions

```js
if (document.tenantId !== req.user.tenantId) return forbidden(res);
const target = findUser(db, toUserId);
if (target.tenantId !== document.tenantId) {
  return forbidden(res, 'Cross-tenant transfer is not allowed.');
}
```

Also consider:

- requiring re-authentication for confidential documents,
- notifying the previous owner,
- a cooling-off period for highly sensitive resources,
- an explicit "share" model instead of changing ownership.

---

## 8. Prevention checklist

- [ ] Check the current owner before any ownership change.
- [ ] Validate the target exists and is active.
- [ ] Enforce tenant boundaries.
- [ ] Reject self-transfer and no-op transfers.
- [ ] Audit the before/after owner.
- [ ] Notify the previous owner for sensitive resources.
- [ ] Test owner, non-owner, admin, cross-tenant, and missing target.
- [ ] Prefer explicit sharing over silent ownership changes.

---

## 9. Student exercise

**Scenario:** Alice transfers Bob's document 8 to herself.

**Objective:** require ownership, validate the target, and keep the legitimate owner's transfer working.

**Hints:**

1. Compare `document.ownerId` with `req.userId`.
2. Allow admins explicitly if policy permits.
3. Parse `toUserId` strictly.
4. Reject self-transfer.
5. Add tests for Alice, Bob, and Charlie.

**Expected result:**

```text
Alice transfers doc 8 -> 403
Bob transfers doc 8 to Alice -> 200 owner 10
Alice transfers doc 7 to Bob -> 200 owner 9
Charlie transfers doc 8 -> 200 (if admin)
```

**Root cause:** target validation without source authorization.

**Remediation:** owner check, target validation, audit, tenant rules.

**Solution:** [`exercises/solutions/intermediate.md`](../../../exercises/solutions/intermediate.md)

---

Previous: [C. Role logic](c-role-logic.md) · Next: [E. Race condition](e-race-condition.md).
