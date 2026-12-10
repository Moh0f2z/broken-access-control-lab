# JavaScript Security Fundamentals

> **Prerequisites:** Level 1, Chapter 6.
>
> **Lab connection:**
> [`modules/05-type-confusion`](../../modules/05-type-confusion/README.md),
> [`modules/09-json-parameter-pollution`](../../modules/09-json-parameter-pollution/README.md),
> and the checkout/race code in
> [`modules/10-business-logic`](../../modules/10-business-logic/README.md).
>
> **Purpose:** the language behavior behind type confusion, parser differentials,
> mass assignment, and authorization mistakes. Every section follows the same
> pattern: beginner explanation, simple example, security example, common
> mistake, and authorization impact.

JavaScript is dynamically typed and permissive. Those features make it pleasant
to build with and dangerous to reason about when values cross a trust boundary.
An authorization decision that looks correct in pseudocode can behave
differently when a value is `"9"`, `[9]`, `{ id: 9 }`, `null`, or `0`.

## 1. `let`, `const`, and `var`

**Beginner explanation.** A variable is a name for a value. `const` prevents
reassignment of the binding, `let` allows reassignment, and `var` is the old
function-scoped form.

```js
const userId = 10;
let role = 'user';
role = 'admin';
var legacy = true;
```

**Security example.** Prefer `const` for identity values resolved from a
session. If a later branch reassigns `req.userId`, an authorization check may
use a different identity than the handler.

```js
const actorId = req.user.id;
// Do not let request data overwrite actorId later.
```

**Common mistake.** Assuming `const` makes an object immutable. It does not:

```js
const user = { role: 'user' };
user.role = 'admin'; // allowed
```

**Authorization impact.** A "trusted" user object can be mutated by a handler
that copies request fields into it. Freeze or copy identity objects when
passing them across layers.

## 2. Objects and arrays

**Beginner explanation.** An object maps keys to values. An array is an ordered
list. Both are reference types.

```js
const user = { id: 10, role: 'user' };
const ids = [10, 9];
console.log(user.id, ids[1]);
```

**Security example.** `req.query.id` is usually a string, but a repeated
parameter becomes an array, and a JSON body can contain an array or object.

```js
// ?id=10&id=9  -> ['10', '9']
// {"id": [9]}  -> [9]
// {"id": {"value": 9}} -> { value: 9 }
```

**Common mistake.** Using `if (id)` or `typeof id === 'string'` as validation.
An array is truthy and an object is truthy.

**Authorization impact.** A guard that reads `id[0]` or `id.value` while the
database layer reads the whole value can authorize one object and return
another. Always normalize and validate the exact type you expect.

## 3. Strings and numbers

**Beginner explanation.** JavaScript has one number type (IEEE 754 double) and
strings. JSON has numbers and strings; HTTP query values are strings.

```js
console.log('9' + 1);  // '91'
console.log('9' - 1);  // 8
console.log(Number('9')); // 9
```

**Security example.** `req.params.id` is always a string. `Number('9abc')` is
`NaN`, but `parseInt('9abc', 10)` is `9`.

```js
const a = Number('9abc');      // NaN
const b = parseInt('9abc', 10); // 9
```

**Common mistake.** Mixing string concatenation and arithmetic in a price or
quantity calculation.

**Authorization impact.** A route may check `"9"` as a string while a lookup
coerces it to `9`; a suffix like `9abc` can select user 9 in one layer and fail
validation in another.

## 4. Type coercion

**Beginner explanation.** JavaScript converts values when operators expect a
particular type.

```js
console.log(1 == '1');      // true  (loose)
console.log(1 === '1');     // false (strict)
console.log([] == false);   // true
console.log(null == undefined); // true
```

**Security example.** Never use `==` for identities or roles.

```js
if (req.body.role == 'admin') { /* ... */ } // dangerous
if (req.body.role === 'admin') { /* still trusts the client */ }
```

**Common mistake.** Believing strict equality solves trust. It only fixes type
coercion; the value is still attacker-controlled.

**Authorization impact.** Loose comparisons let `"0"`, `0`, `false`, and `[]`
collide in surprising ways. Use strict equality **and** validate against an
allow-list.

## 5. `parseInt()`

**Beginner explanation.** `parseInt` reads digits from the start of a string
until it reaches an invalid character.

```js
parseInt('42', 10);     // 42
parseInt('09', 10);     // 9
parseInt('9abc', 10);   // 9
parseInt('0x63', 10);   // 0
parseInt('abc', 10);    // NaN
```

**Security example.** The vulnerable lab uses `lenientInt`, which wraps
`parseInt`. A route regex may require digits, but the fallback route accepts
`9abc` and resolves user 9.

**Common mistake.** Treating `parseInt` as validation. It is a converter with
partial parsing.

**Authorization impact.** Two routes can resolve the same textual identifier to
the same object while only one of them receives the authorization middleware.

## 6. `Number()` and strict integer parsing

**Beginner explanation.** `Number()` converts the whole value; it does not stop
at the first invalid character.

```js
Number('42');    // 42
Number('09');    // 9
Number('9abc');  // NaN
Number('');      // 0  (careful)
Number('  ');    // 0
Number(null);    // 0
Number(undefined); // NaN
Number(true);    // 1
```

**Security example.** A secure parser should require an integer, not just a
finite number.

```js
function strictInt(value) {
  if (typeof value === 'number') return Number.isInteger(value) ? value : NaN;
  if (typeof value !== 'string' || !/^\d+$/.test(value)) return NaN;
  const n = Number(value);
  return Number.isSafeInteger(n) ? n : NaN;
}
```

**Common mistake.** Accepting `''`, `'  '`, `true`, or `null` as zero.

**Authorization impact.** `0` may match an administrator or a sentinel record.
Reject empty and non-canonical representations before lookup.

## 7. `String()`, `Boolean()`, and truthiness

**Beginner explanation.** `String()` converts to text. `Boolean()` converts to
`true` or `false`. In conditions, values are truthy or falsy even without
`Boolean()`.

Falsy values: `false`, `0`, `-0`, `0n`, `''`, `null`, `undefined`, `NaN`.
Everything else, including `[]` and `{}`, is truthy.

```js
Boolean([]);      // true
Boolean({});      // true
Boolean('false'); // true
```

**Security example.** A guard that checks `if (!req.body.role)` rejects an empty
role but accepts `"false"`, `[]`, or `{}`.

**Common mistake.** Using truthiness as a validation rule.

**Authorization impact.** A non-empty object can pass a "role present" check and
then be coerced or indexed in a way that grants access.

## 8. `null` and `undefined`

**Beginner explanation.** `undefined` means a variable has no assigned value.
`null` is an explicit empty value. They are loosely equal but not strictly.

```js
let a;
const b = null;
console.log(a === undefined); // true
console.log(b === null);      // true
console.log(a === b);         // false
```

**Security example.** A missing session should not become an implicit system or
anonymous identity.

```js
const userId = req.user?.id ?? 0; // dangerous if 0 is an admin sentinel
```

**Common mistake.** Using `||` when `0` or `''` are valid values.

**Authorization impact.** Fallback identities can turn an unauthenticated
request into a privileged one. Explicitly reject missing identity.

## 9. `Array.isArray()`

**Beginner explanation.** `typeof []` is `"object"`. Use `Array.isArray()` to
distinguish an array from an object.

```js
Array.isArray([]);      // true
Array.isArray({});      // false
typeof [];              // 'object'
```

**Security example.** A JSON body may send `{"ids": [9, 10]}` or
`{"ids": 9}`. Decide which shapes are valid and reject the rest.

```js
if (!Array.isArray(req.body.ids)) {
  return res.status(400).json({ error: 'ids_must_be_array' });
}
```

**Common mistake.** Calling `.map()` on a value that may be a string or object.

**Authorization impact.** A policy that checks `ids[0]` while the handler
iterates every ID authorizes only the first element.

## 10. Object properties and prototype pollution

**Beginner explanation.** Objects inherit from `Object.prototype`. Bracket
assignment with a special key can modify that shared prototype in older or
naive code.

```js
const obj = {};
obj.__proto__; // Object.prototype
```

**Security example.** Never merge untrusted JSON recursively without filtering
keys.

```js
// Dangerous recursive merge
function merge(target, source) {
  for (const key in source) {
    if (typeof source[key] === 'object') {
      target[key] = merge(target[key] || {}, source[key]);
    } else {
      target[key] = source[key];
    }
  }
  return target;
}
```

**Common mistake.** Assuming `{"__proto__": {"isAdmin": true}}` is harmless
because it is "just JSON".

**Authorization impact.** If the application reads `user.isAdmin` through the
prototype chain, pollution can grant privileges. Use `Object.create(null)`,
allow-list keys, and a maintained merge library.

## 11. Destructuring

**Beginner explanation.** Destructuring extracts properties into variables.

```js
const { id, role } = req.body;
const { user } = req.session;
```

**Security example.** Destructuring from the wrong source is a common identity
bug.

```js
const fromBody = req.body.userId;   // attacker-controlled
const fromSession = req.user.userId; // server-resolved
```

Also beware of defaults:

```js
const { role = 'admin' } = req.body; // missing role becomes admin
```

**Common mistake.** Using a default that is more privileged than the absence.

**Authorization impact.** A missing field becomes an administrator. Defaults
must be least-privileged.

## 12. Express.js routing

**Beginner explanation.** Express matches method and path patterns. Route order
matters; middleware runs in registration order.

```js
app.get('/users/:id', (req, res) => {
  res.json({ id: req.params.id });
});
```

**Security example.** Express is case-insensitive by default and by default
does not match a trailing slash differently, but proxies and parsers do.
Route parameter patterns can be narrow:

```js
app.get('/users/:id(\\d+)', handler);
```

A numeric pattern is not an authorization control. A fallback route can still
match `9abc` and resolve the same record.

**Common mistake.** Assuming the route pattern is the validation layer.

**Authorization impact.** Two patterns can reach the same data with different
guards. See Level 2, Chapters 2–8.

## 13. Middleware execution order

**Beginner explanation.** Middleware functions run in order. A middleware can
end the response, call `next()`, or pass an error.

```js
app.use(authenticate);
app.use(authorize);
app.get('/admin', handler);
```

**Security example.** A guard registered after a public route does not protect
the public route. A rewrite middleware that changes `req.url` after a guard runs
can bypass it.

```js
router.use(requireAuth);
router.use(rewriteFromHeader); // must not trust public headers
router.get('/api/users/:id', requireSelf('id'), handler);
```

**Common mistake.** Placing authorization inside a route-specific wrapper and
assuming it applies to sibling routes.

**Authorization impact.** Middleware order is a security boundary. Draw the
order for every router.

## 14. Request parameter parsing

**Beginner explanation.** Express populates `req.params`, `req.query`, and
`req.body` from different sources.

| Source | Property | Type |
| --- | --- | --- |
| path | `req.params` | strings |
| query | `req.query` | strings, arrays, or nested objects depending on parser |
| body | `req.body` | depends on parser and content type |
| headers | `req.headers` | strings or arrays |
| cookies | `req.cookies` | strings (after `cookie-parser`) |

**Security example.** The same conceptual parameter can appear in all three
locations. Define precedence explicitly and reject duplicates.

```js
const raw = req.body.userId ?? req.query.userId ?? req.params.userId;
```

The line above is dangerous: it lets the client choose the source.

**Common mistake.** Reading one source in the guard and another in the handler.

**Authorization impact.** This is the root of HPP, JSON pollution, and many
parser differentials. Parse once, validate once, use one canonical value.

## 15. JSON parsing

**Beginner explanation.** `JSON.parse` turns text into JavaScript values. It
throws on invalid syntax. Duplicate keys are accepted; the last one wins in
common engines.

```js
JSON.parse('{"a":1,"a":2}'); // { a: 2 }
```

**Security example.** A WAF or regex may read the raw text and see the first
`user_id`. The handler parses the body and sees the last.

```js
const rawCheck = /"user_id"\s*:\s*(\d+)/.exec(raw);
const parsed = JSON.parse(raw); // may disagree
```

**Common mistake.** Believing JSON is schema-validated because it parsed.

**Authorization impact.** The front-door check and the backend act on different
values. Reject duplicate keys or use a schema validator on the parsed value and
never re-parse raw text for security decisions.

## 16. Error handling

**Beginner explanation.** `try/catch` handles exceptions. Express also has
error middleware. Unhandled promise rejections can crash the process.

```js
app.use((err, req, res, next) => {
  res.status(500).json({ error: 'internal_error' });
});
```

**Security example.** A policy engine that throws must deny, not fall through.

```js
try {
  if (!canAccess(user, doc)) return res.status(403).end();
} catch (err) {
  return res.status(403).end(); // fail closed
}
```

**Common mistake.** Logging the full error and returning stack traces with SQL or
file paths.

**Authorization impact.** Fail-open error handling turns an infrastructure
problem into an access-control bypass. Centralize error responses; never leak
internal details.

## 17. Asynchronous functions

**Beginner explanation.** `async` functions return promises. `await` pauses the
function until a promise settles, allowing other requests to run.

```js
async function load(id) {
  const user = await db.findUser(id);
  return user;
}
```

**Security example.** A check followed by an `await` and then an update is not
atomic. Another request can change the state between them.

```js
if (wallet.balance >= amount) {
  await delay(40);          // another request can spend here
  wallet.balance -= amount;
}
```

**Common mistake.** Assuming JavaScript's single thread makes multi-step
operations atomic. Concurrency happens at `await` boundaries.

**Authorization impact.** Race conditions and TOCTOU (Level 3, Chapters 11–12).
Keep check-and-mutate synchronous, or use a transaction/lock.

## 18. Database queries and authorization

**Beginner explanation.** A query selects records by predicates. The predicate
is where authorization belongs.

```js
// Vulnerable: fetch first, authorize later (or forget)
const doc = await db.document.findUnique({ where: { id } });
```

**Security example.** Scope the query to the authenticated principal:

```js
const doc = await db.document.findFirst({
  where: { id, tenantId: req.user.tenantId }
});
```

Then still check ownership if the policy requires it.

**Common mistake.** Fetching by global ID and adding the ownership check only in
some callers.

**Authorization impact.** A scoped query fails closed: a cross-tenant ID returns
`null`. A global query returns the object, and a forgotten check leaks it.

## 19. SQL parameterization

**Beginner explanation.** SQL injection occurs when input is concatenated into
a query. Parameterized queries send values separately from SQL syntax.

```js
// Vulnerable
db.query(`SELECT * FROM users WHERE id = ${id}`);

// Secure
db.query('SELECT * FROM users WHERE id = ?', [id]);
```

**Security example.** Even with parameterization, authorization is separate:

```js
db.query(
  'SELECT * FROM documents WHERE id = ? AND tenant_id = ?',
  [id, req.user.tenantId]
);
```

**Common mistake.** Parameterizing values but concatenating a table name,
column name, or `ORDER BY` direction.

**Authorization impact.** Injection can bypass `WHERE owner_id = ?` entirely.
Use allow-lists for identifiers and parameterization for values.

## 20. A compact mental model

When a value crosses from the client into your code, ask:

1. **Source:** where did it come from?
2. **Shape:** is it a string, array, object, number, null?
3. **Canonical form:** what is the one representation the system will use?
4. **Consumer:** does every layer read the same canonical value?
5. **Policy:** which object will be affected, and is the caller allowed?
6. **Output:** which fields will be returned?

If any answer differs between the guard and the handler, you have a candidate
for the rest of this course.

## Exercises

1. Write `strictInt` and test it with `'9'`, `'09'`, `'9abc'`, `''`, `true`,
   `null`, `[9]`, and `{ value: 9 }`.
2. Predict the output of `[] == false`, `[] === false`, `Number('')`, and
   `Boolean('false')`. Then run it.
3. Build a tiny Express route that accepts `POST /profile` and copies only
   `displayName` into a user record. Add a test proving `role` is ignored.
4. Add duplicate-key rejection to a JSON endpoint. Explain why validating the
   parsed object alone is insufficient if another layer parses raw text.
5. Write a check-then-debit function with and without an `await` between the
   check and the debit. Explain the difference.

Answers and teaching notes are in the instructor guide and answer keys.
