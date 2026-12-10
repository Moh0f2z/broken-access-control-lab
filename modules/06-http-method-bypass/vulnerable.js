'use strict';

/**
 * Module 06 - HTTP method switching
 *
 * The authorization check is attached to GET only. The same destructive
 * operation is also exposed through POST, PUT and DELETE without any check.
 */

const express = require('express');
const { requireAuth } = require('../../middleware/auth');
const { lenientInt } = require('../../lib/http');

const router = express.Router();
router.use(requireAuth);

function deleteUser(req, res) {
  const id = lenientInt(req.params.id);
  const index = req.app.locals.db.users.findIndex((u) => u.id === id);
  if (index === -1) return res.status(404).json({ error: 'not_found' });
  const [removed] = req.app.locals.db.users.splice(index, 1);
  res.json({ deleted: { id: removed.id, username: removed.username }, method: req.method });
}

function getGuard(req, res, next) {
  const id = lenientInt(req.params.id);
  if (id !== req.userId && req.user.role !== 'admin') {
    return res.status(403).json({ error: 'forbidden', method: 'GET' });
  }
  next();
}

router.get('/users/delete/:id', getGuard, deleteUser);

// The same operation, no guard.
router.post('/users/delete/:id', deleteUser);
router.put('/users/delete/:id', deleteUser);
router.delete('/api/users/:id', deleteUser);

module.exports = router;
