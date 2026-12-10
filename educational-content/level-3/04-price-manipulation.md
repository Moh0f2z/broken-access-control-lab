# Level 3, Chapter 4 — Price Manipulation

> **Lab:** [`modules/10-business-logic`](../../modules/10-business-logic/README.md) ·
> lesson B.

## 1. Technical explanation

Price manipulation occurs when the server trusts client-supplied prices,
totals, currencies, or discounts. The client can change a unit price, the total,
the currency, or the sign. The secure design computes the price from the product
catalog and server-side rules, then stores the computed total with the order.

## 2. Realistic scenario

A storefront sends `{items:[{sku:"LAB-1",qty:1,unitCents:4900}],totalCents:4900}`.
The server stores exactly what the client sent. An attacker changes `unitCents`
to `1` and `totalCents` to `1`, then pays one cent for a widget.

## 3. Vulnerable code

```js
router.post('/api/cart/checkout', (req, res) => {
  const body = req.body || {};
  const items = Array.isArray(body.items) ? body.items : [];
  if (!items.length) return res.status(400).json({ error: 'empty_cart' });

  const totalCents = lenientInt(body.totalCents);
  const order = {
    id: nextOrderId(req.app.locals.db),
    ownerId: req.userId,
    status: 'created',
    totalCents: Number.isNaN(totalCents) ? 0 : totalCents,
    items: items.map((i) => ({
      sku: i.sku,
      qty: lenientInt(i.qty),
      unitCents: lenientInt(i.unitCents)
    }))
  };
  req.app.locals.db.orders.push(order);
  res.status(201).json({ order });
});
```

## 4. Detailed code explanation

- `body.totalCents` is trusted; the server does not recompute it.
- Each item's `unitCents` is trusted.
- `lenientInt` accepts partial strings and can turn a malformed value into a
  number.
- Quantity is not validated; a negative quantity can reduce the total.
- SKU is not checked against the catalog.
- The order is created without any payment verification.

## 5. Identifying the underlying flaw

Trace every number from request to invoice. Ask: can the client supply it? Is
it recomputed from a trusted source? Is the currency fixed? Are quantities and
signs validated? Compare the displayed total with the stored total and the
amount actually charged.

## 6. How to test locally

1. Create a legitimate order and note the total.
2. Change `unitCents` to `1`, then `0`, then `-1`.
3. Change `totalCents` independently.
4. Add an unknown SKU and a negative quantity.
5. Read the created order and compare stored values with catalog prices.
6. Pay the order and observe the amount.

## 7. Expected application behavior

The server looks up `LAB-1` (4900), multiplies by a validated quantity, sums the
items, and ignores client prices.

## 8. Actual vulnerable behavior

```http
POST /lab/business-logic/api/cart/checkout
Authorization: Bearer token-alice
Content-Type: application/json

{"items":[{"sku":"LAB-1","qty":1,"unitCents":1}],"totalCents":1}
```

```http
HTTP/1.1 201 Created
{"order":{"id":103,"totalCents":1,"items":[{"sku":"LAB-1","qty":1,"unitCents":1}]}}
```

## 9. Secure implementation

```js
let totalCents = 0;
const normalized = [];

for (const item of items) {
  const qty = strictInt(item.qty);
  if (Number.isNaN(qty) || qty < 1 || qty > 50) {
    return badRequest(res, 'Each quantity must be an integer between 1 and 50.');
  }
  const product = req.app.locals.db.catalog[item.sku];
  if (!product) return badRequest(res, `Unknown SKU: ${item.sku}`);
  totalCents += product.priceCents * qty;
  normalized.push({ sku: item.sku, qty, unitCents: product.priceCents });
}

const order = {
  id: nextOrderId(req.app.locals.db),
  ownerId: req.userId,
  status: 'created',
  totalCents,
  items: normalized
};
```

## 10. Prevention strategies

- Never trust client prices, totals, discounts, or currency.
- Recompute from a server-side catalog and validated quantities.
- Use integer minor units for money.
- Validate ranges and signs.
- Store the price snapshot used at purchase.
- Compare the charge, invoice, and order totals in reconciliation.

## 11. Knowledge questions

1. Which fields in this request are untrusted?
2. Why is integer arithmetic in cents safer than floating point?
3. What should happen if the catalog price changes after checkout?
4. How can a negative quantity affect the total?
5. Where should the authoritative total be computed?

## 12. Instructor teaching notes

Show a legitimate request first, then change one number. Ask students which
values the server can verify independently. The answer must be "all of them" for
money. Discuss tax, shipping, and currency as additional server-side rules.
Suggested duration: 75 minutes.

Previous: [Chapter 3](03-state-machine-manipulation.md) ·
Next: [Chapter 5 — Discount and Coupon Logic](05-discount-coupon-logic.md).
