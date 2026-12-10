# Level 1, Chapter 2 — Authentication vs Authorization

> **Prerequisites:** [Chapter 1](01-introduction-to-web-application-security.md).
>
> **Learning objectives:** distinguish identity from permission; explain how a
> server establishes identity; explain how a server decides whether an action
> is allowed; describe roles, privileges, ownership, and session lifetime; read
> the lab's authentication middleware.
>
> **Lab connection:** `POST /login`, `GET /api/session`,
> [`modules/01-basic-idor`](../../modules/01-basic-idor/README.md), and
> `middleware/auth.js` / `middleware/ownership.js`.

## 1. Two different questions

Every access-control decision answers two questions in order:

1. **Who is making the request?** This is *authentication*.
2. **Is this caller allowed to do this, to this object, right now?** This is
   *authorization*.

They are not interchangeable. A system can authenticate you perfectly and still
let you read everyone else's data. That is the entire subject of this course.

```mermaid
flowchart LR
    A[Incoming request] --> B{Credential valid?}
    B -- no --> C[401 Unauthenticated]
    B -- yes --> D[Resolve principal: user id, role, tenant]
    D --> E{Policy allows this action<br/>on this object?}
    E -- no --> F[403 Forbidden or 404]
    E -- yes --> G[Execute handler]
```

The diagram shows the crucial separation: authentication produces a
**principal** (the identity the server will reason about). Authorization uses
that principal plus the requested action and object.

If the server lets the client choose the principal, authentication has been
bypassed. If the server chooses the principal but forgets to check the object,
authorization has been bypassed.

## 2. Authentication

Authentication proves an identity. Common factors:

- **something you know:** password, PIN;
- **something you have:** authenticator app, hardware key;
- **something you are:** fingerprint, face;
- **somewhere you are:** network location (weak on its own);
- **someone you know:** recovery contact (social, not cryptographic).

A login endpoint normally:

1. receives a username and password over a protected channel;
2. looks up the account;
3. verifies the password against a slow, salted hash;
4. creates a session or issues a token;
5. returns a credential the client can present later.

The lab's login is intentionally simple. It compares plaintext demo passwords
because the lesson is authorization, not password storage:

```js
// middleware/auth.js (abridged)
const ACCOUNTS = {
  alice: { id: 10, password: 'alice123', role: 'user' },
  bob: { id: 9, password: 'bob123', role: 'user' },
  charlie: { id: 1, password: 'charlie123', role: 'admin' }
};

function issueToken(username) {
  return `token-${String(username).toLowerCase()}`;
}
```

This would be unacceptable in production: passwords must be hashed with
Argon2id, bcrypt, or scrypt, and tokens must be unpredictable. Do not copy this
authentication design. Do copy the separation between *resolving identity* and
*checking authorization* that the middleware demonstrates.

### Session cookies vs bearer tokens

| Mechanism | Where it travels | Browser sends automatically? | Typical use |
| --- | --- | --- | --- |
| Session cookie | `Cookie` header | yes, subject to cookie rules | server-rendered web apps |
| Bearer token | `Authorization: Bearer ...` | no, page JavaScript must add it | APIs, mobile clients |
| Signed token (JWT) | usually `Authorization` | no | stateless APIs, with care |

Neither is automatically secure. Cookies need `HttpOnly`, `Secure`, and
`SameSite`; bearer tokens need safe storage and short lifetimes; JWTs need
signature verification and careful claim validation. The lab accepts either
mechanism so you can see that the authorization bug is independent of the
credential format.

## 3. Authorization

Authorization decides whether a principal may perform an action on a resource.
A complete decision usually needs four inputs:

```text
subject  = who is calling        (user 10, role user, tenant acme)
action   = what they want to do   (read, update, delete, approve)
resource = which object           (document 7, order 100)
context  = when/where/why         (time, IP, current state, step in workflow)
```

A policy may be expressed as code, configuration, or a separate service. The
important property is that the server evaluates it **on the server**, against
the record it is about to return or modify.

### A minimal secure check

```js
function canReadDocument(user, document) {
  if (!user) return false;
  if (user.role === 'admin') return true;
  return document.ownerId === user.id;
}
```

The function is small, but it encodes a policy: administrators may read
anything; ordinary users may read only documents they own. Notice that it takes
the authenticated `user` from the session, not from `req.query.userId`.

## 4. How the lab resolves identity

The vulnerable and secure apps share `attachUser`:

```js
// middleware/auth.js (abridged)
function attachUser(req, res, next) {
  let token = null;

  const header = req.headers.authorization || '';
  if (header.startsWith('Bearer ')) token = header.slice('Bearer '.length);

  if (!token && req.cookies && req.cookies.session) {
    token = req.cookies.session;
  }

  const username = token ? usernameFromToken(token) : null;
  if (username) {
    const account = ACCOUNTS[username];
    req.userId = account.id;
    req.user = { id: account.id, username, role: account.role };
  }
  next();
}
```

Read it in order:

- the `Authorization` header is checked first;
- if absent, the `session` cookie is used;
- the token is mapped to a known account;
- only then are `req.userId` and `req.user` set.

`requireAuth` then rejects requests with no resolved user:

```js
function requireAuth(req, res, next) {
  if (!req.user) return res.status(401).json({ error: 'authentication_required' });
  next();
}
```

This is authentication middleware. It does not decide whether Alice may read
Bob's profile. That decision belongs in the route or in an ownership middleware.

### Why "trusted" fields are dangerous

Suppose a route reads `req.query.userId` and uses it as the caller's identity:

```js
// Vulnerable: the client selects the identity
const userId = req.query.userId || req.userId;
const messages = db.messages.filter((m) => m.ownerId === userId);
```

Alice sends `?userId=9` and receives Bob's messages. Authentication succeeded,
but the application then discarded the authenticated principal and trusted a
client parameter. The fix is not to validate the parameter more carefully; it
is to stop accepting identity from the client at all.

The lab demonstrates this in `GET /lab/basic-idor/api/messages?user_id=9`.

## 5. Roles and privileges

A **role** is a named collection of permissions. A **privilege** is the ability
to perform a specific action. Common roles:

- anonymous visitor;
- authenticated user;
- support agent;
- administrator;
- tenant owner.

Roles simplify policy, but they can also hide bugs. "Admin can do everything"
is a policy; "the admin route is protected by a string prefix check" is an
implementation. The lab's MFLAC lesson shows a prefix check that is bypassed by
capitalization because Express routing is case-insensitive while
`startsWith('/admin')` is case-sensitive.

Role checks must be:

- based on server-side data, not a client-supplied `role` field;
- applied consistently to every method and every route variant;
- checked on the object, not only on the route;
- denied by default when the role is unknown.

## 6. Resource ownership

Ownership is a relationship between a principal and an object:
`document.ownerId === user.id`. It is the core of BOLA (broken object level
authorization). Ownership checks are easy to place in the wrong layer:

- checking the parent object but not the child;
- checking that *a* user exists, not that it is *the* user;
- checking the list endpoint but not the detail endpoint;
- checking the owner before returning a field that belongs to someone else.

The secure module 01 shows the right shape:

```js
router.get('/api/users/:uid/projects/:pid', (req, res) => {
  const uid = strictInt(req.params.uid);
  const pid = strictInt(req.params.pid);

  if (uid !== req.userId && req.user.role !== 'admin') {
    return forbidden(res, 'Parent user mismatch.');
  }

  const project = findProject(req.app.locals.db, pid);
  if (!project) return res.status(404).json({ error: 'not_found' });

  if (project.ownerId !== uid && req.user.role !== 'admin') {
    return forbidden(res, 'Project does not belong to this user.');
  }

  res.json({ project });
});
```

Both relationships are checked: the parent `uid` must match the caller, and the
child `project.ownerId` must match the parent. Checking only one leaves the
other open.

## 7. Sessions have a lifecycle

Authentication is not a one-time event. A session must be created, used,
rotated, and destroyed safely.

- **Creation:** generate an unpredictable identifier after successful login.
- **Storage:** bind it server-side to the user and relevant context.
- **Rotation:** issue a new identifier after login and privilege changes to
  prevent session fixation.
- **Expiry:** enforce idle and absolute timeouts.
- **Revocation:** invalidate on logout, password change, account disable, and
  suspected compromise.
- **Scope:** use `HttpOnly`, `Secure`, and an appropriate `SameSite` value.

A common authorization mistake is to cache the user's role in the session and
never refresh it. If an administrator is demoted, the old session may retain
admin rights until it expires. Decide explicitly whether authorization reads
live data or a snapshot, and document the trade-off.

## 8. A complete tiny example

The following Express application is self-contained and safe to run locally.
It demonstrates authentication, a role check, and an ownership check in
separate layers.

```js
const express = require('express');
const app = express();
app.use(express.json());

const users = [
  { id: 1, username: 'admin', password: 'demo', role: 'admin' },
  { id: 2, username: 'alice', password: 'demo', role: 'user' }
];
const docs = [{ id: 7, ownerId: 2, title: 'Alice notes' }];

function authenticate(req, res, next) {
  const token = req.headers.authorization?.replace('Bearer ', '');
  const user = users.find((u) => `token-${u.username}` === token);
  if (!user) return res.status(401).json({ error: 'unauthenticated' });
  req.user = user;
  next();
}

function requireAdmin(req, res, next) {
  if (req.user.role !== 'admin') return res.status(403).json({ error: 'forbidden' });
  next();
}

app.get('/docs/:id', authenticate, (req, res) => {
  const doc = docs.find((d) => d.id === Number(req.params.id));
  if (!doc) return res.status(404).json({ error: 'not_found' });
  if (doc.ownerId !== req.user.id && req.user.role !== 'admin') {
    return res.status(403).json({ error: 'forbidden' });
  }
  res.json(doc);
});

app.get('/admin/audit', authenticate, requireAdmin, (req, res) => {
  res.json({ audit: [] });
});

app.listen(4000);
```

The order is deliberate: authenticate, then authorize. The document check uses
the object that will be returned. The admin route uses a reusable middleware,
so every admin route can apply the same rule.

## 9. Knowledge check

1. Define authentication and authorization in one sentence each.
2. Why is `req.query.userId` a dangerous source of identity?
3. What is the difference between a role and a permission?
4. Why should an ownership check use the record that is about to be returned?
5. What should happen to sessions when a user's role changes?
6. Why can a valid login still lead to a `403`?
7. What is the security consequence of trusting an `X-User-Id` header?

## 10. Practical exercise

Start both apps. Log in as Alice (`token-alice`) and call
`GET /api/session` on ports 3000 and 3001. Compare the responses. Then call
`GET /lab/basic-idor/api/v5/users/9` on both ports and explain, using the
middleware code, why one returns Bob's record and the other returns `403`.

## 11. Instructor notes

**Opening question:** "If the login worked, why would a request still be
forbidden?" Let students articulate the two questions before showing the
diagram.

**Demonstration:** decode the token by inspection (`token-alice`), then show
that knowing the token only proves *who* the caller claims to be. The
authorization decision is separate. Show `requireAuth` and `requireSelf` side by
side.

**Common misconceptions:** students think a role check is an object check;
students think a cookie is encrypted identity; students think `401` means "not
allowed". Correct each with a request.

**Assessment:** ask students to add a `/documents/:id` endpoint to the tiny
example and write both the owner policy and the admin override. Review whether
they checked the object after fetching it.

**Suggested duration:** 2 hours.

Previous: [Chapter 1](01-introduction-to-web-application-security.md) ·
Next: [Chapter 3 — Access Control Models](03-access-control-models.md).
