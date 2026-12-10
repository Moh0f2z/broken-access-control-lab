'use strict';

/**
 * Module 09 - Secure implementation.
 *
 * Reject duplicate keys before trusting the parsed object, then validate the
 * scalar value and authorize against the session.
 */

const express = require('express');
const { requireAuth } = require('../../middleware/auth');
const { rejectDuplicateJsonKeys } = require('../../middleware/ownership');
const { strictInt, badRequest, forbidden } = require('../../lib/http');
const { findUser, privateUser } = require('../../database/store');

const router = express.Router();
router.use(requireAuth);

router.post(
  '/api/get_profile',
  rejectDuplicateJsonKeys('user_id', 'id'),
  (req, res) => {
    const supplied = req.body ? req.body.user_id : undefined;
    if (!(typeof supplied === 'number' || typeof supplied === 'string')) {
      return badRequest(res, 'user_id must be a scalar integer.');
    }
    const id = strictInt(supplied);
    if (Number.isNaN(id)) return badRequest(res, 'user_id must be a positive integer.');
    if (id !== req.userId && req.user.role !== 'admin') {
      return forbidden(res, 'You may only read your own profile.');
    }
    const user = findUser(req.app.locals.db, id);
    if (!user) return res.status(404).json({ error: 'not_found' });
    res.json({ user: privateUser(user) });
  }
);

module.exports = router;
