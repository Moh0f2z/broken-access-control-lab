# Lesson A — Workflow Bypass

**Module:** 10 · **Difficulty:** Beginner–Intermediate · **Endpoint:** `POST /lab/business-logic/api/orders/100/complete`

---

## 1. Concept from zero

An order workflow usually has stages:

```text
created -> paid -> completed
```

The client is supposed to call `pay` and then `complete`. If `complete` accepts an order in any state, the client can skip payment entirely.

This is a **workflow bypass**: a mandatory step is omitted, repeated, or performed out of order.

---

## 2. Why developers make this mistake

- The UI only shows the "Complete" button after payment.
- The endpoint was written to set a status, not to validate the transition.
- The developer assumes the client follows the sequence.
- Tests only cover the happy path.

---

## 3. Normal request and expected behavior

```http
POST /lab/business-logic/api/orders/100/pay HTTP/1.1
Authorization: Bearer token-alice
```

Expected: `200`, status `paid`.

```http
POST /lab/business-logic/api/orders/100/complete HTTP/1.1
Authorization: Bearer token-alice
```

Expected: `400` while the order is `created`. Only a `paid` order may be completed.

---

## 4. Vulnerable implementation

`modules/10-business-logic/vulnerable.js`

```js
router.post('/api/orders/:id/pay', (req, res) => {
  const order = findOrder(req.app.locals.db, req.params.id);
  if (!order) return res.status(404).json({ error: 'not_found' });
  order.status = 'paid'; // no state check, no ownership check
  res.json({ order });
});

router.post('/api/orders/:id/complete', (req, res) => {
  const order = findOrder(req.app.locals.db, req.params.id);
  if (!order) return res.status(404).json({ error: 'not_found' });
  // BUG: completion is allowed from "created", skipping payment entirely.
  order.status = 'completed';
  recordAudit(req.app.locals.db, req.userId, 'order.complete', order.id);
  res.json({ order });
});
```

### Line by line

| Line | What it does | Problem |
|---|---|---|
| `pay` sets status | No check of current state | Paying twice or paying a completed order |
| `complete` loads order | By id | Any user's order |
| `order.status = 'completed'` | Overwrites any state | **Skips paid** |
| `recordAudit` | Logs the action | Cannot undo the transition |

Two bugs coexist: no ownership check and no state validation.

---

## 5. Local demonstration

```bash
curl -s -X POST http://localhost:3000/lab/business-logic/api/orders/100/complete \
  -H "Authorization: Bearer token-alice"
```

```http
HTTP/1.1 200 OK

{"order":{"id":100,"ownerId":10,"status":"completed","totalCents":4900,...}}
```

Order 100 was `created` and is now `completed` without a payment.

Secure app:

```http
HTTP/1.1 400 Bad Request

{"error":"bad_request","message":"Cannot complete an order in state \"created\"."}
```

---

## 6. Root cause

The endpoint treats status as a field to assign, not a state machine to traverse. The rule "only paid orders may be completed" exists in the UI but not on the server.

The missing ownership check is a separate BOLA issue in the same handler.

---

## 7. Secure implementation

`modules/10-business-logic/secure.js`

```js
function ownOrder(req, res) {
  const order = findOrder(req.app.locals.db, req.params.id);
  if (!order) {
    res.status(404).json({ error: 'not_found' });
    return null;
  }
  if (order.ownerId !== req.userId && req.user.role !== 'admin') {
    forbidden(res, 'You do not own this order.');
    return null;
  }
  return order;
}

router.post('/api/orders/:id/pay', (req, res) => {
  const order = ownOrder(req, res);
  if (!order) return;
  if (order.status !== 'created') {
    return badRequest(res, `Cannot pay an order in state "${order.status}".`);
  }
  order.status = 'paid';
  res.json({ order });
});

router.post('/api/orders/:id/complete', (req, res) => {
  const order = ownOrder(req, res);
  if (!order) return;
  if (order.status !== 'paid') {
    return badRequest(res, `Cannot complete an order in state "${order.status}".`);
  }
  order.status = 'completed';
  recordAudit(req.app.locals.db, req.userId, 'order.complete', order.id);
  res.json({ order });
});
```

### Why it works

- Ownership is checked before the transition.
- `pay` accepts only `created`.
- `complete` accepts only `paid`.
- The transition is explicit and testable.
- The audit records the actor.

### State machine

```mermaid
stateDiagram-v2
    [*] --> created
    created --> paid: pay
    paid --> completed: complete
    completed --> [*]
```

Any arrow not drawn must be rejected.

---

## 8. Prevention checklist

- [ ] Define the state machine explicitly.
- [ ] Validate the current state before every transition.
- [ ] Check ownership before reading or mutating.
- [ ] Make transitions idempotent or explicitly reject repeats.
- [ ] Audit transitions.
- [ ] Test skipped, repeated, and out-of-order steps.
- [ ] Do not rely on the UI to enforce sequence.

---

## 9. Student exercise

**Scenario:** order 100 can be completed without payment.

**Objective:** require `created -> paid -> completed`, and ensure Alice cannot complete Bob's order.

**Hints:**

1. Extract an `ownOrder` helper.
2. Check `status` before each transition.
3. Return `400` for invalid states.
4. Add tests for skip, repeat, and foreign order.

**Expected result:**

```text
complete created order  -> 400
pay created order       -> 200 paid
complete paid order     -> 200 completed
complete completed      -> 400
complete Bob's order    -> 403
```

**Root cause:** status assignment without a state machine or ownership check.

**Remediation:** explicit transitions and object-level authorization.

**Solution:** [`exercises/solutions/intermediate.md`](../../../exercises/solutions/intermediate.md)

---

Next: [B. Price manipulation](b-price-manipulation.md).
