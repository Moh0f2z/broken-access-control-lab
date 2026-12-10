'use strict';

/* Quick manual smoke test against a running vulnerable/secure server. */
const base = process.argv[2] || 'http://localhost:3000';

async function req(method, path, { token, headers = {}, body } = {}) {
  const h = { ...headers };
  if (token) h.Authorization = `Bearer ${token}`;
  let payload;
  if (body !== undefined) {
    h['Content-Type'] = 'application/json';
    payload = typeof body === 'string' ? body : JSON.stringify(body);
  }
  const res = await fetch(`${base}${path}`, { method, headers: h, body: payload });
  const text = await res.text();
  return { status: res.status, body: text.slice(0, 220) };
}

(async () => {
  const login = await fetch(`${base}/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: 'alice', password: 'alice123' })
  });
  const { token } = await login.json();
  console.log('login', login.status, token);

  const cases = [
    ['GET', '/lab/basic-idor/api/v5/users/9'],
    ['GET', '/lab/basic-idor/api/users?id=10,9'],
    ['GET', '/lab/basic-idor/api/messages?user_id=9'],
    ['GET', '/lab/basic-idor/api/users/10/projects/5'],
    ['GET', '/lab/path-normalization/api/v5/users/9'],
    ['GET', '/lab/path-normalization/api/v5/users/9/'],
    ['GET', '/lab/path-normalization/api/v5/double/users//9'],
    ['GET', '/lab/path-normalization/api/v5/resolve/users%2f9'],
    ['GET', '/lab/path-normalization/api/v5/resolve/users%252f9'],
    ['GET', '/lab/path-normalization/api/legacy/users/9%00'],
    ['GET', '/lab/api-versioning/api/v5/users/9'],
    ['GET', '/lab/api-versioning/api/v1/users/9'],
    ['GET', '/lab/api-versioning/api/v5/users/9/details'],
    ['GET', '/lab/api-versioning/api/user/9.json'],
    ['GET', '/lab/hpp/api/user?user-id=10&user-id=9'],
    ['GET', '/lab/type-confusion/api/v5/users/9abc'],
    ['GET', '/lab/type-confusion/api/v5/prefix/users/1'],
    ['POST', '/lab/type-confusion/api/profile', { body: { id: { id: 9 } } }],
    ['POST', '/lab/method-bypass/users/delete/9'],
    ['GET', '/lab/header-routing/public/ping', { headers: { 'X-Original-URL': '/api/v5/users/9' } }],
    ['GET', '/lab/mflac/ADMIN/profile'],
    ['POST', '/lab/json-pollution/api/get_profile', { body: '{"user_id":10,"user_id":9}' }],
    ['POST', '/lab/business-logic/api/orders/100/complete'],
    ['POST', '/lab/business-logic/api/cart/checkout', { body: { items: [{ sku: 'LAB-1', qty: 1, unitCents: 1 }], totalCents: 1 } }],
    ['PUT', '/lab/business-logic/api/users/10/role', { body: { role: 'admin' } }],
    ['POST', '/lab/business-logic/api/documents/8/transfer', { body: { toUserId: 10 } }],
    ['POST', '/lab/business-logic/api/documents/7/approve'],
    ['POST', '/lab/business-logic/api/export'],
    ['POST', '/lab/business-logic/api/export'],
    ['GET', '/lab/advanced/api/gateway/profile', { headers: { 'X-User-Id': '9' } }],
    ['GET', '/lab/advanced/api/reports/1']
  ];

  for (const [method, path, opts] of cases) {
    const r = await req(method, path, { token, ...opts });
    console.log(`${String(r.status).padEnd(3)} ${method.padEnd(4)} ${path} -> ${r.body.replace(/\s+/g, ' ')}`);
  }
})();
