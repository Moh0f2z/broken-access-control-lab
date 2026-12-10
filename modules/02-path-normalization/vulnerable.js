'use strict';

/**
 * Module 02 - Path normalization and parsing differentials
 *
 * Lessons:
 *   B. Trailing slash changes whether the authorization middleware runs.
 *   C. Double slashes bypass a regex "WAF" and are collapsed before routing.
 *   Q. Encoded separators (%2f, %252f) are decoded after the WAF decision.
 *   I. A simulated legacy parser truncates at a NUL byte (%00).
 *
 * Each technique uses its own sub-path so the behaviours do not collide.
 */

const express = require('express');
const { requireAuth } = require('../../middleware/auth');
const { lenientInt } = require('../../lib/http');
const { findUser, privateUser } = require('../../database/store');

const router = express.Router();
router.use(requireAuth);

function sendUser(req, res, id) {
  const user = findUser(req.app.locals.db, id);
  if (!user) return res.status(404).json({ error: 'not_found' });
  res.json({ user: privateUser(user) });
}

// B. Trailing slash ----------------------------------------------------------
// BUG: the guard trusts the raw path suffix. Express itself treats /9 and /9/
// as the same route, but this middleware does not.
function trailingSlashGuard(req, res, next) {
  if (req.path.endsWith('/')) return next();
  const id = lenientInt(req.params.id);
  if (id !== req.userId && req.user.role !== 'admin') {
    return res.status(403).json({ error: 'forbidden' });
  }
  next();
}
router.get('/api/v5/users/:id', trailingSlashGuard, (req, res) => {
  sendUser(req, res, lenientInt(req.params.id));
});

// C. Double slash ------------------------------------------------------------
// BUG: the WAF sees the raw URL, then a "helpful" normalizer collapses slashes
// before the router matches. /api/v5/double/users//9 skips the WAF.
function doubleSlashWaf(req, res, next) {
  const m = req.url.match(/^\/api\/v5\/double\/users\/(\d+)\/?$/);
  if (m && Number(m[1]) !== req.userId && req.user.role !== 'admin') {
    return res.status(403).json({ error: 'forbidden', by: 'waf' });
  }
  next();
}
function collapseSlashes(req, res, next) {
  req.url = req.url.replace(/\/{2,}/g, '/');
  delete req._parsedUrl; // Express caches the parsed URL; reset it after a rewrite.
  next();
}
router.use(doubleSlashWaf);
router.use(collapseSlashes);
router.get('/api/v5/double/users/:id', (req, res) => {
  sendUser(req, res, lenientInt(req.params.id));
});

// Q. Encoded path separators ------------------------------------------------
// BUG: the WAF looks for the literal path. The handler decodes %2f / %252f and
// reparses the path itself.
router.get('/api/v5/resolve/*', (req, res) => {
  let value = req.params[0] || '';
  for (let i = 0; i < 2; i++) {
    try { value = decodeURIComponent(value); } catch { /* ignore bad encoding */ }
  }
  const match = value.match(/users\/(\d+)/);
  if (!match) return res.status(400).json({ error: 'bad_path', value });
  sendUser(req, res, lenientInt(match[1]));
});

// I. NUL byte / termination (simulated legacy parser) ------------------------
// BUG: the "legacy" WAF compares the literal URL, and the handler truncates at
// U+0000. In modern Node this is simulated deliberately for teaching.
function legacyWaf(req, res, next) {
  const m = req.url.match(/^\/api\/legacy\/users\/(\d+)$/);
  if (m && Number(m[1]) !== req.userId && req.user.role !== 'admin') {
    return res.status(403).json({ error: 'forbidden', by: 'legacy-waf' });
  }
  next();
}
router.use(legacyWaf);
router.get('/api/legacy/users/:id', (req, res) => {
  const raw = String(req.params.id);
  const truncated = raw.split('\u0000')[0];
  sendUser(req, res, lenientInt(truncated));
});

module.exports = router;
