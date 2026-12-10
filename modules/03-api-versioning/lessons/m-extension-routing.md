# Lesson M — Extension-Based Routing

**Module:** 03 · **Difficulty:** Intermediate · **Endpoint:** `GET /lab/api-versioning/api/user/9.json`

---

## 1. Concept from zero

Some APIs expose representations through a file extension:

```text
/api/user/9
/api/user/9.json
/api/user/9.xml
```

This is content negotiation implemented in the path. The extension is supposed to select a **format**, not a **permission level**. If the extension route is a legacy handler without a guard, the attacker can choose the representation that skips authorization.

---

## 2. Why developers make this mistake

- `.json`/`.xml` routes were added for an old client and never updated.
- The primary route got the new middleware; the extension route stayed in a legacy file.
- The router treats `/api/user/9.json` as a different path, so the guard on `/api/v5/users/:id` never runs.
- The team assumes content negotiation is handled by one controller.

---

## 3. Normal request and expected behavior

```http
GET /lab/api-versioning/api/user/9.json HTTP/1.1
Authorization: Bearer token-alice
```

Expected: `403` (Bob's record). The `.json` suffix changes the response format, not the owner.

---

## 4. Vulnerable implementation

`modules/03-api-versioning/vulnerable.js`

```js
// M. Content-negotiation style legacy route: /api/user/9.json
router.get('/api/user/:id.:ext', (req, res) => {
  send(req, res, req.params.id);
});

router.get('/api/user/:id', (req, res) => {
  send(req, res, req.params.id);
});
```

### Line by line

| Line | What it does | Problem |
|---|---|---|
| `:id.:ext` | Captures id and extension | Extension is ignored |
| `send(...)` | Returns the record | **No ownership check** |
| second route | Handles the extension-less form | Also unguarded |

Neither route invokes the policy. The extension route is simply another door into the same data.

---

## 5. Local demonstration

```bash
curl -s http://localhost:3000/lab/api-versioning/api/user/9.json \
  -H "Authorization: Bearer token-alice"

curl -s http://localhost:3000/lab/api-versioning/api/user/9.xml \
  -H "Authorization: Bearer token-alice"
```

Both return Bob's record. Secure app: `403` (or `400` for an unsupported extension).

---

## 6. Root cause

The route inventory treated representations as separate features. The new authorization policy was applied to the "modern" route only. The legacy extension route remained an independent, unguarded entry point.

This is the same failure as version downgrade and sub-path variants: **the object is reachable through more than one route, and the policy did not follow**.

---

## 7. Secure implementation

`modules/03-api-versioning/secure.js`

```js
const ALLOWED_EXTENSIONS = new Set(['json', 'xml']);

router.param('ext', (req, res, next, ext) => {
  if (!ALLOWED_EXTENSIONS.has(String(ext).toLowerCase())) {
    return badRequest(res, 'Unsupported representation.');
  }
  next();
});

router.get('/api/user/:id.:ext', requireSelf('id'), byId);
router.get('/api/user/:id', requireSelf('id'), byId);
```

### Why it works

- `requireSelf('id')` runs on both forms.
- The extension is validated against an allow-list.
- The same handler is used, so the response and the policy cannot drift.
- Unsupported extensions are rejected before the handler.

### Representation vs permission

A useful rule: **the representation selectors (`Accept`, `.json`, `.xml`) must never be inputs to the authorization decision.** They may only select a serializer after the decision is made.

---

## 8. Prevention checklist

- [ ] Inventory extension routes and content-negotiation variants.
- [ ] Apply the same guard to every form.
- [ ] Validate extensions against an allow-list.
- [ ] Reuse the same handler for all representations.
- [ ] Do not let `Accept` choose a weaker policy.
- [ ] Test `.json`, `.xml`, unknown extensions, and no extension.
- [ ] Remove legacy routes that are no longer needed.

---

## 9. Student exercise

**Scenario:** `/api/user/9.json` returns Bob's profile without a guard.

**Objective:** make `.json` and `.xml` enforce ownership, reject unknown extensions with `400`, and keep the owner's requests working.

**Hints:**

1. Add `requireSelf('id')` to both routes.
2. Add `router.param('ext')` with an allow-list.
3. Reuse `byId`.
4. Add tests for `.json`, `.xml`, `.yaml`, and no extension.

**Expected result:**

```text
/api/user/10.json as Alice -> 200
/api/user/9.json  as Alice -> 403
/api/user/9.xml   as Alice -> 403
/api/user/9.yaml  as Alice -> 400
/api/user/9       as Alice -> 403
```

**Root cause:** the extension route bypassed the policy.

**Remediation:** shared guard, allow-listed representations.

**Solution:** [`exercises/solutions/intermediate.md`](../../../exercises/solutions/intermediate.md)

---

Previous: [E. Sub-path variant](e-subpath-variant.md) · Module index: [03](../README.md).
