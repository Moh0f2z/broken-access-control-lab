# Level 3, Chapter 3 — State Machine Manipulation

> **Lab:** [`modules/10-business-logic`](../../modules/10-business-logic/README.md) ·
> order and document state.

## 1. Technical explanation

A state machine defines states and allowed transitions. Manipulation sets a
state that the current state should not reach, reopens a terminal state, or
writes a state directly from a client field. The fix is a transition table plus
authorization at each edge.

```mermaid
stateDiagram-v2
    [*] --> created
    created --> paid: pay
    paid --> completed: complete
    created --> cancelled: cancel
    paid --> refunded: refund
    completed --> [*]
    refunded --> [*]
    note right of created: complete is not allowed here
```

## 2. Realistic scenario

A document moves `draft → pending → approved`. The approval endpoint checks the
owner but not the current state, so a draft can be approved directly. The
approval is recorded as if a review happened.

## 3. Vulnerable code

```js
router.post('/api/documents/:id/approve', (req, res) => {
  const document = findDocument(req.app.locals.db, req.params.id);
  if (!document) return res.status(404).json({ error: 'not_found' });
  document.status = 'approved'; // any state can jump here
  res.json({ document });
});
```

## 4. Detailed code explanation

- No ownership check: any user can approve any document.
- No state check: `draft`, `approved`, and `restricted` can all become
  `approved`.
- The status is a free string, not an enum.
- The action is not idempotency-aware; repeated approval succeeds.
- No audit entry records the prior state.

## 5. Identifying the underlying flaw

List every status value and every endpoint that writes it. Draw the directed
graph. Any edge not explicitly allowed is a bug. Also check whether a client can
send `status` in an update body.

## 6. How to test locally

1. Read document 7 (Alice, `draft`) and document 8 (Bob, `pending`).
2. Approve document 7 as Alice; the vulnerable app allows `draft → approved`.
3. Approve document 8 as Alice; the vulnerable app allows cross-owner approval.
4. Approve an already `approved` document and observe the result.
5. Compare with the secure app: it requires ownership and `pending`.

## 7. Expected application behavior

Only the owner may approve, and only from `pending`. Draft approval returns
`400`; Bob's document returns `403` for Alice.

## 8. Actual vulnerable behavior

```http
POST /lab/business-logic/api/documents/7/approve
Authorization: Bearer token-alice
```

```http
HTTP/1.1 200 OK
{"document":{"id":7,"ownerId":10,"status":"approved"}}
```

## 9. Secure implementation

```js
const DOC_TRANSITIONS = {
  draft: ['pending'],
  pending: ['approved', 'rejected'],
  approved: [],
  rejected: ['draft']
};

router.post('/api/documents/:id/approve', (req, res) => {
  const document = findDocument(req.app.locals.db, strictInt(req.params.id));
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

## 10. Prevention strategies

- Define the transition table in one module.
- Validate both source and target state on every write.
- Authorize the actor for the specific transition.
- Make terminal states immutable unless a privileged reopen exists.
- Audit prior state, new state, actor, and reason.

## 11. Knowledge questions

1. What is the difference between a state and a transition?
2. Why can a draft-to-approved jump be a security issue even for the owner?
3. How would you model a reopen transition?
4. Why should status be an enum?
5. What belongs in an audit record for a transition?

## 12. Instructor teaching notes

Draw the graph on the board, then erase one edge and ask what the code does. The
visual gap makes the bug obvious. Discuss business impact: an approval may
trigger payment, publication, or legal effect. Suggested duration: 75 minutes.

Previous: [Chapter 2](02-workflow-bypass.md) ·
Next: [Chapter 4 — Price Manipulation](04-price-manipulation.md).
