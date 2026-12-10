'use strict';

/**
 * Module 11 - Advanced authorization (capstone)
 *
 * 1. A gateway endpoint trusts an internal identity header from any caller.
 * 2. A report endpoint checks the report owner but then aggregates every
 *    tenant's projects and users into the response (chained BOLA).
 */

const express = require('express');
const { requireAuth } = require('../../middleware/auth');
const { lenientInt } = require('../../lib/http');
const { findUser, privateUser } = require('../../database/store');

const router = express.Router();
router.use(requireAuth);

const reports = [
  { id: 1, ownerId: 10, title: 'Alice monthly report' },
  { id: 2, ownerId: 9, title: 'Bob monthly report' }
];

router.get('/api/reports', (req, res) => {
  res.json({ reports: reports.filter((r) => r.ownerId === req.userId) });
});

// 1. Identity spoofing at a service boundary --------------------------------
router.get('/api/gateway/profile', (req, res) => {
  // BUG: an internal header overrides the authenticated session and is
  // accepted from the public internet.
  const headerId = req.headers['x-user-id'];
  const id = headerId ? lenientInt(headerId) : req.userId;
  const user = findUser(req.app.locals.db, id);
  if (!user) return res.status(404).json({ error: 'not_found' });
  res.json({ user: privateUser(user), identitySource: headerId ? 'x-user-id' : 'session' });
});

// 2. Chained BOLA: owner check passes, aggregation leaks everything ---------
router.get('/api/reports/:id', (req, res) => {
  const report = reports.find((r) => r.id === lenientInt(req.params.id));
  if (!report) return res.status(404).json({ error: 'not_found' });
  if (report.ownerId !== req.userId && req.user.role !== 'admin') {
    return res.status(403).json({ error: 'forbidden', report: true });
  }

  // BUG: the report content is not scoped to the owner.
  res.json({
    report,
    projects: req.app.locals.db.projects,
    users: req.app.locals.db.users.map(privateUser)
  });
});

module.exports = router;
