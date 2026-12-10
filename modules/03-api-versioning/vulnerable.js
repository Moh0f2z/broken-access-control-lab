'use strict';

/**
 * Module 03 - API versioning and route variants
 *
 * Lessons:
 *   D. /api/v1/users/:id is a legacy route with no authorization check.
 *   E. /api/v5/users/:id/details exposes the same object through a sub-path
 *      that forgot the guard.
 *   M. /api/user/:id.:ext is an extension-based legacy route with no guard.
 */

const express = require('express');
const { requireAuth } = require('../../middleware/auth');
const { lenientInt } = require('../../lib/http');
const { findUser, privateUser } = require('../../database/store');

const router = express.Router();
router.use(requireAuth);

function send(req, res, id) {
  const user = findUser(req.app.locals.db, lenientInt(id));
  if (!user) return res.status(404).json({ error: 'not_found' });
  res.json({ user: privateUser(user) });
}

// D. Current version is protected...
router.get('/api/v5/users/:id', (req, res) => {
  const id = lenientInt(req.params.id);
  if (id !== req.userId && req.user.role !== 'admin') {
    return res.status(403).json({ error: 'forbidden', version: 'v5' });
  }
  send(req, res, id);
});

// ...but the legacy version is not.
router.get('/api/v1/users/:id', (req, res) => {
  send(req, res, req.params.id);
});

// E. The primary endpoint is protected, the sub-resource variant is not.
router.get('/api/v5/users/:id/details', (req, res) => {
  const user = findUser(req.app.locals.db, lenientInt(req.params.id));
  if (!user) return res.status(404).json({ error: 'not_found' });
  res.json({ user: privateUser(user), details: { department: user.department, phone: user.phone } });
});

// M. Content-negotiation style legacy route: /api/user/9.json
router.get('/api/user/:id.:ext', (req, res) => {
  send(req, res, req.params.id);
});
router.get('/api/user/:id', (req, res) => {
  send(req, res, req.params.id);
});

module.exports = router;
