# Level 2, Chapter 14 — Extension-Based Route Matching

> **Lab:** [`modules/03-api-versioning`](../../modules/03-api-versioning/README.md) ·
> lesson M.

## 1. Introduction

A legacy route may accept a file extension as part of the identifier:
`/api/user/9.json`. The extension route can bypass the guard on the clean path,
or select a different handler that returns more data. The dot is part of the
route pattern, not a security boundary.

## 2. Technical Background

Express patterns such as `:id.:ext` capture both the ID and the extension. The
route is distinct from `:id`, so middleware on one does not apply to the other.
Content negotiation may also use the extension to choose a serializer, and an
old handler may expose fields that the current JSON endpoint hides.

## 3. Why Does It Happen?

- A legacy `.json`/`.xml` route is kept for old clients.
- The guard is attached only to the modern route.
- The extension handler uses a different serialization path.
- Tests never request the extension form.

## 4. Vulnerable Code

```js
router.get('/api/user/:id.:ext', (req, res) => {
  send(req, res, req.params.id); // no owner check
});

router.get('/api/user/:id', (req, res) => {
  send(req, res, req.params.id); // also no owner check in this module
});
```

The module's secure version applies `requireSelf('id')` to both routes. The
lesson is that the extension route is an independent entry point.

## 5. Line-by-Line Explanation

- `:id.:ext` requires a dot. `/api/user/9.json` sets `id = '9'`, `ext = 'json'`.
- The handler ignores `ext` and returns the user.
- The route does not inherit middleware from `/api/user/:id`.
- `send` resolves the ID leniently, so the extension does not change the object.
- Any authentication or ownership check must be repeated or mounted at the
  router level.

## 6. Normal Application Behavior

```http
GET /lab/api-versioning/api/user/10 HTTP/1.1
Authorization: Bearer token-alice
```

`200 OK` with Alice's record.

## 7. Vulnerable Behavior

```http
GET /lab/api-versioning/api/user/9.json HTTP/1.1
Authorization: Bearer token-alice
```

```http
HTTP/1.1 200 OK
{"user":{"id":9,"username":"bob","email":"bob@example.test"}}
```

## 8. Practical Testing Methodology

1. Append `.json`, `.xml`, `.csv`, `.txt`, `.html`, and unknown extensions to
   every object route.
2. Try uppercase and double extensions (`9.json.xml`).
3. Test whether the response format or field set changes.
4. Try the extension with write methods.
5. Compare guarded and unguarded variants.
6. Check whether the server ignores or rejects the extension.

## 9. Request and Response Analysis

```http
GET /lab/api-versioning/api/user/9.json HTTP/1.1
Host: localhost:3000
Authorization: Bearer token-alice
```

```http
HTTP/1.1 200 OK
Content-Type: application/json

{"user":{"id":9,"username":"bob","email":"bob@example.test","phone":"+1-555-0109"}}
```

## 10. Root Cause

The extension route is a separate registration without the policy applied to the
canonical route. The dot syntax is treated as a different path.

## 11. Secure Implementation

```js
const byId = (req, res) => {
  const user = findUser(req.app.locals.db, strictInt(req.params.id));
  if (!user) return res.status(404).json({ error: 'not_found' });
  res.json({ user: privateUser(user) });
};

router.get('/api/user/:id', requireSelf('id'), byId);
router.get('/api/user/:id.:ext', requireSelf('id'), byId);
// Or remove the extension route and negotiate with Accept.
```

The secure module guards both forms. The stronger design is to remove the
extension route and use the `Accept` header for content negotiation.

## 12. Prevention

- Do not encode resource identity in a file extension.
- Mount authorization on the resource router, not one route.
- Retire legacy extension routes.
- Use `Accept` for representation and one canonical path for the object.
- Add extension variants to route tests.

## 13. Common Misconceptions

- **"The extension is ignored, so it cannot matter."** It changes route
  selection even if the handler ignores it.
- **"Only the JSON route is public."** Check every suffix.
- **"Content negotiation is harmless."** A different serializer may expose more.

## 14. Knowledge Check

1. How does Express parse `:id.:ext`?
2. Why does the extension route not inherit the base route's guard?
3. What is the safer alternative to an extension route?
4. Which extension variants would you test?
5. Why might an old serializer leak more fields?

## 15. Practical Exercise

Request `/api/user/9`, `/api/user/9.json`, `/api/user/9.xml`, and
`/api/user/9.json.json` on both apps. Record the results. Then remove the
extension route from a copy of the vulnerable app and verify the bypass is
gone without breaking the base route.

## 16. Instructor Notes

Ask students why the extension route exists. The realistic answer is legacy
clients; the security answer is that every legacy entry point needs the same
policy. Show that switching to `Accept` is a design fix, not just a code edit.
Suggested duration: 45 minutes.

Previous: [Chapter 13](13-json-parameter-pollution.md) ·
Next: [Chapter 15 — HTTP Method Switching](15-http-method-switching.md).
