'use strict';

/**
 * Module 01 - Basic IDOR / BOLA
 * Intentionally vulnerable implementation.
 *
 * Flaws demonstrated here:
 *   A. /api/v5/users/:id returns any user's private record (no ownership check).
 *   F. /api/users?id=10,9 authorizes only the first id, then returns all ids.
 *   R. /api/messages?user_id=... trusts a client-supplied identity.
 *   S. /api/users/:uid/projects/:pid checks the parent id but not the child owner.
 */

const express = require('express');
const { requireAuth } = require('../../middleware/auth');
const { firstValue, lenientInt } = require('../../lib/http');
const { findUser, findProject, privateUser } = require('../../database/store');

const router = express.Router();

router.use(requireAuth);

// A. Basic IDOR/BOLA ---------------------------------------------------------
// Any authenticated user can read any profile by changing the numeric id.
router.get('/api/v5/users/me', (req, res) => {
  res.json({ user: privateUser(req.user) });
});

router.get('/api/v5/users/:id', (req, res) => {
  const id = lenientInt(req.params.id);
  const user = findUser(req.app.locals.db, id);
  if (!user) return res.status(404).json({ error: 'not_found' });
  // Missing: if (user.id !== req.userId) return 403
  res.json({ user: privateUser(user) });
});

// F. Multi-ID / filter parameter abuse --------------------------------------
// The guard looks only at the first id; the handler returns every requested id.
router.get('/api/users', (req, res) => {
  const raw = String(req.query.id ?? req.userId);
  const ids = raw.split(',').map((v) => lenientInt(v)).filter((v) => !Number.isNaN(v));

  const first = ids[0];
  if (first !== req.userId && req.user.role !== 'admin') {
    return res.status(403).json({ error: 'forbidden' });
  }

  const users = ids
    .map((id) => findUser(req.app.locals.db, id))
    .filter(Boolean)
    .map(privateUser);
  res.json({ users });
});

// R. Object-level authorization through an extra parameter ------------------
// The caller's identity should come from the session, not from ?user_id=.
router.get('/api/messages', (req, res) => {
  const ownerId = lenientInt(firstValue(req.query.user_id) ?? req.userId);
  const messages = req.app.locals.db.messages.filter((m) => m.ownerId === ownerId);
  res.json({ ownerId, messages });
});

// S. ID manipulation in nested resources ------------------------------------
// Only the parent uid is compared with the session. The project owner is ignored.
router.get('/api/users/:uid/projects/:pid', (req, res) => {
  const uid = lenientInt(req.params.uid);
  const pid = lenientInt(req.params.pid);

  if (uid !== req.userId && req.user.role !== 'admin') {
    return res.status(403).json({ error: 'forbidden', message: 'Parent user mismatch.' });
  }

  const project = findProject(req.app.locals.db, pid);
  if (!project) return res.status(404).json({ error: 'not_found' });
  // Missing: if (project.ownerId !== req.userId) return 403
  res.json({ project });
});

module.exports = router;
