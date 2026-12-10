# 03 — Understanding IDOR and BOLA

> **Learning goal:** recognize object-level authorization failures, distinguish IDOR from BOLA in modern API terminology, and test for them systematically without causing harm.

---

## 1. Two names, one root cause

- **IDOR** — Insecure Direct Object Reference. A classic web term: the application exposes a reference to an internal object (a numeric id, a filename, a UUID) and does not verify that the caller may use it.
- **BOLA** — Broken Object Level Authorization. The API-security term popularized by the OWASP API Security Top 10 (API1:2023). It describes the same class of failure in REST/GraphQL APIs: the endpoint authorizes the *function* but not the *object*.

The distinction is mostly vocabulary:

| Term | Typical context | Question it asks |
|---|---|---|
| IDOR | web apps, files, records | may this user reference this object? |
| BOLA | APIs, microservices | may this caller operate on this object id? |

Both fail because the code does:

```js
const order = db.orders.find((o) => o.id === Number(req.params.id));
res.json(order); // no comparison with req.userId
```

instead of:

```js
const order = db.orders.find((o) => o.id === Number(req.params.id));
if (!order) return notFound(res);
if (order.ownerId !== req.userId) return forbidden(res);
res.json(order);
```

---

## 2. Horizontal vs vertical

### Horizontal privilege escalation

Same role, different object. Alice (user 10) reads Bob's (user 9) profile.

```http
GET /lab/basic-idor/api/v5/users/9
Authorization: Bearer token-alice
```

### Vertical privilege escalation

Lower role reaches a higher-privilege function. Alice reaches the admin console.

```http
GET /lab/mflac/ADMIN/profile
Authorization: Bearer token-alice
```

### Contextual escalation

Same role and same object type, but the wrong state or relationship:

- read a document before it is approved,
- transfer a resource you do not own,
- complete an order without paying,
- redeem more wallet balance than you have through concurrency.

The business-logic module covers contextual failures.

```mermaid
flowchart TD
    A[Authenticated user] --> B{Same role?}
    B -- different object --> H[Horizontal: BOLA/IDOR]
    B -- higher function --> V[Vertical: MFLAC]
    B -- same object, wrong state --> C[Contextual: business logic]
    H --> I[Change an id]
    V --> J[Change a route / method / casing]
    C --> K[Skip a step / race / tamper]
```

---

## 3. What counts as an object reference

Attackers do not only change numeric ids. Any client-controlled value that selects a record is a candidate:

| Reference type | Example | Lab lesson |
|---|---|---|
| Numeric id | `/users/9` | A |
| Comma-separated list | `?id=10,9` | F |
| Query identity | `?user_id=9` | R |
| Nested id | `/users/10/projects/5` | S |
| Path variant | `/users/9/`, `//9` | B, C |
| Encoded separator | `users%2f9` | Q |
| Version | `/api/v1/users/9` | D |
| Sub-path | `/users/9/details` | E |
| Extension | `/user/9.json` | M |
| Duplicate query | `?user-id=10&user-id=9` | K |
| Coerced string | `/users/9abc` | G |
| Alternate representation | `09`, `0x9`, prefix `1` | H |
| Array/object | `{"id":[9]}` | P |
| Duplicate JSON key | `{"user_id":10,"user_id":9}` | L |
| Header identity | `X-User-Id: 9` | Advanced |
| Body owner field | `{"ownerId":9}` | Business D |

A robust test plan enumerates **every** way the application can name an object, not just the happy path.

---

## 4. The attack flow

```mermaid
sequenceDiagram
    participant A as Alice (attacker)
    participant API as API
    participant DB as Database

    A->>API: GET /users/10 (own profile)
    API->>DB: find(10)
    DB-->>API: Alice
    API-->>A: 200 Alice

    A->>API: GET /users/9 (guess)
    API->>DB: find(9)
    DB-->>API: Bob
    API-->>A: 200 Bob  <-- missing ownership check
```

The attacker's work is:

1. **Observe** a request that contains an object reference.
2. **Understand** the reference format and the caller's own value.
3. **Substitute** another value.
4. **Compare** the response: status, body, headers, timing.
5. **Confirm impact** using data that is clearly not the attacker's.

In an authorized test, step 5 stops at proof of access. Do not download unrelated personal data, do not modify records, and do not pivot.

---

## 5. A safe testing methodology

### 5.1 Map the object surface

For every endpoint, record:

- method and path,
- object identifier and where it appears (path, query, body, header, cookie),
- the caller's own identifier,
- the expected policy,
- the actual response for own vs other.

A spreadsheet or the lab's `applications_map.md`-style table works.

### 5.2 Establish a baseline

Create two accounts you control. Use account A to fetch A's object. Use account B to fetch B's object. Then use A to fetch B's object.

```bash
# Baseline: Alice reads Alice
curl -s http://localhost:3000/lab/basic-idor/api/v5/users/10 \
  -H "Authorization: Bearer token-alice"

# Test: Alice reads Bob
curl -s http://localhost:3000/lab/basic-idor/api/v5/users/9 \
  -H "Authorization: Bearer token-alice"
```

A `200` with Bob's data is the finding. A `403` is the expected behavior. A `404` may be intentional non-disclosure; verify with the owner's request.

### 5.3 Try representations, not just values

Once a parameter is identified, test how the parser handles:

- leading zeros (`09`),
- trailing text (`9abc`),
- whitespace (`9%20`),
- arrays (`id=9&id=10`, `id[]=9`),
- JSON types (`"9"`, `9`, `[9]`, `{"id":9}`),
- encoding (`%2f`, `%252f`, `%00`),
- casing and trailing slashes,
- alternative versions and extensions.

Module 02–05 and 09 are dedicated to these differentials.

### 5.4 Test every version and variant

Legacy APIs are a common source of missing guards. For each object route, enumerate:

```text
/api/v1/users/9
/api/v2/users/9
/api/v5/users/9
/api/v5/users/9/
/api/v5/users/9/details
/api/user/9.json
```

If any one returns another user's data, the policy is inconsistent.

### 5.5 Test state-changing operations too

Read-only IDOR is easy to spot. Destructive and financial operations are more damaging:

- `POST /orders/100/complete`,
- `PUT /users/10/role`,
- `POST /documents/8/transfer`,
- `DELETE /users/9`.

Check the same object identifiers in bodies and headers.

### 5.6 Confirm with a second identity

A response that looks like another user's data might be public data. Confirm by logging in as the supposed owner and comparing. In the lab, the owner check is unambiguous because the data is fictional and seeded.

---

## 6. Impact

| Impact | Example |
|---|---|
| Confidentiality | read messages, documents, invoices, PII |
| Integrity | modify another user's profile, transfer ownership, change roles |
| Availability | delete another user's resources |
| Financial | complete unpaid orders, manipulate prices, drain wallets |
| Compliance | cross-tenant data exposure, privacy breach |
| Chained | BOLA + weak admin route = full account takeover |

Severity depends on what the object contains, whether the attacker can write, and how many objects are enumerable. A sequential integer id over a large table is worse than a random UUID that is only guessable through another leak.

---

## 7. Why developers make this mistake

- The UI only shows the user's own links, so the developer assumes the API is only called that way.
- The route is "my profile", so the id is assumed to be the caller's.
- A helper such as `getUser(id)` is reused by an admin route and a user route; the ownership check lives only in the admin controller.
- A new API version is generated from an old one and the guard is not copied.
- A framework auto-binds a body field (`ownerId`) into the model.
- The developer checks `req.user` exists but not that it matches the object.
- The developer uses a role check for an object-level operation.

The lab's vulnerable code contains comments at each missing check, so students can see the exact omission.

---

## 8. Remediation

### 8.1 Enforce ownership at the data boundary

```js
function loadOwnedOrder(req, res, next) {
  const order = findOrder(req.app.locals.db, strictInt(req.params.id));
  if (!order) return notFound(res);
  if (order.ownerId !== req.userId && req.user.role !== 'admin') {
    return forbidden(res);
  }
  req.order = order;
  next();
}
```

### 8.2 Use unguessable identifiers where appropriate

UUIDs reduce enumeration but do **not** replace authorization. A leaked UUID still grants access if the guard is missing. Use them as defense in depth, not as the control.

### 8.3 Scope queries by the subject

```js
// Instead of findById(id)
const order = db.orders.find((o) => o.id === id && o.ownerId === req.userId);
```

This is simple and effective for direct ownership. For shared resources, use an explicit membership table.

### 8.4 Check every object in a nested path

```js
if (project.ownerId !== req.userId) return forbidden(res);
if (document.projectId !== project.id) return forbidden(res);
```

### 8.5 Test the negative cases

Every endpoint should have tests for:

- owner → 200,
- other user → 403,
- admin → 200 (if the policy allows),
- missing object → 404,
- malformed id → 400.

The secure suite in this repository is the reference.

---

## 9. Common misconceptions

| Misconception | Reality |
|---|---|
| "The UI does not show the id, so it is safe." | The API is directly reachable. |
| "We use UUIDs." | UUIDs prevent guessing, not unauthorized access. |
| "The user must be logged in." | Authentication is assumed in every lesson. |
| "We check the role." | Role checks do not check the object. |
| "The WAF blocks it." | The WAF may see a different path than the router. |
| "Only admins know the id." | Ids leak through exports, emails, logs, and other endpoints. |
| "It returns 404, so it is secure." | Verify whether the owner also gets 404; behavior may be inconsistent. |

---

## 10. Lab exercises

### Beginner

1. As Alice, read Bob's profile in Module 01.
2. Identify the line that should contain the ownership check.
3. Add the check and confirm the vulnerable test now fails (because the flaw is fixed) and the secure test still passes.

### Intermediate

1. Test every route in Module 01 with both Alice and Bob.
2. Build a table: endpoint, object, expected, actual.
3. Find the multi-id and nested-resource flaws without reading the lesson first.

### Advanced

1. Chain Module 11's gateway header with Module 01's report aggregation.
2. Explain why the report owner check passes while the response still leaks other users' projects.
3. Propose a query-level fix that makes the leak impossible even if a future handler forgets to filter.

---

## 11. Key takeaways

- IDOR and BOLA are the same root cause: the object is not authorized.
- Authentication does not help; the attacker is a valid user.
- Enumerate every representation of an object reference.
- Check the exact object that will be returned or modified.
- Nested resources require checks on every object.
- UUIDs are not authorization.
- The negative test (other user → 403) is as important as the positive test.

Next: [04 — HTTP request processing](04-http-request-processing.md).
