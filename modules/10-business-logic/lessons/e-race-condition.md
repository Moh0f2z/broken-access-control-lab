# Lesson E — Race Conditions

**Module:** 10 · **Difficulty:** Advanced · **Endpoint:** `POST /lab/business-logic/api/wallet/redeem`

---

## 1. Concept from zero

A race condition appears when two requests read the same state, both decide it is safe to proceed, and both write. The final state reflects only one of the checks.

Wallet example:

```text
balance = 10000 cents
each request redeems 6000 cents
two requests arrive at the same time
```

Both read `10000`, both see `10000 >= 6000`, both debit. The wallet ends at `-2000`.

In the lab, five concurrent requests produce `-20000`.

---

## 2. Why developers make this mistake

- The code reads the balance, performs an `await` (database, API, email), then writes.
- The developer assumes Node is single-threaded and therefore safe; the event loop interleaves at `await`.
- The check and the write are in separate queries without a transaction.
- Tests are sequential.
- The UI prevents double clicks, but an attacker does not use the UI.

---

## 3. Normal request and expected behavior

```http
POST /lab/business-logic/api/wallet/redeem HTTP/1.1
Authorization: Bearer token-alice
Content-Type: application/json

{"amountCents":6000}
```

Expected: one `200` and four `400 insufficient_funds` when five are sent concurrently. The final balance must be `4000`, never negative.

---

## 4. Vulnerable implementation

`modules/10-business-logic/vulnerable.js`

```js
router.post('/api/wallet/redeem', async (req, res) => {
  const amount = strictInt(req.body ? req.body.amountCents : undefined);
  if (Number.isNaN(amount) || amount <= 0) {
    return res.status(400).json({ error: 'bad_amount' });
  }
  const wallet = findWallet(req.app.locals.db, req.userId);
  if (!wallet) return res.status(404).json({ error: 'no_wallet' });

  // BUG: non-atomic check-then-act. The await opens a race window.
  if (wallet.balanceCents < amount) {
    return res.status(400).json({
      error: 'insufficient_funds',
      balanceCents: wallet.balanceCents
    });
  }
  await delay(40);
  wallet.balanceCents -= amount;
  recordAudit(req.app.locals.db, req.userId, 'wallet.redeem', amount);
  res.json({ wallet, redeemed: amount });
});
```

### Line by line

| Line | What it does | Problem |
|---|---|---|
| `amount` strict parse | Validates input | Fine |
| `findWallet` | Loads the wallet | Shared mutable object |
| `balance < amount` | Checks | **All concurrent requests see 10000** |
| `await delay(40)` | Simulates I/O | **Race window** |
| `balance -= amount` | Debits | No re-check |
| `res.json` | Responds | The damage is done |

The `await` is the teaching device. In real code it could be a database call, a payment provider, an email, or a file write.

---

## 5. Local demonstration

The UI has a race button. From the command line:

```bash
node -e "
const h={Authorization:'Bearer token-alice','Content-Type':'application/json'};
Promise.all(Array.from({length:5},()=>fetch('http://localhost:3000/lab/business-logic/api/wallet/redeem',{
  method:'POST',headers:h,body:JSON.stringify({amountCents:6000})
}).then(async r=>({s:r.status,b:await r.text()})))).then(r=>{
  console.log(r.map(x=>x.s));
  return fetch('http://localhost:3000/lab/business-logic/api/wallet',{headers:h});
}).then(r=>r.text()).then(console.log);
"
```

Observed:

```text
[ 200, 200, 200, 200, 200 ]
{"wallet":{"userId":10,"balanceCents":-20000}}
```

Secure app:

```text
[ 200, 400, 400, 400, 400 ]
{"wallet":{"userId":10,"balanceCents":4000}}
```

---

## 6. Root cause

The operation is **check-then-act** with a window between the check and the write. The invariant `balance >= 0` is not enforced atomically.

This is not an authorization bug in the traditional sense; it is a correctness bug with a security impact (theft of balance).

---

## 7. Secure implementation

### Single-process Node

```js
router.post('/api/wallet/redeem', (req, res) => {
  const amount = strictInt(req.body ? req.body.amountCents : undefined);
  if (Number.isNaN(amount) || amount <= 0) return badRequest(res, 'bad_amount');
  const wallet = findWallet(req.app.locals.db, req.userId);
  if (!wallet) return res.status(404).json({ error: 'no_wallet' });

  // Atomic in Node's single-threaded event loop: no await between check and debit.
  if (wallet.balanceCents < amount) {
    return res.status(400).json({
      error: 'insufficient_funds',
      balanceCents: wallet.balanceCents
    });
  }
  wallet.balanceCents -= amount;
  recordAudit(req.app.locals.db, req.userId, 'wallet.redeem', amount);
  res.json({ wallet, redeemed: amount });
});
```

Removing the `await` makes the check-and-debit a single synchronous block. No other request can interleave.

### Multi-process or database

A single-process fix is not enough when several Node processes or database connections serve traffic. Use one of:

**Conditional update**

```sql
UPDATE wallets
SET balance_cents = balance_cents - ?
WHERE user_id = ?
  AND balance_cents >= ?;
```

Check the affected row count; `0` means insufficient funds.

**Transaction with row lock**

```sql
BEGIN;
SELECT balance_cents FROM wallets WHERE user_id = ? FOR UPDATE;
-- application check
UPDATE wallets SET balance_cents = balance_cents - ? WHERE user_id = ?;
COMMIT;
```

**Optimistic concurrency**

```sql
UPDATE wallets
SET balance_cents = balance_cents - ?, version = version + 1
WHERE user_id = ? AND version = ? AND balance_cents >= ?;
```

**Idempotency key**

Store a unique key per redemption so retries cannot debit twice.

### Distributed systems

- use a distributed lock only for coarse coordination,
- prefer atomic conditional writes,
- make the operation idempotent,
- reconcile with a ledger,
- never trust a cached balance for a debit.

---

## 8. Prevention checklist

- [ ] Identify every check-then-act sequence.
- [ ] Remove unnecessary `await` between check and write.
- [ ] Use atomic conditional updates for money.
- [ ] Use transactions and row locks in databases.
- [ ] Add idempotency keys for retries.
- [ ] Maintain an append-only ledger for financial operations.
- [ ] Test with concurrent requests, not sequential ones.
- [ ] Assert invariants (`balance >= 0`) after the test.

---

## 9. Student exercise

**Scenario:** five concurrent 6,000-cent redemptions drain a 10,000-cent wallet to `-20000`.

**Objective:** guarantee at most one success and a final balance of `4000`.

**Hints:**

1. Remove the `await` between check and debit for the in-memory version.
2. For a database, write a conditional `UPDATE ... WHERE balance >= ?`.
3. Check the affected row count.
4. Add a concurrency test with `Promise.all`.
5. Assert the final balance.

**Expected result:**

```text
one 200, four 400
balance 4000
```

**Root cause:** non-atomic check-then-act.

**Remediation:** atomic conditional update / transaction / idempotency.

**Solution:** [`exercises/solutions/advanced.md`](../../../exercises/solutions/advanced.md)

---

Previous: [D. Ownership transfer](d-ownership-transfer.md) · Next: [F. State machine](f-state-machine.md).
