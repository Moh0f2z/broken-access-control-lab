'use strict';

/**
 * Module 03 - Secure implementation.
 *
 * Every API version and every route variant goes through the same
 * authorization policy. Versioning must never fork the security model.
 */

const express = require('express');
const { requireAuth } = require('../../middleware/auth');
const { requireSelf } = require('../../middleware/ownership');
const { strictInt, badRequest } = require('../../lib/http');
const { findUser, privateUser } = require('../../database/store');

const router = express.Router();
router.use(requireAuth);

const ALLOWED_EXTENSIONS = new Set(['json', 'xml']);

function byId(req, res) {
  const user = findUser(req.app.locals.db, strictInt(req.params.id));
  if (!user) return res.status(404).json({ error: 'not_found' });
  res.json({ user: privateUser(user) });
}

router.get('/api/v5/users/:id', requireSelf('id'), byId);
router.get('/api/v1/users/:id', requireSelf('id'), byId);

router.get('/api/v5/users/:id/details', requireSelf('id'), (req, res) => {
  const user = findUser(req.app.locals.db, strictInt(req.params.id));
  if (!user) return res.status(404).json({ error: 'not_found' });
  res.json({ user: privateUser(user), details: { department: user.department, phone: user.phone } });
});

router.param('ext', (req, res, next, ext) => {
  if (!ALLOWED_EXTENSIONS.has(String(ext).toLowerCase())) {
    return badRequest(res, 'Unsupported representation.');
  }
  next();
});

router.get('/api/user/:id.:ext', requireSelf('id'), byId);
router.get('/api/user/:id', requireSelf('id'), byId);

module.exports = router;
