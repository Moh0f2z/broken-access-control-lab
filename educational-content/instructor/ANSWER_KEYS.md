# Instructor Answer Keys

> **Instructor use only.** Do not distribute with the student workbook.

These are grading guides, not scripts. Accept equivalent reasoning that names
the correct policy, object, and root cause.

## Part I — Terminology (model answers)

- **Authentication:** proving an identity. Lab: `POST /login` or a bearer token
  resolved by `attachUser`.
- **Authorization:** deciding whether a principal may perform an action on an
  object. Lab: `requireSelf`, `requireAdmin`, owner checks.
- **Principal:** the server's representation of the caller (`req.user`,
  `req.userId`).
- **Object:** a stored resource (user, project, document, order, wallet).
- **Identifier:** the value used to reference an object (`10`, `9`, `LAB-1`).
- **IDOR:** insecure direct object reference; an object reference without an
  authorization check.
- **BOLA:** broken object-level authorization; the API-centric name for the same
  family.
- **MFLAC:** missing function-level access control; a privileged function is
  callable by the wrong role.
- **DAC:** owner-controlled sharing. **MAC:** central classification labels.
  **RBAC:** roles → permissions. **ABAC:** attributes + policy. **ReBAC:**
  relationship graph. **Tenant:** isolation boundary. **Ownership:** the
  `ownerId` relationship. **Invariant:** a rule that must remain true.
- **TOCTOU:** check and use separated in time; state changes in between.
- **Idempotency:** repeating an operation has the same effect as doing it once.
- **Mass assignment:** binding client fields to a model without an allow-list.
- **Parser differential:** two layers parse the same input differently.

## Part II — Root causes and fixes (Level 2)

1. Basic BOLA: no owner check; fix with `requireSelf`/owner-scoped query.
2. Path normalization: guard and router disagree on trailing slash; reject
   ambiguous paths.
3. Double slash: WAF sees raw, normalizer collapses before routing; reject `//`
   and normalize before policy.
4. Version downgrade: legacy route lacks the guard; apply one policy or retire
   it.
5. Subpaths: sibling route lacks the guard; mount policy on the resource router.
6. Multi-ID: policy checks one element, handler processes all; validate every
   element.
7. Type confusion: numeric route guard, fallback route without one; one strict
   parser and one policy.
8. Alternate IDs: raw string vs parsed value; canonicalize or reject.
9. Encoding: decode-after-check and double decode; decode once, reject
   separators, authorize the result.
10. NUL: legacy truncation after the check; reject control characters.
11. Header routing: client controls rewrite after authorization; strip headers
    and authorize the final target.
12. HPP: first vs last duplicate; reject duplicates, use one value.
13. JSON pollution: raw regex sees first, parser keeps last; schema-level
    duplicate rejection.
14. Extensions: separate route lacks guard; remove or guard it.
15. Methods: guard only on GET; apply to every method/operation.
16. MFLAC: case-sensitive prefix vs case-insensitive router; explicit role
    middleware on every privileged handler.
17. Arrays/objects: truthiness accepts shapes; strict scalar validation.
18. Wildcards: free-form parser resolves unintended objects; structured routes,
    anchored grammar, catch-all denial.
19. Parent-child: parent checked, child owner not; check both edges.
20. Cross-tenant: session tenant not applied to queries/aggregates; scope every
    query and response.
21. Mass assignment: body copied into model; field allow-list and privileged
    field checks.

## Part III — Level 3 model answers

1. **Invariant:** order completion requires payment; wallet balance ≥ 0; only
   admins assign roles; documents move only along allowed transitions.
2. **Workflow:** complete order 100 while `created`; fix requires `paid`.
3. **State machine:** free string writes allow draft → approved; fix with a
   transition table and ownership.
4. **Price:** client `totalCents`/`unitCents` trusted; recompute from catalog and
   validated quantities in integer cents.
5. **Coupon:** global counter, no minimum/stacking/eligibility; per-user
   redemption, atomic usage, server-side quote.
6. **Quantity:** negative/zero/fractional accepted; integer range, stock,
   duplicate SKU normalization.
7. **Negative values:** domain checks missing; reject non-positive/invalid and
   fail closed on unknown roles.
8. **Role assignment:** any user can set any role, including self; require admin,
   allow-list, deny self-change, audit.
9. **Escalation:** scoped document role treated as global admin; separate role
   vocabularies and check global role from session.
10. **Ownership:** transfer does not check current owner; check owner, target,
    tenant, audit.
11. **Race:** `await` between balance check and debit; make check-and-debit
    atomic or conditional update.
12. **TOCTOU:** check then external call then write; claim state atomically and
    use idempotency.
13. **Double spending:** concurrent or replayed debits; atomic ledger and
    idempotency keys.
14. **Quota:** counter incremented, never compared; enforce limit before work,
    atomically, per correct identity.
15. **Multi-step:** complete without pay; bind steps to a checkout session and
    verify payment provider.
16. **Cross-feature:** report aggregates unscoped documents; apply detail policy
    to aggregates and redact DTO.
17. **Chain:** `X-User-Id` spoof → profile/report → aggregate → role
    self-promotion; fix identity header first, then scope and role policy.

## Part IV — Knowledge check answers

### Level 1

1. Authentication proves identity; authorization decides permission.
2. The client can alter requests, JS, and storage; only the server enforces.
3. `401` = unauthenticated; `403` = authenticated but forbidden.
4. A UUID is still a reference; the server must check ownership.
5. Vertical = lower role to higher function; horizontal = same role, another
   user's object.
6. DAC (over-sharing), MAC (aggregate/derived leak), RBAC (role bypass),
   ABAC (client-controlled attribute), ReBAC (stale inherited path), ownership
   (parent checked, child not), tenancy (unscoped query).

### JavaScript

7. `parseInt` reads a valid prefix and ignores trailing characters.
8. Arrays are objects and truthy, even empty ones.
9. The last duplicate key wins in V8.
10. `await` yields the event loop, allowing another request to change state
    between check and mutation.

### Level 2

11. Guard skips paths ending in `/`; Express matches the route.
12. Regex expects one slash; normalizer collapses `//` after the WAF.
13. Each version is a separate route; an old one may lack the guard.
14. Middleware is attached per registration; siblings do not inherit.
15. The handler processes every element; checking one leaves the rest
    unauthorized.
16. The fallback route matches non-numeric strings and `parseInt` coerces a
    prefix.
17. Raw string vs numeric lookup can select the same object under a different
    representation.
18. It can turn `%252F` into `/` and re-parse a path after the check.
19. The legacy parser treats U+0000 as end-of-string; validation saw the full
    string.
20. When a client can set it and authorization happens before the rewrite.
21. Guard and handler read different array elements.
22. Regex sees the first duplicate; JSON.parse keeps the last.
23. Extension route is a separate registration without the guard.
24. The guard is attached to the GET registration only.
25. Guard uses case-sensitive `startsWith`; Express matches case-insensitively.
26. Truthiness accepts arrays/objects; handlers normalize them into IDs.
27. A wildcard parser can find an object name anywhere in the tail.
28. Parent must match caller, and child owner must match parent.
29. The owner check protects the entry object, not attached aggregates.
30. Copying client fields into a model; `role`, `ownerId`, `status`,
    `balanceCents`, `tenantId`, `approved`.

### Level 3

31. A rule that must remain true across all requests.
32. The completion handler checks existence but not `paid`.
33. It makes allowed transitions explicit and rejects illegal jumps.
34. The client can change prices/totals; only the server knows the catalog.
35. It does not track per-user usage, minimums, stacking, or atomicity.
36. It can reduce the total or create a credit.
37. Domain checks reject sign/range/unknown values, not just the type.
38. A user can grant themselves a higher role.
39. A document-level role is read by a global feature.
40. The caller may not own the document; the target may be ineligible.
41. Between the balance check and the debit, across `await delay(40)`.
42. A race is one cause; TOCTOU is any check/use separation in time.
43. Replaying the same redemption/coupon or using it in two features.
44. The client can call the API directly; only the server enforces.
45. Otherwise steps can be skipped, replayed, or applied to another object.
46. The aggregate ignores per-object policy and tenant scope.
47. The identity header/trust boundary; fixing it prevents downstream spoofing.

## Part V — Final assessment rubric

**Part A (40 points):** 4 points per accurate definition/example; 6 points for
two parser differentials or three invariants; deduct for naming a payload
without a policy.

**Part B (40 points):**

- 5 baseline with two accounts and recorded identity;
- 10 correct object-level finding;
- 10 reproducible request/response evidence;
- 5 root cause in code;
- 10 fix that survives the original request and a regression test.

**Part C (20 points):** specific lab reference, honest mistake, and a test plan
that starts with identity, object inventory, and policy comparison.

**Pass:** 70/100, with at least 30/40 on the practical. A student who finds a
finding but cannot state the root cause or verify a fix has not passed the
practical.

## Grading notes

- Reward precise language: "the guard read the first query value while the
  handler read the last" beats "HPP bypass".
- Require evidence: exact request, identity, object, status, body, impact.
- Require a fix that addresses all route variants, not one payload.
- Penalize destructive testing without a reset plan or authorization.
- Do not accept "use a UUID" or "hide the button" as authorization fixes.
