'use strict';

/**
 * Module 10 - Business logic vulnerabilities
 *
 * A. Workflow bypass           - complete an order without paying.
 * B. Price manipulation        - trust client-supplied totals and unit prices.
 * C. Role logic                - any user can assign roles, including admin.
 * D. Ownership transfer        - transfer a document you do not own.
 * E. Race condition            - check-then-debit with an await in between.
 * F. State machine             - approve a draft document.
 * G. Quota bypass              - the server never enforces the export limit.
 */

const express = require('express');
const { requireAuth } = require('../../middleware/auth');
const { delay, lenientInt, strictInt } = require('../../lib/http');
const { findOrder, findDocument, findWallet, findUser, recordAudit } = require('../../database/store');

const router = express.Router();
router.use(requireAuth);

function nextOrderId(db) {
  return db.orders.reduce((max, o) => Math.max(max, o.id), 100) + 1;
}

// A. Workflow bypass ---------------------------------------------------------
router.get('/api/orders/:id', (req, res) => {
  const order = findOrder(req.app.locals.db, req.params.id);
  if (!order) return res.status(404).json({ error: 'not_found' });
  res.json({ order });
});

router.post('/api/orders/:id/pay', (req, res) => {
  const order = findOrder(req.app.locals.db, req.params.id);
  if (!order) return res.status(404).json({ error: 'not_found' });
  // No state check and no ownership check.
  order.status = 'paid';
  res.json({ order });
});

router.post('/api/orders/:id/complete', (req, res) => {
  const order = findOrder(req.app.locals.db, req.params.id);
  if (!order) return res.status(404).json({ error: 'not_found' });
  // BUG: completion is allowed from "created", skipping payment entirely.
  order.status = 'completed';
  recordAudit(req.app.locals.db, req.userId, 'order.complete', order.id);
  res.json({ order });
});

// B. Price manipulation ------------------------------------------------------
router.post('/api/cart/checkout', (req, res) => {
  const body = req.body || {};
  const items = Array.isArray(body.items) ? body.items : [];
  if (!items.length) return res.status(400).json({ error: 'empty_cart' });

  // BUG: client-supplied unit prices and total are trusted.
  const totalCents = lenientInt(body.totalCents);
  const order = {
    id: nextOrderId(req.app.locals.db),
    ownerId: req.userId,
    status: 'created',
    totalCents: Number.isNaN(totalCents) ? 0 : totalCents,
    items: items.map((i) => ({
      sku: i.sku,
      qty: lenientInt(i.qty),
      unitCents: lenientInt(i.unitCents)
    }))
  };
  req.app.locals.db.orders.push(order);
  res.status(201).json({ order });
});

// C. Role and permission logic ----------------------------------------------
router.put('/api/users/:id/role', (req, res) => {
  const target = findUser(req.app.locals.db, req.params.id);
  if (!target) return res.status(404).json({ error: 'not_found' });
  const role = req.body ? req.body.role : undefined;
  if (!role) return res.status(400).json({ error: 'role_required' });
  // BUG: no admin check, no allow-list, self-modification allowed.
  target.role = role;
  recordAudit(req.app.locals.db, req.userId, 'user.role', target.id);
  res.json({ user: { id: target.id, username: target.username, role: target.role } });
});

// D. Ownership transfer ------------------------------------------------------
router.post('/api/documents/:id/transfer', (req, res) => {
  const document = findDocument(req.app.locals.db, req.params.id);
  if (!document) return res.status(404).json({ error: 'not_found' });
  const toUserId = lenientInt(req.body ? req.body.toUserId : undefined);
  if (!findUser(req.app.locals.db, toUserId)) return res.status(400).json({ error: 'bad_target' });
  // BUG: the current owner is never checked.
  document.ownerId = toUserId;
  recordAudit(req.app.locals.db, req.userId, 'document.transfer', document.id);
  res.json({ document });
});

// E. Race condition ----------------------------------------------------------
router.get('/api/wallet', (req, res) => {
  const wallet = findWallet(req.app.locals.db, req.userId);
  res.json({ wallet });
});

router.post('/api/wallet/redeem', async (req, res) => {
  const amount = strictInt(req.body ? req.body.amountCents : undefined);
  if (Number.isNaN(amount) || amount <= 0) return res.status(400).json({ error: 'bad_amount' });
  const wallet = findWallet(req.app.locals.db, req.userId);
  if (!wallet) return res.status(404).json({ error: 'no_wallet' });

  // BUG: non-atomic check-then-act. The await opens a race window.
  if (wallet.balanceCents < amount) {
    return res.status(400).json({ error: 'insufficient_funds', balanceCents: wallet.balanceCents });
  }
  await delay(40);
  wallet.balanceCents -= amount;
  recordAudit(req.app.locals.db, req.userId, 'wallet.redeem', amount);
  res.json({ wallet, redeemed: amount });
});

// F. State machine -----------------------------------------------------------
router.get('/api/documents/:id', (req, res) => {
  const document = findDocument(req.app.locals.db, req.params.id);
  if (!document) return res.status(404).json({ error: 'not_found' });
  res.json({ document });
});

router.post('/api/documents/:id/approve', (req, res) => {
  const document = findDocument(req.app.locals.db, req.params.id);
  if (!document) return res.status(404).json({ error: 'not_found' });
  // BUG: any state can jump to approved.
  document.status = 'approved';
  recordAudit(req.app.locals.db, req.userId, 'document.approve', document.id);
  res.json({ document });
});

// G. Quota bypass ------------------------------------------------------------
router.post('/api/export', (req, res) => {
  const count = req.app.locals.db.exportsByUser[req.userId] || 0;
  // BUG: the limit is only a UI suggestion; the API never enforces it.
  req.app.locals.db.exportsByUser[req.userId] = count + 1;
  res.json({
    exported: true,
    exportCount: count + 1,
    data: req.app.locals.db.documents.filter((d) => d.ownerId === req.userId)
  });
});

module.exports = router;
