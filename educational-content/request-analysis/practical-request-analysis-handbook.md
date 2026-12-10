# Practical Request Analysis Handbook

> **Use with:** every lab. This is the manual methodology an authorized tester
> follows before writing a single exploit. Start with the
> [lab map](../LAB_MAP.md) and the
> [basic BOLA module](../../modules/01-basic-idor/README.md).

The goal is not to "try payloads". The goal is to build a precise model of who
the caller is, which object is referenced, which policy should apply, and which
policy actually ran.

## 1. Establish scope and safety

Before touching a target:

- confirm written authorization and the exact in-scope hosts;
- use accounts the client provided, never real customer accounts;
- avoid destructive actions unless explicitly approved;
- record a baseline and a reset plan;
- for this course, use only `localhost:3000` and `localhost:3001`.

The lab resets when the process restarts. The wallet, roles, orders, exports, and
documents are in memory. Restart before a clean demonstration.

## 2. Identify the current authenticated user

Send:

```http
GET /api/session HTTP/1.1
Authorization: Bearer token-alice
```

Record the user ID, username, role, and any tenant. Then repeat with Bob and
Charlie. The session response is your identity baseline.

If the app uses cookies, inspect `Set-Cookie` at login and confirm whether the
cookie alone authenticates. Test both mechanisms separately.

## 3. Identify the role and capabilities

List what each account can do from the UI. Then inspect the API:

- admin routes;
- role changes;
- approvals and transfers;
- exports and reports;
- settings and feature flags.

Do not assume the UI inventory is complete. Search JavaScript bundles and the
route files for endpoints the UI does not expose.

## 4. Map accessible resources

For Alice, list every object she owns:

- user 10;
- project 6;
- documents 7;
- orders 100 and 102;
- wallet 10 (10000 cents).

For Bob:

- user 9;
- project 5;
- document 8;
- order 101;
- wallet 9.

Knowing both sides is what makes substitution meaningful.

## 5. Understand ownership

For each object type, identify the ownership field:

| Object | Field | Example |
| --- | --- | --- |
| user | `id` | 10 |
| project | `ownerId` | 9 |
| document | `ownerId` | 7 |
| order | `ownerId` | 100 |
| wallet | `userId` | 10 |

Then identify parent relationships: project → documents, user → projects,
tenant → users. A check on one field does not prove the others.

## 6. Capture legitimate requests

Use Burp Proxy or the browser Network tab. Capture:

- the request line and full URL;
- all headers;
- cookies and authorization;
- body and content type;
- the response status, headers, and body.

Save the request in Burp Repeater. Keep a second tab with the secure app's
equivalent request for comparison.

## 7. Identify object identifiers

Highlight every identifier in the request:

- path: `/users/10`, `/projects/6`;
- query: `?id=10`, `?user-id=10`;
- body: `{"documentId":7}`;
- nested: `/users/10/projects/6`;
- headers: `X-User-Id`, tenant headers;
- cookies: user or tenant hints.

Ask which one the handler uses and which one the policy uses.

## 8. Compare two authorized accounts

With Alice and Bob:

1. Capture Alice's request for Alice's object.
2. Capture Bob's request for Bob's object.
3. Note every difference: IDs, tokens, cookies, fields.
4. Substitute Bob's object ID into Alice's request, keeping Alice's token.
5. Observe status, body, and side effects.

A control request with Alice's own object proves the endpoint works. The test
request changes one variable.

## 9. Find endpoints returning the same object

The same user record may be returned by:

- `/api/v5/users/:id`;
- `/api/v1/users/:id`;
- `/api/v5/users/:id/details`;
- `/api/user/:id.json`;
- `/api/v5/resolve/*`.

Test all of them. A guard on one does not protect another. Use the lab map and
route source to enumerate rather than guessing blindly.

## 10. Investigate HTTP methods

For each route, try `GET`, `POST`, `PUT`, `PATCH`, `DELETE`, and `OPTIONS`.
In Burp Repeater, change the method and resend. Watch for:

- the same handler behind multiple methods;
- method override headers or `_method` parameters;
- `405` versus `404` differences that reveal route registration.

Destructive methods require a reset plan. In the lab, restart the server.

## 11. Investigate API versions

Try version prefixes and headers:

- `/api/v1`, `/api/v2`, `/api/v3`, `/api/v5`;
- `/api/latest`, `/api/beta`, `/api/internal`;
- `Accept-Version`, `X-API-Version`.

Old versions often lack newer guards and may return more fields.

## 12. Investigate related and nested resources

For a project, try:

- `/projects/:id`;
- `/projects/:id/documents`;
- `/projects/:id/members`;
- `/users/:uid/projects/:pid`;
- `/documents/:id?projectId=...`.

Change the parent, the child, and both. Check aggregates and exports, which may
use a different query from the detail view.

## 13. Compare application behavior

Record a table:

| Test | Status | Body size | Fields | Side effect |
| --- | --- | --- | --- | --- |
| Alice reads Alice | 200 | 180 | own | none |
| Alice reads Bob | 200 | 180 | Bob's | none |
| Alice completes unpaid order | 200 | 120 | completed | state changed |

Status alone is not evidence. A `200` with an empty list may still leak via
counts; a `403` may reveal existence; a `404` may be deliberate masking.

## 14. Determine whether a boundary was crossed

A real finding requires:

1. a clear policy: who should be allowed;
2. a request that violates it;
3. evidence from a controlled account;
4. an impact: disclosure, modification, escalation, or fraud;
5. a root cause in code or architecture;
6. a reproducible sequence.

If the only evidence is a different status code, keep investigating. If the
response contains another user's data, capture the exact fields and the request.

## 15. Document the finding

Use this structure:

```text
Title: BOLA allows Alice to read Bob's profile
Endpoint: GET /lab/basic-idor/api/v5/users/9
Identity: Alice (id 10, role user)
Object: Bob (id 9)
Expected: 403 or 404
Actual: 200 with Bob's email and phone
Root cause: handler fetches by path ID without an owner check
Impact: disclosure of another user's PII
Fix: requireSelf('id') or an owner-scoped query
Evidence: request/response, screenshot, test case
```

## 16. Burp Suite workflow

**Proxy → HTTP history:** filter by host and status. Find the request that
returns the object. Send to Repeater.

**Repeater:** keep tabs for Alice baseline, Alice attack, Bob control, and the
secure app. Change one thing at a time. Use "Send group in parallel" for race
tests.

**Comparer:** diff two responses to identify leaked fields.

**Decoder:** inspect URL and JSON encoding. Do not let the decoder hide the raw
request.

**Organizer:** save the final evidence requests with notes. Never rely on memory
for a report.

## 17. A complete worked loop

1. `GET /api/session` as Alice → id 10, role user.
2. `GET /api/v5/users/10` → 200, Alice.
3. `GET /api/v5/users/9` → 200, Bob. Candidate.
4. Repeat on port 3001 → 403. Policy exists in the secure reference.
5. Read `modules/01-basic-idor/vulnerable.js` → no owner check.
6. Read `secure.js` → `requireSelf('id')`.
7. Record root cause, impact, and fix.
8. Restart if any state changed.

## 18. Common analysis mistakes

- Testing only the UI's method and path.
- Treating a hidden button as a control.
- Changing several variables at once.
- Ignoring response fields because the status was `403`.
- Forgetting nested and aggregate endpoints.
- Using another person's real account.
- Reporting a payload without a policy or impact.

## 19. Practice checklist

- [ ] Two accounts, two tenants where available.
- [ ] Session baseline recorded.
- [ ] Object inventory for both accounts.
- [ ] Every identifier location marked.
- [ ] Every route variant tested.
- [ ] Every HTTP method tested safely.
- [ ] Every API version tested.
- [ ] Nested and aggregate endpoints tested.
- [ ] Evidence saved with exact requests.
- [ ] Root cause located in code.
- [ ] Fix verified against the secure app.
- [ ] State reset after destructive tests.
