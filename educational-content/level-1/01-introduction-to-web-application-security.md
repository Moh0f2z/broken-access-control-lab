# Level 1, Chapter 1 — Introduction to Web Application Security

> **Prerequisites:** none. This chapter assumes you have used a browser but have
> never inspected an HTTP request.
>
> **Learning objectives:** describe the client-server model; read a raw HTTP
> request and response; name the purpose of the common methods, status codes,
> headers, cookies, and JSON; explain where a session fits; use the browser
> developer tools to observe traffic.
>
> **Lab connection:** start the vulnerable app and open
> `http://localhost:3000`; the landing page is the system you will learn to
> analyze.

## 1. A web application is two programs talking

A web application has at least two programs:

- the **client**, usually a browser, which displays a user interface;
- the **server**, which runs application code and stores data.

The client and server may run on the same laptop during development, but they
communicate as if they were far apart. The browser sends a **request**; the
server sends a **response**. Everything in web security happens somewhere in
that conversation.

```mermaid
sequenceDiagram
    participant U as User
    participant B as Browser (client)
    participant S as Express server
    participant D as Data store
    U->>B: types a URL or clicks a button
    B->>S: HTTP request (method, path, headers, body)
    S->>D: read or write data
    D-->>S: records
    S-->>B: HTTP response (status, headers, body)
    B-->>U: renders HTML or updates the page
```

The important security idea is that **the client is not trusted**. A browser
can be modified, a request can be replayed with `curl`, and JavaScript in the
page can be changed by the user. Any decision that protects data must be made
again on the server.

### Front end, back end, and API

The **front end** is the code that runs in the browser: HTML for structure, CSS
for appearance, and JavaScript for behavior. The **back end** is the code that
runs on the server. An **API** (application programming interface) is the
contract between them: a set of URLs, methods, inputs, and response formats.

In this lab the browser UI is a thin front end. The real security decisions are
in Express routes under `vulnerable-app/` and `secure-app/`.

## 2. HTTP and HTTPS

**HTTP** (HyperText Transfer Protocol) is the language of requests and
responses. **HTTPS** is HTTP carried inside TLS, which encrypts the connection
and authenticates the server certificate. HTTPS protects data in transit; it
does not fix broken authorization. A request over HTTPS can still ask for
another user's record and receive it.

A raw HTTP request looks like this:

```http
GET /lab/basic-idor/api/v5/users/9 HTTP/1.1
Host: localhost:3000
Authorization: Bearer token-alice
Accept: application/json
Connection: close
```

Its parts are:

1. **Request line:** method, path, protocol version.
2. **Headers:** metadata such as the host, accepted formats, cookies, and
   credentials.
3. **Blank line:** separates headers from the body.
4. **Body:** optional data, common with `POST`, `PUT`, and `PATCH`.

A response looks like this:

```http
HTTP/1.1 200 OK
Content-Type: application/json; charset=utf-8
Content-Length: 142
Set-Cookie: session=token-alice; HttpOnly; SameSite=Lax

{"user":{"id":9,"username":"bob","name":"Bob User","role":"user"}}
```

The status line contains the protocol version, a three-digit status code, and a
reason phrase. The body here is JSON.

## 3. HTTP methods

A method states the intended operation. It is a convention enforced by the
application, not a security boundary by itself.

| Method | Typical meaning | Safe to repeat? | Has a body? |
| --- | --- | --- | --- |
| `GET` | read a resource | yes, should not change state | rarely |
| `POST` | create or trigger an action | no, may create duplicates | often |
| `PUT` | replace a resource | yes, if implemented correctly | often |
| `PATCH` | partially update | not necessarily | often |
| `DELETE` | remove a resource | yes, deleting twice is usually harmless | rarely |
| `HEAD` | same as `GET` without the body | yes | no |
| `OPTIONS` | ask which methods are allowed | yes | no |

Two mistakes recur in authorization bugs:

- assuming only `GET` needs a permission check, while `POST`, `PUT`, or
  `DELETE` reach the same data through a different route;
- treating `GET` as automatically safe when the handler actually changes state.

The lab's method-switching lesson is in
[`modules/06-http-method-bypass`](../../modules/06-http-method-bypass/README.md).
The theory is in [Level 2, Chapter 15](../level-2/15-http-method-switching.md).

## 4. Status codes

The first digit groups the result:

| Range | Meaning | Examples |
| --- | --- | --- |
| `1xx` | informational | `100 Continue` |
| `2xx` | success | `200 OK`, `201 Created`, `204 No Content` |
| `3xx` | redirection | `301 Moved Permanently`, `304 Not Modified` |
| `4xx` | client error | `400 Bad Request`, `401 Unauthorized`, `403 Forbidden`, `404 Not Found` |
| `5xx` | server error | `500 Internal Server Error` |

Two distinctions matter constantly in access-control testing:

- **`401 Unauthorized`** actually means *unauthenticated*. The server does not
  know who you are, or the credentials are missing/invalid.
- **`403 Forbidden`** means the server knows who you are but refuses the action.

A `404` is sometimes deliberately returned instead of `403` to avoid revealing
that another user's object exists. That is a defensible design choice, but it
means you cannot judge authorization from the status code alone. Compare the
behavior of two accounts, not just the number.

## 5. Headers

Headers carry metadata. Common request headers:

| Header | Purpose |
| --- | --- |
| `Host` | which virtual host the client wants |
| `Authorization` | credentials, for example `Bearer token-alice` |
| `Cookie` | stored name/value pairs sent back to the server |
| `Content-Type` | format of the request body |
| `Accept` | formats the client can handle |
| `User-Agent` | client software description |
| `Origin` | origin that initiated a browser request |

Common response headers:

| Header | Purpose |
| --- | --- |
| `Content-Type` | format of the response body |
| `Set-Cookie` | asks the browser to store a cookie |
| `Location` | redirect target |
| `Cache-Control` | caching rules |
| `Content-Security-Policy` | restricts what the page may load or execute |

Headers are input. They can influence routing, identity, caching, and content
negotiation. A server that trusts `X-User-Id` from the public internet has
turned a header into an authentication bypass. The lab demonstrates this in
[`modules/07-header-based-routing`](../../modules/07-header-based-routing/README.md)
and [Level 2, Chapter 11](../level-2/11-header-based-routing.md).

## 6. Cookies and sessions

HTTP is stateless: each request is independent. To remember a logged-in user,
the server gives the browser a **cookie**, a small name/value pair. The browser
sends it automatically on later requests to the same site.

A typical login flow:

```mermaid
sequenceDiagram
    participant B as Browser
    participant S as Server
    B->>S: POST /login {username, password}
    S->>S: verify password, create session
    S-->>B: 200 + Set-Cookie: session=abc123; HttpOnly
    B->>S: GET /account (Cookie: session=abc123)
    S->>S: look up session, attach user
    S-->>B: account page
```

A **session** is the server-side record associated with a session identifier.
The cookie carries the identifier, not necessarily the user's identity. Good
session cookies are:

- `HttpOnly`, so JavaScript cannot read them;
- `Secure`, so they are sent only over HTTPS;
- `SameSite`, to reduce cross-site request forgery;
- random and unguessable;
- invalidated on logout and privilege changes.

The lab uses a deliberately simple `session=token-alice` cookie so the browser
UI can authenticate without extra machinery. That is a teaching shortcut, not a
model for production. The bearer token `token-alice` is equally easy to guess,
which keeps attention on authorization rather than on token strength.

## 7. REST APIs and JSON

**REST** is a style for designing APIs around resources. A resource is a thing
such as a user, order, or document. URLs identify resources, methods describe
operations, and representations (usually JSON) carry the data.

```http
GET    /api/users/10
GET    /api/users/10/projects
POST   /api/orders
PATCH  /api/orders/100
DELETE /api/documents/7
```

**JSON** (JavaScript Object Notation) is a text format for objects, arrays,
strings, numbers, booleans, and `null`:

```json
{
  "id": 100,
  "ownerId": 10,
  "status": "created",
  "items": [{ "sku": "LAB-1", "qty": 1, "unitCents": 4900 }]
}
```

JSON is not JavaScript, even though it looks similar. It has no comments, no
functions, no `undefined`, and stricter number syntax. Servers parse it into
language values; the parser's behavior on duplicate keys or wrong types is a
security-relevant detail. See [JavaScript Fundamentals](../javascript/javascript-security-fundamentals.md)
and [Level 2, Chapter 13](../level-2/13-json-parameter-pollution.md).

## 8. What the browser actually sends

Open the lab, press `F12`, choose **Network**, and reload. Select a request and
inspect:

- the **method** and **URL**;
- the **request headers**, including `Cookie` or `Authorization`;
- the **request body**, if any;
- the **status code**;
- the **response headers** and **response body**.

This is the same information Burp Suite shows. The browser is enough for the
first lessons; Burp becomes valuable when you need to replay, edit, and compare
requests systematically. The methodology is in the
[Practical Request Analysis Handbook](../request-analysis/practical-request-analysis-handbook.md).

## 9. A first safe observation in the lab

Start the vulnerable app:

```powershell
npm start
```

Then request the health endpoint:

```http
GET /api/health HTTP/1.1
Host: localhost:3000
```

Expected response:

```json
{ "ok": true, "mode": "vulnerable", "users": 15 }
```

Now log in as Alice and read your own profile:

```http
GET /lab/basic-idor/api/v5/users/me HTTP/1.1
Host: localhost:3000
Authorization: Bearer token-alice
```

The response contains Alice's private record. This is legitimate. In
[Chapter 5](05-idor-and-bola-from-zero.md) you will change the identifier and
observe what the vulnerable app does.

## 10. Knowledge check

1. Which part of an HTTP message tells the server the requested resource?
2. What is the difference between `401` and `403`?
3. Why is a cookie not the same thing as a session?
4. Why can HTTPS not prevent an IDOR vulnerability?
5. What does it mean to say that the client is untrusted?
6. Which HTTP method would you expect for creating an order, and why?
7. What is the security relevance of the `Authorization` header?

Answers are in the instructor answer key. Write your own answers first.

## 11. Practical exercise

In the browser developer tools, capture the request made when you click
**Login** in the vulnerable UI. Record the method, path, request body, response
status, and the `Set-Cookie` header. Then capture the request made by a
one-click demo. Explain in one paragraph which parts of the second request tell
the server who the caller is.

## 12. Instructor notes

**What to explain before the demo:** the request/response model and the fact
that the browser is only a convenience. Ask students where they think the
identity is stored. Many will say "in the browser", which is a useful wrong
answer to correct: the browser stores a credential; the server maps it to a
user.

**Live demonstration:** use the Network tab, not only the lab UI. Show the raw
`Authorization` header and the `Set-Cookie` response. Then run the same request
with `curl` to prove the browser is not special.

**Questions to ask:**

- If a page hides a button, is the action protected?
- If the URL is unguessable, is the object protected?
- What changes when the request comes from `curl` instead of Chrome?

**Common mistakes:** students equate encryption with authorization; students
think a `403` is always required for a denial; students assume `GET` cannot
change state. Address each with a concrete request.

**Suggested duration:** 90 minutes, including the developer-tools exercise.

Next: [Chapter 2 — Authentication vs Authorization](02-authentication-vs-authorization.md).
