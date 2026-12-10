'use strict';

/**
 * Module 07 - Header-based routing / proxy confusion
 *
 * A simulated reverse proxy honours X-Original-URL and X-Rewrite-URL after the
 * public health route has already been authorized. The rewritten request lands
 * on an object route with no ownership check.
 *
 * Reminder: X-Forwarded-For carries a client IP address, not a URL path.
 */

const express = require('express');
const { requireAuth } = require('../../middleware/auth');
const { lenientInt } = require('../../lib/http');
const { findUser, privateUser } = require('../../database/store');

const router = express.Router();
router.use(requireAuth);

router.use((req, res, next) => {
  if (req.path !== '/public/ping') return next();

  const override = req.headers['x-original-url'] || req.headers['x-rewrite-url'];
  if (override) {
    // BUG: the proxy rewrites the target after the public route was allowed.
    req.url = String(override);
    delete req._parsedUrl; // Express caches the parsed URL; reset it after a rewrite.
    return next();
  }

  if (req.headers['x-forwarded-prefix']) {
    // Simulated prefix rewrite; shown for completeness.
    req.url = `${req.headers['x-forwarded-prefix']}${req.url}`;
    delete req._parsedUrl;
    return next();
  }

  res.json({ ok: true, service: 'public-health' });
});

router.get('/api/v5/users/:id', (req, res) => {
  const user = findUser(req.app.locals.db, lenientInt(req.params.id));
  if (!user) return res.status(404).json({ error: 'not_found' });
  res.json({ user: privateUser(user), rewritten: true });
});

module.exports = router;
