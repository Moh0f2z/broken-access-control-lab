# Module 07 — Header-Based Routing and Proxy Trust

**Difficulty:** Advanced · **App:** vulnerable (3000) and secure (3001)

Reverse proxies sometimes accept routing override headers (`X-Original-URL`, `X-Rewrite-URL`, `X-Forwarded-Prefix`). If the origin accepts them directly from clients, a request that was authorized as a public health check can be rewritten to an object endpoint.

## Learning objectives

- Explain how URL-rewrite headers work at an edge.
- Distinguish routing headers from `X-Forwarded-For` (client IP).
- Understand why the origin must not trust client-supplied rewrite headers.
- Test and harden proxy configurations.

## Endpoints

| Method | Path (prefix `/lab/header-routing`) | Vulnerable | Secure |
|---|---|---|---|
| GET | `/public/ping` | 200 | 200 |
| GET | `/public/ping` + `X-Original-URL: /api/v5/users/9` | 200 Bob | 400 |
| GET | `/public/ping` + `X-Rewrite-URL: ...` | 200 Bob | 400 |

## Quick demo

```bash
curl -s http://localhost:3000/lab/header-routing/public/ping \
  -H "Authorization: Bearer token-alice" \
  -H "X-Original-URL: /api/v5/users/9"
```

## Lesson

- [J. Header-based routing and proxy issues](lessons/j-header-routing.md)

## Code

- [`vulnerable.js`](vulnerable.js)
- [`secure.js`](secure.js)

## Exercise

See [advanced exercises](../../exercises/advanced/README.md).
