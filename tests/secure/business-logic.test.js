'use strict';

const { createSecureApp, get, post, put } = require('../helpers');

let app;

beforeEach(() => {
  app = createSecureApp();
});

describe('10 - Business logic (secure)', () => {
  test('completion requires the paid state', async () => {
    const res = await post(app, '/lab/business-logic/api/orders/100/complete', 'alice');
    expect(res.status).toBe(400);
    expect(app.locals.db.orders.find((o) => o.id === 100).status).toBe('created');
  });

  test('the normal pay-then-complete workflow succeeds', async () => {
    const paid = await post(app, '/lab/business-logic/api/orders/100/pay', 'alice');
    expect(paid.status).toBe(200);
    expect(paid.body.order.status).toBe('paid');
    const completed = await post(app, '/lab/business-logic/api/orders/100/complete', 'alice');
    expect(completed.status).toBe(200);
    expect(completed.body.order.status).toBe('completed');
  });

  test('checkout ignores client prices and recomputes from the catalog', async () => {
    const res = await post(app, '/lab/business-logic/api/cart/checkout', 'alice', {
      items: [{ sku: 'LAB-1', qty: 1, unitCents: 1 }],
      totalCents: 1
    });
    expect(res.status).toBe(201);
    expect(res.body.order.totalCents).toBe(4900);
    expect(res.body.order.items[0].unitCents).toBe(4900);
  });

  test('negative quantities are rejected', async () => {
    const res = await post(app, '/lab/business-logic/api/cart/checkout', 'alice', {
      items: [{ sku: 'LAB-1', qty: -5, unitCents: 4900 }],
      totalCents: 0
    });
    expect(res.status).toBe(400);
  });

  test('a regular user cannot assign roles or escalate themselves', async () => {
    const res = await put(app, '/lab/business-logic/api/users/10/role', 'alice', { role: 'admin' });
    expect(res.status).toBe(403);
    expect(app.locals.db.users.find((u) => u.id === 10).role).toBe('user');
  });

  test('an administrator cannot self-escalate through the role endpoint', async () => {
    const res = await put(app, '/lab/business-logic/api/users/1/role', 'charlie', { role: 'admin' });
    expect(res.status).toBe(403);
  });

  test('documents can only be transferred by their owner', async () => {
    const denied = await post(app, '/lab/business-logic/api/documents/8/transfer', 'alice', { toUserId: 10 });
    expect(denied.status).toBe(403);
    expect(app.locals.db.documents.find((d) => d.id === 8).ownerId).toBe(9);

    const allowed = await post(app, '/lab/business-logic/api/documents/7/transfer', 'alice', { toUserId: 9 });
    expect(allowed.status).toBe(200);
    expect(allowed.body.document.ownerId).toBe(9);
  });

  test('approval requires the pending state', async () => {
    const res = await post(app, '/lab/business-logic/api/documents/7/approve', 'alice');
    expect(res.status).toBe(400);
    expect(app.locals.db.documents.find((d) => d.id === 7).status).toBe('draft');
  });

  test('the export quota is enforced server-side', async () => {
    const first = await post(app, '/lab/business-logic/api/export', 'alice');
    const second = await post(app, '/lab/business-logic/api/export', 'alice');
    expect(first.status).toBe(200);
    expect(second.status).toBe(429);
  });

  test('concurrent redemptions cannot double-spend', async () => {
    const results = await Promise.all(
      Array.from({ length: 5 }, () =>
        post(app, '/lab/business-logic/api/wallet/redeem', 'alice', { amountCents: 6000 })
      )
    );
    const ok = results.filter((r) => r.status === 200);
    const denied = results.filter((r) => r.status === 400);
    expect(ok).toHaveLength(1);
    expect(denied).toHaveLength(4);
    const wallet = await get(app, '/lab/business-logic/api/wallet', 'alice');
    expect(wallet.body.wallet.balanceCents).toBe(4000);
  });
});
