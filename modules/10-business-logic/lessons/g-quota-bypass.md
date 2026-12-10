# Lesson G — Limit and Quota Bypass

**Module:** 10 · **Difficulty:** Intermediate–Advanced · **Endpoint:** `POST /lab/business-logic/api/export`

---

## 1. Concept from zero

A quota is a rule such as "one export per day". It must be enforced where the resource is consumed: on the server, atomically, per account.

Common failures:

- the limit is only a disabled button in the UI,
- the counter is stored client-side,
- the check and increment are separated by an `await`,
- the counter is per process, not per account,
- a second endpoint or API version has no limit,
- the limit resets when the user clears cookies.

The lab's vulnerable endpoint simply never enforces the limit.

---

## 2. Why developers make this mistake

- The UI disables the button after one export.
- The backend tracks a count "for analytics" but does not reject.
- The developer assumes the client is honest.
- Tests only call the endpoint once.

---

## 3. Normal request and expected behavior

```http
POST /lab/business-logic/api/export HTTP/1.1
Authorization: Bearer token-alice
```

First call: `200`.
Second call: `429 Too Many Requests` (or `403`) with a quota error.

---

## 4. Vulnerable implementation

`modules/10-business-logic/vulnerable.js`

```js
router.post('/api/export', (req, res) => {
  const count = req.app.locals.db.exportsByUser[req.userId] || 0;
  // BUG: the limit is only a UI suggestion; the API never enforces it.
  req.app.locals.db.exportsByUser[req.userId] = count + 1;
  res.json({
    exported: true,
    exportCount: count + 1,
    data: req.app.locals.db.documents.filter((d) => d.ownerId === req.userId)
  });
});
```

### Line by line

| Line | What it does | Problem |
|---|---|---|
| `count = ... || 0` | Reads the counter | Fine |
| *missing* | — | **No limit check** |
| `count + 1` | Increments | The count grows without bound |
| `res.json(...)` | Returns the export | Every call succeeds |

The server has all the information needed to enforce the limit; it simply does not.

---

## 5. Local demonstration

```bash
for i in 1 2 3; do
  curl -s -o /dev/null -w "export $i: %{http_code}\n" \
    -X POST http://localhost:3000/lab/business-logic/api/export \
    -H "Authorization: Bearer token-alice"
done
```

```text
export 1: 200
export 2: 200
export 3: 200
```

Secure app:

```text
export 1: 200
export 2: 429
export 3: 429
```

---

## 6. Root cause

The limit is a **client-side suggestion**, not a server-side invariant. The server tracks usage but does not deny.

A concurrent variant is also common:

```js
const count = getCount(userId);
await delay(20);          // race window
if (count >= limit) deny;
setCount(userId, count + 1);
```

Several concurrent requests all read the same count and all pass. The fix is the same as the wallet race: make the check-and-increment atomic.

---

## 7. Secure implementation

`modules/10-business-logic/secure.js`

```js
router.post('/api/export', (req, res) => {
  const count = req.app.locals.db.exportsByUser[req.userId] || 0;
  if (count >= 1) {
    return res.status(429).json({ error: 'quota_exceeded', limit: 1, used: count });
  }
  req.app.locals.db.exportsByUser[req.userId] = count + 1;
  res.json({
    exported: true,
    exportCount: count + 1,
    data: req.app.locals.db.documents.filter((d) => d.ownerId === req.userId)
  });
});
```

### Why it works

- The limit is enforced on the server.
- The check and increment are synchronous (atomic in a single Node process).
- The caller receives a clear `429`.
- The data is filtered by the caller.

### Production considerations

- Store counters in a shared store (Redis/DB), not process memory.
- Use an atomic increment with a limit:

```text
INCR key
if result > limit:
    DECR key
    deny
```

or a conditional update:

```sql
UPDATE quotas
SET used = used + 1
WHERE user_id = ? AND used < ?;
```

- Set an expiry for daily/monthly windows.
- Apply the limit to **every** endpoint that consumes the resource.
- Return `429` with `Retry-After`.
- Audit quota denials.
- Do not let a second API version bypass the limit.
- Do not trust a client-provided user id for the counter key.

---

## 8. Prevention checklist

- [ ] Enforce quotas on the server.
- [ ] Key the counter to the authenticated user/tenant.
- [ ] Make check-and-increment atomic.
- [ ] Use a shared store in multi-process deployments.
- [ ] Apply the same limit to every route/version.
- [ ] Return `429` and `Retry-After`.
- [ ] Test repeated and concurrent requests.
- [ ] Reset windows explicitly and audit.

---

## 9. Student exercise

**Scenario:** the export endpoint always succeeds.

**Objective:** allow one export per user, return `429` afterwards, and make the limit safe under concurrency.

**Hints:**

1. Check `count >= 1` before exporting.
2. Increment only after the check.
3. Avoid `await` between check and increment.
4. For a shared store, use an atomic increment.
5. Add tests for two sequential calls and five concurrent calls.

**Expected result:**

```text
first export        -> 200
second export       -> 429
five concurrent     -> one 200, four 429
```

**Root cause:** the quota was never enforced server-side.

**Remediation:** atomic server-side quota enforcement.

**Solution:** [`exercises/solutions/advanced.md`](../../../exercises/solutions/advanced.md)

---

Previous: [F. State machine](f-state-machine.md) · Module index: [10](../README.md).
