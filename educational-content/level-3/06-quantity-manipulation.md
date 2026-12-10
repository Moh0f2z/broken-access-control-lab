# Level 3, Chapter 6 — Quantity Manipulation

> **Lab:** [`modules/10-business-logic`](../../modules/10-business-logic/README.md) ·
> checkout `items[].qty`.

## 1. Technical explanation

Quantity is an integer that multiplies price, inventory, and shipping. If the
server accepts zero, negative, fractional, huge, or string quantities, the
attacker changes the economic outcome: a negative line item reduces the total,
a fractional quantity bypasses integer inventory, and a huge value causes
overflow or denial of service.

## 2. Realistic scenario

A cart accepts `qty:-5` for a 4900-cent item. The subtotal becomes negative, and
a second positive item makes the total smaller. The order is created with a
negative total and later credited to the customer.

## 3. Vulnerable code

```js
const order = {
  id: nextOrderId(req.app.locals.db),
  ownerId: req.userId,
  status: 'created',
  totalCents: lenientInt(body.totalCents) || 0,
  items: items.map((i) => ({
    sku: i.sku,
    qty: lenientInt(i.qty),       // negative and zero accepted
    unitCents: lenientInt(i.unitCents)
  }))
};
```

## 4. Detailed code explanation

- `lenientInt` accepts `-5`, `0`, `1.9`, and `5abc`.
- No minimum or maximum is enforced.
- No stock check ties quantity to inventory.
- The total comes from the client, so even a positive quantity can be mispriced.
- The item list can contain duplicate SKUs, complicating inventory and refunds.

## 5. Identifying the underlying flaw

For every quantity field, ask: what is the valid range? Is it an integer? Does
the server check stock? Can the same SKU appear twice? Does a negative quantity
create a credit? Are totals recomputed?

## 6. How to test locally

1. Checkout `qty:1`, then `0`, `-1`, `-100`, `1.5`, `"2"`, and a very large
   number.
2. Duplicate the same SKU in two lines.
3. Compare the stored order with the catalog price.
4. Try the same variations on update and refund endpoints if present.
5. Restart the app to reset orders.

## 7. Expected application behavior

Quantity must be an integer from 1 to a business maximum; the SKU must exist;
the total is recomputed; stock is checked atomically.

## 8. Actual vulnerable behavior

```http
POST /lab/business-logic/api/cart/checkout
Authorization: Bearer token-alice
Content-Type: application/json

{"items":[{"sku":"LAB-1","qty":-1,"unitCents":4900}],"totalCents":-4900}
```

```http
HTTP/1.1 201 Created
{"order":{"totalCents":-4900,"items":[{"sku":"LAB-1","qty":-1,"unitCents":4900}]}}
```

## 9. Secure implementation

```js
for (const item of items) {
  const qty = strictInt(item.qty);
  if (Number.isNaN(qty) || qty < 1 || qty > 50) {
    return badRequest(res, 'Each quantity must be an integer between 1 and 50.');
  }
  const product = req.app.locals.db.catalog[item.sku];
  if (!product) return badRequest(res, `Unknown SKU: ${item.sku}`);
  if (product.stock < qty) return badRequest(res, 'insufficient_stock');
  totalCents += product.priceCents * qty;
  normalized.push({ sku: item.sku, qty, unitCents: product.priceCents });
}
```

Stock decrement must be atomic with the order creation (see Chapter 11).

## 10. Prevention strategies

- Define integer ranges per product and per order.
- Reject zero, negative, fractional, and non-numeric quantities.
- Recompute totals from server prices.
- Check stock and decrement atomically.
- Normalize duplicate SKUs before pricing.
- Test boundaries: 0, 1, max, max+1, negative, fractional.

## 11. Knowledge questions

1. Why is a negative quantity dangerous even if the total is recomputed?
2. What is the risk of a fractional quantity?
3. How can duplicate SKUs affect inventory?
4. Why must the stock check be atomic?
5. What is a sensible maximum, and who decides it?

## 12. Instructor teaching notes

Show a cart with one negative line and one positive line; ask students what the
total should be and what the code produces. Discuss refunds and credits, where
negative quantities may be legitimate but need a separate privileged path.
Suggested duration: 60 minutes.

Previous: [Chapter 5](05-discount-coupon-logic.md) ·
Next: [Chapter 7 — Negative and Unexpected Values](07-negative-unexpected-values.md).
