# Intermediate Solutions

> Instructor material. Try the [intermediate exercises](../intermediate/README.md) first.

---

## Challenge 1 — Trailing slash

**Finding:** `/users/9` is `403`, `/users/9/` is `200`.

**Vulnerable code:**

```js
if (req.path.endsWith('/')) return next(); // skips the ownership check
```

**Why it works:** Express's default non-strict routing matches both paths for `/api/v5/users/:id`. The guard treats the slash as a reason to skip.

**Fix:**

```js
function rejectAmbiguousPath(req, res, next) {
  if (req.path.length > 1 && req.path.endsWith('/')) {
    return badRequest(res, 'Trailing slashes are not accepted.');
  }
  next();
}
router.use(rejectAmbiguousPath);
router.get('/api/v5/users/:id', requireSelf('id'), byId);
```

**Verification:**

```text
/users/9   -> 403
/users/9/  -> 400
/users/10  -> 200
/users/10/ -> 400
```

---

## Challenge 2 — API version downgrade

**Finding:** v1 returns Bob; v5 blocks him.

**Vulnerable code:**

```js
router.get('/api/v5/users/:id', (req, res) => {
  if (id !== req.userId) return forbidden(res);
  send(req, res, id);
});
router.get('/api/v1/users/:id', (req, res) => send(req, res, req.params.id));
```

**Fix:**

```js
function byId(req, res) {
  const user = findUser(req.app.locals.db, strictInt(req.params.id));
  if (!user) return notFound(res);
  res.json({ user: privateUser(user) });
}

router.get('/api/v5/users/:id', requireSelf('id'), byId);
router.get('/api/v1/users/:id', requireSelf('id'), byId);
```

**Verification:** both versions return `403` for Bob and `200` for Alice.

**Test:**

```js
test.each(['v1', 'v5'])('%s enforces ownership', async (version) => {
  const res = await get(app, `/lab/api-versioning/api/${version}/users/9`, 'alice');
  expect(res.status).toBe(403);
});
```

---

## Challenge 3 — HTTP parameter pollution

**Finding:** `?user-id=10&user-id=9` returns Bob.

**Vulnerable code:**

```js
const checked = lenientInt(firstValue(supplied)); // '10'
const target  = lenientInt(lastValue(supplied));  // '9'
```

**Fix:**

```js
function rejectDuplicateQuery(...names) {
  return (req, res, next) => {
    for (const name of names) {
      if (Array.isArray(req.query[name])) {
        return badRequest(res, `Duplicate query parameter: ${name}`);
      }
    }
    next();
  };
}

router.use(rejectDuplicateQuery('user-id'));
router.get('/api/user', (req, res) => {
  const supplied = req.query['user-id'];
  if (supplied !== undefined) {
    const id = strictInt(supplied);
    if (Number.isNaN(id)) return badRequest(res);
    if (id !== req.userId && req.user.role !== 'admin') return forbidden(res);
  }
  res.json({ user: privateUser(findUser(req.app.locals.db, req.userId)) });
});
```

**Verification:**

```text
?user-id=10               -> 200 Alice
?user-id=9                -> 403
?user-id=10&user-id=9     -> 400
?user-id=9&user-id=10     -> 400
```

---

## Challenge 4 — Details sub-path

**Finding:** `/api/v5/users/9/details` returns Bob's phone and department.

**Vulnerable code:**

```js
router.get('/api/v5/users/:id/details', (req, res) => {
  const user = findUser(db, req.params.id);
  res.json({ user: privateUser(user), details: { phone: user.phone, department: user.department } });
});
```

**Fix (route-level):**

```js
router.get('/api/v5/users/:id/details', requireSelf('id'), (req, res) => {
  const user = findUser(req.app.locals.db, strictInt(req.params.id));
  if (!user) return notFound(res);
  res.json({ user: privateUser(user), details: { phone: user.phone, department: user.department } });
});
```

**Fix (resource-group level, preferred):**

```js
const userRouter = express.Router({ mergeParams: true });
userRouter.use(requireSelf('id'));
userRouter.get('/', readProfile);
userRouter.get('/details', readDetails);
router.use('/api/v5/users/:id', userRouter);
```

**Verification:** `/users/10/details` → `200`; `/users/9/details` → `403`.

---

## Challenge 5 — Price manipulation

**Finding:** a 4,900-cent product is ordered for one cent.

**Vulnerable code:**

```js
const totalCents = lenientInt(body.totalCents);
items: items.map((i) => ({ sku: i.sku, qty: lenientInt(i.qty), unitCents: lenientInt(i.unitCents) }))
```

**Fix:**

```js
let totalCents = 0;
const normalized = [];
for (const item of items) {
  const qty = strictInt(item.qty);
  if (Number.isNaN(qty) || qty < 1 || qty > 50) return badRequest(res);
  const product = req.app.locals.db.catalog[item.sku];
  if (!product) return badRequest(res, 'Unknown SKU');
  totalCents += product.priceCents * qty;
  normalized.push({ sku: item.sku, qty, unitCents: product.priceCents });
}
```

**Verification:**

```text
client total 1, unit 1  -> server total 4900
qty -5                  -> 400
qty 0                   -> 400
qty 1000                -> 400
unknown SKU             -> 400
```

**Test:**

```js
test('client price is ignored', async () => {
  const res = await post(app, '/lab/business-logic/api/cart/checkout', 'alice', {
    items: [{ sku: 'LAB-1', qty: 1, unitCents: 1 }],
    totalCents: 1
  });
  expect(res.body.order.totalCents).toBe(4900);
});
```

---

## Challenge 6 — Approve a draft

**Finding:** document 7 (`draft`) becomes `approved`.

**Vulnerable code:**

```js
document.status = 'approved'; // any state
```

**Fix:**

```js
if (document.ownerId !== req.userId && req.user.role !== 'admin') return forbidden(res);
if (document.status !== 'pending') {
  return badRequest(res, `Cannot approve a document in state "${document.status}".`);
}
document.status = 'approved';
```

**Verification:**

```text
Alice approves doc 7 (draft)  -> 400
Alice approves doc 8 (Bob's)  -> 403
Bob approves doc 8 (pending)  -> 200
Bob approves doc 8 again      -> 400
```

---

## Grader checklist

- [ ] The student can explain the difference between the guard's view and the handler's view.
- [ ] The fix rejects or normalizes the ambiguous input.
- [ ] Ownership is checked on the resolved object.
- [ ] The business rule is enforced server-side.
- [ ] Tests cover negative and boundary cases.
