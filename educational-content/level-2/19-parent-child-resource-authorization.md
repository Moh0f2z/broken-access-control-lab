# Level 2, Chapter 19 — Parent-Child Resource Authorization

> **Lab:** [`modules/01-basic-idor`](../../modules/01-basic-idor/README.md) ·
> lesson S.

## 1. Introduction

Nested resources carry at least two identifiers: `/users/:uid/projects/:pid`.
Checking that `uid` is the caller does not prove that project `pid` belongs to
`uid`. The child can belong to someone else, be in another tenant, or be
orphaned. Parent-child authorization requires both relationships.

## 2. Technical Background

The URL expresses a hierarchy, but the database stores foreign keys. The handler
must verify that the child's foreign key matches the parent and that the parent
is authorized for the caller. A missing edge in that graph is a BOLA variant.

## 3. Why Does It Happen?

- The developer checks the parent because it is the visible identity.
- The child lookup is by global ID.
- The UI only shows children that belong to the parent, so the mismatch is
  never tested.
- The relationship can change after the page loads.

## 4. Vulnerable Code

```js
router.get('/api/users/:uid/projects/:pid', (req, res) => {
  const uid = parseInt(req.params.uid, 10);
  if (uid !== req.userId && req.user.role !== 'admin') {
    return res.status(403).json({ error: 'forbidden', parent: true });
  }

  const project = findProject(req.app.locals.db, parseInt(req.params.pid, 10));
  if (!project) return res.status(404).json({ error: 'not_found' });
  res.json({ project }); // project.ownerId is never compared to uid
});
```

## 5. Line-by-Line Explanation

- `uid` is checked against the caller, so Alice can use `uid=10`.
- `pid` is resolved globally; no condition ties it to `uid`.
- Bob's project 5 has `ownerId: 9`, but `uid=10` passes the parent check.
- The response returns the project.
- The URL looked hierarchical, but the code treated the two IDs independently.

## 6. Normal Application Behavior

```http
GET /lab/basic-idor/api/users/10/projects/6 HTTP/1.1
Authorization: Bearer token-alice
```

Project 6 belongs to Alice, so `200 OK`.

## 7. Vulnerable Behavior

```http
GET /lab/basic-idor/api/users/10/projects/5 HTTP/1.1
Authorization: Bearer token-alice
```

```http
HTTP/1.1 200 OK
{"project":{"id":5,"ownerId":9,"name":"Bob private project","confidential":true}}
```

## 8. Practical Testing Methodology

1. Map parent and child IDs for two accounts.
2. Keep the parent authorized and change only the child.
3. Keep the child authorized and change only the parent.
4. Try a child from another tenant or a deleted parent.
5. Test list, detail, update, delete, and transfer under the nested path.
6. Compare the child's owner field with the parent ID.

## 9. Request and Response Analysis

```http
GET /lab/basic-idor/api/users/10/projects/5 HTTP/1.1
Host: localhost:3000
Authorization: Bearer token-alice
```

```http
HTTP/1.1 200 OK
Content-Type: application/json

{"project":{"id":5,"ownerId":9,"name":"Bob private project","budgetCents":500000}}
```

## 10. Root Cause

The policy validates the parent identifier but not the child's relationship to
the parent, so a valid parent authorizes an unrelated child.

## 11. Secure Implementation

```js
router.get('/api/users/:uid/projects/:pid', (req, res) => {
  const uid = strictInt(req.params.uid);
  const pid = strictInt(req.params.pid);
  if (Number.isNaN(uid) || Number.isNaN(pid)) return badRequest(res, 'invalid_id');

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

## 12. Prevention

- Validate every identifier in the path.
- Fetch the child with a predicate that includes the parent and tenant.
- Check the relationship even when the parent is authorized.
- Do not rely on the UI to construct valid hierarchies.
- Test cross-account combinations systematically.

## 13. Common Misconceptions

- **"The URL structure enforces the relationship."** URLs are input, not proof.
- **"If the parent is mine, the child is mine."** Only if the foreign key says so.
- **"The list endpoint filters children."** The detail endpoint may not.

## 14. Knowledge Check

1. Why is the parent check insufficient?
2. What field proves the child belongs to the parent?
3. How would you scope the database query?
4. What happens if the child is in another tenant?
5. Which operations should be tested under a nested route?

## 15. Practical Exercise

As Alice, request projects 6 and 5 under `uid=10`. Then reverse the IDs and try
`uid=9` with Alice's project. Record every combination. Fix the handler and
verify only the legitimate pair succeeds.

## 16. Instructor Notes

Draw the graph and label the edges. Ask students which edge the URL asserts and
which edge the database stores. The bug is the unchecked edge. Suggested
duration: 60 minutes.

Previous: [Chapter 18](18-wildcard-unexpected-identifiers.md) ·
Next: [Chapter 20 — Cross-Tenant Authorization](20-cross-tenant-authorization.md).
