'use strict';

/**
 * Module 05 - Type confusion and identifier representations
 *
 * Lessons:
 *   G. A numeric route regex is protected, but the catch-all fallback is not.
 *      /api/v5/users/9abc is parsed as user 9.
 *   H. A prefix comparison lets user 10 authorize "1" (the administrator).
 *   P. A JSON body accepts arrays/objects; the guard only checks truthiness.
 */

const express = require('express');
const { requireAuth } = require('../../middleware/auth');
const { lenientInt } = require('../../lib/http');
const { findUser, privateUser } = require('../../database/store');

const router = express.Router();
router.use(requireAuth);

function send(req, res, id) {
  const user = findUser(req.app.locals.db, id);
  if (!user) return res.status(404).json({ error: 'not_found' });
  res.json({ user: privateUser(user) });
}

// G. Route-level type confusion ---------------------------------------------
router.get('/api/v5/users/:id(\\d+)', (req, res) => {
  const id = lenientInt(req.params.id);
  if (id !== req.userId && req.user.role !== 'admin') {
    return res.status(403).json({ error: 'forbidden', route: 'numeric' });
  }
  send(req, res, id);
});

// Fallback route for "non-numeric" ids. It has no authorization check and
// parseInt() silently turns "9abc" into 9.
router.get('/api/v5/users/:id', (req, res) => {
  send(req, res, lenientInt(req.params.id));
});

// H. Prefix-based "authorization" -------------------------------------------
// BUG: checks whether the caller's id starts with the requested id.
router.get('/api/v5/prefix/users/:id', (req, res) => {
  const requested = String(req.params.id);
  if (!String(req.userId).startsWith(requested)) {
    return res.status(403).json({ error: 'forbidden', rule: 'prefix' });
  }
  send(req, res, lenientInt(requested));
});

// P. Array / object identifiers in JSON -------------------------------------
router.post('/api/profile', (req, res) => {
  const supplied = req.body ? req.body.id : undefined;
  if (!supplied) return res.status(400).json({ error: 'id_required' });

  let target = supplied;
  if (Array.isArray(supplied)) target = supplied[0];
  else if (typeof supplied === 'object') target = supplied.id ?? supplied.value;

  send(req, res, lenientInt(target));
});

module.exports = router;
