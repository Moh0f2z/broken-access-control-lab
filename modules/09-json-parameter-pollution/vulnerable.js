'use strict';

/**
 * Module 09 - JSON parameter pollution
 *
 * JSON.parse keeps the last duplicate key. A front-door check that reads the
 * raw text with a regex sees the first duplicate. The two layers disagree.
 */

const express = require('express');
const { requireAuth } = require('../../middleware/auth');
const { lenientInt } = require('../../lib/http');
const { findUser, privateUser } = require('../../database/store');

const router = express.Router();
router.use(requireAuth);

router.post('/api/get_profile', (req, res) => {
  const raw = req.rawBody || '';
  const first = raw.match(/"user_id"\s*:\s*"?(\d+)"?/);
  const checked = first ? Number(first[1]) : req.userId;

  // The "front door" validates the first occurrence...
  if (checked !== req.userId && req.user.role !== 'admin') {
    return res.status(403).json({ error: 'forbidden', checked });
  }

  // ...while JSON.parse kept the last one.
  const id = lenientInt(req.body ? req.body.user_id : undefined);
  const user = findUser(req.app.locals.db, id);
  if (!user) return res.status(404).json({ error: 'not_found' });
  res.json({ user: privateUser(user), parsedValue: req.body.user_id });
});

module.exports = router;
