# Level 1, Chapter 3 — Understanding Access Control Models

> **Prerequisites:** [Chapter 2](02-authentication-vs-authorization.md).
>
> **Learning objectives:** explain seven access-control models; choose an
> appropriate model for a scenario; identify the implementation mistakes each
> model invites; describe how a tester evaluates each model.
>
> **Lab connection:** [`modules/01-basic-idor`](../../modules/01-basic-idor/README.md)
> (ownership), [`modules/08-mflac`](../../modules/08-mflac/README.md)
> (function-level roles), and
> [`modules/11-advanced-authorization`](../../modules/11-advanced-authorization/README.md)
> (tenant and gateway boundaries).

An **access control model** is a rule for deciding who may do what. The model is
a design; the code is an implementation. Most authorization bugs are not caused
by choosing an unusual model. They are caused by the implementation checking a
different question than the model requires.

## 1. Discretionary Access Control (DAC)

**How it works.** The owner of a resource decides who else may access it. The
classic example is a file whose owner grants read permission to another user or
group.

**Real-world example.** Shared documents where the creator clicks "Share" and
adds a colleague as viewer or editor.

**Advantages.** Flexible; users can collaborate without an administrator;
intuitive for personal content.

**Disadvantages.** Users may grant access too broadly; revocation is difficult
when sharing is transitive; the system must track per-object grants reliably.

**Common implementation mistakes.**

- trusting a client-supplied `ownerId` when creating or transferring a resource;
- checking the owner on read but not on share/transfer;
- allowing the recipient of a share to re-share beyond policy;
- treating a share link as authorization for every endpoint that mentions the
  object.

**How testers evaluate it.** Map every object to its owner. Attempt to read,
update, delete, share, and transfer as a non-owner. Check whether the share
endpoint validates the target and the caller. Inspect whether ownership can be
changed through mass assignment.

The lab's document transfer endpoint is a DAC failure: any authenticated user
can transfer any document because the current owner is never checked. See
[Level 3, Chapter 10](../level-3/10-ownership-manipulation.md).

## 2. Mandatory Access Control (MAC)

**How it works.** A central authority assigns classification labels to subjects
and objects. Access is granted only when the subject's clearance dominates the
object's label. Users cannot override the policy.

**Real-world example.** Government or military systems with
`public < secret < top-secret` labels, or a hospital system separating
`normal` and `restricted` patient records.

**Advantages.** Strong, centrally enforced; resistant to user error; supports
information-flow rules.

**Disadvantages.** Rigid; administration is expensive; over-classification
reduces usability; implementing "no read up, no write down" correctly is hard.

**Common implementation mistakes.**

- comparing labels as strings when the order is not lexicographic;
- forgetting to reclassify derived data (a report containing secret rows);
- enforcing labels on direct reads but not on search, export, or aggregation;
- letting an administrator bypass the model without an audited break-glass path.

**How testers evaluate it.** Identify the label hierarchy and the subject
clearance. Try every direction: read up, write down, aggregate, export, and
search. Pay special attention to derived resources. A user may be allowed to
read ten public records but not allowed to infer a secret from their aggregate.

## 3. Role-Based Access Control (RBAC)

**How it works.** Permissions are assigned to roles; users are assigned to
roles. The server checks whether the user's role includes the required
permission for an action.

```mermaid
flowchart LR
    U1[Alice] --> R1[Member]
    U2[Bob] --> R1
    U3[Charlie] --> R2[Administrator]
    R1 --> P1[read:document]
    R1 --> P2[create:order]
    R2 --> P1
    R2 --> P3[manage:users]
    R2 --> P4[read:audit]
```

**Real-world example.** A SaaS product with Viewer, Member, Manager, and Admin
roles. An e-commerce back office with Support, Finance, and Administrator.

**Advantages.** Simple to explain and audit; maps to job functions; reduces
per-user configuration; works well with middleware.

**Disadvantages.** Role explosion as exceptions accumulate; coarse granularity;
hard to express "Alice may edit this one document because she is its owner";
role assignment itself becomes a privileged operation.

**Common implementation mistakes.**

- checking a role name supplied in the request body;
- protecting one route variant but not its aliases;
- a case-sensitive prefix check against routes that the framework matches
  case-insensitively;
- allowing users to assign roles to themselves;
- granting admin as a default when the role is missing;
- failing open on an unknown role.

**How testers evaluate it.** Enumerate every role and every function. Compare
the lowest-privilege account with the highest. Try each function with the lower
role, including alternate methods, paths, and versions. Then try to modify your
own role. The lab's role endpoint is in module 10; the capstone's MFLAC bypass is
in module 08.

## 4. Attribute-Based Access Control (ABAC)

**How it works.** A policy evaluates attributes of the subject, resource,
action, and environment. A rule might say: "A support agent may read an order
only during business hours, only for customers in their region, and only when
the order is not marked legal-hold."

```mermaid
flowchart TB
    S[Subject attributes<br/>id, role, department, clearance] --> P{Policy decision point}
    R[Resource attributes<br/>owner, tenant, classification, status] --> P
    A[Action attributes<br/>read, approve, export] --> P
    E[Environment<br/>time, IP, risk score] --> P
    P -->|allow| D[Permit]
    P -->|deny| X[Deny or step-up authentication]
```

**Real-world example.** A bank permitting a transaction only when the customer,
account, amount, country, and device risk satisfy a policy.

**Advantages.** Expressive; handles context; avoids role explosion; can centralize
complex rules.

**Disadvantages.** Hard to reason about and test; policy bugs are subtle; input
attributes can be attacker-controlled; performance and observability costs.

**Common implementation mistakes.**

- using an attribute the client controls (`department` in a request body);
- evaluating only some attributes and assuming the rest;
- a policy engine that fails open on an error;
- inconsistent attribute sources between services;
- stale attributes cached in a token.

**How testers evaluate it.** List every attribute in the policy. For each,
determine whether the client can influence it. Change one attribute at a time
and observe. Test missing, null, empty, array, and object values. Verify that a
policy-engine error denies rather than allows.

## 5. Relationship-Based Access Control (ReBAC)

**How it works.** Authorization follows relationships in a graph: owner,
editor, viewer, parent, member, guardian. Access is derived from a path, such as
"Alice is an editor of project 5, and document 7 belongs to project 5."

**Real-world example.** Google Drive-style sharing, GitHub organizations,
social networks, and nested folders.

**Advantages.** Natural for collaboration and hierarchies; supports inheritance;
avoids duplicating grants.

**Disadvantages.** Graph queries are harder to optimize; relationship changes
must invalidate cached decisions; cycles and orphaned objects cause surprises.

**Common implementation mistakes.**

- checking a direct relationship but ignoring inherited access;
- allowing a relationship to be created without permission;
- failing to remove derived access when a parent changes;
- path confusion: treating an object from tenant A as a child of tenant B.

**How testers evaluate it.** Draw the graph. Try to create a relationship you
should not be able to create, then use it. Move an object between parents. Test
revocation: after removing a membership, does the old path still work? Test
nested resources with mismatched parent and child identifiers.

## 6. Ownership-based authorization

Ownership is a small, common policy: the authenticated user must equal the
resource's `ownerId`. It is often combined with an admin override.

```js
function ownOrder(req, res, next) {
  const order = findOrder(req.app.locals.db, req.params.id);
  if (!order) return res.status(404).json({ error: 'not_found' });
  if (order.ownerId !== req.userId && req.user.role !== 'admin') {
    return res.status(403).json({ error: 'forbidden' });
  }
  req.order = order;
  next();
}
```

**Advantages.** Easy to understand; directly addresses BOLA; efficient.

**Disadvantages.** Not sufficient for shared resources; ownership can be
transferred; nested objects may have different owners; administrative overrides
need separate policy.

**Common implementation mistakes.** Using a client ID; checking the parent but
not the child; forgetting the check on one HTTP method; returning a related
collection without scoping it; allowing transfer without an owner check.

The lab's `requireOwner` middleware is in `middleware/ownership.js`. The
capstone's report endpoint checks the report owner and then leaks every
project and user, which is a failure at the *response composition* layer.

## 7. Multi-tenant authorization

**How it works.** Every record belongs to a tenant (organization, workspace,
account). A request is scoped to the authenticated user's tenant, and every
query includes that tenant. Cross-tenant access is denied even if the user has
the right role in their own tenant.

```mermaid
flowchart TB
    subgraph Tenant A
      UA[Alice] --> PA[Project A1]
      PA --> DA[Document A1]
    end
    subgraph Tenant B
      UB[Bob] --> PB[Project B1]
      PB --> DB[Document B1]
    end
    UA -. "must not cross" .-> DB
    UB -. "must not cross" .-> DA
    G[Gateway resolves tenant from session] --> AUTHZ[Policy: subject.tenant == resource.tenant]
```

**Real-world example.** A payroll platform where each company's employees and
payroll runs are isolated, even though all tenants share the same database.

**Advantages.** One deployment serves many customers; efficient resource use;
clear data boundary when enforced consistently.

**Disadvantages.** Every query must carry the tenant; a single missing filter
leaks data; shared reference data complicates the model; tenant switching must
be authenticated.

**Common implementation mistakes.**

- using `tenantId` from a request header or body;
- looking up an object by global ID and forgetting the tenant predicate;
- allowing a user to switch tenants by changing a parameter;
- trusting a service-to-service header from the public internet;
- aggregating across tenants in reports or exports.

**How testers evaluate it.** Create two accounts in two tenants. Capture every
object identifier. Substitute the other tenant's IDs in read, update, delete,
search, export, and nested routes. Try tenant identifiers in headers, cookies,
query parameters, and JSON. The capstone gateway spoof is exactly this class.

## 8. Comparing the models

| Model | Decision basis | Best fit | Typical failure |
| --- | --- | --- | --- |
| DAC | owner grants | personal documents | transfer/share without owner check |
| MAC | classification labels | regulated data | aggregate or derived leak |
| RBAC | role permissions | job functions | role check on one route variant only |
| ABAC | attributes + policy | risk and context | client-controlled attribute |
| ReBAC | relationship graph | collaboration | inherited path not revoked |
| Ownership | `ownerId` | user-created objects | parent checked, child not |
| Multi-tenant | tenant boundary | SaaS | global ID lookup without tenant filter |

Real systems combine models. A SaaS document might be tenant-scoped, owned by a
user, shared through a relationship, and subject to an admin role. The
combination is where bugs hide: each layer assumes another layer checked
something.

## 9. Designing an authorization decision

A reliable server-side decision has five properties:

1. **Server-derived subject.** Never accept identity, role, or tenant from the
   request body or an untrusted header.
2. **Canonical resource.** Resolve the object once, using the same identifier
   parser everywhere.
3. **Explicit action.** Name the operation (`read`, `update`, `approve`) rather
   than checking only that the user is logged in.
4. **Object-level policy.** Evaluate the policy against the record that will be
   returned or changed, not a related record.
5. **Deny by default.** Missing data, unknown roles, and policy errors deny.

```js
function authorize(user, action, resource) {
  if (!user || !resource) return false;
  if (user.role === 'admin') return true;
  if (resource.tenantId !== user.tenantId) return false;
  if (action === 'read') {
    return resource.ownerId === user.id || resource.sharedWith.includes(user.id);
  }
  if (action === 'update' || action === 'delete') {
    return resource.ownerId === user.id;
  }
  return false;
}
```

The `return false` at the end is not decorative. Fail-closed behavior is a
design requirement.

## 10. Knowledge check

1. What does DAC let the owner do that RBAC usually does not?
2. Why is MAC a poor fit for a collaborative document editor?
3. Give one advantage and one disadvantage of ABAC.
4. What is the difference between ReBAC and ownership?
5. Why must a tenant identifier come from the session rather than a header?
6. Name three places an ownership check can be accidentally omitted.
7. Why is "admin can do everything" risky as an implementation shortcut?
8. Which model best describes "Alice can edit document 7 because she owns it"?

## 11. Practical exercise

For each endpoint in `modules/01-basic-idor/vulnerable.js`, classify the missing
policy as ownership, role, or parent-child. Then read the secure version and
identify the exact line that restores the policy. Do the same for
`modules/11-advanced-authorization/vulnerable.js`, where the report endpoint has
a correct owner check but leaks aggregate data.

## 12. Instructor notes

**Teaching sequence:** start with ownership because students can reason about
it immediately. Then introduce RBAC, show the MFLAC bypass, and only then move
to ABAC/ReBAC/tenancy. Do not present all seven models as equally common in
small apps; explain that most startups begin with ownership + RBAC and grow into
the others.

**Whiteboard exercise:** draw a tenant, a project, a document, and a share.
Ask students to write the policy for read, update, delete, and export. The
export case usually exposes the gap between object-level and aggregate checks.

**Common misconceptions:** "RBAC means the route is safe"; "if the object is in
my tenant, it is mine"; "a UUID is a permission". Confront each with a lab
request.

**Suggested duration:** 2.5 hours.

Previous: [Chapter 2](02-authentication-vs-authorization.md) ·
Next: [Chapter 4 — Understanding Broken Access Control](04-understanding-broken-access-control.md).
