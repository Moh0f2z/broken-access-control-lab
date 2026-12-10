# 01 — Authentication vs Authorization

> **Learning goal:** understand exactly where authentication ends and authorization begins, and why a valid session is never permission to access a particular object.

---

## 1. The one-sentence difference

- **Authentication** answers: *Who is making this request?*
- **Authorization** answers: *May this identity perform this action on this resource?*

A request can be perfectly authenticated and still be forbidden. In fact, every lesson in this lab assumes the attacker **is** authenticated. The bug is not a stolen password; it is a missing or incorrect permission decision.

```mermaid
flowchart LR
    R[Request] --> A{Authentication<br/>Who are you?}
    A -- invalid --> 401[401 Unauthorized]
    A -- valid identity --> B{Authorization<br/>May you do this?}
    B -- no --> 403[403 Forbidden]
    B -- yes --> C[Business logic]
    C --> D[Response]
```

Two common naming confusions:

- HTTP **401 Unauthorized** actually means *unauthenticated*. The name is historical.
- HTTP **403 Forbidden** means *authenticated but not allowed*. Re-authenticating will not help.

The lab follows this convention:

| Situation | Status |
|---|---|
| No token / invalid token | `401` |
| Valid token, wrong object | `403` |
| Valid token, malformed/ambiguous input | `400` |
| Valid token, object does not exist | `404` |

Returning `403` rather than `404` can reveal that an object exists. Some APIs deliberately return `404` for both to avoid enumeration. That is a product decision; the important rule is **do not return the object**.

---

## 2. Authentication mechanisms in the lab

The lab supports two equivalent ways to prove identity:

### 2.1 Bearer token

```http
GET /lab/basic-idor/api/v5/users/me HTTP/1.1
Authorization: Bearer token-alice
```

The token format `token-<username>` is intentionally trivial. A real system would use a signed session identifier or a short-lived JWT with a verified signature, issuer, audience, and expiry.

### 2.2 Session cookie

`POST /login` sets an `HttpOnly`, `SameSite=Lax` cookie named `session`. The browser UI uses the cookie; scripts and tests use the bearer token.

```js
// middleware/auth.js
function attachUser(req, res, next) {
  const header = req.headers.authorization || '';
  let token = header.toLowerCase().startsWith('bearer ')
    ? header.slice(7).trim()
    : null;
  if (!token && req.cookies) token = req.cookies.session;

  const username = usernameFromToken(token);
  const db = req.app.locals.db;

  req.username = username;
  req.user = username
    ? db.users.find((u) => u.id === ACCOUNTS[username].id)
    : null;
  req.userId = req.user ? req.user.id : null;
  next();
}
```

The important part is not the token format. It is that **the server resolves the identity**, every time, before any business handler runs. Downstream code reads `req.userId`; it never reads a user id from the query string, body, or a custom header.

### 2.3 What the lab deliberately does not model

- password hashing and credential storage,
- token expiry and rotation,
- MFA,
- OAuth/OIDC flows,
- CSRF protection,
- account recovery.

Those are important, but they belong to a different course. Mixing them into an authorization lab hides the lesson. Here, authentication is assumed to work correctly; the question is always *what happens after the identity is known*.

---

## 3. Authorization is a decision about four things

A complete authorization decision has four inputs:

1. **Subject** — the authenticated identity (`req.user`).
2. **Action** — read, create, update, delete, approve, transfer, export.
3. **Resource** — the exact object, including its owner/tenant.
4. **Context** — state, time, quota, workflow stage, relationship.

Most broken access control bugs come from a decision that ignores one of these.

| Bug | Missing input | Lab lesson |
|---|---|---|
| Read any profile by id | resource ownership | Module 01 |
| `?user_id=` trusted | subject (identity from client) | Lesson R |
| Parent id checked, child not | resource (child owner) | Lesson S |
| v1 route has no guard | action/policy parity | Lesson D |
| `POST` delete unguarded | action (operation, not verb) | Lesson N |
| `ADMIN` bypasses prefix check | resource/route canonicalization | Lesson O |
| Price from client | context (trusted pricing data) | Business B |
| Double-spend | context (concurrency) | Business E |

A useful interview question: *"What are the four inputs to an authorization decision, and which one does this code ignore?"* The answer is usually visible in the `find…` call.

---

## 4. Where authorization belongs

Authorization belongs **on the server, at the point where the resource is resolved, immediately before the action**.

It does **not** belong:

- in the client (hidden buttons, disabled inputs, JavaScript route guards),
- in a comment,
- in a WAF rule that only sees the raw URL,
- in a proxy that trusts client headers,
- in a different API version,
- only in the UI.

```mermaid
sequenceDiagram
    participant C as Client
    participant M as Middleware
    participant H as Handler
    participant D as Data store

    C->>M: GET /users/9
    M->>M: attachUser() -> Alice (10)
    M->>M: requireAuth() -> ok
    M->>H: next()
    H->>D: findUser(9)
    D-->>H: Bob
    H->>H: Bob.id === Alice.id ? no -> 403
    H-->>C: 403 Forbidden
```

The check must use the **same identifier that the handler will use**. A guard that reads `req.params.id` but a handler that parses `req.body.id` is not a guard; it is decoration.

---

## 5. Authentication is not authorization: three concrete examples

### Example 1 — Valid session, wrong object

```http
GET /lab/basic-idor/api/v5/users/9
Authorization: Bearer token-alice
```

Alice is authenticated. The vulnerable handler returns Bob's record because it never compares `user.id` with `req.userId`. Authentication succeeded; authorization never happened.

### Example 2 — Valid admin session, wrong function

```http
GET /lab/mflac/admin/profile
Authorization: Bearer token-alice
```

Alice is a valid user. The handler is an admin function. The guard exists but compares a case-sensitive path prefix, so `/ADMIN/profile` reaches the same handler without the guard. The identity was known; the function-level policy was not applied.

### Example 3 — Valid identity, forged identity parameter

```http
GET /lab/basic-idor/api/messages?user_id=9
Authorization: Bearer token-alice
```

Alice is authenticated, but the handler reads `user_id` from the query and returns Bob's messages. The subject used by the policy (if any) was supplied by the attacker.

---

## 6. Defense in depth, not defense in the UI

Client-side checks are useful for usability, not security. A hidden "Delete" button still has an HTTP endpoint. A disabled input still accepts a crafted request.

The secure app demonstrates the correct pattern:

```js
// server-side, non-bypassable
router.get('/api/v5/users/:id', requireSelf('id'), (req, res) => {
  const user = findUser(req.app.locals.db, strictInt(req.params.id));
  if (!user) return res.status(404).json({ error: 'not_found' });
  res.json({ user: privateUser(user) });
});
```

The client may also hide the button. That is fine. The point is that the server does not depend on it.

---

## 7. Common authentication/authorization anti-patterns

| Anti-pattern | Why it fails | Where to look |
|---|---|---|
| `if (req.user.role === 'admin')` inside the UI only | anyone can call the API directly | any admin feature |
| Trusting `X-User-Id` from the internet | header is client-controlled | Module 11 |
| Using `req.query.user_id` as identity | attacker chooses the subject | Lesson R |
| Checking a role but not the object | role-level checks do not imply object-level checks | Module 01 |
| Checking the parent object only | child objects have their own owners | Lesson S |
| Reusing `token-<username>` in production | trivially forgeable | this lab only |
| Returning different errors for "exists but forbidden" vs "missing" | enumeration | design decision |
| Logging the token | credential leak | `docs/06` audit section |

---

## 8. Exercise

1. Start both apps.
2. Log in as Alice in the vulnerable UI.
3. Call `/lab/basic-idor/api/v5/users/me` and `/lab/basic-idor/api/v5/users/9`.
4. Explain why the first is `200` and the second should be `403` but is `200`.
5. Repeat against the secure app and confirm the second is `403`.
6. Draw the sequence diagram for both cases, marking exactly where the missing decision belongs.

**Reflection question:** if Alice's token were stolen, would the secure app still protect Bob's profile? Why?

---

## 9. Key takeaways

- Authentication establishes identity; authorization decides access.
- A valid session is not a permission slip for every object.
- The server must resolve identity itself and use it in the same place the resource is resolved.
- `401` means "I do not know who you are"; `403` means "I know who you are, and no".
- UI checks are UX; server checks are security.
- Every authorization bug in this lab is reachable **after** successful authentication.

Next: [02 — How access control works](02-how-access-control-works.md).
