'use strict';

/**
 * Module 07 - Secure implementation.
 *
 * Routing headers from the client are never trusted. If a trusted edge needs
 * to rewrite a path, it must be authenticated (mTLS/signed header) and the
 * origin must not accept the header directly from untrusted clients.
 */

const express = require('express');
const { requireAuth } = require('../../middleware/auth');
const { requireSelf } = require('../../middleware/ownership');
const { badRequest } = require('../../lib/http');
const { findUser, privateUser } = require('../../database/store');
const { strictInt } = require('../../lib/http');

const router = express.Router();
router.use(requireAuth);

router.use((req, res, next) => {
  if (req.headers['x-original-url'] || req.headers['x-rewrite-url'] || req.headers['x-forwarded-prefix']) {
    return badRequest(res, 'Routing override headers are not accepted by this origin.');
  }
  next();
});

router.get('/public/ping', (req, res) => {
  res.json({ ok: true, service: 'public-health' });
});

router.get('/api/v5/users/:id', requireSelf('id'), (req, res) => {
  const user = findUser(req.app.locals.db, strictInt(req.params.id));
  if (!user) return res.status(404).json({ error: 'not_found' });
  res.json({ user: privateUser(user) });
});

module.exports = router;
