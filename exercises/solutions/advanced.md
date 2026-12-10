# Advanced Solutions

> Instructor material. Try the [advanced exercises](../advanced/README.md) first.

---

## Challenge 1 — Double slash

**Finding:** `/double/users//9` bypasses the WAF and reaches Bob.

**Vulnerable code:**

```js
function doubleSlashWaf(req, res, next) {
  const m = req.url.match(/^\/api\/v5\/double\/users\/(\d+)\/?$/); // clean form only
  if (m && Number(m[1]) !== req.userId) return forbidden(res);
  next();
}
function collapseSlashes(req, res, next) {
  req.url = req.url.replace(/\/{2,}/g, '/');
  delete req._parsedUrl;
  next();
}
```

**Fix:**

```js
router.use((req, res, next) => {
  if (req.url.includes('//')) {
    return badRequest(res, 'Duplicate slashes are not accepted.');
  }
  next();
});
router.get('/api/v5/double/users/:id', requireSelf('id'), byId);
```

**Why it works:** the ambiguous form is rejected before routing; there is no normalizer between the guard and the handler.

**Verification:** `//9` → `400`; `/9` → `403`; `/10` → `200`.

---

## Challenge 2 — Encoded separators

**Finding:** `users%252f9` decodes twice and resolves to Bob.

**Vulnerable code:**

```js
let value = req.params[0];
for (let i = 0; i < 2; i++) value = decodeURIComponent(value);
const match = value.match(/users\/(\d+)/);
send(req, res, lenientInt(match[1]));
```

**Fix:**

```js
router.use((req, res, next) => {
  if (/%2f|%252f|%5c|%255c/i.test(req.url)) {
    return badRequest(res, 'Encoded path separators are not accepted.');
  }
  next();
});
router.get('/api/v5/resolve/:id', requireSelf('id'), byId);
```

**Why it works:** single decode (by the framework), no wildcard re-parsing, explicit rejection.

**Verification:** `%2f` and `%252f` → `400`; `/10` → `200`; `/9` → `403`.

**Test:**

```js
test.each(['%2f', '%252f'])('encoded separator %s is rejected', async (enc) => {
  const res = await get(app, `/lab/path-normalization/api/v5/resolve/users${enc}9`, 'alice');
  expect(res.status).toBe(400);
});
```

---

## Challenge 3 — Duplicate JSON keys

**Finding:** `{"user_id":10,"user_id":9}` returns Bob.

**Vulnerable code:**

```js
const first = raw.match(/"user_id"\s*:\s*"?(\d+)"?/); // 10
const checked = Number(first[1]);
const id = lenientInt(req.body.user_id);              // 9
```

**Fix:**

```js
app.use(express.json({
  verify: (req, res, buf) => { req.rawBody = buf.toString('utf8'); }
}));

function rejectDuplicateJsonKeys(...keys) {
  return (req, res, next) => {
    if (!req.rawBody) return next();
    for (const key of keys) {
      const matches = req.rawBody.match(new RegExp(`"${key}"\\s*:`, 'g')) || [];
      if (matches.length > 1) return badRequest(res, `Duplicate JSON key: ${key}`);
    }
    next();
  };
}

router.post('/api/get_profile', rejectDuplicateJsonKeys('user_id'), (req, res) => {
  const id = strictInt(req.body.user_id);
  if (Number.isNaN(id)) return badRequest(res);
  if (id !== req.userId && req.user.role !== 'admin') return forbidden(res);
  res.json({ user: privateUser(findUser(req.app.locals.db, id)) });
});
```

**Why it works:** the duplicate is rejected before any decision; the parsed object is the only source of truth.

**Verification:** duplicate → `400`; `{"user_id":10}` → `200`; `{"user_id":9}` → `403`.

**Production note:** use a JSON parser that reports duplicate keys rather than a regex counter.

---

## Challenge 4 — Wallet race

**Finding:** five concurrent 6,000-cent redemptions leave the wallet at `-20000`.

**Vulnerable code:**

```js
if (wallet.balanceCents < amount) return insufficient();
await delay(40);                 // race window
wallet.balanceCents -= amount;
```

**Fix (single process):**

```js
if (wallet.balanceCents < amount) return insufficient();
wallet.balanceCents -= amount;   // no await between check and debit
```

**Fix (database):**

```sql
UPDATE wallets
SET balance_cents = balance_cents - ?
WHERE user_id = ? AND balance_cents >= ?;
```

Check the affected row count; `0` means insufficient funds.

**Fix (transaction):**

```sql
BEGIN;
SELECT balance_cents FROM wallets WHERE user_id = ? FOR UPDATE;
UPDATE wallets SET balance_cents = balance_cents - ? WHERE user_id = ?;
COMMIT;
```

**Test:**

```js
test('concurrent redemptions cannot double-spend', async () => {
  const results = await Promise.all(
    Array.from({ length: 5 }, () =>
      post(app, '/lab/business-logic/api/wallet/redeem', 'alice', { amountCents: 6000 })
    )
  );
  expect(results.filter((r) => r.status === 200)).toHaveLength(1);
  const wallet = await get(app, '/lab/business-logic/api/wallet', 'alice');
  expect(wallet.body.wallet.balanceCents).toBe(4000);
});
```

**Verification:** one `200`, four `400`, balance `4000`.

---

## Challenge 5 — Gateway identity

**Finding:** `X-User-Id: 9` returns Bob.

**Vulnerable code:**

```js
const headerId = req.headers['x-user-id'];
const id = headerId ? lenientInt(headerId) : req.userId;
```

**Fix:**

```js
router.get('/api/gateway/profile', (req, res) => {
  if (req.headers['x-user-id']) {
    return badRequest(res, 'Identity headers are not accepted from clients.');
  }
  const user = findUser(req.app.locals.db, req.userId);
  res.json({ user: privateUser(user), identitySource: 'session' });
});
```

**Production design:**

```text
X-User-Id: 10
X-User-Timestamp: 1700000000
X-User-Signature: HMAC-SHA256(secret, `${userId}.${timestamp}.${method}.${path}`)
```

The service verifies the HMAC, the timestamp window, and the audience, and rejects unsigned headers. Prefer mTLS between gateway and service.

**Verification:** header → `400`; no header → `200` Alice.

---

## Challenge 6 — Report aggregation

**Finding:** report 1 returns 3 projects and 10 users.

**Vulnerable code:**

```js
res.json({
  report,
  projects: req.app.locals.db.projects,          // all
  users: req.app.locals.db.users.map(privateUser) // all
});
```

**Fix:**

```js
const scopedProjects = req.app.locals.db.projects.filter(
  (p) => p.ownerId === req.userId || req.user.role === 'admin'
);
const scopedUsers = req.user.role === 'admin'
  ? req.app.locals.db.users.map(privateUser)
  : [privateUser(req.user)];

res.json({ report, projects: scopedProjects, users: scopedUsers });
```

**Stronger fix (repository):**

```js
function listProjectsFor(db, user) {
  if (user.role === 'admin') return db.projects;
  return db.projects.filter((p) => p.ownerId === user.id);
}
```

**Test:**

```js
test('report is scoped to the owner', async () => {
  const res = await get(app, '/lab/advanced/api/reports/1', 'alice');
  expect(res.body.projects).toHaveLength(1);
  expect(res.body.projects[0].ownerId).toBe(10);
  expect(res.body.users).toHaveLength(1);
  expect(res.body.users[0].id).toBe(10);
});
```

**Verification:** Alice sees 1 project and 1 user; report 2 is `403`.

---

## Capstone rubric

| Criterion | Excellent | Adequate | Missing |
|---|---|---|---|
| Identity | resolved once from a verified session | resolved once, but header fallback | client-supplied identity |
| Canonicalization | rejects/normalizes all ambiguous paths | handles common cases | none |
| Object-level | centralized owner helper, query-scoped | per-handler checks | partial |
| Function-level | handler-level role/permission checks | some routes | prefix-only |
| Business rules | explicit state machine, server prices | partial | client-trusted |
| Concurrency | atomic updates/idempotency | single-process only | non-atomic |
| Auditing | allow/deny with actor and target | mutations only | none |
| Tests | negative tests per route | some | happy path only |

A passing capstone demonstrates at least one failing test on the vulnerable app and one passing test on the secure app for each control.
