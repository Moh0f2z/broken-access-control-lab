'use strict';

/**
 * Module 04 - Secure implementation.
 *
 * Reject ambiguous query strings and derive the target identity from the
 * session, not from a user-controlled parameter.
 */

const express = require('express');
const { requireAuth } = require('../../middleware/auth');
const { rejectDuplicateQuery } = require('../../middleware/ownership');
const { strictInt, forbidden, badRequest } = require('../../lib/http');
const { findUser, privateUser } = require('../../database/store');

const router = express.Router();
router.use(requireAuth);
router.use(rejectDuplicateQuery('user-id', 'id'));

router.get('/api/user', (req, res) => {
  const supplied = req.query['user-id'];
  if (supplied !== undefined) {
    if (typeof supplied !== 'string') return badRequest(res, 'user-id must be a single value.');
    const id = strictInt(supplied);
    if (Number.isNaN(id)) return badRequest(res, 'user-id must be a positive integer.');
    if (id !== req.userId && req.user.role !== 'admin') {
      return forbidden(res, 'You may only read your own record.');
    }
  }

  const user = findUser(req.app.locals.db, req.userId);
  res.json({ user: privateUser(user) });
});

module.exports = router;
