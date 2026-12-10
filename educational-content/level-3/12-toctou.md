# Level 3, Chapter 12 — TOCTOU Vulnerabilities

> **Lab:** [`modules/10-business-logic`](../../modules/10-business-logic/README.md) ·
> wallet and order state checks.

## 1. Technical explanation

TOCTOU means **time-of-check to time-of-use**. The application verifies a fact,
then later acts on it, and the fact changes in between. A race condition is one
cause; a user action, another request, an expiring token, or a scheduled job can
also change state. The check and the use must be bound to the same version or
performed atomically.

## 2. Realistic scenario

An order can be refunded only while `status === 'paid'`. The handler checks the
status, calls a payment provider (an `await`), and then sets `refunded`. Two
refund requests both see `paid` and both call the provider. The customer is
refunded twice.

## 3. Vulnerable code

```js
router.post('/api/orders/:id/refund', async (req, res) => {
  const order = findOrder(req.app.locals.db, req.params.id);
  if (!order) return res.status(404).end();
  if (order.ownerId !== req.userId && req.user.role !== 'admin') {
    return res.status(403).end();
  }

  if (order.status !== 'paid') {
    return res.status(400).json({ error: 'not_refundable' });
  }

  await chargeProvider.refund(order.id, order.totalCents); // slow external call
  order.status = 'refunded';
  res.json({ order });
});
```

## 4. Detailed code explanation

- The status check and the mutation are separated by an `await`.
- Two concurrent requests can both pass the check.
- The external provider may process both refunds.
- The final status is `refunded`, hiding the double refund.
- The state is stored locally; the provider is the source of truth for money.

## 5. Identifying the underlying flaw

Look for a check followed by a slow operation and then a write. The slow
operation can be a database call, HTTP request, email, file write, or deliberate
delay. Ask what happens if two requests interleave, or if an administrator
changes the state during the call.

## 6. How to test locally

1. Use order 102 (`paid`) as Alice.
2. Send two refund requests concurrently.
3. Count provider calls and final state.
4. Repeat with the wallet redemption: check, delay, debit.
5. Change the order status between the check and the use using a second request.
6. Restart to reset state.

## 7. Expected application behavior

Exactly one refund succeeds; the second returns `409 Conflict` or a provider
idempotency response. The state transition is atomic with the provider call.

## 8. Actual vulnerable behavior

Both requests pass the `paid` check and call the provider. The order ends
`refunded`, but two refunds were issued.

## 9. Secure implementation

```js
router.post('/api/orders/:id/refund', async (req, res) => {
  const order = findOrder(req.app.locals.db, strictInt(req.params.id));
  if (!order) return res.status(404).end();
  if (order.ownerId !== req.userId && req.user.role !== 'admin') {
    return res.status(403).end();
  }

  // Claim the transition atomically before the external call.
  if (order.status !== 'paid') {
    return res.status(409).json({ error: 'not_refundable' });
  }
  order.status = 'refund_pending';
  order.refundId = `refund-${order.id}-${Date.now()}`;

  try {
    await chargeProvider.refund(order.refundId, order.id, order.totalCents);
    order.status = 'refunded';
    res.json({ order });
  } catch (err) {
    order.status = 'paid';
    throw err;
  }
});
```

The provider must also enforce idempotency on `refundId`. A database version
column or `SELECT ... FOR UPDATE` is an alternative.

## 10. Prevention strategies

- Perform check-and-claim atomically.
- Use optimistic concurrency (version numbers) or pessimistic locks.
- Make external side effects idempotent.
- Use a pending/processing state while the external call runs.
- Reconcile state with the provider.
- Test interleavings, not only sequential calls.

## 11. Knowledge questions

1. What does TOCTOU stand for?
2. Give two causes of a TOCTOU window besides concurrency.
3. Why is a local status write after an external call dangerous?
4. How does an idempotency key help?
5. What is optimistic concurrency?

## 12. Instructor teaching notes

Contrast TOCTOU with the previous chapter: race is one mechanism; TOCTOU is the
pattern of check and use separated in time. Draw a timeline with two requests and
the external provider. Ask which component is authoritative for money.
Suggested duration: 75 minutes.

Previous: [Chapter 11](11-race-conditions.md) ·
Next: [Chapter 13 — Double Spending](13-double-spending.md).
