# Educational Content

This directory contains the complete course that accompanies the Broken Access
Control Lab. It is written to be taught in order: a student with no application
security background can begin at Level 1 and finish at Level 3, where the
capstone requires independent analysis of a chained authorization failure.

The labs are the practice ground. This directory is the book.

## How the course is organized

| Part | Purpose | Start here |
| --- | --- | --- |
| [Level 1](level-1/) | Web foundations, authentication vs authorization, access control models, IDOR/BOLA | [Chapter 1](level-1/01-introduction-to-web-application-security.md) |
| [JavaScript fundamentals](javascript/javascript-security-fundamentals.md) | The language behavior behind parser and type-confusion bugs | [JavaScript section](javascript/javascript-security-fundamentals.md) |
| [Level 2](level-2/) | Twenty-one authorization bypass families, each with a full testing methodology | [Chapter 1](level-2/01-basic-idor-bola.md) |
| [Level 3](level-3/) | Business logic, workflow, money, state, and race-condition flaws | [Chapter 1](level-3/01-business-logic-fundamentals.md) |
| [Request analysis handbook](request-analysis/practical-request-analysis-handbook.md) | The manual methodology used against every lab | [Handbook](request-analysis/practical-request-analysis-handbook.md) |
| [Course roadmap](COURSE_ROADMAP.md) | Prerequisites, durations, objectives, and the recommended order | [Roadmap](COURSE_ROADMAP.md) |
| [Instructor guide](INSTRUCTOR_GUIDE.md) | Teaching order, demonstrations, questions, and assessment | [Instructor guide](INSTRUCTOR_GUIDE.md) |
| [Student workbook](STUDENT_WORKBOOK.md) | Exercises and answer spaces that contain no solutions | [Workbook](STUDENT_WORKBOOK.md) |
| [Answer keys](instructor/ANSWER_KEYS.md) | Instructor-only solutions, kept separate from student material | [Answer keys](instructor/ANSWER_KEYS.md) |

## The teaching loop

Every technical chapter follows the same classroom rhythm:

1. Explain the concept in plain language.
2. Show a small, complete JavaScript implementation.
3. Explain the important lines and the HTTP exchange.
4. Reproduce the behavior in the local lab.
5. Name the root cause precisely.
6. Replace the code with a secure implementation.
7. Ask the student to break or defend a variation themselves.

The order matters. Students who see a payload before they understand the parser
learn to copy strings. Students who understand why two layers disagree can
construct their own tests against a new framework.

## Lab mapping

Each chapter links to the module that demonstrates it. The full map is kept in
[LAB_MAP.md](LAB_MAP.md). The short version:

- Level 1 uses `modules/01-basic-idor`, `modules/08-mflac`, and the shared
  authentication middleware.
- Level 2 uses modules 02 through 09 and the first four lessons of module 01.
- Level 3 uses `modules/10-business-logic` and
  `modules/11-advanced-authorization`.
- The request-analysis handbook is practiced against every module.

## Conventions used in the book

- **Vulnerable** means intentionally insecure code that must never be deployed.
- **Secure** means the reference implementation in the same module.
- Alice is user `10`, Bob is `9`, Charlie is the administrator `1`.
- A request shown as `GET /lab/...` is relative to `http://localhost:3000`
  for the vulnerable app or `http://localhost:3001` for the secure app.
- `token-alice` is Alice's bearer token. The browser UI also sets a `session`
  cookie, but API examples use the bearer token so the identity is explicit.
- "The lab" always means the local repository, never a public system.

## A note on ethics and scope

Every example uses fictional users and local data. The techniques are taught so
that defenders can recognize them in code review and so that authorized testers
can verify them safely. Never run these requests against a system you do not own
or have written permission to test.
