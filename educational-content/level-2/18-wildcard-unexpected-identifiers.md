# Level 2, Chapter 18 — Wildcards and Unexpected Identifiers

> **Lab:** [`modules/02-path-normalization`](../../modules/02-path-normalization/README.md)
> (wildcard resolver) and [`modules/05-type-confusion`](../../modules/05-type-confusion/README.md).

## 1. Introduction

A wildcard route accepts a free-form tail and then searches it with a regex or
splits it into parts. The route may match identifiers the developer never
intended: extra segments, encoded separators, arbitrary prefixes, or the word
`me`. If the resolver does not authorize the parsed result, the wildcard becomes
a general object reader.

## 2. Technical Background

Express `*` captures the rest of the path in `req.params[0]`. A handler that
searches for a pattern inside that string is no longer constrained by the route
structure. `/api/v5/resolve/anything/users/9` contains `users/9`, so a regex
finds it even though the path is not a valid user route.

## 3. Why Does It Happen?

- The wildcard exists for a legacy proxy or file path.
- The handler re-parses the tail with a permissive regex.
- No canonical route or allow-list constrains the shape.
- Ownership is checked on the route, not the parsed object.

## 4. Vulnerable Code

```js
router.get('/api/v5/resolve/*', (req, res) => {
  const value = String(req.params[0] || '');
  const match = value.match(/users\/(\d+)/);

  if (!match) return res.status(400).json({ error: 'bad_path', value });

  // The wildcard matched, but no ownership check runs.
  sendUser(req, res, parseInt(match[1], 10));
});
```

## 5. Line-by-Line Explanation

- `*` accepts any tail, including slashes and encoded characters.
- The regex is unanchored; it finds `users/9` anywhere in the string.
- `parseInt` converts the captured digits.
- `sendUser` returns the record without comparing it to the caller.
- The route's shape no longer corresponds to the resource's shape.

## 6. Normal Application Behavior

```http
GET /lab/path-normalization/api/v5/resolve/users/10 HTTP/1.1
Authorization: Bearer token-alice
```

`200 OK` with Alice.

## 7. Vulnerable Behavior

```http
GET /lab/path-normalization/api/v5/resolve/anything/users/9 HTTP/1.1
Authorization: Bearer token-alice
```

```http
HTTP/1.1 200 OK
{"user":{"id":9,"username":"bob","email":"bob@example.test"}}
```

## 8. Practical Testing Methodology

1. Add arbitrary prefixes and suffixes to a wildcard route.
2. Try `me`, `self`, `current`, `null`, `undefined`, `*`, and empty segments.
3. Search for embedded object names in the tail.
4. Try encoded and double-encoded separators.
5. Compare the parsed identifier with the caller.
6. Check whether the wildcard route has a catch-all denial.

## 9. Request and Response Analysis

```http
GET /lab/path-normalization/api/v5/resolve/anything/users/9 HTTP/1.1
Host: localhost:3000
Authorization: Bearer token-alice
```

```http
HTTP/1.1 200 OK
Content-Type: application/json

{"user":{"id":9,"username":"bob","phone":"+1-555-0109"}}
```

## 10. Root Cause

A permissive route and an unanchored parser allow the request to name an object
outside the route's intended grammar, and the handler does not authorize the
parsed result.

## 11. Secure Implementation

```js
router.get('/api/v5/users/:id', requireSelf('id'), (req, res) => {
  const id = strictInt(req.params.id);
  if (Number.isNaN(id)) return badRequest(res, 'invalid_id');
  const user = findUser(req.app.locals.db, id);
  if (!user) return res.status(404).json({ error: 'not_found' });
  res.json({ user: privateUser(user) });
});

router.use((req, res) => res.status(404).json({ error: 'not_found' }));
```

Remove the wildcard, use structured parameters, anchor any remaining parser, and
authorize the resolved object.

## 12. Prevention

- Avoid wildcard routes for object access.
- If a wildcard is unavoidable, parse with a strict grammar and anchor it.
- Reject unexpected segments and reserved words.
- Apply the same policy after parsing.
- Deny unmatched routes by default.

## 13. Common Misconceptions

- **"The regex constrains the path."** An unanchored regex matches anywhere.
- **"`me` is always safe."** It may resolve to a different user depending on the
  parser.
- **"Wildcards are only for static files."** They are used for proxies, legacy
  APIs, and catch-alls.

## 14. Knowledge Check

1. What does `req.params[0]` contain for an Express `*` route?
2. Why is an unanchored regex dangerous?
3. How can `anything/users/9` resolve user 9?
4. What is the structured alternative?
5. Why should unmatched routes be denied explicitly?

## 15. Practical Exercise

Request `/resolve/users/9`, `/resolve/anything/users/9`, `/resolve/users/9/extra`,
and `/resolve/me` on both apps. Record which resolve a record. Then replace the
wildcard with a strict `:id` route and a catch-all denial.

## 16. Instructor Notes

The wildcard is a routing convenience that becomes a parser. Ask students to
write the intended grammar, then compare it with the regex. The gap is the
vulnerability. Suggested duration: 45 minutes.

Previous: [Chapter 17](17-array-nested-object-parameters.md) ·
Next: [Chapter 19 — Parent-Child Resource Authorization](19-parent-child-resource-authorization.md).
