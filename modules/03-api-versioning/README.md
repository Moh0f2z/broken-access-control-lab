# Module 03 — API Versioning and Route Variants

**Difficulty:** Intermediate · **App:** vulnerable (3000) and secure (3001)

A security policy is only as strong as its weakest route. This module shows the same object exposed through a legacy version, a sub-path, and an extension-based route, each with a different (or missing) guard.

## Learning objectives

- Inventory every version and variant of an object endpoint.
- Explain why a guard on v5 does not protect v1.
- Recognize secondary routes (`/details`, `.json`) as independent attack surface.
- Apply one policy across all representations.

## Endpoints

| Method | Path (prefix `/lab/api-versioning`) | Lesson | Vulnerable | Secure |
|---|---|---|---|---|
| GET | `/api/v5/users/:id` | baseline | 403 | 403/200 |
| GET | `/api/v1/users/:id` | D | 200 | 403 |
| GET | `/api/v5/users/:id/details` | E | 200 | 403 |
| GET | `/api/user/:id.json` | M | 200 | 403 |
| GET | `/api/user/:id` | M | 200 | 403 |

## Quick demo

```bash
# v5 is protected
curl -s -o /dev/null -w "v5: %{http_code}\n" \
  http://localhost:3000/lab/api-versioning/api/v5/users/9 \
  -H "Authorization: Bearer token-alice"

# v1 is not
curl -s -o /dev/null -w "v1: %{http_code}\n" \
  http://localhost:3000/lab/api-versioning/api/v1/users/9 \
  -H "Authorization: Bearer token-alice"
```

## Lessons

1. [D. API version downgrade](lessons/d-version-downgrade.md)
2. [E. Sub-path / endpoint variant](lessons/e-subpath-variant.md)
3. [M. Extension-based routing](lessons/m-extension-routing.md)

## Code

- [`vulnerable.js`](vulnerable.js)
- [`secure.js`](secure.js)

## Exercise

See [intermediate exercises](../../exercises/intermediate/README.md) and [solutions](../../exercises/solutions/intermediate.md).
