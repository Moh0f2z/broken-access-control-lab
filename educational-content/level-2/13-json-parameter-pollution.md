# Level 2, Chapter 13 — JSON Parameter Pollution

> **Lab:** [`modules/09-json-parameter-pollution`](../../modules/09-json-parameter-pollution/README.md).

## 1. Introduction

A JSON object can contain the same key twice:
`{"user_id":10,"user_id":9}`. `JSON.parse` normally keeps the last value. A WAF
or "front door" that scans the raw text with a regex may see the first. The two
layers disagree about the value, so the guard authorizes 10 and the handler
reads 9.

## 2. Technical Background

JSON syntax does not forbid duplicate member names in the original grammar,
though many style guides do. Parsers resolve duplicates in implementation-
defined ways; V8 keeps the last. Raw-text regexes do not parse; they match the
first occurrence. Any security decision made on raw text can diverge from the
parsed object.

## 3. Why Does It Happen?

- A WAF or middleware scans `req.rawBody` instead of the parsed body.
- The handler uses `req.body.user_id` after `express.json()`.
- No schema validation rejects duplicate keys.
- The front-door check is considered equivalent to parsing.

## 4. Vulnerable Code

```js
router.post('/api/get_profile', (req, res) => {
  const raw = req.rawBody || '';
  const first = raw.match(/"user_id"\s*:\s*"?(\d+)"?/);
  const checked = first ? Number(first[1]) : req.userId;

  if (checked !== req.userId && req.user.role !== 'admin') {
    return res.status(403).json({ error: 'forbidden', checked });
  }

  const id = lenientInt(req.body ? req.body.user_id : undefined);
  const user = findUser(req.app.locals.db, id);
  res.json({ user: privateUser(user), parsedValue: req.body.user_id });
});
```

## 5. Line-by-Line Explanation

- `req.rawBody` is a string captured by the JSON body parser's `verify` hook.
- The regex finds the first `"user_id"` and captures its digits.
- `checked` is therefore 10, which matches Alice, so the request is allowed.
- `JSON.parse` has already produced `{ user_id: 9 }`; the last key wins.
- The handler looks up 9 and returns Bob. `parsedValue` proves which value was
  used.

## 6. Normal Application Behavior

```http
POST /lab/json-pollution/api/get_profile HTTP/1.1
Authorization: Bearer token-alice
Content-Type: application/json

{"user_id":10}
```

`200 OK` with Alice's record.

## 7. Vulnerable Behavior

```http
POST /lab/json-pollution/api/get_profile HTTP/1.1
Authorization: Bearer token-alice
Content-Type: application/json

{"user_id":10,"user_id":9}
```

```http
HTTP/1.1 200 OK
{"user":{"id":9,"username":"bob",...},"parsedValue":9}
```

## 8. Practical Testing Methodology

1. Duplicate each identity field, keeping the authorized value first.
2. Reverse the order and use three duplicates.
3. Try whitespace, escaped quotes, and nested keys.
4. Test `Content-Type` variants and form-encoded bodies.
5. Compare the WAF decision with the parsed value.
6. Check whether the server rejects duplicates with `400`.

## 9. Request and Response Analysis

```http
POST /lab/json-pollution/api/get_profile HTTP/1.1
Host: localhost:3000
Authorization: Bearer token-alice
Content-Type: application/json

{"user_id":10,"user_id":9}
```

```http
HTTP/1.1 200 OK
Content-Type: application/json

{"user":{"id":9,"username":"bob","phone":"+1-555-0109"},"parsedValue":9}
```

## 10. Root Cause

The authorization decision is made on a raw-text approximation of the body, not
on the same parsed value the handler uses.

## 11. Secure Implementation

```js
function parseStrictJson(raw) {
  // Reject duplicate keys before JSON.parse. This example detects the
  // exact key used for identity; production code should use a schema-aware
  // parser or a JSON duplicate-key rejection library.
  const matches = raw.match(/"user_id"\s*:/g) || [];
  if (matches.length > 1) {
    const err = new Error('duplicate_key');
    err.status = 400;
    throw err;
  }
  return JSON.parse(raw);
}

router.post('/api/get_profile', (req, res) => {
  let body;
  try {
    body = parseStrictJson(req.rawBody || '{}');
  } catch (err) {
    return res.status(err.status || 400).json({ error: err.message });
  }

  const id = strictInt(body.user_id);
  if (Number.isNaN(id)) return badRequest(res, 'invalid_id');
  if (id !== req.userId && req.user.role !== 'admin') {
    return res.status(403).json({ error: 'forbidden' });
  }

  const user = findUser(req.app.locals.db, id);
  if (!user) return res.status(404).json({ error: 'not_found' });
  res.json({ user: privateUser(user) });
});
```

The secure module combines duplicate rejection with a schema and a strict ID
parser. The policy and the handler use the same parsed object.

## 12. Prevention

- Parse the body once, in one place.
- Reject duplicate keys with a schema validator or a dedicated parser.
- Never make a security decision from raw text that will be parsed later.
- Validate types and required fields after parsing.
- Keep the parsed body and the policy input identical.

## 13. Common Misconceptions

- **"Duplicate keys are invalid JSON."** Most parsers accept them; the behavior
  is implementation-defined.
- **"The WAF sees what the app sees."** Only if it parses identically.
- **"Schema validation solves everything."** Only if the schema rejects
  duplicates; many validate the already-parsed object.

## 14. Knowledge Check

1. Which duplicate key does `JSON.parse` keep in V8?
2. Why does the regex see a different value?
3. What does `req.rawBody` contain in the lab?
4. How should duplicate keys be handled?
5. Why is raw-text validation risky?

## 15. Practical Exercise

Send `{"user_id":10,"user_id":9}`, the reverse order, and three duplicates to
both apps. Record the `checked` and `parsedValue` fields. Then implement duplicate
rejection and verify the request fails before the lookup.

## 16. Instructor Notes

Show the raw body and the parsed body side by side. The key insight is that a
regex is not a parser. Ask students to design a rule that cannot be fooled by
whitespace or escaping; lead them to schema-level duplicate detection rather
than more regex. Suggested duration: 75 minutes.

Previous: [Chapter 12](12-http-parameter-pollution.md) ·
Next: [Chapter 14 — Extension-Based Route Matching](14-extension-based-route-matching.md).
