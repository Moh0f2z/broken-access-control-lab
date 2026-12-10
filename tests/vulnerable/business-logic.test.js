'use strict';

const { createVulnerableApp, get, post, put } = require('../helpers');

let app;

beforeEach(() => {
  app = createVulnerableApp();
});

describe('10 - Business logic (vulnerable)', () => {
  test('an unpaid order can jump straight to completed', async () => {
    const res = await post(app, '/lab/business-logic/api/orders/100/complete', 'alice');
    expect(res.status).toBe(200);
    expect(res.body.order.status).toBe('completed');
  });

  test('checkout trusts client-supplied prices and total', async () => {
    const res = await post(app, '/lab/business-logic/api/cart/checkout', 'alice', {
      items: [{ sku: 'LAB-1', qty: 1, unitCents: 1 }],
      totalCents: 1
    });
    expect(res.status).toBe(201);
    expect(res.body.order.totalCents).toBe(1);
    expect(res.body.order.items[0].unitCents).toBe(1);
  });

  test('a regular user can grant themselves the admin role', async () => {
    const res = await put(app, '/lab/business-logic/api/users/10/role', 'alice', { role: 'admin' });
    expect(res.status).toBe(200);
    expect(res.body.user.role).toBe('admin');
    expect(app.locals.db.users.find((u) => u.id === 10).role).toBe('admin');
  });

  test('a user can transfer a document they do not own', async () => {
    const res = await post(app, '/lab/business-logic/api/documents/8/transfer', 'alice', { toUserId: 10 });
    expect(res.status).toBe(200);
    expect(res.body.document.ownerId).toBe(10);
    expect(app.locals.db.documents.find((d) => d.id === 8).ownerId).toBe(10);
  });

  test('approving a draft skips the required pending state', async () => {
    const res = await post(app, '/lab/business-logic/api/documents/7/approve', 'alice');
    expect(res.status).toBe(200);
    expect(res.body.document.status).toBe('approved');
  });

  test('the export quota is not enforced server-side', async () => {
    const first = await post(app, '/lab/business-logic/api/export', 'alice');
    const second = await post(app, '/lab/business-logic/api/export', 'alice');
    const third = await post(app, '/lab/business-logic/api/export', 'alice');
    expect(first.status).toBe(200);
    expect(second.status).toBe(200);
    expect(third.status).toBe(200);
    expect(third.body.exportCount).toBe(3);
  });

  test('concurrent redemptions double-spend the wallet', async () => {
    const results = await Promise.all(
      Array.from({ length: 5 }, () =>
        post(app, '/lab/business-logic/api/wallet/redeem', 'alice', { amountCents: 6000 })
      )
    );
    expect(results.map((r) => r.status)).toEqual([200, 200, 200, 200, 200]);
    const wallet = await get(app, '/lab/business-logic/api/wallet', 'alice');
    expect(wallet.body.wallet.balanceCents).toBe(-20000);
  });
});
