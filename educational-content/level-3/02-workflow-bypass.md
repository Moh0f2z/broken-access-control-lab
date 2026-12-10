# Level 3, Chapter 2 — Workflow Bypass

> **Lab:** [`modules/10-business-logic`](../../modules/10-business-logic/README.md) ·
> lesson A.

## 1. Technical explanation

A workflow is an ordered set of steps. A bypass calls a later step without the
preceding ones, or calls a step that should no longer be available. The server
must enforce the order; the UI cannot.

## 2. Realistic scenario

A document-signing product has `draft → reviewed → signed`. The signing endpoint
accepts any document ID and sets `signed`. A user signs a draft directly,
bypassing review and producing a legally invalid document.

## 3. Vulnerable code

```js
router.post('/api/orders/:id/complete', (req, res) => {
  const order = findOrder(req.app.locals.db, req.params.id);
  if (!order) return res.status(404).json({ error: 'not_found' });
  order.status = 'completed'; // no prior-state check
  res.json({ order });
});
```

## 4. Detailed code explanation

- The handler checks existence only.
- There is no ownership check, so any user can complete any order.
- There is no `status === 'paid'` check, so completion skips payment.
- The state is written directly; no transition function validates it.
- A second call succeeds again, making the operation idempotent by accident but
  not auditable.

## 5. Identifying the underlying flaw

Map the happy path. Then ask which steps are enforced by the API. For each
state-changing endpoint, list the preconditions and compare them with the code.
The missing precondition is the bypass.

## 6. How to test locally

1. Use order 100 in `created`.
2. Call `POST /api/orders/100/complete` directly.
3. Confirm `200` and `status: completed`.
4. Restart, then call completion twice.
5. Try completion as Bob on Alice's order.
6. Compare with the secure app, which returns `400`/`403`.

## 7. Expected application behavior

```http
POST /lab/business-logic/api/orders/100/complete
Authorization: Bearer token-alice
```

The server should respond `400` because the order is not paid.

## 8. Actual vulnerable behavior

```http
HTTP/1.1 200 OK
{"order":{"id":100,"status":"completed","totalCents":4900}}
```

## 9. Secure implementation

```js
router.post('/api/orders/:id/complete', (req, res) => {
  const order = ownOrder(req, res);
  if (!order) return;
  if (order.status !== 'paid') {
    return badRequest(res, `Cannot complete an order in state "${order.status}".`);
  }
  order.status = 'completed';
  recordAudit(req.app.locals.db, req.userId, 'order.complete', order.id);
  res.json({ order });
});
```

## 10. Prevention strategies

- Treat workflow order as a server-side invariant.
- Model states and transitions explicitly.
- Reject out-of-order and repeated steps with a clear error.
- Check ownership before state.
- Audit every transition with actor, time, and prior state.
- Test every pair of steps for illegal jumps.

## 11. Knowledge questions

1. What is a workflow bypass?
2. Why is hiding the "Complete" button insufficient?
3. Which precondition is missing in the vulnerable handler?
4. How would you represent allowed transitions?
5. Why is an audit trail useful for this bug?

## 12. Instructor teaching notes

Ask students to draw the checkout state machine before showing code. Then ask
them to call step three directly. The lesson is that the server must be the
workflow engine. Suggested duration: 60 minutes.

Previous: [Chapter 1](01-business-logic-fundamentals.md) ·
Next: [Chapter 3 — State Machine Manipulation](03-state-machine-manipulation.md).
