# Diagram Index

The Mermaid diagrams are embedded in the lessons that explain them. This index
helps an instructor find them for slides or review.

| Diagram | Lesson | Purpose |
| --- | --- | --- |
| Client-server request lifecycle | [L1.1](level-1/01-introduction-to-web-application-security.md) | Browser, server, data store, request/response |
| Authentication vs authorization | [L1.2](level-1/02-authentication-vs-authorization.md) | Identity resolution before policy evaluation |
| RBAC architecture | [L1.3](level-1/03-access-control-models.md) | Users → roles → permissions |
| ABAC architecture | [L1.3](level-1/03-access-control-models.md) | Subject, resource, action, environment attributes |
| Multi-tenant isolation | [L1.3](level-1/03-access-control-models.md) | Two tenants and a forbidden cross-edge |
| Access-control decision flow | [L1.4](level-1/04-understanding-broken-access-control.md) | Where missing/inconsistent checks fail |
| Vertical escalation | [L1.4](level-1/04-understanding-broken-access-control.md) | User → admin function |
| Horizontal escalation | [L1.4](level-1/04-understanding-broken-access-control.md) | Alice → Bob's object |
| Secure authorization architecture | [L1.4](level-1/04-understanding-broken-access-control.md) | Parse, authorize, scope, audit |
| IDOR/BOLA attack flow | [L1.5](level-1/05-idor-and-bola-from-zero.md) | Identifier change → object disclosure |
| HTTP request parsing pipeline | [L1.6](level-1/06-http-requests-for-security-testing.md) | Method/path/headers/body to policy |
| Session lifecycle | [L1.1](level-1/01-introduction-to-web-application-security.md) | Login, cookie, session lookup |
| Gateway rewrite | [L2.11](level-2/11-header-based-routing.md) | Authorization before rewrite |
| Business state machine | [L3.3](level-3/03-state-machine-manipulation.md) | Order transitions and illegal jumps |
| Race-condition timeline | [L3.11](level-3/11-race-conditions.md) | Two requests passing one balance check |
| Chain of flaws | [L3.17](level-3/17-chaining-flaws.md) | Header spoof → profile → aggregate → admin |

## Rendering

GitHub renders Mermaid in Markdown automatically. For slides, use the Mermaid
Live Editor or export SVG from a local Mermaid CLI. Keep the surrounding
explanation with the diagram; the shapes alone are not the lesson.
