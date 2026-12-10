# Module 10 — Business Logic Vulnerabilities

**Difficulty:** Intermediate–Advanced · **App:** vulnerable (3000) and secure (3001)

Business logic bugs are not syntax errors. The code runs, but the rules are missing or enforced in the wrong place. This module covers workflows, pricing, roles, ownership transfer, race conditions, state machines, and quotas.

## Learning objectives

- Model state machines and reject invalid transitions.
- Keep prices and totals server-side.
- Prevent role self-escalation.
- Authorize ownership transfers.
- Make check-then-act atomic.
- Enforce quotas at the point of consumption.
- Test invariants with concurrency.

## Endpoints (prefix `/lab/business-logic`)

| Method | Path | Lesson | Vulnerable | Secure |
|---|---|---|---|---|
| POST | `/api/orders/100/complete` | A | 200 completed | 400 |
| POST | `/api/cart/checkout` | B | trusts total | recomputes |
| PUT | `/api/users/10/role` | C | self-escalates | 403 |
| POST | `/api/documents/8/transfer` | D | any caller | 403 |
| POST | `/api/wallet/redeem` | E | double-spend | one success |
| POST | `/api/documents/7/approve` | F | draft approved | 400 |
| POST | `/api/export` | G | unlimited | 200 then 429 |

## Quick demo

```bash
# Skip payment
curl -s -X POST http://localhost:3000/lab/business-logic/api/orders/100/complete \
  -H "Authorization: Bearer token-alice"

# Buy for one cent
curl -s -X POST http://localhost:3000/lab/business-logic/api/cart/checkout \
  -H "Authorization: Bearer token-alice" \
  -H "Content-Type: application/json" \
  -d '{"items":[{"sku":"LAB-1","qty":1,"unitCents":1}],"totalCents":1}'
```

## Lessons

1. [A. Workflow bypass](lessons/a-workflow-bypass.md)
2. [B. Price manipulation](lessons/b-price-manipulation.md)
3. [C. Role and permission logic](lessons/c-role-logic.md)
4. [D. Account and resource ownership](lessons/d-ownership-transfer.md)
5. [E. Race conditions](lessons/e-race-condition.md)
6. [F. State machine errors](lessons/f-state-machine.md)
7. [G. Limit and quota bypass](lessons/g-quota-bypass.md)

## Code

- [`vulnerable.js`](vulnerable.js)
- [`secure.js`](secure.js)

## Exercise

See [intermediate](../../exercises/intermediate/README.md) and [advanced](../../exercises/advanced/README.md) exercises.
