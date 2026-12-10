# Module 01 — Basic IDOR / BOLA

**Difficulty:** Beginner · **App:** vulnerable (3000) and secure (3001)

Object-level authorization is the most common API security failure. This module starts with the simplest possible version: an endpoint that loads a record by id and returns it without comparing the record's owner to the authenticated user.

## Learning objectives

- Explain the difference between "logged in" and "allowed to read this object".
- Identify the missing ownership check in a handler.
- Understand why filters and nested resources need per-object checks.
- Write a failing test and then a passing secure test.

## Endpoints

| Method | Path (prefix `/lab/basic-idor`) | Lesson | Vulnerable | Secure |
|---|---|---|---|---|
| GET | `/api/v5/users/me` | — | 200 own | 200 own |
| GET | `/api/v5/users/:id` | A | any user | self/admin only |
| GET | `/api/users?id=10,9` | F | returns both | 403 |
| GET | `/api/messages?user_id=9` | R | Bob's messages | own only |
| GET | `/api/users/:uid/projects/:pid` | S | any project | owner only |

## Quick demo

```bash
# Alice (10) reads Bob (9)
curl -s http://localhost:3000/lab/basic-idor/api/v5/users/9 \
  -H "Authorization: Bearer token-alice"

# Same request, hardened app
curl -s http://localhost:3001/lab/basic-idor/api/v5/users/9 \
  -H "Authorization: Bearer token-alice"
```

## Lessons

1. [A. Basic IDOR / BOLA](lessons/a-basic-idor-bola.md)
2. [F. Multi-ID / filter parameter abuse](lessons/f-multi-id.md)
3. [R. Object-level authorization through an extra parameter](lessons/r-query-identity.md)
4. [S. ID manipulation in nested resources](lessons/s-nested-resources.md)

## Code

- [`vulnerable.js`](vulnerable.js)
- [`secure.js`](secure.js)

## Exercise

See [beginner exercises](../../exercises/beginner/README.md) and [solutions](../../exercises/solutions/beginner.md).
