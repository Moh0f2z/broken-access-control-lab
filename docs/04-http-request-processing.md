# 04 — HTTP Request Processing

> **Learning goal:** understand every layer that can transform a request between the client and the controller, and why two layers can disagree about the same request.

---

## 1. A request is not a string that arrives intact

A single HTTP request passes through many parsers:

```mermaid
flowchart LR
    C[Client] --> N[TCP / TLS]
    N --> H[HTTP parser]
    H --> P[Reverse proxy / WAF]
    P --> U[URL parser]
    U --> R[Router]
    R --> Q[Query parser]
    R --> B[Body parser]
    B --> M[Middleware]
    Q --> M
    M --> H2[Handler]
    H2 --> D[(Data store)]
```

Each layer may:

- **decode** percent-encoding,
- **normalize** slashes or dot segments,
- **truncate** at a delimiter,
- **coerce** a string to a number,
- **collapse** duplicate keys (keep first, last, or an array),
- **reject** or **accept** unusual characters.

An authorization bug appears when the layer that makes the decision sees a different value than the layer that executes the action.

> This is the central idea of the lab: **the guard and the handler must parse the request the same way.**

---

## 2. Layer-by-layer in Express

### 2.1 HTTP parser (Node.js)

Node's `http` module parses the request line, headers, and body. It does **not** decode the path for you. `req.url` still contains `%2f`, `%00`, and so on.

```js
// For GET /users%2f9
req.url === '/users%2f9'
```

Node rejects some malformed requests, but percent-encoded separators are valid URLs and reach the application.

### 2.2 Reverse proxy / WAF

A proxy may:

- normalize `//` to `/`,
- decode `%2f`,
- rewrite the path from `X-Original-URL`,
- strip a prefix,
- block a pattern.

If the proxy's normalization differs from the origin's, the decision and the action diverge. Module 02 and Module 07 demonstrate this.

### 2.3 Express mount and routing

Express strips the mount prefix and matches layers in order:

```js
app.use('/lab/path-normalization', router);
// inside the router, req.url is relative:
// /api/v5/double/users//9
```

Path-to-regexp treats `:id` as one segment. A double slash creates an empty segment, so `/users//9` does **not** match `/users/:id` until a normalizer collapses it.

### 2.4 Query parser

Express 4 uses `qs` by default (`extended: true`). Duplicate keys become an array:

```js
// ?user-id=10&user-id=9
req.query['user-id'] === ['10', '9']
```

Other frameworks may keep the first value, the last value, or a comma-joined string. Never assume.

### 2.5 Body parser

`express.json()` runs `JSON.parse`. JSON allows duplicate keys; `JSON.parse` keeps the **last** one:

```js
JSON.parse('{"user_id":10,"user_id":9}').user_id === 9
```

A validator that scans the raw body with a regex may see the **first** `10`. Module 09 exploits exactly this disagreement.

### 2.6 Middleware and handler

By the time the handler runs, `req.params`, `req.query`, and `req.body` are the results of several parsers. If the guard read `req.query.id` and the handler reads `req.body.id`, they are not discussing the same object.

---

## 3. Percent-encoding and separators

| Encoding | Decodes to | Meaning |
|---|---|---|
| `%2f` | `/` | path separator |
| `%252f` | `%2f` after one decode, `/` after two | double-encoded separator |
| `%5c` | `\` | backslash |
| `%00` | U+0000 | NUL |
| `%2e%2e%2f` | `../` | dot-segment traversal |
| `%20` | space | whitespace |

Different layers decode a different number of times. A WAF that matches `%2f` may miss `%252f`; an origin that decodes twice may see `/`.

```http
GET /lab/path-normalization/api/v5/resolve/users%2f9 HTTP/1.1
```

The vulnerable handler decodes the wildcard and re-parses it as `users/9`. The WAF looked for a literal `/api/v5/users/9` and never saw it.

### Why this matters for authorization

If the guard normalizes once and the router normalizes twice, there exist two request strings that the router treats as the same route but the guard treats differently. The attacker only needs one.

---

## 4. Duplicate keys and parameters

### 4.1 Query

```http
GET /api/user?user-id=10&user-id=9
```

Express: `['10','9']`.

Vulnerable code:

```js
const checked = firstValue(req.query['user-id']); // '10' -> allowed
const target  = lastValue(req.query['user-id']);  // '9'  -> Bob
```

### 4.2 JSON

```json
{"user_id": 10, "user_id": 9}
```

`JSON.parse` keeps `9`. A raw-text validator may find `10` first. The two layers authorize different subjects.

### 4.3 Form bodies

`application/x-www-form-urlencoded` parsers also differ on duplicates. Some keep the first, some the last, some build an array. The lab uses JSON, but the principle is identical.

### 4.4 Mitigation

Reject ambiguity:

```js
if (Array.isArray(req.query['user-id'])) return badRequest(res, 'Duplicate parameter');
if (countOccurrences(req.rawBody, '"user_id"') > 1) return badRequest(res, 'Duplicate key');
```

Deterministic handling is better than guessing.

---

## 5. Type coercion

JavaScript's flexibility is a security hazard at trust boundaries.

```js
parseInt('9abc', 10)   // 9
parseInt('09', 10)     // 9
Number('0x9')          // 9
Number('')             // 0
Number('9 ')           // 9
Number('9abc')         // NaN
[9] == 9               // true  (array coerces to '9')
({}) == 9              // false
```

A guard that uses `parseInt` and a database that uses `Number` can disagree. A guard that uses `==` and a handler that uses `===` can disagree. A guard that expects a scalar and a handler that accepts an array can disagree.

The secure app uses one strict parser everywhere:

```js
function strictInt(value) {
  if (typeof value === 'number' && Number.isInteger(value)) return value;
  if (typeof value === 'string' && /^\d+$/.test(value)) return Number(value);
  return NaN;
}
```

This rejects `'9abc'`, `'09'`, `[9]`, `{}`, and `''`.

---

## 6. HTTP methods and routing

The method is part of the operation, but developers sometimes attach guards per verb:

```js
router.get('/users/delete/:id', guard, deleteUser);
router.post('/users/delete/:id', deleteUser);      // no guard
```

A client can usually choose the method. `POST` is not "safer" or "less protected"; it is a different route in the same application.

The same applies to:

- `HEAD` and `OPTIONS`,
- method override headers (`X-HTTP-Method-Override`),
- `PUT` vs `PATCH`,
- GraphQL queries vs mutations.

Enforce the policy on the **operation**, independent of the verb.

---

## 7. Extensions and content negotiation

```text
/api/user/9
/api/user/9.json
/api/user/9.xml
```

A router may treat `.json` as part of the id, as an extension, or as a separate route. If the extension route is a legacy handler without the guard, the attacker has a bypass. The lab's Module 03 includes this case.

Content negotiation (`Accept: application/json`) should not select a different authorization policy. Representation is not permission.

---

## 8. Path traversal and dot segments

```text
/users/9/../10
/users/9/./details
/users/9%2f..%2f10
```

Some layers resolve dot segments before routing; others do not. A guard that compares the raw path may see a different resource than the router that resolves `..`.

The safest approach:

1. Reject `..`, `.`, encoded separators, and duplicate slashes at the edge.
2. Route only canonical paths.
3. Authorize the resolved object, not the string.

---

## 9. A parser differential checklist

For every object reference, ask:

| Question | If the answer differs between layers... |
|---|---|
| How many times is the path decoded? | guard and router may see different segments |
| Are duplicate query keys kept first, last, or as an array? | guard and handler may see different values |
| Are duplicate JSON keys rejected? | validator and parser may see different values |
| Is the id parsed as a string or a number? | `9abc` may become `9` |
| Are arrays/objects accepted where a scalar is expected? | the handler may resolve an unexpected object |
| Is the path case-sensitive? | a prefix guard may miss `ADMIN` |
| Is a trailing slash significant? | the guard may be skipped |
| Are routing headers trusted? | a public route may become an object route |
| Which method reaches the handler? | an unguarded verb may exist |
| Which API version is used? | a legacy policy may apply |

If any row is "it depends", reject the ambiguity or make both layers use the same canonical parser.

---

## 10. Instrumenting a request in the lab

Add temporary logging to see what each layer believes:

```js
router.use((req, res, next) => {
  console.log({
    method: req.method,
    url: req.url,
    originalUrl: req.originalUrl,
    path: req.path,
    params: req.params,
    query: req.query,
    body: req.body
  });
  next();
});
```

Run:

```bash
curl -s "http://localhost:3000/lab/hpp/api/user?user-id=10&user-id=9" \
  -H "Authorization: Bearer token-alice"
```

Observe that `query['user-id']` is an array. Then compare with the handler's `lastValue` call.

> Remove diagnostic logging before shipping. In a real review, verbose request logs can leak tokens and personal data.

---

## 11. Exercise

1. Send the following to the vulnerable app and record the status and body:
   - `/lab/path-normalization/api/v5/users/9`
   - `/lab/path-normalization/api/v5/users/9/`
   - `/lab/path-normalization/api/v5/double/users//9`
   - `/lab/path-normalization/api/v5/resolve/users%2f9`
   - `/lab/path-normalization/api/legacy/users/9%00`
2. For each request, write down what the guard sees and what the router sees.
3. Explain why the first is `403` and the rest are `200`.
4. Add a normalization middleware that rejects all four ambiguous forms and confirm the secure tests still pass.
5. Send `?user-id=10&user-id=9` to the HPP endpoint and explain the array behavior.

**Stretch:** capture the raw request with a proxy and compare `req.url` with the decoded path.

---

## 12. Key takeaways

- A request is parsed by many layers; each can transform it.
- Authorization must use the same canonical representation as the handler.
- Percent-encoding, duplicate keys, type coercion, case, trailing slashes, extensions, and methods are all potential differentials.
- Reject ambiguity instead of guessing.
- A WAF sees one representation; the origin may see another.
- Canonicalize first, then authorize the resolved object.

Next: [05 — Business logic fundamentals](05-business-logic-fundamentals.md).
