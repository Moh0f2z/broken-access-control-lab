# Level 3, Chapter 5 — Discount and Coupon Logic

> **Lab:** pricing surface in
> [`modules/10-business-logic`](../../modules/10-business-logic/README.md). The
> lab has no coupon endpoint; this chapter uses a complete standalone example
> and asks you to apply the same invariant to the checkout lab.

## 1. Technical explanation

Coupon flaws are business-rule flaws: a coupon can be reused, stacked, applied
to ineligible items, combined with another discount, or accepted after expiry.
The server must validate the coupon, its scope, its usage count, and its
interaction with other discounts **at the moment of checkout**, not when the
coupon is added to a cart.

## 2. Realistic scenario

A `WELCOME10` coupon is meant for one use per customer and a minimum order of
5000 cents. The apply endpoint increments a counter but never checks it; the
checkout recomputes the discount from a client-supplied percentage.

## 3. Vulnerable code

```js
const coupons = {
  WELCOME10: { percent: 10, minCents: 5000, maxUses: 1, uses: 0 }
};

router.post('/api/cart/coupon', (req, res) => {
  const code = String(req.body.code || '').toUpperCase();
  const coupon = coupons[code];
  if (!coupon) return res.status(404).json({ error: 'unknown_coupon' });

  // BUG: no per-user usage record, no minimum, no stacking rules.
  coupon.uses += 1;
  res.json({ coupon: { code, percent: coupon.percent, uses: coupon.uses } });
});

router.post('/api/cart/checkout', (req, res) => {
  const { items, discountPercent } = req.body;
  const subtotal = items.reduce((sum, i) => sum + i.unitCents * i.qty, 0);
  const total = subtotal * (1 - Number(discountPercent) / 100); // client value
  res.json({ order: { total } });
});
```

## 4. Detailed code explanation

- `coupon.uses` is global and incremented regardless of user or order.
- `maxUses` and `minCents` are stored but never checked.
- The checkout accepts `discountPercent` from the client, so the coupon is
  irrelevant.
- There is no eligibility check for products, currency, or customer segment.
- The total is computed in floating point, which can create rounding abuse.

## 5. Identifying the underlying flaw

List every condition in the coupon's business description. For each, find the
server-side check. Missing conditions are candidates. Then look for a second
path that computes a discount without the coupon code.

## 6. How to test locally

1. Apply a coupon and inspect the response.
2. Apply it repeatedly; does the usage limit hold?
3. Apply it with a cart below the minimum.
4. Apply two coupons; are they stacked?
5. Change `discountPercent` directly at checkout.
6. Check expiry, currency, and product eligibility.
7. Use a test account and restore state.

## 7. Expected application behavior

The server validates the code, the user's prior uses, the cart minimum, product
eligibility, and stacking rules; it computes the discount from server data.

## 8. Actual vulnerable behavior

```http
POST /api/cart/coupon
Authorization: Bearer token-alice
Content-Type: application/json

{"code":"WELCOME10"}
```

Repeating the request increments `uses` beyond `maxUses`. A checkout with
`{"discountPercent":100}` yields a zero total.

## 9. Secure implementation

```js
const coupons = {
  WELCOME10: { percent: 10, minCents: 5000, maxUsesPerUser: 1, active: true }
};
const redemptions = new Map(); // `${userId}:${code}` -> count

function quote(user, items, code) {
  const coupon = coupons[code];
  if (!coupon || !coupon.active) throw new Error('invalid_coupon');

  let subtotal = 0;
  for (const item of items) {
    const product = catalog[item.sku];
    if (!product || !Number.isInteger(item.qty) || item.qty < 1) throw new Error('invalid_item');
    subtotal += product.priceCents * item.qty;
  }
  if (subtotal < coupon.minCents) throw new Error('minimum_not_met');

  const key = `${user.id}:${code}`;
  const used = redemptions.get(key) || 0;
  if (used >= coupon.maxUsesPerUser) throw new Error('coupon_already_used');

  const discount = Math.floor(subtotal * coupon.percent / 100);
  return { subtotal, discount, total: subtotal - discount };
}

router.post('/api/cart/checkout', (req, res) => {
  const quoteResult = quote(req.user, req.body.items, req.body.code);
  redemptions.set(`${req.userId}:${req.body.code}`,
    (redemptions.get(`${req.userId}:${req.body.code}`) || 0) + 1);
  res.json({ order: quoteResult });
});
```

## 10. Prevention strategies

- Model coupons as server-side rules, not client values.
- Track usage per user and per order; enforce atomically.
- Validate eligibility, minimums, expiry, currency, and stacking.
- Compute discounts from integer minor units.
- Make redemption idempotent per order.
- Log every redemption with user, code, and order.

## 11. Knowledge questions

1. Why is a global usage counter insufficient?
2. What does "stacking" mean?
3. Why must the quote and the charge use the same calculation?
4. How can rounding be abused?
5. What makes a coupon redemption idempotent?

## 12. Instructor teaching notes

Ask students to write the coupon's rules as testable bullet points before
reading code. Most coupon bugs are missing bullets, not exotic payloads. Then
show the client `discountPercent` line and ask why the coupon code is irrelevant.
Suggested duration: 75 minutes.

Previous: [Chapter 4](04-price-manipulation.md) ·
Next: [Chapter 6 — Quantity Manipulation](06-quantity-manipulation.md).
