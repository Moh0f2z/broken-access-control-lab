# Educational Content Index

This is the master index for the complete course and instructor handbook that
accompanies the Broken Access Control Lab.

The labs remain in `modules/`, `vulnerable-app/`, and `secure-app/`. The
teaching material lives in [`educational-content/`](educational-content/).

## Start here

- [Course overview and conventions](educational-content/README.md)
- [Course roadmap](educational-content/COURSE_ROADMAP.md)
- [Lab-to-chapter map](educational-content/LAB_MAP.md)
- [Instructor guide](educational-content/INSTRUCTOR_GUIDE.md)
- [Student workbook](educational-content/STUDENT_WORKBOOK.md)
- [Instructor answer keys](educational-content/instructor/ANSWER_KEYS.md)
- [Diagram index](educational-content/DIAGRAMS.md)

## Part I — Beginner foundations

| Chapter | Topic | Lab |
| --- | --- | --- |
| [1](educational-content/level-1/01-introduction-to-web-application-security.md) | Introduction to web application security | Browser UI, `/api/health` |
| [2](educational-content/level-1/02-authentication-vs-authorization.md) | Authentication vs authorization | `POST /login`, `GET /api/session` |
| [3](educational-content/level-1/03-access-control-models.md) | DAC, MAC, RBAC, ABAC, ReBAC, ownership, tenancy | Modules 01, 08, 11 |
| [4](educational-content/level-1/04-understanding-broken-access-control.md) | Broken access control and privilege escalation | Modules 01, 03, 08 |
| [5](educational-content/level-1/05-idor-and-bola-from-zero.md) | IDOR and BOLA from zero | Module 01 |
| [6](educational-content/level-1/06-http-requests-for-security-testing.md) | Reading HTTP requests for security testing | All modules |

## Part II — JavaScript and request analysis

- [JavaScript Security Fundamentals](educational-content/javascript/javascript-security-fundamentals.md)
- [Practical Request Analysis Handbook](educational-content/request-analysis/practical-request-analysis-handbook.md)

## Part III — Intermediate authorization testing

1. [Basic IDOR and BOLA](educational-content/level-2/01-basic-idor-bola.md)
2. [Path normalization](educational-content/level-2/02-path-normalization.md)
3. [Double slash and URL parsing](educational-content/level-2/03-double-slash-url-parsing.md)
4. [API version downgrade](educational-content/level-2/04-api-version-downgrade.md)
5. [Subpath and endpoint variants](educational-content/level-2/05-subpath-endpoint-variants.md)
6. [Multi-ID and filter authorization](educational-content/level-2/06-multi-id-filter-authorization.md)
7. [Type confusion](educational-content/level-2/07-type-confusion.md)
8. [Leading zeros and alternate IDs](educational-content/level-2/08-leading-zeros-alternate-ids.md)
9. [URL encoding and decoding](educational-content/level-2/09-url-encoding-decoding.md)
10. [Null bytes and parser differences](educational-content/level-2/10-null-byte-parser-differences.md)
11. [Header-based routing](educational-content/level-2/11-header-based-routing.md)
12. [HTTP parameter pollution](educational-content/level-2/12-http-parameter-pollution.md)
13. [JSON parameter pollution](educational-content/level-2/13-json-parameter-pollution.md)
14. [Extension-based route matching](educational-content/level-2/14-extension-based-route-matching.md)
15. [HTTP method switching](educational-content/level-2/15-http-method-switching.md)
16. [Missing function level access control](educational-content/level-2/16-mflac.md)
17. [Array and nested object parameters](educational-content/level-2/17-array-nested-object-parameters.md)
18. [Wildcards and unexpected identifiers](educational-content/level-2/18-wildcard-unexpected-identifiers.md)
19. [Parent-child resource authorization](educational-content/level-2/19-parent-child-resource-authorization.md)
20. [Cross-tenant authorization](educational-content/level-2/20-cross-tenant-authorization.md)
21. [Mass assignment](educational-content/level-2/21-mass-assignment.md)

## Part IV — Advanced business logic

1. [Business logic fundamentals](educational-content/level-3/01-business-logic-fundamentals.md)
2. [Workflow bypass](educational-content/level-3/02-workflow-bypass.md)
3. [State machine manipulation](educational-content/level-3/03-state-machine-manipulation.md)
4. [Price manipulation](educational-content/level-3/04-price-manipulation.md)
5. [Discount and coupon logic](educational-content/level-3/05-discount-coupon-logic.md)
6. [Quantity manipulation](educational-content/level-3/06-quantity-manipulation.md)
7. [Negative and unexpected values](educational-content/level-3/07-negative-unexpected-values.md)
8. [Unauthorized role assignment](educational-content/level-3/08-unauthorized-role-assignment.md)
9. [Privilege escalation through business logic](educational-content/level-3/09-privilege-escalation-business-logic.md)
10. [Ownership manipulation](educational-content/level-3/10-ownership-manipulation.md)
11. [Race conditions](educational-content/level-3/11-race-conditions.md)
12. [TOCTOU](educational-content/level-3/12-toctou.md)
13. [Double spending](educational-content/level-3/13-double-spending.md)
14. [Quota and rate limits](educational-content/level-3/14-quota-rate-limit-logic.md)
15. [Multi-step transaction bypass](educational-content/level-3/15-multi-step-transaction-bypass.md)
16. [Cross-feature authorization](educational-content/level-3/16-cross-feature-authorization.md)
17. [Chaining flaws](educational-content/level-3/17-chaining-flaws.md)

## Existing reference material

The original six guides in [`docs/`](docs/) remain useful quick references.
The course chapters are longer and are intended to be taught in sequence; the
`docs/` files are summaries you can hand out after a lesson.
