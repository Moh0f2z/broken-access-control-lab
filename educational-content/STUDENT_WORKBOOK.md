# Student Workbook

> This workbook contains **no solutions**. Write your answers in the spaces
> provided or in a separate document. Instructor answers are kept in
> `instructor/ANSWER_KEYS.md`.

## How to use this workbook

1. Read the chapter before attempting its questions.
2. Reproduce every lab request yourself.
3. Write the exact request, status, body, and root cause.
4. Do not read the answer key until you have committed to an answer.
5. Restart the lab after destructive tests.

## Part I — Terminology

Define each term in your own words, then give one lab example.

| Term | Definition | Lab example |
| --- | --- | --- |
| Authentication | | |
| Authorization | | |
| Principal | | |
| Object | | |
| Object identifier | | |
| IDOR | | |
| BOLA | | |
| MFLAC | | |
| DAC | | |
| MAC | | |
| RBAC | | |
| ABAC | | |
| ReBAC | | |
| Tenant | | |
| Ownership | | |
| Invariant | | |
| TOCTOU | | |
| Idempotency | | |
| Mass assignment | | |
| Parser differential | | |

## Part II — Chapter summaries

Write a five-sentence summary of each chapter after reading it. Do not copy the
text; explain the idea to an imagined classmate.

### Level 1

1. Introduction to web application security:
2. Authentication vs authorization:
3. Access control models:
4. Broken access control:
5. IDOR and BOLA:
6. HTTP requests:

### JavaScript and method

7. Three JavaScript behaviors that affect authorization:
8. The fourteen steps of request analysis:

### Level 2

For each chapter, write one sentence naming the root cause and one sentence
naming the fix.

1. Basic BOLA:
2. Path normalization:
3. Double slash:
4. Version downgrade:
5. Subpaths:
6. Multi-ID:
7. Type confusion:
8. Alternate IDs:
9. URL encoding:
10. Null bytes:
11. Header routing:
12. HPP:
13. JSON pollution:
14. Extensions:
15. Methods:
16. MFLAC:
17. Arrays/objects:
18. Wildcards:
19. Parent-child:
20. Cross-tenant:
21. Mass assignment:

### Level 3

1. Fundamentals:
2. Workflow bypass:
3. State machine:
4. Price:
5. Coupons:
6. Quantity:
7. Negative values:
8. Role assignment:
9. Privilege escalation:
10. Ownership:
11. Race:
12. TOCTOU:
13. Double spending:
14. Quota:
15. Multi-step:
16. Cross-feature:
17. Chaining:

## Part III — Guided exercises

### Exercise 1 — Two-account baseline

Start both apps. Log in as Alice and Bob. Complete the table.

| Question | Alice | Bob |
| --- | --- | --- |
| User ID | | |
| Role | | |
| Project ID | | |
| Document ID | | |
| Order IDs | | |
| Wallet balance | | |

Then request `GET /api/session` on both ports and explain the difference between
the vulnerable and secure responses.

### Exercise 2 — Annotate a request

Capture `GET /lab/basic-idor/api/v5/users/9` from Burp or the browser. Annotate
method, path, query, headers, body, identity, object, and policy.

```text
Method:
Path:
Query:
Headers:
Body:
Authenticated identity:
Referenced object:
Policy that should apply:
Policy that actually ran:
```

### Exercise 3 — Route inventory

For module 03, list every route that returns a user. Mark whether it has an
ownership check in the vulnerable app.

| Route | Method | Owner check? | Response fields |
| --- | --- | --- | --- |
| | | | |

### Exercise 4 — Parser table

Complete the table.

| Input | `parseInt` | `Number` | `Array.isArray` | Strict integer? |
| --- | --- | --- | --- | --- |
| `"9"` | | | | |
| `"09"` | | | | |
| `"9abc"` | | | | |
| `""` | | | | |
| `[9]` | | | | |
| `{"id":9}` | | | | |

### Exercise 5 — State machine

Draw the order and document states from module 10. Mark every illegal transition
you can trigger.

```text
(space for diagram)
```

### Exercise 6 — Race timeline

Draw the five-request race from the wallet demo. Mark where each request reads,
checks, yields, and debits.

```text
(space for timeline)
```

### Exercise 7 — Finding write-up

Choose one lab finding and write it in the report format from the request
handbook. Include the exact request, response, root cause, impact, and fix.

```text
Title:
Endpoint:
Identity:
Object:
Expected:
Actual:
Root cause:
Impact:
Fix:
Evidence:
```

## Part IV — Knowledge checks

Answer without looking at the chapter. Then check the relevant section.

### Level 1

1. What is the difference between authentication and authorization?
2. Why is the client untrusted?
3. What is the difference between 401 and 403?
4. Why is a UUID not an authorization control?
5. What is vertical vs horizontal escalation?
6. Name three access-control models and one failure mode of each.

### JavaScript

7. Why is `parseInt('9abc')` equal to 9?
8. Why can `[9]` pass `if (value)`?
9. What does `JSON.parse` do with duplicate keys in V8?
10. Why is `await` a security-relevant line in a wallet handler?

### Level 2

11. Why does `/users/9/` bypass the lab's trailing-slash guard?
12. Why does the double-slash WAF miss the request?
13. Why is a version prefix not an authorization boundary?
14. Why does a subpath not inherit a sibling route's middleware?
15. Why is checking `ids[0]` insufficient?
16. Why does a numeric route constraint not validate the fallback?
17. Why can a leading zero matter?
18. Why is double decoding dangerous?
19. Why does a null byte truncate in a legacy parser?
20. When is a rewrite header dangerous?
21. Why is first-vs-last parameter parsing a vulnerability?
22. Why does a raw regex disagree with `JSON.parse`?
23. Why is an extension route a separate door?
24. Why does POST bypass the GET guard?
25. What is the root cause of the `/ADMIN/profile` bypass?
26. Why does an object shape matter to authorization?
27. Why is a wildcard resolver risky?
28. What two relationships must a nested route check?
29. Why can an owner check still leak cross-tenant data?
30. What is mass assignment, and which fields matter here?

### Level 3

31. What is an invariant?
32. Why can completion skip payment?
33. Why is a state transition table useful?
34. Why must money be recomputed server-side?
35. Why is a global coupon counter insufficient?
36. Why is a negative quantity dangerous?
37. Why is domain validation stronger than type validation?
38. What is wrong with a self-role change?
39. How can a scoped document role become global privilege?
40. Why is checking only the transfer target insufficient?
41. Where is the race window in the wallet?
42. What is the difference between a race and TOCTOU?
43. How does double spending happen without concurrency?
44. Why is a UI quota not a control?
45. Why must a multi-step transaction be bound to one session?
46. Why can a report leak after a correct owner check?
47. What is the first boundary to fix in the capstone chain?

## Part V — Practical assignments

### Assignment 1 — Secure a route

Choose one vulnerable route from module 01 or 03. Write a secure version with
strict parsing, ownership, and a minimal response. Then write three tests:
authorized, unauthorized, malformed.

### Assignment 2 — Parser defense

Add duplicate-parameter rejection to a copy of module 04. Prove that first,
last, and three-value duplicates all return `400`.

### Assignment 3 — State machine

Implement an explicit transition function for module 10 orders. Enumerate every
valid and invalid transition in a test.

### Assignment 4 — Race fix

Replace the wallet check-then-debit with a conditional update. Run five
concurrent redemptions and prove only one succeeds.

### Assignment 5 — Capstone report

Analyze module 11 and module 10 as one system. Produce a chain, a root-cause
analysis, a fix, and a regression test. Do not use a payload without explaining
the policy it violates.

## Part VI — Final assessment

**Instructions:** 60 minutes, closed book for Part A; 90 minutes practical for
Part B. Use only the local lab.

### Part A — Short answers (40 points)

1. Define authentication and authorization. (4)
2. Explain horizontal and vertical escalation with one lab example each. (6)
3. Explain why `GET /api/v5/users/9` succeeds in module 01. (4)
4. Explain two parser differentials from Level 2. (6)
5. Explain why a 403 is not the only valid denial. (4)
6. State three business invariants from module 10. (6)
7. Explain the race window in the wallet and the secure fix. (6)
8. Explain how the capstone chain combines at least two flaws. (4)

### Part B — Practical (40 points)

Given two accounts and a set of endpoints:

1. Capture a baseline for both accounts. (5)
2. Find one object-level authorization failure. (10)
3. Prove it with a request and response. (10)
4. Identify the root cause in code. (5)
5. Implement and verify a fix. (10)

### Part C — Reflection (20 points)

Write one page: which lab changed your understanding most, why, and what you
would test first on a new API. Include one mistake you made and how you found it.

## Answer spaces

Use the following pages for written answers. Label each answer with the question
number. Do not write answers next to the questions if you will share this
workbook.
