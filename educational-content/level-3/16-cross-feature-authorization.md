# Level 3, Chapter 16 — Cross-Feature Authorization Problems

> **Lab:** [`modules/10-business-logic`](../../modules/10-business-logic/README.md) and
> [`modules/11-advanced-authorization`](../../modules/11-advanced-authorization/README.md).

## 1. Technical explanation

Cross-feature authorization fails when two features use different role models or
object scopes. A user may be a viewer in a document feature but an editor in a
project feature; an export may read a collection that the detail view protects;
a report may aggregate data from a feature with weaker checks. Each feature is
individually "correct" and the combination is wrong.

## 2. Realistic scenario

Documents are owner-scoped. Reports aggregate documents by project. The report
endpoint checks that the caller owns the report, then returns all documents in
the project, including documents owned by other users. The detail endpoint
would deny those documents; the report bypasses it.

## 3. Vulnerable code

```js
router.get('/api/reports/:id', (req, res) => {
  const report = reports.find((r) => r.id === Number(req.params.id));
  if (!report) return res.status(404).end();
  if (report.ownerId !== req.userId && req.user.role !== 'admin') {
    return res.status(403).end();
  }

  // BUG: aggregate ignores document-level ownership.
  const documents = req.app.locals.db.documents.filter(
    (d) => d.projectId === report.projectId
  );
  res.json({ report, documents });
});
```

## 4. Detailed code explanation

- The report ownership check is correct for the report object.
- The aggregate query filters by project, not by the caller's access to each
  document.
- The response includes documents owned by other users.
- The detail endpoint's policy is never applied to the aggregate.
- The report may also include fields the detail endpoint would redact.

## 5. Identifying the underlying flaw

List every feature that reads a collection: reports, exports, search,
dashboards, notifications, audit logs. For each, ask whether it applies the same
object-level rules as the detail endpoints. Compare the field sets and the record
counts between the two views.

## 6. How to test locally

1. As Alice, request report 1 and note the documents returned.
2. Compare with `GET /api/documents/:id` for each returned document.
3. Try Bob's report as Alice.
4. Check exports for the same aggregation.
5. Try search and notification endpoints.
6. Restart to reset state.

## 7. Expected application behavior

A report returns only records the caller may read under the same policy as the
detail endpoint, or an explicitly permitted aggregate with redaction.

## 8. Actual vulnerable behavior

The report returns Alice's report plus Bob's and the administrator's documents
because they share the project or because the query is unscoped.

## 9. Secure implementation

```js
router.get('/api/reports/:id', (req, res) => {
  const report = reports.find((r) => r.id === strictInt(req.params.id));
  if (!report) return res.status(404).end();
  if (report.ownerId !== req.userId && req.user.role !== 'admin') {
    return res.status(403).end();
  }

  const documents = req.app.locals.db.documents.filter((d) => {
    if (d.projectId !== report.projectId) return false;
    return req.user.role === 'admin' || d.ownerId === req.userId;
  });

  res.json({
    report,
    documents: documents.map((d) => ({
      id: d.id,
      title: d.title,
      status: d.status
    }))
  });
});
```

The report uses the same document policy as the detail endpoint and returns a
minimal DTO.

## 10. Prevention strategies

- Define one authorization policy per object type and reuse it everywhere.
- Apply object-level checks to aggregates, exports, and search.
- Use a shared repository/service that enforces scope.
- Redact fields in aggregate DTOs.
- Compare detail and aggregate outputs in tests.
- Map every feature to the objects it reads.

## 11. Knowledge questions

1. What is a cross-feature authorization problem?
2. Why can a correct report-owner check still leak data?
3. Which features commonly bypass detail policies?
4. How would you share a policy across features?
5. Why is a minimal DTO safer for aggregates?

## 12. Instructor teaching notes

Ask students to compare a report row with the corresponding detail request. The
mismatch is the bug. Emphasize that authorization is a property of the object,
not the route. Suggested duration: 75 minutes.

Previous: [Chapter 15](15-multi-step-transaction-bypass.md) ·
Next: [Chapter 17 — Chaining Flaws](17-chaining-flaws.md).
