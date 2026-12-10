'use strict';

/**
 * Module 02 - Secure implementation.
 *
 * Canonicalize first, authorize second, and reject ambiguous paths instead of
 * guessing what the client meant.
 */

const express = require('express');
const { requireAuth } = require('../../middleware/auth');
const { requireSelf } = require('../../middleware/ownership');
const { strictInt, badRequest, forbidden } = require('../../lib/http');
const { findUser, privateUser } = require('../../database/store');

const router = express.Router();
router.use(requireAuth);

function rejectAmbiguousPath(req, res, next) {
  const url = req.url;
  if (url.includes('//')) return badRequest(res, 'Duplicate slashes are not accepted.');
  if (/%2f|%252f|%5c|%255c/i.test(url)) return badRequest(res, 'Encoded path separators are not accepted.');
  if (/%00|\u0000/i.test(url)) return badRequest(res, 'NUL bytes are not accepted.');
  if (req.path.length > 1 && req.path.endsWith('/')) {
    return badRequest(res, 'Trailing slashes are not accepted.');
  }
  next();
}
router.use(rejectAmbiguousPath);

router.get('/api/v5/users/:id', requireSelf('id'), (req, res) => {
  const user = findUser(req.app.locals.db, strictInt(req.params.id));
  if (!user) return res.status(404).json({ error: 'not_found' });
  res.json({ user: privateUser(user) });
});

router.get('/api/v5/double/users/:id', requireSelf('id'), (req, res) => {
  const user = findUser(req.app.locals.db, strictInt(req.params.id));
  if (!user) return res.status(404).json({ error: 'not_found' });
  res.json({ user: privateUser(user) });
});

router.get('/api/v5/resolve/:id', requireSelf('id'), (req, res) => {
  const user = findUser(req.app.locals.db, strictInt(req.params.id));
  if (!user) return res.status(404).json({ error: 'not_found' });
  res.json({ user: privateUser(user) });
});

router.get('/api/legacy/users/:id', requireSelf('id'), (req, res) => {
  const user = findUser(req.app.locals.db, strictInt(req.params.id));
  if (!user) return res.status(404).json({ error: 'not_found' });
  res.json({ user: privateUser(user) });
});

// Keep a defensive check in case a future route is added without requireSelf.
router.use((req, res) => forbidden(res, 'Route not available.'));

module.exports = router;
