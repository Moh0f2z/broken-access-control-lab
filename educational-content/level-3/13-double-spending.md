# Level 3, Chapter 13 — Double Spending

> **Lab:** [`modules/10-business-logic`](../../modules/10-business-logic/README.md) ·
> wallet redemption and order payment.

## 1. Technical explanation

Double spending means the same value is used more than once. It can happen
concurrently (two debits against one balance), sequentially (replaying a
redemption code), or across features (a coupon consumed in one cart but still
valid in another). The invariant is: total value spent must never exceed total
value owned, and each unit of value is consumed once.

## 2. Realistic scenario

A gift card has 10000 cents. The redeem endpoint checks the balance, waits for a
ledger write, and debits. Five concurrent requests each pass the check. The
customer receives 30000 cents of value and the balance goes negative.

## 3. Vulnerable code

```js
router.post('/api/wallet/redeem', async (req, res) => {
  const amount = strictInt(req.body.amountCents);
  if (Number.isNaN(amount) || amount <= 0) return res.status(400).end();

  const wallet = findWallet(req.app.locals.db, req.userId);
  if (!wallet) return res.status(404).end();

  if (wallet.balanceCents < amount) {
    return res.status(400).json({ error: 'insufficient_funds' });
  }

  await delay(40);
  wallet.balanceCents -= amount;
  res.json({ wallet, redeemed: amount });
});
```

## 4. Detailed code explanation

- The balance check and debit are separated by an `await`.
- No idempotency key distinguishes a retry from a new redemption.
- No ledger entry records a unique redemption.
- The wallet object is shared, so all requests mutate the same balance.
- The response returns the mutated wallet, proving the overspend.

## 5. Identifying the underlying flaw

Find every unit of value: money, credits, points, coupons, gift cards, inventory.
Ask whether the consumption is atomic and idempotent. Then test concurrent
requests, retries, and reuse of the same token/code across features.

## 6. How to test locally

1. Read balance (10000).
2. Fire five concurrent redemptions of 6000.
3. Count successes and inspect the final balance.
4. Replay a successful request with the same body.
5. Try redeeming in two tabs with the same code.
6. Restart between runs.

## 7. Expected application behavior

One redemption succeeds, four fail; balance is 4000, never negative. A replayed
request with the same idempotency key returns the original result without a
second debit.

## 8. Actual vulnerable behavior

Five `200` responses and a final balance of `-20000`.

## 9. Secure implementation

```js
const seen = new Set();

router.post('/api/wallet/redeem', (req, res) => {
  const key = req.headers['idempotency-key'];
  if (!key) return badRequest(res, 'idempotency_key_required');
  if (seen.has(`${req.userId}:${key}`)) {
    return res.status(409).json({ error: 'already_processed' });
  }

  const amount = strictInt(req.body.amountCents);
  if (Number.isNaN(amount) || amount <= 0) return badRequest(res, 'bad_amount');

  const wallet = findWallet(req.app.locals.db, req.userId);
  if (!wallet) return res.status(404).end();

  if (wallet.balanceCents < amount) {
    return res.status(400).json({ error: 'insufficient_funds' });
  }

  seen.add(`${req.userId}:${key}`);
  wallet.balanceCents -= amount;
  recordAudit(req.app.locals.db, req.userId, 'wallet.redeem', amount);
  res.json({ wallet, redeemed: amount });
});
```

In production use a unique database constraint on the idempotency key and a
conditional balance update. The key must be stored with the result and expire
only after the operation is safely recorded.

## 10. Prevention strategies

- Make debit and credit atomic.
- Require idempotency keys for money and value transfers.
- Enforce uniqueness in the database, not memory.
- Reconcile the ledger against balances.
- Monitor negative balances and duplicate redemptions.
- Test concurrency and replay separately.

## 11. Knowledge questions

1. How does double spending differ from a race condition?
2. What is an idempotency key?
3. Why is a memory `Set` insufficient in production?
4. What invariant should a ledger enforce?
5. How can a coupon be double-spent sequentially?

## 12. Instructor teaching notes

Run the race demo, then replay one request sequentially. Students often fix the
race and forget replay. Explain that both violate the same invariant. Discuss
ledger design and reconciliation. Suggested duration: 75 minutes.

Previous: [Chapter 12](12-toctou.md) ·
Next: [Chapter 14 — Quota and Rate-Limit Logic](14-quota-rate-limit-logic.md).
