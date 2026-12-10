# 05 — Business Logic Fundamentals

> **Learning goal:** model an application's rules explicitly, then find the places where the implementation does not enforce them.

---

## 1. What "business logic" means

Business logic is the set of rules that make the application meaningful:

- an order must be paid before it is completed,
- a price comes from the catalog, not the client,
- only an administrator may grant the administrator role,
- a document can be approved only from `pending`,
- a wallet cannot go negative,
- each user may export once per day.

None of these are memory-safety bugs or injection bugs. The code runs as written. The **rules** are wrong, missing, or enforced in the wrong place.

```mermaid
flowchart LR
    A[Input] --> B{Validation}
    B -->|type/format| C[Business rules]
    C -->|state, money, ownership| D[Side effect]
    D --> E[Response]
    B -.->|missing| D
    C -.->|missing| D
```

---

## 2. Invariants

An invariant is a statement that must always be true:

- `wallet.balance >= 0`
- `order.status` is one of `created → paid → completed`
- `document.ownerId` is a real user
- `user.role` is one of `user`, `admin`
- `sum(order.items) === order.total`
- `exportCount <= 1`

Every invariant needs:

1. a **definition** in one place,
2. an **enforcement point** on the server,
3. a **test** that tries to break it.

The vulnerable module violates each of these:

| Invariant | Vulnerable behavior | Lesson |
|---|---|---|
| Paid before completed | `complete` accepts `created` | A |
| Total = catalog total | client total trusted | B |
| Only admins assign roles | any user can | C |
| Only owners transfer | no owner check | D |
| Balance ≥ 0 | concurrent debits | E |
| Approve only from pending | draft approved | F |
| Export limit 1 | not enforced | G |

---

## 3. State machines

A workflow is a directed graph of states and transitions.

```mermaid
stateDiagram-v2
    [*] --> created
    created --> paid: pay
    paid --> completed: complete
    completed --> [*]
    created --> cancelled: cancel
    paid --> refunded: refund
    refunded --> [*]
```

The implementation must reject every edge that is not drawn.

Vulnerable:

```js
router.post('/api/orders/:id/complete', (req, res) => {
  const order = findOrder(db, req.params.id);
  order.status = 'completed'; // any previous state
  res.json({ order });
});
```

Secure:

```js
router.post('/api/orders/:id/complete', (req, res) => {
  const order = ownOrder(req, res);
  if (!order) return;
  if (order.status !== 'paid') {
    return badRequest(res, `Cannot complete an order in state "${order.status}".`);
  }
  order.status = 'completed';
  res.json({ order });
});
```

### Design questions

- Who may perform each transition? (owner, admin, system)
- Is the transition idempotent? (calling `complete` twice)
- What happens to a completed order if the payment is refunded?
- Are transitions auditable?
- Can a client skip a step by calling a later endpoint directly?

If the UI is the only thing preventing a skip, the state machine is not enforced.

---

## 4. Money and pricing

Money bugs are usually one of:

1. **Client-controlled price** — the request includes `price` or `total`.
2. **Quantity manipulation** — negative, zero, fractional, huge, or `NaN`.
3. **Currency confusion** — cents vs dollars, one currency vs another.
4. **Discount stacking** — applying a coupon twice, or combining incompatible coupons.
5. **Rounding** — per-line vs per-total rounding differences.
6. **Refund logic** — refunding more than was paid.
7. **Race** — two checkouts consuming the same balance or coupon.

### Vulnerable pattern

```js
const totalCents = lenientInt(body.totalCents);
const order = {
  totalCents: Number.isNaN(totalCents) ? 0 : totalCents,
  items: body.items.map((i) => ({
    sku: i.sku,
    qty: lenientInt(i.qty),
    unitCents: lenientInt(i.unitCents)
  }))
};
```

### Secure pattern

```js
let totalCents = 0;
for (const item of items) {
  const qty = strictInt(item.qty);
  if (Number.isNaN(qty) || qty < 1 || qty > 50) return badRequest(res);
  const product = db.catalog[item.sku];
  if (!product) return badRequest(res);
  totalCents += product.priceCents * qty;
}
```

Rules:

- The server owns the catalog.
- The client sends **what** and **how many**, never **how much**.
- Quantities are integers within a bounded range.
- Totals are computed, never accepted.
- Currency is explicit (store cents as integers).
- Every discount is validated server-side and applied once.

---

## 5. Roles and permissions

Role logic failures:

- a user can set their own role,
- a user can set someone else's role,
- an admin can remove the last admin,
- a role is copied from a request instead of a server-side allow-list,
- a role name is case-sensitive in one place and not another,
- a "team admin" inherits more than intended,
- a deleted user retains a session with the old role.

Vulnerable:

```js
router.put('/api/users/:id/role', (req, res) => {
  const target = findUser(db, req.params.id);
  target.role = req.body.role; // no admin check, no allow-list
  res.json({ user: target });
});
```

Secure:

```js
router.put('/api/users/:id/role', requireAdmin, (req, res) => {
  if (targetId === req.userId) return forbidden(res, 'No self-escalation.');
  if (!VALID_ROLES.has(req.body.role)) return badRequest(res);
  target.role = req.body.role;
  res.json({ user: target });
});
```

Additional hardening:

- prevent removing the last administrator,
- audit every role change,
- invalidate sessions after a role change,
- separate "assign role" from "create user".

---

## 6. Ownership transfer

Transferring a resource is a high-impact operation:

- it changes who can read/write it,
- it may bypass sharing restrictions,
- it may move data across tenants,
- it may be used to exfiltrate a document by transferring it to an attacker-controlled account.

Checks required:

1. the caller owns the resource (or is an authorized admin),
2. the target user exists and is active,
3. the target is in the same tenant if tenant boundaries apply,
4. the resource is in a transferable state,
5. the transfer is audited,
6. the old owner loses access and the new owner gains it atomically.

Vulnerable code in the lab accepts any `toUserId` from any caller. The secure code checks ownership, target existence, and self-transfer.

---

## 7. Race conditions

A race condition occurs when the result depends on the interleaving of concurrent operations.

```mermaid
sequenceDiagram
    participant A as Request A
    participant B as Request B
    participant W as Wallet (100)

    A->>W: read balance 100
    B->>W: read balance 100
    A->>A: balance >= 60? yes
    B->>B: balance >= 60? yes
    A->>W: write 40
    B->>W: write 40
    Note over W: two redemptions, one balance
```

Vulnerable:

```js
if (wallet.balanceCents < amount) return insufficient();
await delay(40);                 // race window
wallet.balanceCents -= amount;
```

Secure (single Node process):

```js
if (wallet.balanceCents < amount) return insufficient();
wallet.balanceCents -= amount;   // no await between check and write
```

In a multi-process or multi-database deployment, an in-process atomic operation is not enough. Use:

- a database transaction with `SELECT ... FOR UPDATE`,
- an atomic conditional update (`UPDATE wallets SET balance = balance - ? WHERE user_id = ? AND balance >= ?`),
- optimistic concurrency with a version column,
- a distributed lock for cross-service operations,
- an idempotency key for retries.

### Testing races

Fire N concurrent requests and assert that the invariant holds:

```js
const results = await Promise.all(
  Array.from({ length: 5 }, () => redeem(6000))
);
expect(results.filter((r) => r.status === 200)).toHaveLength(1);
```

A single sequential test will never find this bug.

---

## 8. Quotas and limits

Limits must be enforced where the resource is consumed, not where the UI is rendered.

Vulnerable:

```js
const count = exportsByUser[userId] || 0;
exportsByUser[userId] = count + 1;
res.json({ exported: true }); // no limit check
```

Secure:

```js
if (count >= 1) return res.status(429).json({ error: 'quota_exceeded' });
exportsByUser[userId] = count + 1;
```

Quota pitfalls:

- client-side counters,
- counters per process instead of per account,
- check and increment separated by an `await`,
- limits applied after the expensive work,
- resets that can be triggered by the user,
- multiple API versions with different limits,
- bypass via a second account or tenant.

---

## 9. Workflow bypass patterns

| Pattern | Example |
|---|---|
| Skip a step | call `complete` without `pay` |
| Repeat a step | apply the same coupon twice |
| Out-of-order | refund before payment |
| Replay | resend a signed callback |
| State confusion | approve a draft |
| Cross-workflow | use an order id in a refund endpoint |
| Parameter swap | send another user's order id |
| Time travel | use an expired token or quote |
| Partial failure | payment succeeds, order creation fails |

Defenses:

- explicit state transitions,
- idempotency keys,
- server-side workflow tokens,
- transaction boundaries,
- audit logs,
- reconciliation jobs.

---

## 10. A business-logic review checklist

1. List every state and every transition.
2. For each transition: who, from which state, to which state, under which conditions?
3. List every monetary field. Which are client-supplied? Which are computed?
4. List every ownership-changing operation. Who may invoke it?
5. List every quota. Where is it enforced? Is the check atomic?
6. List every multi-step workflow. Can a step be skipped or repeated?
7. List every asynchronous operation. What happens if two run at once?
8. List every external callback/webhook. Is it authenticated and idempotent?
9. List every role change. Can a user escalate?
10. Write a test for each invariant, including the negative case.

---

## 11. Lab exercises

### Beginner

1. Complete order 100 without paying.
2. Buy `LAB-1` for one cent.
3. Grant yourself the admin role.

### Intermediate

1. Transfer Bob's document 8 to Alice.
2. Approve Alice's draft document 7.
3. Export three times despite a one-export limit.

### Advanced

1. Fire five concurrent wallet redemptions and explain the interleaving.
2. Propose a database-level fix for a multi-process deployment.
3. Design a state machine for the document workflow (`draft → pending → approved/rejected`) and implement the missing transitions.

---

## 12. Key takeaways

- Business logic bugs are rule violations, not syntax errors.
- Write invariants down and enforce them on the server.
- State machines must reject undefined transitions.
- The client sends intent, not prices or roles.
- Ownership transfer is a security-sensitive operation.
- Races require concurrency tests and atomic operations.
- Quotas must be enforced at the point of consumption.
- Every invariant deserves a negative test.

Next: [06 — Secure coding guide](06-secure-coding-guide.md).
