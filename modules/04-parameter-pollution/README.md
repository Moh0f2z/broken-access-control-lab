# Module 04 — HTTP Parameter Pollution (HPP)

**Difficulty:** Intermediate · **App:** vulnerable (3000) and secure (3001)

Duplicate query parameters are ambiguous. Express turns them into an array, but different layers may read the first value, the last value, or the array itself. This module shows a guard and a controller choosing different elements of the same array.

## Learning objectives

- Understand how Express parses duplicate query keys.
- Explain first-value vs last-value vs array behavior.
- Recognize HPP in authorization decisions.
- Reject or deterministically handle duplicates.

## Endpoints

| Method | Path (prefix `/lab/hpp`) | Lesson | Vulnerable | Secure |
|---|---|---|---|---|
| GET | `/api/user` | K | own user | own user |
| GET | `/api/user?user-id=10` | K | own user | own user |
| GET | `/api/user?user-id=10&user-id=9` | K | Bob | 400 |

## Quick demo

```bash
curl -s "http://localhost:3000/lab/hpp/api/user?user-id=10&user-id=9" \
  -H "Authorization: Bearer token-alice"
```

```json
{"user":{"id":9,"username":"bob",...},"suppliedType":"array"}
```

## Lesson

- [K. HTTP parameter pollution](lessons/k-http-parameter-pollution.md)

## Code

- [`vulnerable.js`](vulnerable.js)
- [`secure.js`](secure.js)

## Exercise

See [intermediate exercises](../../exercises/intermediate/README.md).
