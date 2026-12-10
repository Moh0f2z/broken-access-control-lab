# Level 3, Chapter 14 — Quota and Rate-Limit Logic

> **Lab:** [`modules/10-business-logic`](../../modules/10-business-logic/README.md) ·
> lesson G (export quota).

## 1. Technical explanation

A quota limits how much of a resource a user may consume. A rate limit limits
how often. Both must be enforced on the server, atomically, per the correct
identity and scope. A counter that is incremented but never compared is
decoration.

## 2. Realistic scenario

A free plan allows one data export per day. The UI disables the button after the
first export, but the API increments `exportsByUser` and always returns the data.
A user calls the endpoint repeatedly and exfiltrates the entire dataset.

## 3. Vulnerable code

```js
router.post('/api/export', (req, res) => {
  const count = req.app.locals.db.exportsByUser[req.userId] || 0;

  // BUG: the limit is only a UI suggestion.
  req.app.locals.db.exportsByUser[req.userId] = count + 1;

  res.json({
    exported: true,
    exportCount: count + 1,
    data: req.app.locals.db.documents.filter((d) => d.ownerId === req.userId)
  });
});
```

## 4. Detailed code explanation

- The counter is read, incremented, and returned; no comparison to a limit.
- The data is returned on every call.
- The counter is per user but not per plan, day, or tenant.
- Concurrent requests can both read the same count and exceed the limit.
- There is no audit entry or alert for unusual export volume.

## 5. Identifying the underlying flaw

Find every limit in the product description: exports, invitations, API calls,
messages, storage, downloads. For each, locate the server-side check. If the
code only increments a counter, compare with a limit, and handle concurrency, it
is missing.

## 6. How to test locally

1. Call `POST /api/export` twice as Alice.
2. Observe that both return data and the count increases.
3. Send several concurrent exports.
4. Try as Bob and compare the counter.
5. Check whether the limit resets daily or per plan.
6. Compare with the secure app, which returns `429` after one export.

## 7. Expected application behavior

The first export succeeds; later exports return `429` with `limit` and `used`.
Concurrent requests cannot exceed the limit.

## 8. Actual vulnerable behavior

```http
POST /lab/business-logic/api/export
Authorization: Bearer token-alice
```

```http
HTTP/1.1 200 OK
{"exported":true,"exportCount":99,"data":[...]}
```

## 9. Secure implementation

```js
router.post('/api/export', (req, res) => {
  const count = req.app.locals.db.exportsByUser[req.userId] || 0;
  const limit = 1;

  if (count >= limit) {
    return res.status(429).json({ error: 'quota_exceeded', limit, used: count });
  }

  // In a real system this check-and-increment must be atomic.
  req.app.locals.db.exportsByUser[req.userId] = count + 1;
  recordAudit(req.app.locals.db, req.userId, 'export.create', count + 1);

  res.json({
    exported: true,
    exportCount: count + 1,
    data: req.app.locals.db.documents.filter((d) => d.ownerId === req.userId)
  });
});
```

Use a database counter with a conditional update or a distributed rate limiter
for multi-instance deployments.

## 10. Prevention strategies

- Define quota identity: user, tenant, plan, IP, or API key.
- Enforce the limit before doing the work.
- Make the check-and-increment atomic.
- Return `429` with retry information.
- Reset quotas deterministically (daily, monthly, billing cycle).
- Audit and alert on unusual consumption.

## 11. Knowledge questions

1. What is the difference between a quota and a rate limit?
2. Why is a UI-only limit not a control?
3. Why can concurrent requests exceed a counter?
4. What identity should an export quota use?
5. What should a `429` response tell the client?

## 12. Instructor teaching notes

Ask students to find the limit in the code. They will find the counter and the
UI; the missing comparison is the lesson. Discuss multi-instance counters and
the difference between per-user and per-tenant quotas. Suggested duration: 45
minutes.

Previous: [Chapter 13](13-double-spending.md) ·
Next: [Chapter 15 — Multi-Step Transaction Bypass](15-multi-step-transaction-bypass.md).
