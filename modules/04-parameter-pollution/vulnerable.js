'use strict';

/**
 * Module 04 - HTTP Parameter Pollution (HPP)
 *
 * Express turns ?user-id=10&user-id=9 into an array. The guard reads the first
 * value while the controller reads the last one. Same request, two identities.
 */

const express = require('express');
const { requireAuth } = require('../../middleware/auth');
const { firstValue, lastValue, lenientInt } = require('../../lib/http');
const { findUser, privateUser } = require('../../database/store');

const router = express.Router();
router.use(requireAuth);

router.get('/api/user', (req, res) => {
  const supplied = req.query['user-id'];

  // Authorization decision uses the first value.
  const checked = lenientInt(firstValue(supplied) ?? req.userId);
  if (checked !== req.userId && req.user.role !== 'admin') {
    return res.status(403).json({ error: 'forbidden', checked });
  }

  // The controller uses the last value.
  const target = lenientInt(lastValue(supplied) ?? req.userId);
  const user = findUser(req.app.locals.db, target);
  if (!user) return res.status(404).json({ error: 'not_found' });
  res.json({ user: privateUser(user), suppliedType: Array.isArray(supplied) ? 'array' : typeof supplied });
});

module.exports = router;
