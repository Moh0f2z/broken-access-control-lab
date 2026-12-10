# Level 2, Chapter 1 — Basic IDOR and BOLA Testing

> **Lab:** [`modules/01-basic-idor`](../../modules/01-basic-idor/README.md) ·
> lessons A, F, R, S.
>
> **Prerequisite:** Level 1, Chapter 5. This chapter turns the concept into a
> repeatable test plan; it does not re-explain what an object is.

## 1. Introduction

Basic BOLA is an object-level authorization failure on a direct read or write.
The caller is authenticated, the object identifier is valid, and the server
returns or changes the object without verifying that the caller owns it. This
chapter focuses on testing every identifier location and every object shape,
not only the obvious `/users/:id` route.

## 2. Technical Background

An API exposes a graph of objects: user → project → document → comment. Each
edge may carry an identifier in a path, query, body, or nested route. Express
places these in `req.params`, `req.query`, and `req.body`, and a handler usually
looks up the record by one of them. Authorization must run on the resolved
record. If the lookup and the policy use different identifiers, or if no policy
runs, the object is exposed.

## 3. Why Does It Happen?

- The handler fetches by primary key and returns the row.
- Authentication middleware is mistaken for authorization middleware.
- The list endpoint is scoped to the user, but the detail endpoint is not.
- A client-supplied `userId` is treated as the caller.
- A nested route checks the parent but not the child.

## 4. Vulnerable Code

```js
const express = require('express');
const router = express.Router();

router.get('/api/orders/:id', (req, res) => {
  const order = db.orders.find((o) => o.id === Number(req.params.id));
  if (!order) return res.status(404).json({ error: 'not_found' });
  res.json({ order }); // no owner check
});

router.get('/api/users/:uid/projects/:pid', (req, res) => {
  const uid = Number(req.params.uid);
  if (uid !== req.userId) return res.status(403).end(); // parent only
  const project = db.projects.find((p) => p.id === Number(req.params.pid));
  res.json({ project }); // child owner never checked
});
```

## 5. Line-by-Line Explanation

- `Number(req.params.id)` converts the path string but does not validate it
  strictly; `'100abc'` becomes `NaN`, while a lenient `parseInt` would become
  `100`.
- `db.orders.find(...)` selects by global ID, with no tenant or owner predicate.
- `if (!order)` distinguishes missing from forbidden, which may reveal object
  existence.
- `res.json({ order })` returns the whole record, including fields the caller
  should not see.
- The nested route checks `uid` but never compares `project.ownerId` to `uid`.

## 6. Normal Application Behavior

```http
GET /lab/basic-idor/api/v5/users/me HTTP/1.1
Authorization: Bearer token-alice
```

```http
HTTP/1.1 200 OK
{"user":{"id":10,"username":"alice","email":"alice@example.test"}}
```

Alice reading her own record is legitimate.

## 7. Vulnerable Behavior

```http
GET /lab/basic-idor/api/v5/users/9 HTTP/1.1
Authorization: Bearer token-alice
```

```http
HTTP/1.1 200 OK
{"user":{"id":9,"username":"bob","email":"bob@example.test","phone":"+1-555-0109"}}
```

The status is `200`, not `403`, and the body contains Bob's private fields.

## 8. Practical Testing Methodology

1. Authenticate as Alice and capture every request that returns Alice's data.
2. Mark every identifier: path, query, body, nested IDs, tenant, file name.
3. Authenticate as Bob and capture the equivalent objects.
4. Substitute one identifier at a time into Alice's request.
5. Repeat for list, detail, search, export, and nested endpoints.
6. Check write operations separately: update, delete, transfer, approve.
7. Restore state or restart the lab after destructive tests.

## 9. Request and Response Analysis

```http
GET /lab/basic-idor/api/users?id=10,9 HTTP/1.1
Authorization: Bearer token-alice
```

```http
HTTP/1.1 200 OK
{"users":[{"id":10,...},{"id":9,...}]}
```

The guard checked the first value (`10`), then the handler split the string and
returned both records. Compare the number of objects in the response with the
number the caller is allowed to see.

## 10. Root Cause

The authorization policy is either absent or evaluated against a different
identifier than the one used for the data access. In the multi-ID case, the
policy checks one element of a collection while the handler processes all
elements.

## 11. Secure Implementation

```js
router.get('/api/orders/:id', (req, res) => {
  const order = findOrder(req.app.locals.db, strictInt(req.params.id));
  if (!order) return res.status(404).json({ error: 'not_found' });
  if (order.ownerId !== req.userId && req.user.role !== 'admin') {
    return res.status(403).json({ error: 'forbidden' });
  }
  res.json({ order });
});

router.get('/api/users/:uid/projects/:pid', (req, res) => {
  const uid = strictInt(req.params.uid);
  const pid = strictInt(req.params.pid);
  if (uid !== req.userId && req.user.role !== 'admin') return res.status(403).end();

  const project = findProject(req.app.locals.db, pid);
  if (!project) return res.status(404).json({ error: 'not_found' });
  if (project.ownerId !== uid && req.user.role !== 'admin') return res.status(403).end();

  res.json({ project });
});
```

## 12. Prevention

- Authorize on the resolved record, immediately before use.
- Scope database queries by owner and tenant.
- Treat lists as collections of objects: validate every element.
- Apply the same policy to read, write, delete, export, and nested routes.
- Use a shared policy function and test it against every route.

## 13. Common Misconceptions

- **"The ID is a UUID, so it is safe."** The UUID is still a reference. Copying
  Bob's UUID works unless the server checks ownership.
- **"The endpoint returns 404, so there is no BOLA."** Deliberate masking is
  good, but a 404 can coexist with a working write endpoint.
- **"Only GET matters."** Update, delete, transfer, and approve are often more
  damaging.

## 14. Knowledge Check

1. Why does checking `req.params.uid` not protect the child project?
2. What is the difference between a scoped query and a post-fetch check?
3. Why is the multi-ID filter a collection-level policy bug?
4. Which response fields would you compare between two accounts?
5. Why should destructive tests be followed by a state reset?

## 15. Practical Exercise

Run the four module 01 lessons as Alice, then as Bob. For each, record the exact
request, status, and body. Write a policy table with columns: endpoint, action,
subject, object, required relationship. Then implement the missing checks in a
copy of the vulnerable router and rerun the tests.

## 16. Instructor Notes

Ask students to draw the object graph before testing. The most common student
mistake is checking only the URL they see in the UI; require them to inspect
list responses for hidden IDs and to test write methods. Demonstrate the
multi-ID case slowly: the bug is not the comma syntax, it is the mismatch
between "check one" and "return all". Suggested duration: 90 minutes.

Next: [Chapter 2 — Path Normalization](02-path-normalization.md).
