# Module 05 — Type Confusion and Identifier Representations

**Difficulty:** Intermediate–Advanced · **App:** vulnerable (3000) and secure (3001)

Identifiers are strings on the wire and numbers in the database. The conversion between them is a security boundary. This module covers numeric coercion, prefix comparisons, and array/object identifiers.

## Learning objectives

- Explain `parseInt` pitfalls (`9abc` → `9`, `09` → `9`).
- Understand route regex fallbacks and unguarded catch-alls.
- Recognize prefix/substring authorization mistakes.
- Reject non-scalar identifiers in JSON.

## Endpoints

| Method | Path (prefix `/lab/type-confusion`) | Lesson | Vulnerable | Secure |
|---|---|---|---|---|
| GET | `/api/v5/users/9` | baseline | 403 | 403 |
| GET | `/api/v5/users/9abc` | G | 200 Bob | 400 |
| GET | `/api/v5/prefix/users/1` | H | 200 admin | 403 |
| POST | `/api/profile` `{"id":{"id":9}}` | P | 200 Bob | 400 |

## Quick demo

```bash
# Numeric route is guarded
curl -s -o /dev/null -w "%{http_code}\n" \
  http://localhost:3000/lab/type-confusion/api/v5/users/9 \
  -H "Authorization: Bearer token-alice"

# Suffix falls through
curl -s -o /dev/null -w "%{http_code}\n" \
  http://localhost:3000/lab/type-confusion/api/v5/users/9abc \
  -H "Authorization: Bearer token-alice"
```

## Lessons

1. [G. Type confusion](lessons/g-type-confusion.md)
2. [H. Alternate ID representations](lessons/h-alternate-ids.md)
3. [P. Wildcard / array / object IDs](lessons/p-array-object-ids.md)

## Code

- [`vulnerable.js`](vulnerable.js)
- [`secure.js`](secure.js)

## Exercise

See [advanced exercises](../../exercises/advanced/README.md) and [solutions](../../exercises/solutions/advanced.md).
