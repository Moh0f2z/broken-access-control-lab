'use strict';

/**
 * Module 05 - Secure implementation.
 *
 * One canonical route, strict integer parsing, no silent coercion of partial
 * strings, and explicit rejection of arrays/objects where a scalar id belongs.
 */

const express = require('express');
const { requireAuth } = require('../../middleware/auth');
const { requireSelf } = require('../../middleware/ownership');
const { strictInt, badRequest } = require('../../lib/http');
const { findUser, privateUser } = require('../../database/store');

const router = express.Router();
router.use(requireAuth);

function byId(req, res) {
  const user = findUser(req.app.locals.db, strictInt(req.params.id));
  if (!user) return res.status(404).json({ error: 'not_found' });
  res.json({ user: privateUser(user) });
}

router.get('/api/v5/users/:id', requireSelf('id'), byId);
router.get('/api/v5/prefix/users/:id', requireSelf('id'), byId);

router.post('/api/profile', (req, res) => {
  const supplied = req.body ? req.body.id : undefined;
  if (!(typeof supplied === 'number' || typeof supplied === 'string')) {
    return badRequest(res, 'id must be a scalar integer.');
  }
  const id = strictInt(supplied);
  if (Number.isNaN(id)) return badRequest(res, 'id must be a positive integer.');
  if (id !== req.userId && req.user.role !== 'admin') {
    return res.status(403).json({ error: 'forbidden' });
  }
  const user = findUser(req.app.locals.db, id);
  if (!user) return res.status(404).json({ error: 'not_found' });
  res.json({ user: privateUser(user) });
});

module.exports = router;
