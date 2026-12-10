# Level 1, Chapter 5 — IDOR and BOLA from Zero

> **Prerequisites:** [Chapter 4](04-understanding-broken-access-control.md).
>
> **Learning objectives:** define object, identifier, IDOR, and BOLA; explain
> why changing an identifier can cross an authorization boundary; explain why
> UUIDs and unpredictability are not authorization; reproduce and fix a basic
> BOLA in Express.
>
> **Lab connection:** [`modules/01-basic-idor`](../../modules/01-basic-idor/README.md),
> lessons A, F, R, and S.

## 1. Objects and identifiers

An **object** is a thing the application stores or manages: a user, message,
project, document, order, invoice, wallet, or tenant.

An **object identifier** is the value used to refer to that object. Common
forms:

| Form | Example | Notes |
| --- | --- | --- |
| sequential integer | `10` | easy to enumerate |
| UUID | `550e8400-e29b-41d4-a716-446655440000` | hard to guess, still an identifier |
| slug | `alice-monthly-report` | readable, sometimes predictable |
| composite key | `tenant=acme&doc=7` | both parts matter |
| nested path | `/users/10/projects/5` | parent and child identifiers |

The server must map the identifier to the correct record **and** decide whether
the caller may access that record. Those are two separate operations.

## 2. What IDOR means

**IDOR** stands for **Insecure Direct Object Reference**. The application exposes
a reference to an internal object — usually an ID in a URL or body — and does
not verify that the caller is authorized to use it.

A direct object reference is not automatically insecure. The insecurity is the
missing authorization check. The term is popular because it describes the
symptom: the user can directly reference an object.

## 3. What BOLA means

**BOLA** stands for **Broken Object Level Authorization**. It is the API-centric
name for the same family: the API fails to enforce authorization at the level of
the individual object.

The terms overlap heavily. In this course:

- use **IDOR** when discussing the classic "change the ID" pattern;
- use **BOLA** when discussing API authorization as a category, especially in
  REST/JSON systems;
- remember that both describe an object-level authorization failure.

```mermaid
sequenceDiagram
    participant A as Alice (id 10)
    participant API as Express API
    participant DB as Data store
    A->>API: GET /api/v5/users/9<br/>Authorization: Bearer token-alice
    API->>API: authenticate -> user 10
    API->>DB: find user 9
    DB-->>API: Bob's private record
    API-->>A: 200 Bob's email and phone
    Note over API: No check that 9 == 10
```

## 4. A complete vulnerable example

The following application is intentionally insecure. It is small enough to run
and reason about completely.

```js
const express = require('express');
const app = express();

const users = [
  { id: 10, username: 'alice', email: 'alice@example.test', phone: '+1-555-0110' },
  { id: 9, username: 'bob', email: 'bob@example.test', phone: '+1-555-0109' }
];

const sessions = new Map([
  ['token-alice', 10],
  ['token-bob', 9]
]);

function authenticate(req, res, next) {
  const token = (req.headers.authorization || '').replace('Bearer ', '');
  const userId = sessions.get(token);
  if (!userId) return res.status(401).json({ error: 'unauthenticated' });
  req.userId = userId;
  next();
}

app.get('/api/users/:id', authenticate, (req, res) => {
  const user = users.find((u) => u.id === Number(req.params.id));
  if (!user) return res.status(404).json({ error: 'not_found' });
  res.json({ user });
});

app.listen(4000);
```

Alice sends `GET /api/users/9` with `Authorization: Bearer token-alice`.
Authentication succeeds, the handler finds Bob, and the response is `200` with
Bob's email and phone.

## 5. Line-by-line explanation

- `const sessions = new Map(...)` maps opaque tokens to user IDs. This is a
  stand-in for a session store. The token itself is not the identity; the map
  lookup is.
- `authenticate` extracts the bearer token, looks up the user ID, and stores it
  in `req.userId`. If the token is missing or unknown, the request stops with
  `401`.
- `app.get('/api/users/:id', ...)` declares a route with a path parameter named
  `id`. Express puts the raw string in `req.params.id`.
- `Number(req.params.id)` converts the string to a number. This is *not* a
  security control; it only makes the lookup work.
- `users.find(...)` returns the record for the requested ID, regardless of who
  is calling.
- `res.json({ user })` serializes the entire record, including private fields.

The missing line is an authorization decision between the lookup and the
response:

```js
if (user.id !== req.userId) {
  return res.status(403).json({ error: 'forbidden' });
}
```

## 6. A secure version

```js
app.get('/api/users/:id', authenticate, (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    return res.status(400).json({ error: 'invalid_id' });
  }

  const user = users.find((u) => u.id === id);
  if (!user) return res.status(404).json({ error: 'not_found' });

  if (user.id !== req.userId) {
    return res.status(403).json({ error: 'forbidden' });
  }

  res.json({
    user: {
      id: user.id,
      username: user.username,
      email: user.email,
      phone: user.phone
    }
  });
});
```

Three improvements:

1. the identifier is parsed strictly and rejected if invalid;
2. the authorization check compares the *fetched object's* owner to the
   authenticated user;
3. the response is explicitly shaped instead of spreading the record.

The third point matters when a record later gains an `internalNotes` or
`passwordHash` field. A spread would leak it automatically.

In the lab, the secure implementation uses reusable middleware:

```js
router.get('/api/v5/users/:id', requireSelf('id'), (req, res) => {
  const user = findUser(req.app.locals.db, strictInt(req.params.id));
  if (!user) return res.status(404).json({ error: 'not_found' });
  res.json({ user: privateUser(user) });
});
```

`requireSelf` rejects an ID that is not the caller (unless the caller is an
admin) before the handler runs.

## 7. Why UUIDs do not replace authorization

A UUID makes an identifier hard to guess. It does not answer "may this user read
this object?" Consider:

- the UUID is still returned to the client, so it can be copied and shared;
- UUIDs leak through logs, emails, exports, referrer headers, and other users;
- an attacker may obtain a valid UUID from a list endpoint, a search result, or
  a support ticket;
- an insider or a compromised account can use any UUID it can see;
- the authorization bug is the same; only the enumeration cost changes.

Unpredictability is **defense in depth**, not a policy. A secure system checks
the owner even when the identifier is a 128-bit random value.

### The same mistake with a different ID

Changing from an integer to a UUID does not change the code shape:

```js
// Still vulnerable: the lookup is by public ID, with no owner check
const doc = documents.find((d) => d.publicId === req.params.publicId);
res.json(doc);
```

The fix is still an authorization check on the resolved object.

## 8. Four BOLA variants in the lab

Module 01 deliberately contains four variations:

1. **A — basic BOLA.** `GET /api/v5/users/9` returns any user.
2. **F — multi-ID filter.** `GET /api/users?id=10,9` authorizes the first ID and
   returns both. The parser split the list; the policy did not.
3. **R — trusted `user_id`.** `GET /api/messages?user_id=9` uses a
   client-supplied identity instead of the session.
4. **S — nested resource.** `GET /api/users/10/projects/5` checks the parent
   `10` but not the child project's owner, which is Bob `9`.

Each variant has a different root cause but the same impact: Alice reads data
she does not own.

## 9. Testing BOLA safely

1. Log in as Alice. Capture a request that returns Alice's own object.
2. Record every identifier: path, query, body, nested parent, tenant.
3. Log in as Bob. Capture the equivalent request for Bob's object.
4. Substitute Bob's identifier into Alice's request, one at a time.
5. Compare status, body, and side effects.
6. Verify with a second object type to avoid a one-off anomaly.
7. Check list, detail, export, and nested endpoints.
8. Document the object, the identity, the request, and the response.

Use fictional accounts in this lab. On a real engagement, use accounts the
client has explicitly provided for testing.

## 10. Knowledge check

1. What is an object identifier? Give three forms.
2. What is the difference between IDOR and BOLA?
3. Why is authentication not enough to prevent BOLA?
4. Why does a UUID not fix BOLA?
5. What is wrong with checking the parent ID but not the child ID?
6. Why should the response serializer be explicit?
7. In the vulnerable example, which line should contain the owner check?
8. What would you compare between Alice's and Bob's requests?

## 11. Practical exercise

Run the vulnerable app. As Alice, request
`GET /lab/basic-idor/api/v5/users/9`. Record the response. Then request the same
path on the secure app and record the denial. Next, inspect the multi-ID route
and explain why `?id=10,9` passes the first-value check. Finally, write a fixed
version of the multi-ID route that validates every ID and rejects the whole
request if any ID is not the caller's.

## 12. Instructor notes

**Start with the object, not the acronym.** Ask students to list objects in a
banking app and who owns each. Then show how a single ID change crosses the
boundary.

**Demonstration order:** A, then F, then R, then S. Each teaches a different
lesson: missing check, inconsistent list handling, client-chosen identity, and
nested parent/child confusion.

**Common misconceptions:** "the ID is hidden in the UI"; "UUIDs are
authorization"; "the API is internal"; "the user is logged in, so the object is
theirs". Ask a student to defend each claim, then disprove it with a request.

**Suggested duration:** 2 hours.

Previous: [Chapter 4](04-understanding-broken-access-control.md) ·
Next: [Chapter 6 — Understanding HTTP Requests](06-http-requests-for-security-testing.md).
