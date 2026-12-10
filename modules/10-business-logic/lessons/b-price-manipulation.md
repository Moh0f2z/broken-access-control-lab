# Lesson B — Price Manipulation

**Module:** 10 · **Difficulty:** Intermediate · **Endpoint:** `POST /lab/business-logic/api/cart/checkout`

---

## 1. Concept from zero

A checkout request should say **what** the customer wants:

```json
{"items":[{"sku":"LAB-1","qty":2}]}
```

The server looks up the price and computes the total. If the request can also say **how much** it costs:

```json
{"items":[{"sku":"LAB-1","qty":2,"unitCents":1}],"totalCents":2}
```

the client controls the price.

This is one of the most common e-commerce logic flaws. Variants include negative quantities, fractional quantities, discount stacking, currency confusion, and refund abuse.

---

## 2. Why developers make this mistake

- The frontend already calculates the total for display, so it sends it "for convenience".
- The backend was built to trust the cart object it receives.
- The price is copied from the client to the order for "consistency".
- Tests only use the UI, which sends the correct price.

---

## 3. Normal request and expected behavior

```http
POST /lab/business-logic/api/cart/checkout HTTP/1.1
Authorization: Bearer token-alice
Content-Type: application/json

{"items":[{"sku":"LAB-1","qty":1}]}
```

Expected: `201`, `totalCents: 4900` (from the catalog).

A request with `unitCents: 1` and `totalCents: 1` should still produce `4900` (or be rejected), never `1`.

---

## 4. Vulnerable implementation

`modules/10-business-logic/vulnerable.js`

```js
router.post('/api/cart/checkout', (req, res) => {
  const body = req.body || {};
  const items = Array.isArray(body.items) ? body.items : [];
  if (!items.length) return res.status(400).json({ error: 'empty_cart' });

  // BUG: client-supplied unit prices and total are trusted.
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

### Line by line

| Line | What it does | Problem |
|---|---|---|
| `body.items` | Reads the cart | Shape is not validated |
| `body.totalCents` | Reads the total | **Client-controlled price** |
| `i.unitCents` | Reads the unit price | **Client-controlled** |
| `lenientInt(i.qty)` | Parses quantity | Accepts negative/partial |
| `orders.push(order)` | Persists | The bad total is stored |

There is no catalog lookup anywhere.

---

## 5. Local demonstration

```bash
curl -s -X POST http://localhost:3000/lab/business-logic/api/cart/checkout \
  -H "Authorization: Bearer token-alice" \
  -H "Content-Type: application/json" \
  -d '{"items":[{"sku":"LAB-1","qty":1,"unitCents":1}],"totalCents":1}'
```

```http
HTTP/1.1 201 Created

{"order":{"id":103,"ownerId":10,"status":"created","totalCents":1,
"items":[{"sku":"LAB-1","qty":1,"unitCents":1}]}}
```

A 4,900-cent product is ordered for one cent.

Negative quantity:

```bash
-d '{"items":[{"sku":"LAB-1","qty":-5,"unitCents":4900}],"totalCents":-24500}'
```

The vulnerable app accepts a negative order total.

Secure app:

```http
HTTP/1.1 201 Created

{"order":{...,"totalCents":4900,"items":[{"sku":"LAB-1","qty":1,"unitCents":4900}]}}
```

---

## 6. Root cause

The server treats the client's cart as **authoritative financial data**. The catalog exists in `database/store.js` but is not used during checkout.

The client should send intent (`sku`, `qty`), and the server should compute money from trusted data.

---

## 7. Secure implementation

`modules/10-business-logic/secure.js`

```js
router.post('/api/cart/checkout', (req, res) => {
  const body = req.body || {};
  const items = Array.isArray(body.items) ? body.items : [];
  if (!items.length) return badRequest(res, 'empty_cart');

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
  req.app.locals.db.orders.push(order);
  res.status(201).json({ order });
});
```

### Why it works

- The price comes from `catalog`, never from the request.
- Quantities are integers in a bounded range.
- Unknown SKUs are rejected.
- The total is computed from normalized line items.
- The client cannot influence the amount.

### Additional e-commerce rules

- Validate discounts server-side and apply each once.
- Store amounts in integer cents.
- Define currency explicitly.
- Recompute totals at payment time (prices may change).
- Use idempotency keys to prevent duplicate orders.
- Never trust a client-side "amount" field from a payment SDK without server verification.

---

## 8. Prevention checklist

- [ ] Server owns prices, discounts, tax, and totals.
- [ ] Client sends only SKU and quantity.
- [ ] Quantities are positive integers within limits.
- [ ] Unknown SKUs are rejected.
- [ ] Totals are recomputed at checkout/payment.
- [ ] Currency and rounding are explicit.
- [ ] Tests include `unitCents: 1`, `totalCents: 0`, negative qty, huge qty.
- [ ] Payment provider amount is compared with the server total.

---

## 9. Student exercise

**Scenario:** a 4,900-cent product can be bought for one cent.

**Objective:** ignore client prices, compute from the catalog, and reject invalid quantities.

**Hints:**

1. Remove `body.totalCents` and `item.unitCents` from the calculation.
2. Look up `catalog[item.sku]`.
3. Use `strictInt` for quantity.
4. Bound quantity (1–50).
5. Add tests for one cent, negative, zero, huge, and unknown SKU.

**Expected result:**

```text
LAB-1 qty 1, client price 1     -> total 4900
LAB-1 qty -5                    -> 400
LAB-1 qty 0                     -> 400
LAB-1 qty 1000                  -> 400
UNKNOWN qty 1                   -> 400
```

**Root cause:** client-controlled financial data.

**Remediation:** server-side catalog and total computation.

**Solution:** [`exercises/solutions/intermediate.md`](../../../exercises/solutions/intermediate.md)

---

Previous: [A. Workflow bypass](a-workflow-bypass.md) · Next: [C. Role logic](c-role-logic.md).
