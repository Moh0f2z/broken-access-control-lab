# Level 3, Chapter 11 — Race Conditions

> **Lab:** [`modules/10-business-logic`](../../modules/10-business-logic/README.md) ·
> lesson E (wallet redemption).

## 1. Technical explanation

A race condition occurs when the result depends on the timing of concurrent
operations. In Node.js, JavaScript runs on one thread, but `await` yields control
to other requests. A check-then-act sequence with an `await` between the check
and the mutation is not atomic: several requests can pass the check before any
of them debits the balance.

```mermaid
sequenceDiagram
    participant R1 as Request 1
    participant R2 as Request 2
    participant W as Wallet
    R1->>W: read balance 10000
    R2->>W: read balance 10000
    R1->>R1: check 10000 >= 6000 -> pass
    R2->>R2: check 10000 >= 6000 -> pass
    R1->>W: await delay(40)
    R2->>W: await delay(40)
    R1->>W: debit 6000 -> 4000
    R2->>W: debit 6000 -> -2000
```

## 2. Realistic scenario

A wallet allows one redemption of 6000 cents. Alice has 10000. She sends five
concurrent requests. Each reads 10000, each passes the check, and each debits.
The final balance is negative and Alice has received more value than she owned.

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

  await delay(40); // race window
  wallet.balanceCents -= amount;
  res.json({ wallet, redeemed: amount });
});
```

## 4. Detailed code explanation

- All requests read the same `wallet` object from the in-memory store.
- The `if` checks the balance before any mutation.
- `await delay(40)` yields the event loop, so other handlers run while the first
  request is paused.
- Each request then subtracts, without re-checking.
- The final balance can be negative even though every individual check passed.

## 5. Identifying the underlying flaw

Find check-then-act sequences with an `await`, network call, database round trip,
or file operation between the check and the mutation. Ask whether another
request can change the same state in that window. Look for balances, stock,
coupons, quotas, and unique-name checks.

## 6. How to test locally

1. Read the wallet balance.
2. Send five concurrent redemptions of 6000 using the UI's race button or a
   script.
3. Count `200` responses and read the final balance.
4. Repeat against the secure app: one `200`, four `400`, balance `4000`.
5. Restart the app between runs.

## 7. Expected application behavior

Only requests that can be satisfied atomically succeed. With a 10000 balance and
6000 redemptions, exactly one succeeds; the balance is 4000 and never negative.

## 8. Actual vulnerable behavior

```text
#1 -> 200 balance 4000
#2 -> 200 balance -2000
#3 -> 200 balance -8000
#4 -> 200 balance -14000
#5 -> 200 balance -20000
```

## 9. Secure implementation

```js
router.post('/api/wallet/redeem', (req, res) => {
  const amount = strictInt(req.body.amountCents);
  if (Number.isNaN(amount) || amount <= 0) return badRequest(res, 'bad_amount');

  const wallet = findWallet(req.app.locals.db, req.userId);
  if (!wallet) return res.status(404).json({ error: 'no_wallet' });

  // No await between check and debit: atomic in Node's event loop.
  if (wallet.balanceCents < amount) {
    return res.status(400).json({ error: 'insufficient_funds' });
  }
  wallet.balanceCents -= amount;
  recordAudit(req.app.locals.db, req.userId, 'wallet.redeem', amount);
  res.json({ wallet, redeemed: amount });
});
```

For a real database, use a conditional update or a transaction:

```sql
UPDATE wallets SET balance = balance - ?
WHERE user_id = ? AND balance >= ?;
```

Check the affected row count; zero means insufficient funds.

## 10. Prevention strategies

- Keep check-and-mutate atomic.
- Use conditional updates or transactions with row locks.
- Use idempotency keys for financial operations.
- Add per-account serialization where needed.
- Test with concurrent requests, not only sequential ones.
- Monitor for negative balances and impossible states.

## 11. Knowledge questions

1. Why can a single-threaded runtime still have races?
2. Where is the race window in the vulnerable handler?
3. Why is `await` the critical line?
4. How does a conditional `UPDATE` solve the problem?
5. What is an idempotency key?

## 12. Instructor teaching notes

Run the race demo live and show all five `200` responses. Then show the secure
run. Ask students to point to the exact yield point. Emphasize that "JavaScript
is single-threaded" is not an atomicity guarantee. Suggested duration: 90
minutes.

Previous: [Chapter 10](10-ownership-manipulation.md) ·
Next: [Chapter 12 — TOCTOU](12-toctou.md).
