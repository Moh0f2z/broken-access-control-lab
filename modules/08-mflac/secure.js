'use strict';

/**
 * Module 08 - Secure implementation.
 *
 * Admin authorization is attached to the handler itself (deny by default), not
 * inferred from the spelling of the path. The router is also configured to be
 * case-sensitive for defence in depth.
 */

const express = require('express');
const { requireAuth, requireAdmin } = require('../../middleware/auth');

const router = express.Router({ caseSensitive: true });
router.use(requireAuth);

router.get('/admin/profile', requireAdmin, (req, res) => {
  res.json({
    area: 'admin',
    user: { id: req.user.id, role: req.user.role },
    settings: req.app.locals.db.adminSettings
  });
});

router.get('/admin/settings', requireAdmin, (req, res) => {
  res.json({ settings: req.app.locals.db.adminSettings });
});

// Any other casing is an unknown route.
router.use((req, res) => {
  res.status(404).json({ error: 'not_found' });
});

module.exports = router;
