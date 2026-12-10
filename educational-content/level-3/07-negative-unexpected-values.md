# Level 3, Chapter 7 — Negative and Unexpected Values

> **Lab:** [`modules/10-business-logic`](../../modules/10-business-logic/README.md) ·
> checkout, role, and quota endpoints.

## 1. Technical explanation

Applications often validate the type of a value but not its domain. `-1`, `0`,
`NaN`, `Infinity`, `null`, an empty string, or a very large integer can satisfy
a type check while violating the business rule. Unexpected values are a broad
class: negative money, zero quantity, empty role, missing status, duplicate
keys, and out-of-range timestamps.

## 2. Realistic scenario

A refund endpoint accepts `amountCents:-5000`; the ledger subtracts a negative
amount, increasing the balance. A role endpoint accepts `role:""` and writes an
empty role that the authorization layer treats as unknown and fails open.

## 3. Vulnerable code

```js
router.post('/api/wallet/redeem', (req, res) => {
  const amount = strictInt(req.body.amountCents);
  if (Number.isNaN(amount) || amount <= 0) {
    return res.status(400).json({ error: 'bad_amount' });
  }
  // ...balance check and debit...
});

router.post('/api/cart/checkout', (req, res) => {
  const total = lenientInt(req.body.totalCents);
  const order = {
    totalCents: Number.isNaN(total) ? 0 : total, // negative accepted
    items: req.body.items
  };
  res.status(201).json({ order });
});
```

## 4. Detailed code explanation

- The wallet correctly rejects non-positive amounts, showing that the developer
  knew the rule in one place.
- The checkout does not apply the same domain validation to totals or
  quantities.
- `Number.isNaN(total) ? 0 : total` turns malformed input into zero but lets
  negative values through.
- The item array is not validated at all.
- Inconsistent validation across endpoints is the core issue.

## 5. Identifying the underlying flaw

For each numeric or enumerated field, write the valid domain: sign, range,
precision, allowed set. Then find every handler that accepts it. The bug is
usually a missing or inconsistent domain check, not a missing type check.

## 6. How to test locally

1. Send `-1`, `0`, `1`, `1.5`, `"1"`, `null`, `[]`, and `{}` for every numeric
   field.
2. Send `0` and negative totals, quantities, and discounts.
3. Send empty and unknown roles.
4. Send future and past timestamps where relevant.
5. Observe stored values, not only the response.
6. Restart to reset wallet and orders.

## 7. Expected application behavior

Negative totals and quantities are rejected, empty roles are rejected, and
unknown values fail closed. The error is `400`, not a silently coerced value.

## 8. Actual vulnerable behavior

```http
POST /lab/business-logic/api/cart/checkout
Authorization: Bearer token-alice
Content-Type: application/json

{"items":[{"sku":"LAB-1","qty":-2,"unitCents":4900}],"totalCents":-9800}
```

```http
HTTP/1.1 201 Created
{"order":{"totalCents":-9800}}
```

## 9. Secure implementation

```js
const amount = strictInt(req.body.amountCents);
if (Number.isNaN(amount) || amount <= 0 || amount > 1_000_000) {
  return badRequest(res, 'amount_out_of_range');
}

const total = strictInt(req.body.totalCents);
if (Number.isNaN(total) || total < 0) {
  return badRequest(res, 'total_must_be_non_negative');
}

const role = req.body.role;
if (!['user', 'admin'].includes(role)) {
  return badRequest(res, 'unsupported_role');
}
```

Use one validation module for money and enums so every endpoint applies the
same domain.

## 10. Prevention strategies

- Specify domains, not just types.
- Use a shared validator for money, quantity, roles, and statuses.
- Reject `NaN`, `Infinity`, empty strings, and out-of-range values.
- Fail closed on unknown enum values.
- Test boundary values and multiple representations.
- Reconcile stored values with the business ledger.

## 11. Knowledge questions

1. What is the difference between a type check and a domain check?
2. Why can a negative amount increase a balance?
3. What should an unknown role do?
4. Why is `Number.isNaN(total) ? 0 : total` risky?
5. How would you centralize domain validation?

## 12. Instructor teaching notes

Ask students to write the valid domain for "amount" and "role" before reading
code. Then show that the wallet enforces it and the checkout does not. The lesson
is consistency: one secure endpoint does not protect the others. Suggested
duration: 60 minutes.

Previous: [Chapter 6](06-quantity-manipulation.md) ·
Next: [Chapter 8 — Unauthorized Role Assignment](08-unauthorized-role-assignment.md).
