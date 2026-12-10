'use strict';

/**
 * Module 06 - Secure implementation.
 *
 * Authorization is a property of the operation, not of the HTTP verb. Every
 * route that mutates a user goes through the same guard.
 */

const express = require('express');
const { requireAuth } = require('../../middleware/auth');
const { requireSelf } = require('../../middleware/ownership');
const { strictInt } = require('../../lib/http');

const router = express.Router();
router.use(requireAuth);

function deleteUser(req, res) {
  const id = strictInt(req.params.id);
  const index = req.app.locals.db.users.findIndex((u) => u.id === id);
  if (index === -1) return res.status(404).json({ error: 'not_found' });
  const [removed] = req.app.locals.db.users.splice(index, 1);
  res.json({ deleted: { id: removed.id, username: removed.username }, method: req.method });
}

router.get('/users/delete/:id', requireSelf('id'), deleteUser);
router.post('/users/delete/:id', requireSelf('id'), deleteUser);
router.put('/users/delete/:id', requireSelf('id'), deleteUser);
router.delete('/api/users/:id', requireSelf('id'), deleteUser);

module.exports = router;
