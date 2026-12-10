# Module 06 — HTTP Method Switching

**Difficulty:** Beginner · **App:** vulnerable (3000) and secure (3001)

Authorization is a property of the **operation**, not the HTTP verb. This module shows a delete operation that is guarded for `GET` and unguarded for `POST`, `PUT`, and `DELETE`.

## Learning objectives

- Explain how Express routes by method and path.
- Recognize method-specific guards as an anti-pattern.
- Enumerate alternate verbs for destructive operations.
- Apply one policy to every method.

## Endpoints

| Method | Path (prefix `/lab/method-bypass`) | Vulnerable | Secure |
|---|---|---|---|
| GET | `/users/delete/9` | 403 | 403 |
| POST | `/users/delete/9` | 200 deletes Bob | 403 |
| PUT | `/users/delete/9` | 200 deletes Bob | 403 |
| DELETE | `/api/users/9` | 200 deletes Bob | 403 |

## Quick demo

```bash
# Guarded
curl -s -o /dev/null -w "GET:  %{http_code}\n" \
  http://localhost:3000/lab/method-bypass/users/delete/9 \
  -H "Authorization: Bearer token-alice"

# Not guarded
curl -s -o /dev/null -w "POST: %{http_code}\n" -X POST \
  http://localhost:3000/lab/method-bypass/users/delete/9 \
  -H "Authorization: Bearer token-alice"
```

## Lesson

- [N. HTTP method switching](lessons/n-http-method-switching.md)

## Code

- [`vulnerable.js`](vulnerable.js)
- [`secure.js`](secure.js)

## Warning

The vulnerable demo deletes Bob from the in-memory store. Restart the server to reset. Tests use a fresh store per case.

## Exercise

See [beginner exercises](../../exercises/beginner/README.md).
