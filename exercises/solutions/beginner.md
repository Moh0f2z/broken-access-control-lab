# Beginner Solutions

> Instructor material. Try the [beginner exercises](../beginner/README.md) first.

---

## Challenge 1 — Read another user's profile

**Finding:** `GET /lab/basic-idor/api/v5/users/9` returns Bob (200) to Alice.

**Vulnerable line:**

```js
router.get('/api/v5/users/:id', (req, res) => {
  const user = findUser(req.app.locals.db, id);
  res.json({ user: privateUser(user) }); // no ownership comparison
});
```

**Fix:**

```js
router.get('/api/v5/users/:id', requireSelf('id'), (req, res) => {
  const user = findUser(req.app.locals.db, strictInt(req.params.id));
  if (!user) return res.status(404).json({ error: 'not_found' });
  res.json({ user: privateUser(user) });
});
```

**Verification:**

```bash
curl -s -o /dev/null -w "%{http_code}\n" \
  http://localhost:3000/lab/basic-idor/api/v5/users/9 \
  -H "Authorization: Bearer token-alice"
# 403

curl -s -o /dev/null -w "%{http_code}\n" \
  http://localhost:3000/lab/basic-idor/api/v5/users/10 \
  -H "Authorization: Bearer token-alice"
# 200
```

**Test:**

```js
test('Alice cannot read Bob', async () => {
  const res = await get(app, '/lab/basic-idor/api/v5/users/9', 'alice');
  expect(res.status).toBe(403);
});
```

---

## Challenge 2 — Query identity

**Finding:** `?user_id=9` returns Bob's mailbox.

**Vulnerable line:**

```js
const ownerId = lenientInt(firstValue(req.query.user_id) ?? req.userId);
```

**Fix:**

```js
router.get('/api/messages', (req, res) => {
  const messages = req.app.locals.db.messages.filter((m) => m.ownerId === req.userId);
  res.json({ ownerId: req.userId, messages });
});
```

If support staff need a target view, add a separate privileged route:

```js
router.get('/api/admin/users/:id/messages', requireAdmin, (req, res) => {
  const id = strictInt(req.params.id);
  const messages = req.app.locals.db.messages.filter((m) => m.ownerId === id);
  res.json({ ownerId: id, messages });
});
```

**Verification:** the response's `ownerId` must be `10` even when `?user_id=9` is supplied.

---

## Challenge 3 — HTTP method switching

**Finding:** `POST /lab/method-bypass/users/delete/9` deletes Bob.

**Vulnerable code:**

```js
router.get('/users/delete/:id', getGuard, deleteUser);
router.post('/users/delete/:id', deleteUser);   // no guard
router.put('/users/delete/:id', deleteUser);    // no guard
router.delete('/api/users/:id', deleteUser);    // no guard
```

**Fix:**

```js
router.get('/users/delete/:id', requireSelf('id'), deleteUser);
router.post('/users/delete/:id', requireSelf('id'), deleteUser);
router.put('/users/delete/:id', requireSelf('id'), deleteUser);
router.delete('/api/users/:id', requireSelf('id'), deleteUser);
```

Better: remove the `GET`/`POST`/`PUT` variants and keep a single `DELETE` route.

**Verification:** all four methods return `403`, and `app.locals.db.users` still contains id 9.

---

## Challenge 4 — Admin case bypass

**Finding:** `GET /lab/mflac/ADMIN/profile` returns admin settings.

**Vulnerable code:**

```js
if (req.path.startsWith('/admin')) { /* role check */ }
router.get('/admin/profile', handler);
```

**Fix:**

```js
const router = express.Router({ caseSensitive: true });
router.use(requireAuth);

router.get('/admin/profile', requireAdmin, (req, res) => {
  res.json({ area: 'admin', settings: req.app.locals.db.adminSettings });
});
```

**Verification:**

```text
/admin/profile  as Alice   -> 403
/ADMIN/profile  as Alice   -> 404
/admin/profile  as Charlie -> 200
```

**Test:**

```js
test('uppercase admin path is not a bypass', async () => {
  const res = await get(app, '/lab/mflac/ADMIN/profile', 'alice');
  expect(res.status).toBe(404);
});
```

---

## Challenge 5 — Nested project

**Finding:** `GET /lab/basic-idor/api/users/10/projects/5` returns Bob's project.

**Vulnerable code:**

```js
if (uid !== req.userId) return forbidden(res);
const project = findProject(db, pid);
res.json({ project });
```

**Fix:**

```js
const project = findProject(req.app.locals.db, pid);
if (!project) return notFound(res);
if (project.ownerId !== uid && req.user.role !== 'admin') {
  return forbidden(res, 'Project does not belong to this user.');
}
res.json({ project });
```

**Verification:**

```text
/users/10/projects/6 as Alice -> 200
/users/10/projects/5 as Alice -> 403
/users/9/projects/5  as Bob   -> 200
```

---

## Grader checklist

- [ ] Each finding is reproduced with a request and a status code.
- [ ] The root cause is identified at a specific line.
- [ ] The fix denies the foreign request and allows the owner.
- [ ] A regression test fails on the vulnerable version and passes on the fixed one.
- [ ] The explanation distinguishes authentication from authorization.
