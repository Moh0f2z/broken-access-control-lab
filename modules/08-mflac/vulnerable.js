'use strict';

/**
 * Module 08 - Missing Function Level Access Control (MFLAC)
 *
 * The admin guard compares a case-sensitive prefix. Express routing is
 * case-insensitive by default, so /ADMIN/profile reaches the admin handler
 * without passing the guard. The root cause is the inconsistent comparison,
 * not capitalisation itself.
 */

const express = require('express');
const { requireAuth } = require('../../middleware/auth');

const router = express.Router();
router.use(requireAuth);

router.use((req, res, next) => {
  if (req.path.startsWith('/admin')) {
    if (req.user.role !== 'admin') {
      return res.status(403).json({ error: 'forbidden', area: 'admin' });
    }
  }
  next();
});

router.get('/admin/profile', (req, res) => {
  res.json({
    area: 'admin',
    user: { id: req.user.id, role: req.user.role },
    settings: req.app.locals.db.adminSettings
  });
});

router.get('/admin/settings', (req, res) => {
  res.json({ settings: req.app.locals.db.adminSettings });
});

module.exports = router;
