'use strict';

const {
  createVulnerableApp,
  get,
  post,
  put,
  postRaw
} = require('../helpers');

let app;

beforeEach(() => {
  app = createVulnerableApp();
});

describe('01 - Basic IDOR / BOLA / query identity / nested resources', () => {
  test('Alice can read Bob profile by changing the id', async () => {
    const res = await get(app, '/lab/basic-idor/api/v5/users/9', 'alice');
    expect(res.status).toBe(200);
    expect(res.body.user.id).toBe(9);
    expect(res.body.user.email).toBe('bob@example.test');
  });

  test('multi-id filter authorizes only the first id', async () => {
    const res = await get(app, '/lab/basic-idor/api/users?id=10,9', 'alice');
    expect(res.status).toBe(200);
    expect(res.body.users.map((u) => u.id)).toEqual([10, 9]);
  });

  test('messages endpoint trusts ?user_id', async () => {
    const res = await get(app, '/lab/basic-idor/api/messages?user_id=9', 'alice');
    expect(res.status).toBe(200);
    expect(res.body.ownerId).toBe(9);
    expect(res.body.messages.every((m) => m.ownerId === 9)).toBe(true);
  });

  test('nested project route checks parent id but not project owner', async () => {
    const res = await get(app, '/lab/basic-idor/api/users/10/projects/5', 'alice');
    expect(res.status).toBe(200);
    expect(res.body.project.ownerId).toBe(9);
  });
});

describe('02 - Path normalization', () => {
  test('baseline request is blocked', async () => {
    const res = await get(app, '/lab/path-normalization/api/v5/users/9', 'alice');
    expect(res.status).toBe(403);
  });

  test('trailing slash skips the guard', async () => {
    const res = await get(app, '/lab/path-normalization/api/v5/users/9/', 'alice');
    expect(res.status).toBe(200);
    expect(res.body.user.id).toBe(9);
  });

  test('double slash bypasses the raw WAF and is collapsed by the router', async () => {
    const res = await get(app, '/lab/path-normalization/api/v5/double/users//9', 'alice');
    expect(res.status).toBe(200);
    expect(res.body.user.id).toBe(9);
  });

  test('encoded separator bypasses the literal-path check', async () => {
    const res = await get(app, '/lab/path-normalization/api/v5/resolve/users%2f9', 'alice');
    expect(res.status).toBe(200);
    expect(res.body.user.id).toBe(9);
  });

  test('double-encoded separator is decoded twice', async () => {
    const res = await get(app, '/lab/path-normalization/api/v5/resolve/users%252f9', 'alice');
    expect(res.status).toBe(200);
    expect(res.body.user.id).toBe(9);
  });

  test('NUL byte bypasses the legacy WAF and is truncated by the parser', async () => {
    const res = await get(app, '/lab/path-normalization/api/legacy/users/9%00', 'alice');
    expect(res.status).toBe(200);
    expect(res.body.user.id).toBe(9);
  });
});

describe('03 - API versioning and route variants', () => {
  test('the v5 route is protected', async () => {
    const res = await get(app, '/lab/api-versioning/api/v5/users/9', 'alice');
    expect(res.status).toBe(403);
  });

  test('the legacy v1 route has no authorization', async () => {
    const res = await get(app, '/lab/api-versioning/api/v1/users/9', 'alice');
    expect(res.status).toBe(200);
    expect(res.body.user.id).toBe(9);
  });

  test('the details sub-path forgets the guard', async () => {
    const res = await get(app, '/lab/api-versioning/api/v5/users/9/details', 'alice');
    expect(res.status).toBe(200);
    expect(res.body.user.id).toBe(9);
    expect(res.body.details.department).toBe('Sales');
  });

  test('extension-based route has no authorization', async () => {
    const res = await get(app, '/lab/api-versioning/api/user/9.json', 'alice');
    expect(res.status).toBe(200);
    expect(res.body.user.id).toBe(9);
  });
});

describe('04 - HTTP parameter pollution', () => {
  test('guard reads the first user-id, controller reads the last', async () => {
    const res = await get(app, '/lab/hpp/api/user?user-id=10&user-id=9', 'alice');
    expect(res.status).toBe(200);
    expect(res.body.user.id).toBe(9);
    expect(res.body.suppliedType).toBe('array');
  });
});

describe('05 - Type confusion and identifier representations', () => {
  test('numeric route rejects the other user', async () => {
    const res = await get(app, '/lab/type-confusion/api/v5/users/9', 'alice');
    expect(res.status).toBe(403);
  });

  test('non-numeric suffix falls through to an unguarded parseInt route', async () => {
    const res = await get(app, '/lab/type-confusion/api/v5/users/9abc', 'alice');
    expect(res.status).toBe(200);
    expect(res.body.user.id).toBe(9);
  });

  test('prefix comparison lets Alice (10) reach admin (1)', async () => {
    const res = await get(app, '/lab/type-confusion/api/v5/prefix/users/1', 'alice');
    expect(res.status).toBe(200);
    expect(res.body.user.id).toBe(1);
    expect(res.body.user.role).toBe('admin');
  });

  test('nested object id is resolved to another user', async () => {
    const res = await post(app, '/lab/type-confusion/api/profile', 'alice', { id: { id: 9 } });
    expect(res.status).toBe(200);
    expect(res.body.user.id).toBe(9);
  });
});

describe('06 - HTTP method switching', () => {
  test('GET delete is guarded', async () => {
    const res = await get(app, '/lab/method-bypass/users/delete/9', 'alice');
    expect(res.status).toBe(403);
  });

  test('POST delete is unguarded and removes the user', async () => {
    const res = await post(app, '/lab/method-bypass/users/delete/9', 'alice');
    expect(res.status).toBe(200);
    expect(res.body.deleted.id).toBe(9);
    expect(app.locals.db.users.find((u) => u.id === 9)).toBeUndefined();
  });

  test('PUT delete and DELETE /api/users both mutate without a guard', async () => {
    const putRes = await put(app, '/lab/method-bypass/users/delete/9', 'alice');
    expect(putRes.status).toBe(200);
    const delRes = await require('../helpers').del(app, '/lab/method-bypass/api/users/2', 'alice');
    expect(delRes.status).toBe(200);
    expect(delRes.body.deleted.id).toBe(2);
  });
});

describe('07 - Header-based routing', () => {
  test('public health route works without override headers', async () => {
    const res = await get(app, '/lab/header-routing/public/ping', 'alice');
    expect(res.status).toBe(200);
    expect(res.body.ok).toBe(true);
  });

  test('X-Original-URL rewrites a public request to another user object', async () => {
    const res = await require('../helpers')
      .request(app)
      .get('/lab/header-routing/public/ping')
      .set(require('../helpers').auth('alice'))
      .set('X-Original-URL', '/api/v5/users/9');
    expect(res.status).toBe(200);
    expect(res.body.user.id).toBe(9);
  });

  test('X-Rewrite-URL has the same effect', async () => {
    const res = await require('../helpers')
      .request(app)
      .get('/lab/header-routing/public/ping')
      .set(require('../helpers').auth('alice'))
      .set('X-Rewrite-URL', '/api/v5/users/9');
    expect(res.status).toBe(200);
    expect(res.body.user.id).toBe(9);
  });
});

describe('08 - Missing function level access control', () => {
  test('lowercase admin path is blocked for a regular user', async () => {
    const res = await get(app, '/lab/mflac/admin/profile', 'alice');
    expect(res.status).toBe(403);
  });

  test('uppercase path skips the case-sensitive prefix guard', async () => {
    const res = await get(app, '/lab/mflac/ADMIN/profile', 'alice');
    expect(res.status).toBe(200);
    expect(res.body.area).toBe('admin');
    expect(res.body.settings).toBeDefined();
  });
});

describe('09 - JSON parameter pollution', () => {
  test('duplicate JSON key: check sees 10, parser keeps 9', async () => {
    const res = await postRaw(app, '/lab/json-pollution/api/get_profile', 'alice', '{"user_id":10,"user_id":9}');
    expect(res.status).toBe(200);
    expect(res.body.user.id).toBe(9);
    expect(res.body.parsedValue).toBe(9);
  });

  test('a single foreign id is rejected', async () => {
    const res = await postRaw(app, '/lab/json-pollution/api/get_profile', 'alice', '{"user_id":9}');
    expect(res.status).toBe(403);
  });
});

describe('11 - Advanced authorization capstone', () => {
  test('gateway trusts X-User-Id from the public internet', async () => {
    const res = await require('../helpers')
      .request(app)
      .get('/lab/advanced/api/gateway/profile')
      .set(require('../helpers').auth('alice'))
      .set('X-User-Id', '9');
    expect(res.status).toBe(200);
    expect(res.body.user.id).toBe(9);
    expect(res.body.identitySource).toBe('x-user-id');
  });

  test('report owner check passes but the aggregation leaks every project', async () => {
    const res = await get(app, '/lab/advanced/api/reports/1', 'alice');
    expect(res.status).toBe(200);
    expect(res.body.projects).toHaveLength(3);
    expect(res.body.users).toHaveLength(10);
  });
});
