# Lesson R — Object-Level Authorization Through an Extra Parameter

**Module:** 01 · **Difficulty:** Beginner–Intermediate · **Endpoint:** `GET /lab/basic-idor/api/messages?user_id=9`

---

## 1. Concept from zero

Some endpoints are described as "my messages", "my orders", or "my documents". The identity is supposed to come from the session:

```http
GET /api/messages
Authorization: Bearer token-alice
```

If the endpoint also accepts `?user_id=`, it has created a second, client-controlled source of identity. The handler must ignore or validate it. Trusting it turns a personal endpoint into a read-any-account endpoint.

This is sometimes called **identity parameter injection** or **client-controlled identity**. It is a close cousin of BOLA: the object is a collection, and the selector is the victim's id.

---

## 2. Why developers make this mistake

- A shared handler serves both "my messages" and "messages for user X" (support/admin view).
- The UI passes `user_id` for convenience and the backend assumes it matches the session.
- The code was migrated from a version where the id came from a trusted internal caller.
- The developer validates that `user_id` is numeric, but not that it equals the session user.

---

## 3. Normal request and expected behavior

```http
GET /lab/basic-idor/api/messages HTTP/1.1
Authorization: Bearer token-alice
```

Expected: messages with `ownerId: 10`.

```http
GET /lab/basic-idor/api/messages?user_id=9 HTTP/1.1
Authorization: Bearer token-alice
```

Expected: either ignore the parameter (return Alice's messages) or `403`. It must not return Bob's messages.

---

## 4. Vulnerable implementation

`modules/01-basic-idor/vulnerable.js`

```js
router.get('/api/messages', (req, res) => {
  const ownerId = lenientInt(firstValue(req.query.user_id) ?? req.userId);
  const messages = req.app.locals.db.messages.filter((m) => m.ownerId === ownerId);
  res.json({ ownerId, messages });
});
```

### Line by line

| Line | What it does | Problem |
|---|---|---|
| `req.query.user_id` | Reads a client-supplied identity | **Attacker controls the subject** |
| `?? req.userId` | Falls back to the session | Only when the parameter is absent |
| `lenientInt(...)` | Parses the value | Accepts `9abc` |
| `.filter(m => m.ownerId === ownerId)` | Returns that user's messages | **The leak** |

The handler never asks whether the caller may read that mailbox.

---

## 5. Local demonstration

```bash
curl -s "http://localhost:3000/lab/basic-idor/api/messages?user_id=9" \
  -H "Authorization: Bearer token-alice"
```

```http
HTTP/1.1 200 OK

{"ownerId":9,"messages":[
  {"id":3,"ownerId":9,"from":"alice","subject":"Re: Project kickoff",...},
  {"id":4,"ownerId":9,"from":"dana","subject":"Invoice question",...}
]}
```

Secure app:

```bash
curl -s "http://localhost:3001/lab/basic-idor/api/messages?user_id=9" \
  -H "Authorization: Bearer token-alice"
```

```http
HTTP/1.1 200 OK

{"ownerId":10,"messages":[{"id":1,...},{"id":2,...}]}
```

The secure app ignores the parameter and returns Alice's mailbox.

---

## 6. Root cause

The endpoint has **two identity sources** and the untrusted one wins. The authorization policy (if any) is applied to the session, but the data query is applied to the parameter.

General rule: an endpoint may accept a target identity only if it explicitly authorizes the caller to act on that target. "My messages" has no target; it has only the caller.

---

## 7. Secure implementation

`modules/01-basic-idor/secure.js`

```js
router.get('/api/messages', (req, res) => {
  // ignore any client-supplied user_id; resolve identity from the session only
  const messages = req.app.locals.db.messages.filter((m) => m.ownerId === req.userId);
  res.json({ ownerId: req.userId, messages });
});
```

### If a target parameter is genuinely required

For an admin/support view, separate the route and authorize it explicitly:

```js
router.get('/api/admin/users/:id/messages', requireAdmin, (req, res) => {
  const id = strictInt(req.params.id);
  const messages = req.app.locals.db.messages.filter((m) => m.ownerId === id);
  res.json({ ownerId: id, messages });
});
```

Now the target is in the path, the route is visibly privileged, and the policy is attached to it. Do not overload the personal endpoint.

---

## 8. Prevention checklist

- [ ] Use `req.userId` for "my" resources.
- [ ] Do not accept identity from query/body for personal endpoints.
- [ ] If a target is required, authorize it explicitly and use a separate privileged route.
- [ ] Reject or ignore unexpected identity parameters.
- [ ] Log when a client supplies an identity field on a personal route.
- [ ] Test `?user_id=other` and confirm it does not change the result.

---

## 9. Student exercise

**Scenario:** Alice can read Bob's inbox by adding `?user_id=9`.

**Objective:** make the endpoint always return the caller's messages, regardless of the query string. Then add a separate admin route for support staff.

**Hints:**

1. Delete the query read entirely.
2. Filter by `req.userId`.
3. For the admin route, use `requireAdmin` and a path parameter.
4. Add tests for Alice, Bob, and Charlie.

**Expected result:**

```text
GET /api/messages?user_id=9 as Alice -> ownerId 10
GET /api/messages as Bob              -> ownerId 9
GET /api/admin/users/9/messages as Alice   -> 403
GET /api/admin/users/9/messages as Charlie -> 200
```

**Root cause:** client-controlled identity overriding the session.

**Remediation:** resolve the subject from the session; authorize any explicit target on a privileged route.

**Solution:** [`exercises/solutions/beginner.md`](../../../exercises/solutions/beginner.md)

---

Previous: [F. Multi-ID](f-multi-id.md) · Next: [S. Nested resources](s-nested-resources.md).
