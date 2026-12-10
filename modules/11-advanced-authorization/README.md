# Module 11 — Advanced Authorization (Capstone)

**Difficulty:** Advanced · **App:** vulnerable (3000) and secure (3001)

This module combines identity trust and object-level authorization. Two patterns:

1. **Gateway identity spoofing** — an internal service trusts `X-User-Id` from any caller.
2. **Chained BOLA** — the report owner check passes, but the aggregation inside the report includes every tenant's projects and users.

## Learning objectives

- Explain why service-to-service identity must be authenticated.
- Identify aggregate endpoints as a BOLA surface.
- Chain two weaknesses into a larger impact.
- Design query-level scoping that survives future handlers.

## Endpoints

| Method | Path (prefix `/lab/advanced`) | Vulnerable | Secure |
|---|---|---|---|
| GET | `/api/gateway/profile` + `X-User-Id: 9` | 200 Bob | 400 |
| GET | `/api/reports/1` as Alice | 200 all projects/users | 200 own only |
| GET | `/api/reports/2` as Alice | 403 | 403 |

## Quick demo

```bash
# Identity spoofing
curl -s http://localhost:3000/lab/advanced/api/gateway/profile \
  -H "Authorization: Bearer token-alice" \
  -H "X-User-Id: 9"

# Chained leak
curl -s http://localhost:3000/lab/advanced/api/reports/1 \
  -H "Authorization: Bearer token-alice"
```

## Lessons

1. [Gateway identity spoofing](lessons/advanced-gateway-identity.md)
2. [Chained BOLA in an aggregate report](lessons/advanced-report-chain.md)

## Code

- [`vulnerable.js`](vulnerable.js)
- [`secure.js`](secure.js)

## Capstone

See [advanced exercises](../../exercises/advanced/README.md).
