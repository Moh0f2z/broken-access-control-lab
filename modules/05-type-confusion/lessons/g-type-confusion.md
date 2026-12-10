# Lesson G — Type Confusion

**Module:** 05 · **Difficulty:** Intermediate · **Endpoint:** `GET /lab/type-confusion/api/v5/users/9abc`

---

## 1. Concept from zero

JavaScript converts types eagerly:

```js
parseInt('9abc', 10)   // 9
parseInt('09', 10)     // 9
Number('9abc')         // NaN
9 == '9'               // true
[9] == 9               // true
```

An identifier that is a number in the database can arrive as any string. If the guard and the lookup use different conversions, a malformed id can address a real record.

This lesson combines two realistic mistakes:

1. a route that only matches digits for the guarded version,
2. a catch-all fallback route with no guard that uses `parseInt`.

---

## 2. Why developers make this mistake

- A regex route `:id(\\d+)` is added for validation, but a generic `/:id` route remains for "compatibility".
- The fallback calls `parseInt` to be forgiving.
- The guard is attached only to the regex route.
- The developer assumes malformed ids will 404.

---

## 3. Normal request and expected behavior

```http
GET /lab/type-confusion/api/v5/users/9 HTTP/1.1
Authorization: Bearer token-alice
```

Expected: `403` (Bob).

```http
GET /lab/type-confusion/api/v5/users/9abc HTTP/1.1
Authorization: Bearer token-alice
```

Expected: `400` (malformed id). It must not resolve to user 9.

---

## 4. Vulnerable implementation

`modules/05-type-confusion/vulnerable.js`

```js
// Guarded numeric route
router.get('/api/v5/users/:id(\\d+)', (req, res) => {
  const id = lenientInt(req.params.id);
  if (id !== req.userId && req.user.role !== 'admin') {
    return res.status(403).json({ error: 'forbidden', route: 'numeric' });
  }
  send(req, res, id);
});

// Unguarded fallback for "non-numeric" ids
router.get('/api/v5/users/:id', (req, res) => {
  send(req, res, lenientInt(req.params.id));
});
```

### Line by line

| Line | What it does | Problem |
|---|---|---|
| `:id(\\d+)` | Matches only digits | `9abc` does not match |
| guard | Checks ownership | Only for the numeric route |
| fallback `:id` | Matches anything | **No guard** |
| `lenientInt('9abc')` | Returns `9` | **Resolves Bob** |
| `send(...)` | Returns the record | Leak |

The router's validation and the parser's conversion disagree. The attacker uses a string that fails validation but converts to a valid id.

---

## 5. Local demonstration

```bash
# Guarded
curl -s -i http://localhost:3000/lab/type-confusion/api/v5/users/9 \
  -H "Authorization: Bearer token-alice"

# Fallback
curl -s -i http://localhost:3000/lab/type-confusion/api/v5/users/9abc \
  -H "Authorization: Bearer token-alice"
```

```http
HTTP/1.1 403 Forbidden
{"error":"forbidden","route":"numeric"}

HTTP/1.1 200 OK
{"user":{"id":9,"username":"bob","name":"Bob User",...}}
```

Secure app: `400` for `9abc`.

---

## 6. Root cause

Two parsers with different acceptance rules:

- the router accepts only `^\d+$`,
- the fallback accepts anything and `parseInt` extracts a prefix.

The authorization decision was attached to the **route pattern**, not to the **object access**. The fallback route is a second door.

This is a general pattern:

- regex route + catch-all,
- typed parameter + string fallback,
- strict validator + lenient controller,
- one framework version + a legacy middleware.

---

## 7. Secure implementation

`modules/05-type-confusion/secure.js`

```js
function byId(req, res) {
  const user = findUser(req.app.locals.db, strictInt(req.params.id));
  if (!user) return res.status(404).json({ error: 'not_found' });
  res.json({ user: privateUser(user) });
}

router.get('/api/v5/users/:id', requireSelf('id'), byId);
router.get('/api/v5/prefix/users/:id', requireSelf('id'), byId);
```

`strictInt`:

```js
function strictInt(value) {
  if (typeof value === 'number' && Number.isInteger(value)) return value;
  if (typeof value === 'string' && /^\d+$/.test(value)) return Number(value);
  return NaN;
}
```

### Why it works

- There is **one** route, not a guarded route plus a fallback.
- `strictInt('9abc')` is `NaN`, so `requireSelf` returns `400`.
- The guard and the handler use the same parser.
- The route pattern is not the policy; the guard is.

If you must keep a fallback, it must call the same `requireSelf` and the same strict parser.

---

## 8. Prevention checklist

- [ ] Remove unguarded catch-all routes.
- [ ] Use one strict parser everywhere.
- [ ] Do not rely on a route regex as authorization.
- [ ] Reject partial numeric strings.
- [ ] Test `9abc`, `09`, `9.0`, `9e0`, `+9`, ` 9`, `9%20`.
- [ ] Ensure fallback routes share the guard.
- [ ] Add a route inventory test.

---

## 9. Student exercise

**Scenario:** `/users/9` is blocked, `/users/9abc` returns Bob.

**Objective:** make malformed ids return `400` and remove the unguarded fallback.

**Hints:**

1. Delete the catch-all route.
2. Use `strictInt` in the guard and the handler.
3. Keep one route with `requireSelf`.
4. Add tests for `9`, `9abc`, `09`, `10`.

**Expected result:**

```text
/users/10    -> 200
/users/9     -> 403
/users/9abc  -> 400
/users/09    -> 400
```

**Root cause:** the route regex and the parser accepted different inputs.

**Remediation:** one route, one strict parser, one guard.

**Solution:** [`exercises/solutions/advanced.md`](../../../exercises/solutions/advanced.md)

---

Next: [H. Alternate ID representations](h-alternate-ids.md).
