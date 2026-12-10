# Lesson H — Alternate ID Representations

**Module:** 05 · **Difficulty:** Intermediate–Advanced · **Endpoint:** `GET /lab/type-confusion/api/v5/prefix/users/:id`

---

## 1. Concept from zero

An identifier can be written in many ways:

| Representation | Value |
|---|---|
| `9` | 9 |
| `09` | 9 (decimal with leading zero) |
| `0x9` | 9 (hexadecimal) |
| `0x63` | **99** (hexadecimal: 6×16 + 3) |
| `"9"` | string nine |
| `%39` | `9` after URL decoding |
| `9 ` | 9 after trimming in some parsers |

Different parsers accept different subsets. If an authorization check compares one representation and the lookup uses another, a mismatch can grant access.

> **Important:** `0x63` is decimal **99**, not 9. A common mistake is to assume any hex-looking value maps to the same small number.

This lesson demonstrates a related and very real bug: **prefix comparison**.

---

## 2. Why developers make this mistake

- The guard uses `startsWith` to support hierarchical ids or namespaces.
- The code assumes ids are fixed-width.
- A "convenience" normalization (trim, lowercase, strip leading zeros) runs after the guard.
- The developer uses string comparison on a numeric identifier.

---

## 3. Normal request and expected behavior

```http
GET /lab/type-confusion/api/v5/prefix/users/10 HTTP/1.1
Authorization: Bearer token-alice
```

Expected: `200`, Alice.

```http
GET /lab/type-confusion/api/v5/prefix/users/1 HTTP/1.1
Authorization: Bearer token-alice
```

Expected: `403`. User 1 is Charlie, the administrator. The string `"10"` starts with `"1"`, but that is not a relationship.

---

## 4. Vulnerable implementation

`modules/05-type-confusion/vulnerable.js`

```js
router.get('/api/v5/prefix/users/:id', (req, res) => {
  const requested = String(req.params.id);
  if (!String(req.userId).startsWith(requested)) {
    return res.status(403).json({ error: 'forbidden', rule: 'prefix' });
  }
  send(req, res, lenientInt(requested));
});
```

### Line by line

| Line | What it does | Problem |
|---|---|---|
| `String(req.params.id)` | Treats the id as a string | Numeric id is not a string concept |
| `String(req.userId).startsWith(requested)` | Checks a prefix relationship | **Wrong policy** |
| `lenientInt(requested)` | Converts to a number | `1` → user 1 |
| `send(...)` | Returns the record | Admin data leaked |

For Alice (`10`):

- requested `10` → `"10".startsWith("10")` → pass → Alice.
- requested `1` → `"10".startsWith("1")` → pass → **Charlie (admin)**.

The check answers "is the requested string a prefix of my id?", which is not an authorization rule.

---

## 5. Local demonstration

```bash
curl -s http://localhost:3000/lab/type-confusion/api/v5/prefix/users/1 \
  -H "Authorization: Bearer token-alice"
```

```http
HTTP/1.1 200 OK

{"user":{"id":1,"username":"charlie","name":"Charlie Admin","role":"admin",
"email":"charlie@example.test","phone":"+1-555-0101","department":"IT"}}
```

Alice has just read the administrator's profile, including the `role` field.

Secure app:

```http
HTTP/1.1 403 Forbidden

{"error":"forbidden","message":"You may only access your own account."}
```

---

## 6. Root cause

String operations were used on a numeric identifier. `startsWith` is not an equality check, and a numeric id has no prefix semantics.

The same class appears in:

- `id.includes(userId)`,
- `id.indexOf(userId) === 0`,
- namespace checks that accept `tenant-1` for `tenant-10`,
- file paths that accept `/data/user1` for `/data/user10`.

---

## 7. Secure implementation

`modules/05-type-confusion/secure.js`

```js
router.get('/api/v5/prefix/users/:id', requireSelf('id'), byId);
```

`requireSelf` parses strictly and compares exact integers:

```js
const id = strictInt(req.params.id);
if (Number.isNaN(id)) return badRequest(res, 'Identifier must be a positive integer.');
if (id !== req.userId && req.user.role !== 'admin') {
  return forbidden(res, 'You may only access your own account.');
}
```

### Why it works

- The id is a number before any comparison.
- Equality is exact.
- Prefix semantics do not exist for user ids.
- The strict parser rejects `09`, `0x9`, `9abc`, and arrays.

### If you need hierarchical ids

Use a structured format with an explicit separator and parse it:

```text
tenant:10:project:5
```

Then compare each component exactly. Do not infer hierarchy from string prefixes.

---

## 8. Prevention checklist

- [ ] Parse identifiers to numbers before comparing.
- [ ] Never use `startsWith`/`includes` for authorization.
- [ ] Reject non-canonical representations (`09`, `0x9`, `9abc`).
- [ ] Use explicit structured ids for hierarchy.
- [ ] Test `1` vs `10`, `01`, `0x1`, `1abc`.
- [ ] Document the accepted format.
- [ ] Add a unit test for the parser itself.

---

## 9. Student exercise

**Scenario:** Alice (10) can read Charlie (1) because `"10".startsWith("1")`.

**Objective:** make the prefix route use exact integer equality, and decide which representations to accept.

**Hints:**

1. Replace `startsWith` with `strictInt` and `!==`.
2. Add `requireSelf`.
3. Test `1`, `10`, `01`, `0x1`, `1abc`.
4. Document that `0x63` is 99, not 9.

**Expected result:**

```text
/prefix/users/10    -> 200 Alice
/prefix/users/1     -> 403
/prefix/users/01    -> 400
/prefix/users/0x1   -> 400
/prefix/users/1abc  -> 400
```

**Root cause:** string prefix comparison used as an authorization rule.

**Remediation:** strict integer equality; reject non-canonical forms.

**Solution:** [`exercises/solutions/advanced.md`](../../../exercises/solutions/advanced.md)

---

Previous: [G. Type confusion](g-type-confusion.md) · Next: [P. Array/object IDs](p-array-object-ids.md).
