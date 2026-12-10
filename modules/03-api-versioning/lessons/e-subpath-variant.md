# Lesson E — Sub-path / Endpoint Variant

**Module:** 03 · **Difficulty:** Intermediate · **Endpoint:** `GET /lab/api-versioning/api/v5/users/:id/details`

---

## 1. Concept from zero

Developers often protect the primary endpoint and add secondary endpoints later:

```text
/api/v5/users/9           <- protected
/api/v5/users/9/details   <- added later, forgot the guard
```

The secondary endpoint returns a **superset** of the data (department, phone), so it is often more sensitive than the one that was protected.

---

## 2. Why developers make this mistake

- The details view was added by a different developer or ticket.
- The guard was copied from the primary route but omitted in the new file.
- The route is considered "part of the same resource" and assumed protected by proximity.
- There is no route inventory or test for the variant.

---

## 3. Normal request and expected behavior

```http
GET /lab/api-versioning/api/v5/users/9/details HTTP/1.1
Authorization: Bearer token-alice
```

Expected: `403`. The details of Bob's profile are not Alice's.

---

## 4. Vulnerable implementation

`modules/03-api-versioning/vulnerable.js`

```js
// E. The primary endpoint is protected, the sub-resource variant is not.
router.get('/api/v5/users/:id/details', (req, res) => {
  const user = findUser(req.app.locals.db, lenientInt(req.params.id));
  if (!user) return res.status(404).json({ error: 'not_found' });
  res.json({
    user: privateUser(user),
    details: { department: user.department, phone: user.phone }
  });
});
```

### Line by line

| Line | What it does | Problem |
|---|---|---|
| `findUser(...)` | Loads the user | Any id |
| `if (!user)` | Missing check | Not authorization |
| `res.json(...)` | Returns the profile + details | **Leak** |

There is no middleware on this route at all. Express route matching is exact, so `/api/v5/users/:id` does not also protect `/details`.

---

## 5. Local demonstration

```bash
curl -s http://localhost:3000/lab/api-versioning/api/v5/users/9/details \
  -H "Authorization: Bearer token-alice"
```

```http
HTTP/1.1 200 OK

{"user":{"id":9,"username":"bob",...},
 "details":{"department":"Sales","phone":"+1-555-0109"}}
```

Secure app: `403`.

---

## 6. Root cause

The developer assumed that protecting the parent route protects its sub-paths. It does not. Every route is an independent entry point, and a sub-path often returns more data than the parent.

This is **function-level** drift within the same version: the function "read details" has no policy.

---

## 7. Secure implementation

`modules/03-api-versioning/secure.js`

```js
router.get('/api/v5/users/:id/details', requireSelf('id'), (req, res) => {
  const user = findUser(req.app.locals.db, strictInt(req.params.id));
  if (!user) return res.status(404).json({ error: 'not_found' });
  res.json({
    user: privateUser(user),
    details: { department: user.department, phone: user.phone }
  });
});
```

### Why it works

- `requireSelf('id')` runs before the handler.
- The id is parsed strictly.
- The details payload is only reachable after the policy passes.

Better still, mount the guard on the whole resource group:

```js
const userRouter = express.Router({ mergeParams: true });
userRouter.use(requireSelf('id'));
userRouter.get('/', readProfile);
userRouter.get('/details', readDetails);
router.use('/api/v5/users/:id', userRouter);
```

Then any new sub-route inherits the guard by default.

---

## 8. Prevention checklist

- [ ] Inventory every sub-path of an object.
- [ ] Put the guard on a resource group, not only on the primary route.
- [ ] Treat a new sub-route as new attack surface.
- [ ] Test each variant with a foreign id.
- [ ] Use a router-level `requireSelf` where the path contains `:id`.
- [ ] Review "details", "export", "history", "settings", "audit" sub-paths.

---

## 9. Student exercise

**Scenario:** `/users/9` is protected, `/users/9/details` is not.

**Objective:** guard the details route and ensure future sub-routes inherit the guard.

**Hints:**

1. Add `requireSelf('id')` to the route.
2. Or create a sub-router with `mergeParams: true` and `router.use(requireSelf('id'))`.
3. Add tests for `/details` with own and foreign ids.

**Expected result:**

```text
/users/10/details as Alice -> 200
/users/9/details  as Alice -> 403
```

**Root cause:** protection applied to one route, not to the resource group.

**Remediation:** resource-level guard and tests for every variant.

**Solution:** [`exercises/solutions/intermediate.md`](../../../exercises/solutions/intermediate.md)

---

Previous: [D. Version downgrade](d-version-downgrade.md) · Next: [M. Extension routing](m-extension-routing.md).
