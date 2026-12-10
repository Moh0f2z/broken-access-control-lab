# Level 3, Chapter 15 — Multi-Step Transaction Bypass

> **Lab:** [`modules/10-business-logic`](../../modules/10-business-logic/README.md) ·
> order payment and completion.

## 1. Technical explanation

A multi-step transaction is a sequence of requests that must happen in order,
often across systems: reserve → pay → confirm → fulfil. A bypass skips a step,
repeats a step, substitutes a different object between steps, or completes an
earlier step after a later one. The server must bind every step to the same
transaction and enforce the sequence.

## 2. Realistic scenario

Checkout has `create order → pay → complete`. The complete endpoint accepts any
order ID and sets `completed`. Alice creates an order, never pays, and completes
it. The fulfilment job ships the goods.

## 3. Vulnerable code

```js
router.post('/api/orders/:id/pay', (req, res) => {
  const order = findOrder(req.app.locals.db, req.params.id);
  if (!order) return res.status(404).end();
  order.status = 'paid';
  res.json({ order });
});

router.post('/api/orders/:id/complete', (req, res) => {
  const order = findOrder(req.app.locals.db, req.params.id);
  if (!order) return res.status(404).end();
  order.status = 'completed';
  res.json({ order });
});
```

## 4. Detailed code explanation

- Both steps resolve the order globally, with no ownership check.
- Neither step checks the prior state.
- The same order ID can be used across steps, but there is no transaction token
  binding the steps to a checkout session.
- No idempotency or replay protection exists.
- The fulfillment step trusts the status written by any caller.

## 5. Identifying the underlying flaw

Draw the transaction as a state machine and list every step. For each, ask:
which transaction does this request belong to? Which prior step is required?
Can I substitute another object? Can I replay? Is the total/amount bound to the
order?

## 6. How to test locally

1. Create an order in `created`.
2. Call complete directly; observe success.
3. Pay the order, then complete twice.
4. Pay an already completed order.
5. Use Bob's order ID as Alice.
6. Restart to reset orders.

## 7. Expected application behavior

Completion requires `paid`, the caller owns the order, and the step belongs to
the same checkout. A second completion is idempotent or rejected.

## 8. Actual vulnerable behavior

```http
POST /lab/business-logic/api/orders/100/complete
Authorization: Bearer token-alice
```

```http
HTTP/1.1 200 OK
{"order":{"id":100,"status":"completed","totalCents":4900}}
```

## 9. Secure implementation

```js
function ownOrder(req, res) {
  const order = findOrder(req.app.locals.db, strictInt(req.params.id));
  if (!order) { res.status(404).end(); return null; }
  if (order.ownerId !== req.userId && req.user.role !== 'admin') {
    forbidden(res, 'Not your order.'); return null;
  }
  return order;
}

router.post('/api/orders/:id/pay', (req, res) => {
  const order = ownOrder(req, res);
  if (!order) return;
  if (order.status !== 'created') return badRequest(res, 'invalid_state');
  order.status = 'paid';
  res.json({ order });
});

router.post('/api/orders/:id/complete', (req, res) => {
  const order = ownOrder(req, res);
  if (!order) return;
  if (order.status !== 'paid') return badRequest(res, 'invalid_state');
  order.status = 'completed';
  recordAudit(req.app.locals.db, req.userId, 'order.complete', order.id);
  res.json({ order });
});
```

For a real checkout, bind a server-side checkout session to the order and
verify the payment provider's transaction ID, not just a local status string.

## 10. Prevention strategies

- Model the transaction as an explicit state machine.
- Bind each step to a server-side transaction/checkout session.
- Verify external payment results, not client claims.
- Check ownership and state on every step.
- Make completion idempotent.
- Test skipped, repeated, substituted, and out-of-order steps.

## 11. Knowledge questions

1. What is a multi-step transaction bypass?
2. Why is checking only the object ID insufficient?
3. How can a checkout session bind the steps?
4. Why should payment be verified with the provider?
5. What does idempotent completion mean?

## 12. Instructor teaching notes

Walk the happy path, then erase the pay step. Ask students which server-side
fact proves payment. "The status is paid" is not enough if the client can set
it. Discuss provider callbacks and reconciliation. Suggested duration: 75
minutes.

Previous: [Chapter 14](14-quota-rate-limit-logic.md) ·
Next: [Chapter 16 — Cross-Feature Authorization](16-cross-feature-authorization.md).
