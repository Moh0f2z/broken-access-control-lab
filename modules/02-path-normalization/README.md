# Module 02 — Path Normalization and Parser Differentials

**Difficulty:** Intermediate · **App:** vulnerable (3000) and secure (3001)

Two strings can look equivalent to a router but different to a guard. This module makes that disagreement visible with trailing slashes, duplicate slashes, percent-encoded separators, and NUL bytes.

## Learning objectives

- Explain how Express mounts routers and normalizes paths.
- Show why a guard that inspects the raw URL can be bypassed.
- Understand single vs double percent-decoding.
- Explain why NUL truncation was historically dangerous and why modern parsing still requires defense.

## Endpoints

| Method | Path (prefix `/lab/path-normalization`) | Lesson | Vulnerable | Secure |
|---|---|---|---|---|
| GET | `/api/v5/users/9` | baseline | 403 | 403 |
| GET | `/api/v5/users/9/` | B | 200 | 400 |
| GET | `/api/v5/double/users//9` | C | 200 | 400 |
| GET | `/api/v5/resolve/users%2f9` | Q | 200 | 400 |
| GET | `/api/v5/resolve/users%252f9` | Q | 200 | 400 |
| GET | `/api/legacy/users/9%00` | I | 200 | 400 |

## Quick demo

```bash
# Baseline is blocked
curl -s -o /dev/null -w "%{http_code}\n" \
  http://localhost:3000/lab/path-normalization/api/v5/users/9 \
  -H "Authorization: Bearer token-alice"

# Trailing slash is not
curl -s -o /dev/null -w "%{http_code}\n" \
  http://localhost:3000/lab/path-normalization/api/v5/users/9/ \
  -H "Authorization: Bearer token-alice"
```

## Lessons

1. [B. Trailing slash](lessons/b-trailing-slash.md)
2. [C. Double slash / obfuscated paths](lessons/c-double-slash.md)
3. [Q. Path separators and URL encoding](lessons/q-encoded-separators.md)
4. [I. NUL bytes, decoding, termination](lessons/i-null-byte.md)

## Code

- [`vulnerable.js`](vulnerable.js)
- [`secure.js`](secure.js)

## Key idea

> Normalize **once**, at a trusted layer, and authorize the resolved object. If the guard and the router normalize differently, the attacker chooses the representation that pleases them.

## Exercise

See [intermediate exercises](../../exercises/intermediate/README.md) and [solutions](../../exercises/solutions/intermediate.md).
