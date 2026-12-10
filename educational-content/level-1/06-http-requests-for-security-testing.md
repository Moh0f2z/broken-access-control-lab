# Level 1, Chapter 6 — Understanding HTTP Requests for Security Testing

> **Prerequisites:** [Chapter 1](01-introduction-to-web-application-security.md)
> and [Chapter 5](05-idor-and-bola-from-zero.md).
>
> **Learning objectives:** read every part of an HTTP request; explain how
> Express exposes each part; predict how query, path, body, headers, and cookies
> influence authorization; recognize duplicate and ambiguous parameters.
>
> **Lab connection:** every module; start with
> [`modules/01-basic-idor`](../../modules/01-basic-idor/README.md) and use the
> [lab map](../LAB_MAP.md) to jump from each input to its lesson.

A security tester does not begin with a payload. They begin by reading the
request and asking, "Which parts of this input does the application trust?"

```mermaid
flowchart LR
    R[Raw HTTP request] --> L[Request line]
    R --> H[Headers]
    R --> B[Body]
    L --> M[Method]
    L --> P[Path + query]
    H --> C[Cookies / Authorization / routing headers]
    B --> F[Content-Type + parser]
    M --> X[Express route]
    P --> X
    C --> X
    F --> X
    X --> A[Authorization decision]
    A --> D[Data access + response]
```

## 1. The request line

```http
GET /lab/basic-idor/api/v5/users/9?include=email HTTP/1.1
```

- `GET` is the method.
- `/lab/basic-idor/api/v5/users/9` is the path.
- `include=email` is the query string.
- `HTTP/1.1` is the protocol version.

The method selects the handler. The path selects the route. The query is
application input. All three can influence authorization.

A server may normalize the path before routing: collapsing `//`, removing a
trailing slash, decoding `%2f`, or ignoring a suffix. A proxy may rewrite it.
Two components that normalize differently can disagree about which route was
authorized. Module 02 and 07 demonstrate this.

## 2. URL structure

```text
scheme://host:port/path?query#fragment
  |       |    |    |      |       |
https  example  443 /api   ?id=9   #top
```

In an HTTP request the scheme, host, and port are usually expressed through the
request target and the `Host` header rather than repeated in the path.

| Component | Example | Security relevance |
| --- | --- | --- |
| scheme | `https` | transport protection, not authorization |
| host | `api.example.test` | virtual host, tenant routing |
| port | `443` | service selection |
| path | `/api/users/9` | route and object identifier |
| query | `?id=9&role=admin` | filters, overrides, duplicates |
| fragment | `#top` | not sent to the server |

The fragment is client-side only. Do not expect the server to see it.

## 3. Path parameters

Express declares path parameters with `:`:

```js
app.get('/api/users/:id', (req, res) => {
  res.json({ id: req.params.id, type: typeof req.params.id });
});
```

`req.params.id` is always a string. `GET /api/users/09` yields `"09"`, not `9`.
This is why `parseInt`, `Number`, and strict validation matter. In module 05,
`parseInt('9abc')` returns `9`, allowing a route that expects a number to
resolve a different record.

Nested parameters add more relationships:

```js
app.get('/api/users/:uid/projects/:pid', (req, res) => {
  // Both uid and pid are attacker-controlled strings.
});
```

The handler must authorize both the parent (`uid`) and the child (`pid`).

## 4. Query parameters

The query string begins with `?` and contains `name=value` pairs separated by
`&`.

```http
GET /api/users?id=10,9&role=admin&debug=1
```

Express parses this into `req.query`:

```js
const query = {
  id: '10,9',
  role: 'admin',
  debug: '1'
};
```

Repeating a name can produce an array:

```http
GET /api/user?user-id=10&user-id=9
```

```js
req.query['user-id'] // ['10', '9']
```

Frameworks differ in whether they keep the first, the last, or an array. If the
authorization layer reads the first value and the handler reads the last, the
same request passes two different identities. This is HTTP parameter pollution
(HPP), demonstrated in module 04.

Query parameters are also easy to log, share, and cache. Never put secrets in
them, and never treat them as trusted context.

## 5. Request bodies

A body carries structured data for `POST`, `PUT`, and `PATCH`. Express does not
parse bodies automatically; middleware such as `express.json()` does.

```js
app.use(express.json());

app.post('/api/profile', (req, res) => {
  res.json({ received: req.body });
});
```

```http
POST /api/profile HTTP/1.1
Host: localhost:3000
Content-Type: application/json
Authorization: Bearer token-alice

{"displayName":"Alice","role":"admin"}
```

The body is a common place to hide privilege fields. If the server copies the
whole body into a user record, Alice can set `role`. This is mass assignment,
covered in [Level 2, Chapter 21](../level-2/21-mass-assignment.md).

## 6. Content-Type and parsing

`Content-Type` tells the server how to interpret the body:

| Content-Type | Typical parser | Notes |
| --- | --- | --- |
| `application/json` | `express.json()` | strict JSON syntax |
| `application/x-www-form-urlencoded` | `express.urlencoded()` | `a=1&b=2` |
| `multipart/form-data` | multer/busboy | files and fields |
| `text/plain` | raw text | often unparsed |
| `application/xml` | XML parser | XXE risk if misconfigured |

A server may accept multiple content types, and different parsers may disagree
about duplicate keys or types. Always test the content type the server actually
accepts, not only the one the UI sends.

## 7. Headers

Headers are name/value metadata. In Express they appear in `req.headers`, with
lowercased names.

```http
Authorization: Bearer token-alice
Cookie: session=token-alice
Content-Type: application/json
X-User-Id: 9
X-Forwarded-For: 127.0.0.1
```

Security-relevant headers:

- `Authorization` — the credential;
- `Cookie` — session or preference data;
- `X-User-Id`, `X-Tenant-Id` — dangerous if trusted from the public internet;
- `X-Original-URL`, `X-Rewrite-URL` — proxy rewrite instructions;
- `X-Forwarded-*` — proxy metadata that must be set by a trusted proxy;
- `Host` — virtual host selection and sometimes password-reset links.

Module 07 shows a simulated proxy that rewrites the request based on
`X-Original-URL` after a public route has already been authorized. The bug is
not that the header exists; it is that an untrusted client controls it and the
authorization decision happens before the rewrite.

## 8. Cookies and sessions

```http
Cookie: session=token-alice; theme=dark
```

`cookie-parser` exposes these as `req.cookies`. The lab's `attachUser` accepts
either a bearer token or the `session` cookie.

Cookies have attributes that affect security:

- `HttpOnly` prevents JavaScript access;
- `Secure` restricts transmission to HTTPS;
- `SameSite=Strict|Lax|None` controls cross-site sending;
- `Path` and `Domain` control scope;
- `Max-Age` and `Expires` control lifetime.

A cookie is client-side storage. Its value can be replayed if stolen. The server
must validate the session on every request and enforce authorization after
resolving the user.

## 9. Duplicate parameters

Duplicates appear in query strings, form bodies, JSON keys, and headers.

```http
GET /api/user?user-id=10&user-id=9
```

```json
{"user_id": 10, "user_id": 9}
```

The HTTP specification does not define a single application-level behavior for
duplicate query names. Express's default query parser produces an array. JSON
parsers typically keep the last duplicate key. A regex over the raw body may see
the first.

Whenever two layers read the same input differently, an attacker can look for a
request that satisfies both. The lab contains three variants:

- module 04: query array, first-vs-last;
- module 09: raw regex sees the first JSON key, `JSON.parse` keeps the last;
- module 05: type confusion through arrays and objects.

## 10. Status and response analysis

When comparing two requests, record:

- status code;
- response body, including field names and record counts;
- response headers, especially `Content-Type` and `Set-Cookie`;
- timing, when relevant;
- side effects, such as a record being deleted or a balance changing.

A `200` with an empty list may still be a leak if the list changes between
users. A `403` may reveal that an object exists. A `404` may be deliberate
masking. Compare behavior, not just numbers.

## 11. The lab's request surface

| Input | Lab example | Chapter |
| --- | --- | --- |
| Path ID | `/api/v5/users/9` | [BOLA](../level-2/01-basic-idor-bola.md) |
| Trailing slash | `/api/v5/users/9/` | [Normalization](../level-2/02-path-normalization.md) |
| Double slash | `/api/v5/double/users//9` | [Double slash](../level-2/03-double-slash-url-parsing.md) |
| API version | `/api/v1/users/9` | [Version downgrade](../level-2/04-api-version-downgrade.md) |
| Subpath | `/api/v5/users/9/details` | [Subpaths](../level-2/05-subpath-endpoint-variants.md) |
| Multi-ID query | `/api/users?id=10,9` | [Filters](../level-2/06-multi-id-filter-authorization.md) |
| Numeric coercion | `/api/v5/users/9abc` | [Type confusion](../level-2/07-type-confusion.md) |
| Leading zero | `/api/v5/users/09` | [Alternate IDs](../level-2/08-leading-zeros-alternate-ids.md) |
| Encoding | `/api/v5/resolve/%39` | [Encoding](../level-2/09-url-encoding-decoding.md) |
| NUL byte | `/api/legacy/users/9%00` | [NUL handling](../level-2/10-null-byte-parser-differences.md) |
| Rewrite header | `X-Original-URL` | [Header routing](../level-2/11-header-based-routing.md) |
| Query duplicate | `?user-id=10&user-id=9` | [HPP](../level-2/12-http-parameter-pollution.md) |
| JSON duplicate | `{"user_id":10,"user_id":9}` | [JSON pollution](../level-2/13-json-parameter-pollution.md) |
| Extension | `/api/user/9.json` | [Extensions](../level-2/14-extension-based-route-matching.md) |
| Method | `POST /users/delete/9` | [Methods](../level-2/15-http-method-switching.md) |
| Case | `/ADMIN/profile` | [MFLAC](../level-2/16-mflac.md) |
| Body type | `{"user_id":[9]}` | [Arrays](../level-2/17-array-nested-object-parameters.md) |

## 12. Knowledge check

1. Which part of the request selects the route?
2. Why is `req.params.id` always a string?
3. What does Express do with duplicate query parameters by default?
4. Why can `Content-Type` change security behavior?
5. Which headers are dangerous to trust from the public internet?
6. What is the difference between a path parameter and a query parameter?
7. Why is the URL fragment irrelevant to server-side authorization?
8. What should you record when comparing two requests?

## 13. Practical exercise

Capture a request from the vulnerable UI for each of these: profile read, order
read, document read, and export. For each, annotate the method, path, path
parameters, query parameters, body, identity source, and object identifier.
Then identify which parts a client can change. Keep the annotations; they are
the raw material for the Level 2 labs.

## 14. Instructor notes

**Use a real raw request.** Put the request on screen and label every part. Do
not start with a proxy; start with the text.

**Demonstration:** send the same request with the bearer token in the header and
then in the cookie. Show that identity resolution is separate from routing.
Then change one query parameter and observe.

**Common misconceptions:** students think the path is the only input; students
ignore `Content-Type`; students assume duplicate parameters are rejected; students
think a header cannot change the route. Each is a lab lesson.

**Suggested duration:** 2 hours.

Previous: [Chapter 5](05-idor-and-bola-from-zero.md) ·
Next: [JavaScript Security Fundamentals](../javascript/javascript-security-fundamentals.md).
