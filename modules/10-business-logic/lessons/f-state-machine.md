# Lesson F — State Machine Errors

**Module:** 10 · **Difficulty:** Intermediate · **Endpoint:** `POST /lab/business-logic/api/documents/7/approve`

---

## 1. Concept from zero

A document workflow:

```text
draft -> pending -> approved
                 -> rejected
```

The approval action should only be valid from `pending`. The vulnerable handler sets `approved` from any state, so a draft can be approved without review.

State machine errors include:

- invalid transitions,
- accessing a resource before approval,
- reusing an expired or completed state,
- replaying a transition,
- moving backwards without authorization.

---

## 2. Why developers make this mistake

- The endpoint was written as "set status to approved".
- The UI only shows the button in the pending list.
- The state is stored as a free string with no transition table.
- There is no test for invalid transitions.

---

## 3. Normal request and expected behavior

Document 7 is Alice's `draft`; document 8 is Bob's `pending`; document 9 is Charlie's `approved`.

```http
POST /lab/business-logic/api/documents/7/approve HTTP/1.1
Authorization: Bearer token-alice
```

Expected: `400` (draft cannot be approved directly).

A `pending` document owned by the caller may be approved.

---

## 4. Vulnerable implementation

`modules/10-business-logic/vulnerable.js`

```js
router.post('/api/documents/:id/approve', (req, res) => {
  const document = findDocument(req.app.locals.db, req.params.id);
  if (!document) return res.status(404).json({ error: 'not_found' });
  // BUG: any state can jump to approved.
  document.status = 'approved';
  recordAudit(req.app.locals.db, req.userId, 'document.approve', document.id);
  res.json({ document });
});
```

### Line by line

| Line | What it does | Problem |
|---|---|---|
| `findDocument(id)` | Loads the document | Any document, any owner |
| *missing* | — | No ownership check |
| `document.status = 'approved'` | Sets the state | **Skips `pending`** |
| `recordAudit` | Logs | After the fact |

There is no check of the current state and no check of the caller.

---

## 5. Local demonstration

```bash
curl -s -X POST http://localhost:3000/lab/business-logic/api/documents/7/approve \
  -H "Authorization: Bearer token-alice"
```

```http
HTTP/1.1 200 OK

{"document":{"id":7,"ownerId":10,"title":"Alice draft",
"status":"approved","classification":"internal"}}
```

A draft is approved without review. Alice can also approve Bob's document 8 by changing the id.

Secure app:

```http
HTTP/1.1 400 Bad Request

{"error":"bad_request","message":"Cannot approve a document in state \"draft\"."}
```

---

## 6. Root cause

The status is treated as a mutable field rather than a state machine. The rule "only pending documents may be approved" is not enforced.

A second bug is the missing ownership check: the state machine alone does not stop Alice from approving Bob's pending document.

---

## 7. Secure implementation

`modules/10-business-logic/secure.js`

```js
router.post('/api/documents/:id/approve', (req, res) => {
  const document = findDocument(req.app.locals.db, req.params.id);
  if (!document) return res.status(404).json({ error: 'not_found' });
  if (document.ownerId !== req.userId && req.user.role !== 'admin') {
    return forbidden(res, 'You do not own this document.');
  }
  if (document.status !== 'pending') {
    return badRequest(res, `Cannot approve a document in state "${document.status}".`);
  }
  document.status = 'approved';
  recordAudit(req.app.locals.db, req.userId, 'document.approve', document.id);
  res.json({ document });
});
```

### Why it works

- Ownership is checked first.
- The current state must be `pending`.
- The transition is explicit.
- The action is audited.

### A transition table

```js
const TRANSITIONS = {
  draft: ['submit'],
  pending: ['approve', 'reject'],
  approved: [],
  rejected: ['revise']
};

function canTransition(current, action) {
  return (TRANSITIONS[current] || []).includes(action);
}
```

Use the table for every action. Unknown states and unknown actions are denied.

### Related checks

- Who may submit? (owner)
- Who may approve? (reviewer/admin, not the author, in a real workflow)
- Can an approved document be edited? (usually no, or a new revision)
- Can a rejected document be resubmitted? (new state, audit trail)
- Are transitions idempotent? (repeating approve should not create a new event)

---

## 8. Prevention checklist

- [ ] Define states and allowed transitions.
- [ ] Validate the current state before the action.
- [ ] Check ownership and role.
- [ ] Make transitions idempotent or reject repeats.
- [ ] Audit every transition with actor and timestamp.
- [ ] Test every invalid edge.
- [ ] Prevent access to unapproved content.
- [ ] Model revisions rather than mutating approved documents.

---

## 9. Student exercise

**Scenario:** Alice approves her draft document 7 and Bob's pending document 8.

**Objective:** allow approval only from `pending` and only by the owner (or an authorized reviewer).

**Hints:**

1. Add the ownership check.
2. Require `status === 'pending'`.
3. Add a transition table.
4. Test draft, pending, approved, rejected, and foreign documents.

**Expected result:**

```text
Alice approves doc 7 (draft)   -> 400
Alice approves doc 8 (Bob's)   -> 403
Bob approves doc 8 (pending)   -> 200
Bob approves doc 8 again       -> 400
```

**Root cause:** status assignment without a state machine or ownership check.

**Remediation:** explicit transitions, ownership, audit.

**Solution:** [`exercises/solutions/intermediate.md`](../../../exercises/solutions/intermediate.md)

---

Previous: [E. Race condition](e-race-condition.md) · Next: [G. Quota bypass](g-quota-bypass.md).
