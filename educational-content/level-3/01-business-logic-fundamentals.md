# Level 3, Chapter 1 — Business Logic Vulnerabilities: Fundamentals

> **Lab:** [`modules/10-business-logic`](../../modules/10-business-logic/README.md)
>
> **Prerequisite:** Level 2 complete. Business logic flaws assume you can read
> routes, state, and data flow.

## 1. Technical explanation

A business logic vulnerability is a violation of an application's intended
rules, expressed through legitimate-looking requests. The code may be free of
injection, memory, and authentication bugs; it still allows an order to be
completed without payment, a wallet to go negative, or a user to approve their
own document.

Business rules are **invariants**: statements that must remain true.

- an order cannot be completed before it is paid;
- a wallet balance cannot go below zero;
- only an administrator may change a role;
- a document can only move from `pending` to `approved`;
- an export quota is enforced on the server;
- a user cannot transfer a document they do not own.

The vulnerability is any sequence of requests that makes an invariant false.

## 2. Realistic scenario

A small store has a checkout, a payment step, and a fulfilment step. The UI
guides the customer through them in order. The API exposes each step separately.
The completion endpoint checks that the order exists and belongs to the caller,
but not that it was paid. A customer calls completion directly. The warehouse
receives a valid order and ships goods that were never paid for.

## 3. Vulnerable code

```js
router.post('/api/orders/:id/pay', (req, res) => {
  const order = findOrder(req.app.locals.db, req.params.id);
  if (!order) return res.status(404).json({ error: 'not_found' });
  order.status = 'paid'; // no ownership, no state check
  res.json({ order });
});

router.post('/api/orders/:id/complete', (req, res) => {
  const order = findOrder(req.app.locals.db, req.params.id);
  if (!order) return res.status(404).json({ error: 'not_found' });
  order.status = 'completed'; // allowed from created
  res.json({ order });
});
```

## 4. Detailed code explanation

- `findOrder` resolves by global ID. Neither handler checks `ownerId`.
- `pay` does not verify that the order is in `created`; it can pay a completed
  or cancelled order.
- `complete` does not verify that the order is `paid`; it jumps from `created`
  to `completed`.
- The status field is a free string; there is no transition table.
- The response returns the mutated order, making the bypass easy to observe.

## 5. Identifying the underlying flaw

Look for state-changing endpoints and ask:

1. What must be true before this action?
2. Who is allowed to perform it?
3. Can the client call the steps out of order?
4. Can the client repeat a step?
5. Is the rule enforced in the API or only in the UI?
6. Is the state computed from trusted data or from client input?

If the answer to any is "the UI handles it", you have a candidate.

## 6. How to test locally

1. Log in as Alice. Create or use order 100 (`created`).
2. Call `POST /lab/business-logic/api/orders/100/complete` directly.
3. Read order 100 and confirm it is `completed` without a payment.
4. Restart the app to reset the store.
5. Try paying order 102 (already `paid`) and completing it twice.
6. Try the same order as Bob to test ownership.

## 7. Expected application behavior

Completion should require `status === 'paid'`, ownership, and an allowed
transition. A direct completion should return `400` or `409`, and Bob should
receive `403`.

## 8. Actual vulnerable behavior

```http
POST /lab/business-logic/api/orders/100/complete HTTP/1.1
Authorization: Bearer token-alice
```

```http
HTTP/1.1 200 OK
{"order":{"id":100,"ownerId":10,"status":"completed","totalCents":4900}}
```

## 9. Secure implementation

```js
function ownOrder(req, res) {
  const order = findOrder(req.app.locals.db, strictInt(req.params.id));
  if (!order) { res.status(404).json({ error: 'not_found' }); return null; }
  if (order.ownerId !== req.userId && req.user.role !== 'admin') {
    forbidden(res, 'You do not own this order.'); return null;
  }
  return order;
}

router.post('/api/orders/:id/pay', (req, res) => {
  const order = ownOrder(req, res);
  if (!order) return;
  if (order.status !== 'created') return badRequest(res, `Cannot pay in state ${order.status}`);
  order.status = 'paid';
  res.json({ order });
});

router.post('/api/orders/:id/complete', (req, res) => {
  const order = ownOrder(req, res);
  if (!order) return;
  if (order.status !== 'paid') return badRequest(res, `Cannot complete in state ${order.status}`);
  order.status = 'completed';
  res.json({ order });
});
```

## 10. Prevention strategies

- Write invariants down before implementing endpoints.
- Use an explicit state machine with allowed transitions.
- Check ownership and state in every state-changing handler.
- Compute prices, totals, and permissions from server-side data.
- Make critical operations atomic or transactional.
- Test out-of-order, repeated, and concurrent requests.

## 11. Knowledge questions

1. What is an invariant? Give three from this chapter.
2. Why is a UI-only rule not a security control?
3. What is the difference between authorization and a state check?
4. Why should the same state be checked on read and write?
5. What does an explicit transition table buy you?

## 12. Instructor teaching notes

Open with the shipping story, not the code. Ask students to list every fact that
must be true before fulfilment. Then show the handler and ask which facts are
missing. Emphasize that this class of bug is found by asking "what if I skip a
step?", not by injecting characters. Suggested duration: 90 minutes.

Next: [Chapter 2 — Workflow Bypass](02-workflow-bypass.md).
