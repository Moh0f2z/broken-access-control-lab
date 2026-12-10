# Module 08 — Missing Function Level Access Control (MFLAC)

**Difficulty:** Beginner · **App:** vulnerable (3000) and secure (3001)

Function-level access control protects **what** a user can do (admin settings, role management), independent of which object they address. This module shows a guard that checks a case-sensitive path prefix while Express routing is case-insensitive.

## Learning objectives

- Distinguish function-level from object-level authorization.
- Explain why changing case is not a vulnerability by itself.
- Identify the implementation mistake that makes case matter.
- Attach role checks to handlers, not to path spellings.

## Endpoints

| Method | Path (prefix `/lab/mflac`) | Vulnerable | Secure |
|---|---|---|---|
| GET | `/admin/profile` as Alice | 403 | 403 |
| GET | `/ADMIN/profile` as Alice | 200 admin data | 404 |
| GET | `/admin/profile` as Charlie | 200 | 200 |

## Quick demo

```bash
curl -s -o /dev/null -w "lower: %{http_code}\n" \
  http://localhost:3000/lab/mflac/admin/profile \
  -H "Authorization: Bearer token-alice"

curl -s -o /dev/null -w "upper: %{http_code}\n" \
  http://localhost:3000/lab/mflac/ADMIN/profile \
  -H "Authorization: Bearer token-alice"
```

## Lesson

- [O. Missing function level access control](lessons/o-mflac.md)

## Code

- [`vulnerable.js`](vulnerable.js)
- [`secure.js`](secure.js)

## Exercise

See [beginner exercises](../../exercises/beginner/README.md).
