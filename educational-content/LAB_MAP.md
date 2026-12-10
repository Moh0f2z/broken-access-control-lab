# Lab-to-Chapter Map

Every working lab is preserved. This table connects each module to the chapters
that teach it. A chapter may use more than one module; a module may support
several chapters.

| Lab module | Key endpoints | Chapters |
| --- | --- | --- |
| [`01-basic-idor`](../modules/01-basic-idor/README.md) | `/lab/basic-idor/api/v5/users/:id`, `/api/users?id=`, `/api/messages`, `/api/users/:uid/projects/:pid` | L1.2, L1.4, L1.5, L2.1, L2.6, L2.19 |
| [`02-path-normalization`](../modules/02-path-normalization/README.md) | trailing slash, double slash, `/resolve/*`, `/legacy/users/:id` | L1.4, L2.2, L2.3, L2.9, L2.10, L2.18 |
| [`03-api-versioning`](../modules/03-api-versioning/README.md) | `/api/v5/users/:id`, `/api/v1/users/:id`, `/details`, `/api/user/:id.:ext` | L1.4, L2.4, L2.5, L2.14 |
| [`04-parameter-pollution`](../modules/04-parameter-pollution/README.md) | `/lab/hpp/api/user?user-id=` | L1.6, L2.12 |
| [`05-type-confusion`](../modules/05-type-confusion/README.md) | numeric route, fallback `:id`, prefix route, `POST /api/profile` | L1.6, L2.7, L2.8, L2.17, L2.18 |
| [`06-http-method-bypass`](../modules/06-http-method-bypass/README.md) | `/users/delete/:id` on GET/POST/PUT, `DELETE /api/users/:id` | L1.4, L2.15 |
| [`07-header-based-routing`](../modules/07-header-based-routing/README.md) | `/public/ping` + `X-Original-URL` | L1.6, L2.11, L3.16 |
| [`08-mflac`](../modules/08-mflac/README.md) | `/admin/profile`, `/admin/settings` | L1.2, L1.4, L2.16 |
| [`09-json-parameter-pollution`](../modules/09-json-parameter-pollution/README.md) | `POST /api/get_profile` | L1.6, L2.13 |
| [`10-business-logic`](../modules/10-business-logic/README.md) | orders, checkout, role, transfer, wallet, documents, export | L3.1–L3.17, L2.21 |
| [`11-advanced-authorization`](../modules/11-advanced-authorization/README.md) | `/api/gateway/profile`, `/api/reports/:id` | L1.3, L2.20, L3.9, L3.17 |

## Reference material kept in the repository

| Path | Role |
| --- | --- |
| [`docs/`](../docs/) | Six short reference guides; useful handouts |
| [`exercises/`](../exercises/) | Beginner, intermediate, and advanced challenge sets |
| [`exercises/solutions/`](../exercises/solutions/) | Instructor solutions, separate from challenges |
| [`tests/`](../tests/) | 86 automated regression tests |
| [`postman/`](../postman/) | 43-request Postman collection |
| [`screenshots/`](../screenshots/) | Captured UI evidence |

## Recommended pairing

- Teach Level 1 before opening any exploit demo.
- Teach the JavaScript section before Level 2, Chapters 7–13 and 17.
- Teach the request handbook before Level 2, Chapter 1.
- Teach Level 2 completely before Level 3; business logic assumes object-level
  authorization is understood.
- Use the capstone only after the student can explain the root cause of each
  earlier lab without notes.
