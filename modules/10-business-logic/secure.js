'use strict';

/**
 * Module 10 - Secure implementation.
 *
 * Invariants are enforced on the server, state transitions are explicit,
 * money is computed from trusted data, and check-then-act is atomic.
 */

const express = require('express');
const { requireAuth, requireAdmin } = require('../../middleware/auth');
const { strictInt, forbidden, badRequest } = require('../../lib/http');
const { findOrder, findDocument, findWallet, findUser, recordAudit } = require('../../database/store');

const router = express.Router();
router.use(requireAuth);

const VALID_ROLES = new Set(['user', 'admin']);

function nextOrderId(db) {
  return db.orders.reduce((max, o) => Math.max(max, o.id), 100) + 1;
}

function ownOrder(req, res) {
  const order = findOrder(req.app.locals.db, req.params.id);
  if (!order) {
    res.status(404).json({ error: 'not_found' });
    return null;
  }
  if (order.ownerId !== req.userId && req.user.role !== 'admin') {
    forbidden(res, 'You do not own this order.');
    return null;
  }
  return order;
}

router.get('/api/orders/:id', (req, res) => {
  const order = ownOrder(req, res);
  if (order) res.json({ order });
});

router.post('/api/orders/:id/pay', (req, res) => {
  const order = ownOrder(req, res);
  if (!order) return;
  if (order.status !== 'created') {
    return badRequest(res, `Cannot pay an order in state "${order.status}".`);
  }
  order.status = 'paid';
  res.json({ order });
});

router.post('/api/orders/:id/complete', (req, res) => {
  const order = ownOrder(req, res);
  if (!order) return;
  if (order.status !== 'paid') {
    return badRequest(res, `Cannot complete an order in state "${order.status}".`);
  }
  order.status = 'completed';
  recordAudit(req.app.locals.db, req.userId, 'order.complete', order.id);
  res.json({ order });
});

router.post('/api/cart/checkout', (req, res) => {
  const body = req.body || {};
  const items = Array.isArray(body.items) ? body.items : [];
  if (!items.length) return badRequest(res, 'empty_cart');

  let totalCents = 0;
  const normalized = [];
  for (const item of items) {
    const qty = strictInt(item.qty);
    if (Number.isNaN(qty) || qty < 1 || qty > 50) {
      return badRequest(res, 'Each quantity must be an integer between 1 and 50.');
    }
    const product = req.app.locals.db.catalog[item.sku];
    if (!product) return badRequest(res, `Unknown SKU: ${item.sku}`);
    totalCents += product.priceCents * qty;
    normalized.push({ sku: item.sku, qty, unitCents: product.priceCents });
  }

  const order = {
    id: nextOrderId(req.app.locals.db),
    ownerId: req.userId,
    status: 'created',
    totalCents,
    items: normalized
  };
  req.app.locals.db.orders.push(order);
  res.status(201).json({ order });
});

router.put('/api/users/:id/role', requireAdmin, (req, res) => {
  const targetId = strictInt(req.params.id);
  if (Number.isNaN(targetId)) return badRequest(res, 'Invalid user id.');
  if (targetId === req.userId) {
    return forbidden(res, 'Administrators cannot change their own role through this endpoint.');
  }
  const role = req.body ? req.body.role : undefined;
  if (!VALID_ROLES.has(role)) return badRequest(res, 'Unsupported role.');

  const target = findUser(req.app.locals.db, targetId);
  if (!target) return res.status(404).json({ error: 'not_found' });
  target.role = role;
  recordAudit(req.app.locals.db, req.userId, 'user.role', target.id);
  res.json({ user: { id: target.id, username: target.username, role: target.role } });
});

router.post('/api/documents/:id/transfer', (req, res) => {
  const document = findDocument(req.app.locals.db, req.params.id);
  if (!document) return res.status(404).json({ error: 'not_found' });
  if (document.ownerId !== req.userId && req.user.role !== 'admin') {
    return forbidden(res, 'Only the owner can transfer this document.');
  }
  const toUserId = strictInt(req.body ? req.body.toUserId : undefined);
  if (Number.isNaN(toUserId)) return badRequest(res, 'toUserId must be an integer.');
  if (toUserId === document.ownerId) return badRequest(res, 'Document already belongs to that user.');
  if (!findUser(req.app.locals.db, toUserId)) return badRequest(res, 'Target user does not exist.');

  document.ownerId = toUserId;
  recordAudit(req.app.locals.db, req.userId, 'document.transfer', document.id);
  res.json({ document });
});

router.get('/api/wallet', (req, res) => {
  res.json({ wallet: findWallet(req.app.locals.db, req.userId) });
});

router.post('/api/wallet/redeem', (req, res) => {
  const amount = strictInt(req.body ? req.body.amountCents : undefined);
  if (Number.isNaN(amount) || amount <= 0) return badRequest(res, 'bad_amount');
  const wallet = findWallet(req.app.locals.db, req.userId);
  if (!wallet) return res.status(404).json({ error: 'no_wallet' });

  // Atomic in Node's single-threaded event loop: no await between check and debit.
  if (wallet.balanceCents < amount) {
    return res.status(400).json({ error: 'insufficient_funds', balanceCents: wallet.balanceCents });
  }
  wallet.balanceCents -= amount;
  recordAudit(req.app.locals.db, req.userId, 'wallet.redeem', amount);
  res.json({ wallet, redeemed: amount });
});

router.get('/api/documents/:id', (req, res) => {
  const document = findDocument(req.app.locals.db, req.params.id);
  if (!document) return res.status(404).json({ error: 'not_found' });
  if (document.ownerId !== req.userId && req.user.role !== 'admin') {
    return forbidden(res, 'You do not own this document.');
  }
  res.json({ document });
});

router.post('/api/documents/:id/approve', (req, res) => {
  const document = findDocument(req.app.locals.db, req.params.id);
  if (!document) return res.status(404).json({ error: 'not_found' });
  if (document.ownerId !== req.userId && req.user.role !== 'admin') {
    return forbidden(res, 'You do not own this document.');
  }
  if (document.status !== 'pending') {
    return badRequest(res, `Cannot approve a document in state "${document.status}".`);
  }
  document.status = 'approved';
  recordAudit(req.app.locals.db, req.userId, 'document.approve', document.id);
  res.json({ document });
});

router.post('/api/export', (req, res) => {
  const count = req.app.locals.db.exportsByUser[req.userId] || 0;
  if (count >= 1) {
    return res.status(429).json({ error: 'quota_exceeded', limit: 1, used: count });
  }
  req.app.locals.db.exportsByUser[req.userId] = count + 1;
  res.json({
    exported: true,
    exportCount: count + 1,
    data: req.app.locals.db.documents.filter((d) => d.ownerId === req.userId)
  });
});

module.exports = router;
