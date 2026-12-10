'use strict';

const { createSecureApp, request, auth, get, post, put, del, postRaw } = require('../helpers');

let app;

beforeEach(() => {
  app = createSecureApp();
});

describe('01 - Basic IDOR / BOLA / query identity / nested resources', () => {
  test('Alice can read her own profile', async () => {
    const res = await get(app, '/lab/basic-idor/api/v5/users/10', 'alice');
    expect(res.status).toBe(200);
    expect(res.body.user.id).toBe(10);
  });

  test('Alice cannot read Bob profile', async () => {
    const res = await get(app, '/lab/basic-idor/api/v5/users/9', 'alice');
    expect(res.status).toBe(403);
  });

  test('every id in a multi-id request is authorized', async () => {
    const res = await get(app, '/lab/basic-idor/api/users?id=10,9', 'alice');
    expect(res.status).toBe(403);
  });

  test('messages ignore the client-supplied user_id', async () => {
    const res = await get(app, '/lab/basic-idor/api/messages?user_id=9', 'alice');
    expect(res.status).toBe(200);
    expect(res.body.ownerId).toBe(10);
    expect(res.body.messages.every((m) => m.ownerId === 10)).toBe(true);
  });

  test('nested project ownership is enforced', async () => {
    const res = await get(app, '/lab/basic-idor/api/users/10/projects/5', 'alice');
    expect(res.status).toBe(403);
  });
});

describe('02 - Path normalization', () => {
  test('baseline request is at least denied for a foreign object', async () => {
    const res = await get(app, '/lab/path-normalization/api/v5/users/9', 'alice');
    expect(res.status).toBe(403);
  });

  test.each([
    ['/lab/path-normalization/api/v5/users/9/'],
    ['/lab/path-normalization/api/v5/double/users//9'],
    ['/lab/path-normalization/api/v5/resolve/users%2f9'],
    ['/lab/path-normalization/api/v5/resolve/users%252f9'],
    ['/lab/path-normalization/api/legacy/users/9%00']
  ])('ambiguous path is rejected: %s', async (path) => {
    const res = await get(app, path, 'alice');
    expect([400, 403, 404]).toContain(res.status);
    if (res.status === 200) throw new Error(`unexpected 200 for ${path}`);
  });
});

describe('03 - API versioning and route variants', () => {
  test.each([
    ['/lab/api-versioning/api/v5/users/9'],
    ['/lab/api-versioning/api/v1/users/9'],
    ['/lab/api-versioning/api/v5/users/9/details'],
    ['/lab/api-versioning/api/user/9.json']
  ])('every version and variant enforces ownership: %s', async (path) => {
    const res = await get(app, path, 'alice');
    expect(res.status).toBe(403);
  });

  test('v1 still works for the owner', async () => {
    const res = await get(app, '/lab/api-versioning/api/v1/users/10', 'alice');
    expect(res.status).toBe(200);
    expect(res.body.user.id).toBe(10);
  });
});

describe('04 - HTTP parameter pollution', () => {
  test('duplicate query parameters are rejected', async () => {
    const res = await get(app, '/lab/hpp/api/user?user-id=10&user-id=9', 'alice');
    expect(res.status).toBe(400);
  });

  test('a single own parameter works', async () => {
    const res = await get(app, '/lab/hpp/api/user?user-id=10', 'alice');
    expect(res.status).toBe(200);
    expect(res.body.user.id).toBe(10);
  });
});

describe('05 - Type confusion and identifier representations', () => {
  test('numeric route rejects foreign user', async () => {
    const res = await get(app, '/lab/type-confusion/api/v5/users/9', 'alice');
    expect(res.status).toBe(403);
  });

  test('non-numeric id is rejected instead of coerced', async () => {
    const res = await get(app, '/lab/type-confusion/api/v5/users/9abc', 'alice');
    expect(res.status).toBe(400);
  });

  test('prefix route uses exact identity comparison', async () => {
    const res = await get(app, '/lab/type-confusion/api/v5/prefix/users/1', 'alice');
    expect(res.status).toBe(403);
  });

  test('object id is rejected', async () => {
    const res = await post(app, '/lab/type-confusion/api/profile', 'alice', { id: { id: 9 } });
    expect(res.status).toBe(400);
  });
});

describe('06 - HTTP method switching', () => {
  test.each([
    ['get', '/lab/method-bypass/users/delete/9'],
    ['post', '/lab/method-bypass/users/delete/9'],
    ['put', '/lab/method-bypass/users/delete/9'],
    ['delete', '/lab/method-bypass/api/users/9']
  ])('%s delete is guarded', async (method, path) => {
    const req = request(app)[method](path).set(auth('alice'));
    const res = await req;
    expect(res.status).toBe(403);
    expect(app.locals.db.users.find((u) => u.id === 9)).toBeDefined();
  });
});

describe('07 - Header-based routing', () => {
  test('public health route is available', async () => {
    const res = await get(app, '/lab/header-routing/public/ping', 'alice');
    expect(res.status).toBe(200);
    expect(res.body.ok).toBe(true);
  });

  test('X-Original-URL is rejected', async () => {
    const res = await request(app)
      .get('/lab/header-routing/public/ping')
      .set(auth('alice'))
      .set('X-Original-URL', '/api/v5/users/9');
    expect(res.status).toBe(400);
  });

  test('X-Rewrite-URL is rejected', async () => {
    const res = await request(app)
      .get('/lab/header-routing/public/ping')
      .set(auth('alice'))
      .set('X-Rewrite-URL', '/api/v5/users/9');
    expect(res.status).toBe(400);
  });
});

describe('08 - Missing function level access control', () => {
  test('admin route rejects a regular user', async () => {
    const res = await get(app, '/lab/mflac/admin/profile', 'alice');
    expect(res.status).toBe(403);
  });

  test('different casing is an unknown route, not a bypass', async () => {
    const res = await get(app, '/lab/mflac/ADMIN/profile', 'alice');
    expect(res.status).toBe(404);
  });

  test('administrator still has access', async () => {
    const res = await get(app, '/lab/mflac/admin/profile', 'charlie');
    expect(res.status).toBe(200);
    expect(res.body.area).toBe('admin');
  });
});

describe('09 - JSON parameter pollution', () => {
  test('duplicate JSON keys are rejected before parsing is trusted', async () => {
    const res = await postRaw(app, '/lab/json-pollution/api/get_profile', 'alice', '{"user_id":10,"user_id":9}');
    expect(res.status).toBe(400);
  });

  test('a foreign scalar id is forbidden', async () => {
    const res = await postRaw(app, '/lab/json-pollution/api/get_profile', 'alice', '{"user_id":9}');
    expect(res.status).toBe(403);
  });

  test('the owner can read their profile', async () => {
    const res = await postRaw(app, '/lab/json-pollution/api/get_profile', 'alice', '{"user_id":10}');
    expect(res.status).toBe(200);
    expect(res.body.user.id).toBe(10);
  });
});

describe('11 - Advanced authorization capstone', () => {
  test('identity header is rejected', async () => {
    const res = await request(app)
      .get('/lab/advanced/api/gateway/profile')
      .set(auth('alice'))
      .set('X-User-Id', '9');
    expect(res.status).toBe(400);
  });

  test('report aggregation is scoped to the owner', async () => {
    const res = await get(app, '/lab/advanced/api/reports/1', 'alice');
    expect(res.status).toBe(200);
    expect(res.body.projects).toHaveLength(1);
    expect(res.body.projects[0].ownerId).toBe(10);
    expect(res.body.users).toHaveLength(1);
    expect(res.body.users[0].id).toBe(10);
  });

  test("another user's report is forbidden", async () => {
    const res = await get(app, '/lab/advanced/api/reports/2', 'alice');
    expect(res.status).toBe(403);
  });
});
