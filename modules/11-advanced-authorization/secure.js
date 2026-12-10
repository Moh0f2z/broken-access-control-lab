'use strict';

/**
 * Module 11 - Secure implementation.
 *
 * Service-to-service identity must be authenticated (mTLS/signed token) and
 * scoped. Aggregate responses must be filtered by the authenticated tenant.
 */

const express = require('express');
const { requireAuth } = require('../../middleware/auth');
const { badRequest, strictInt } = require('../../lib/http');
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

router.get('/api/gateway/profile', (req, res) => {
  if (req.headers['x-user-id']) {
    return badRequest(res, 'Identity headers are not accepted from clients.');
  }
  const user = findUser(req.app.locals.db, req.userId);
  res.json({ user: privateUser(user), identitySource: 'session' });
});

router.get('/api/reports/:id', (req, res) => {
  const report = reports.find((r) => r.id === strictInt(req.params.id));
  if (!report) return res.status(404).json({ error: 'not_found' });
  if (report.ownerId !== req.userId && req.user.role !== 'admin') {
    return res.status(403).json({ error: 'forbidden', report: true });
  }

  const scopedProjects = req.app.locals.db.projects.filter(
    (p) => p.ownerId === req.userId || req.user.role === 'admin'
  );
  const scopedUsers = [req.user].map(privateUser);

  res.json({ report, projects: scopedProjects, users: scopedUsers });
});

module.exports = router;
