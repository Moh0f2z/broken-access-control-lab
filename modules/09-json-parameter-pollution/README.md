# Module 09 — JSON Parameter Pollution

**Difficulty:** Advanced · **App:** vulnerable (3000) and secure (3001)

JSON allows duplicate keys. `JSON.parse` silently keeps the last one. A validator that scans the raw body with a regex may see the first. This module turns that disagreement into an authorization bypass.

## Learning objectives

- Explain duplicate JSON keys and parser behavior.
- Understand why `JSON.parse` is not a validation layer.
- Capture and inspect the raw body.
- Reject ambiguous JSON before trusting the parsed object.

## Endpoints

| Method | Path (prefix `/lab/json-pollution`) | Body | Vulnerable | Secure |
|---|---|---|---|---|
| POST | `/api/get_profile` | `{"user_id":10}` | 200 Alice | 200 Alice |
| POST | `/api/get_profile` | `{"user_id":9}` | 403 | 403 |
| POST | `/api/get_profile` | `{"user_id":10,"user_id":9}` | 200 Bob | 400 |

## Quick demo

```bash
curl -s -X POST http://localhost:3000/lab/json-pollution/api/get_profile \
  -H "Authorization: Bearer token-alice" \
  -H "Content-Type: application/json" \
  --data '{"user_id":10,"user_id":9}'
```

## Lesson

- [L. JSON parameter pollution](lessons/l-json-pollution.md)

## Code

- [`vulnerable.js`](vulnerable.js)
- [`secure.js`](secure.js)

## Exercise

See [advanced exercises](../../exercises/advanced/README.md).
