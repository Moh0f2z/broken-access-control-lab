# Lesson C — Double Slash / Obfuscated Paths

**Module:** 02 · **Difficulty:** Intermediate · **Endpoint:** `GET /lab/path-normalization/api/v5/double/users//9`

---

## 1. Concept from zero

A URL with a duplicate slash looks wrong but is still valid:

```text
/api/v5/double/users//9
```

Different components disagree about what it means:

- a WAF may match the literal string and see an unknown path,
- a proxy may collapse `//` to `/`,
- Express's router may not match `:id` until the path is normalized.

The vulnerability appears when the WAF makes an **allow** decision on the messy form and a normalizer later creates the clean form that reaches the handler.

---

## 2. Why developers make this mistake

- The WAF/guard uses a regex on the raw URL.
- A separate middleware "cleans up" the URL for routing.
- The cleanup runs **after** the guard.
- The team treats the WAF as the authorization layer.

This is realistic: edge rules and origin normalization are often maintained by different people.

---

## 3. Normal request and expected behavior

```http
GET /lab/path-normalization/api/v5/double/users/9 HTTP/1.1
Authorization: Bearer token-alice
```

Expected: `403` (Bob's record).

```http
GET /lab/path-normalization/api/v5/double/users//9 HTTP/1.1
Authorization: Bearer token-alice
```

Expected: `400` (non-canonical) or `403`. It must not return Bob.

---

## 4. Vulnerable implementation

`modules/02-path-normalization/vulnerable.js`

```js
function doubleSlashWaf(req, res, next) {
  const m = req.url.match(/^\/api\/v5\/double\/users\/(\d+)\/?$/);
  if (m && Number(m[1]) !== req.userId && req.user.role !== 'admin') {
    return res.status(403).json({ error: 'forbidden', by: 'waf' });
  }
  next();
}

function collapseSlashes(req, res, next) {
  req.url = req.url.replace(/\/{2,}/g, '/');
  delete req._parsedUrl; // Express caches the parsed URL
  next();
}

router.use(doubleSlashWaf);
router.use(collapseSlashes);

router.get('/api/v5/double/users/:id', (req, res) => {
  sendUser(req, res, lenientInt(req.params.id));
});
```

### Line by line

| Line | What it does | Problem |
|---|---|---|
| `req.url.match(/...(\d+)\/?$/)` | Matches only the clean form | `//9` does not match |
| `if (m && ...)` | Blocks the clean foreign id | The messy form is not blocked |
| `collapseSlashes` | Rewrites `//` to `/` | **Creates the clean form** |
| `delete req._parsedUrl` | Clears Express's URL cache | Required after rewriting |
| `router.get(...)` | Matches the collapsed path | **Handler runs without a guard** |

The WAF's regex and the router's normalization implement different languages.

> Express caches the parsed URL. Rewriting `req.url` without deleting `req._parsedUrl` can leave the router matching the old path. The `delete` is a real implementation detail, not a lab trick.

---

## 5. Local demonstration

```bash
# Clean form -> WAF blocks
curl -s -i http://localhost:3000/lab/path-normalization/api/v5/double/users/9 \
  -H "Authorization: Bearer token-alice"

# Messy form -> WAF misses, normalizer collapses, handler returns Bob
curl -s -i http://localhost:3000/lab/path-normalization/api/v5/double/users//9 \
  -H "Authorization: Bearer token-alice"
```

```http
HTTP/1.1 200 OK

{"user":{"id":9,"username":"bob","name":"Bob User","email":"bob@example.test",...}}
```

Secure app:

```http
HTTP/1.1 400 Bad Request

{"error":"bad_request","message":"Duplicate slashes are not accepted."}
```

---

## 6. Root cause

The authorization layer and the routing layer use **different path grammars**. The guard's allow/deny decision is made on a string that the router does not treat as the same resource.

This is a general problem:

- duplicate slashes,
- dot segments (`/9/../9`),
- encoded separators (`%2f`),
- case differences (`/ADMIN`),
- trailing extensions (`.json`).

Any transformation between the guard and the handler creates a potential bypass.

---

## 7. Secure implementation

`modules/02-path-normalization/secure.js`

```js
router.use((req, res, next) => {
  if (req.url.includes('//')) {
    return badRequest(res, 'Duplicate slashes are not accepted.');
  }
  next();
});

router.get('/api/v5/double/users/:id', requireSelf('id'), (req, res) => {
  const user = findUser(req.app.locals.db, strictInt(req.params.id));
  if (!user) return res.status(404).json({ error: 'not_found' });
  res.json({ user: privateUser(user) });
});
```

### Why it works

- Non-canonical input is rejected **before** any rewrite.
- The guard is attached to the handler, not to a syntactic pattern.
- There is no normalizer between the guard and the handler.
- The id is parsed strictly.

If you must normalize, do it in exactly one trusted layer and run the guard on the **normalized** value. Prefer rejection: it is easier to reason about.

---

## 8. Prevention checklist

- [ ] Normalize at one layer only.
- [ ] Reject `//` before routing (or normalize before authorizing).
- [ ] Do not let a WAF be the only authorization control.
- [ ] Apply ownership checks on the handler.
- [ ] Clear framework caches after any URL rewrite (`req._parsedUrl` in Express).
- [ ] Test `//`, `/./`, `/../`, and encoded variants.
- [ ] Keep edge and origin normalization rules in the same repository/test suite.

---

## 9. Student exercise

**Scenario:** the WAF blocks `/users/9` but not `/users//9`, and a normalizer collapses the path before routing.

**Objective:** make the messy form return `400` and ensure the clean foreign id returns `403`.

**Hints:**

1. Reject duplicate slashes at the top of the router.
2. Remove the normalizer or move it before the guard.
3. Attach `requireSelf` to the route.
4. Add tests for `/9`, `//9`, `/10`, `//10`.

**Expected result:**

```text
/users/9      -> 403
/users//9     -> 400
/users/10     -> 200
/users//10    -> 400
```

**Root cause:** the guard and the router parse the path differently.

**Remediation:** canonicalize first or reject; authorize the resolved object.

**Solution:** [`exercises/solutions/intermediate.md`](../../../exercises/solutions/intermediate.md)

---

Previous: [B. Trailing slash](b-trailing-slash.md) · Next: [Q. Encoded separators](q-encoded-separators.md).
