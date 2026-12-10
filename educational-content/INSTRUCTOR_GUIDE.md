# Instructor Guide

This guide is for teaching the course, not for replacing it. Read the chapter
before class; the lesson contains the explanations and code.

## 1. Teaching philosophy

Use the same loop every time:

1. Explain the concept in plain language.
2. Show a small vulnerable implementation.
3. Read the HTTP request and response.
4. Reproduce the issue in the local lab.
5. Name the root cause precisely.
6. Fix the code and verify the fix.
7. Ask the student to break or defend a variation.

Do not start with payloads. A student who understands the parser and the policy
can construct tests; a student who memorized `9abc` cannot.

## 2. Before the first class

- Verify Node.js and both apps start.
- Run `npm test` and confirm 86 passing tests.
- Open the browser UI and Burp; confirm proxy traffic.
- Prepare two accounts (Alice and Bob) and one admin (Charlie).
- Know how to restart the app to reset state.
- Put the ethics and scope statement on the first slide.

## 3. Recommended teaching order

1. Level 1, Chapters 1–6.
2. JavaScript fundamentals (before Type Confusion and JSON pollution).
3. Practical Request Analysis Handbook.
4. Level 2 in numeric order. Do not skip the parser chapters; later business
   logic assumes canonical identifiers.
5. Level 3 in numeric order. Keep race conditions after state machines.
6. Capstone and final assessment.

If time is short, never cut Level 1 or the request handbook. Cut optional
misconception discussion, not the labs.

## 4. Learning objectives by module

| Module | Students should be able to |
| --- | --- |
| 01 BOLA | Identify object identifiers, test two accounts, fix with owner-scoped access |
| 02 Path | Explain trailing slash, double slash, encoding, NUL, and normalization order |
| 03 Versions | Enumerate legacy/subpath/extension routes and apply one policy |
| 04 HPP | Explain duplicate query arrays and reject ambiguity |
| 05 Types | Explain parseInt, fallback routes, prefix checks, and JSON shapes |
| 06 Methods | Test every method and attach policy to the operation |
| 07 Headers | Explain proxy trust, rewrite order, and direct backend access |
| 08 MFLAC | Distinguish function-level and object-level checks |
| 09 JSON | Explain raw-vs-parsed duplicate keys and schema validation |
| 10 Logic | State invariants, model state, recompute money, enforce atomicity |
| 11 Capstone | Chain identity, object, and aggregate flaws; fix at the boundary |

## 5. What to explain before each lab

- **BOLA:** the difference between authentication and object policy.
- **Path:** the request passes through proxy, framework, middleware, and handler;
  each may normalize differently.
- **Versions/subpaths:** every route registration is a separate door.
- **HPP/JSON:** a security decision must use the same parsed value as the
  handler.
- **Types:** route constraints are not validation; parsers coerce.
- **Methods:** middleware is registered per method.
- **Headers:** only a trusted proxy may set routing/identity headers.
- **MFLAC:** role checks belong on functions, not path strings.
- **Logic:** write the invariant before the code; the UI is not the policy.
- **Race/TOCTOU:** `await` is a yield point; check and mutate must be atomic.

## 6. Suggested live demonstrations

1. **Network tab:** show the bearer token and `Set-Cookie`.
2. **BOLA:** Alice reads her own record, then Bob's.
3. **Policy diff:** run the same request on 3001 and show `403`.
4. **Route variants:** `v5`, `v1`, `/details`, `.json`.
5. **Double slash:** show the WAF pass and the router match.
6. **JSON duplicate:** show raw body and parsed body side by side.
7. **Method:** delete Bob via `POST` while `GET` denies.
8. **MFLAC:** `/ADMIN/profile` as Alice.
9. **Business logic:** complete an unpaid order.
10. **Race:** fire five redemptions and show the negative balance.
11. **Capstone:** chain header spoof, report aggregate, self-promotion.

Always restart after destructive demos.

## 7. Questions to ask students

- Who is the caller, and where did the server learn that?
- Which object will be affected, and where is its owner stored?
- Which policy should apply, and where is it implemented?
- Which parser produced the value the policy used?
- Which parser produced the value the handler used?
- What happens if I change one variable?
- What is the smallest fix that survives every route variant?
- What evidence proves a boundary was crossed?

## 8. Common student misconceptions

| Misconception | Correction |
| --- | --- |
| "The UI hides it, so it is protected." | The API accepts requests without the UI. |
| "UUIDs prevent IDOR." | A UUID is still an object reference; authorize it. |
| "JWT means authorization." | A token proves claims; the server must enforce policy. |
| "A 403 is required for every denial." | 404 masking is valid; compare behavior and data. |
| "Only GET is vulnerable." | Write methods often have worse impact. |
| "Express rejects trailing slashes." | It matches them by default. |
| "`parseInt` validates." | It parses a prefix and ignores the rest. |
| "JSON rejects duplicate keys." | Common parsers keep the last. |
| "JavaScript is single-threaded, so no races." | `await` yields; interleavings happen. |
| "Business logic is not security." | Invariants protect money, state, and privilege. |

## 9. Evaluating understanding

Use four levels:

1. **Recall:** define IDOR, BOLA, MFLAC, TOCTOU.
2. **Application:** find the missing check in a new handler.
3. **Analysis:** explain why two layers disagree and predict the request.
4. **Creation:** write a test and a fix for a variation you have not seen.

A student who can only reproduce the lab payload is at level 1–2. Passing this
course requires level 3–4 on the capstone.

## 10. Homework

- After L1: annotate five requests from the lab.
- After L2 parser chapters: write a table of representations and parser outputs.
- After L2: test one new route variant and write a finding.
- After L3: model a checkout state machine and list every illegal transition.
- Capstone: produce a full report with reproduction, impact, root cause, and fix.

## 11. Suggested durations

| Block | Time |
| --- | --- |
| Level 1 | 10–12 hours |
| JavaScript + handbook | 6–8 hours |
| Level 2 | 18–22 hours |
| Level 3 | 18–20 hours |
| Assessment | 3 hours |

Adjust for discussion; do not compress the labs into demonstrations only.

## 12. Final assessment plan

**Part A — Written (60 min, 40%)**

- Define and distinguish authentication/authorization, IDOR/BOLA, MFLAC.
- Read a code snippet and identify the missing policy.
- Explain two parser differentials.
- State three business invariants and a test for each.

**Part B — Practical (90 min, 40%)**

- Two accounts, an endpoint set, and a written report.
- Must include exact requests, evidence, root cause, impact, and a verified fix.
- No destructive tests without a reset plan.

**Part C — Capstone presentation (10 min, 20%)**

- Chain at least two flaws.
- Explain which boundary failed first and the cheapest fix.
- Answer "what would you test next?" without notes.

## 13. Answer handling

Student answers belong in the workbook. Instructor answers are in
[`instructor/ANSWER_KEYS.md`](instructor/ANSWER_KEYS.md). Do not distribute the
answer key with the workbook. For chapter knowledge checks, use the key as a
grading guide, not a script; accept equivalent reasoning.

## 14. Safety and ethics

Repeat at the start and end:

- Only local or explicitly authorized systems.
- Only fictional or provided test accounts.
- No real user data, no public exploitation, no persistence.
- Stop and ask when a test could change real state.
- Report responsibly and keep evidence minimal.

The lab is intentionally vulnerable. Never expose it to a network.
